import { c, db, env } from "./db.js";
import { samples } from "./catalog.js";
export default function assistant(app) {
  app.post("/api/assistant", async ({ body }, res) => {
    let q = String(body.question).slice(0, 500);
    let rows = db
      ? await c("listings").find({ status: "approved" }).limit(80).toArray()
      : samples;
    let data = rows.map(
      ({ _id, title, price, location, category, condition }) => ({
        _id,
        title,
        price,
        location,
        category,
        condition,
      }),
    );
    if (env.GEMINI_API_KEY) {
      let reply = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/" +
          (env.GEMINI_MODEL || "gemini-2.5-flash") +
          ":generateContent",
        {
          method: "POST",
          headers: {
            "x-goog-api-key": env.GEMINI_API_KEY,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text:
                      "Bechedaw shopping assistant. Sellers and listings need admin approval. Stripe checkout. Review after delivery. Only use this catalog in BDT, never invent products or availability. " +
                      JSON.stringify(data) +
                      " Question: " +
                      q,
                  },
                ],
              },
            ],
          }),
        },
      );
      if (reply.ok) {
        let answer = (await reply.json()).candidates?.[0]?.content.parts[0]
          .text;
        if (answer) return res.json({ answer });
      }
    }
    let limit = Number(
      q.replaceAll(",", "").match(/(?:under|below|max)\s*(\d+)/i)?.[1] || 1e10,
    );
    let matches = data.filter(
      (x) =>
        x.price <= limit &&
        q
          .toLowerCase()
          .split(/\s+/)
          .some(
            (w) =>
              w.length > 2 &&
              (x.title + " " + x.category).toLowerCase().includes(w),
          ),
    );
    res.json({
      answer:
        "Keyword search • AI offline\n" +
        (matches
          .map((x) => x.title + " — ৳" + x.price + " • " + x.location)
          .join("\n") ||
          "Try a category like Electronics. To sell, apply from your account and wait for approval. Reviews unlock after delivery."),
    });
  });
}
