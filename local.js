// Run the full application against an isolated local database, never Atlas.
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
const dbPath = resolve(".local-db");
mkdirSync(dbPath, { recursive: true });
const mongo = await MongoMemoryReplSet.create({
  binary: { version: process.env.MONGOMS_VERSION || "7.0.14" },
  instanceOpts: [{ dbPath, port: 27891 }],
  replSet: { count: 1, ip: "127.0.0.1", storageEngine: "wiredTiger" },
});
process.env.MONGODB_URI = mongo.getUri();
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.ACCOUNT_FILE = ".env.local-accounts";
process.env.VERCEL = "1";
if (!process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_"))
  delete process.env.STRIPE_SECRET_KEY;
try {
  const init = spawnSync(process.execPath, ["setup.js"], { stdio: "inherit" });
  if (init.status !== 0) throw Error("Local database initialization failed");
  const { default: app } = await import("./index.js");
  const http = app.listen(4000, "127.0.0.1", () =>
    console.log("Local API ready on http://127.0.0.1:4000"),
  );
  async function shutdown() {
    http.close();
    await mongo.stop();
    process.exit();
  }
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
} catch (error) {
  await mongo.stop();
  throw error;
}
