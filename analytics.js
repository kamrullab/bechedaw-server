import { c } from "./db.js";
const countBy = (name, match, field) =>
  c(name)
    .aggregate([
      { $match: match },
      { $group: { _id: "$" + field, count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ])
    .toArray();
export async function analytics({ admin, seller, uid, scope }) {
  const result = {};
  const orders = await c("orders")
    .aggregate([
      { $match: scope },
      {
        $group: {
          _id: null,
          orders: { $sum: 1 },
          revenue: {
            $sum: {
              $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$amount", 0],
            },
          },
          awaitingShipment: {
            $sum: { $cond: [{ $eq: ["$status", "confirmed"] }, 1, 0] },
          },
        },
      },
    ])
    .toArray();
  Object.assign(
    result,
    orders[0] || { orders: 0, revenue: 0, awaitingShipment: 0 },
  );
  delete result._id;
  if (!admin) {
    const [user] = await c("users")
      .aggregate([
        { $match: { $expr: { $eq: [{ $toString: "$_id" }, uid] } } },
        { $project: { wishlist: { $size: { $ifNull: ["$wishlist", []] } } } },
      ])
      .toArray();
    result.saved = user?.wishlist || 0;
  }
  if (admin || seller) {
    result.listings = await c("listings").countDocuments(scope);
    result.categories = await c("listings")
      .aggregate([
        { $match: scope },
        { $group: { _id: "$category", count: { $sum: 1 } } },
        {
          $lookup: {
            from: "categories",
            localField: "_id",
            foreignField: "name",
            as: "category",
          },
        },
        { $project: { count: 1, active: { $first: "$category.active" } } },
        { $sort: { count: -1 } },
        { $limit: 6 },
      ])
      .toArray();
    result.listingTrend = await countByDate("listings", scope, "createdAt");
  }
  if (admin) {
    result.users = await c("users").countDocuments();
    result.sellers = await c("users").countDocuments({ role: "seller" });
    result.applications = await countBy("sellerApplications", {}, "status");
    result.approvals = await countByDate(
      "sellerApplications",
      { status: "approved" },
      "reviewedAt",
    );
  }
  result.orderTrend = await countByDate("orders", scope, "createdAt");
  return result;
}
function countByDate(collection, match, key) {
  return c(collection)
    .aggregate([
      { $match: match },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m", date: "$" + key } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: -1 } },
      { $limit: 12 },
    ])
    .toArray();
}
