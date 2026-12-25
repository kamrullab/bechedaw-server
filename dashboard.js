import { c } from "./db.js";
import { analytics } from "./analytics.js";
export default function dashboard(app) {
  app.get("/api/dashboard", async ({ uid, me }, res) => {
    const admin = me.role === "admin",
      seller = me.role === "seller" && me.sellerStatus === "approved";
    let scope = admin ? {} : seller ? { sellerId: uid } : { buyerId: uid };
    let data = { analytics: await analytics({ admin, seller, uid, scope }) };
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
        .project({ notifications: 0, document: 0, wishlist: 0 })
        .toArray();
    }
    if (admin) {
      const byId = new Map(data.users.map((u) => [String(u._id), u]));
      data.sellers = data.users.filter(
        (u) => u.role === "seller" || u.sellerStatus,
      );
      data.sellerApplications = data.sellerApplications.map((a) => ({
        ...a,
        name: byId.get(a._id)?.name,
        email: byId.get(a._id)?.email,
      }));
      for (const p of data.payments) {
        p.buyerName = byId.get(p.buyerId)?.name;
        p.sellerName = byId.get(p.sellerId)?.name;
      }
    }
    if (!admin)
      data.listings = data.listings?.filter((x) => x.status !== "removed");
    if (seller)
      data.feedback = await c("reviews").find({ sellerId: uid }).toArray();
    data.wishlist = await c("listings")
      .find({ _id: { $in: me.wishlist || [] }, status: "approved" })
      .toArray();
    data.months = await c("orders")
      .aggregate([
        { $match: { ...scope, paymentStatus: "paid" } },
        {
          $group: {
            _id: {
              $dateToString: {
                format: "%Y-%m",
                date: { $ifNull: ["$paidAt", "$createdAt"] },
              },
            },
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
