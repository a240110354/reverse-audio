// checks/verify-live.mjs — the site's own functional gate, run by verify_live
// on the DEPLOYED copy (SHIPSITE_URL) in Chromium and WebKit.
//
// Core flows it drives the way a visitor would:
//   /                      real song first → reverse → play/pause/seek/speed → more options → download → error path → recovery
//   /reverse-audio-challenge/  microphone record (fake device, Chromium) → stop → result; file path once
//   /audio-invert-online/  file → invert → result → download
//   /contact/              real form submit → stored status
// Plus: phone (390×844, no WebGPU) run, overflow on all 9 routes, first-screen
// fit at 1440×900 after a run, console/request guards.
import { chromium, webkit } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = (process.env.SHIPSITE_URL || "http://localhost:4173").replace(/\/$/, "");
const BROWSER = process.env.SHIPSITE_BROWSER || "chromium";
const IS_CHROMIUM = BROWSER === "chromium";
const out = { controls: [], downloads: [], realInput: [], overflow: [], consoleErrors: [], failedRequests: [] };
let ok = true;
function mark(name, passed, detail) {
  out.controls.push({ name, ok: !!passed, detail: String(detail ?? "").slice(0, 160) });
  if (!passed) ok = false;
}

// ---------- fixtures ----------
function fixturePath() {
  try {
    const fx = JSON.parse(fs.readFileSync(process.env.SHIPSITE_FIXTURES, "utf8"));
    const a = (fx.assignments || []).find((x) => /reverse/.test(x.tool) && x.input === "source") || (fx.assignments || [])[0];
    const f = a && (fx.fixtures || {})[a.fixture];
    if (f) return path.join(process.cwd(), fx.dir || ".cache/fixtures", f.file);
  } catch {}
  return path.join(process.cwd(), ".cache/fixtures/come-up-for-air.mp3");
}
function makeWav(file, seconds, rate = 8000, channels = 1) {
  const frames = Math.round(seconds * rate);
  const bytes = frames * channels * 2;
  const buf = Buffer.alloc(44 + bytes);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + bytes, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(channels, 22); buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * channels * 2, 28);
  buf.writeUInt16LE(channels * 2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(bytes, 40);
  for (let i = 0; i < frames; i++) {
    const v = Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 12000);
    for (let c = 0; c < channels; c++) buf.writeInt16LE(v, 44 + (i * channels + c) * 2);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
}
const SMALL = path.join(process.cwd(), ".cache/fixtures/small-tone.wav");
if (!fs.existsSync(SMALL)) makeWav(SMALL, 2);
const NOTAUDIO = path.join(process.cwd(), ".cache/fixtures/not-audio.txt");
if (!fs.existsSync(NOTAUDIO)) fs.mkdirSync(path.dirname(NOTAUDIO), { recursive: true }), fs.writeFileSync(NOTAUDIO, "this is not audio\n");
const OUTDIR = path.join(process.cwd(), ".cache/verify-out");
fs.mkdirSync(OUTDIR, { recursive: true });
const SONG = fixturePath();
const SONG_OK = fs.existsSync(SONG) && fs.statSync(SONG).size > 1000000;

async function waitSuccess(page, timeout = 480000) {
  await page.waitForSelector('[data-capability="reverse-audio-tool"][data-state="success"]', { timeout });
  return page.waitForSelector(".ra-wavecard", { timeout: 15000 });
}
const state = (page) => page.getAttribute('[data-capability="reverse-audio-tool"]', "data-state");

async function drivePlayer(page, tag) {
  const audio = page.locator("audio.ra-audio");
  const t0 = await audio.evaluate((el) => el.currentTime);
  await page.locator(".ra-playtoggle").click();
  await page.waitForFunction(() => {
    const a = document.querySelector("audio.ra-audio");
    return a && !a.paused && a.currentTime > 0.05;
  }, { timeout: 10000 });
  await page.waitForTimeout(700);
  const labelWhilePlaying = await page.locator(".ra-playtoggle").getAttribute("aria-label");
  const playingAttr = await page.locator('[data-capability="reverse-audio-tool"]').getAttribute("data-playing");
  mark(`${tag} play`, labelWhilePlaying === "Pause" && playingAttr === "true", `aria=${labelWhilePlaying} data-playing=${playingAttr}`);
  await page.locator(".ra-wave").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(300);
  const t1 = await audio.evaluate((el) => el.currentTime);
  mark(`${tag} seek keyboard`, t1 > t0 + 0.1, `currentTime ${t0.toFixed(2)}→${t1.toFixed(2)}`);
  const box = await page.locator(".ra-wave").boundingBox();
  if (box) {
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height / 2);
    await page.waitForTimeout(300);
    const t2 = await audio.evaluate((el) => el.currentTime);
    mark(`${tag} seek pointer`, t2 > 1, `currentTime→${t2.toFixed(2)}`);
  }
  await page.locator(".ra-playtoggle").click();
  await page.waitForFunction(() => {
    const a = document.querySelector("audio.ra-audio");
    return a && a.paused;
  }, { timeout: 10000 });
  const labelPaused = await page.locator(".ra-playtoggle").getAttribute("aria-label");
  mark(`${tag} pause`, labelPaused === "Play", `aria=${labelPaused}`);
  const rate0 = await audio.evaluate((el) => el.playbackRate);
  await page.$eval(".ra-speed input", (el) => {
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    set.call(el, "1.5");
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitForTimeout(300);
  const outText = await page.locator(".ra-speed output").innerText();
  const rate1 = await audio.evaluate((el) => el.playbackRate);
  mark(`${tag} speed`, rate1 === 1.5 && /1\.5/.test(outText), `rate ${rate0}→${rate1}, out "${outText}"`);
  await page.$eval(".ra-speed input", (el) => {
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    set.call(el, "1");
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.locator(".ra-more > summary").click();
  const sel = page.locator(".ra-more select");
  await sel.nth(0).selectOption("48");
  await page.waitForFunction(() => {
    const s = document.querySelectorAll(".ra-more select")[0];
    return s && !s.disabled;
  }, { timeout: 30000 });
  await sel.nth(1).selectOption("mono");
  await page.waitForFunction(() => {
    const s = document.querySelectorAll(".ra-more select")[1];
    return s && !s.disabled;
  }, { timeout: 30000 });
  const hint = await page.locator(".ra-more-hint").innerText().catch(() => "");
  mark(`${tag} more options`, /48/.test(hint) && /Mono|mono/.test(hint), `hint "${hint}"`);
  await sel.nth(0).selectOption("keep");
  await sel.nth(1).selectOption("stereo");
}

async function download(page, tag, saveName, expectMin = 1000) {
  const [dl] = await Promise.all([
    page.waitForEvent("download", { timeout: 60000 }),
    page.locator("a.ra-dl").click(),
  ]);
  const file = path.join(OUTDIR, saveName);
  await dl.saveAs(file);
  const buf = fs.readFileSync(file);
  const riff = buf.length > 44 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WAVE";
  out.downloads.push({ name: saveName, ok: riff && buf.length >= expectMin, type: riff ? "RIFF/WAVE" : "unknown", bytes: buf.length });
  mark(`${tag} download wav`, riff && buf.length >= expectMin, `${buf.length} bytes ${riff ? "RIFF" : "BAD HEADER"}`);
  return file;
}

async function runCore(page, tag, filePath, expectSecondsLabel) {
  await page.setInputFiles('input.ra-file-input[data-tool-input="source"]', filePath);
  const t0 = Date.now();
  await waitSuccess(page);
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const status = await page.locator(".ra-statusline").innerText();
  mark(`${tag} result`, (await state(page)) === "success" && status.trim().length > 3, `${secs}s · "${status.slice(0, 80)}"`);
  if (expectSecondsLabel) mark(`${tag} duration label`, status.includes(expectSecondsLabel), `"${status.slice(0, 90)}"`);
  return secs;
}

(async () => {
  const launch = { args: IS_CHROMIUM ? ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] : [] };
  const browser = IS_CHROMIUM ? await chromium.launch(launch) : await webkit.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    if (/\[Report Only\]|report-only mode|net::ERR_ABORTED/.test(t)) return;
    out.consoleErrors.push(t.slice(0, 200));
  });
  page.on("requestfailed", (r) => {
    if (/blob:|favicon/.test(r.url())) return;
    try { if (new URL(r.url()).origin !== new URL(BASE).origin) return; } catch { return; }
    out.failedRequests.push(`failed ${r.url().slice(0, 120)}`);
  });
  page.on("response", (r) => {
    if (r.status() < 400) return;
    try { if (new URL(r.url()).origin !== new URL(BASE).origin) return; } catch { return; }
    if (/favicon|\/api\/_site\/events/.test(r.url())) return;
    out.failedRequests.push(`${r.status()} ${r.url().slice(0, 120)}`);
  });

  // ---------- 1. real song first on / ----------
  if (!SONG_OK) {
    out.realInput.push({ tool: "reverse-audio", fixtures: [path.basename(SONG)], ok: false, detail: "fixture missing" });
    ok = false;
  } else {
    await page.goto(`${BASE}/`, { waitUntil: "load" });
    const idleVisible = await page.locator(".ra-drop").isVisible();
    mark("home idle dropzone", idleVisible, "dropzone with Choose file + Record visible");
    let secs = "0";
    let finished = true;
    try {
      secs = await runCore(page, "song", SONG, "3:44");
    } catch (e) {
      finished = false;
      const s = await state(page).catch(() => "?");
      out.realInput.push({ tool: "reverse-audio", fixtures: [path.basename(SONG)], ok: false, finished: false, detail: `state=${s} ${String(e).slice(0, 90)}` });
      ok = false;
    }
    if (finished) {
      out.realInput.push({ tool: "reverse-audio", fixtures: [path.basename(SONG)], ok: true, finished: true, seconds: Number(secs), detail: "reversed, wave + controls shown" });
      await drivePlayer(page, "song");
      await download(page, "song", "song-reversed.wav", 10 * 1024 * 1024);
      const fit = await page.evaluate(() => {
        const els = [".ra-input-col", ".ra-wavecard", ".ra-more > summary", "a.ra-dl"];
        return els.map((s) => {
          const el = document.querySelector(s);
          if (!el) return `${s}:missing`;
          const b = el.getBoundingClientRect();
          return `${s}:${Math.round(b.bottom)}${b.bottom <= window.innerHeight ? "" : ">FOLD"}`;
        }).join(" ");
      });
      mark("home first-screen fit", !fit.includes(">FOLD") && !fit.includes(":missing"), fit);
      await page.setInputFiles('input.ra-file-input[data-tool-input="source"]', NOTAUDIO);
      await page.waitForSelector('[data-capability="reverse-audio-tool"][data-state="error"]', { timeout: 20000 });
      const errBox = await page.locator(".ra-errorbox[role=alert]").isVisible();
      mark("home error state", errBox, "unsupported file → alert beside the input");
      const [chooser] = await Promise.all([
        page.waitForEvent("filechooser"),
        page.locator(".ra-cta .ss-primary").click(),
      ]);
      await chooser.setFiles(SMALL);
      await waitSuccess(page, 60000);
      mark("home recovery", (await state(page)) === "success", "chose a valid file from the error state");
      await download(page, "small", "small-reversed.wav", 1000);
      const ctaLabel = await page.locator(".ra-cta .ss-primary").innerText();
      mark("home cta wording", /file/i.test(ctaLabel), `"${ctaLabel}"`);
    }
  }

  // ---------- 2. /reverse-audio-challenge/ — microphone (Chromium only) ----------
  if (IS_CHROMIUM) {
    await page.goto(`${BASE}/reverse-audio-challenge/`, { waitUntil: "load" });
    await page.locator("button.ra-drop-record").click();
    await page.waitForSelector(".ra-recording", { timeout: 15000 });
    await page.waitForTimeout(2600);
    const t1 = await page.locator(".ra-rec-time").innerText();
    await page.waitForTimeout(1200);
    const t2 = await page.locator(".ra-rec-time").innerText();
    mark("challenge record timer", t1 !== t2 && /\d:\d\d/.test(t2), `${t1} → ${t2}`);
    await page.locator(".ra-recording button.ss-primary").click();
    await waitSuccess(page, 120000);
    const rstatus = await page.locator(".ra-statusline").innerText();
    mark("challenge record result", (await state(page)) === "success", `"${rstatus.slice(0, 80)}"`);
    await drivePlayer(page, "recorded");
    await download(page, "recorded", "recorded-reversed.wav", 1000);
    const [ch] = await Promise.all([page.waitForEvent("filechooser"), page.locator(".ra-drop .ss-secondary", { hasText: "Choose" }).first().click()]);
    await ch.setFiles(SMALL);
    await waitSuccess(page, 60000);
    mark("challenge file path", (await state(page)) === "success", "choose-file after recording");
    await download(page, "challenge", "challenge-reversed.wav", 1000);
  } else {
    out.controls.push({ name: "challenge record", ok: true, detail: "chromium-only (fake media device)" });
  }

  // ---------- 3. /audio-invert-online/ — invert variant ----------
  await page.goto(`${BASE}/audio-invert-online/`, { waitUntil: "load" });
  await runCore(page, "invert", SMALL, null);
  const invStatus = await page.locator(".ra-statusline").innerText();
  const invH1 = await page.locator("h1").first().innerText();
  mark("invert variant wording", !/reversed/i.test(invStatus) || /invert/i.test(invH1), `"${invStatus.slice(0, 70)}"`);
  await drivePlayer(page, "invert");
  await download(page, "invert", "inverted.wav", 1000);

  // ---------- 4. /contact/ — real form ----------
  await page.goto(`${BASE}/contact/`, { waitUntil: "load" });
  await page.fill('form[data-shipsite-contact] textarea[name="message"]', "verify-live: checking that contact messages are stored. Please ignore.");
  await page.fill('form[data-shipsite-contact] input[type="email"]', "verify-live@example.com");
  await Promise.all([
    page.waitForFunction(() => {
      const s = document.querySelector("[data-shipsite-status]");
      return s && s.textContent.trim().length > 0;
    }, { timeout: 30000 }),
    page.locator('form[data-shipsite-contact] button[type="submit"]').click(),
  ]);
  const cstatus = await page.locator("[data-shipsite-status]").innerText();
  mark("contact submit", /stored|received|sent|thank/i.test(cstatus) && !/error|failed|try again/i.test(cstatus), `"${cstatus.slice(0, 90)}"`);

  // ---------- 5. remaining routes load ----------
  for (const route of ["/backmasking/", "/how-to-reverse-audio/", "/privacy/", "/terms/", "/cookies/"]) {
    const resp = await page.goto(`${BASE}${route}`, { waitUntil: "load" });
    mark(`route ${route}`, resp.ok(), `HTTP ${resp.status()}`);
    const h1 = await page.locator("h1").first().innerText();
    mark(`route ${route} h1`, h1.trim().length > 3, `"${h1.slice(0, 60)}"`);
  }

  // ---------- 6. phone (Chromium only): core job without WebGPU, overflow everywhere ----------
  if (IS_CHROMIUM) {
    const pctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await pctx.addInitScript(() => { try { delete Navigator.prototype.gpu; } catch {} });
    const pp = await pctx.newPage();
    pp.on("console", (m) => {
      if (m.type() !== "error") return;
      const t = m.text();
      if (/\[Report Only\]|report-only mode|net::ERR_ABORTED/.test(t)) return;
      out.consoleErrors.push(`phone ${t.slice(0, 180)}`);
    });
    await pp.goto(`${BASE}/`, { waitUntil: "load" });
    const idle = await pp.evaluate(() => {
      const d = document.querySelector(".ra-drop");
      const b = d ? d.getBoundingClientRect() : null;
      return b ? `dropzone bottom ${Math.round(b.bottom)} / ${window.innerHeight}` : "missing";
    });
    const idleBottom = Number((idle.match(/bottom (\d+) /) || [])[1] ?? 9999);
    mark("phone tool first screen", idleBottom <= 844, idle);
    await pp.setInputFiles('input.ra-file-input[data-tool-input="source"]', SMALL);
    await waitSuccess(pp, 120000);
    const pstate = await state(pp);
    mark("phone core job", pstate === "success", `state=${pstate}`);
    if (pstate === "success") {
      await pp.locator(".ra-playtoggle").click();
      await pp.waitForFunction(() => {
        const a = document.querySelector("audio.ra-audio");
        return a && !a.paused;
      }, { timeout: 10000 });
      await pp.locator(".ra-playtoggle").click();
      await pp.waitForFunction(() => {
        const a = document.querySelector("audio.ra-audio");
        return a && a.paused;
      }, { timeout: 10000 });
      mark("phone play/pause", true, "toggles Pause/Play");
      const [pdl] = await Promise.all([pp.waitForEvent("download", { timeout: 30000 }), pp.locator("a.ra-dl").click()]);
      const pf = path.join(OUTDIR, "phone-reversed.wav");
      await pdl.saveAs(pf);
      const pbuf = fs.readFileSync(pf);
      const priff = pbuf.length > 44 && pbuf.toString("ascii", 0, 4) === "RIFF";
      out.downloads.push({ name: "phone-reversed.wav", ok: priff, type: priff ? "RIFF/WAVE" : "unknown", bytes: pbuf.length });
      mark("phone download", priff, `${pbuf.length} bytes`);
    }
    for (const route of ["/", "/backmasking/", "/how-to-reverse-audio/", "/reverse-audio-challenge/", "/audio-invert-online/", "/contact/", "/privacy/", "/terms/", "/cookies/"]) {
      await pp.goto(`${BASE}${route}`, { waitUntil: "load" });
      await pp.waitForTimeout(250);
      const scrollW = await pp.evaluate(() => document.documentElement.scrollWidth);
      if (scrollW > 391) out.overflow.push(`${route} scrollWidth ${scrollW} > 390`);
    }
    mark("phone overflow", out.overflow.length === 0, out.overflow.join("; ") || "no page wider than 390");
    await pctx.close();
  }

  await ctx.close();
  await browser.close();

  out.consoleErrors = [...new Set(out.consoleErrors)].slice(0, 10);
  out.failedRequests = [...new Set(out.failedRequests)].slice(0, 10);
  if (out.consoleErrors.length) ok = false;
  if (out.failedRequests.length) ok = false;
  if (out.overflow.length) ok = false;
  console.log("VERIFY_LIVE " + JSON.stringify(out));
  process.exit(ok ? 0 : 1);
})().catch((e) => {
  console.error("VERIFY_LIVE crashed:", e);
  console.log("VERIFY_LIVE " + JSON.stringify({ ...out, controls: [...out.controls, { name: "script", ok: false, detail: String(e).slice(0, 160) }] }));
  process.exit(1);
});
