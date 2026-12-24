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
        image: photo.or(z.string().regex(/^\/\d+\.jpg$/)),
        extraImages: z.array(photo).max(4).optional(),
      })
      .parse(body);
    ensure(
      await c("categories").findOne({ name: fields.category, active: true }),
    );
    let item = {
      ...fields,
      images: [fields.image, ...(fields.extraImages || [])],
      sellerId: uid,
      status: "pending",
      updatedAt: new Date(),
    };
    if (body.id) {
      const previous = await c("listings").findOneAndUpdate(key, {
        $set: item,
      });
      ensure(previous, 409, "This listing cannot be changed");
      if (previous.price > item.price)
        await c("users").updateMany(
          { wishlist: key._id },
          {
            $push: {
              notifications: {
                $each: [
                  {
                    message: item.title + " · Price reduced to ৳" + item.price,
                    createdAt: new Date(),
                  },
                ],
                $position: 0,
                $slice: 25,
              },
            },
          },
        );
    } else
      await c("listings").insertOne({
        ...item,
        _id: crypto.randomUUID(),
        createdAt: new Date(),
        views: 0,
      });
    res.json(true);
  });
}
