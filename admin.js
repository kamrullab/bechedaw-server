import { notify } from "./notifications.js";
import { ObjectId } from "mongodb";
import { c, ensure } from "./db.js";
import { role } from "./auth.js";
import { text, photo } from "./profiles.js";
export default function admin(app) {
  app.post(
    "/api/admin",
    role("admin"),
    async (
      { body: { action, id, name, description, image, active }, uid },
      res,
    ) => {
      ensure(typeof id === "string");
      if (["approve", "reject", "promote", "ban", "unban"].includes(action)) {
        let status = action === "reject" ? "rejected" : "approved";
        let patch = ["ban", "unban"].includes(action)
          ? { isBanned: action === "ban" }
          : {
              role: status === "approved" ? "seller" : "user",
              sellerStatus: status,
            };
        ensure(
          (
            await c("users").updateOne(
              { _id: new ObjectId(id), role: { $ne: "admin" } },
              { $set: patch },
            )
          ).matchedCount,
        );
        await notify(id, "Account update: " + (patch.sellerStatus || action));
        if (patch.role || patch.isBanned !== undefined) {
          if (patch.isBanned === true || patch.sellerStatus === "rejected")
            await c("listings").updateMany(
              { sellerId: id, status: "approved" },
              { $set: { status: "suspended" } },
            );
          if (patch.isBanned === false || patch.sellerStatus === "approved")
            await c("listings").updateMany(
              { sellerId: id, status: "suspended" },
              { $set: { status: "pending" } },
            );
        }
        if (patch.role)
          await c("sellerApplications").updateOne(
            { _id: id },
            { $set: { status, reviewedBy: uid, reviewedAt: new Date() } },
          );
      } else if (
        ["approved", "rejected", "removed", "feature", "unfeature"].includes(
          action,
        )
      ) {
        const item = await c("listings").findOne({
          _id: id,
          status: { $nin: ["sold", "reserved", "removed"] },
        });
        ensure(item, 409, "Listing cannot be changed");
        if (action === "approved")
          ensure(
            await c("users").findOne({
              _id: new ObjectId(item.sellerId),
              role: "seller",
              sellerStatus: "approved",
              isBanned: { $ne: true },
            }),
          );
        await notify(item.sellerId, item.title + " · " + action);
        await c("listings").updateOne(
          { _id: id, status: { $nin: ["sold", "reserved"] } },
          {
            $set: action.includes("feature")
              ? { featured: action === "feature" }
              : { status: action },
          },
        );
      } else if (action === "delete review")
        await c("reviews").updateOne(
          { _id: id },
          { $set: { removed: true, comment: "Review removed" } },
        );
      else if (action === "category")
        await c("categories").updateOne(
          { _id: text.parse(name) },
          {
            $set: {
              name: name.trim(),
              active: active !== "Inactive",
              description: text.parse(description || name),
              ...(image
                ? {
                    image: /^\/\d+\.jpg$/.test(image)
                      ? image
                      : photo.parse(image),
                  }
                : {}),
            },
            $setOnInsert: { createdAt: new Date() },
          },
          { upsert: true },
        );
      else if (action === "delete category") {
        ensure(!(await c("listings").findOne({ category: id })));
        await c("categories").deleteOne({ _id: id });
      } else ensure(false);
      res.json(true);
    },
  );
}
