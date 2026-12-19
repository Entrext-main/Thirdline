// Vercel serverless function: POST /api/waitlist
// Saves waitlist sign-ups (role + LinkedIn profile URL) to Postgres (Neon) using DATABASE_URL.
// The table is created, and older versions of it are migrated, automatically on the first request.
const { neon } = require('@neondatabase/serverless');

let ready; // cached per warm function instance so the setup runs once

function getSql() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  return neon(url);
}

function ensureTable(sql) {
  if (!ready) {
    ready = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS waitlist (
          id           BIGSERIAL PRIMARY KEY,
          role         TEXT        NOT NULL CHECK (role IN ('founder', 'advisor')),
          linkedin_url TEXT,
          created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      // Migrate a table created by an earlier version (name / email / details columns).
      await sql`ALTER TABLE waitlist ADD COLUMN IF NOT EXISTS linkedin_url TEXT`;
      await sql`
        DO $$
        BEGIN
          IF EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = current_schema() AND table_name = 'waitlist' AND column_name = 'name') THEN
            ALTER TABLE waitlist ALTER COLUMN name DROP NOT NULL;
          END IF;
          IF EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = current_schema() AND table_name = 'waitlist' AND column_name = 'email') THEN
            ALTER TABLE waitlist ALTER COLUMN email DROP NOT NULL;
          END IF;
        END $$`;
      await sql`DROP INDEX IF EXISTS waitlist_role_email_key`;
      // One entry per LinkedIn profile per role, so repeat submissions do not create duplicates.
      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS waitlist_role_linkedin_key
        ON waitlist (role, lower(linkedin_url))`;
    })().catch((err) => {
      ready = undefined; // retry on the next request
      throw err;
    });
  }
  return ready;
}

const LINKEDIN_RE = /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)?linkedin\.com\/in\/([^/?#\s]+)/i;

// Accepts linkedin.com/in/name, www.linkedin.com/in/name/, https://in.linkedin.com/in/name?utm=..., etc.
function normalizeLinkedIn(input) {
  const m = LINKEDIN_RE.exec(String(input == null ? '' : input).trim().slice(0, 300));
  if (!m) return null;
  let handle = m[1];
  try { handle = decodeURIComponent(handle); } catch (e) { /* keep as typed */ }
  handle = handle.trim().toLowerCase();
  if (!handle || handle.length > 100) return null;
  return 'https://www.linkedin.com/in/' + encodeURIComponent(handle);
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  body = body || {};

  // Honeypot: real people never fill this hidden field.
  if (body.website) return res.status(200).json({ ok: true });

  const role = String(body.role == null ? '' : body.role).trim();
  if (role !== 'founder' && role !== 'advisor') {
    return res.status(400).json({ error: 'Please choose founder or expert.' });
  }

  const linkedin = normalizeLinkedIn(body.linkedin);
  if (!linkedin) {
    return res.status(400).json({ error: 'Please paste your LinkedIn profile link, like linkedin.com/in/yourname.' });
  }

  try {
    const sql = getSql();
    await ensureTable(sql);
    const rows = await sql`
      INSERT INTO waitlist (role, linkedin_url)
      VALUES (${role}, ${linkedin})
      ON CONFLICT (role, lower(linkedin_url)) DO NOTHING
      RETURNING id`;
    return res.status(200).json({ ok: true, duplicate: rows.length === 0 });
  } catch (err) {
    console.error('waitlist error:', err);
    return res.status(500).json({ error: 'Could not save right now. Please try again.' });
  }
};
