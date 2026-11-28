import { neon } from '@neondatabase/serverless'

type Sql = ReturnType<typeof neon>

let client: Sql | null = null
let schemaReady: Promise<void> | null = null

const createSchema = async (sql: Sql) => {
  await sql`
    CREATE TABLE IF NOT EXISTS events (
      id BIGSERIAL PRIMARY KEY,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      name TEXT NOT NULL,
      visitor_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      path TEXT,
      props JSONB NOT NULL DEFAULT '{}'::jsonb,
      country TEXT,
      region TEXT,
      city TEXT,
      device TEXT,
      browser TEXT,
      os TEXT,
      referrer TEXT
    )`
  await sql`
    ALTER TABLE events
      ADD COLUMN IF NOT EXISTS ip TEXT,
      ADD COLUMN IF NOT EXISTS user_agent TEXT,
      ADD COLUMN IF NOT EXISTS postal_code TEXT,
      ADD COLUMN IF NOT EXISTS latitude TEXT,
      ADD COLUMN IF NOT EXISTS longitude TEXT,
      ADD COLUMN IF NOT EXISTS context JSONB NOT NULL DEFAULT '{}'::jsonb,
      ADD COLUMN IF NOT EXISTS network TEXT,
      ADD COLUMN IF NOT EXISTS network_range TEXT`
  await sql`CREATE INDEX IF NOT EXISTS events_created_at_idx ON events (created_at DESC)`
  await sql`CREATE INDEX IF NOT EXISTS events_visitor_idx ON events (visitor_id)`
  await sql`CREATE INDEX IF NOT EXISTS events_session_idx ON events (session_id)`
}

// Returns null when no database is connected, so tracking degrades silently.
export const getDb = async (): Promise<Sql | null> => {
  const url = process.env.DATABASE_URL
  if (!url) return null
  const sql = (client ??= neon(url))
  schemaReady ??= createSchema(sql).catch((error) => {
    schemaReady = null
    throw error
  })
  await schemaReady
  return sql
}
