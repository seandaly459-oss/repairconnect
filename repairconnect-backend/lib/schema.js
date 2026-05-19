import sql from '../db.js';

const DEFAULT_PLATFORM_FEE_PERCENT = Number.isFinite(Number(process.env.PLATFORM_FEE_PERCENT))
  ? Number(process.env.PLATFORM_FEE_PERCENT)
  : 0;

let providerSchemaReadyPromise = null;
let serviceRequestSchemaReadyPromise = null;
let platformSettingsReadyPromise = null;

export async function ensureProviderSchema() {
  if (!providerSchemaReadyPromise) {
    providerSchemaReadyPromise = (async () => {
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS roles TEXT[]`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS photo_url TEXT`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT`;
        await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS address TEXT`;
      await sql`
        CREATE TABLE IF NOT EXISTS provider_profiles (
          user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          company_name TEXT,
          skills TEXT,
          hourly_rate NUMERIC(10,2),
          bio TEXT,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `;
    })().catch((err) => {
      providerSchemaReadyPromise = null;
      throw err;
    });
  }
  return providerSchemaReadyPromise;
}

export async function ensureServiceRequestSchema() {
  if (!serviceRequestSchemaReadyPromise) {
    serviceRequestSchemaReadyPromise = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS service_requests (
          id SERIAL PRIMARY KEY,
          customer_id INTEGER,
          title TEXT,
          category TEXT,
          description TEXT
        )
      `;

      await sql`
        ALTER TABLE service_requests
        ADD COLUMN IF NOT EXISTS customer_id INTEGER REFERENCES users(id) ON DELETE CASCADE
      `;

      await sql`
        ALTER TABLE service_requests
        ADD COLUMN IF NOT EXISTS title TEXT
      `;

      await sql`
        ALTER TABLE service_requests
        ADD COLUMN IF NOT EXISTS category TEXT
      `;

      await sql`
        ALTER TABLE service_requests
        ADD COLUMN IF NOT EXISTS description TEXT
      `;

      await sql`ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS preferred_date TIMESTAMP`;
      await sql`ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS status VARCHAR(50) DEFAULT 'pending'`;
      await sql`ALTER TABLE service_requests ALTER COLUMN status SET DEFAULT 'pending'`;
      await sql`ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`;
      await sql`ALTER TABLE service_requests ALTER COLUMN created_at SET DEFAULT CURRENT_TIMESTAMP`;
      await sql`ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`;
      await sql`ALTER TABLE service_requests ALTER COLUMN updated_at SET DEFAULT CURRENT_TIMESTAMP`;
      await sql`ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS preferred_timezone TEXT`;
        await sql`ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS assigned_provider_id INTEGER REFERENCES users(id)`;

      const columns = await sql`
        SELECT column_name, data_type
        FROM information_schema.columns
        WHERE table_name = 'service_requests'
          AND column_name = ANY(${["preferred_date", "created_at", "updated_at"]})
      `;

      const columnType = (name) =>
        columns.find((col) => col.column_name === name)?.data_type ?? null;

      if (columnType("preferred_date") !== "timestamp with time zone") {
        await sql`
          ALTER TABLE service_requests
          ALTER COLUMN preferred_date
          TYPE TIMESTAMPTZ
          USING
            CASE
              WHEN preferred_date IS NULL THEN NULL
              ELSE preferred_date AT TIME ZONE 'UTC'
            END
        `;
      }

      if (columnType("created_at") !== "timestamp with time zone") {
        await sql`
          ALTER TABLE service_requests
          ALTER COLUMN created_at
          TYPE TIMESTAMPTZ
          USING
            CASE
              WHEN created_at IS NULL THEN NULL
              ELSE created_at AT TIME ZONE 'UTC'
            END
        `;
      }

      if (columnType("updated_at") !== "timestamp with time zone") {
        await sql`
          ALTER TABLE service_requests
          ALTER COLUMN updated_at
          TYPE TIMESTAMPTZ
          USING
            CASE
              WHEN updated_at IS NULL THEN NULL
              ELSE updated_at AT TIME ZONE 'UTC'
            END
        `;
      }

      await sql`CREATE INDEX IF NOT EXISTS idx_service_requests_customer ON service_requests(customer_id)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_service_requests_status ON service_requests(status)`;
      await sql`
        CREATE TABLE IF NOT EXISTS job_updates (
          id SERIAL PRIMARY KEY,
          service_request_id INTEGER REFERENCES service_requests(id) ON DELETE CASCADE,
          provider_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          message TEXT,
          image_url TEXT,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS notifications (
          id SERIAL PRIMARY KEY,
          user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
          type TEXT,
          payload JSONB,
          read BOOLEAN DEFAULT false,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS service_request_media (
          id SERIAL PRIMARY KEY,
          service_request_id INTEGER REFERENCES service_requests(id) ON DELETE CASCADE,
          url TEXT NOT NULL,
          media_type TEXT,
          mime_type TEXT,
          original_name TEXT,
          file_size INTEGER,
          created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_service_request_media_request ON service_request_media(service_request_id)`;
      await sql`
        CREATE TABLE IF NOT EXISTS invoices (
          id SERIAL PRIMARY KEY,
          service_request_id INTEGER REFERENCES service_requests(id) ON DELETE CASCADE,
          provider_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          customer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          amount NUMERIC(10,2) NOT NULL,
          currency TEXT DEFAULT 'USD',
          notes TEXT,
          paid BOOLEAN DEFAULT false,
          paid_at TIMESTAMP,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `;
      await sql`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS amount NUMERIC(10,2)`;
      await sql`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS currency TEXT DEFAULT 'USD'`;
      await sql`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS notes TEXT`;
      await sql`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS paid BOOLEAN DEFAULT false`;
      await sql`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS paid_at TIMESTAMP`;
      await sql`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`;
      await sql`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS platform_fee_percent NUMERIC(6,4) DEFAULT 0`;
      await sql`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS platform_fee_amount NUMERIC(10,2) DEFAULT 0`;
    })().catch((err) => {
      serviceRequestSchemaReadyPromise = null;
      throw err;
    });
  }

  return serviceRequestSchemaReadyPromise;
}

export async function ensurePlatformSettings() {
  if (!platformSettingsReadyPromise) {
    platformSettingsReadyPromise = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS platform_settings (
          key TEXT PRIMARY KEY,
          value TEXT
        )
      `;
      await sql`
        INSERT INTO platform_settings (key, value)
        VALUES ('platform_fee_percent', ${String(DEFAULT_PLATFORM_FEE_PERCENT)})
        ON CONFLICT (key) DO NOTHING
      `;
    })().catch((err) => {
      platformSettingsReadyPromise = null;
      throw err;
    });
  }
  return platformSettingsReadyPromise;
}

export async function getPlatformFeePercent() {
  await ensurePlatformSettings();
  const [row] = await sql`SELECT value FROM platform_settings WHERE key = 'platform_fee_percent'`;
  const parsed = Number(row?.value);
  if (Number.isFinite(parsed)) return parsed;
  const fallback = DEFAULT_PLATFORM_FEE_PERCENT;
  await sql`
    INSERT INTO platform_settings (key, value)
    VALUES ('platform_fee_percent', ${String(fallback)})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
  `;
  return fallback;
}

export async function updatePlatformFeePercent(value) {
  await ensurePlatformSettings();
  await sql`
    INSERT INTO platform_settings (key, value)
    VALUES ('platform_fee_percent', ${String(value)})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
  `;
}
