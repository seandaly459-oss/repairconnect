import express from 'express';
import sql from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { ensureServiceRequestSchema, getPlatformFeePercent } from '../lib/schema.js';

const router = express.Router();

// Create an invoice for a completed job (provider only)
router.post('/invoices', requireAuth, async (req, res) => {
  try {
    await ensureServiceRequestSchema();
    const providerId = req.user.id;
    const { serviceRequestId, amount, currency = 'USD', notes = '' } = req.body || {};
    const srId = Number.parseInt(serviceRequestId, 10);
    if (Number.isNaN(srId) || !amount) return res.status(400).json({ error: 'Missing serviceRequestId or amount' });

    const [job] = await sql`SELECT id, customer_id, assigned_provider_id, status FROM service_requests WHERE id = ${srId}`;
    if (!job) return res.status(404).json({ error: 'Service request not found' });
    if (job.assigned_provider_id !== providerId) return res.status(403).json({ error: 'Only assigned provider can create invoice' });
    if ((job.status || '').toLowerCase() !== 'done') return res.status(400).json({ error: 'Invoice can only be created for completed jobs' });

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) return res.status(400).json({ error: 'Invalid amount' });
    const feePercent = await getPlatformFeePercent();
    const platformFeeAmount = feePercent > 0 ? Number((numericAmount * feePercent).toFixed(2)) : 0;

    const inserted = await sql`
      INSERT INTO invoices (service_request_id, provider_id, customer_id, amount, total_amount, currency, notes, platform_fee_percent, platform_fee_amount)
      VALUES (${srId}, ${providerId}, ${job.customer_id}, ${numericAmount}, ${numericAmount}, ${currency}, ${notes}, ${feePercent}, ${platformFeeAmount})
      RETURNING id, service_request_id, provider_id, customer_id, COALESCE(amount, total_amount) AS amount, currency, notes, paid, created_at, platform_fee_percent, platform_fee_amount
    `;

    const invoice = inserted[0];

    try {
      const pdfPath = `/invoices/${invoice.id}/pdf`;
      await sql`INSERT INTO notifications (user_id, type, payload) VALUES (${job.customer_id}, 'invoice', ${sql.json({ invoiceId: invoice.id, serviceRequestId: srId, amount: Number(invoice.amount), currency: invoice.currency, notes, pdfPath })})`;
    } catch (nerr) {
      console.error('Failed to create invoice notification:', nerr);
    }

    const responseInvoice = {
      id: invoice.id,
      service_request_id: invoice.service_request_id,
      provider_id: invoice.provider_id,
      customer_id: invoice.customer_id,
      amount: Number(invoice.amount),
      currency: invoice.currency,
      notes: invoice.notes,
      paid: invoice.paid,
      created_at: invoice.created_at,
      platform_fee_percent: Number(invoice.platform_fee_percent || 0),
      platform_fee_amount: Number(invoice.platform_fee_amount || 0)
    };

    res.status(201).json({ invoice: responseInvoice });
  } catch (err) {
    console.error('Error creating invoice:', err);
    res.status(500).json({ error: 'Failed to create invoice' });
  }
});

// List invoices for the authenticated user
router.get('/invoices', requireAuth, async (req, res) => {
  try {
    await ensureServiceRequestSchema();
    const userId = req.user.id;
    const role = (req.user.role || '').toLowerCase();

    let rows = [];
    if (role === 'provider') {
      rows = await sql`SELECT i.*, sr.title as service_title FROM invoices i LEFT JOIN service_requests sr ON sr.id = i.service_request_id WHERE i.provider_id = ${userId} ORDER BY i.created_at DESC`;
    } else if (role === 'customer') {
      rows = await sql`SELECT i.*, sr.title as service_title FROM invoices i LEFT JOIN service_requests sr ON sr.id = i.service_request_id WHERE i.customer_id = ${userId} ORDER BY i.created_at DESC`;
    } else if (role === 'admin') {
      rows = await sql`SELECT i.*, sr.title as service_title FROM invoices i LEFT JOIN service_requests sr ON sr.id = i.service_request_id ORDER BY i.created_at DESC`;
    } else {
      rows = await sql`SELECT i.*, sr.title as service_title FROM invoices i LEFT JOIN service_requests sr ON sr.id = i.service_request_id WHERE i.customer_id = ${userId} OR i.provider_id = ${userId} ORDER BY i.created_at DESC`;
    }

    const serializeDate = (v) => (v ? (v instanceof Date ? v.toISOString() : String(v)) : null);
    res.json(rows.map(r => ({
      id: r.id,
      serviceRequestId: r.service_request_id,
      serviceTitle: r.service_title || '',
      providerId: r.provider_id,
      customerId: r.customer_id,
      amount: Number(r.amount),
      currency: r.currency,
      notes: r.notes,
      paid: r.paid,
      paidAt: serializeDate(r.paid_at),
      createdAt: serializeDate(r.created_at),
      platformFeePercent: Number(r.platform_fee_percent || 0),
      platformFeeAmount: Number(r.platform_fee_amount || 0),
      netAmount: Number((Number(r.amount) || 0) - (Number(r.platform_fee_amount) || 0))
    })));
  } catch (err) {
    console.error('Error fetching invoices:', err);
    res.status(500).json({ error: 'Failed to fetch invoices' });
  }
});

// Mark an invoice as paid
router.put('/invoices/:id/pay', requireAuth, async (req, res) => {
  try {
    const invoiceId = Number.parseInt(req.params.id, 10);
    if (Number.isNaN(invoiceId)) return res.status(400).json({ error: 'Invalid invoice id' });

    const [inv] = await sql`SELECT id, provider_id, customer_id, paid FROM invoices WHERE id = ${invoiceId}`;
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });

    const userId = req.user.id;
    const role = (req.user.role || '').toLowerCase();

    if (role === 'customer' && inv.customer_id !== userId) return res.status(403).json({ error: 'Not allowed' });
    if (role === 'provider' && inv.provider_id !== userId) return res.status(403).json({ error: 'Not allowed' });

    if (inv.paid) return res.status(400).json({ error: 'Invoice already marked as paid' });

    const updated = await sql`
      UPDATE invoices SET paid = true, paid_at = NOW() WHERE id = ${invoiceId} RETURNING id, service_request_id, provider_id, customer_id, amount, currency, notes, paid, paid_at, created_at
    `;

    const updatedInv = updated[0];

    try {
      if (updatedInv.provider_id) {
        await sql`INSERT INTO notifications (user_id, type, payload) VALUES (${updatedInv.provider_id}, 'invoice_paid', ${sql.json({ invoiceId: updatedInv.id, serviceRequestId: updatedInv.service_request_id, amount: Number(updatedInv.amount) })})`;
      }
    } catch (nerr) {
      console.error('Failed to create invoice_paid notification:', nerr);
    }

    res.json({ invoice: updatedInv });
  } catch (err) {
    console.error('Error marking invoice paid:', err);
    res.status(500).json({ error: 'Failed to mark invoice paid' });
  }
});

// Debug helper: mark invoice paid via GET (enabled only when INVOICE_DEBUG_ENABLED=true)
router.get('/debug/pay-invoice/:id', async (req, res) => {
  try {
    if (process.env.INVOICE_DEBUG_ENABLED !== 'true') return res.status(404).send('Not found');
    const secret = process.env.INVOICE_DEBUG_SECRET;
    if (secret) {
      if (!req.query.secret || req.query.secret !== secret) return res.status(403).send('Forbidden');
    }

    const invoiceId = Number.parseInt(req.params.id, 10);
    if (Number.isNaN(invoiceId)) return res.status(400).send('Invalid invoice id');

    const updated = await sql`UPDATE invoices SET paid = true, paid_at = NOW() WHERE id = ${invoiceId} RETURNING id, service_request_id, provider_id, customer_id, amount`;
    if (!updated || updated.length === 0) return res.status(404).send('Invoice not found');
    const inv = updated[0];

    try {
      if (inv.provider_id) await sql`INSERT INTO notifications (user_id, type, payload) VALUES (${inv.provider_id}, 'invoice_paid', ${sql.json({ invoiceId: inv.id, serviceRequestId: inv.service_request_id, amount: Number(inv.amount) })})`;
    } catch (nerr) {
      console.error('Failed to create invoice_paid notification (debug):', nerr);
    }

    res.json({ invoice: inv, message: 'Marked paid (debug)' });
  } catch (err) {
    console.error('Debug pay-invoice failed:', err);
    res.status(500).json({ error: 'Failed to mark invoice paid' });
  }
});

// Create a Stripe Checkout session for an invoice
router.post('/invoices/:id/create-checkout', requireAuth, async (req, res) => {
  const invoiceId = Number.parseInt(req.params.id, 10);
  if (Number.isNaN(invoiceId)) return res.status(400).json({ error: 'Invalid invoice id' });

  const [inv] = await sql`
    SELECT i.id, i.amount, i.currency, i.customer_id, i.provider_id, u.email AS customer_email
    FROM invoices i
    LEFT JOIN users u ON u.id = i.customer_id
    WHERE i.id = ${invoiceId}
  `;
  if (!inv) return res.status(404).json({ error: 'Invoice not found' });

  const userId = req.user.id;
  const role = (req.user.role || '').toLowerCase();
  if (role === 'customer' && inv.customer_id !== userId) return res.status(403).json({ error: 'Not allowed' });
  if (role === 'provider' && inv.provider_id !== userId) return res.status(403).json({ error: 'Not allowed' });

  // NOTE: Stripe requires STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET to be set.
  // For local development, set INVOICE_DEBUG_ENABLED=true to use a debug pay URL instead.
  try {
    const StripeModule = await import('stripe');
    const Stripe = StripeModule.default;
    const stripeKey = process.env.STRIPE_SECRET_KEY;
    if (!stripeKey) {
      if (process.env.INVOICE_DEBUG_ENABLED === 'true') {
        const secret = process.env.INVOICE_DEBUG_SECRET ? `?secret=${encodeURIComponent(process.env.INVOICE_DEBUG_SECRET)}` : '';
        const base = process.env.API_BASE_URL || `http://localhost:${process.env.PORT || 8081}`;
        const debugUrl = `${base}/debug/pay-invoice/${invoiceId}${secret}`;
        return res.status(200).json({ debugUrl, message: 'Stripe not configured; returning debug pay URL' });
      }
      return res.status(501).json({ error: 'Stripe not configured (STRIPE_SECRET_KEY missing)' });
    }
    const stripe = Stripe(stripeKey);

    const clientOverride = typeof req.body?.clientOrigin === 'string' && req.body.clientOrigin.trim().length
      ? req.body.clientOrigin.trim()
      : null;
    const clientBase = (clientOverride || process.env.CLIENT_BASE_URL || req.headers.origin || 'http://localhost:3000').replace(/\/$/, '');
    const successUrl = process.env.STRIPE_SUCCESS_URL || `${clientBase}/customer/dashboard?payment=success`;
    const cancelUrl = process.env.STRIPE_CANCEL_URL || `${clientBase}/customer/dashboard?payment=cancel`;

    const amount = Math.round(Number(inv.amount) * 100);

    const checkoutPayload = {
      payment_method_types: ['card'],
      mode: 'payment',
      line_items: [{ price_data: { currency: inv.currency || 'usd', product_data: { name: `Invoice #${inv.id}` }, unit_amount: amount }, quantity: 1 }],
      success_url: successUrl,
      cancel_url: cancelUrl,
      metadata: { invoiceId: String(inv.id) }
    };
    if (inv.customer_email) checkoutPayload.customer_email = inv.customer_email;

    const session = await stripe.checkout.sessions.create(checkoutPayload);

    return res.json({ url: session.url });
  } catch (err) {
    console.error('Stripe checkout creation failed:', err);
    return res.status(501).json({ error: 'Stripe not available or misconfigured' });
  }
});

// Stripe webhook — marks invoices paid when checkout completes
router.post('/stripe/webhook', async (req, res) => {
  const sig = req.headers['stripe-signature'];
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  let event;
  try {
    if (webhookSecret) {
      const StripeModule = await import('stripe');
      const Stripe = StripeModule.default;
      const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
      const raw = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
      event = stripe.webhooks.constructEvent(raw, sig, webhookSecret);
    } else {
      event = req.body;
    }
  } catch (err) {
    console.error('Webhook signature verification failed:', err.message || err);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const invoiceId = session.metadata && session.metadata.invoiceId ? Number.parseInt(session.metadata.invoiceId, 10) : null;
    if (invoiceId) {
      try {
        const updated = await sql`UPDATE invoices SET paid = true, paid_at = NOW() WHERE id = ${invoiceId} RETURNING id, provider_id, customer_id, amount`;
        if (updated.length) {
          const inv = updated[0];
          if (inv.provider_id) {
            await sql`INSERT INTO notifications (user_id, type, payload) VALUES (${inv.provider_id}, 'invoice_paid', ${sql.json({ invoiceId: inv.id, amount: Number(inv.amount) })})`;
          }
        }
      } catch (err) {
        console.error('Failed to mark invoice paid via webhook:', err);
      }
    }
  }

  res.json({ received: true });
});

// Generate a PDF for an invoice
router.get('/invoices/:id/pdf', requireAuth, async (req, res) => {
  try {
    const invoiceId = Number.parseInt(req.params.id, 10);
    if (Number.isNaN(invoiceId)) return res.status(400).json({ error: 'Invalid invoice id' });

    const rows = await sql`SELECT i.*, sr.title as service_title, p.name as provider_name, p.email as provider_email, c.name as customer_name, c.email as customer_email FROM invoices i LEFT JOIN service_requests sr ON sr.id = i.service_request_id LEFT JOIN users p ON p.id = i.provider_id LEFT JOIN users c ON c.id = i.customer_id WHERE i.id = ${invoiceId}`;
    const inv = rows[0];
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });

    const userId = req.user.id;
    const role = (req.user.role || '').toLowerCase();
    if (role === 'customer' && inv.customer_id !== userId) return res.status(403).json({ error: 'Not allowed' });
    if (role === 'provider' && inv.provider_id !== userId) return res.status(403).json({ error: 'Not allowed' });

    let PDFDocument;
    try {
      const pdfMod = await import('pdfkit');
      PDFDocument = pdfMod.default || pdfMod;
    } catch (err) {
      console.error('pdfkit not available:', err);
      return res.status(501).json({ error: 'PDF generation not available (missing dependency)' });
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=invoice-${inv.id}.pdf`);

    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    doc.pipe(res);

    doc.fontSize(20).text('Invoice', { align: 'center' });
    doc.moveDown();

    doc.fontSize(12).text(`Invoice ID: ${inv.id}`);
    doc.text(`Date: ${new Date(inv.created_at).toLocaleString()}`);
    doc.moveDown();

    doc.fontSize(14).text('Provider', { underline: true });
    doc.fontSize(12).text(`${inv.provider_name || ''} (${inv.provider_email || ''})`);
    doc.moveDown();

    doc.fontSize(14).text('Customer', { underline: true });
    doc.fontSize(12).text(`${inv.customer_name || ''} (${inv.customer_email || ''})`);
    doc.moveDown();

    doc.fontSize(14).text('Service Request', { underline: true });
    doc.fontSize(12).text(`${inv.service_title || `Request #${inv.service_request_id}`}`);
    doc.moveDown();

    doc.fontSize(14).text('Summary / Notes', { underline: true });
    doc.fontSize(12).text(inv.notes || '');
    doc.moveDown();

    doc.fontSize(14).text('Amount', { underline: true });
    doc.fontSize(12).text(`${inv.currency || 'USD'} ${Number(inv.amount).toFixed(2)}`);
    doc.moveDown();

    doc.fontSize(12).text('Status: ' + (inv.paid ? `Paid at ${inv.paid_at}` : 'Unpaid'));

    doc.end();
  } catch (err) {
    console.error('Error generating invoice PDF:', err);
    res.status(500).json({ error: 'Failed to generate PDF' });
  }
});

export default router;
