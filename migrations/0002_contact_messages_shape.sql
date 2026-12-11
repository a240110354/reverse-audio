-- 0001 first shipped as an older shape (a contact_messages table) and was
-- applied to the remote databases before its content was corrected to the
-- shape owner-accounts.md names. Wrangler records 0001 as applied, so a
-- database that already ran it never re-reads its edited text. This migration
-- brings every database — remote preview, remote production, fresh local dev —
-- to the shape the Worker writes: one row per message, the contract columns,
-- and drops the superseded table nothing ever wrote to.
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_contact_messages_created ON shipsite_contact_messages (created_at);

DROP TABLE IF EXISTS contact_messages;
