"use client";
// The site's event record: one helper reporting the plan's own events at the
// moment each happens to the site's record (POST /api/_site/events, the site's
// Worker, which stores them in its D1 `shipsite_events` table). It calls the
// measurement kit's track() — the kit owns the payload shape, the privacy
// gating (lib/site-config.json runtimePrivacy.analytics, Do Not Track / GPC)
// and the forwarding to any analytics platform the page loads from
// lib/site-config.json analyticsTags — so the site never re-implements the
// reporting itself.
//
// Nothing here fires on page load: task_start only when the visitor's own
// input starts the job, task_complete / task_error when that run ends, export
// on the press of the download. page_view is the one view-time event and is
// reported by SiteReporter (components/SiteReporter.tsx), mounted once per
// page.
import { track } from "./shipsite-events";

type EventProps = Record<string, string | number | boolean>;

const TOOL = "reverse-audio";

/** The visitor's input started the reverse job (a file lands, or a recording stops to be processed). */
export function reportTaskStart(props: EventProps = {}): void {
  track("task_start", { tool: TOOL, ...props });
}

/** The job finished and the reversed audio is ready to hear and download. */
export function reportTaskComplete(props: EventProps = {}): void {
  track("task_complete", { tool: TOOL, ...props });
}

/** The job failed (a file the browser cannot decode, or another engine error). */
export function reportTaskError(props: EventProps = {}): void {
  track("task_error", { tool: TOOL, ...props });
}

/** The visitor pressed the download of the reversed WAV. */
export function reportExport(props: EventProps = {}): void {
  track("export", { tool: TOOL, ...props });
}
