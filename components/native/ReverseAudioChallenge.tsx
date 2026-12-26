"use client";

import { useEffect, useRef, useState } from "react";
import { reverseToWav } from "@/lib/reverse-audio";
import styles from "./ReverseAudioChallenge.module.css";

type Take = "original" | "imitation";
type Phase = "idle" | "requesting" | "recording" | "processing";
const MAX_MS = 30_000;

function useAudioUrl(clip: Blob | null) {
  const [entry, setEntry] = useState<{ clip: Blob; url: string } | null>(null);
  useEffect(() => {
    if (!clip) return;
    const url = URL.createObjectURL(clip);
    setEntry({ clip, url });
    return () => URL.revokeObjectURL(url);
  }, [clip]);
  return entry?.clip === clip ? entry.url : undefined;
}

export default function ReverseAudioChallenge() {
  const [original, setOriginal] = useState<{ raw: Blob; reversed: Blob } | null>(null);
  const [imitation, setImitation] = useState<Blob | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [take, setTake] = useState<Take>("original");
  const [error, setError] = useState("");
  const active = useRef(false);
  const busy = useRef(false);
  const input = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const panel = useRef<HTMLElement | null>(null);
  const clue = useAudioUrl(original?.reversed ?? null);
  const source = useAudioUrl(revealed ? original?.raw ?? null : null);
  const result = useAudioUrl(revealed ? imitation : null);

  function pauseOther(except?: HTMLAudioElement) {
    panel.current?.querySelectorAll("audio").forEach((audio) => {
      if (audio !== except) audio.pause();
    });
  }

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      if (timer.current !== null) clearTimeout(timer.current);
      if (rec.current) {
        rec.current.onstop = null;
        rec.current.onerror = null;
        if (rec.current.state !== "inactive") rec.current.stop();
      }
      input.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function record(which: Take) {
    if (busy.current) return;
    busy.current = true;
    pauseOther();
    setTake(which);
    setError("");
    setPhase("requesting");
    let stream: MediaStream | undefined;
    function release() {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
      stream?.getTracks().forEach((track) => track.stop());
      input.current = null;
      rec.current = null;
    }
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        throw new Error("Microphone access is unavailable");
      }
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active.current) { release(); return; }
      input.current = stream;
      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(stream);
      rec.current = recorder;
      recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
      recorder.onerror = () => {
        recorder.onstop = null;
        if (recorder.state !== "inactive") recorder.stop();
        release();
        busy.current = false;
        if (active.current) { setError("Recording failed. Try another take."); setPhase("idle"); }
      };
      recorder.onstop = async () => {
        release();
        if (!active.current) return;
        setPhase("processing");
        try {
          if (!chunks.length) throw new Error("Empty recording");
          const raw = new Blob(chunks, { type: recorder.mimeType || chunks[0].type });
          const { wav } = await reverseToWav(raw, () => {});
          if (!active.current) return;
          if (which === "original") {
            setOriginal({ raw, reversed: wav });
            setImitation(null);
          } else {
            setImitation(wav);
          }
          setRevealed(false);
        } catch {
          if (active.current) setError("Could not process this clip. Record a new take or try the file reverser.");
        } finally {
          busy.current = false;
          if (active.current) setPhase("idle");
        }
      };
      recorder.start();
      setPhase("recording");
      timer.current = setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, MAX_MS);
    } catch {
      release();
      busy.current = false;
      if (active.current) {
        setError("Could not use your microphone. Check permission or use the file reverser below.");
        setPhase("idle");
      }
    }
  }

  const disabled = phase !== "idle";
  const stage = !original ? 1 : !imitation ? 3 : 4;
  return <section aria-labelledby="challenge-heading" ref={panel} className={styles.panel}>
    <h2 id="challenge-heading">Play the reverse audio challenge</h2>
    <p>Record a short phrase, listen to it backwards, then imitate what you hear. Your recordings stay in this tab.</p>
    <ol className={styles.steps}>
      <li>
        <strong>Record the original</strong>
        <button type="button" disabled={disabled} onClick={() => void record("original")}>
          {original ? "Replace original" : "Record original"}
        </button>
      </li>
      <li>
        <strong>Listen to the reversed original</strong>
        {clue ? <audio controls preload="metadata" src={clue} aria-label="Reversed original" onPlay={(e) => pauseOther(e.currentTarget)} />
          : <small>Record a phrase to unlock the clue.</small>}
      </li>
      <li>
        <strong>Record your imitation</strong>
        <button type="button" disabled={disabled || !original} onClick={() => void record("imitation")}>
          {imitation ? "Retry imitation" : "Record imitation"}
        </button>
      </li>
      <li>
        <strong>Hear what your imitation turns into</strong>
        <button type="button" disabled={disabled || !imitation || revealed} onClick={() => { pauseOther(); setRevealed(true); }}>Reveal</button>
      </li>
    </ol>
    {phase === "recording" && <button type="button" className={styles.stop} onClick={() => {
      if (rec.current?.state === "recording") rec.current.stop();
    }}>Stop recording</button>}
    <p role="status" className={styles.status}>
      {phase === "recording" ? `Recording ${take} (up to 30 seconds)…` :
        phase === "requesting" ? "Waiting for microphone access…" :
        phase === "processing" ? "Preparing your clip…" :
        revealed ? "Reveal ready. Compare the two clips below." :
        imitation ? "Imitation ready. Reveal it or record another take." :
        stage === 3 ? "Original ready. Listen to the clue, then record an imitation." : ""}
    </p>
    {error && <p role="alert">{error} <a href="#ordinary-reverser">Open file reverser</a></p>}
    {revealed && result && source && <div className={styles.compare} aria-labelledby="compare-heading">
      <h3 id="compare-heading">Compare the original and the reveal</h3>
      <div><span>Original</span><audio src={source} controls preload="metadata" aria-label="Original" onPlay={(e) => pauseOther(e.currentTarget)} /></div>
      <div><span>Imitation played backwards</span><audio src={result} controls preload="metadata" aria-label="Imitation played backwards" onPlay={(e) => pauseOther(e.currentTarget)} /></div>
      <a href={result} download="reverse-audio-challenge.wav">Download reveal WAV</a>
    </div>}
  </section>;
}
