import { notify } from "./notifications.js";
import { c, ensure } from "./db.js";
import { text } from "./profiles.js";
export default function orders(app) {
  app.post(
    "/api/order",
    async ({ uid, me, body: { id, action, rating, comment } }, res) => {
      ensure(typeof id === "string");
      if (["ship", "seller delivered"].includes(action))
        ensure(
          me.role === "seller" && me.sellerStatus === "approved",
          403,
          "Approved seller required",
        );
      if (action === "review") {
        let order = await c("orders").findOne({
          _id: id,
          buyerId: uid,
          status: "delivered",
          paymentStatus: "paid",
        });
        ensure(order && [1, 2, 3, 4, 5].includes(+rating));
        ensure(
          !(await c("reviews").findOne({ _id: id })),
          409,
          "Already reviewed",
        );
        await c("reviews").insertOne({
          _id: id,
          orderId: id,
          reviewerId: uid,
          sellerId: order.sellerId,
          listingId: order.listingId,
          rating: +rating,
          comment: text.parse(comment),
          createdAt: new Date(),
        });
      } else {
        const current = await c("orders").findOne({ _id: id });
        ensure(current);
        if (action === "seller delivered") {
          ensure(
            current.sellerId === uid &&
              current.status === "shipped" &&
              current.paymentStatus === "paid",
          );
          await c("orders").updateOne(
            { _id: id, status: "shipped" },
            { $set: { sellerDeliveredAt: new Date() } },
          );
          await notify(
            current.buyerId,
            current.title +
              " · Seller reports delivery. Confirm receipt to review.",
          );
          return res.json(true);
        }
        if (action === "request refund") {
          ensure(
            current.buyerId === uid &&
              current.status === "confirmed" &&
              current.paymentStatus === "paid",
          );
          await c("orders").updateOne(
            { _id: id, status: "confirmed" },
            { $set: { refundRequested: true } },
          );
          return res.json(true);
        }
        let shipping = action === "ship";
        ensure(shipping || action === "deliver");
        ensure(
          (
            await c("orders").updateOne(
              {
                _id: id,
                paymentStatus: "paid",
                ...(shipping
                  ? {
                      sellerId: uid,
                      status: "confirmed",
                      refundRequested: { $ne: true },
                    }
                  : { buyerId: uid, status: "shipped" }),
              },
              {
                $set: {
                  [shipping ? "shippedAt" : "deliveredAt"]: new Date(),
                  status: shipping ? "shipped" : "delivered",
                  updatedAt: new Date(),
                },
              },
            )
          ).matchedCount,
        );
      }
      if (action !== "review") {
        let order = await c("orders").findOne({ _id: id });
        await notify(
          action === "ship" ? order.buyerId : order.sellerId,
          order.title + " · " + order.status,
        );
      }
      res.json(true);
    },
  );
}
