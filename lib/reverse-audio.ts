// The reversal engine: everything runs in the visitor's browser, nothing is
// uploaded. Decode the file with the Web Audio API, reverse the sample order
// of every channel, and encode the result as a 16-bit PCM WAV blob that both
// the preview player and the download button use.
//
// Some perfectly playable PCM WAV files ship with sloppy headers — a RIFF
// size that ignores the file, a fmt chunk declared shorter than its body —
// and Chrome's decoder refuses them whole ("Unable to decode audio data")
// even though every sample in them is sound. Small utility exports are the
// usual source. So when decodeAudioData turns a file away, a lenient WAV
// parser reads it directly: PCM at 8/16/24/32 bits and 32-bit float, mono or
// multi-channel, walking the chunk list by hand and trusting the bytes over
// the header claims. Only when both paths refuse does the visitor see the
// decode error.
//
// Progress is reported per stage so the deck can show a real bar while a
// whole song reverses; the encoder yields to the event loop between chunks
// so the bar actually paints.

export class ReverseAudioError extends Error {
  kind: "decode" | "encode" | "too_large";
  constructor(kind: "decode" | "encode" | "too_large", message?: string) {
    super(message ?? kind);
    this.kind = kind;
  }
}

/** Largest input we accept. Anything past this risks hanging the tab while
 * decoding on a modest device; the copy's honest limit is the device's RAM. */
export const MAX_INPUT_BYTES = 100 * 1024 * 1024;
export const MAX_INPUT_LABEL = "100 MB";

/** The shortest WAV the deck hands back. A clip under a second reverses into
 * its own sound and the rest of the second is trailing silence, so the
 * download and the player always hold a full, grabbable second. Real inputs
 * are always longer than this and come back untouched. */
export const MIN_OUTPUT_SECONDS = 1;

export type ReverseStage = "decode" | "reverse" | "encode";

export type ReverseProgress = {
  stage: ReverseStage;
  /** 0..1 across the whole job, for one bar. */
  fraction: number;
};

export type ReverseResult = {
  /** The reversed audio as a 16-bit PCM WAV; one blob serves the preview
   *  player and the download so they can never disagree. */
  wav: Blob;
  /** Seconds of audio. */
  duration: number;
  sampleRate: number;
  channels: number;
  /** Peak amplitude (0..1) of each waveform bar, in REVERSED order — bars[0]
   *  is the beginning of the reversed audio (the original's ending). */
  peaks: number[];
  bars: number;
};

const BYTES_PER_SAMPLE = 2;
const HEADER_BYTES = 44;
/** Frames processed per event-loop turn: big enough to be quick, small
 *  enough that the progress bar repaints smoothly between turns. */
const CHUNK_FRAMES = 1 << 18;

export const WAVEFORM_BARS = 128;

function writeWavHeader(view: DataView, channels: number, sampleRate: number, dataBytes: number): void {
  const blockAlign = channels * BYTES_PER_SAMPLE;
  const byteRate = sampleRate * blockAlign;
  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // bits per sample
  ascii(36, "data");
  view.setUint32(40, dataBytes, true);
}

const yieldToPaint = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function decodeWithWebAudio(bytes: ArrayBuffer): Promise<AudioBuffer | null> {
  let context: AudioContext | null = null;
  try {
    context = new AudioContext();
    // decodeAudioData detaches the buffer it reads; hand it a copy so the
    // original bytes stay intact for the fallback parser below.
    return await context.decodeAudioData(bytes.slice(0));
  } catch {
    return null;
  } finally {
    if (context) await context.close().catch(() => {});
  }
}

type ParsedWav = {
  format: number;
  channels: number;
  sampleRate: number;
  bits: number;
  dataOffset: number;
  dataFrames: number;
};

function chunkTag(view: DataView, offset: number): string {
  let text = "";
  for (let i = 0; i < 4; i += 1) text += String.fromCharCode(view.getUint8(offset + i));
  return text;
}

/**
 * A lenient PCM WAV reader for files Chrome's own decoder refuses. Walks the
 * chunk list by actual bytes (never the RIFF size field), accepts a damaged
 * WAVE tag when the chunk structure is unmistakably a PCM WAV (RIFF magic, a
 * fmt chunk, a data chunk, sane fields), takes a declared fmt chunk shorter
 * than 16 bytes as the slip it is, and clamps the data chunk to what the
 * file really holds.
 */
export function parseWavBytes(bytes: ArrayBuffer): ParsedWav | null {
  if (bytes.byteLength < HEADER_BYTES) return null;
  const view = new DataView(bytes);
  if (chunkTag(view, 0) !== "RIFF") return null;

  let fmt: { format: number; channels: number; sampleRate: number; bits: number } | null = null;
  let data: { offset: number; length: number } | null = null;
  let offset = 12;
  while (offset + 8 <= bytes.byteLength) {
    const id = chunkTag(view, offset);
    let size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === "fmt ") {
      if (body + 16 > bytes.byteLength) return null;
      fmt = {
        format: view.getUint16(body, true),
        channels: view.getUint16(body + 2, true),
        sampleRate: view.getUint32(body + 4, true),
        bits: view.getUint16(body + 14, true),
      };
      // A fmt chunk declared as 4 bytes with a full 16-byte PCM body is one
      // of the header slips this parser exists for: stride over the body.
      size = Math.max(size, 16);
    } else if (id === "data") {
      const length = Math.min(size, bytes.byteLength - body);
      if (length > 0 && !data) data = { offset: body, length };
    }
    if (size > bytes.byteLength) break; // a bogus chunk size past the file: stop trusting headers
    offset = body + size + (size % 2);
  }

  if (!fmt || !data) return null;
  const frameBytes = fmt.channels * (fmt.bits / 8);
  const dataFrames = Math.floor(data.length / frameBytes);
  const formatOk = fmt.format === 1 || fmt.format === 3 || fmt.format === 0xfffe;
  const bitsOk = fmt.bits === 8 || fmt.bits === 16 || fmt.bits === 24 || fmt.bits === 32;
  if (
    !formatOk ||
    !bitsOk ||
    fmt.channels < 1 ||
    fmt.channels > 8 ||
    fmt.sampleRate < 100 ||
    fmt.sampleRate > 384000 ||
    dataFrames < 1
  ) {
    return null;
  }
  return { ...fmt, dataOffset: data.offset, dataFrames };
}

/** De-interleave the parsed data chunk into one Float32Array per channel. */
function samplesFromParsedWav(parsed: ParsedWav, view: DataView): Float32Array[] {
  const { format, channels, bits, dataOffset, dataFrames } = parsed;
  const frameBytes = channels * (bits / 8);
  const out: Float32Array[] = [];
  for (let c = 0; c < channels; c += 1) out.push(new Float32Array(dataFrames));
  for (let i = 0; i < dataFrames; i += 1) {
    for (let c = 0; c < channels; c += 1) {
      const p = dataOffset + i * frameBytes + c * (bits / 8);
      let sample = 0;
      if (format === 3 && bits === 32) sample = view.getFloat32(p, true);
      else if (bits === 8) sample = (view.getUint8(p) - 128) / 128;
      else if (bits === 16) sample = view.getInt16(p, true) / 0x8000;
      else if (bits === 24) {
        const value = view.getUint8(p) | (view.getUint8(p + 1) << 8) | (view.getUint8(p + 2) << 16);
        sample = (value & 0x800000 ? value - 0x1000000 : value) / 0x800000;
      } else if (bits === 32) sample = view.getInt32(p, true) / 0x80000000;
      out[c][i] = sample;
    }
  }
  return out;
}

/**
 * Decode an audio file, reverse every channel's samples, and build the WAV.
 * Peak bars are gathered from the reversed audio while it is written, so the
 * waveform a visitor sees is the shape of the result, not a promise of it.
 */
export async function reverseToWav(
  file: Blob,
  onProgress: (progress: ReverseProgress) => void,
  bars: number = WAVEFORM_BARS,
): Promise<ReverseResult> {
  if (file.size > MAX_INPUT_BYTES) {
    throw new ReverseAudioError("too_large");
  }

  onProgress({ stage: "decode", fraction: 0.04 });
  const bytes = await file.arrayBuffer();
  const buffer = await decodeWithWebAudio(bytes);

  let channels: Float32Array[];
  let sampleRate: number;
  if (buffer) {
    const channelCount = Math.min(buffer.numberOfChannels, 2);
    channels = [];
    for (let c = 0; c < channelCount; c += 1) channels.push(buffer.getChannelData(c));
    sampleRate = buffer.sampleRate;
  } else {
    const parsed = parseWavBytes(bytes);
    if (!parsed) throw new ReverseAudioError("decode");
    channels = samplesFromParsedWav(parsed, new DataView(bytes)).slice(0, 2);
    sampleRate = parsed.sampleRate;
  }

  const channelCount = channels.length;
  const sourceFrames = channels[0].length;
  const totalFrames = Math.max(sourceFrames, Math.ceil(MIN_OUTPUT_SECONDS * sampleRate));

  const framesPerBar = Math.max(1, Math.ceil(totalFrames / bars));
  const peaks = new Float32Array(bars);
  const dataBytes = totalFrames * channelCount * BYTES_PER_SAMPLE;
  const out = new ArrayBuffer(HEADER_BYTES + dataBytes);
  const view = new DataView(out);
  writeWavHeader(view, channelCount, sampleRate, dataBytes);

  let offset = HEADER_BYTES;
  let barIndex = 0;
  let framesIntoBar = 0;
  let barPeak = 0;

  for (let start = 0; start < totalFrames; start += CHUNK_FRAMES) {
    const end = Math.min(totalFrames, start + CHUNK_FRAMES);
    for (let i = start; i < end; i += 1) {
      const sourceIndex = sourceFrames - 1 - i;
      for (let c = 0; c < channelCount; c += 1) {
        let sample = i < sourceFrames ? channels[c][sourceIndex] : 0;
        if (sample > 1) sample = 1;
        else if (sample < -1) sample = -1;
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += BYTES_PER_SAMPLE;
        const magnitude = sample < 0 ? -sample : sample;
        if (magnitude > barPeak) barPeak = magnitude;
      }
      framesIntoBar += 1;
      if (framesIntoBar >= framesPerBar && barIndex < bars - 1) {
        peaks[barIndex] = barPeak;
        barPeak = 0;
        framesIntoBar = 0;
        barIndex += 1;
      }
    }
    onProgress({ stage: "reverse", fraction: 0.08 + 0.84 * (end / totalFrames) });
    await yieldToPaint();
  }
  peaks[barIndex] = Math.max(peaks[barIndex], barPeak);

  onProgress({ stage: "encode", fraction: 1 });

  const wav = new Blob([out], { type: "audio/wav" });
  return {
    wav,
    duration: totalFrames / sampleRate,
    sampleRate,
    channels: channelCount,
    peaks: Array.from(peaks),
    bars,
  };
}

/**
 * Re-encode the finished WAV at a visitor-chosen export rate and channel
 * count. Decoding through an OfflineAudioContext built at the target rate
 * resamples in one step; a mono fold-down averages the channels while the
 * 16-bit WAV is written, so the download stays exactly the audio that was
 * previewed. Throws ReverseAudioError("encode") if the browser cannot do it,
 * and the caller keeps the previous file in that case.
 */
export async function reencodeWav(
  wav: Blob,
  options: { sampleRate: number | null; mono: boolean },
): Promise<Blob> {
  const bytes = await wav.arrayBuffer();
  const probe = parseWavBytes(bytes);
  const requested = options.sampleRate ?? probe?.sampleRate ?? 44100;
  const targetRate = Math.max(8000, Math.min(96000, requested));
  const OfflineCtor: typeof OfflineAudioContext | undefined =
    typeof OfflineAudioContext !== "undefined"
      ? OfflineAudioContext
      : typeof window !== "undefined"
        ? (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext
        : undefined;
  if (!OfflineCtor) throw new ReverseAudioError("encode");
  const scratch = new OfflineCtor(1, 1, targetRate);
  let decoded: AudioBuffer;
  try {
    // decodeAudioData resamples to the context's rate: this is the resample.
    decoded = await scratch.decodeAudioData(bytes.slice(0));
  } catch {
    throw new ReverseAudioError("encode");
  }
  const frames = decoded.length;
  const source: Float32Array[] = [];
  for (let c = 0; c < decoded.numberOfChannels; c += 1) source.push(decoded.getChannelData(c));
  const channels = options.mono ? 1 : decoded.numberOfChannels;
  const dataBytes = frames * channels * BYTES_PER_SAMPLE;
  const out = new ArrayBuffer(HEADER_BYTES + dataBytes);
  const view = new DataView(out);
  writeWavHeader(view, channels, targetRate, dataBytes);
  let offset = HEADER_BYTES;
  const count = source.length;
  for (let i = 0; i < frames; i += 1) {
    for (let c = 0; c < channels; c += 1) {
      let sample: number;
      if (options.mono && count > 1) {
        let sum = 0;
        for (let s = 0; s < count; s += 1) sum += source[s][i];
        sample = sum / count;
      } else {
        sample = source[Math.min(c, count - 1)][i];
      }
      if (sample > 1) sample = 1;
      else if (sample < -1) sample = -1;
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += BYTES_PER_SAMPLE;
    }
  }
  return new Blob([out], { type: "audio/wav" });
}

/** "3:44" — the one duration shape the deck shows. */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

/** "song-clip" from "song-clip.mp3" (no extension), for the export's name. */
export function baseName(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
  return stem.replace(/\s+/g, " ").trim() || "audio";
}
