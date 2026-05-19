import express from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import sql from '../db.js';
import { ensureProviderSchema } from '../lib/schema.js';

const router = express.Router();

// Admin login (credentials from .env)
router.post('/admin/login', (req, res) => {
  const { email, password } = req.body || {};
  console.log("POST /auth/admin/login", email);

  const { ADMIN_EMAIL, ADMIN_PASSWORD, JWT_SECRET } = process.env;
  if (email === ADMIN_EMAIL && password === ADMIN_PASSWORD) {
    const token = jwt.sign({ role: "admin", email }, JWT_SECRET, { expiresIn: "2h" });
    return res.json({ token });
  }
  return res.status(401).json({ error: "Invalid credentials" });
});

// Register new users
router.post('/register', async (req, res) => {
  const { name, email, password, role } = req.body;
  console.log("REGISTER payload:", req.body);

  try {
    if (!name || !email || !password || !role) {
      return res.status(400).json({ error: "All fields are required" });
    }

    const [existing] = await sql`
      SELECT id FROM users WHERE email = ${email}
    `;

    if (existing) {
      return res.status(400).json({ error: "Email already registered" });
    }

    await ensureProviderSchema();

    const hashedPassword = await bcrypt.hash(password, 10);

    // Set initial status for providers
    const status = role === "provider" ? "pending" : "active";

    const result = await sql`
      INSERT INTO users (name, email, password_hash, role, status)
      VALUES (${name}, ${email}, ${hashedPassword}, ${role}, ${status})
      RETURNING id, email, role, status
    `;

    res.json({ message: "User registered", user: result[0] });
  } catch (err) {
    console.error("Registration failed:", err);

    if (err.code === "23505") {
      return res.status(400).json({ error: "Email already registered" });
    }

    res.status(500).json({ error: err.message || "Registration failed" });
  }
});

// Customer/provider login (with status check)
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  const { ADMIN_EMAIL, ADMIN_PASSWORD, JWT_SECRET } = process.env;

  try {
    if (email === ADMIN_EMAIL && password === ADMIN_PASSWORD) {
      const adminToken = jwt.sign({ email, role: "admin" }, JWT_SECRET, { expiresIn: "2h" });
      return res.json({ token: adminToken });
    }

    const result = await sql`
      SELECT * FROM users WHERE email = ${email}
    `;
    const user = result[0];

    if (!user) return res.status(401).json({ error: "User not found" });

    const status = (user.status || "active").toLowerCase();

    if (user.status === "banned") {
      return res.status(403).json({ error: "Your account has been permanently banned." });
    }

    if (user.status === "suspended") {
      const [{ remaining_seconds: remainingSecondsRaw = 0 } = {}] = await sql`
        SELECT EXTRACT(EPOCH FROM (suspended_until - NOW())) AS remaining_seconds
        FROM users
        WHERE id = ${user.id}
      `;

      const remainingSeconds = Number(remainingSecondsRaw);

      if (remainingSeconds > 0) {
        const remainingHours = Math.ceil(remainingSeconds / 3600);
        return res.status(403).json({
          error: `Your account is suspended for another ${remainingHours} hour(s).`,
        });
      }

      // Suspension expired — reactivate user
      await sql`
        UPDATE users SET status = 'active', suspended_until = NULL WHERE id = ${user.id}`;
      user.status = "active";
      user.suspended_until = null;
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return res.status(401).json({ error: "Invalid password" });

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role, status: user.status },
      JWT_SECRET,
      { expiresIn: "2h" }
    );

    res.json({ token });
  } catch (err) {
    console.error("Login failed:", err);
    res.status(500).json({ error: "Login failed" });
  }
});

// Password reset
router.post('/reset-password', async (req, res) => {
  const { email, newPassword } = req.body || {};

  if (!email || !newPassword) {
    return res.status(400).json({ error: "Email and newPassword are required." });
  }

  try {
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    const result = await sql`
      UPDATE users
      SET password_hash = ${hashedPassword}
      WHERE email = ${email}
      RETURNING id, email
    `;

    if (!result.length) {
      return res.status(404).json({ error: "No user found with that email." });
    }

    res.json({ message: "Password successfully reset." });
  } catch (err) {
    console.error("Error resetting password:", err);
    res.status(500).json({ error: "Failed to reset password." });
  }
});

export default router;
