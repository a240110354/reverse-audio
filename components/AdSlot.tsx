"use client";

// Reserved, non-intrusive display-ad placements (owner request 2026-12: the
// site monetizes with display ads). Every placement renders its slot element
// immediately, so the page's layout is decided whether or not the owner has
// connected AdSense yet: with no publisher id configured
// (lib/site-config.json → ads.clientId) the slot renders hidden — zero layout
// shift, nothing visible, no script, no request. Only when a clientId is set
// does this load Google's AdSense library (once per page) and hand each <ins>
// to it. Previews never load ads; slots sit on the frame's own lines
// (app/globals.css .ad-slot) so they match the site's white design.

import { useEffect } from "react";
import { adSlotId, getAdsSettings, type AdPlacement } from "@/lib/ads";

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

// One AdSense library per page, however many slots a page renders.
let adSenseRequested = false;

function loadAdSense(clientId: string): void {
  if (adSenseRequested) return;
  adSenseRequested = true;
  const script = document.createElement("script");
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
  script.async = true;
  script.crossOrigin = "anonymous";
  document.head.appendChild(script);
}

export default function AdSlot({ placement }: { placement: AdPlacement }) {
  const ads = getAdsSettings();
  const slotId = ads ? adSlotId(ads, placement) : "";
  const configured = Boolean(ads && slotId);

  useEffect(() => {
    if (!ads || !slotId || !ads.clientId) return;
    loadAdSense(ads.clientId);
    try {
      // The library drains this queue once it lands; a push before that is harmless.
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      // AdSense's own error, never ours: the slot simply stays reserved.
    }
  }, [ads, slotId]);

  return (
    <aside
      className={`ad-slot ad-slot--${placement}`}
      data-ad-placement={placement}
      aria-label="Advertisement"
      hidden={!configured}
    >
      {configured ? (
        <ins
          className="adsbygoogle"
          style={{ display: "block" }}
          data-ad-client={ads!.clientId}
          data-ad-slot={slotId}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      ) : null}
    </aside>
  );
}
