import { ObjectId } from "mongodb";
import { c, ensure } from "./db.js";
import { role } from "./auth.js";
import { text } from "./profiles.js";
export default function admin(app) {
  app.post(
    "/api/admin",
    role("admin"),
    async ({ body: { action, id, name }, uid }, res) => {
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
        await c("listings").updateOne(
          { _id: id, status: { $nin: ["sold", "reserved"] } },
          {
            $set: action.includes("feature")
              ? { featured: action === "feature" }
              : { status: action },
          },
        );
      } else if (action === "delete review")
        await c("reviews").deleteOne({ _id: id });
      else if (action === "category")
        await c("categories").updateOne(
          { _id: text.parse(name) },
          { $set: { name: name.trim(), active: true } },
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
