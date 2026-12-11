-- shipsite_events: the site's event record (POST /api/_site/events).
-- The site's measurement (lib/shipsite-events.ts) reports page_view,
-- task_start, task_complete, task_error and export here at the moment each
-- happens; every row keeps the shape owner-accounts.md names:
--   id          "evt_" plus 16 lowercase hex characters (the Worker's own id)
--   name        the event's name (^[a-z][a-z0-9_]{1,39}$)
--   path        the page the event happened on
--   props       the event's properties, a JSON object
--   occurred_at an ISO time (the Worker's clock, never the browser's)
--   sid         the visit's id, only when measurement mode is "session"
-- This table is measurement, not money: only the Worker's own code writes
-- purchase, refund, checkout_started and checkout_completed rows (with "evs_"
-- ids, from the payment webhook, when this site ever sells); the events route
-- refuses those four names, so Shipsite counts payments only from "evs_" rows.
-- Rows older than 90 days are deleted on write.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT NOT NULL,
  props TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  sid TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_occurred_at ON shipsite_events (occurred_at);
