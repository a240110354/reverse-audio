// Convert the deck's own 16-bit PCM WAV in the browser, without touching playback.
import { Mp3Encoder } from "@breezystack/lamejs";

const supportedRates = new Set([32000, 44100, 48000]);
const frame = 1152;

export async function encodeReversedMp3(wav: Blob, signal?: AbortSignal): Promise<Blob> {
  signal?.throwIfAborted();
  const header = new DataView(await wav.slice(0, 44).arrayBuffer());
  if (header.byteLength !== 44 || header.getUint32(0) !== 0x52494646 ||
      header.getUint32(8) !== 0x57415645 || header.getUint16(20, true) !== 1 ||
      header.getUint16(34, true) !== 16 || header.getUint32(36) !== 0x64617461) {
    throw new Error("Invalid PCM WAV");
  }
  const channels = header.getUint16(22, true);
  const sampleRate = header.getUint32(24, true);
  const stride = channels * 2;
  const size = header.getUint32(40, true);
  if (!channels || !sampleRate || !size || size % stride || size + 44 !== wav.size) {
    throw new Error("Invalid WAV length");
  }

  const rate = supportedRates.has(sampleRate) ? sampleRate : 44100;
  // Web Audio resamples unusual input rates with its native resampler.
  const resampled = rate === sampleRate ? null :
    await new OfflineAudioContext(1, 1, rate).decodeAudioData(await wav.arrayBuffer());
  const length = resampled?.length ?? size / stride;
  const stereo = channels > 1;
  const encoder = new Mp3Encoder(stereo ? 2 : 1, rate, stereo ? 192 : 96);
  const left = new Int16Array(frame);
  const right = stereo ? new Int16Array(frame) : undefined;
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const chunkFrames = frame * 32;
  const floats = resampled ? Array.from({ length: channels }, (_, i) => resampled.getChannelData(i)) : null;

  for (let start = 0; start < length; start += chunkFrames) {
    signal?.throwIfAborted();
    const end = Math.min(start + chunkFrames, length);
    const pcm = floats ? null : new DataView(await wav.slice(44 + start * stride, 44 + end * stride).arrayBuffer());
    for (let offset = start; offset < end; offset += frame) {
      const n = Math.min(end - offset, frame);
      for (let i = 0; i < n; i += 1) {
        let l = 0, r = 0;
        for (let c = 0; c < channels; c += 1) {
          const sample = pcm ? pcm.getInt16((offset - start + i) * stride + c * 2, true) :
            Math.max(-32768, Math.min(32767, floats![c][offset + i] * 32768));
          if (c % 2) r += sample;
          else l += sample;
        }
        left[i] = l / Math.ceil(channels / 2);
        if (right) right[i] = r / Math.floor(channels / 2);
      }
      const result = encoder.encodeBuffer(left.subarray(0, n), right?.subarray(0, n));
      if (result.length) parts.push(Uint8Array.from(result));
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  signal?.throwIfAborted();
  parts.push(Uint8Array.from(encoder.flush()));
  const output = new Blob(parts, { type: "audio/mpeg" });
  if (!output.size) throw new Error("Empty MP3");
  return output;
}
