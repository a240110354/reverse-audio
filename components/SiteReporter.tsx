"use client";
// The site's page_view reporter. The measurement kit's SiteEvents component
// hangs off the kit's own Header, Footer and ToolFrame chrome; this site's
// pages use their own chrome, so the site mounts its own reporter once, at the
// root layout, and it reports page_view on every page and every client-side
// navigation through the kit's pageView() (entrance, referrer and utm_source
// on the visit's first page, privacy-gated like every other event).
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { pageView } from "@/lib/shipsite-events";

export function SiteReporter() {
  const path = usePathname();
  useEffect(() => {
    pageView();
  }, [path]);
  return null;
}
