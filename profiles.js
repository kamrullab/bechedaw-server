import { role } from "./auth.js";
import { z } from "zod";
import { c, ensure } from "./db.js";
export const text = z.string().trim().min(2).max(2000);
export const photo = z.url({ protocol: /^https$/ });
export default function profiles(app) {
  app.get("/api/document/:id", role("admin"), async (req, res) => {
    const record = await c("sellerApplications").findOne({
      _id: req.params.id,
    });
    ensure(record?.document, 404, "No uploaded document");
    res
      .set("Cache-Control", "private, no-store")
      .json({ document: record.document });
  });
  app.get("/api/me", ({ me }, res) => res.json(me));
  app.post("/api/profile", async ({ body, me }, res) => {
    const patch = z
      .object({
        name: text,
        image: photo,
        phone: z
          .string()
          .trim()
          .regex(/^\+?[\d ()-]{7,20}$/),
        address: text,
        businessName: text.optional(),
        businessDescription: text.optional(),
      })
      .parse(body);
    await c("users").updateOne(
      { _id: me._id },
      { $set: { ...patch, updatedAt: new Date() } },
    );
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
    const fields = z
      .object({
        businessName: text,
        businessDescription: text,
        document: z
          .string()
          .max(1900000)
          .regex(/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/),
      })
      .parse(body);
    await c("sellerApplications").updateOne(
      { _id: uid },
      {
        $set: {
          ...fields,
          userId: uid,
          status: "pending",
          createdAt: new Date(),
        },
        $unset: { reviewedAt: "", reviewedBy: "" },
      },
      { upsert: true },
    );
    await c("users").updateOne(
      { _id: me._id },
      {
        $set: {
          sellerStatus: "pending",
          businessName: fields.businessName,
          businessDescription: fields.businessDescription,
        },
      },
    );
    res.json(true);
  });
}
