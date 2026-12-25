import assert from "node:assert/strict";
import { test } from "node:test";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { randomBytes } from "node:crypto";
test("Marketplace role lifecycle", async (t) => {
  const mongo = await MongoMemoryReplSet.create({
    binary: { version: process.env.MONGOMS_VERSION || "7.0.14" },
    replSet: { count: 1 },
  });
  t.after(() => mongo.stop());
  Object.assign(process.env, {
    VERCEL: "1",
    MONGODB_URI: mongo.getUri(),
    BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
    BETTER_AUTH_URL: "http://localhost:3000",
    STRIPE_SECRET_KEY: "sk_test_local",
    STRIPE_WEBHOOK_SECRET: "whsec_local",
  });
  const { default: app } = await import("./index.js");
  const { client, c } = await import("./db.js");
  const http = app.listen(0, "127.0.0.1");
  t.after(async () => {
    http.close();
    await client.close();
  });
  await new Promise((r) => http.once("listening", r));
  const url = "http://127.0.0.1:" + http.address().port + "/api/";
  async function account(name, wantsSeller = false) {
    let headers = {
      "content-type": "application/json",
      origin: "http://localhost:3000",
    };
    async function api(path, body, status = 200) {
      let response = await fetch(url + path, {
        headers,
        ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
      });
      if (response.headers.get("content-type")?.includes("application/pdf"))
        return Buffer.from(await response.arrayBuffer());
      let json = await response.json();
      assert.equal(response.status, status, path + " " + json?.message);

      if (response.headers.has("set-cookie"))
        headers.cookie = response.headers
          .getSetCookie()
          .map((s) => s.split(";")[0])
          .join("; ");
      return json;
    }
    const email = name + "@example.com";
    await api("auth/sign-up/email", {
      name,
      email,
      wantsSeller,
      password: "Demo12345",
      image: "https://example.com/avatar.jpg",
    });
    await api("auth/sign-in/email", { email, password: "Demo12345" });
    headers.authorization = "Bearer " + (await api("auth/token")).token;
    assert.equal((await api("me")).role, wantsSeller ? "seller" : "user");
    return api;
  }
  const admin = await account("Admin"),
    seller = await account("Seller"),
    buyer = await account("Buyer");
  await c("users").updateOne(
    { email: "Admin@example.com".toLowerCase() },
    { $set: { role: "admin" } },
  );
  const pending = await account("Pending", true);
  assert.equal((await pending("me")).sellerStatus, "pending");
  assert.equal(
    await c("sellerApplications").countDocuments({ status: "pending" }),
    1,
  );
  await buyer("admin", {}, 403);
  const pendingId = (await pending("me"))._id;
  await admin("admin", { action: "reject", id: pendingId });
  assert.equal((await pending("me")).role, "user");
  assert.ok(
    (await admin("dashboard")).sellers.some(
      (x) => x.sellerStatus === "rejected",
    ),
  );
  await admin("admin", { action: "approve", id: pendingId }, 409);
  await buyer("listings?min=1000&max=20", null, 400);
  await admin("admin", { action: "category", id: "", name: "Books" });
  await seller("apply", {
    businessName: "Local",
    businessDescription: "Books",
    document: "data:image/png;base64,AAAA",
  });
  await seller("inventory", {}, 403);
  const id = (await seller("me"))._id;
  await admin("admin", { action: "approve", id });
  await seller("inventory", {
    title: "Novel",
    description: "Original edition",
    price: 500,
    category: "Books",
    condition: "Used",
    location: "Dhaka",
    image: "https://example.com/book.jpg",
  });
  const item = (await seller("dashboard")).listings[0];
  assert.equal((await buyer("listings")).count, 0);
  await admin("admin", { action: "approved", id: item._id });
  assert.equal((await buyer("listings?q=Novel")).count, 1);
  assert.equal((await buyer("listings/" + item._id)).seller.name, "Seller");
  await buyer("wishlist", { id: item._id });
  assert.equal((await buyer("dashboard")).wishlist.length, 1);
  const { stripe } = await import("./payments.js");
  let session;
  stripe.checkout.sessions.create = async (args) => {
    assert.deepEqual(args.allowed_payment_method_types, ["card"]);
    assert.equal(args.payment_method_types, undefined);
    session = {
      id: "cs_test_" + args.client_reference_id,
      client_reference_id: args.client_reference_id,
      payment_status: "paid",
      amount_total: args.line_items[0].price_data.unit_amount,
      currency: "bdt",
      payment_intent: "pi_test_" + args.client_reference_id,
    };
    return { id: session.id, url: "https://example.com/checkout" };
  };
  const purchase = { id: item._id, price: 1, address: "10 Dhaka" };
  await seller("checkout", purchase, 409);
  await buyer("checkout", purchase);
  assert.equal(session.amount_total, 50000);
  await buyer("checkout", purchase, 409);
  for (const patch of [
    { id: "cs_test_mismatch" },
    { amount_total: 1 },
    { currency: "usd" },
    { payment_status: "unpaid" },
  ]) {
    const body = JSON.stringify({
      type: "checkout.session.completed",
      data: { object: { ...session, ...patch } },
    });
    const signature = stripe.webhooks.generateTestHeaderString({
      payload: body,
      secret: "whsec_local",
    });
    const result = await fetch(url + "webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "stripe-signature": signature,
      },
      body,
    });
    assert.equal(result.status, 400);
  }
  assert.equal(await c("payments").countDocuments({ status: "paid" }), 0);
  const payload = JSON.stringify({
    type: "checkout.session.completed",
    data: { object: session },
  });
  const signature = stripe.webhooks.generateTestHeaderString({
    payload,
    secret: "whsec_local",
  });
  for (const sig of ["invalid", signature, signature]) {
    const r = await fetch(url + "webhook", {
      method: "POST",
      headers: { "content-type": "application/json", "stripe-signature": sig },
      body: payload,
    });
    assert.equal(r.status, sig === "invalid" ? 400 : 200);
  }
  assert.equal(await c("payments").countDocuments({ status: "paid" }), 1);
  const order = { id: session.client_reference_id };
  assert.equal(
    (await buyer("receipt/" + order.id)).subarray(0, 4).toString(),
    "%PDF",
  );
  await pending("receipt/" + order.id, null, 404);
  await buyer("order", { ...order, action: "ship" }, 403);
  await buyer("order", { ...order, action: "deliver" }, 400);
  await seller("order", { ...order, action: "ship" });
  await seller("order", { ...order, action: "seller delivered" });
  await buyer("order", { ...order, action: "deliver" });
  const review = {
    ...order,
    action: "review",
    rating: 5,
    comment: "Great service",
  };
  await buyer("order", review);
  await buyer("order", review, 409);
  assert.equal((await admin("dashboard")).analytics.revenue, 500);
  await seller("inventory", {
    title: "Second book",
    description: "Edition",
    price: 600,
    category: "Books",
    condition: "Used",
    location: "Dhaka",
    image: "https://example.com/book.jpg",
  });
  const second = (await seller("dashboard")).listings[0];
  await admin("admin", { action: "approved", id: second._id });
  await buyer("checkout", { ...purchase, id: second._id });
  const event = JSON.stringify({
    type: "checkout.session.completed",
    data: { object: session },
  });
  assert.equal(
    (
      await fetch(url + "webhook", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "stripe-signature": stripe.webhooks.generateTestHeaderString({
            payload: event,
            secret: "whsec_local",
          }),
        },
        body: event,
      })
    ).status,
    200,
  );
  const refundId = session.client_reference_id;
  await buyer("order", { id: refundId, action: "request refund" });
  await seller("order", { id: refundId, action: "ship" }, 400);
  stripe.refunds.create = async () => ({ id: "re_test", status: "succeeded" });
  await admin("refund", { id: refundId });
  await admin("refund", { id: refundId }, 409);
  assert.equal((await admin("dashboard")).analytics.revenue, 500);
  await admin("admin", { action: "ban", id });
  await seller("dashboard", null, 403);
});
