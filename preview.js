import { createHash, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { samples, categories } from "./catalog.js";
import { ensure } from "./db.js";

// Mount on a dedicated router. Only the in-memory catalog is available here.
export function preview(app, config, publicDemo = false) {
  const [digest, key] = config.trim().split(":");
  if (![digest, key].every((x) => /^[a-f0-9]{64}$/.test(x))) return;
  const secret = Buffer.from(key, "hex");
  const user = {
    _id: "preview",
    name: "Demo Admin (read only)",
    image: "/favicon.svg",
    email: publicDemo ? "demo-admin@bechedaw.example" : "admin@bechedaw.example",
    role: "admin",
    wishlist: [],
  };
  const accounts = [{ user, digest }];
  if (publicDemo) {
    for (const name of ["Seller", "Buyer"]) {
      const seller = name === "Seller";
      accounts.push({
        digest: createHash("sha256").update("Bechedaw" + name + "26").digest("hex"),
        user: {
          ...user,
          name: "Demo " + name + " (read only)",
          email: "demo-" + name.toLowerCase() + "@bechedaw.example",
          role: seller ? "seller" : "user",
          ...(seller ? { sellerStatus: "approved", businessName: "Dhaka Finds" }
            : { wishlist: ["0", "5", "demo-2"] }),
        },
      });
    }
  }
  const cookie = publicDemo ? "__Host-bechedaw-demo" : "__Host-bechedaw";
  const options = { secure: true, httpOnly: true, sameSite: "lax", path: "/" };
  app.use("/", async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    const token = req.headers.cookie
      ?.split(/;\s*/)
      .find((x) => x.startsWith(cookie + "="))
      ?.slice(cookie.length + 1);
    if (token) {
      const verified = await jwtVerify(token, secret, {
        algorithms: ["HS256"], subject: "preview",
      }).catch(() => null);
      if (verified) {
        const role = verified.payload.role ?? "admin";
        req.previewUser = accounts.find(a => a.user.role === role)?.user;
        if (req.previewUser) req.preview = token;
      }
    }
    next();
  });
  app.post("/auth/sign-in/email", async (req, res) => {
    const email = String(req.body?.email).trim().toLowerCase();
    const account = accounts.find(a => a.user.email === email);
    const hash = createHash("sha256")
      .update(String(req.body?.password))
      .digest();
    ensure(
      account && timingSafeEqual(hash, Buffer.from(account.digest, "hex")),
      401,
      "Invalid email or password",
    );
    const { user } = account;
    const token = await new SignJWT({ role: user.role })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(user._id)
      .setIssuedAt()
      .setExpirationTime("4h")
      .sign(secret);
    res.cookie(cookie, token, { ...options, maxAge: 14400000 }).json({ user });
  });
  app.post("/auth/sign-out", (req, res) =>
    res.clearCookie(cookie, options).json(true),
  );
  app.get("/auth/get-session", (req, res) =>
    res.json(req.preview ? { user: req.previewUser } : null),
  );
  app.get("/auth/token", (req, res) => {
    ensure(req.preview, 401, "Please sign in");
    res.json({ token: req.preview });
  });
  app.use("/", (req, res, next) => {
    ensure(
      req.preview && req.headers.authorization === "Bearer " + req.preview,
      401,
      "Please sign in with the demo account",
    );
    ensure(
      req.method === "GET",
      403,
      "This demo is read-only.",
    );
    next();
  });
  app.get("/me", (req, res) => res.json(req.previewUser));
  app.get("/dashboard", (req, res) => {
    const viewer = req.previewUser;
    const sale = {
      _id: "sample-order", status: "delivered", paymentStatus: "paid",
      title: samples[0].title, amount: samples[0].price, image: samples[0].images[0],
      buyerName: "Demo Buyer", sellerName: "Dhaka Finds",
    };
    const review = { _id: sale._id, rating: 5, comment: "Just as described." };
    const common = { months: [], orders: [], reviews: [], wishlist: [] };
    if (viewer.role === "user") return res.json({
      ...common, orders: [sale], reviews: [review],
      wishlist: samples.filter(item => viewer.wishlist.includes(item._id)),
    });
    const catalog = {
      listings: samples,
      inventory: [{ _id: "approved", count: samples.length }],
    };
    if (viewer.role === "seller") return res.json({
      ...common, ...catalog, sales: [sale], feedback: [review],
    });
    res.json({
      ...common, ...catalog,
      users: accounts.map(a => a.user),
      categories: categories.map(name => ({ _id: name, name })),
      sellerApplications: [], payments: [],
    });
  });
}
