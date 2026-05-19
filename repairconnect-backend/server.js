import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import sql from "./db.js";
import { uploadsDir } from "./lib/upload.js";

import authRoutes from "./routes/auth.js";
import adminRoutes from "./routes/admin.js";
import providerRoutes from "./routes/provider.js";
import customerRoutes from "./routes/customer.js";
import serviceRequestRoutes from "./routes/service-requests.js";
import invoiceRoutes from "./routes/invoices.js";
import notificationRoutes from "./routes/notifications.js";

const app = express();
const PORT = process.env.PORT || 8081;

app.use(cors({ origin: "http://localhost:3000" }));
// capture raw body for routes that need the exact bytes (Stripe webhook)
app.use(express.json({ limit: "10mb", verify: (req, res, buf) => { req.rawBody = buf; } }));
app.use("/uploads", express.static(uploadsDir));

// Health check
app.get("/", (req, res) => {
  console.log("GET / hit");
  res.send("Backend is working!");
});

// Database connectivity check
app.get("/db-check", async (req, res) => {
  try {
    const result = await sql`SELECT NOW()`;
    res.json({ db_time: result[0].now });
  } catch (err) {
    console.error("DB check failed:", err);
    res.status(500).json({ error: "Database not reachable" });
  }
});

// Route modules
app.use("/auth", authRoutes);
app.use("/admin", adminRoutes);
app.use(providerRoutes);
app.use("/customer", customerRoutes);
app.use(serviceRequestRoutes);
app.use(invoiceRoutes);
app.use("/notifications", notificationRoutes);

// Generic error handler (surfaces friendlier upload errors)
app.use((err, req, res, next) => {
  if (!err) return next();
  if (err instanceof multer.MulterError) {
    console.error("Upload error:", err);
    return res.status(400).json({ error: err.message });
  }
  if (err.message === "Only image or video uploads are allowed") {
    return res.status(400).json({ error: err.message });
  }
  console.error("Unhandled server error:", err);
  return res.status(500).json({ error: "Internal server error" });
});

// Automatically delete service requests that have been closed for >= 24 hours
async function cleanUpCancelledRequests() {
  try {
    const result = await sql`
      DELETE FROM service_requests
      WHERE status = 'closed'
      AND updated_at <= NOW() - INTERVAL '24 hours'
      RETURNING id, title
    `;

    if (result.length > 0) {
      console.log(`Auto-deleted ${result.length} closed service request(s):`);
      result.forEach(r => console.log(`  ID ${r.id} - ${r.title || "Untitled"}`));
    }
  } catch (err) {
    console.error("Failed to clean up closed service requests:", err);
  }
}

setInterval(cleanUpCancelledRequests, 3600000);
cleanUpCancelledRequests();

app.listen(PORT, () => console.log(`API running on http://localhost:${PORT}`));
