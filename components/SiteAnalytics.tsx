"use client";
// The owner's analytics tags (lib/site-config.json "analyticsTags"), loaded
// on the production site only and never on a preview, each key only when the
// owner has that platform. An absent or empty analyticsTags — this site's
// state until the owner connects a platform — loads nothing and renders
// nothing either way. The measurement kit (lib/shipsite-events.ts) reports
// the site's own events to every platform this loads (gtag, plausible,
// clarity) in production, and worker.mjs keeps their hosts in the
// Content-Security-Policy (withMeasurementHosts). No page URL, origin or
// domain is hard-coded here: the tags come from site-config, the page's
// canonical origin comes from NEXT_PUBLIC_SITE_URL at build time
// (lib/site-config.ts), and nothing in this file binds or redirects a domain.
import { useEffect } from "react";
import { siteConfig, isPreviewDeployment } from "../lib/site-config";

type AnalyticsTags = {
  ga4?: string;
  gtm?: string;
  clarity?: string;
  cloudflare?: { token?: string };
  plausible?: { src?: string; domain?: string };
};

function addScript(src: string, attrs: Record<string, string> = {}): void {
  const script = document.createElement("script");
  script.src = src;
  script.async = true;
  for (const [name, value] of Object.entries(attrs)) script.setAttribute(name, value);
  document.head.appendChild(script);
}

/** Google Analytics 4 / gtag: the dataLayer plus its loader, keyed by the measurement id. */
function loadGa4(id: string): void {
  const w = window as unknown as { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };
  w.dataLayer = w.dataLayer || [];
  if (!w.gtag) w.gtag = function gtag(...args: unknown[]) { w.dataLayer!.push(args); };
  w.gtag("js", new Date());
  w.gtag("config", id);
  addScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`);
}

/** Google Tag Manager: the container loader pushes onto the same dataLayer. */
function loadGtm(id: string): void {
  const w = window as unknown as { dataLayer?: unknown[] };
  w.dataLayer = w.dataLayer || [];
  w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
  addScript(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`);
}

/** Microsoft Clarity: its tag script records session behaviour under the project id. */
function loadClarity(id: string): void {
  addScript(`https://www.clarity.ms/tag/${encodeURIComponent(id)}`);
}

/** Cloudflare Web Analytics: the beacon, keyed by the site's token. */
function loadCloudflare(token: string): void {
  addScript("https://static.cloudflareinsights.com/beacon.min.js", { "data-cf-beacon": JSON.stringify({ token }) });
}

/** Plausible: the owner's own script URL and the domain it counts. */
function loadPlausible(src: string, domain: string): void {
  addScript(src, { "data-domain": domain });
}

export function SiteAnalytics() {
  useEffect(() => {
    if (isPreviewDeployment()) return;
    const tags = (siteConfig as { analyticsTags?: AnalyticsTags | null }).analyticsTags;
    if (!tags || typeof tags !== "object") return;
    if (typeof tags.ga4 === "string" && tags.ga4) loadGa4(tags.ga4);
    if (typeof tags.gtm === "string" && tags.gtm) loadGtm(tags.gtm);
    if (typeof tags.clarity === "string" && tags.clarity) loadClarity(tags.clarity);
    if (typeof tags.cloudflare?.token === "string" && tags.cloudflare.token) loadCloudflare(tags.cloudflare.token);
    if (typeof tags.plausible?.src === "string" && tags.plausible.src) {
      loadPlausible(tags.plausible.src, typeof tags.plausible.domain === "string" ? tags.plausible.domain : "");
    }
  }, []);
  return null;
}
