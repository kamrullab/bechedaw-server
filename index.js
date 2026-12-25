import { preview } from "./preview.js";
import receipt from "./receipt.js";
import orders from "./orders.js";
import payments, { webhook } from "./payments.js";
import dashboard from "./dashboard.js";
import profiles from "./profiles.js";
import inventory from "./inventory.js";
import admin from "./admin.js";
import express from "express";
import { mount, mountAuth } from "./auth.js";
import browse from "./browse.js";
import assistant from "./assistant.js";
const app = express();
app.disable("x-powered-by");
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});
app.post("/api/webhook", express.raw({ type: "application/json" }), webhook);
mountAuth(app);
app.use(express.json({ limit: "2mb" }));
browse(app);
assistant(app);
if (!process.env.MONGODB_URI && process.env.PREVIEW_ADMIN)
  preview(app, process.env.PREVIEW_ADMIN);
mount(app);
for (const route of [
  receipt,
  orders,
  payments,
  dashboard,
  profiles,
  inventory,
  admin,
])
  route(app);
app.use((err, req, res, next) => {
  if (err.code === 11000)
    return res.status(409).json({ message: "This record already exists." });
  if (err.name === "ZodError")
    return res
      .status(400)
      .json({ message: "Check " + err.issues[0].path.join(".") });
  res.status(err.status || 500).json({
    message: err.status ? err.message : "Service unavailable. Try again later.",
  });
});
if (!process.env.VERCEL) app.listen(process.env.PORT || 4000);
export default app;
