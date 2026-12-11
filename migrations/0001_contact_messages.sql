-- The contact form's table, in the shape owner-accounts.md names so the
-- owner's inbox reads it: one row per message; id "msg_" plus 16 lowercase
-- hex characters; path the page the message was sent from; payload a JSON
-- object with name, email, message and any other field the form has;
-- created_at an ISO time. Nothing else in the site reads or writes it.
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_contact_messages_created ON shipsite_contact_messages (created_at);
