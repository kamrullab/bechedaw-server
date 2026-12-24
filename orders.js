import { c, ensure } from "./db.js";
import { text } from "./profiles.js";
export default function orders(app) {
  app.post(
    "/api/order",
    async ({ uid, body: { id, action, rating, comment } }, res) => {
      ensure(typeof id === "string");
      if (action === "review") {
        let order = await c("orders").findOne({
          _id: id,
          buyerId: uid,
          status: "delivered",
          paymentStatus: "paid",
        });
        ensure(order && [1, 2, 3, 4, 5].includes(+rating));
        await c("reviews").insertOne({
          _id: id,
          reviewerId: uid,
          sellerId: order.sellerId,
          listingId: order.listingId,
          rating: +rating,
          comment: text.parse(comment),
          createdAt: new Date(),
        });
      } else {
        let shipping = action === "ship";
        ensure(shipping || action === "deliver");
        ensure(
          (
            await c("orders").updateOne(
              {
                _id: id,
                paymentStatus: "paid",
                ...(shipping
                  ? { sellerId: uid, status: "confirmed" }
                  : { buyerId: uid, status: "shipped" }),
              },
              {
                $set: {
                  status: shipping ? "shipped" : "delivered",
                  updatedAt: new Date(),
                },
              },
            )
          ).matchedCount,
        );
      }
      res.json(true);
    },
  );
}
