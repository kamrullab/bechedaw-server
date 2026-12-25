import { notify } from "./notifications.js";
import { ObjectId } from "mongodb";
import { client, c, ensure } from "./db.js";
import { role } from "./auth.js";
import { text, photo } from "./profiles.js";

async function manageAccount({ action, id }, uid, session) {
  ensure(ObjectId.isValid(id) && id !== uid);
  const key = { _id: new ObjectId(id), role: { $ne: "admin" } };
  const user = await c("users").findOne(key, { session });
  ensure(user, 404, "Account unavailable");
  let patch;
  if (["ban", "unban"].includes(action)) patch = { isBanned: action === "ban" };
  else {
    if (action === "promote")
      ensure(user.role === "user", 409, "Already a seller");
    else
      ensure(
        user.sellerStatus === "pending",
        409,
        "Application already reviewed",
      );
    const approved = action !== "reject";
    patch = {
      role: approved ? "seller" : "user",
      sellerStatus: approved ? "approved" : "rejected",
    };
    const review = await c("sellerApplications").updateOne(
      { _id: id, status: "pending" },
      {
        $set: {
          status: patch.sellerStatus,
          reviewedBy: uid,
          reviewedAt: new Date(),
        },
      },
      { session },
    );
    ensure(
      action === "promote" || review.matchedCount,
      409,
      "Application unavailable",
    );
  }
  await c("users").updateOne(
    key,
    { $set: { ...patch, updatedAt: new Date() } },
    { session },
  );
  if (patch.isBanned)
    await c("listings").updateMany(
      { sellerId: id, status: "approved" },
      { $set: { status: "suspended" } },
      { session },
    );
  if (action === "unban" && user.sellerStatus === "approved")
    await c("listings").updateMany(
      { sellerId: id, status: "suspended" },
      { $set: { status: "pending" } },
      { session },
    );
  await notify(
    id,
    "Account update · " + (patch.sellerStatus || action),
    session,
  );
}
async function category(
  { action, id, name, description, image, active },
  session,
) {
  const old = id
    ? await c("categories").findOne({ _id: id }, { session })
    : null;
  if (id) ensure(old, 404, "Category not found");
  if (action === "delete category") {
    ensure(
      old &&
        !(await c("listings").findOne({ category: old.name }, { session })),
      409,
      "This category has listings and cannot be deleted.",
    );
    await c("categories").deleteOne({ _id: id }, { session });
    return;
  }
  const fields = {
    name: text.max(80).parse(name),
    active: active !== "Inactive",
    description: text.parse(description || name),
  };
  if (image)
    fields.image = /^\/\d+\.jpg$/.test(image) ? image : photo.parse(image);
  if (!old) {
    await c("categories").insertOne(
      { _id: crypto.randomUUID(), ...fields, createdAt: new Date() },
      { session },
    );
    return;
  }
  await c("categories").updateOne({ _id: id }, { $set: fields }, { session });
  if (old.name !== fields.name)
    await c("listings").updateMany(
      { category: old.name },
      { $set: { category: fields.name, categoryId: id } },
      { session },
    );
}
export default function admin(app) {
  app.post("/api/admin", role("admin"), async ({ body, uid }, res) => {
    const { action, id } = body;
    ensure(typeof id === "string");
    await client.withSession((session) =>
      session.withTransaction(async () => {
        if (["approve", "reject", "promote", "ban", "unban"].includes(action))
          return manageAccount(body, uid, session);
        if (["category", "delete category"].includes(action))
          return category(body, session);
        if (action === "delete review") {
          ensure(
            (
              await c("reviews").updateOne(
                { _id: id },
                { $set: { removed: true, comment: "Review removed" } },
                { session },
              )
            ).matchedCount,
          );
          return;
        }
        ensure(
          ["approved", "rejected", "removed", "feature", "unfeature"].includes(
            action,
          ),
        );
        const item = await c("listings").findOne(
          {
            _id: id,
            status: { $in: ["pending", "approved", "rejected", "suspended"] },
          },
          { session },
        );
        ensure(item, 409, "Listing cannot be changed");
        const feature = action.includes("feature");
        if (feature)
          ensure(
            item.status === "approved",
            409,
            "Approve this listing before featuring it",
          );
        if (action === "approved") {
          ensure(
            await c("users").findOne(
              {
                _id: new ObjectId(item.sellerId),
                role: "seller",
                sellerStatus: "approved",
                isBanned: { $ne: true },
              },
              { session },
            ),
            409,
            "Seller unavailable",
          );
          ensure(
            await c("categories").findOne(
              { name: item.category, active: true },
              { session },
            ),
            409,
            "Category is inactive",
          );
        }
        const patch = feature
          ? { featured: action === "feature" }
          : { status: action };
        await c("listings").updateOne(
          { _id: id },
          { $set: { ...patch, updatedAt: new Date() } },
          { session },
        );
        await notify(item.sellerId, item.title + " · " + action, session);
      }),
    );
    res.json(true);
  });
}
