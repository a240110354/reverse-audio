"use client";

// One-click demo on /backmasking: builds a short stand-in clip on the
// visitor's device, runs it through the same reverser the homepage tool
// uses (reverseToWav), and plays the flipped result. The famous songs
// themselves cannot be bundled for copyright reasons — the copy under
// each control tells the visitor to load their own copy of the song to
// hear the real thing.

import { useCallback, useEffect, useRef, useState } from "react";
import { reverseToWav } from "@/lib/reverse-audio";

const FALLBACK_NOTES = [330, 392, 440, 494, 440, 392, 330, 294];

// A tiny 16-bit PCM WAV encoder: reverseToWav decodes WAV directly, and
// this is the only format the generated forward clip needs.
function encodeDemoWav(samples: Float32Array, sampleRate: number): Blob {
  const bytes = 44 + samples.length * 2;
  const buffer = new ArrayBuffer(bytes);
  const view = new DataView(buffer);
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, bytes - 8, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const value = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, value < 0 ? value * 0x8000 : value * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buffer], { type: "audio/wav" });
}

// Render the forward clip: a few short notes with a soft decay, distinct
// per demo, so the reversed result has a shape worth hearing.
async function renderForwardClip(notes: number[], sampleRate = 22050): Promise<Blob> {
  const noteLength = 0.32;
  const total = notes.length * noteLength + 0.4;
  const OfflineContext: typeof OfflineAudioContext =
    typeof OfflineAudioContext !== "undefined"
      ? OfflineAudioContext
      : (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const context = new OfflineContext(1, Math.ceil(total * sampleRate), sampleRate);
  notes.forEach((frequency, index) => {
    const start = index * noteLength;
    const oscillator = context.createOscillator();
    oscillator.type = "triangle";
    oscillator.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.6, start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + noteLength);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + noteLength);
  });
  const rendered = await context.startRendering();
  return encodeDemoWav(rendered.getChannelData(0), sampleRate);
}

export default function ReversedSongDemo({ song, notes }: { song: string; notes?: number[] }) {
  const tune = notes && notes.length > 0 ? notes : FALLBACK_NOTES;
  const [status, setStatus] = useState<"idle" | "working" | "ready">("idle");
  const [playing, setPlaying] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const urlRef = useRef<string | null>(null);
  const autoPlayRef = useRef(false);

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  const playCurrent = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !(audio.currentSrc || audio.src)) return;
    audio.play().catch(() => {
      // Playback needs a fresh gesture (autoplay policies): stay "ready"
      // so the visible button still offers "Play reversed" to press.
    });
  }, []);

  useEffect(() => {
    // Play only after the new src is committed by React: assigning src again
    // (even with the same URL) re-runs the media load algorithm and would
    // reset the element mid-play, leaving the button stuck on "Pause".
    if (url && autoPlayRef.current) {
      autoPlayRef.current = false;
      playCurrent();
    }
  }, [url, playCurrent]);

  const runDemo = useCallback(async () => {
    setStatus("working");
    try {
      const forward = await renderForwardClip(tune);
      const reversed = await reverseToWav(forward, () => {});
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      const next = URL.createObjectURL(reversed.wav);
      urlRef.current = next;
      autoPlayRef.current = true;
      setUrl(next);
      setStatus("ready");
    } catch (error) {
      console.error("Reverse demo failed:", error);
      setStatus("idle");
    }
  }, [tune, playCurrent]);

  const toggle = () => {
    const audio = audioRef.current;
    if (status === "working") return;
    if (status === "idle") {
      void runDemo();
      return;
    }
    if (!audio) return;
    if (playing) {
      audio.pause();
      return;
    }
    if (audio.currentSrc || audio.src) void audio.play();
    else void runDemo();
  };

  let label = "Reverse and play";
  if (status === "working") label = "Reversing…";
  else if (status === "ready" && playing) label = "Pause";
  else if (status === "ready") label = "Play reversed";

  return (
    <div className="song-demo">
      <button
        type="button"
        className="ra-btn ra-btn-secondary"
        aria-label={playing ? `Pause the reversed demo of ${song}` : `Reverse and play a demo of ${song}`}
        aria-busy={status === "working" ? "true" : undefined}
        onClick={toggle}
      >
        {label}
      </button>
      <p className="song-demo-note">
        The demo clip is generated and reversed on your device — a stand-in, since the song itself cannot be
        bundled. Load your own copy into the reverser on our homepage to hear the real thing.
      </p>
      <audio
        ref={audioRef}
        className="ra-audio"
        preload="auto"
        src={url ?? undefined}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
    </div>
  );
}
