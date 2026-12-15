// Display-ads settings (lib/site-config.json → "ads"), read by AdSlot and the
// CSP manifest build. Nothing here is a hard-coded origin or id: the owner's
// AdSense publisher id (clientId) and per-placement ad-unit ids come from the
// site config, and an absent, unconfigured or preview deployment disables ads
// entirely — the slots then render hidden placeholders and no script loads.

import { siteConfig, isPreviewDeployment } from "./site-config";
import type { AdsSettings } from "./site-config";

export type AdPlacement = "belowTool" | "inArticle" | "preFooter";

/** The ads settings when display advertising is live: AdSense with a publisher
 * id, on a production deployment. Null otherwise (also on previews — a
 * preview never loads ads or reports to an ad network). */
export function getAdsSettings(): AdsSettings | null {
  const ads = (siteConfig as { ads?: AdsSettings | null }).ads;
  if (!ads || ads.provider !== "adsense") return null;
  if (typeof ads.clientId !== "string" || !ads.clientId) return null;
  if (isPreviewDeployment()) return null;
  return ads;
}

/** The ad-unit id for one placement, or "" when the owner has not filled it in. */
export function adSlotId(ads: AdsSettings, placement: AdPlacement): string {
  const slot = ads.slots?.[placement];
  return typeof slot === "string" ? slot : "";
}
