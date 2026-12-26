// The mirrored-waveform painter for the reverse-audio deck. Pure canvas
// work: the original signal in ink above the pine axis, the reversed audio
// in magenta below it (the play order), the pine playhead with its marker
// between. Sized at the device pixel ratio; `reveal` scales the bars so the
// result can enter with a short reveal instead of popping in.

import type { ReverseResult } from "./reverse-audio";

export function paintWaveCanvas(
  canvas: HTMLCanvasElement,
  res: ReverseResult,
  fraction: number,
  reveal: number,
): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cssW = canvas.clientWidth || 600;
  const cssH = canvas.clientHeight || 190;
  const targetW = Math.max(1, Math.round(cssW * dpr));
  const targetH = Math.max(1, Math.round(cssH * dpr));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  const unit = dpr;
  ctx.clearRect(0, 0, W, H);
  const n = Math.max(1, res.peaks.length);
  const slot = W / n;
  const barW = Math.max(2 * unit, Math.min(slot * 0.62, 9 * unit));
  const axisW = 2.5 * unit;
  const pad = 7 * unit;
  const rowH = (H - axisW) / 2 - pad;
  const axisY = (H - axisW) / 2;
  // Ink row, original order: the engine's peaks are the reversed order, so
  // the original bar i is peaks[n-1-i].
  ctx.fillStyle = "#1b2830";
  for (let i = 0; i < n; i += 1) {
    const peak = res.peaks[n - 1 - i] ?? 0;
    const h = Math.max(2.4 * unit, Math.min(1, Math.abs(peak)) * rowH * reveal);
    const x = i * slot + (slot - barW) / 2;
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") ctx.roundRect(x, axisY - h, barW, h, barW / 2);
    else ctx.rect(x, axisY - h, barW, h);
    ctx.fill();
  }
  ctx.fillStyle = "#295b54";
  ctx.fillRect(0, axisY, W, axisW);
  // Magenta mirror, play order: what the visitor hears as time passes.
  ctx.fillStyle = "#b4186f";
  for (let i = 0; i < n; i += 1) {
    const peak = res.peaks[i] ?? 0;
    const h = Math.max(2.4 * unit, Math.min(1, Math.abs(peak)) * rowH * reveal);
    const x = i * slot + (slot - barW) / 2;
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") ctx.roundRect(x, axisY + axisW, barW, h, barW / 2);
    else ctx.rect(x, axisY + axisW, barW, h);
    ctx.fill();
  }
  const px = Math.min(W - unit, Math.max(0, fraction * W));
  ctx.fillStyle = "#295b54";
  ctx.fillRect(px - unit, 0, Math.max(2, 2 * unit), H);
  const tri = 7 * unit;
  ctx.beginPath();
  ctx.moveTo(px - tri, 0);
  ctx.lineTo(px + tri, 0);
  ctx.lineTo(px, tri * 1.3);
  ctx.closePath();
  ctx.fill();
}
