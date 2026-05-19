import express from 'express';
import sql from '../db.js';
import { requireAuth, requireProvider } from '../middleware/auth.js';
import { ensureProviderSchema, ensureServiceRequestSchema, getPlatformFeePercent } from '../lib/schema.js';
import { upload } from '../lib/upload.js';

const router = express.Router();

// Provider profile (GET)
router.get('/provider/profile', requireAuth, async (req, res) => {
  try {
    await ensureProviderSchema();

    if (!req.user?.id) {
      return res.status(400).json({ error: "Missing provider id" });
    }

    const [provider] = await sql`
      SELECT
        u.id,
        u.name,
        u.email,
        u.role,
        u.roles,
        u.photo_url,
        pp.company_name,
        pp.skills,
        pp.hourly_rate,
        pp.bio
      FROM users u
      LEFT JOIN provider_profiles pp ON pp.user_id = u.id
      WHERE u.id = ${req.user.id} AND LOWER(u.role) = 'provider'
    `;

    if (!provider) {
      return res.status(404).json({ error: "Provider not found" });
    }

    const [firstName = "", ...rest] = typeof provider.name === "string"
      ? provider.name.trim().split(/\s+/)
      : [""];
    const lastName = rest.join(" ");

    let parsedRoles = [];
    if (Array.isArray(provider.roles)) {
      parsedRoles = provider.roles;
    } else if (typeof provider.roles === "string" && provider.roles.length > 0) {
      parsedRoles = provider.roles.split(",").map((role) => role.trim());
    }
    if (parsedRoles.length === 0 && provider.role) {
      parsedRoles = [provider.role];
    }

    let skills = [];
    if (Array.isArray(provider.skills)) {
      skills = provider.skills;
    } else if (typeof provider.skills === "string" && provider.skills.length > 0) {
      try {
        skills = JSON.parse(provider.skills);
      } catch {
        skills = provider.skills.split(",").map((skill) => skill.trim());
      }
    }

    const [{ cnt: completedCnt } = { cnt: 0 }] = await sql`SELECT COUNT(*)::int AS cnt FROM service_requests WHERE assigned_provider_id = ${req.user.id} AND status = 'done'`;
    const [{ cnt: ongoingCnt } = { cnt: 0 }] = await sql`SELECT COUNT(*)::int AS cnt FROM service_requests WHERE assigned_provider_id = ${req.user.id} AND status = 'ongoing'`;
    const [{ cnt: unreadCnt } = { cnt: 0 }] = await sql`SELECT COUNT(*)::int AS cnt FROM notifications WHERE user_id = ${req.user.id} AND read = false`;

    res.json({
      firstName,
      lastName,
      email: provider.email,
      company: provider.company_name || "",
      skills,
      hourlyRate: provider.hourly_rate ? Number(provider.hourly_rate) : null,
      roles: parsedRoles,
      photoUrl: provider.photo_url || null,
      bio: provider.bio || "",
      completedJobs: completedCnt || 0,
      ongoingJobs: ongoingCnt || 0,
      newMessages: unreadCnt || 0,
    });
  } catch (err) {
    console.error("Error fetching provider profile:", err);
    res.status(500).json({ error: "Failed to fetch provider profile" });
  }
});

// Provider profile (PUT)
router.put('/provider/profile', requireAuth, async (req, res) => {
  try {
    await ensureProviderSchema();

    const { id } = req.user || {};

    if (!id) {
      return res.status(400).json({ error: "Missing provider id" });
    }

    const {
      firstName,
      lastName,
      company,
      skills = [],
      hourlyRate,
      roles = [],
      photoUrl,
      bio,
    } = req.body || {};

    const [existing] = await sql`
      SELECT id, name, roles, photo_url
      FROM users
      WHERE id = ${id} AND LOWER(role) = 'provider'
    `;

    if (!existing) {
      return res.status(404).json({ error: "Provider not found" });
    }

    const fullNameParts = [firstName, lastName].map((part) =>
      typeof part === "string" ? part.trim() : ""
    );
    const fullName = fullNameParts.filter(Boolean).join(" ") || existing.name;

    const normalizedRoles = Array.isArray(roles)
      ? roles.map((role) => role.trim()).filter(Boolean)
      : Array.isArray(existing.roles)
      ? existing.roles
      : [];

    const normalizedSkills = Array.isArray(skills)
      ? skills.map((skill) => (typeof skill === "string" ? skill.trim() : "")).filter(Boolean)
      : [];

    const hourlyRateNumber =
      typeof hourlyRate === "number"
        ? hourlyRate
        : typeof hourlyRate === "string"
        ? Number.parseFloat(hourlyRate)
        : null;
    const safeHourlyRate = Number.isFinite(hourlyRateNumber) ? hourlyRateNumber : null;

    const normalizedCompany =
      typeof company === "string" ? company.trim() || null : company || null;
    const normalizedBio =
      typeof bio === "string" ? bio.trim() || null : bio || null;

    await sql.begin(async (tx) => {
      await tx`
        UPDATE users
        SET
          name = ${fullName},
          roles = ${sql.array(normalizedRoles)},
          photo_url = ${photoUrl ?? existing.photo_url}
        WHERE id = ${id} AND LOWER(role) = 'provider'
      `;

      await tx`
        INSERT INTO provider_profiles (user_id, company_name, skills, hourly_rate, bio, updated_at)
        VALUES (${id}, ${normalizedCompany}, ${JSON.stringify(normalizedSkills)}, ${safeHourlyRate}, ${normalizedBio}, NOW())
        ON CONFLICT (user_id)
        DO UPDATE SET
          company_name = EXCLUDED.company_name,
          skills = EXCLUDED.skills,
          hourly_rate = EXCLUDED.hourly_rate,
          bio = EXCLUDED.bio,
          updated_at = NOW()
      `;
    });

    res.json({
      firstName: fullNameParts[0] || "",
      lastName: fullNameParts.slice(1).join(" "),
      company: normalizedCompany || "",
      skills: normalizedSkills,
      hourlyRate: safeHourlyRate,
      roles: normalizedRoles,
      photoUrl: photoUrl ?? existing.photo_url,
      bio: normalizedBio || "",
    });
  } catch (err) {
    console.error("Failed to update provider profile:", err);
    res.status(500).json({ error: "Failed to update provider profile" });
  }
});

// List open service requests for providers to browse
router.get('/provider/jobs', requireAuth, requireProvider, async (req, res) => {
  const categoryFilter =
    typeof req.query?.category === "string" && req.query.category.trim().length > 0
      ? req.query.category.trim()
      : null;

  try {
    await ensureServiceRequestSchema();

    const requests = categoryFilter
      ? await sql`
          SELECT
            sr.id,
            sr.title,
            sr.category,
            sr.description,
            sr.preferred_date,
            sr.preferred_timezone,
            sr.status,
            sr.created_at,
            sr.assigned_provider_id,
            u.name AS customer_name,
            u.email AS customer_email,
            u.phone AS customer_phone
          FROM service_requests sr
          JOIN users u ON u.id = sr.customer_id
          WHERE sr.status = 'pending' AND LOWER(sr.category) = LOWER(${categoryFilter})
          ORDER BY sr.created_at DESC
        `
      : await sql`
          SELECT
            sr.id,
            sr.title,
            sr.category,
            sr.description,
            sr.preferred_date,
            sr.preferred_timezone,
            sr.status,
            sr.created_at,
            u.name AS customer_name,
            u.email AS customer_email,
            u.phone AS customer_phone,
            sr.assigned_provider_id
          FROM service_requests sr
          JOIN users u ON u.id = sr.customer_id
          WHERE sr.status = 'pending'
          ORDER BY sr.created_at DESC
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
      requests.map((request) => {
        return {
          id: request.id,
          title: request.title,
          category: request.category,
          description: request.description,
          preferredDate: serializeDate(request.preferred_date),
          preferredTimezone: request.preferred_timezone || null,
          status: request.status,
          createdAt: serializeDate(request.created_at),
          customerName: request.customer_name || "",
          customerEmail: request.customer_email || "",
          customerPhone: request.customer_phone || "",
          assignedProviderId: request.assigned_provider_id || null,
          assignedToMe: request.assigned_provider_id === req.user.id,
          attachments: attachmentsMap.get(request.id) || []
        };
      })
    );
  } catch (err) {
    console.error("Error fetching provider jobs:", err);
    res.status(500).json({ error: "Failed to fetch service requests" });
  }
});

// Update job status (provider: take/start/finish)
router.put('/provider/jobs/:id/status', requireAuth, requireProvider, async (req, res) => {
  const jobId = Number.parseInt(req.params.id, 10);
  const { status } = req.body || {};
  const allowed = ['taken', 'ongoing', 'done'];

  if (Number.isNaN(jobId) || !allowed.includes(status)) {
    return res.status(400).json({ error: 'Invalid job id or status' });
  }

  try {
    await ensureServiceRequestSchema();

    const [existing] = await sql`SELECT id, status, customer_id, assigned_provider_id FROM service_requests WHERE id = ${jobId}`;
    if (!existing) return res.status(404).json({ error: 'Job not found' });

    const current = existing.status || 'pending';
    const providerId = req.user.id;

    if (status === 'taken') {
      if (current !== 'pending') return res.status(400).json({ error: 'Job must be pending to take' });
      await sql`UPDATE service_requests SET status = 'taken', assigned_provider_id = ${providerId}, updated_at = NOW() WHERE id = ${jobId}`;
      return res.json({ message: 'Job taken' });
    }

    if (status === 'ongoing') {
      if (current !== 'taken') return res.status(400).json({ error: 'Job must be taken to start' });
      if (existing.assigned_provider_id !== providerId) return res.status(403).json({ error: 'Only assigned provider can start the job' });
      await sql`UPDATE service_requests SET status = 'ongoing', updated_at = NOW() WHERE id = ${jobId}`;
      return res.json({ message: 'Job started' });
    }

    if (status === 'done') {
      if (!['ongoing','taken'].includes(current)) return res.status(400).json({ error: 'Job must be in progress to finish' });
      if (existing.assigned_provider_id !== providerId) return res.status(403).json({ error: 'Only assigned provider can finish the job' });
      await sql`UPDATE service_requests SET status = 'done', updated_at = NOW() WHERE id = ${jobId}`;
      return res.json({ message: 'Job completed' });
    }

    return res.status(400).json({ error: 'Unsupported status transition' });
  } catch (err) {
    console.error('Error updating job status:', err);
    res.status(500).json({ error: 'Failed to update job status' });
  }
});

// Post an update (message/image) about a job
router.post('/provider/jobs/:id/updates', requireAuth, requireProvider, upload.single('image'), async (req, res) => {
  const jobId = Number.parseInt(req.params.id, 10);
  let { message, imageUrl } = req.body || {};

  if (req.file && req.file.filename) {
    const publicPath = `/uploads/${req.file.filename}`;
    imageUrl = publicPath;
  }

  if (Number.isNaN(jobId)) return res.status(400).json({ error: 'Invalid job id' });

  try {
    await ensureServiceRequestSchema();
    const [job] = await sql`SELECT id, customer_id, assigned_provider_id FROM service_requests WHERE id = ${jobId}`;
    if (!job) return res.status(404).json({ error: 'Job not found' });
    if (job.assigned_provider_id !== req.user.id) return res.status(403).json({ error: 'Only assigned provider can post updates' });

    const result = await sql`
      INSERT INTO job_updates (service_request_id, provider_id, message, image_url)
      VALUES (${jobId}, ${req.user.id}, ${message}, ${imageUrl})
      RETURNING id, service_request_id, provider_id, message, image_url, created_at
    `;

    await sql`
      INSERT INTO notifications (user_id, type, payload)
      VALUES (
        ${job.customer_id},
        'job_update',
        ${sql.json({ jobId, message, imageUrl })}
      )
    `;

    res.json(result[0]);
  } catch (err) {
    console.error('Error posting job update:', err);
    res.status(500).json({ error: 'Failed to post update' });
  }
});

// List jobs assigned to this provider
router.get('/provider/my-jobs', requireAuth, requireProvider, async (req, res) => {
  try {
    await ensureServiceRequestSchema();
    const providerId = req.user.id;
    const jobs = await sql`
      SELECT
        sr.id,
          sr.title,
          sr.category,
          sr.description,
          sr.preferred_date,
          sr.preferred_timezone,
          sr.status,
          sr.created_at,
          sr.assigned_provider_id,
          u.name AS customer_name,
          u.email AS customer_email,
          u.phone AS customer_phone
      FROM service_requests sr
      JOIN users u ON u.id = sr.customer_id
      WHERE sr.assigned_provider_id = ${providerId} AND sr.status IN ('taken','ongoing','paused','done')
      ORDER BY sr.created_at DESC
    `;

    const ids = jobs.map(j => j.id);
    let updates = [];
    if (ids.length) {
      for (const sid of ids) {
        const rows = await sql`SELECT * FROM job_updates WHERE service_request_id = ${sid} ORDER BY created_at ASC`;
        updates = updates.concat(rows);
      }
    }

    let invoices = [];
    if (ids.length) {
      for (const sid of ids) {
        const invRows = await sql`SELECT * FROM invoices WHERE service_request_id = ${sid} ORDER BY created_at DESC`;
        invoices = invoices.concat(invRows);
      }
    }

    let mediaRows = [];
    if (ids.length) {
      mediaRows = await sql`
        SELECT id, service_request_id, url, media_type, mime_type, original_name, file_size, created_at
        FROM service_request_media
        WHERE service_request_id = ANY(${ids})
        ORDER BY id
      `;
    }

    const serializeDate = (value) => {
      if (!value) return null;
      if (value instanceof Date) return value.toISOString();
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
    };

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

    res.json(jobs.map((request) => ({
      id: request.id,
      title: request.title,
      category: request.category,
      description: request.description,
      preferredDate: serializeDate(request.preferred_date),
      preferredTimezone: request.preferred_timezone || null,
      status: request.status,
      createdAt: serializeDate(request.created_at),
      customerName: request.customer_name || '',
      customerEmail: request.customer_email || '',
      customerPhone: request.customer_phone || '',
      assignedToMe: request.assigned_provider_id === providerId,
      attachments: attachmentsMap.get(request.id) || [],
      updates: updates.filter(u => u.service_request_id === request.id).map(u => ({ id: u.id, message: u.message, imageUrl: u.image_url, createdAt: serializeDate(u.created_at) })),
      invoices: invoices.filter(i => i.service_request_id === request.id).map(i => ({
        id: i.id,
        amount: Number(i.amount ?? i.total_amount),
        currency: i.currency,
        notes: i.notes,
        paid: i.paid,
        createdAt: serializeDate(i.created_at),
        paidAt: serializeDate(i.paid_at),
        platformFeePercent: Number(i.platform_fee_percent || 0),
        platformFeeAmount: Number(i.platform_fee_amount || 0),
        netAmount: Number((Number(i.amount ?? i.total_amount) || 0) - (Number(i.platform_fee_amount) || 0))
      }))
    })));
  } catch (err) {
    console.error('Error fetching my jobs:', err);
    res.status(500).json({ error: 'Failed to fetch my jobs' });
  }
});

// Provider earnings summary
router.get('/provider/earnings', requireAuth, requireProvider, async (req, res) => {
  try {
    await ensureServiceRequestSchema();
    const providerId = req.user.id;
    const feePercent = await getPlatformFeePercent();
    const [{ total_gross = 0, total_fee = 0 } = {}] = await sql`
      SELECT
        COALESCE(SUM(amount), 0) AS total_gross,
        COALESCE(SUM(platform_fee_amount), 0) AS total_fee
      FROM invoices
      WHERE provider_id = ${providerId} AND paid = true
    `;
    const [{ unpaid_gross = 0 } = {}] = await sql`
      SELECT COALESCE(SUM(amount), 0) AS unpaid_gross
      FROM invoices
      WHERE provider_id = ${providerId} AND paid = false
    `;

    const gross = Number(total_gross) || 0;
    const fee = Number(total_fee) || 0;
    const unpaid = Number(unpaid_gross) || 0;

    res.json({
      totalGross: gross,
      totalFees: fee,
      totalNet: Number(gross - fee),
      unpaidGross: unpaid,
      feePercent
    });
  } catch (err) {
    console.error('Error fetching provider earnings:', err);
    res.status(500).json({ error: 'Failed to load earnings' });
  }
});

// Public list of active providers for customers to browse
router.get('/providers', requireAuth, async (req, res) => {
  try {
    await ensureProviderSchema();

    const qRaw = typeof req.query?.q === 'string' ? req.query.q.trim() : '';
    const q = qRaw.length ? `%${qRaw}%` : null;

    const providers = q
      ? await sql`
          SELECT
            u.id,
            u.name,
            u.email,
            u.photo_url,
            u.phone,
            pp.company_name,
            pp.skills,
            pp.hourly_rate,
            pp.bio
          FROM users u
          LEFT JOIN provider_profiles pp ON pp.user_id = u.id
          WHERE LOWER(u.role) = 'provider'
            AND (u.status IS NULL OR LOWER(u.status) = 'active')
            AND (
              LOWER(u.name) LIKE LOWER(${q}) OR
              LOWER(COALESCE(pp.company_name, '')) LIKE LOWER(${q}) OR
              LOWER(COALESCE(pp.skills::text, '')) LIKE LOWER(${q})
            )
          ORDER BY u.id DESC
        `
      : await sql`
          SELECT
            u.id,
            u.name,
            u.email,
            u.photo_url,
            u.phone,
            pp.company_name,
            pp.skills,
            pp.hourly_rate,
            pp.bio
          FROM users u
          LEFT JOIN provider_profiles pp ON pp.user_id = u.id
          WHERE LOWER(u.role) = 'provider' AND (u.status IS NULL OR LOWER(u.status) = 'active')
          ORDER BY u.id DESC
        `;

    const mapped = providers.map((p) => {
      const [firstName = '', ...rest] = typeof p.name === 'string' ? p.name.trim().split(/\s+/) : [''];
      const lastName = rest.join(' ');
      let skills = [];
      if (Array.isArray(p.skills)) skills = p.skills;
      else if (typeof p.skills === 'string' && p.skills.length) {
        try { skills = JSON.parse(p.skills); } catch { skills = p.skills.split(',').map(s => s.trim()); }
      }

      return {
        id: p.id,
        firstName,
        lastName,
        email: p.email || '',
        photoUrl: p.photo_url || null,
        phone: p.phone || '',
        company: p.company_name || '',
        skills,
        hourlyRate: p.hourly_rate ? Number(p.hourly_rate) : null,
        bio: p.bio || ''
      };
    });

    res.json(mapped);
  } catch (err) {
    console.error('Error fetching providers list:', err);
    res.status(500).json({ error: 'Failed to fetch providers' });
  }
});

export default router;
