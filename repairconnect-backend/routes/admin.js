import express from 'express';
import sql from '../db.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { ensureServiceRequestSchema, getPlatformFeePercent, updatePlatformFeePercent } from '../lib/schema.js';

const router = express.Router();

// Debug: show service_requests column types
router.get('/debug/schema/service_requests', requireAuth, async (req, res) => {
  try {
    const rows = await sql`
      SELECT column_name, data_type
      FROM information_schema.columns
      WHERE table_name = 'service_requests'
      ORDER BY ordinal_position
    `;
    res.json(rows);
  } catch (err) {
    console.error('Debug schema failed:', err);
    res.status(500).json({ error: 'Debug failed' });
  }
});

// Admin dashboard summary
router.get('/summary', requireAuth, requireAdmin, async (req, res) => {
  console.log("GET /admin/summary by", req.user.email);
  try {
    await ensureServiceRequestSchema();
    const [{ total_users = 0 } = {}] = await sql`SELECT COUNT(*)::int AS total_users FROM users`;
    const [{ total_requests = 0 } = {}] = await sql`SELECT COUNT(*)::int AS total_requests FROM service_requests`;
    const [{ pending_jobs = 0 } = {}] = await sql`SELECT COUNT(*)::int AS pending_jobs FROM service_requests WHERE status = 'pending'`;
    const [{ total_platform = 0, total_gross = 0, total_net = 0 } = {}] = await sql`
      SELECT
        COALESCE(SUM(platform_fee_amount), 0) AS total_platform,
        COALESCE(SUM(amount), 0) AS total_gross,
        COALESCE(SUM(amount - platform_fee_amount), 0) AS total_net
      FROM invoices
      WHERE paid = true
    `;
    const feePercent = await getPlatformFeePercent();

    res.json({
      stats: {
        totalUsers: Number(total_users),
        totalRequests: Number(total_requests),
        pendingJobs: Number(pending_jobs),
        platformRevenue: Number(total_platform),
        providerGrossPaid: Number(total_gross),
        providerNetPaid: Number(total_net)
      },
      platformFeePercent: feePercent
    });
  } catch (err) {
    console.error('Failed to load admin summary:', err);
    res.status(500).json({ error: 'Failed to load summary' });
  }
});

router.get('/platform-fee', requireAuth, requireAdmin, async (req, res) => {
  try {
    const percent = await getPlatformFeePercent();
    res.json({ percent });
  } catch (err) {
    console.error('Failed to load platform fee:', err);
    res.status(500).json({ error: 'Failed to load platform fee' });
  }
});

router.put('/platform-fee', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { percent } = req.body || {};
    const parsed = Number(percent);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
      return res.status(400).json({ error: 'Percent must be between 0 and 1' });
    }
    await updatePlatformFeePercent(parsed);
    res.json({ percent: parsed });
  } catch (err) {
    console.error('Failed to update platform fee:', err);
    res.status(500).json({ error: 'Failed to update platform fee' });
  }
});

// List all users (without passwords)
router.get('/users', requireAuth, requireAdmin, async (req, res) => {
  try {
    const users = await sql`
      SELECT id, name, email, role, status, suspended_until
      FROM users
      ORDER BY id
    `;
    res.json(users);
  } catch (err) {
    console.error("Failed to load users:", err);
    res.status(500).json({ error: "Failed to load users" });
  }
});

// List all service requests
router.get('/requests', requireAuth, requireAdmin, async (req, res) => {
  try {
    const requests = await sql`
      SELECT sr.id, u.name AS customer_name, sr.title, sr.category, sr.description, sr.status
      FROM service_requests sr LEFT JOIN users u ON sr.customer_id = u.id
      ORDER by id
    `;
    res.json(requests);
  } catch (err) {
    console.error("Failed to load requests:", err);
    res.status(500).json({ error: "Failed to load requests" });
  }
});

// Delete a user
router.delete('/users/:id', requireAuth, requireAdmin, async (req, res) => {
  const userId = Number.parseInt(req.params.id, 10);

  if (Number.isNaN(userId)) {
    return res.status(400).json({ error: "Invalid user id" });
  }

  try {
    const deleted = await sql`
      DELETE FROM users
      WHERE id = ${userId}
      RETURNING id
    `;

    if (deleted.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }

    res.json({ message: "User deleted", id: deleted[0].id });
  } catch (err) {
    console.error("Failed to delete user:", err);
    res.status(500).json({ error: "Failed to delete user" });
  }
});

// Delete a service request
router.delete('/requests/:id', requireAuth, requireAdmin, async (req, res) => {
  const requestId = Number.parseInt(req.params.id, 10);

  if (Number.isNaN(requestId)) {
    return res.status(400).json({ error: "Invalid request id" });
  }

  try {
    const deleted = await sql`
      DELETE FROM service_requests
      WHERE id = ${requestId}
      RETURNING id
    `;

    if (deleted.length === 0) {
      return res.status(404).json({ error: "Service request not found" });
    }

    res.json({ message: "Service request deleted", id: deleted[0].id });
  } catch (err) {
    console.error("Failed to delete service request:", err);
    res.status(500).json({ error: "Failed to delete service request" });
  }
});

// Approve a provider
router.put('/users/:id/approve', requireAuth, requireAdmin, async (req, res) => {
  const userId = Number.parseInt(req.params.id, 10);

  if (Number.isNaN(userId)) {
    return res.status(400).json({ error: "Invalid user id" });
  }

  try {
    const approved = await sql`
      UPDATE users
      SET status = 'active'
      WHERE id = ${userId} AND role = 'provider'
      RETURNING id, status
    `;

    if (approved.length === 0) {
      return res.status(404).json({ error: "Provider not found or user is not a provider" });
    }

    res.json({ message: "Provider approved", user: approved[0] });
  } catch (err) {
    console.error("Failed to approve provider:", err);
    res.status(500).json({ error: "Failed to approve provider" });
  }
});

// Suspend user temporarily (duration in hours)
router.post('/users/:id/suspend', async (req, res) => {
  const { id } = req.params;
  const { duration } = req.body || {};

  try {
    const suspendHours = parseInt(duration, 10) || 24;
    const suspendUntil = new Date(Date.now() + suspendHours * 60 * 60 * 1000);

    const updated = await sql`
      UPDATE users
      SET status = 'suspended',
          suspended_until = ${suspendUntil}
      WHERE id = ${id}
      RETURNING id, name, email, role, status, suspended_until;
    `;

    if (!updated.length) {
      return res.status(404).json({ error: "User not found." });
    }

    console.log(`User ${id} suspended for ${suspendHours}h until ${suspendUntil.toISOString()}`);

    res.json(updated[0]);
  } catch (err) {
    console.error("Error suspending user:", err);
    res.status(500).json({ error: "Failed to suspend user." });
  }
});

// Ban a user
router.post('/users/:id/ban', async (req, res) => {
  const { id } = req.params;

  try {
    const updated = await sql`
      UPDATE users
      SET status = 'banned',
          suspended_until = NULL
      WHERE id = ${id}
      RETURNING id, name, email, role, status, suspended_until;
    `;

    if (!updated.length) {
      return res.status(404).json({ error: "User not found." });
    }

    res.json(updated[0]);
  } catch (err) {
    console.error("Error banning user:", err);
    res.status(500).json({ error: "Failed to ban user." });
  }
});

// Reactivate a user
router.post('/users/:id/activate', async (req, res) => {
  const { id } = req.params;

  try {
    const updated = await sql`
      UPDATE users
      SET status = 'active',
          suspended_until = NULL
      WHERE id = ${id}
      RETURNING id, name, email, role, status, suspended_until;
    `;

    if (!updated.length) {
      return res.status(404).json({ error: "User not found." });
    }

    res.json(updated[0]);
  } catch (err) {
    console.error("Error reactivating user:", err);
    res.status(500).json({ error: "Failed to reactivate user." });
  }
});

export default router;
