import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { jwt } from "better-auth/plugins";
import { toNodeHandler, fromNodeHeaders } from "better-auth/node";
import { createLocalJWKSet, jwtVerify } from "jose";
import { db, client, env, c, ensure } from "./db.js";
import { ObjectId } from "mongodb";
export const origin = env.BETTER_AUTH_URL || "http://localhost:3000";
const auth =
  db &&
  betterAuth({
    baseURL: origin,
    secret: env.BETTER_AUTH_SECRET,
    database: mongodbAdapter(db, { client }),
    user: { modelName: "users" },
    emailAndPassword: { enabled: true, minPasswordLength: 6 },
    plugins: [jwt()],
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({
            data: { ...user, role: "user", wishlist: [] },
          }),
        },
      },
    },
  });
export function mountAuth(app) {
  if (db) app.all("/api/auth/*path", toNodeHandler(auth));
  else if (!process.env.PREVIEW_ADMIN)
    app.get("/api/auth/get-session", (req, res) => res.json(null));
}
export function mount(app) {
  app.use("/api", (req, res, next) => {
    ensure(
      db,
      503,
      "Catalog preview only. Accounts require a connected database.",
    );
    next();
  });
  if (!db) return;

  app.use("/api", async (req, res, next) => {
    const headers = fromNodeHeaders(req.headers);
    const session = await auth.api.getSession({ headers });
    ensure(session, 401, "Please sign in");
    const keys = await auth.api.getJwks();
    const { payload } = await jwtVerify(
      (req.headers.authorization || "").slice(7),
      createLocalJWKSet(keys),
      { issuer: origin, audience: origin },
    ).catch(() => ({}));
    ensure(payload && payload.sub === session.user.id, 401, "Sign in again");
    req.me = await c("users").findOne({
      _id: new ObjectId(payload.sub),
      isBanned: { $ne: true },
    });
    ensure(req.me, 403, "Account restricted");
    req.uid = payload.sub;
    next();
  });
}
export const role = (r) => (req, res, next) => {
  ensure(
    req.me.role === r && (r !== "seller" || req.me.sellerStatus === "approved"),
    403,
    "Access denied",
  );
  next();
};
