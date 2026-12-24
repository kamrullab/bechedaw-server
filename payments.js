import Stripe from "stripe";
import { env, c, client, ensure } from "./db.js";
import { origin } from "./auth.js";
import { text } from "./profiles.js";
const stripe = env.STRIPE_SECRET_KEY && new Stripe(env.STRIPE_SECRET_KEY);
export async function webhook(req, res) {
  ensure(stripe && env.STRIPE_WEBHOOK_SECRET && client, 503);
  let event = stripe.webhooks.constructEvent(
    req.body,
    req.headers["stripe-signature"],
    env.STRIPE_WEBHOOK_SECRET,
  );
  let s = event.data.object;
  if (
    ["checkout.session.completed", "checkout.session.expired"].includes(
      event.type,
    )
  ) {
    await client.withSession((session) =>
      session.withTransaction(async () => {
        let o = await c("orders").findOne(
          { _id: s.client_reference_id, status: "pending" },
          { session },
        );
        if (!o) return;
        let paid = event.type === "checkout.session.completed";
        ensure(
          s.amount_total === o.amount * 100 &&
            s.currency === "bdt" &&
            (!paid || s.payment_status === "paid"),
        );
        let paymentStatus = paid ? "paid" : "failed";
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
          { $set: { status: paid ? "confirmed" : "cancelled", paymentStatus } },
          { session },
        );
        await c("payments").insertOne(
          {
            _id: s.id,
            orderId: o._id,
            transactionId: s.payment_intent || s.id,
            buyerId: o.buyerId,
            sellerId: o.sellerId,
            amount: o.amount,
            status: paymentStatus,
            method: "Stripe",
            createdAt: new Date(),
          },
          { session },
        );
      }),
    );
  }
  res.json(true);
}
export default function payments(app) {
  app.post("/api/checkout", async ({ uid, body }, res) => {
    ensure(stripe && env.STRIPE_WEBHOOK_SECRET, 503, "Checkout unavailable");
    let address = text.parse(body.address),
      id = crypto.randomUUID();
    let item = await c("listings").findOneAndUpdate(
      { _id: String(body.id), sellerId: { $ne: uid }, status: "approved" },
      { $set: { status: "reserved", reservation: id } },
    );
    ensure(item, 409, "Listing unavailable");
    try {
      await c("orders").insertOne({
        _id: id,
        buyerId: uid,
        sellerId: item.sellerId,
        listingId: item._id,
        title: item.title,
        amount: item.price,
        address,
        status: "pending",
        paymentStatus: "unpaid",
        createdAt: new Date(),
      });
      let checkout = await stripe.checkout.sessions.create(
        {
          mode: "payment",
          payment_method_types: ["card"],
          client_reference_id: id,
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
          success_url: origin + "/dashboard/user/orders",
          cancel_url: origin + "/browse",
        },
        { idempotencyKey: id },
      );
      res.json({ url: checkout.url });
    } catch (err) {
      if (err.type === "StripeInvalidRequestError") {
        await c("orders").updateOne(
          { _id: id },
          { $set: { status: "cancelled" } },
        );
        await c("listings").updateOne(
          { reservation: id },
          { $set: { status: "approved" }, $unset: { reservation: "" } },
        );
      }
      throw err;
    }
  });
}
