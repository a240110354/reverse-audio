// Fallback stand-in for the platform's selling-funnel delegate. The platform's build writes
// lib/shipsite-funnel.js itself from shared/selling-funnel.ts FUNNEL_RUNTIME_SOURCE every build
// (lib/shipsite-funnel.d.ts; owner-accounts.md "The selling funnel") — and once that file exists it
// supersedes this one, because module resolution picks lib/shipsite-funnel.js before this directory.
// It is here only because this tree's builds ran before that writer produced the file (handed to the
// platform team, 2026-12-11), and the kit's components/SiteEvents.tsx imports ../lib/shipsite-funnel
// on every page, so the tree could not build without it. Behaviour per the contract: reports
// paywall_shown when a marked paywall is shown and cta_click when a marked CTA is pressed, with
// {moment, offer_id, variant, ref}; a CTA inside a paywall takes the paywall's attributes; decorates
// same-origin data-shipsite-cta links with ?sfr=<ref>&offer=…&variant=…&moment=…; ref is 16 random
// hex characters, per page load, kept in memory only; the first install on a page wins. This site
// sells nothing, so no marks exist and the delegate stays dormant.

const MOMENTS = ["wait", "limit", "result", "export", "return", "page"];
const HEX = "0123456789abcdef";

function makeRef() {
  const bytes = new Uint8Array(8);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) out += HEX[bytes[i] & 15] + HEX[(bytes[i] >> 4) & 15];
  return out;
}

function markProps(el, ref) {
  if (!el || typeof el.getAttribute !== "function") return { ref };
  const moment = el.getAttribute("data-shipsite-moment") || "";
  const offer = el.getAttribute("data-shipsite-offer") || "";
  const variant = el.getAttribute("data-shipsite-variant") || "";
  return {
    moment: MOMENTS.indexOf(moment) >= 0 ? moment : undefined,
    offer_id: offer || undefined,
    variant: variant || undefined,
    ref,
  };
}

export function installShipsiteFunnel(track) {
  if (typeof window === "undefined" || typeof track !== "function") return null;
  const w = window;
  if (w.__shipsiteFunnel) return w.__shipsiteFunnel; // the first install on a page wins
  const ref = makeRef(); // per page load, kept in memory only
  const seen = new WeakSet();
  const decorate = (a, props) => {
    try {
      const url = new URL(a.getAttribute("href") || "", window.location.href);
      if (url.origin !== window.location.origin) return;
      url.searchParams.set("sfr", ref);
      if (props.offer_id) url.searchParams.set("offer", props.offer_id);
      if (props.variant) url.searchParams.set("variant", props.variant);
      if (props.moment) url.searchParams.set("moment", props.moment);
      a.setAttribute("href", url.pathname + url.search + url.hash);
    } catch (error) {
      void error; // keep the original href
    }
  };
  const shown = (el) => {
    try {
      if (seen.has(el)) return;
      if (typeof el.getClientRects === "function" && el.getClientRects().length === 0) return;
      seen.add(el);
      const props = markProps(el, ref);
      track("paywall_shown", props);
      el.querySelectorAll("[data-shipsite-cta]").forEach((cta) => {
        if (cta instanceof HTMLAnchorElement) decorate(cta, props);
      });
    } catch (error) {
      void error; // the page keeps working
    }
  };
  const scan = (root) => {
    if (!(root instanceof Element)) return;
    if (root.matches("[data-shipsite-paywall]")) shown(root);
    root.querySelectorAll("[data-shipsite-paywall]").forEach(shown);
  };
  try {
    scan(document.documentElement);
    new MutationObserver((changes) => {
      for (const change of changes) {
        if (change.type === "childList") {
          change.addedNodes.forEach(scan);
        } else if (change.target instanceof Element) {
          scan(change.target);
        }
      }
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true });
  } catch (error) {
    void error; // the page keeps working
  }
  document.addEventListener(
    "click",
    (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const cta = target ? target.closest("[data-shipsite-cta]") : null;
      if (!cta) return;
      try {
        const host = cta.closest("[data-shipsite-paywall]"); // a CTA inside a paywall takes its attributes
        const props = markProps(host || cta, ref);
        track("cta_click", props);
        if (cta instanceof HTMLAnchorElement) decorate(cta, props);
      } catch (error) {
        void error; // the page keeps working
      }
    },
    true,
  );
  const api = { ref };
  w.__shipsiteFunnel = api;
  return api;
}
