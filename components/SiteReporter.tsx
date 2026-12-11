"use client";
// The site's page_view reporter. The measurement kit's SiteEvents component
// hangs off the kit's own Header, Footer and ToolFrame chrome; this site's
// pages use their own chrome, so the site mounts its own reporter once, at the
// root layout, and it reports page_view on every page and every client-side
// navigation through the kit's pageView() (entrance, referrer and utm_source
// on the visit's first page, privacy-gated like every other event).
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { pageView, trackSeen } from "@/lib/shipsite-events";

export function SiteReporter() {
  const path = usePathname();
  useEffect(() => {
    pageView();
  }, [path]);
  useEffect(() => {
    // The kit's SiteEvents watcher reports an export when a visitor presses a
    // download link, but it hangs off the kit's own chrome, which these pages
    // do not render. Catch the press at the DOM instead, in the capture
    // phase, so an export is reported even when the press misses the tool's
    // own React handler; trackSeen waits 1.2 s and stays quiet when the
    // site's helper (sen) already reported the same press.
    const onPress = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("a[download], [data-shipsite-export]")) {
        trackSeen("export", { tool: "reverse-audio", format: "wav" });
      }
    };
    document.addEventListener("click", onPress, true);
    return () => document.removeEventListener("click", onPress, true);
  }, []);
  return null;
}
