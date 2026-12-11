// checks/measure-wav-truth.mjs — parse the WAV the deck exported from the
// real song (saved by checks/verify-live.mjs under .cache/verify-out/) and
// check it against the known truth: a RIFF/WAVE 16-bit PCM stereo file whose
// duration matches the song's (224 s) and whose peak stays at or under 0 dBFS.
import fs from "node:fs";

const file = process.env.MEASURE_WAV ?? ".cache/verify-out/song-reversed.wav";
const expected = Number(process.env.MEASURE_SECONDS ?? 224);
const results = [];
let ok = true;

function judge(name, passed, value, unit, detail) {
  results.push({ name, ok: passed, ...(value !== undefined ? { value } : {}), ...(unit ? { unit } : {}), ...(detail ? { detail } : {}) });
  if (!passed) ok = false;
}

if (!fs.existsSync(file)) {
  console.log(`MEASURE ${JSON.stringify({ name: "exported wav truth", ok: false, detail: `missing file ${file} (run checks/verify-live.mjs with the real fixture first)` })}`);
  process.exit(1);
}

const buf = fs.readFileSync(file);
const isWav = buf.length > 44 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WAVE";
judge("exported wav header", isWav, undefined, undefined, `${buf.length} bytes`);

let fmt = null;
let dataBytes = 0;
if (isWav) {
  let off = 12;
  while (off + 8 <= buf.length) {
    const id = buf.toString("ascii", off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (id === "fmt ") {
      fmt = { pcm: buf.readUInt16LE(off + 8), channels: buf.readUInt16LE(off + 10), sampleRate: buf.readUInt32LE(off + 12), bits: buf.readUInt16LE(off + 22) };
    } else if (id === "data") {
      dataBytes = size;
      break;
    }
    off += 8 + size + (size % 2);
  }
}

judge("exported wav format", !!fmt && fmt.pcm === 1 && fmt.bits === 16, undefined, undefined, fmt ? `PCM${fmt.pcm} ${fmt.bits}-bit ${fmt.channels}ch ${fmt.sampleRate}Hz` : "no fmt chunk");
judge("exported wav stereo", !!fmt && fmt.channels === 2, fmt?.channels, "channels", "the song is stereo");

if (fmt && dataBytes) {
  const seconds = dataBytes / (fmt.sampleRate * fmt.channels * 2);
  judge("exported wav duration", Math.abs(seconds - expected) <= 1.5, Math.round(seconds * 10) / 10, "s", `bounds ${expected}±1.5`);

  let peak = 0;
  const frames = Math.floor(dataBytes / (fmt.channels * 2));
  for (let i = 0; i < frames; i++) {
    const off = 44 + i * fmt.channels * 2;
    for (let c = 0; c < fmt.channels; c++) {
      const v = Math.abs(buf.readInt16LE(off + c * 2));
      if (v > peak) peak = v;
    }
  }
  const peakDb = 20 * Math.log10(peak / 32767);
  judge("exported wav peak", peakDb <= 0.01, Math.round(peakDb * 100) / 100, "dBFS", "bounds ≤ 0");
}

for (const r of results) console.log(`MEASURE ${JSON.stringify(r)}`);
process.exit(ok ? 0 : 1);
