import { auth } from "./auth.js";
import { c, client, ensure } from "./db.js";
import { categories, samples } from "./catalog.js";
import { ObjectId } from "mongodb";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
ensure(client, 400, "Set MONGODB_URI in server/.env before setup");
try {
  await client.connect();
  for (const [name, key, unique] of [
    ["listings", { status: 1, category: 1, createdAt: -1 }],
    ["orders", { sellerId: 1, createdAt: -1 }],
    ["orders", { buyerId: 1, createdAt: -1 }],
    ["payments", { transactionId: 1 }, true],
    ["payments", { orderId: 1 }, true],
    ["reviews", { sellerId: 1 }],
    ["categories", { name: 1 }, true],
  ]) {
    await c(name).createIndex(key, { unique: !!unique });
  }
  for (const name of categories)
    await c("categories").updateOne(
      { _id: name },
      {
        $setOnInsert: {
          name,
          active: true,
          createdAt: new Date(),
          description: "Browse pre-owned " + name.toLowerCase(),
          image: samples.find((x) => x.category === name)?.images[0],
        },
      },
      { upsert: true },
    );
  const file = process.env.ACCOUNT_FILE || ".env.accounts";
  if (!fs.existsSync(file))
    fs.writeFileSync(
      file,
      JSON.stringify(
        ["admin", "seller", "user"].map((role) => ({
          role,
          email: role + "@bechedaw.example",
          password: "Bd9" + randomBytes(16).toString("base64url"),
        })),
        null,
        2,
      ),
      { flag: "wx", mode: 0o600 },
    );
  for (const { email, password, role } of JSON.parse(fs.readFileSync(file))) {
    const name =
      role === "user"
        ? "Buyer"
        : role === "seller"
          ? "Dhaka Finds"
          : "Marketplace Admin";
    const existing = await c("users").findOne({ email });
    if (existing && existing.role !== role)
      throw Error("Existing account conflict. No promotion performed.");
    const { user } = existing
      ? await auth.api.signInEmail({ body: { email, password } })
      : await auth.api.signUpEmail({
          body: {
            email,
            password,
            name,
            image: "https://bechedaw-kamrullab.vercel.app/0.jpg",
          },
        });
    if (!existing)
      await c("users").updateOne(
        { _id: new ObjectId(user.id) },
        {
          $set: {
            role,
            ...(role === "seller"
              ? { sellerStatus: "approved", businessName: name }
              : {}),
          },
        },
      );
    if (role === "seller")
      for (const x of samples)
        await c("listings").updateOne(
          { _id: x._id },
          {
            $setOnInsert: {
              ...x,
              image: x.images[0],
              sellerId: user.id,
              isSample: true,
            },
          },
          { upsert: true },
        );
  }
  console.log("Database initialized. Private test logins saved in " + file);
} finally {
  await client.close();
}
