import { c } from "./db.js";
export default function dashboard(app) {
  app.get("/api/dashboard", async ({ uid, me }, res) => {
    const admin = me.role === "admin",
      seller = me.role === "seller" && me.sellerStatus === "approved";
    let scope = admin ? {} : seller ? { sellerId: uid } : { buyerId: uid };
    let data = {};
    for (let [key, filter] of Object.entries({
      orders: { buyerId: uid },
      reviews: { reviewerId: uid },
      payments: { $or: [{ buyerId: uid }, { sellerId: uid }] },
      ...(seller
        ? { listings: { sellerId: uid }, sales: { sellerId: uid } }
        : {}),
      ...(admin
        ? {
            users: {},
            sellerApplications: {},
            categories: {},
            listings: {},
            orders: {},
            reviews: {},
            payments: {},
          }
        : {}),
    })) {
      data[key] = await c(key === "sales" ? "orders" : key)
        .find(filter)
        .sort({ createdAt: -1 })
        .limit(100)
        .toArray();
    }
    data.wishlist = await c("listings")
      .find({ _id: { $in: me.wishlist || [] }, status: "approved" })
      .toArray();
    data.months = await c("orders")
      .aggregate([
        { $match: { ...scope, paymentStatus: "paid" } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
            total: { $sum: "$amount" },
            orders: { $sum: 1 },
          },
        },
        { $sort: { _id: -1 } },
      ])
      .toArray();
    if (seller || admin)
      data.inventory = await c("listings")
        .aggregate([
          { $match: scope },
          { $group: { _id: "$status", count: { $sum: 1 } } },
        ])
        .toArray();
    res.json(data);
  });
}
