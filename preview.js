import { createHash, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { samples, categories } from "./catalog.js";
import { ensure } from "./db.js";

// Isolated preview only. Never mount alongside MongoDB-backed accounts.
export function preview(app, config) {
  const [digest, key] = config.trim().split(":");
  if (![digest, key].every((x) => /^[a-f0-9]{64}$/.test(x))) return;
  const secret = Buffer.from(key, "hex");
  const user = {
    _id: "preview",
    name: "Demo Admin (read only)",
    email: "admin@bechedaw.example",
    role: "admin",
    wishlist: [],
  };
  const cookie = "__Host-bechedaw";
  const options = { secure: true, httpOnly: true, sameSite: "lax", path: "/" };
  app.use("/api", async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    const token = req.headers.cookie
      ?.split(/;\s*/)
      .find((x) => x.startsWith(cookie + "="))
      ?.slice(cookie.length + 1);
    if (
      token &&
      (await jwtVerify(token, secret, {
        algorithms: ["HS256"],
        subject: user._id,
      }).catch(() => null))
    )
      req.preview = token;
    next();
  });
  app.post("/api/auth/sign-in/email", async (req, res) => {
    const hash = createHash("sha256")
      .update(String(req.body?.password))
      .digest();
    ensure(
      timingSafeEqual(hash, Buffer.from(digest, "hex")) &&
        req.body?.email?.toLowerCase() === user.email,
      401,
      "Invalid email or password",
    );
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(user._id)
      .setIssuedAt()
      .setExpirationTime("4h")
      .sign(secret);
    res.cookie(cookie, token, { ...options, maxAge: 14400000 }).json({ user });
  });
  app.post("/api/auth/sign-out", (req, res) =>
    res.clearCookie(cookie, options).json(true),
  );
  app.get("/api/auth/get-session", (req, res) =>
    res.json(req.preview ? { user } : null),
  );
  app.get("/api/auth/token", (req, res) => {
    ensure(req.preview, 401, "Please sign in");
    res.json({ token: req.preview });
  });
  app.use("/api", (req, res, next) => {
    ensure(
      req.preview && req.headers.authorization === "Bearer " + req.preview,
      401,
      "Please sign in with the preview admin account",
    );
    ensure(
      req.method === "GET",
      403,
      "Read-only preview. Changes require a database connection.",
    );
    next();
  });
  app.get("/api/me", (req, res) => res.json(user));
  app.get("/api/dashboard", (req, res) =>
    res.json({
      users: [user],
      listings: samples,
      categories: categories.map((name) => ({ _id: name, name })),
      sellerApplications: [],
      orders: [],
      reviews: [],
      payments: [],
      months: [],
      wishlist: [],
      inventory: [{ _id: "approved", count: samples.length }],
    }),
  );
}
