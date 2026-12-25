import PDFDocument from "pdfkit";
import { c, ensure } from "./db.js";
export default function receipt(app) {
  app.get("/api/receipt/:id", async ({ me, uid, params }, res) => {
    const order = await c("orders").findOne({
      _id: params.id,
      paymentStatus: { $in: ["paid", "refunded"] },
      ...(me.role === "admin"
        ? {}
        : { $or: [{ buyerId: uid }, { sellerId: uid }] }),
    });
    ensure(order, 404, "Receipt unavailable");
    const payment = await c("payments").findOne({
      orderId: order._id,
      status: order.paymentStatus,
    });
    ensure(payment, 409, "Payment is being verified");
    const pdf = new PDFDocument({
      size: "A4",
      margin: 52,
      info: { Title: "Bechedaw payment receipt" },
    });
    res.attachment("Bechedaw-" + order._id + ".pdf");
    pdf.pipe(res);
    pdf
      .fillColor("#006953")
      .font("Helvetica-Bold")
      .fontSize(24)
      .text("Bechedaw.com")
      .moveDown();
    pdf
      .fillColor("#152f2c")
      .fontSize(18)
      .text("Payment receipt")
      .moveDown(0.35);
    pdf
      .fontSize(11)
      .text("Stripe sandbox / No real funds transferred")
      .moveDown(2);
    for (const [label, value] of Object.entries({
      Order: order._id,
      Transaction: payment.transactionId,
      "Date (UTC)": (order.paidAt || order.createdAt)
        .toISOString()
        .slice(0, 10),
      Item: order.title,
      Buyer: order.buyerName,
      Seller: order.sellerName,
      Status: payment.status,
      Amount: "BDT " + order.amount.toFixed(2),
    })) {
      pdf
        .font("Helvetica-Bold")
        .fontSize(10)
        .fillColor("#006953")
        .text(label.toUpperCase());
      pdf
        .font("Helvetica")
        .fontSize(13)
        .fillColor("#152f2c")
        .text(String(value || "-").slice(0, 140))
        .moveDown(0.85);
    }
    pdf.end();
  });
}
