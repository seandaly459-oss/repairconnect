import express from 'express';
import sql from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { ensureProviderSchema } from '../lib/schema.js';

const router = express.Router();

// Get customer profile
router.get('/profile', requireAuth, async (req, res) => {
  try {
    const { id } = req.user || {};
    if (!id) return res.status(400).json({ error: 'Missing user id' });

    const [user] = await sql`
      SELECT id, name, email, phone, photo_url, address
      FROM users
      WHERE id = ${id}
    `;

    if (!user) return res.status(404).json({ error: 'User not found' });

    const [firstName = '', ...rest] = typeof user.name === 'string' ? user.name.trim().split(/\s+/) : [''];
    const lastName = rest.join(' ');

    res.json({
      firstName,
      lastName,
      email: user.email,
      phone: user.phone || '',
      photoUrl: user.photo_url || null,
      address: user.address || ''
    });
  } catch (err) {
    console.error('Error fetching customer profile:', err);
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

// Update customer profile
router.put('/profile', requireAuth, async (req, res) => {
  try {
    const { id } = req.user || {};
    if (!id) return res.status(400).json({ error: 'Missing user id' });

    const { firstName, lastName, phone } = req.body || {};

    const { photoUrl, address } = req.body || {};

    const nameParts = [firstName, lastName].map((p) => (typeof p === 'string' ? p.trim() : '')).filter(Boolean);
    const fullName = nameParts.join(' ');

    const [existing] = await sql`SELECT id, name FROM users WHERE id = ${id}`;
    if (!existing) return res.status(404).json({ error: 'User not found' });

    await sql`
      UPDATE users
      SET name = ${fullName || existing.name},
          phone = ${phone ?? existing.phone},
          photo_url = ${photoUrl ?? existing.photo_url},
          address = ${address ?? existing.address}
      WHERE id = ${id}
    `;

    res.json({ firstName: nameParts[0] || '', lastName: nameParts.slice(1).join(' '), phone: phone || '', photoUrl: photoUrl || '', address: address || '' });
  } catch (err) {
    console.error('Error updating customer profile:', err);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

export default router;
