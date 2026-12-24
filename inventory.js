import { z } from "zod";
import { role } from "./auth.js";
import { text, photo } from "./profiles.js";
import { c, ensure } from "./db.js";
export default function inventory(app) {
  app.post("/api/inventory", role("seller"), async ({ uid, body }, res) => {
    let key = {
      _id: String(body.id),
      sellerId: uid,
      status: { $in: ["pending", "approved", "rejected"] },
    };
    if (body.remove)
      return res.json(
        await c("listings").updateOne(key, { $set: { status: "removed" } }),
      );
    let fields = z
      .object({
        title: text,
        description: text,
        category: text,
        location: text,
        condition: z.enum(["Used", "New", "Like new", "Refurbished"]),
        price: z.coerce.number().int().positive().max(999999),
        image: photo,
      })
      .parse(body);
    ensure(
      await c("categories").findOne({ name: fields.category, active: true }),
    );
    let item = {
      ...fields,
      images: [fields.image],
      sellerId: uid,
      status: "pending",
      updatedAt: new Date(),
    };
    if (body.id)
      ensure((await c("listings").updateOne(key, { $set: item })).matchedCount);
    else
      await c("listings").insertOne({
        ...item,
        _id: crypto.randomUUID(),
        createdAt: new Date(),
        views: 0,
      });
    res.json(true);
  });
}
