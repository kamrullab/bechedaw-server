import Stripe from "stripe";
import { env, c, client, ensure } from "./db.js";
import { origin, role } from "./auth.js";
import { text } from "./profiles.js";
import { notify } from "./notifications.js";
import { ObjectId } from "mongodb";
export const stripe =
  /^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY || "") &&
  new Stripe(env.STRIPE_SECRET_KEY);
const transact = (fn) =>
  client.withSession((session) => session.withTransaction(() => fn(session)));
async function finalize(s, paid) {
  await transact(async (session) => {
    const o = await c("orders").findOne(
      { _id: s.client_reference_id, status: "pending" },
      { session },
    );
    if (!o) return;
    const pending = await c("payments").findOne(
      { orderId: o._id, status: "pending" },
      { session },
    );
    ensure(
      pending && (!pending.checkoutId || pending.checkoutId === s.id),
      400,
      "Checkout session mismatch",
    );
    ensure(
      s.amount_total === o.amount * 100 &&
        s.currency === "bdt" &&
        (!paid || (s.payment_status === "paid" && s.payment_intent)),
      400,
      "Invalid checkout",
    );
    const paymentStatus = paid ? "paid" : "failed";
    ensure(
      (
        await c("listings").updateOne(
          { _id: o.listingId, reservation: o._id },
          {
            $set: { status: paid ? "sold" : "approved" },
            $unset: { reservation: "" },
          },
          { session },
        )
      ).matchedCount,
    );
    await c("orders").updateOne(
      { _id: o._id },
      {
        $set: {
          status: paid ? "confirmed" : "cancelled",
          paymentStatus,
          updatedAt: new Date(),
          ...(paid ? { paidAt: new Date() } : {}),
        },
      },
      { session },
    );
    const transactionId = s.payment_intent || s.id;
    await c("payments").updateOne(
      { orderId: o._id },
      {
        $set: {
          transactionId,
          status: paymentStatus,
          checkoutId: s.id,
          gatewayResponse: {
            currency: s.currency,
            amount: s.amount_total,
            status: s.payment_status || "expired",
          },
        },
        $setOnInsert: {
          buyerId: o.buyerId,
          sellerId: o.sellerId,
          amount: o.amount,
          method: "Stripe",
          createdAt: new Date(),
        },
      },
      { upsert: true, session },
    );
    await notify(o.buyerId, o.title + " · Payment " + paymentStatus, session);
    if (paid)
      await notify(
        o.sellerId,
        o.title + " · New paid order ready to ship",
        session,
      );
  });
}
export async function webhook(req, res) {
  ensure(env.STRIPE_WEBHOOK_SECRET && client, 503);
  let event;
  try {
    event = Stripe.webhooks.constructEvent(
      req.body,
      req.headers["stripe-signature"],
      env.STRIPE_WEBHOOK_SECRET,
    );
  } catch {
    return res.sendStatus(400);
  }
  if (event.livemode === true) return res.sendStatus(400);
  if (!event.data.object.client_reference_id)
    return res.json({ ignored: true });
  if (
    ["checkout.session.completed", "checkout.session.expired"].includes(
      event.type,
    )
  )
    await finalize(
      event.data.object,
      event.type === "checkout.session.completed",
    );
  res.json(true);
}
export default function payments(app) {
  app.post("/api/checkout", async ({ uid, body, me }, res) => {
    ensure(stripe && env.STRIPE_WEBHOOK_SECRET, 503, "Checkout unavailable");
    ensure(me.role !== "admin", 403, "Use a buyer account");
    const address = text.parse(body.address),
      id = crypto.randomUUID();
    const item = await transact(async (session) => {
      const x = await c("listings").findOneAndUpdate(
        { _id: String(body.id), sellerId: { $ne: uid }, status: "approved" },
        { $set: { status: "reserved", reservation: id } },
        { session },
      );
      ensure(x, 409, "Listing unavailable");
      ensure(
        !x.isSample || /^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY),
        409,
        "Sample goods are for test checkout only",
      );
      const seller = await c("users").findOne(
        {
          _id: new ObjectId(x.sellerId),
          role: "seller",
          sellerStatus: "approved",
          isBanned: { $ne: true },
        },
        { session },
      );
      ensure(seller, 409, "Seller unavailable");
      const base = {
        buyerId: uid,
        sellerId: x.sellerId,
        amount: x.price,
        createdAt: new Date(),
      };
      await c("orders").insertOne(
        {
          ...base,
          _id: id,
          buyerName: me.name,
          sellerName: seller.name,
          listingId: x._id,
          title: x.title,
          listingSnapshot: {
            image: x.images[0],
            condition: x.condition,
            category: x.category,
            location: x.location,
            description: x.description,
          },
          address,
          status: "pending",
          paymentStatus: "unpaid",
        },
        { session },
      );
      await c("payments").insertOne(
        {
          ...base,
          _id: id,
          orderId: id,
          transactionId: id,
          status: "pending",
          method: "Stripe",
        },
        { session },
      );
      return x;
    });
    let checkout;
    try {
      checkout = await stripe.checkout.sessions.create(
        {
          mode: "payment",
          allowed_payment_method_types: ["card"],
          metadata: { marketplace: "bechedaw", orderId: id },
          client_reference_id: id,
          expires_at: Math.floor(Date.now() / 1000) + 2100,
          line_items: [
            {
              price_data: {
                currency: "bdt",
                unit_amount: item.price * 100,
                product_data: { name: item.title },
              },
              quantity: 1,
            },
          ],
          success_url: origin + "/dashboard/user/orders/" + id,
          cancel_url: origin + "/dashboard/user/orders/" + id,
        },
        { idempotencyKey: id },
      );
    } catch (err) {
      if (
        [
          "StripeInvalidRequestError",
          "StripeAuthenticationError",
          "StripePermissionError",
        ].includes(err.type)
      )
        await finalize(
          {
            client_reference_id: id,
            currency: "bdt",
            amount_total: item.price * 100,
            id,
          },
          false,
        );
      throw err;
    }
    await c("payments").updateOne(
      { orderId: id },
      { $set: { checkoutId: checkout.id } },
    );
    res.json({ url: checkout.url });
  });
  app.post("/api/checkout/status", async ({ uid, body }, res) => {
    const payment = await c("payments").findOne({
      orderId: String(body.id),
      buyerId: uid,
      status: "pending",
    });
    ensure(
      payment?.checkoutId && stripe,
      409,
      "Checkout already settled or unavailable",
    );
    let s = await stripe.checkout.sessions.retrieve(payment.checkoutId);
    ensure(s.client_reference_id === payment.orderId);
    if (s.status === "open" && body.cancel)
      s = await stripe.checkout.sessions.expire(s.id);
    if (s.status === "complete" || s.status === "expired")
      await finalize(s, s.status === "complete");
    res.json({ url: s.status === "open" ? s.url : null });
  });
  app.post("/api/refund", role("admin"), async ({ body }, res) => {
    const id = String(body.id);
    const o = await c("orders").findOne({
      _id: id,
      status: "confirmed",
      refundRequested: true,
      paymentStatus: "paid",
    });
    ensure(o, 409, "No pending refund");
    if (body.reject) {
      ensure(
        (
          await c("orders").updateOne(
            { _id: id, refundProcessing: { $ne: true } },
            { $set: { refundRequested: false } },
          )
        ).matchedCount,
      );
      await notify(o.buyerId, o.title + " · Refund declined");
      return res.json(true);
    }
    const p = await c("payments").findOne({ orderId: id, status: "paid" });
    ensure(stripe && p);
    ensure(
      (
        await c("orders").updateOne(
          { _id: id, refundRequested: true },
          { $set: { refundProcessing: true } },
        )
      ).matchedCount,
    );
    const r = await stripe.refunds.create(
      { payment_intent: p.transactionId },
      { idempotencyKey: "refund-" + id },
    );
    ensure(
      r.status === "succeeded",
      409,
      "Refund awaiting gateway confirmation",
    );
    await transact(async (session) => {
      await c("payments").updateOne(
        { orderId: id },
        { $set: { status: "refunded", refundId: r.id } },
        { session },
      );
      await c("orders").updateOne(
        { _id: id },
        {
          $set: {
            status: "refunded",
            paymentStatus: "refunded",
            refundRequested: false,
            refundProcessing: false,
          },
        },
        { session },
      );
      await notify(o.buyerId, o.title + " · Refunded", session);
      await notify(o.sellerId, o.title + " · Refunded", session);
    });
    res.json(true);
  });
}
