import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { jwt } from "better-auth/plugins";
import { toNodeHandler, fromNodeHeaders } from "better-auth/node";
import { createLocalJWKSet, jwtVerify } from "jose";
import { db, client, env, c, ensure } from "./db.js";
import { z } from "zod";
import { ObjectId } from "mongodb";
export const origin = env.BETTER_AUTH_URL || "http://localhost:3000";
import { createAuthMiddleware, APIError } from "better-auth/api";
export const auth =
  db &&
  betterAuth({
    baseURL: origin,
    secret: env.BETTER_AUTH_SECRET,
    database: mongodbAdapter(db, { client }),
    user: {
      modelName: "users",
      additionalFields: {
        sellerStatus: { type: "string", required: false, input: false },
        wantsSeller: { type: "boolean", defaultValue: false },
        role: { type: "string", defaultValue: "user", input: false },
      },
    },
    emailAndPassword: { enabled: true, minPasswordLength: 6 },
    plugins: [jwt()],
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-up/email") {
          const { password = "", name = "", image = "" } = ctx.body || {};
          if (
            !/[A-Z]/.test(password) ||
            !/[a-z]/.test(password) ||
            typeof name !== "string" ||
            name.trim().length < 2 ||
            name.length > 100 ||
            !z.url({ protocol: /^https$/ }).safeParse(image).success
          )
            throw new APIError("BAD_REQUEST", {
              message:
                "Enter a name, HTTPS profile image and password with upper and lower case letters.",
            });
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({
            data: {
              ...user,
              role: user.wantsSeller ? "seller" : "user",
              wishlist: [],
              ...(user.wantsSeller ? { sellerStatus: "pending" } : {}),
            },
          }),
          after: async (u) => {
            if (u.wantsSeller)
              await c("sellerApplications").updateOne(
                { _id: String(u.id) },
                {
                  $setOnInsert: {
                    userId: String(u.id),
                    status: "pending",
                    createdAt: new Date(),
                    businessName: u.name,
                  },
                },
                { upsert: true },
              );
          },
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
    ensure(
      /^Bearer \S+$/.test(req.headers.authorization || ""),
      401,
      "Sign in again",
    );
    const keys = await auth.api.getJwks({ headers });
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
