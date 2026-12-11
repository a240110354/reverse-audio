// checks/verify-live.mjs — the site's own real-use script.
//
// Drives the deployed site the way a visitor does: loads the real song fixture
// into the rewind deck FIRST (Chromium), plays, seeks, pauses, downloads the
// WAV and parses it, records from the (fake) microphone, resets, sends the
// contact form, opens the legal pages, then repeats the core flow on a phone
// (390x844, touch, no WebGPU) and measures overflow on every page.
//
// Env: SHIPSITE_URL (required), SHIPSITE_BROWSER ("chromium"|"webkit"),
// SHIPSITE_FIXTURES (path to the QA manifest; Chromium uses the real song from
// it, WebKit uses a generated WAV because Playwright's WebKit may lack MP3
// codecs). Prints one VERIFY_LIVE line and exits 0 only when everything passed.
import fs from "node:fs";
import path from "node:path";
import { chromium, webkit } from "playwright";

const BASE = (process.env.SHIPSITE_URL ?? "").replace(/\/$/, "");
const BROWSER = process.env.SHIPSITE_BROWSER ?? "chromium";
const MANIFEST_PATH = process.env.SHIPSITE_FIXTURES ?? "";
const OUT = ".cache/verify-out";
const TOOL = '[data-capability="reverse-audio-tool"]';
const IDLE_WAIT = 60_000;
const JOB_WAIT = 8 * 60_000;

if (!BASE) {
  console.error("SHIPSITE_URL is required");
  process.exit(1);
}

fs.mkdirSync(OUT, { recursive: true });

// --- helpers ---------------------------------------------------------------

const controls = [];
const downloads = [];
const extra = { realInput: [], overflow: [], consoleErrors: [], failedRequests: [] };
let failed = false;

function control(name, ok, detail) {
  controls.push({ name, ok, detail });
  if (!ok) failed = true;
  console.log(`control ${name}: ${ok ? "ok" : "FAIL"} — ${detail}`);
}

// A short stereo WAV with a quiet head and a loud tail, so the reversal is
// provable from the exported file alone (output head must be loud).
function makeRampWav() {
  const sr = 44100;
  const secs = 8;
  const ch = 2;
  const n = sr * secs;
  const data = Buffer.alloc(n * ch * 2);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const env = 0.03 + 0.85 * Math.pow(t / secs, 3);
    const v = Math.sin(2 * Math.PI * (220 + 60 * t) * t) * env;
    const s = Math.round(Math.max(-1, Math.min(1, v)) * 32000);
    for (let c = 0; c < ch; c++) data.writeInt16LE(s, (i * ch + c) * 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(ch, 22);
  header.writeUInt32LE(sr, 24);
  header.writeUInt32LE(sr * ch * 2, 28);
  header.writeUInt16LE(ch * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}
const RAMP = path.join(OUT, "ramp-8s.wav");
fs.writeFileSync(RAMP, makeRampWav());

function parseWav(buf) {
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") return null;
  let off = 12;
  let fmt = null;
  let dataBytes = 0;
  while (off + 8 <= buf.length) {
    const id = buf.toString("ascii", off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (id === "fmt ") {
      fmt = {
        pcm: buf.readUInt16LE(off + 8),
        channels: buf.readUInt16LE(off + 10),
        sampleRate: buf.readUInt32LE(off + 12),
        bits: buf.readUInt16LE(off + 22),
      };
    } else if (id === "data") {
      dataBytes = size;
      break;
    }
    off += 8 + size + (size % 2);
  }
  if (!fmt || fmt.pcm !== 1 || fmt.bits !== 16) return null;
  const bytesPerFrame = (fmt.bits / 8) * fmt.channels;
  return { ...fmt, seconds: dataBytes / (fmt.sampleRate * bytesPerFrame), dataBytes };
}

function rmsOfWindow(buf, fmt, fromSec, toSec) {
  const frame = (fmt.bits / 8) * fmt.channels;
  const start = 44 + Math.floor(fromSec * fmt.sampleRate) * frame;
  const end = 44 + Math.floor(toSec * fmt.sampleRate) * frame;
  let sum = 0;
  let count = 0;
  for (let off = start; off + 1 < Math.min(end, buf.length); off += 2 * fmt.channels) {
    const v = buf.readInt16LE(off) / 32768;
    sum += v * v;
    count++;
  }
  return count ? Math.sqrt(sum / count) : 0;
}

async function watchPage(page) {
  page.on("console", (msg) => {
    const text = msg.text();
    if (msg.type() === "error" && !text.includes("[Report Only]") && !text.includes("report-only")) {
      extra.consoleErrors.push(text.slice(0, 200));
    }
  });
  page.on("requestfailed", (req) => {
    if (req.url().startsWith(BASE)) extra.failedRequests.push(`${req.method()} ${req.url().slice(BASE.length)} failed`);
  });
  page.on("response", (res) => {
    if (res.url().startsWith(BASE) && res.status() >= 400) {
      extra.failedRequests.push(`${res.request().method()} ${res.url().slice(BASE.length)} -> ${res.status()}`);
    }
  });
}

async function fit(page, label, wanted) {
  const fit = await page.evaluate((wantedSel) => {
    const rect = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height) };
    };
    const out = {
      state: document.querySelector('[data-capability="reverse-audio-tool"]')?.getAttribute("data-state") ?? "absent",
      scrollW: document.documentElement.scrollWidth,
      innerH: window.innerHeight,
      innerW: window.innerWidth,
      h1: rect(".home-h1"),
      tool: rect('[data-capability="reverse-audio-tool"]'),
      dropzone: rect(".ra-dropzone"),
      standby: rect(".ra-standby button.primary"),
      wave: rect(".ra-wave"),
      play: rect(".ra-player button.primary"),
      download: rect(".ra-player a.ra-btn-secondary"),
      reset: rect(".ra-btn-text"),
    };
    out.overflowing = wantedSel.filter((sel) => out[sel] && out[sel].bottom > out.innerH + 1);
    return out;
  }, wanted);
  const bad = fit.overflowing.map((sel) => `${label}:${sel}@${fit[sel].bottom}>${fit.innerH}`);
  return { fit, bad };
}

async function playPauseTwice(page, label) {
  const playBtn = page.locator(".ra-player button.primary");
  const audioState = () =>
    page.evaluate(() => {
      const a = document.querySelector("audio.ra-audio");
      if (!a) return null;
      return { paused: a.paused, t: a.currentTime, ready: a.readyState };
    });
  for (let cycle = 1; cycle <= 2; cycle++) {
    await playBtn.click();
    await page.waitForTimeout(900);
    const playing = await audioState();
    const labelPlaying = await playBtn.getAttribute("aria-label");
    const playingOk = playing && playing.paused === false && playing.t > 0.05 && /pause/i.test(labelPlaying ?? "");
    await playBtn.click();
    await page.waitForTimeout(300);
    const stopped = await audioState();
    const labelStopped = await playBtn.getAttribute("aria-label");
    const stoppedOk = stopped && stopped.paused === true && /play/i.test(labelStopped ?? "") && !/pause/i.test(labelStopped ?? "");
    control(`play-pause-${label}-${cycle}`, playingOk && stoppedOk, `playing paused=${playing?.paused} t=${playing?.t?.toFixed(2)} label="${labelPlaying}"; stopped label="${labelStopped}"`);
  }
}

async function seekAndCheck(page, label, expectedSeconds) {
  const wave = page.locator(".ra-wave");
  const box = await wave.boundingBox();
  if (!box) {
    control(`seek-${label}`, false, "waveform not found");
    return;
  }
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height / 2);
  await page.waitForTimeout(250);
  const afterClick = await page.evaluate(() => {
    const a = document.querySelector("audio.ra-audio");
    const s = document.querySelector(".ra-wave");
    return { t: a?.currentTime ?? -1, valuenow: s?.getAttribute("aria-valuenow") };
  });
  const halfOk = expectedSeconds * 0.5 > 0 && Math.abs(afterClick.t - expectedSeconds * 0.5) <= Math.max(2, expectedSeconds * 0.15);
  await page.focus(".ra-wave");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(250);
  const afterKeys = await page.evaluate(() => {
    const a = document.querySelector("audio.ra-audio");
    return { t: a?.currentTime ?? -1, valuenow: document.querySelector(".ra-wave")?.getAttribute("aria-valuenow") };
  });
  const keysOk = afterKeys.t > afterClick.t + 1;
  control(`seek-${label}`, halfOk && keysOk, `click→${afterClick.t.toFixed(1)}s (want ~${(expectedSeconds * 0.5).toFixed(1)}), +2×ArrowRight→${afterKeys.t.toFixed(1)}s, valuenow=${afterKeys.valuenow}`);
}

async function uploadAndWait(page, filePath, waitMs, label) {
  const started = Date.now();
  await page.setInputFiles('[data-tool-input="rafile"]', filePath);
  await page.waitForSelector(`${TOOL}[data-state="success"]`, { timeout: waitMs });
  const seconds = (Date.now() - started) / 1000;
  await page.waitForSelector(".ra-player", { timeout: 5000 });
  const shown = await page.evaluate(() => document.querySelector(".ra-meta")?.textContent ?? "");
  return { seconds, shown };
}

// --- input choice ----------------------------------------------------------

let real = null;
if (MANIFEST_PATH && fs.existsSync(MANIFEST_PATH)) {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  const assignment = (manifest.assignments ?? []).find((a) => a.tool === "reverse-audio-tool");
  if (assignment) {
    const fixture = manifest.fixtures?.[assignment.fixture];
    if (fixture) {
      const truth = fixture.truth ?? {};
      const seconds = Number(truth.seconds ?? truth.duration ?? 224);
      real = {
        file: path.join(process.cwd(), manifest.dir, fixture.file),
        seconds,
        name: assignment.fixture,
      };
    }
  }
}

// --- the run ---------------------------------------------------------------

const launchArgs = ["--autoplay-policy=no-user-gesture-required"];
if (BROWSER === "chromium") launchArgs.push("--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream");
const browserType = BROWSER === "webkit" ? webkit : chromium;
const browser = await browserType.launch({ args: launchArgs });

try {
  // ---------- desktop: the real input first -------------------------------
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  watchPage(page);

  await page.goto(`${BASE}/`, { waitUntil: "load" });
  await page.waitForSelector(TOOL, { timeout: 30_000 });
  await page.waitForTimeout(400);

  const idleFit = await fit(page, "desk-idle", ["dropzone", "standby"]);
  control("fit-desk-idle", idleFit.bad.length === 0, idleFit.bad.join("; ") || `tool bottom ${idleFit.fit.tool?.bottom} ≤ ${idleFit.fit.innerH}`);
  const standbyNotReady = await page.getAttribute(".ra-standby button.primary", "aria-disabled");
  control("standby-not-ready", standbyNotReady === "true", `aria-disabled=${standbyNotReady}`);

  const coreFile = real?.file ?? RAMP;
  const coreSeconds = real?.seconds ?? 8;
  const coreLabel = real ? `real:${real.name}` : "ramp-wav";
  if (real) {
    const started = Date.now();
    await page.setInputFiles('[data-tool-input="rafile"]', real.file);
    await page.waitForSelector(`${TOOL}[data-state="success"]`, { timeout: JOB_WAIT });
    const seconds = (Date.now() - started) / 1000;
    await page.waitForSelector(".ra-player", { timeout: 5000 });
    const metaText = await page.evaluate(() => document.querySelector(".ra-meta")?.textContent ?? "");
    const shownSeconds = /(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(metaText);
    const shownTotal = shownSeconds
      ? shownSeconds[3]
        ? Number(shownSeconds[1]) * 3600 + Number(shownSeconds[2]) * 60 + Number(shownSeconds[3])
        : Number(shownSeconds[1]) * 60 + Number(shownSeconds[2])
      : -1;
    const truthOk = shownTotal >= 0 && Math.abs(shownTotal - coreSeconds) <= 2;
    extra.realInput.push({
      tool: "reverse-audio-tool",
      fixtures: [real.name],
      ok: truthOk,
      finished: true,
      seconds: Math.round(seconds),
      detail: `deck shows ${metaText.match(/[\d]{1,2}:[\d]{2}(?::[\d]{2})?/)?.[0] ?? "?"} vs truth ${coreSeconds}s`,
    });
    if (!truthOk) failed = true;
    console.log(`real-input ${coreLabel}: ${seconds.toFixed(1)}s to success; meta "${metaText.replace(/\s+/g, " ").slice(0, 90)}"`);
  }

  if (!real) {
    await page.setInputFiles('[data-tool-input="rafile"]', coreFile);
    await page.waitForSelector(`${TOOL}[data-state="success"]`, { timeout: JOB_WAIT });
    await page.waitForSelector(".ra-player", { timeout: 5000 });
  }
  await page.waitForTimeout(300);

  const resultFit = await fit(page, "desk-result", ["wave", "play", "download", "reset"]);
  control("fit-desk-result", resultFit.bad.length === 0, resultFit.bad.join("; ") || `wave ${resultFit.fit.wave?.bottom}, download ${resultFit.fit.download?.bottom} ≤ ${resultFit.fit.innerH}`);
  await page.screenshot({ path: "shots/home-result-1440.jpg", type: "jpeg", quality: 70, full_page: false });

  await playPauseTwice(page, "desk");
  await seekAndCheck(page, "desk", coreSeconds);

  // Download and parse the exported WAV.
  const dlName = real ? ".cache/verify-out/song-reversed.wav" : ".cache/verify-out/ramp-reversed.wav";
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: JOB_WAIT }),
    page.click(".ra-player a.ra-btn-secondary"),
  ]);
  await download.saveAs(dlName);
  const dlBuf = fs.readFileSync(dlName);
  const wav = parseWav(dlBuf);
  const dlOk = !!wav && Math.abs(wav.seconds - coreSeconds) <= 1.5 && wav.channels >= 1;
  downloads.push({ name: real ? "song wav" : "ramp wav", ok: dlOk, type: wav ? `RIFF/WAVE PCM16 ${wav.channels}ch ${wav.sampleRate}Hz` : "unparsed", bytes: dlBuf.length, detail: `${wav ? wav.seconds.toFixed(1) : "?"}s vs ${coreSeconds}s` });
  if (!dlOk) failed = true;
  console.log(`download ${dlName}: ${dlBuf.length} bytes → ${wav ? JSON.stringify(wav) : "UNPARSEABLE"}`);

  if (!real) {
    // Reversal truth: input head is quiet (0.03), tail loud (0.88) — the
    // exported file must start loud and end quiet.
    const head = rmsOfWindow(dlBuf, wav, 0, 0.5);
    const tail = rmsOfWindow(dlBuf, wav, 7.5, 8);
    const reversedOk = head > tail * 3;
    control("reversal-truth", reversedOk, `exported head RMS ${head.toFixed(3)} vs tail ${tail.toFixed(3)} (input was quiet→loud)`);
  }

  // Record from the (fake) microphone, then keep the recording as input.
  if (BROWSER === "chromium") {
    await page.click(".ra-btn-text"); // reset to idle
    await page.waitForSelector(`${TOOL}[data-state="idle"]`, { timeout: 10_000 });
    const recBtn = page.locator(".ra-drop-actions button.ra-btn-secondary:not(.ra-choose)");
    await recBtn.click();
    let recOk = true;
    try {
      await page.waitForSelector(".ra-recording", { timeout: 15_000 });
      await page.waitForTimeout(2200);
      const recTime = await page.textContent(".ra-rec-time");
      await page.click(".ra-recording button.ra-btn-secondary");
      await page.waitForSelector(`${TOOL}[data-state="success"]`, { timeout: 60_000 });
      const recMeta = await page.evaluate(() => document.querySelector(".ra-meta")?.textContent ?? "");
      recOk = /\d/.test(recTime ?? "") && recMeta.length > 0;
      control("record-keep", recOk, `recorded ${recTime?.trim()}, kept → deck shows result`);
      await page.click(".ra-btn-text");
      await page.waitForSelector(`${TOOL}[data-state="idle"]`, { timeout: 10_000 });
    } catch (err) {
      control("record-keep", false, `record flow failed: ${String(err).slice(0, 120)}`);
      await page.goto(`${BASE}/`, { waitUntil: "load" });
      await page.waitForSelector(TOOL);
    }
  }

  await ctx.close();

  // ---------- contact + legal (desktop width) -----------------------------
  const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page2 = await ctx2.newPage();
  watchPage(page2);
  await page2.goto(`${BASE}/contact/`, { waitUntil: "load" });
  await page2.fill('input[name="email"]', "verify-live@example.com");
  await page2.fill('textarea[name="message"]', "Round-trip test from checks/verify-live.mjs — please ignore.");
  const submitBtn = page2.locator('form[data-shipsite-contact] button[type="submit"]');
  await submitBtn.click();
  await page2.waitForFunction(() => {
    const el = document.querySelector('[data-shipsite-status]');
    return el && el.textContent && el.textContent.trim().length > 0;
  }, null, { timeout: 20_000 });
  const statusText = (await page2.textContent('[data-shipsite-status]')).trim();
  control("contact-form", /stored/i.test(statusText), `status: "${statusText.slice(0, 80)}"`);

  for (const route of ["/privacy/", "/terms/", "/cookies/"]) {
    await page2.goto(`${BASE}${route}`, { waitUntil: "load" });
    const h1 = await page2.textContent("h1").catch(() => null);
    const title = await page2.title();
    control(`page${route}`, !!h1 && title.length > 0, `h1="${(h1 ?? "").trim().slice(0, 60)}" title="${title.slice(0, 60)}"`);
  }
  await ctx2.close();

  // ---------- phone: the core flow at 390, no WebGPU ----------------------
  if (BROWSER === "chromium") {
    const pctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    await pctx.addInitScript(() => {
      delete Navigator.prototype.gpu;
    });
    const ppage = await pctx.newPage();
    watchPage(ppage);
    await ppage.goto(`${BASE}/`, { waitUntil: "load" });
    await ppage.waitForSelector(TOOL, { timeout: 30_000 });
    await ppage.waitForTimeout(300);
    const phoneIdle = await fit(ppage, "phone-idle", ["dropzone", "standby"]);
    control("fit-phone-idle", phoneIdle.bad.length === 0, phoneIdle.bad.join("; ") || `dropzone ${phoneIdle.fit.dropzone?.bottom}, standby ${phoneIdle.fit.standby?.bottom} ≤ ${phoneIdle.fit.innerH}`);
    await ppage.screenshot({ path: "shots/home-idle-390.jpg", type: "jpeg", quality: 70 });

    await ppage.setInputFiles('[data-tool-input="rafile"]', RAMP);
    await ppage.waitForSelector(`${TOOL}[data-state="success"]`, { timeout: IDLE_WAIT });
    await ppage.waitForSelector(".ra-player", { timeout: 5000 });
    const phoneResult = await fit(ppage, "phone-result", ["wave", "play", "download"]);
    control("fit-phone-result", phoneResult.bad.length === 0, phoneResult.bad.join("; ") || `wave ${phoneResult.fit.wave?.bottom} ≤ ${phoneResult.fit.innerH}`);
    await ppage.screenshot({ path: "shots/home-result-390.jpg", type: "jpeg", quality: 70 });
    await page_playOnce(ppage, "phone");

    for (const route of ["/", "/contact/", "/privacy/", "/terms/", "/cookies/"]) {
      await ppage.goto(`${BASE}${route}`, { waitUntil: "load" });
      await ppage.waitForTimeout(250);
      const scrollW = await ppage.evaluate(() => document.documentElement.scrollWidth);
      if (scrollW > 391) extra.overflow.push(`${route} scrollWidth ${scrollW} > 390`);
    }
    control("phone-overflow", extra.overflow.length === 0, extra.overflow.join("; ") || "all routes ≤ 390px");
    await pctx.close();
  }

  // ---------- verdict ------------------------------------------------------
  const ok = !failed && extra.consoleErrors.length === 0 && extra.failedRequests.length === 0;
  const line = {
    controls,
    downloads,
    overflow: extra.overflow,
    consoleErrors: extra.consoleErrors.slice(0, 10),
    failedRequests: extra.failedRequests.slice(0, 10),
    ...(extra.realInput.length ? { realInput: extra.realInput } : {}),
  };
  console.log("VERIFY_LIVE " + JSON.stringify(line));
  console.log(`consoleErrors=${extra.consoleErrors.length} failedRequests=${extra.failedRequests.length}`);
  process.exit(ok ? 0 : 1);
} catch (err) {
  console.error("VERIFY_LIVE_RUN_ERROR", err);
  console.log("VERIFY_LIVE " + JSON.stringify({ controls, downloads, overflow: extra.overflow, consoleErrors: [...extra.consoleErrors, String(err).slice(0, 200)], failedRequests: extra.failedRequests, ...(extra.realInput.length ? { realInput: extra.realInput } : {}) }));
  process.exit(1);
} finally {
  await browser.close();
}

async function page_playOnce(page, label) {  const playBtn = page.locator(".ra-player button.primary");
  await playBtn.click();
  await page.waitForTimeout(900);
  const playing = await page.evaluate(() => {
    const a = document.querySelector("audio.ra-audio");
    return a ? { paused: a.paused, t: a.currentTime } : null;
  });
  const labelPlaying = await playBtn.getAttribute("aria-label");
  const playOk = playing && playing.paused === false && /pause/i.test(labelPlaying ?? "");
  await playBtn.click();
  await page.waitForTimeout(250);
  const stopped = await page.evaluate(() => {
    const a = document.querySelector("audio.ra-audio");
    return a ? { paused: a.paused } : null;
  });
  control(`play-pause-${label}`, playOk && stopped?.paused === true, `played paused=${playing?.paused}, then paused`);
}

async function page_closeNothing() {
  // intentionally empty: contexts are closed above
}
