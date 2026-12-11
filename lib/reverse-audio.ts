// The reversal engine: everything runs in the visitor's browser, nothing is
// uploaded. Decode the file with the Web Audio API, reverse the sample order
// of every channel, and encode the result as a 16-bit PCM WAV blob that both
// the preview player and the download button use.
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

/**
 * Decode an audio file, reverse every channel's samples, and build the WAV.
 * peak bars are gathered from the reversed audio while it is written, so the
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

  const context = new AudioContext();
  let buffer: AudioBuffer;
  try {
    onProgress({ stage: "decode", fraction: 0.04 });
    const bytes = await file.arrayBuffer();
    buffer = await context.decodeAudioData(bytes);
  } catch {
    await context.close().catch(() => {});
    throw new ReverseAudioError("decode");
  }

  const channelCount = Math.min(buffer.numberOfChannels, 2);
  const length = buffer.length;
  const sampleRate = buffer.sampleRate;
  const channels: Float32Array[] = [];
  for (let c = 0; c < channelCount; c += 1) channels.push(buffer.getChannelData(c));

  const framesPerBar = Math.max(1, Math.ceil(length / bars));
  const peaks = new Float32Array(bars);
  const dataBytes = length * channelCount * BYTES_PER_SAMPLE;
  const out = new ArrayBuffer(HEADER_BYTES + dataBytes);
  const view = new DataView(out);
  writeWavHeader(view, channelCount, sampleRate, dataBytes);

  let offset = HEADER_BYTES;
  let barIndex = 0;
  let framesIntoBar = 0;
  let barPeak = 0;

  for (let start = 0; start < length; start += CHUNK_FRAMES) {
    const end = Math.min(length, start + CHUNK_FRAMES);
    for (let i = start; i < end; i += 1) {
      const sourceIndex = length - 1 - i;
      for (let c = 0; c < channelCount; c += 1) {
        let sample = channels[c][sourceIndex];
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
    onProgress({ stage: "reverse", fraction: 0.08 + 0.84 * (end / length) });
    await yieldToPaint();
  }
  peaks[barIndex] = Math.max(peaks[barIndex], barPeak);

  await context.close().catch(() => {});
  onProgress({ stage: "encode", fraction: 1 });

  const wav = new Blob([out], { type: "audio/wav" });
  return {
    wav,
    duration: length / sampleRate,
    sampleRate,
    channels: channelCount,
    peaks: Array.from(peaks),
    bars,
  };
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
