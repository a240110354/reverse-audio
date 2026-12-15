// CSP script-src (CSP_SCRIPT_SRC wrangler var):
//   unset / anything else -> no script-src of either kind (the default). The
//                            enforced header still carries base-uri,
//                            object-src, frame-src, frame-ancestors and
//                            form-action on every response.
//   "enforce"             -> script-src joins the enforced header, by an
//                            explicit per-site decision.
// The default used to be Content-Security-Policy-Report-Only with no report
// endpoint: it enforced nothing, reported nowhere, and every browser logged a
// console error about it on every page, which the QA tester reported as the
// site's defect (Mashup Creator run_0a7bd2d5-2e9-infra-qa, 2026-11-14).
// Enforcing by default is not safe yet: the sites' ad and analytics tags load
// scripts the allowlist cannot foresee, and a blocked script is a broken tool
// or lost revenue that nothing on the page reports.
// The enforce allowlist comes from dist/__shipsite/csp.json (written by the
// postbuild generate-csp-manifest.mjs): per-route sha256 hashes for inline
// scripts plus the sanctioned external script hosts, with 'wasm-unsafe-eval'
// and blob: for the in-browser tools (WebAssembly decoders, blob-URL workers
// and audio worklets). A missing manifest or an unmapped route fails open: no
// script-src is sent for that response, with a console note so the gap is
// observable.
const cspManifestCache = new WeakMap();

// The site's analytics report through its own Content-Security-Policy. A
// feature that reaches another host (sign-in, payments, a model download)
// adds that host to the header's connect-src or script-src; the measurement
// hosts stay beside it, whatever else the header names. Pitch Changer
// (2026-12-10): the build that turned sign-in on wrote `connect-src 'self'`
// plus Google's sign-in hosts, and every GA4 and Plausible hit was refused
// while the page still carried both tags. withMeasurementHosts runs on the
// final header, so the header can grow anywhere above it. A directive the
// header leaves out allows everything already; with default-src only, the
// directive is spelled out from it. Must stay a superset of what
// shared/measurement-csp.ts reads on the live page.
const MEASUREMENT_SCRIPT_HOSTS = [
  "https://www.googletagmanager.com", "https://*.googletagmanager.com",
  "https://www.google-analytics.com", "https://*.google-analytics.com",
  "https://www.clarity.ms", "https://*.clarity.ms",
  "https://static.cloudflareinsights.com",
  "https://plausible.io",
];
const MEASUREMENT_CONNECT_HOSTS = [
  ...MEASUREMENT_SCRIPT_HOSTS,
  "https://*.analytics.google.com", "https://www.google.com",
  "https://cloudflareinsights.com",
];

/** `policy` with the measurement hosts (plus `extraHosts`: the site's own Plausible and ad hosts from csp.json) in its connect-src and script-src. */
export function withMeasurementHosts(policy, extraHosts = []) {
  const parts = String(policy ?? "").split(";").map((part) => part.trim()).filter(Boolean);
  const named = (name) => parts.findIndex((part) => part.split(/\s+/)[0].toLowerCase() === name);
  const fallback = named("default-src");
  for (const [directive, hosts] of [["connect-src", MEASUREMENT_CONNECT_HOSTS], ["script-src", MEASUREMENT_SCRIPT_HOSTS]]) {
    let at = named(directive);
    if (at < 0) {
      if (fallback < 0) continue;
      parts.push(`${directive} ${parts[fallback].split(/\s+/).slice(1).join(" ")}`.trim());
      at = parts.length - 1;
    }
    const [name, ...sources] = parts[at].split(/\s+/);
    const kept = sources.filter((source) => source.toLowerCase() !== "'none'");
    const have = new Set(kept.map((source) => source.toLowerCase()));
    const added = [...hosts, ...extraHosts.filter((host) => /^https:\/\/[a-z0-9*.-]+$/i.test(String(host)))].filter((host) => !have.has(host.toLowerCase()) && have.add(host.toLowerCase()));
    if (!added.length && kept.length === sources.length) continue;
    parts[at] = [name, ...(kept.length || added.length ? [...kept, ...added] : ["'none'"])].join(" ");
  }
  return parts.join("; ");
}

function loadCspManifest(env, requestUrl) {
  let cached = cspManifestCache.get(env.ASSETS);
  if (!cached) {
    cached = env.ASSETS.fetch(new URL("/__shipsite/csp.json", requestUrl))
      .then(async (response) => {
        if (!response.ok) throw new Error(`status_${response.status}`);
        const manifest = await response.json();
        if (!manifest || typeof manifest !== "object" || typeof manifest.routes !== "object" || manifest.routes === null) {
          throw new Error("malformed_manifest");
        }
        return manifest;
      })
      .catch((error) => {
        console.warn(`csp-manifest-unavailable: withholding script-src (fail-open): ${error?.message ?? error}`);
        return null;
      });
    cspManifestCache.set(env.ASSETS, cached);
  }
  return cached;
}

// Request pathname -> manifest route key. Must stay behavior-identical to
// routeKeyForDistPath in scripts/generate-csp-manifest.mjs.
export function cspRouteKey(pathname) {
  let path = pathname;
  if (path.endsWith("/index.html")) path = path.slice(0, -"/index.html".length);
  else if (path.endsWith(".html")) path = path.slice(0, -".html".length);
  while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path === "" ? "/" : path;
}

// huggingface.co answers a model download whose Referer is a *.workers.dev
// page with a 404 and no CORS header, while the same request with no Referer,
// or with a custom-domain or pages.dev Referer, gets its CDN redirect and
// Access-Control-Allow-Origin (measured 2026-11-17). Under
// strict-origin-when-cross-origin every preview's on-device model failed to
// load and the tool fell back silently (Mashup Creator HTDemucs). A page on
// workers.dev (previews, dev Workers, a site with no domain yet) therefore
// sends no Referer off its own origin; a site on its own domain keeps the
// default policy, so ad networks, partners' referral reports and API keys
// restricted by referrer still see where the visitor came from. Must stay
// behavior-identical to referrerPolicyFor in worker.backend.mjs.
export function referrerPolicyFor(requestUrl) {
  let host = "";
  try { host = new URL(requestUrl).hostname.toLowerCase(); } catch { /* unparsable: strictest */ return "same-origin"; }
  return host === "workers.dev" || host.endsWith(".workers.dev") ? "same-origin" : "strict-origin-when-cross-origin";
}

// Search hygiene the asset layer leaves out (claude-seo audit of Beat Maker,
// 2026-11-18). Must stay behavior-identical to the same functions in
// worker.backend.mjs.
// - A visitor or crawler on plain http is sent to https once, permanently.
//   HSTS only works after a first https visit, and http answered 200, so
//   every page also existed at a second, insecure URL. Local hosts
//   (wrangler dev, the local stack) keep http.
export function httpsRedirectFor(requestUrl) {
  let url;
  try { url = new URL(requestUrl); } catch { return null; }
  if (url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || /^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  url.protocol = "https:";
  return url.toString();
}

// - A page or crawler request is moved with 301. Any other method (a
//   webhook or form POST sent to http) gets 308, because a 301 lets the
//   client resend it as a GET without its body.
export function httpsRedirectStatus(method) {
  return method === "GET" || method === "HEAD" ? 301 : 308;
}

// - The asset layer's trailing-slash redirect (/pricing -> /pricing/) is a
//   307, which says "temporary"; the slash URL is the canonical one for
//   good, so the redirect says so (308 keeps the method like 307 does).
export function permanentRedirectStatus(status) {
  return status === 307 ? 308 : status;
}

// - Next's hashed build output (/_next/static/), and the platform files
//   emit-static-assets.mjs names by their hash (/__shipsite/static/), never
//   change under their name, yet they were served max-age=0, so every page
//   view re-checked every script and stylesheet. Hashed files are cached for
//   a year, on a 304 too, since a revalidation answer replaces the cached
//   headers.
export function cacheControlFor(pathname, status) {
  return (status === 200 || status === 304) && (pathname.startsWith("/_next/static/") || pathname.startsWith("/__shipsite/static/")) ? "public, max-age=31536000, immutable" : null;
}

// --- Contact form storage (POST /api/_site/contact) ---
//
// The contact form posts here; the site's own D1 keeps the message so the
// owner can answer visitors. Rows land in shipsite_contact_messages in the
// shape owner-accounts.md names: id "msg_" plus 16 lowercase hex characters,
// path the page the message was sent from, payload a JSON object with name,
// email, message and any other field the form has, created_at an ISO time.
// Nothing else reads or writes the table.
const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8" };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// QA drives this endpoint repeatedly and marks its requests with the
// x-shipsite-qa-visit header; rate-limit per visitor on that header when it
// is present, never on the address alone. Everyone else gets a soft per-IP
// cap — loose enough that no real visitor meets it, tight enough that a
// script cannot flood the owner's inbox.
const CONTACT_VISIT_LIMIT = 10;
const CONTACT_IP_LIMIT = 20;
const CONTACT_VISIT_WINDOW_MS = 24 * 60 * 60 * 1000;
const contactVisits = new Map();

function contactLimitFor(visit) {
  return visit.startsWith("visit:") ? CONTACT_VISIT_LIMIT : CONTACT_IP_LIMIT;
}

function contactVisitExceeded(visit) {
  const now = Date.now();
  const entry = contactVisits.get(visit);
  if (!entry || now - entry.windowStart > CONTACT_VISIT_WINDOW_MS) {
    contactVisits.set(visit, { windowStart: now, count: 1 });
    if (contactVisits.size > 1000) {
      for (const [key, value] of contactVisits) {
        if (now - value.windowStart > CONTACT_VISIT_WINDOW_MS) contactVisits.delete(key);
      }
    }
    return false;
  }
  entry.count += 1;
  return entry.count > contactLimitFor(visit);
}

async function handleContactApi(request, env) {
  if (request.method === "GET" || request.method === "HEAD") {
    // A visitor who opens the endpoint in a browser lands on the page the
    // form lives on — never a raw error (read-only backend rule: a backend
    // address answers with a page, a file or a redirect).
    return new Response(null, { status: 302, headers: { Location: "/contact/", "Cache-Control": "no-store" } });
  }
  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers: { Allow: "POST", "Content-Type": "text/plain; charset=utf-8" } });
  }
  const qaVisit = request.headers.get("x-shipsite-qa-visit");
  const visitKey = qaVisit ? `visit:${qaVisit}` : `ip:${request.headers.get("cf-connecting-ip") ?? "unknown"}`;
  if (contactVisitExceeded(visitKey)) {
    return new Response(JSON.stringify({ error: "too_many_requests" }), { status: 429, headers: JSON_HEADERS });
  }
  let payload = null;
  try {
    payload = await request.json();
  } catch {
    payload = null;
  }
  const email = String(payload?.email ?? "").trim();
  const message = String(payload?.message ?? "").trim();
  const name = String(payload?.name ?? "").trim().slice(0, 200);
  const path = typeof payload?.page === "string" && payload.page.trim() ? payload.page.trim().slice(0, 200) : new URL(request.url).pathname;
  if (!EMAIL_RE.test(email) || email.length > 320 || message.length < 2 || message.length > 20000) {
    return new Response(JSON.stringify({ error: "invalid_input" }), { status: 400, headers: JSON_HEADERS });
  }
  if (!env.DB) {
    return new Response(JSON.stringify({ error: "storage_unavailable" }), { status: 503, headers: JSON_HEADERS });
  }
  // Any other field the form has rides along in the payload JSON, next to
  // name, email and message.
  const record = { name, email, message };
  for (const [key, value] of Object.entries(payload ?? {})) {
    if (key === "name" || key === "email" || key === "message" || key === "page" || record[key] !== undefined) continue;
    record[key] = String(value).slice(0, 2000);
  }
  const id = `msg_${crypto.randomUUID().replace(/-/g, "").slice(0, 16).toLowerCase()}`;
  try {
    await env.DB.prepare(
      "INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?1, ?2, ?3, ?4)",
    )
      .bind(id, path, JSON.stringify(record), new Date().toISOString())
      .run();
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: JSON_HEADERS });
  } catch (error) {
    console.error(`contact-store-failed: ${error?.message ?? error}`);
    return new Response(JSON.stringify({ error: "storage_failed" }), { status: 500, headers: JSON_HEADERS });
  }
}

// --- Event record (POST /api/_site/events) ---
//
// The site's measurement (lib/shipsite-events.ts, mounted by
// components/SiteEvents.tsx) reports page_view, task_start, task_complete,
// task_error and export here at the moment each happens; each row lands in
// shipsite_events in the shape owner-accounts.md names: id "evt_" plus 16
// lowercase hex characters, name the event's name, path the page it happened
// on, props the event's properties as JSON, occurred_at an ISO time (the
// Worker's clock), sid the session id only when measurement mode is "session"
// (aggregate mode sends none). Only the Worker's own code writes purchase,
// refund, checkout_started and checkout_completed — with "evs_" ids, from the
// payment webhook — so this route refuses those four names with a 400 and
// stores nothing: a browser can send anything, and a payment the page
// reported is no payment. run_qa_checks posts checkout_completed here and
// expects the 400.
const EVENT_NAME_RE = /^[a-z][a-z0-9_]{1,39}$/;
const EVENT_RESERVED_NAMES = new Set(["purchase", "refund", "checkout_started", "checkout_completed"]);
const EVENT_VISIT_LIMIT = 200;
const EVENT_IP_LIMIT = 400;
const EVENT_WINDOW_MS = 24 * 60 * 60 * 1000;
const EVENT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
const eventVisits = new Map();

// QA drives this endpoint on every check and marks its requests with the
// x-shipsite-qa-visit header; rate-limit per visitor on that header when it
// is present, never on the address alone. Everyone else gets a soft per-IP
// cap — loose enough that no real visitor meets it, tight enough that a
// script cannot flood the owner's D1.
function eventVisitExceeded(visit) {
  const now = Date.now();
  const entry = eventVisits.get(visit);
  if (!entry || now - entry.windowStart > EVENT_WINDOW_MS) {
    eventVisits.set(visit, { windowStart: now, count: 1 });
    if (eventVisits.size > 1000) {
      for (const [key, value] of eventVisits) {
        if (now - value.windowStart > EVENT_WINDOW_MS) eventVisits.delete(key);
      }
    }
    return false;
  }
  entry.count += 1;
  return entry.count > (visit.startsWith("visit:") ? EVENT_VISIT_LIMIT : EVENT_IP_LIMIT);
}

// The event's properties: a JSON object of short values, or null when the
// body sends something else (an array, a string, a giant blob).
function eventPropsFrom(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const props = {};
  let count = 0;
  for (const [key, raw] of Object.entries(value)) {
    if (count >= 40) break;
    const type = typeof raw;
    props[key.slice(0, 40)] =
      type === "string" ? raw.slice(0, 200) :
      type === "number" && Number.isFinite(raw) ? raw :
      type === "boolean" ? raw :
      String(raw).slice(0, 200);
    count += 1;
  }
  const json = JSON.stringify(props);
  return json.length <= 4000 ? json : null;
}

async function handleEventsApi(request, env) {
  if (request.method === "GET" || request.method === "HEAD") {
    // A visitor who opens the endpoint in a browser lands on the tool —
    // never a raw error (read-only backend rule: a backend address answers
    // with a page, a file or a redirect).
    return new Response(null, { status: 302, headers: { Location: "/", "Cache-Control": "no-store" } });
  }
  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "method_not_allowed" }), { status: 405, headers: { ...JSON_HEADERS, Allow: "POST" } });
  }
  const qaVisit = request.headers.get("x-shipsite-qa-visit");
  const visitKey = qaVisit ? `visit:${qaVisit}` : `ip:${request.headers.get("cf-connecting-ip") ?? "unknown"}`;
  if (eventVisitExceeded(visitKey)) {
    return new Response(JSON.stringify({ error: "too_many_requests" }), { status: 429, headers: JSON_HEADERS });
  }
  let payload = null;
  try {
    payload = await request.json();
  } catch {
    payload = null;
  }
  const name = typeof payload?.name === "string" ? payload.name : "";
  if (!EVENT_NAME_RE.test(name)) {
    return new Response(JSON.stringify({ error: "invalid_name" }), { status: 400, headers: JSON_HEADERS });
  }
  if (EVENT_RESERVED_NAMES.has(name)) {
    return new Response(JSON.stringify({ error: "reserved_name" }), { status: 400, headers: JSON_HEADERS });
  }
  const path = typeof payload?.path === "string" && payload.path.trim() ? payload.path.trim().slice(0, 200) : new URL(request.url).pathname;
  const propsJson = eventPropsFrom(payload?.props ?? {});
  if (propsJson === null) {
    return new Response(JSON.stringify({ error: "invalid_props" }), { status: 400, headers: JSON_HEADERS });
  }
  const sid = typeof payload?.sid === "string" && /^[0-9a-f]{16}$/.test(payload.sid) ? payload.sid : "";
  if (!env.DB) {
    return new Response(JSON.stringify({ error: "storage_unavailable" }), { status: 503, headers: JSON_HEADERS });
  }
  const id = `evt_${crypto.randomUUID().replace(/-/g, "").slice(0, 16).toLowerCase()}`;
  const occurredAt = new Date().toISOString();
  try {
    // One round trip: the row in, and any row the 90-day retention has
    // outlived out. The occurred_at index keeps both cheap.
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
      ).bind(id, name, path, propsJson, occurredAt, sid),
      env.DB.prepare("DELETE FROM shipsite_events WHERE occurred_at < ?1").bind(new Date(Date.now() - EVENT_RETENTION_MS).toISOString()),
    ]);
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: JSON_HEADERS });
  } catch (error) {
    console.error(`event-store-failed: ${error?.message ?? error}`);
    return new Response(JSON.stringify({ error: "storage_failed" }), { status: 500, headers: JSON_HEADERS });
  }
}

// Hashed CSS the asset layer has lost (a propagation gap, a removed build)
// still exists in the edge cache: production 404s on public hashed CSS
// restore the exact cached copy; every 200 text/css response seeds the cache
// for the next miss (Shipsite starter retainedStyle). Cache availability or
// any other failure never blocks the asset the visitor asked for — the
// original response comes back unchanged.
export async function retainedStyle(request, response, env, ctx) {
  const url = new URL(request.url);
  if (env.SHIPSITE_ENVIRONMENT !== "production" || request.method !== "GET" || url.search ||
      request.headers.has("Authorization") || request.headers.has("Range") ||
      !/^\/(?:_next\/static\/(?:chunks|css)|__shipsite\/static)\/(?:recipe\.)?[a-z0-9_-]{8,}\.css$/i.test(url.pathname)) return response;
  try {
    const cache = globalThis.caches?.default;
    if (!cache) return response;
    if (response.status === 404) {
      const old = await cache.match(url.href);
      if (old?.status === 200 && old.headers.get("X-Shipsite-Style") === "1" && /^text\/css\b/i.test(old.headers.get("Content-Type"))) return old;
    }
    if (ctx?.waitUntil && response.status === 200 && /^text\/css\b/i.test(response.headers.get("Content-Type")) &&
        !response.headers.has("Set-Cookie") && !/private|no-store/i.test(response.headers.get("Cache-Control"))) {
      const copy = new Response(response.clone().body, { headers: {
        "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=2592000, immutable", "X-Shipsite-Style": "1",
      } });
      ctx.waitUntil(cache.put(url.href, copy).catch(() => {}));
    }
  } catch { /* Cache availability never blocks asset delivery. */ }
  return response;
}

export default {
  async fetch(request, env, ctx) {
    const secureUrl = httpsRedirectFor(request.url);
    if (secureUrl) return new Response(null, { status: httpsRedirectStatus(request.method), headers: { Location: secureUrl, "Cache-Control": "public, max-age=3600" } });
    const requestUrl = new URL(request.url);
    if (requestUrl.pathname === "/api/_site/contact") {
      const apiResponse = await handleContactApi(request, env);
      const apiHeaders = new Headers(apiResponse.headers);
      apiHeaders.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
      apiHeaders.set("X-Content-Type-Options", "nosniff");
      apiHeaders.set("Referrer-Policy", referrerPolicyFor(request.url));
      if (env.SHIPSITE_ENVIRONMENT !== "production") apiHeaders.set("X-Robots-Tag", "noindex, nofollow");
      return new Response(apiResponse.body, { status: apiResponse.status, headers: apiHeaders });
    }
    if (requestUrl.pathname === "/api/_site/events") {
      const apiResponse = await handleEventsApi(request, env);
      const apiHeaders = new Headers(apiResponse.headers);
      apiHeaders.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
      apiHeaders.set("X-Content-Type-Options", "nosniff");
      apiHeaders.set("Referrer-Policy", referrerPolicyFor(request.url));
      if (env.SHIPSITE_ENVIRONMENT !== "production") apiHeaders.set("X-Robots-Tag", "noindex, nofollow");
      return new Response(apiResponse.body, { status: apiResponse.status, headers: apiHeaders });
    }
    const response = await retainedStyle(request, await env.ASSETS.fetch(request), env, ctx);
    const headers = new Headers(response.headers);
    const cacheControl = cacheControlFor(new URL(request.url).pathname, response.status);
    if (cacheControl) headers.set("Cache-Control", cacheControl);
    // The assets layer answers a miss (404) with no Content-Type header at
    // all. Paired with the nosniff header this worker always sets, firefox
    // reports any such script/style miss as `blocked due to MIME type ("")
    // mismatch` — which reads like a serving bug and buried a propagation
    // 404 behind a MIME mystery (run_2873ca24-9c0-infra, 2026-08-12). A body
    // without a declared type is served as plain text, so the block message
    // names an honest type and the 404 stays diagnosable as a 404.
    if (!headers.has("Content-Type")) headers.set("Content-Type", "text/plain; charset=utf-8");
    const preview = env.SHIPSITE_ENVIRONMENT === "preview";
    headers.set("Content-Security-Policy", `base-uri 'self'; object-src 'none'; frame-src 'self' https://www.youtube-nocookie.com; frame-ancestors ${preview ? "https://shipsite.ai https://www.shipsite.ai" : "'none'"}; form-action 'self' https://accounts.google.com https://connect.stripe.com`);
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
    headers.set("X-Content-Type-Options", "nosniff");
    if (!preview) headers.set("X-Frame-Options", "DENY");
    else headers.delete("X-Frame-Options");
    headers.set("Referrer-Policy", referrerPolicyFor(request.url));
    headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
    if (env.CF_VERSION_METADATA?.id) headers.set("X-Shipsite-Worker-Version", env.CF_VERSION_METADATA.id);
    const enforceScriptSrc = String(env.CSP_SCRIPT_SRC ?? "").toLowerCase() === "enforce";
    if (enforceScriptSrc && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      // Unknown paths serve the exported 404 page, so its hashes are the
      // right ones for every 404 response regardless of the requested path.
      const routeKey = response.status === 404 ? "/404" : cspRouteKey(new URL(request.url).pathname);
      const hashes = manifest?.routes?.[routeKey];
      if (Array.isArray(hashes)) {
        const hosts = Array.isArray(manifest.hosts) ? manifest.hosts : [];
        const scriptSrc = ["script-src 'self' 'wasm-unsafe-eval' blob:", ...hosts, ...hashes.map((hash) => `'${hash}'`)].join(" ");
        headers.set("Content-Security-Policy", `${headers.get("Content-Security-Policy")}; ${scriptSrc}; worker-src 'self' blob:`);
      } else if (manifest) {
        console.warn(`csp-route-unmapped:${routeKey} — withholding script-src (fail-open)`);
      }
    }
    const policy = headers.get("Content-Security-Policy") ?? "";
    if (/(^|;)\s*(connect-src|script-src|default-src)\s/i.test(policy) && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      headers.set("Content-Security-Policy", withMeasurementHosts(policy, Array.isArray(manifest?.hosts) ? manifest.hosts : []));
    }
    const status = permanentRedirectStatus(response.status);
    return new Response(response.body, { status, statusText: status === response.status ? response.statusText : "Permanent Redirect", headers });
  },
};
