import { catalogPage } from "./catalog-page.js";
import { ObjectId } from "mongodb";
import { c, db, escapeText, ensure } from "./db.js";
import { samples, categories } from "./catalog.js";
export default function browse(app) {
  app.get("/api/testimonials", async (req, res) =>
    res.json(
      db
        ? await c("reviews")
            .find({ rating: { $gte: 4 }, removed: { $ne: true } })
            .project({ rating: 1, comment: 1 })
            .sort({ createdAt: -1 })
            .limit(3)
            .toArray()
        : [],
    ),
  );
  app.get("/api/categories", async (req, res) =>
    res.json(
      db
        ? await c("categories").find({ active: true }).toArray()
        : categories.map((name) => ({ name })),
    ),
  );
  app.get("/api/listings", async (req, res) => {
    const q = req.query;
    res.vary("Accept");
    const send = data => q.format !== "json" && req.accepts(["json", "html"]) === "html"
      ? res.send(catalogPage(req, data)) : res.json(data);
    let filter = {
      status: "approved",
      price: { $gte: Number(q.min || 0), $lte: Number(q.max || 1e10) },
      location: { $regex: escapeText(q.location), $options: "i" },
    };
    ensure(
      Number.isFinite(filter.price.$gte) &&
        Number.isFinite(filter.price.$lte) &&
        filter.price.$gte >= 0 &&
        filter.price.$lte >= filter.price.$gte,
      400,
      "Enter a valid minimum and maximum price",
    );
    ensure(
      !q.sort || ["low", "high", "popular", "newest"].includes(q.sort),
      400,
      "Invalid sort order",
    );
    if (q.q)
      filter.$or = ["title", "description"].map((k) => ({
        [k]: { $regex: escapeText(q.q), $options: "i" },
      }));
    for (let k of ["category", "condition"]) if (q[k]) filter[k] = String(q[k]);
    if (q.featured) filter.featured = true;
    let sort = {
        low: { price: 1 },
        high: { price: -1 },
        popular: { views: -1 },
      }[q.sort] || { createdAt: -1 },
      skip = (Math.max(1, parseInt(q.page) || 1) - 1) * 8;
    if (db)
      return send({
        items: await c("listings")
          .find(filter)
          .sort({ ...sort, _id: 1 })
          .skip(skip)
          .limit(8)
          .toArray(),
        count: await c("listings").countDocuments(filter),
      });
    let rows = samples.filter(
      (x) =>
        (!q.featured || x.featured) &&
        (!q.category || x.category === q.category) &&
        (!q.condition || x.condition === q.condition) &&
        x.price >= filter.price.$gte &&
        x.price <= filter.price.$lte &&
        new RegExp(escapeText(q.location), "i").test(x.location) &&
        new RegExp(escapeText(q.q), "i").test(x.title + " " + x.description),
    );
    if (sort.price) rows.sort((a, b) => (a.price - b.price) * sort.price);
    send({
      items: rows.slice(skip, skip + 8),
      count: rows.length,
      preview: true,
    });
  });
  app.get("/api/listings/:id", async ({ params: { id } }, res) => {
    let item = db
      ? await c("listings").findOneAndUpdate(
          { _id: id, status: "approved" },
          { $inc: { views: 1 } },
          { returnDocument: "after" },
        )
      : samples.find((x) => x._id === id);
    ensure(item, 404, "Listing unavailable");
    if (db) {
      const seller = await c("users").findOne(
        {
          _id: new ObjectId(item.sellerId),
          isBanned: { $ne: true },
          sellerStatus: "approved",
        },
        { projection: { name: 1, image: 1, businessName: 1 } },
      );
      ensure(seller, 404, "Seller unavailable");
      const match = { sellerId: item.sellerId, removed: { $ne: true } };
      const [score] = await c("reviews")
        .aggregate([
          { $match: match },
          {
            $group: {
              _id: null,
              rating: { $avg: "$rating" },
              count: { $sum: 1 },
            },
          },
        ])
        .toArray();
      item.seller = { ...seller, ...score };
      item.reviews = await c("reviews")
        .find(match)
        .project({ rating: 1, comment: 1 })
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray();
    }
    res.json(item);
  });
}
