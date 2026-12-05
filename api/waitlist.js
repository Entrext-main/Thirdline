// Vercel serverless function: POST /api/waitlist
// Saves waitlist sign-ups to Postgres (Neon) using the DATABASE_URL environment variable.
// The table is created automatically on the first request if it does not exist.
const { neon } = require('@neondatabase/serverless');

let ready; // cached per warm function instance so the table check runs once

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
          id         BIGSERIAL PRIMARY KEY,
          role       TEXT        NOT NULL CHECK (role IN ('founder', 'advisor')),
          name       TEXT        NOT NULL,
          email      TEXT        NOT NULL,
          details    JSONB       NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`;
      // One entry per email per role, so repeat submissions do not create duplicates.
      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS waitlist_role_email_key
        ON waitlist (role, lower(email))`;
    })().catch((err) => {
      ready = undefined; // retry on the next request
      throw err;
    });
  }
  return ready;
}

const clean = (value, max) => String(value == null ? '' : value).trim().slice(0, max);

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

  const role = clean(body.role, 20);
  const name = clean(body.name, 120);
  const email = clean(body.email, 254).toLowerCase();

  if (role !== 'founder' && role !== 'advisor') {
    return res.status(400).json({ error: 'Please choose founder or advisor.' });
  }
  if (!name) return res.status(400).json({ error: 'Please enter your name.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const details =
    role === 'founder'
      ? { stage: clean(body.stage, 80), market: clean(body.market, 80), challenge: clean(body.challenge, 2000) }
      : { region: clean(body.region, 80), area: clean(body.area, 80), experience: clean(body.experience, 2000) };

  try {
    const sql = getSql();
    await ensureTable(sql);
    const rows = await sql`
      INSERT INTO waitlist (role, name, email, details)
      VALUES (${role}, ${name}, ${email}, ${JSON.stringify(details)}::jsonb)
      ON CONFLICT (role, lower(email)) DO NOTHING
      RETURNING id`;
    return res.status(200).json({ ok: true, duplicate: rows.length === 0 });
  } catch (err) {
    console.error('waitlist error:', err);
    return res.status(500).json({ error: 'Could not save right now. Please try again.' });
  }
};
