import "dotenv/config";
import bcrypt from "bcrypt";
import sql from "../db.js";
import {
  ensureProviderSchema,
  ensureServiceRequestSchema,
  ensurePlatformSettings,
} from "../lib/schema.js";

async function seed() {
  console.log("Running migrations...");
  await ensureProviderSchema();
  await ensureServiceRequestSchema();
  await ensurePlatformSettings();
  console.log("Migrations done.");

  // ── 1. Users ─────────────────────────────────────────────────────────────────
  const demoEmails = [
    "customer@demo.com",
    "provider1@demo.com",
    "provider2@demo.com",
  ];

  const existing = await sql`
    SELECT email FROM users WHERE email = ANY(${demoEmails})
  `;
  const existingSet = new Set(existing.map((r) => r.email));

  // Check if the full seed has already run (users + at least one invoice)
  if (existingSet.size === demoEmails.length) {
    const [{ cnt }] = await sql`
      SELECT COUNT(*)::int AS cnt
      FROM invoices i
      JOIN users u ON u.id = i.customer_id
      WHERE u.email = 'customer@demo.com'
    `;
    if (Number(cnt) > 0) {
      console.log("Demo data already seeded — skipping.");
      await sql.end();
      return;
    }
    console.log("Demo users exist but seed is incomplete — continuing...");
  }

  const hash = await bcrypt.hash("demo123", 10);

  const usersToInsert = [
    { name: "Alex Johnson",    email: "customer@demo.com",   role: "customer",  status: "active",  skills: null, company: null,              hourlyRate: null, bio: null },
    { name: "Maria Garcia",    email: "provider1@demo.com",  role: "provider",  status: "active",  skills: '["Plumbing","HVAC","Electrical"]', company: "Garcia Home Services", hourlyRate: 85,   bio: "Licensed plumber and HVAC technician with 12 years of residential and commercial experience." },
    { name: "James Carter",    email: "provider2@demo.com",  role: "provider",  status: "active",  skills: '["Carpentry","Roofing","Painting"]', company: "Carter & Co. Contractors", hourlyRate: 70, bio: "General contractor specialising in exterior repairs, fencing, roofing, and interior finishing." },
  ];

  const insertedUsers = {};

  for (const u of usersToInsert) {
    if (existingSet.has(u.email)) {
      const [row] = await sql`SELECT id FROM users WHERE email = ${u.email}`;
      insertedUsers[u.email] = row.id;
      console.log(`Skipped existing user: ${u.email}`);
      continue;
    }

    const [row] = await sql`
      INSERT INTO users (name, email, password_hash, role, status)
      VALUES (${u.name}, ${u.email}, ${hash}, ${u.role}, ${u.status})
      RETURNING id
    `;
    insertedUsers[u.email] = row.id;
    console.log(`Created user: ${u.email} (id ${row.id})`);

    if (u.role === "provider") {
      await sql`
        INSERT INTO provider_profiles (user_id, company_name, skills, hourly_rate, bio)
        VALUES (${row.id}, ${u.company}, ${u.skills}, ${u.hourlyRate}, ${u.bio})
        ON CONFLICT (user_id) DO NOTHING
      `;

      await sql`
        UPDATE users
        SET roles = ${sql.array(JSON.parse(u.skills))}
        WHERE id = ${row.id}
      `;
    }
  }

  const customerId  = insertedUsers["customer@demo.com"];
  const provider1Id = insertedUsers["provider1@demo.com"];
  const provider2Id = insertedUsers["provider2@demo.com"];

  // ── 2. Service Requests ───────────────────────────────────────────────────────
  const now = new Date();
  const daysAgo = (n) => new Date(now - n * 86400000).toISOString();

  const serviceRequests = [
    {
      title:       "Kitchen sink is leaking under the cabinet",
      category:    "Plumbing",
      description: "There's a slow but steady drip coming from the P-trap under my kitchen sink. The cabinet floor is damp and I can see water staining on the wood. Needs to be inspected and repaired as soon as possible.",
      status:      "pending",
      assignedId:  null,
      preferred:   daysAgo(-2),
      created:     daysAgo(3),
    },
    {
      title:       "Electrical outlet not working in living room",
      category:    "Electrical",
      description: "Two outlets on the east wall of my living room stopped working after a power surge last week. The circuit breaker looks fine. I suspect the GFCI outlet tripped but resetting it hasn't helped.",
      status:      "pending",
      assignedId:  null,
      preferred:   daysAgo(-3),
      created:     daysAgo(2),
    },
    {
      title:       "HVAC unit making loud rattling noise",
      category:    "HVAC",
      description: "My central air unit started making a loud rattling noise whenever it cycles on. It runs for about 10 minutes then shuts off. I think there may be debris in the fan or a loose part. Needs urgent attention before summer.",
      status:      "ongoing",
      assignedId:  provider1Id,
      preferred:   daysAgo(1),
      created:     daysAgo(7),
    },
    {
      title:       "Backyard fence section has fallen over",
      category:    "Carpentry",
      description: "A 12-foot section of my cedar privacy fence collapsed after last week's storm. Three posts are broken at the base and the panels need replacing. I have the materials on hand if the provider can supply labour only.",
      status:      "done",
      assignedId:  provider2Id,
      preferred:   daysAgo(5),
      created:     daysAgo(14),
    },
    {
      title:       "Annual roof inspection before winter",
      category:    "Roofing",
      description: "Looking for a licensed roofer to do a full inspection of my asphalt shingle roof before the winter season. The roof is 8 years old and I want to check for any missing shingles, flashing issues, or soft spots.",
      status:      "cancelled",
      assignedId:  null,
      preferred:   null,
      created:     daysAgo(10),
    },
  ];

  const srIds = {};

  for (const sr of serviceRequests) {
    const [row] = await sql`
      INSERT INTO service_requests
        (customer_id, title, category, description, preferred_date, preferred_timezone, status, assigned_provider_id, created_at, updated_at)
      VALUES
        (${customerId}, ${sr.title}, ${sr.category}, ${sr.description},
         ${sr.preferred}, 'America/New_York', ${sr.status}, ${sr.assignedId},
         ${sr.created}, ${sr.created})
      RETURNING id
    `;
    srIds[sr.title] = row.id;
    console.log(`Created service request: "${sr.title}" (id ${row.id}, status: ${sr.status})`);
  }

  // ── 3. Job updates for the ongoing HVAC job ───────────────────────────────────
  const hvacId = srIds["HVAC unit making loud rattling noise"];
  await sql`
    INSERT INTO job_updates (service_request_id, provider_id, message, created_at)
    VALUES
      (${hvacId}, ${provider1Id}, 'Initial inspection complete. Found a loose fan blade and debris in the condenser unit. Ordered a replacement blade — will return Thursday to finish the repair.', ${daysAgo(4)}),
      (${hvacId}, ${provider1Id}, 'Replacement part arrived. Cleaning condenser coils and installing new fan blade now.', ${daysAgo(1)})
  `;
  console.log("Created job updates for HVAC request.");

  // ── 4. Invoices ───────────────────────────────────────────────────────────────
  const fenceId = srIds["Backyard fence section has fallen over"];

  const invoiceData = [
    {
      srId:       hvacId,
      providerId: provider1Id,
      amount:     150.00,
      notes:      "HVAC inspection, condenser cleaning, and fan blade replacement. 2 hrs labour @ $65/hr + $20 parts.",
      paid:       false,
      paidAt:     null,
      created:    daysAgo(1),
    },
    {
      srId:       fenceId,
      providerId: provider2Id,
      amount:     275.00,
      notes:      "Fence repair — removal of 3 broken posts, installation of new cedar panels, 4 hrs labour @ $60/hr + $35 materials.",
      paid:       true,
      paidAt:     daysAgo(2),
      created:    daysAgo(4),
    },
  ];

  const invoiceIds = {};

  for (const inv of invoiceData) {
    const [row] = await sql`
      INSERT INTO invoices
        (service_request_id, provider_id, customer_id, amount, currency, notes,
         platform_fee_percent, platform_fee_amount, paid, paid_at, created_at)
      VALUES
        (${inv.srId}, ${inv.providerId}, ${customerId}, ${inv.amount}, 'USD',
         ${inv.notes}, 0, 0, ${inv.paid}, ${inv.paidAt}, ${inv.created})
      RETURNING id
    `;
    invoiceIds[inv.srId] = row.id;
    console.log(`Created invoice #${row.id}: $${inv.amount} (paid: ${inv.paid})`);
  }

  // ── 5. Notifications ──────────────────────────────────────────────────────────
  const notifications = [
    {
      userId:  customerId,
      type:    "job_status",
      payload: { jobId: hvacId,   status: "taken",    by: provider1Id, role: "provider" },
      read:    true,
      created: daysAgo(6),
    },
    {
      userId:  customerId,
      type:    "job_status",
      payload: { jobId: hvacId,   status: "ongoing",  by: provider1Id, role: "provider" },
      read:    true,
      created: daysAgo(4),
    },
    {
      userId:  customerId,
      type:    "job_update",
      payload: { jobId: hvacId,   message: "Initial inspection complete. Found a loose fan blade and debris in the condenser unit. Ordered a replacement blade — will return Thursday to finish the repair." },
      read:    true,
      created: daysAgo(4),
    },
    {
      userId:  customerId,
      type:    "job_status",
      payload: { jobId: fenceId,  status: "done",     by: provider2Id, role: "provider" },
      read:    true,
      created: daysAgo(5),
    },
    {
      userId:  customerId,
      type:    "invoice",
      payload: { invoiceId: invoiceIds[fenceId], serviceRequestId: fenceId, amount: 275, currency: "USD", notes: invoiceData[1].notes, pdfPath: `/invoices/${invoiceIds[fenceId]}/pdf` },
      read:    true,
      created: daysAgo(4),
    },
    {
      userId:  customerId,
      type:    "invoice",
      payload: { invoiceId: invoiceIds[hvacId],  serviceRequestId: hvacId,  amount: 150, currency: "USD", notes: invoiceData[0].notes, pdfPath: `/invoices/${invoiceIds[hvacId]}/pdf` },
      read:    false,
      created: daysAgo(1),
    },
    {
      userId:  customerId,
      type:    "job_update",
      payload: { jobId: hvacId, message: "Replacement part arrived. Cleaning condenser coils and installing new fan blade now." },
      read:    false,
      created: daysAgo(1),
    },
  ];

  for (const n of notifications) {
    await sql`
      INSERT INTO notifications (user_id, type, payload, read, created_at)
      VALUES (${n.userId}, ${n.type}, ${sql.json(n.payload)}, ${n.read}, ${n.created})
    `;
  }
  console.log(`Created ${notifications.length} notifications.`);

  console.log("\nSeed complete. Demo credentials:");
  console.log("  customer@demo.com  /  demo123");
  console.log("  provider1@demo.com /  demo123");
  console.log("  provider2@demo.com /  demo123");

  await sql.end();
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
