"use client";

// The rewind deck — the whole reverse-audio loop in one bounded card:
// drop a file (or record a clip), watch it reverse with a real progress bar,
// hear it backwards on a mirrored waveform, download the WAV, start over.
// All of it runs in this tab; lib/reverse-audio.ts is the engine.
//
// DOM contract (what QA's tool driver reads):
//   root          data-capability="reverse-audio-tool" data-operation="tool-spec"
//                 data-state="idle" | "working" | "success" | "error"
//   file input    data-tool-input="rafile"
//   primary       .capability-actions button.primary  ("Play reversed")
//   result        one element carrying data-tool-output, rendered only once
//                 there is a result — never a placeholder before that
// Every word comes from lib/ui-strings.ts via the `strings` prop.

import { useCallback, useEffect, useRef, useState } from "react";
import { reportTaskComplete, reportTaskError, reportTaskStart, reportExport } from "@/lib/site-measure";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import {
  MAX_INPUT_BYTES,
  MAX_INPUT_LABEL,
  ReverseAudioError,
  baseName,
  formatDuration,
  reverseToWav,
  type ReverseResult,
} from "@/lib/reverse-audio";

type Phase = "idle" | "working" | "success" | "error";
type Meta = { name: string; sourceFormat: string };

function sourceFormatOf(name: string, type: string): string {
  const dot = name.lastIndexOf(".");
  if (dot > 0 && dot < name.length - 1) return name.slice(dot + 1).toUpperCase();
  if (type) return type.replace("audio/", "").toUpperCase();
  return "AUDIO";
}

const GLYPH_PLAY = (
  <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <path d="M4.5 2.7v10.6c0 .6.7 1 1.2.7l8-5.3c.5-.3.5-1 0-1.3l-8-5.3c-.5-.4-1.2 0-1.2.6Z" fill="currentColor" />
  </svg>
);
const GLYPH_PAUSE = (
  <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <path d="M4 2.5h2.8v11H4zM9.2 2.5H12v11H9.2z" fill="currentColor" />
  </svg>
);

const DROP_ICON_HEIGHTS = [5, 9, 14, 19, 24, 16, 10, 15, 21, 26, 18, 11, 16, 22, 13, 8, 5, 9, 13, 8, 5];

export default function ReverseAudioTool({ strings: t }: { strings: UiStrings }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [stageText, setStageText] = useState("");
  const [progress, setProgress] = useState(0);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [result, setResult] = useState<ReverseResult | null>(null);
  const [wavUrl, setWavUrl] = useState("");
  const [mp3, setMp3] = useState({ url: "", busy: false, error: false });
  const mp3TaskRef = useRef<AbortController | null>(null);
  const mp3UrlRef = useRef("");
  const [errorTitle, setErrorTitle] = useState("");
  const [errorFix, setErrorFix] = useState("");
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [dragOver, setDragOver] = useState(false);

  const resultRef = useRef<ReverseResult | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const sweepRef = useRef<HTMLDivElement | null>(null);
  const timeRef = useRef<HTMLSpanElement | null>(null);
  const positionRef = useRef<HTMLDivElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const scrubbingRef = useRef(false);
  const processOnStopRef = useRef(true);
  /** The one input processing has started for. A change event and the
   *  mount-time heal below can both see the same File object; only the first
   *  start may run the job. */
  const startedFileRef = useRef<Blob | null>(null);

  /** Playback visuals move without re-rendering React: the fill, the sweep
   *  line, the timecode and the slider's aria values are written straight to
   *  the nodes, once per frame while playing. */
  const paintPlayback = useCallback(() => {
    const audio = audioRef.current;
    const res = resultRef.current;
    if (!audio || !res) return;
    const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : res.duration;
    const fraction = duration > 0 ? Math.min(1, Math.max(0, audio.currentTime / duration)) : 0;
    const pct = `${(fraction * 100).toFixed(3)}%`;
    if (fillRef.current) fillRef.current.style.width = pct;
    if (sweepRef.current) sweepRef.current.style.left = pct;
    const position = formatDuration(audio.currentTime);
    const total = formatDuration(duration);
    if (timeRef.current) timeRef.current.textContent = `${position} / ${total}`;
    const box = positionRef.current;
    if (box) {
      box.setAttribute("aria-valuemax", String(Math.round(duration)));
      box.setAttribute("aria-valuenow", String(Math.round(audio.currentTime)));
      box.setAttribute("aria-valuetext", formatMessage(t.timeAria, { position, duration: total }));
    }
  }, [t.timeAria]);

  useEffect(() => {
    if (!playing) return;
    const tick = () => {
      paintPlayback();
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, paintPlayback]);

  useEffect(
    () => () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      recorderRef.current = null;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      mp3TaskRef.current?.abort();
      if (mp3UrlRef.current) URL.revokeObjectURL(mp3UrlRef.current);
    },
    [],
  );

  const stopRecording = useCallback((processClip: boolean) => {
    processOnStopRef.current = processClip;
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    recorderRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setRecording(false);
    setRecordSeconds(0);
  }, []);

  const processFile = useCallback(
    async (file: Blob, name: string, type: string) => {
      if (startedFileRef.current === file) return;
      startedFileRef.current = file;
      stopRecording(false);
      setErrorTitle("");
      setErrorFix("");
      if (file.size > MAX_INPUT_BYTES) {
        setErrorTitle("");
        setErrorFix(formatMessage(t.errorTooLarge, { limit: MAX_INPUT_LABEL }));
        setPhase("error");
        return;
      }
      setMeta({ name, sourceFormat: sourceFormatOf(name, type) });
      setPhase("working");
      setProgress(0.04);
      setStageText(formatMessage(t.stageDecode, { name }));
      reportTaskStart();
      try {
        const res = await reverseToWav(file, ({ stage, fraction }) => {
          setProgress(fraction);
          if (stage === "decode") setStageText(formatMessage(t.stageDecode, { name }));
          else if (stage === "reverse") setStageText(t.stageReverse);
          else setStageText(t.stageEncode);
        });
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        const url = URL.createObjectURL(res.wav);
        urlRef.current = url;
        resultRef.current = res;
        setResult(res);
        setWavUrl(url);
        const audio = audioRef.current;
        if (audio) {
          audio.src = url;
          audio.load();
        }
        setStageText("");
        setPhase("success");
        reportTaskComplete();
        requestAnimationFrame(() => paintPlayback());
      } catch (error) {
        if (urlRef.current) {
          URL.revokeObjectURL(urlRef.current);
          urlRef.current = "";
        }
        resultRef.current = null;
        setResult(null);
        setWavUrl("");
        if (error instanceof ReverseAudioError && error.kind === "decode") {
          setErrorTitle(t.errorDecodeTitle);
          setErrorFix(t.errorDecodeFix);
        } else if (error instanceof ReverseAudioError && error.kind === "too_large") {
          setErrorTitle("");
          setErrorFix(formatMessage(t.errorTooLarge, { limit: MAX_INPUT_LABEL }));
        } else {
          setErrorTitle(t.errorGenericTitle);
          setErrorFix(t.errorGenericFix);
        }
        setPhase("error");
        reportTaskError();
      }
    },
    [stopRecording, t],
  );

  /** A file that lands in the input before React attaches its change listener
   *  (a visitor picking while the page is still hydrating, a driver binding
   *  files right after load) fires an event nobody hears, and the file then
   *  sits in the DOM input unprocessed. On mount, adopt whatever is already
   *  waiting there; the startedFileRef guard keeps it single-shot. */
  useEffect(() => {
    const el = fileInputRef.current;
    const file = el?.files?.[0];
    if (file) void processFile(file, file.name, file.type);
  }, [processFile]);

  const reset = useCallback(() => {
    mp3TaskRef.current?.abort();
    mp3TaskRef.current = null;
    if (mp3UrlRef.current) URL.revokeObjectURL(mp3UrlRef.current);
    mp3UrlRef.current = "";
    setMp3({ url: "", busy: false, error: false });
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = "";
    }
    resultRef.current = null;
    setResult(null);
    setWavUrl("");
    setMeta(null);
    setPlaying(false);
    setErrorTitle("");
    setErrorFix("");
    setProgress(0);
    setStageText("");
    if (fileInputRef.current) fileInputRef.current.value = "";
    startedFileRef.current = null;
    setPhase("idle");
  }, []);

  const startRecording = useCallback(async () => {
    setErrorTitle("");
    setErrorFix("");
    if (!navigator.mediaDevices?.getUserMedia || typeof window.MediaRecorder === "undefined") {
      setErrorTitle(t.errorMicTitle);
      setErrorFix(t.errorMicUnsupported);
      setPhase("error");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];
      processOnStopRef.current = true;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const type = recorder.mimeType || mimeType || "audio/webm";
        const clip = new Blob(chunksRef.current, { type });
        chunksRef.current = [];
        if (processOnStopRef.current) void processFile(clip, "microphone-clip", type);
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecordSeconds(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      setErrorTitle(t.errorMicTitle);
      setErrorFix(t.errorMicDenied);
      setPhase("error");
    }
  }, [processFile, t]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !resultRef.current) return;
    if (audio.paused) void audio.play().catch(() => {});
    else audio.pause();
  }, []);

  // A seek stops a hair short of the end: landing exactly on the duration
  // makes the looping <audio> wrap back to 0 (Chrome does it even while
  // paused), so a visitor pressing toward the end would silently restart.
  const clampSeek = useCallback((time: number) => {
    const audio = audioRef.current;
    const res = resultRef.current;
    if (!audio || !res) return time;
    const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : res.duration;
    return Math.max(0, Math.min(duration - 0.05, time));
  }, []);

  const seekFromClientX = useCallback(
    (clientX: number, box: HTMLDivElement) => {
      const audio = audioRef.current;
      const res = resultRef.current;
      if (!audio || !res) return;
      const rect = box.getBoundingClientRect();
      const fraction = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : res.duration;
      audio.currentTime = clampSeek(fraction * duration);
      paintPlayback();
    },
    [clampSeek, paintPlayback],
  );

  const onWavePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!resultRef.current || !audioRef.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    scrubbingRef.current = true;
    seekFromClientX(event.clientX, event.currentTarget);
  };
  const onWavePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (scrubbingRef.current) seekFromClientX(event.clientX, event.currentTarget);
  };
  const onWavePointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    scrubbingRef.current = false;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // pointer already released
    }
  };
  const onWaveKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    const res = resultRef.current;
    if (!audio || !res) return;
    const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : res.duration;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const step = event.key === "ArrowRight" ? 5 : -5;
      audio.currentTime = clampSeek(audio.currentTime + step);
      paintPlayback();
    } else if (event.key === "Home") {
      event.preventDefault();
      audio.currentTime = 0;
      paintPlayback();
    } else if (event.key === "End") {
      event.preventDefault();
      audio.currentTime = clampSeek(duration);
      paintPlayback();
    }
  };

  const downloadName = meta ? `${baseName(meta.name)}-reversed.wav` : "reversed.wav";
  const mp3Name = downloadName.replace(/\.wav$/, ".mp3");
  const downloadMp3 = async () => {
    if (!result || mp3TaskRef.current) return;
    const job = new AbortController();
    mp3TaskRef.current = job;
    setMp3({ url: "", busy: true, error: false });
    try {
      const { encodeReversedMp3 } = await import("@/lib/export-mp3");
      const blob = await encodeReversedMp3(result.wav, job.signal);
      if (job.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      mp3UrlRef.current = url;
      setMp3({ url, busy: false, error: false });
      const link = document.createElement("a");
      link.href = url;
      link.download = mp3Name;
      document.body.append(link);
      link.click();
      link.remove();
      reportExport({ format: "mp3" });
    } catch {
      if (!job.signal.aborted) setMp3({ url: "", busy: false, error: true });
    } finally {
      if (mp3TaskRef.current === job) mp3TaskRef.current = null;
    }
  };
  const deckState = phase === "working" ? "working" : phase;

  return (
    <section
      id="reverse-audio"
      className="ra-tool"
      data-capability="reverse-audio-tool"
      data-operation="tool-spec"
      data-state={deckState}
      aria-label={t.toolRegionLabel}
    >
      <div className="ra-deck">
        {(phase === "idle" || phase === "error") && (
          <div
            className={`ra-dropzone${dragOver ? " is-drag" : ""}${recording ? " is-recording" : ""}`}
            onDragOver={(event) => {
              event.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragOver(false);
              const file = event.dataTransfer.files?.[0];
              if (file) void processFile(file, file.name, file.type);
            }}
          >
            {recording ? (
              <div className="ra-recording">
                <span className="ra-rec-dot" aria-hidden="true" />
                <p className="ra-rec-title">{t.recordingLabel}</p>
                <p className="ra-rec-time">{formatDuration(recordSeconds)}</p>
                <button type="button" className="ra-btn ra-btn-secondary" onClick={() => stopRecording(true)}>
                  {t.recordStop}
                </button>
              </div>
            ) : (
              <>
                <svg className="ra-drop-icon" viewBox="0 0 88 36" aria-hidden="true" focusable="false">
                  {DROP_ICON_HEIGHTS.map((height, index) => (
                    <rect key={index} x={2 + index * 4.4} y={18 - height / 2} width={2.6} height={height} rx={1.3} />
                  ))}
                </svg>
                <p className="ra-drop-title">{t.dropTitle}</p>
                <div className="ra-drop-actions">
                  <button
                    type="button"
                    className="ra-btn ra-btn-secondary ra-choose"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <span>{t.chooseFile}</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    className="ra-file-input"
                    type="file"
                    accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg,.aac,.webm,.opus"
                    data-tool-input="rafile"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void processFile(file, file.name, file.type);
                    }}
                  />
                  <span className="ra-drop-or" aria-hidden="true">
                    {t.dropHint}
                  </span>
                  <button type="button" className="ra-btn ra-btn-secondary" onClick={() => void startRecording()}>
                    {t.record}
                  </button>
                </div>
                <p className="ra-drop-formats">{t.formatsLine}</p>
                <p className="ra-drop-note">{t.privacyLine}</p>
              </>
            )}
          </div>
        )}

        {phase === "working" && (
          <div className="ra-working">
            <p className="ra-stage" aria-live="polite">
              {stageText}
            </p>
            <div
              className="ra-progress"
              role="progressbar"
              aria-label={t.progressLabel}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
            >
              <div className="ra-progress-fill" style={{ width: `${Math.max(3, Math.round(progress * 100))}%` }} />
            </div>
          </div>
        )}

        {phase === "error" && (
          <div className="ra-errorbox" role="alert">
            {errorTitle ? <strong className="ra-error-title">{errorTitle}</strong> : null}
            <p className="ra-error-fix">{errorFix}</p>
          </div>
        )}

        {phase !== "success" && (
          <div className="ra-standby">
            <button
              type="button"
              className="ra-btn ra-btn-primary primary"
              aria-disabled="true"
              aria-busy={phase === "working" ? "true" : undefined}
              onClick={() => {
                if (fileInputRef.current) fileInputRef.current.click();
              }}
            >
              {phase === "working" ? t.primaryWorking : t.primaryIdle}
            </button>
          </div>
        )}

        {phase === "success" && result && (
          <div className="ra-player" data-tool-output>
            <div className="ra-player-head">
              <h3 className="ra-result-title">{t.resultLabel}</h3>
              <dl className="ra-meta">
                <div className="ra-meta-item">
                  <dt>{t.fileNameLabel}</dt>
                  <dd className="ra-meta-file">{meta?.name}</dd>
                </div>
                <div className="ra-meta-item">
                  <dt>{t.durationLabel}</dt>
                  <dd>{formatDuration(result.duration)}</dd>
                </div>
                <div className="ra-meta-item">
                  <dt>{t.formatLabel}</dt>
                  <dd>{formatMessage(t.formatValue, { source: meta?.sourceFormat ?? "AUDIO" })}</dd>
                </div>
              </dl>
            </div>
            <div
              ref={positionRef}
              className="ra-wave"
              role="slider"
              tabIndex={0}
              aria-label={t.seekLabel}
              aria-valuemin={0}
              aria-valuemax={Math.round(result.duration)}
              aria-valuenow={0}
              aria-valuetext={formatMessage(t.timeAria, { position: "0:00", duration: formatDuration(result.duration) })}
              onPointerDown={onWavePointerDown}
              onPointerMove={onWavePointerMove}
              onPointerUp={onWavePointerEnd}
              onPointerCancel={onWavePointerEnd}
              onKeyDown={onWaveKeyDown}
            >
              <svg className="ra-wave-svg" viewBox="0 0 384 96" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                <line className="ra-wave-axis" x1={1} y1={48} x2={383} y2={48} />
                {result.peaks.map((peak, index) => {
                  const height = Math.max(2.4, peak * 88);
                  return <rect key={index} x={index * 3 + 0.5} y={48 - height / 2} width={2} height={height} rx={1} />;
                })}
              </svg>
              <div ref={fillRef} className="ra-wave-fill" aria-hidden="true" style={{ width: "0%" }} />
              <div ref={sweepRef} className="ra-wave-sweep" aria-hidden="true" style={{ left: "0%" }} />
            </div>
            <div className="ra-transport">
              <span ref={timeRef} className="ra-time">
                0:00 / {formatDuration(result.duration)}
              </span>
              <div className="capability-actions ra-actions">
                <button
                  type="button"
                  className="ra-btn ra-btn-primary primary"
                  data-jtbd-action="preview-result"
                  aria-label={playing ? t.pauseReversed : t.playReversed}
                  title={playing ? t.playToggleTitle : undefined}
                  onClick={togglePlay}
                >
                  <span className="ra-btn-glyph" aria-hidden="true">
                    {playing ? GLYPH_PAUSE : GLYPH_PLAY}
                  </span>
                  <span>{playing ? t.pauseReversed : t.playReversed}</span>
                </button>
                <a
                  className="ra-btn ra-btn-secondary"
                  href={wavUrl}
                  download={downloadName}
                  onClick={() => reportExport({ format: "wav" })}
                >
                  {t.downloadWav}
                </a>
                {mp3.url ? (
                  <a className="ra-btn ra-btn-secondary" href={mp3.url} download={mp3Name}
                    onClick={() => reportExport({ format: "mp3" })}>
                    {t.downloadMp3}
                  </a>
                ) : (
                  <button type="button" className="ra-btn ra-btn-secondary" disabled={mp3.busy} onClick={() => void downloadMp3()}>
                    {mp3.busy ? t.preparingMp3 : t.downloadMp3}
                  </button>
                )}
                <button type="button" className="ra-btn-text" onClick={reset}>
                  {t.resetLabel}
                </button>
              </div>
            </div>
            {mp3.error && <p className="ra-time" role="status">{t.mp3Error}</p>}
          </div>
        )}

        <audio
          ref={audioRef}
          className="ra-audio"
          preload="auto"
          src={wavUrl || undefined}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            paintPlayback();
          }}
        />
      </div>
    </section>
  );
}
