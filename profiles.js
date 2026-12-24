import { z } from "zod";
import { c, ensure } from "./db.js";
export const text = z.string().trim().min(2).max(2000);
export const photo = z.url({ protocol: /^https$/ });
export default function profiles(app) {
  app.get("/api/me", ({ me }, res) => res.json(me));
  app.post("/api/profile", async ({ body, me }, res) => {
    const patch = z
      .object({
        name: text,
        image: photo,
        phone: text,
        address: text,
        businessName: text.optional(),
        businessDescription: text.optional(),
      })
      .parse(body);
    await c("users").updateOne({ _id: me._id }, { $set: patch });
    res.json(patch);
  });
  app.post("/api/wishlist", async ({ me, body: { id } }, res) => {
    ensure(
      typeof id === "string" &&
        (await c("listings").findOne({ _id: id, status: "approved" })),
    );
    await c("users").updateOne(
      { _id: me._id },
      { [me.wishlist?.includes(id) ? "$pull" : "$addToSet"]: { wishlist: id } },
    );
    res.json(true);
  });
  app.post("/api/apply", async ({ me, uid, body }, res) => {
    ensure(me.role === "user" && me.sellerStatus !== "pending");
    const fields =
      body.registration === true
        ? {}
        : z
            .object({
              businessName: text,
              businessDescription: text,
              document: photo,
            })
            .parse(body);
    await c("sellerApplications").updateOne(
      { _id: uid },
      { $set: { ...fields, status: "pending", createdAt: new Date() } },
      { upsert: true },
    );
    await c("users").updateOne(
      { _id: me._id },
      {
        $set: {
          sellerStatus: "pending",
          ...(body.registration === true ? { role: "seller" } : {}),
        },
      },
    );
    res.json(true);
  });
}
