import { MongoClient } from "mongodb";
export const env = process.env;
export const client = env.MONGODB_URI && new MongoClient(env.MONGODB_URI);
export const db = client?.db("bechedaw");
export const c = (name) => db.collection(name);
export const ensure = (
  ok,
  status = 400,
  message = "Check the submitted details",
) => {
  if (!ok) throw Object.assign(new Error(message), { status });
};
export const escapeText = (s) =>
  String(s || "")
    .slice(0, 100)
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
