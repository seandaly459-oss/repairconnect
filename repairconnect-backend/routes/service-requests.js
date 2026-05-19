import express from 'express';
import sql from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { ensureServiceRequestSchema } from '../lib/schema.js';
import { upload, MAX_SERVICE_REQUEST_ATTACHMENTS, serializeMediaRow } from '../lib/upload.js';

const router = express.Router();

// Create a new service request (supports optional attachments)
router.post('/service-requests', requireAuth, upload.array('attachments', MAX_SERVICE_REQUEST_ATTACHMENTS), async (req, res) => {
  const {
    title: rawTitle,
    category,
    description,
    preferred_date,
    preferred_timezone,
  } = req.body;
  const title = (rawTitle || "").trim();
  const descriptionText = description?.trim();
  const customerId = req.user.id;
  let normalizedPreferredDate = null;
  const preferredTimezone =
    typeof preferred_timezone === "string" && preferred_timezone.trim().length > 0
      ? preferred_timezone.trim()
      : null;

  if (!title || !category || !descriptionText) {
    return res.status(400).json({
      error: "Title, category, and description are required"
    });
  }

  try {
    const [userRoleRow] = await sql`SELECT role FROM users WHERE id = ${customerId}`;
    const dbRole = typeof userRoleRow?.role === 'string' ? userRoleRow.role.trim().toLowerCase() : '';
    if (dbRole !== 'customer') {
      return res.status(403).json({ error: 'Only customers can submit service requests' });
    }
  } catch (err) {
    console.error('Failed to verify user role before creating request:', err);
    return res.status(500).json({ error: 'Unable to verify user role' });
  }

  if (preferred_date) {
    const parsedPreferred = new Date(preferred_date);
    if (Number.isNaN(parsedPreferred.getTime())) {
      return res.status(400).json({ error: "Invalid preferred date format" });
    }
    normalizedPreferredDate = parsedPreferred.toISOString();
  }

  try {
    await ensureServiceRequestSchema();

    const inserted = await sql`
      INSERT INTO service_requests (
        customer_id,
        title,
        category,
        description,
        preferred_date,
        preferred_timezone,
        status
      )
      VALUES (
        ${customerId},
        ${title},
        ${category},
        ${descriptionText},
        ${normalizedPreferredDate},
        ${preferredTimezone},
        'pending'
      )
      RETURNING *
    `;

    const createdRequest = inserted[0];

    const serializeDate = (value) => {
      if (!value) return null;
      if (value instanceof Date) return value.toISOString();
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
    };

    let attachments = [];
    if (Array.isArray(req.files) && req.files.length > 0) {
      const saved = [];
      for (const file of req.files) {
        const publicUrl = `/uploads/${file.filename}`;
        const mediaType = file.mimetype?.startsWith('video/')
          ? 'video'
          : file.mimetype?.startsWith('image/')
            ? 'image'
            : 'file';
        const [media] = await sql`
          INSERT INTO service_request_media (service_request_id, url, media_type, mime_type, original_name, file_size)
          VALUES (${createdRequest.id}, ${publicUrl}, ${mediaType}, ${file.mimetype}, ${file.originalname}, ${file.size})
          RETURNING id, service_request_id, url, media_type, mime_type, original_name, file_size, created_at
        `;
        saved.push(media);
      }

      attachments = saved.map(serializeMediaRow);
    }

    console.log(`Service request created by user ${customerId}`);
    res.status(201).json({
      message: "Service request created successfully",
      request: {
        ...createdRequest,
        preferred_date: serializeDate(createdRequest.preferred_date),
        preferred_timezone: createdRequest.preferred_timezone || null,
        created_at: serializeDate(createdRequest.created_at),
        updated_at: serializeDate(createdRequest.updated_at),
        attachments
      }
    });
  } catch (err) {
    console.error("Error creating service request:", err);
    res.status(500).json({
      error: err?.message || "Failed to create service request",
      detail: err?.detail || null,
    });
  }
});

// Get all service requests for the logged-in customer
router.get('/service-requests/my-requests', requireAuth, async (req, res) => {
  const customerId = req.user.id;

  try {
    await ensureServiceRequestSchema();

    const requests = await sql`
      SELECT * FROM service_requests
      WHERE customer_id = ${customerId}
      ORDER BY created_at DESC
    `;

    const serializeDate = (value) => {
      if (!value) return null;
      if (value instanceof Date) return value.toISOString();
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
    };

    const requestIds = requests.map((r) => r.id);
    let mediaRows = [];
    if (requestIds.length > 0) {
      mediaRows = await sql`
        SELECT id, service_request_id, url, media_type, mime_type, original_name, file_size, created_at
        FROM service_request_media
        WHERE service_request_id = ANY(${requestIds})
        ORDER BY id
      `;
    }

    const attachmentsMap = new Map();
    for (const media of mediaRows) {
      const normalized = {
        id: media.id,
        serviceRequestId: media.service_request_id,
        url: media.url,
        type: media.media_type || (media.mime_type?.startsWith('video/') ? 'video' : 'image'),
        mimeType: media.mime_type || null,
        originalName: media.original_name || null,
        fileSize: media.file_size || null,
        createdAt: serializeDate(media.created_at)
      };
      const bucket = attachmentsMap.get(media.service_request_id) || [];
      bucket.push(normalized);
      attachmentsMap.set(media.service_request_id, bucket);
    }

    res.json(
      requests.map((request) => ({
        ...request,
        preferred_date: serializeDate(request.preferred_date),
        preferred_timezone: request.preferred_timezone || null,
        created_at: serializeDate(request.created_at),
        updated_at: serializeDate(request.updated_at),
        attachments: attachmentsMap.get(request.id) || []
      }))
    );
  } catch (err) {
    console.error("Error fetching service requests:", err);
    res.status(500).json({ error: "Failed to fetch service requests" });
  }
});

// Cancel (soft-delete) a service request
router.delete('/service-requests/:id', requireAuth, async (req, res) => {
  const requestId = Number.parseInt(req.params.id, 10);
  const userId = req.user.id;

  if (Number.isNaN(requestId)) {
    return res.status(400).json({ error: "Invalid request ID" });
  }

  try {
    await ensureServiceRequestSchema();

    const result = await sql`
      UPDATE service_requests
      SET status = 'cancelled', updated_at = NOW()
      WHERE id = ${requestId} AND customer_id = ${userId} AND status = 'pending'
      RETURNING *
      `;

    if (result.length === 0) {
      return res.status(404).json({
        error: "Request not found or cannot be cancelled"
      });
    }

    const serializeDate = (value) => {
      if (!value) return null;
      if (value instanceof Date) return value.toISOString();
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
    };

    const request = result[0];

    res.json({
      message: "Service request cancelled successfully",
      request: {
        ...request,
        preferred_date: serializeDate(request?.preferred_date),
        preferred_timezone: request?.preferred_timezone || null,
        created_at: serializeDate(request?.created_at),
        updated_at: serializeDate(request?.updated_at),
      }
    });
  } catch (err) {
    console.error("Error cancelling service request:", err);
    res.status(500).json({ error: "Failed to cancel service request" });
  }
});

// Edit a service request (only allowed while pending and by owner)
router.patch('/service-requests/:id', requireAuth, async (req, res) => {
  const requestId = Number.parseInt(req.params.id, 10);
  const userId = req.user.id;

  if (Number.isNaN(requestId)) return res.status(400).json({ error: 'Invalid request id' });

  try {
    await ensureServiceRequestSchema();

    const [existing] = await sql`SELECT * FROM service_requests WHERE id = ${requestId}`;
    if (!existing) return res.status(404).json({ error: 'Service request not found' });

    if (existing.customer_id !== userId) return res.status(403).json({ error: 'Only the owner can edit this request' });

    const currentStatus = (existing.status || 'pending').toLowerCase();
    if (currentStatus !== 'pending') {
      return res.status(403).json({ error: 'Edits allowed only while request status is pending' });
    }

    const { title, category, description, preferred_date, preferred_timezone, updated_at } = req.body || {};

    if (typeof updated_at !== 'undefined' && updated_at !== null) {
      const existingUpdated = existing.updated_at ? new Date(existing.updated_at).toISOString() : null;
      if (existingUpdated !== updated_at) {
        return res.status(409).json({ error: 'Request changed since you started editing' });
      }
    }

    const newTitle = typeof title === 'undefined' ? existing.title : (String(title || '').trim());
    const newCategory = typeof category === 'undefined' ? existing.category : (String(category || '').trim());
    const newDescription = typeof description === 'undefined' ? existing.description : (String(description || '').trim());

    if (!newTitle) return res.status(400).json({ error: 'Title is required' });
    if (!newCategory) return res.status(400).json({ error: 'Category is required' });
    if (!newDescription) return res.status(400).json({ error: 'Description is required' });

    let newPreferredDate = existing.preferred_date;
    if (typeof preferred_date !== 'undefined') {
      if (preferred_date === null || preferred_date === '') {
        newPreferredDate = null;
      } else {
        const parsed = new Date(preferred_date);
        if (Number.isNaN(parsed.getTime())) return res.status(400).json({ error: 'Invalid preferred_date format' });
        newPreferredDate = parsed.toISOString();
      }
    }

    const newPreferredTz = typeof preferred_timezone === 'undefined' ? existing.preferred_timezone : (preferred_timezone || null);

    const updated = await sql`
      UPDATE service_requests
      SET title = ${newTitle},
          category = ${newCategory},
          description = ${newDescription},
          preferred_date = ${newPreferredDate},
          preferred_timezone = ${newPreferredTz},
          updated_at = NOW()
      WHERE id = ${requestId}
      RETURNING *
    `;

    const updatedRequest = updated[0];

    const serializeDate = (value) => {
      if (!value) return null;
      if (value instanceof Date) return value.toISOString();
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
    };

    res.json({ message: 'Service request updated', request: { ...updatedRequest, preferred_date: serializeDate(updatedRequest.preferred_date), preferred_timezone: updatedRequest.preferred_timezone || null, created_at: serializeDate(updatedRequest.created_at), updated_at: serializeDate(updatedRequest.updated_at) } });
  } catch (err) {
    console.error('Error updating service request:', err);
    res.status(500).json({ error: 'Failed to update service request' });
  }
});

// Add attachments to an existing request (customer only, pending state)
router.post('/service-requests/:id/attachments', requireAuth, upload.array('attachments', MAX_SERVICE_REQUEST_ATTACHMENTS), async (req, res) => {
  const requestId = Number.parseInt(req.params.id, 10);
  if (Number.isNaN(requestId)) return res.status(400).json({ error: 'Invalid request id' });
  if (!req.files || req.files.length === 0) return res.status(400).json({ error: 'No files uploaded' });

  try {
    await ensureServiceRequestSchema();
    const [existing] = await sql`SELECT id, customer_id, status FROM service_requests WHERE id = ${requestId}`;
    if (!existing) return res.status(404).json({ error: 'Service request not found' });
    if (existing.customer_id !== req.user.id) return res.status(403).json({ error: 'Only the owner can modify attachments' });
    const currentStatus = (existing.status || 'pending').toLowerCase();
    if (currentStatus !== 'pending') {
      return res.status(403).json({ error: 'Attachments can only be edited while request status is pending' });
    }

    const [{ cnt }] = await sql`SELECT COUNT(*)::int AS cnt FROM service_request_media WHERE service_request_id = ${requestId}`;
    const existingCount = Number(cnt || 0);
    if (existingCount + req.files.length > MAX_SERVICE_REQUEST_ATTACHMENTS) {
      return res.status(400).json({ error: `You can only have up to ${MAX_SERVICE_REQUEST_ATTACHMENTS} attachments per request.` });
    }

    const inserted = [];
    for (const file of req.files) {
      const publicUrl = `/uploads/${file.filename}`;
      const mediaType = file.mimetype?.startsWith('video/')
        ? 'video'
        : file.mimetype?.startsWith('image/')
          ? 'image'
          : 'file';
      const [media] = await sql`
        INSERT INTO service_request_media (service_request_id, url, media_type, mime_type, original_name, file_size)
        VALUES (${requestId}, ${publicUrl}, ${mediaType}, ${file.mimetype}, ${file.originalname}, ${file.size})
        RETURNING id, service_request_id, url, media_type, mime_type, original_name, file_size, created_at
      `;
      inserted.push(media);
    }

    res.status(201).json({ attachments: inserted.map(serializeMediaRow) });
  } catch (err) {
    console.error('Error adding attachments:', err);
    res.status(500).json({ error: 'Failed to add attachments' });
  }
});

// Delete an attachment from a request
router.delete('/service-requests/:id/attachments/:attachmentId', requireAuth, async (req, res) => {
  const requestId = Number.parseInt(req.params.id, 10);
  const attachmentId = Number.parseInt(req.params.attachmentId, 10);
  if (Number.isNaN(requestId) || Number.isNaN(attachmentId)) {
    return res.status(400).json({ error: 'Invalid id' });
  }

  try {
    await ensureServiceRequestSchema();
    const [existing] = await sql`SELECT id, customer_id, status FROM service_requests WHERE id = ${requestId}`;
    if (!existing) return res.status(404).json({ error: 'Service request not found' });
    if (existing.customer_id !== req.user.id) return res.status(403).json({ error: 'Only the owner can modify attachments' });
    const currentStatus = (existing.status || 'pending').toLowerCase();
    if (currentStatus !== 'pending') {
      return res.status(403).json({ error: 'Attachments can only be edited while request status is pending' });
    }

    const [media] = await sql`
      SELECT id, url
      FROM service_request_media
      WHERE id = ${attachmentId} AND service_request_id = ${requestId}
    `;
    if (!media) return res.status(404).json({ error: 'Attachment not found' });

    await sql`DELETE FROM service_request_media WHERE id = ${attachmentId}`;

    if (media.url && typeof media.url === 'string' && media.url.startsWith('/uploads/')) {
      const { default: path } = await import('path');
      const { default: fs } = await import('fs');
      const filePath = path.join(process.cwd(), 'public', media.url);
      fs.unlink(filePath, (unlinkErr) => {
        if (unlinkErr && unlinkErr.code !== 'ENOENT') {
          console.warn('Failed to delete attachment file:', unlinkErr);
        }
      });
    }

    res.json({ message: 'Attachment deleted', attachmentId });
  } catch (err) {
    console.error('Error deleting attachment:', err);
    res.status(500).json({ error: 'Failed to delete attachment' });
  }
});

// Generic job status update (admin, provider, customer — role-based transitions)
router.put('/jobs/:id/status', requireAuth, async (req, res) => {
  const jobId = Number.parseInt(req.params.id, 10);
  let { status } = req.body || {};
  if (!status || typeof status !== 'string') return res.status(400).json({ error: 'Missing status' });
  status = status.toLowerCase();

  // accept 'inprogress' as alias for 'ongoing'
  if (status === 'inprogress') status = 'ongoing';

  const allowedStatuses = ['pending', 'taken', 'ongoing', 'paused', 'done', 'closed', 'cancelled'];
  if (!allowedStatuses.includes(status)) return res.status(400).json({ error: 'Unsupported status' });

  try {
    await ensureServiceRequestSchema();
    const [existing] = await sql`SELECT id, status, customer_id, assigned_provider_id FROM service_requests WHERE id = ${jobId}`;
    if (!existing) return res.status(404).json({ error: 'Job not found' });

    const current = (existing.status || 'pending').toLowerCase();
    const userRole = (req.user?.role || '').toLowerCase();
    const userId = req.user?.id;

    if (userRole === 'admin') {
      await sql`UPDATE service_requests SET status = ${status}, updated_at = NOW() WHERE id = ${jobId}`;
      try {
        await sql`INSERT INTO notifications (user_id, type, payload) VALUES (${existing.customer_id}, 'job_status', ${sql.json({ jobId, status, by: userId, role: userRole })})`;
      } catch (nerr) {
        console.error('Failed to create notification for admin status change:', nerr);
      }
      return res.json({ message: 'Job status updated by admin' });
    }

    if (userRole === 'provider') {
      const providerId = userId;
      if (status === 'taken') {
        if (current !== 'pending') return res.status(400).json({ error: 'Job must be pending to take' });
        await sql`UPDATE service_requests SET status = 'taken', assigned_provider_id = ${providerId}, updated_at = NOW() WHERE id = ${jobId}`;
        try {
          await sql`INSERT INTO notifications (user_id, type, payload) VALUES (${existing.customer_id}, 'job_status', ${sql.json({ jobId, status: 'taken', by: providerId, role: 'provider' })})`;
        } catch (nerr) {
          console.error('Failed to create notification for job taken:', nerr);
        }
        return res.json({ message: 'Job taken' });
      }

      if (status === 'ongoing') {
        if (!['taken','paused'].includes(current)) return res.status(400).json({ error: 'Job must be taken or paused to start' });
        if (existing.assigned_provider_id !== providerId) return res.status(403).json({ error: 'Only assigned provider can start the job' });
        await sql`UPDATE service_requests SET status = 'ongoing', updated_at = NOW() WHERE id = ${jobId}`;
        try {
          await sql`INSERT INTO notifications (user_id, type, payload) VALUES (${existing.customer_id}, 'job_status', ${sql.json({ jobId, status: 'ongoing', by: providerId, role: 'provider' })})`;
        } catch (nerr) {
          console.error('Failed to create notification for job started:', nerr);
        }
        return res.json({ message: 'Job started' });
      }

      if (status === 'paused') {
        if (current !== 'ongoing') return res.status(400).json({ error: 'Job must be in progress to pause' });
        if (existing.assigned_provider_id !== providerId) return res.status(403).json({ error: 'Only assigned provider can pause the job' });
        await sql`UPDATE service_requests SET status = 'paused', updated_at = NOW() WHERE id = ${jobId}`;
        try {
          await sql`INSERT INTO notifications (user_id, type, payload) VALUES (${existing.customer_id}, 'job_status', ${sql.json({ jobId, status: 'paused', by: providerId, role: 'provider' })})`;
        } catch (nerr) {
          console.error('Failed to create notification for job paused:', nerr);
        }
        return res.json({ message: 'Job paused' });
      }

      if (status === 'done') {
        if (!['ongoing','taken'].includes(current)) return res.status(400).json({ error: 'Job must be in progress or taken to finish' });
        if (existing.assigned_provider_id !== providerId) return res.status(403).json({ error: 'Only assigned provider can finish the job' });
        await sql`UPDATE service_requests SET status = 'done', updated_at = NOW() WHERE id = ${jobId}`;
        try {
          await sql`INSERT INTO notifications (user_id, type, payload) VALUES (${existing.customer_id}, 'job_status', ${sql.json({ jobId, status: 'done', by: providerId, role: 'provider' })})`;
        } catch (nerr) {
          console.error('Failed to create notification for job completed:', nerr);
        }
        return res.json({ message: 'Job completed' });
      }

      if (status === 'closed') {
        if (current !== 'done') return res.status(400).json({ error: 'Job must be done before closing' });
        if (existing.assigned_provider_id !== providerId) return res.status(403).json({ error: 'Only assigned provider can close the job' });
        await sql`UPDATE service_requests SET status = 'closed', updated_at = NOW() WHERE id = ${jobId}`;
        try {
          await sql`INSERT INTO notifications (user_id, type, payload) VALUES (${existing.customer_id}, 'job_status', ${sql.json({ jobId, status: 'closed', by: providerId, role: 'provider' })})`;
        } catch (nerr) {
          console.error('Failed to create notification for job closed:', nerr);
        }
        return res.json({ message: 'Job closed' });
      }

      return res.status(400).json({ error: 'Unsupported provider transition' });
    }

    if (userRole === 'customer') {
      if (existing.customer_id !== userId) return res.status(403).json({ error: 'Only job owner can change this status' });
      if (status === 'cancelled') {
        if (!['pending','taken'].includes(current)) return res.status(400).json({ error: 'Can only cancel pending or taken jobs' });
        await sql`UPDATE service_requests SET status = 'cancelled', updated_at = NOW() WHERE id = ${jobId}`;
        try {
          if (existing.assigned_provider_id) {
            await sql`INSERT INTO notifications (user_id, type, payload) VALUES (${existing.assigned_provider_id}, 'job_status', ${sql.json({ jobId, status: 'cancelled', by: userId, role: 'customer' })})`;
          }
        } catch (nerr) {
          console.error('Failed to create notification for customer cancellation:', nerr);
        }
        return res.json({ message: 'Job cancelled' });
      }
      return res.status(400).json({ error: 'Unsupported customer transition' });
    }

    return res.status(403).json({ error: 'Not allowed to change job status' });
  } catch (err) {
    console.error('Error updating job status (generic):', err);
    res.status(500).json({ error: 'Failed to update job status' });
  }
});

export default router;
