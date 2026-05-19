import express from 'express';
import sql from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

// Get all notifications for the authenticated user
router.get('/', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    const rows = await sql`SELECT id, type, payload, read, created_at FROM notifications WHERE user_id = ${userId} ORDER BY created_at DESC`;
    res.json(rows.map(r => ({ id: r.id, type: r.type, payload: r.payload, read: r.read, createdAt: r.created_at })));
  } catch (err) {
    console.error('Error fetching notifications:', err);
    res.status(500).json({ error: 'Failed to fetch notifications' });
  }
});

// Mark a notification as read
router.put('/:id/read', requireAuth, async (req, res) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    const userId = req.user.id;
    if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid id' });
    await sql`UPDATE notifications SET read = true WHERE id = ${id} AND user_id = ${userId}`;
    res.json({ message: 'Marked read' });
  } catch (err) {
    console.error('Error marking notification read:', err);
    res.status(500).json({ error: 'Failed to mark read' });
  }
});

export default router;
