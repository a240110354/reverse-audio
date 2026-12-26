"use client";

// The mirrored signal deck — the whole reverse-audio loop in one card:
// drop a file (or record a clip), watch it reverse with a real progress
// bar, hear it backwards on the mirrored waveform (original in ink above,
// the reversed audio in magenta below, the pine playhead between), speed
// the preview, download the exact WAV, start over with another file.
// Everything runs in this tab; lib/reverse-audio.ts is the engine.
//
// DOM contract (what QA's tool driver reads):
//   root        data-capability="reverse-audio-tool" data-operation="tool-spec"
//               data-state="idle" | "working" | "success" | "error"
//   file input  data-tool-input="source"  (the tool spec's input id)
//   result      ONE element carrying data-tool-output — the right-hand
//               stage; idle shows the one-line instruction, the result
//               states render into it
// Every visitor-facing word comes from lib/ui-strings.ts via `strings`.

import { useCallback, useEffect, useRef, useState } from "react";
import { reportExport, reportTaskComplete, reportTaskError, reportTaskStart } from "@/lib/site-measure";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import {
  MAX_INPUT_BYTES,
  MAX_INPUT_LABEL,
  ReverseAudioError,
  baseName,
  formatDuration,
  reencodeWav,
  reverseToWav,
  type ReverseResult,
} from "@/lib/reverse-audio";
import { paintWaveCanvas } from "@/lib/reverse-wave";

type Phase = "idle" | "working" | "success" | "error";
type RateChoice = "keep" | "48";
type ChannelChoice = "stereo" | "mono";
type FileMeta = { name: string; sourceFormat: string };

const GLYPH_PLAY = "▶";
const GLYPH_PAUSE = "❚❚";
const DROP_ICON_HEIGHTS = [10, 18, 26, 32, 22, 12, 8, 16, 24, 30, 20, 12, 18, 28, 22, 14, 10, 20, 26, 16];

function khzOf(rate: number): string {
  const k = rate / 1000;
  return `${Number.isInteger(k) ? String(k) : k.toFixed(1)} kHz`;
}

/* The deck's idle illustration: 26 bars of an original waveform (ink),
   drawn above the pine axis and playhead; the mirror below flips the same
   heights into the reversed half (magenta), as the comp's standby wavecard
   does. Pure geometry — no words, no sample media. */
const STANDBY_HEIGHTS = [
  34, 58, 22, 66, 38, 54, 26, 62, 30, 50, 22, 58, 34, 46, 26, 62, 30, 50, 26,
  58, 34, 22, 46, 30, 54, 26,
];

export default function ReverseAudioTool({
  strings: t,
  recordFirst = false,
  invert = false,
}: {
  strings: UiStrings;
  /** Challenge flow: the microphone is the main input, the file picker secondary. */
  recordFirst?: boolean;
  /** Invert wording: the deck speaks "invert" on the audio-invert page. */
  invert?: boolean;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);
  const [meta, setMeta] = useState<FileMeta | null>(null);
  const [metaDetail, setMetaDetail] = useState("");
  const [result, setResult] = useState<ReverseResult | null>(null);
  const [audioUrl, setAudioUrl] = useState("");
  const [wavUrl, setWavUrl] = useState("");
  const [exportDetail, setExportDetail] = useState("");
  const [exportBusy, setExportBusy] = useState(false);
  const [exportNote, setExportNote] = useState("");
  const [errorTitle, setErrorTitle] = useState("");
  const [errorFix, setErrorFix] = useState("");
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [rateChoice, setRateChoice] = useState<RateChoice>("keep");
  const [channelChoice, setChannelChoice] = useState<ChannelChoice>("stereo");

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const waveRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const resultRef = useRef<ReverseResult | null>(null);
  const audioUrlRef = useRef("");
  const wavUrlRef = useRef("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const scrubbingRef = useRef(false);
  const startedFileRef = useRef<File | null>(null);

  const channelsWord = useCallback(
    (count: number) => {
      if (count === 1) return t.chMono;
      if (count === 2) return t.chStereo;
      return formatMessage(t.chCount, { n: count });
    },
    [t],
  );

  const currentFraction = useCallback(() => {
    const audio = audioRef.current;
    const res = resultRef.current;
    if (!audio || !res) return 0;
    const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : res.duration;
    return duration > 0 ? Math.min(1, Math.max(0, audio.currentTime / duration)) : 0;
  }, []);

  const paintWave = useCallback(
    (fraction: number, reveal: number) => {
      const canvas = canvasRef.current;
      const res = resultRef.current;
      if (canvas && res) paintWaveCanvas(canvas, res, fraction, reveal);
    },
    [],
  );

  // Seek, paint and keep the slider's aria state in one place.
  const paintPlayback = useCallback(() => {
    const audio = audioRef.current;
    const res = resultRef.current;
    if (!audio || !res) return;
    paintWave(currentFraction(), 1);
    const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : res.duration;
    const box = waveRef.current;
    if (box) {
      box.setAttribute("aria-valuemax", String(Math.round(duration)));
      box.setAttribute("aria-valuenow", String(Math.round(audio.currentTime)));
      box.setAttribute(
        "aria-valuetext",
        formatMessage(t.timeAria, {
          position: formatDuration(audio.currentTime),
          duration: formatDuration(duration),
        }),
      );
    }
  }, [currentFraction, paintWave, t.timeAria]);

  useEffect(() => {
    if (phase !== "success") return;
    const step = () => {
      paintPlayback();
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [phase, playing, paintPlayback]);

  // The result's arrival: the bars reveal in over half a second; with
  // reduced motion the final frame paints at once.
  useEffect(() => {
    if (phase !== "success" || !result) return;
    paintWave(currentFraction(), 1);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const time = Math.min(1, (now - start) / 520);
      paintWave(currentFraction(), 0.25 + 0.75 * time);
      if (time < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, result, paintWave, currentFraction]);

  useEffect(() => {
    if (phase !== "success") return;
    const onResize = () => paintWave(currentFraction(), 1);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [phase, paintWave, currentFraction]);

  // The preview speed applies to the playing audio at once.
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.playbackRate = speed;
  }, [speed, result]);

  useEffect(
    () => () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
      if (wavUrlRef.current) URL.revokeObjectURL(wavUrlRef.current);
    },
    [],
  );

  const applyExport = useCallback(
    async (res: ReverseResult, rate: RateChoice, chans: ChannelChoice) => {
      const want48 = rate === "48";
      const wantMono = chans === "mono";
      const plain = `${khzOf(res.sampleRate)} · ${channelsWord(res.channels)}`;
      if (!want48 && !(wantMono && res.channels > 1)) {
        if (wavUrlRef.current && wavUrlRef.current !== audioUrlRef.current) URL.revokeObjectURL(wavUrlRef.current);
        wavUrlRef.current = audioUrlRef.current;
        setWavUrl(audioUrlRef.current);
        setExportDetail(plain);
        setExportNote("");
        return;
      }
      setExportBusy(true);
      setExportNote(t.reencoding);
      try {
        const wav = await reencodeWav(res.wav, { sampleRate: want48 ? 48000 : null, mono: wantMono });
        const detail = `${want48 ? "48 kHz" : khzOf(res.sampleRate)} · ${wantMono ? channelsWord(1) : channelsWord(res.channels)}`;
        if (wavUrlRef.current && wavUrlRef.current !== audioUrlRef.current) URL.revokeObjectURL(wavUrlRef.current);
        const url = URL.createObjectURL(wav);
        wavUrlRef.current = url;
        setWavUrl(url);
        setExportDetail(detail);
        setExportNote(formatMessage(t.exportUpdated, { detail }));
      } catch {
        setExportNote(t.exportFailed);
      } finally {
        setExportBusy(false);
      }
    },
    [channelsWord, t],
  );

  const processFile = useCallback(
    async (file: File, sourceFormat: string) => {
      if (startedFileRef.current === file) return;
      startedFileRef.current = file;
      reportTaskStart();
      setPlaying(false);
      setResult(null);
      setExportNote("");
      setExportBusy(false);
      setErrorTitle("");
      setErrorFix("");
      setMeta({ name: baseName(file.name), sourceFormat });
      setMetaDetail("");
      setProgress(0);
      setPhase("working");
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
      }
      try {
        if (file.size > MAX_INPUT_BYTES) {
          setErrorTitle("");
          setErrorFix(formatMessage(t.errorTooLarge, { limit: MAX_INPUT_LABEL }));
          setPhase("error");
          reportTaskError();
          return;
        }
        const res = await reverseToWav(file, (p) => setProgress(Math.round(p.fraction * 100)));
        resultRef.current = res;
        setResult(res);
        if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
        const url = URL.createObjectURL(res.wav);
        audioUrlRef.current = url;
        setAudioUrl(url);
        if (wavUrlRef.current && wavUrlRef.current !== audioUrlRef.current) URL.revokeObjectURL(wavUrlRef.current);
        wavUrlRef.current = url;
        setWavUrl(url);
        setExportDetail(`${khzOf(res.sampleRate)} · ${channelsWord(res.channels)}`);
        setMetaDetail(`${formatDuration(res.duration)} · ${channelsWord(res.channels)} · ${khzOf(res.sampleRate)}`);
        setProgress(100);
        setPhase("success");
        reportTaskComplete();
        void applyExport(res, rateChoice, channelChoice);
      } catch (caught) {
        resultRef.current = null;
        setResult(null);
        setMeta(null);
        if (caught instanceof ReverseAudioError && caught.kind === "decode") {
          setErrorTitle(t.errorDecodeTitle);
          setErrorFix(t.errorDecodeFix);
        } else if (caught instanceof ReverseAudioError && caught.kind === "too_large") {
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
    [applyExport, channelsWord, rateChoice, channelChoice, t],
  );

  // A file picked before hydration is adopted once the engine is mounted.
  useEffect(() => {
    const input = fileInputRef.current;
    if (!input?.files?.length) return;
    const file = input.files[0];
    if (file.size === 0) return;
    if (startedFileRef.current === file) return;
    void processFile(file, sourceFormatOf(file.name));
  }, [processFile]);

  const startRecording = useCallback(async () => {
    const mic = navigator.mediaDevices?.getUserMedia;
    if (!mic) {
      setPhase("error");
      setErrorTitle(t.errorMicTitle);
      setErrorFix(t.errorMicUnsupported);
      reportTaskError();
      return;
    }
    try {
      reportTaskStart();
      const stream = await mic.call(navigator.mediaDevices, { audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      recorder.addEventListener("dataavailable", (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      });
      recorder.addEventListener("stop", () => {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setRecording(false);
        if (blob.size === 0) {
          setPhase("error");
          setErrorTitle(t.errorMicTitle);
          setErrorFix(t.errorMicUnsupported);
          reportTaskError();
          return;
        }
        const clip = new File([blob], "microphone-clip", { type: blob.type });
        startedFileRef.current = null;
        void processFile(clip, "microphone clip");
      });
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      setPhase("error");
      setErrorTitle(t.errorMicTitle);
      setErrorFix(t.errorMicDenied);
      reportTaskError();
    }
  }, [processFile, t]);

  const stopRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
  }, []);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;
    if (audio.paused) {
      void audio.play().catch(() => setPlaying(false));
    } else {
      audio.pause();
    }
  }, [audioUrl]);

  const clampSeek = useCallback(() => {
    const audio = audioRef.current;
    const res = resultRef.current;
    if (!audio || !res) return;
    const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : res.duration;
    audio.currentTime = Math.min(duration - 0.03, Math.max(0, audio.currentTime));
    paintPlayback();
  }, [paintPlayback]);

  const seekFromClientX = useCallback(
    (clientX: number) => {
      const audio = audioRef.current;
      const box = waveRef.current;
      const res = resultRef.current;
      if (!audio || !box || !res) return;
      const rect = box.getBoundingClientRect();
      if (rect.width <= 0) return;
      const fraction = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : res.duration;
      audio.currentTime = fraction * duration;
      paintPlayback();
    },
    [paintPlayback],
  );

  const onWavePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      scrubbingRef.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      seekFromClientX(event.clientX);
    },
    [seekFromClientX],
  );

  const onWavePointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (scrubbingRef.current) seekFromClientX(event.clientX);
    },
    [seekFromClientX],
  );

  const onWavePointerEnd = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      if (scrubbingRef.current) {
        scrubbingRef.current = false;
        clampSeek();
      }
    },
    [clampSeek],
  );

  const onWaveKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      const audio = audioRef.current;
      const res = resultRef.current;
      if (!audio || !res) return;
      const jump = event.key === "ArrowRight" || event.key === "ArrowLeft" ? (event.key === "ArrowRight" ? 5 : -5) : 0;
      if (jump !== 0) {
        event.preventDefault();
        audio.currentTime += jump;
        clampSeek();
        return;
      }
      if (event.key === "Home") {
        event.preventDefault();
        audio.currentTime = 0;
        clampSeek();
        return;
      }
      if (event.key === "End") {
        event.preventDefault();
        audio.currentTime = res.duration - 0.05;
        clampSeek();
      }
    },
    [clampSeek],
  );

  const statusText = recording
    ? t.statusRecording
    : phase === "idle"
      ? t.statusIdle
      : phase === "working"
        ? formatMessage(invert ? t.invertStatusWorking : t.statusWorking, { name: meta?.name ?? "" })
        : phase === "error"
          ? errorFix || t.errorGenericFix
          : playing
            ? formatMessage(t.statusPlaying, { name: meta?.name ?? "" })
            : formatMessage(invert ? t.invertStatusPaused : t.statusPaused, { name: meta?.name ?? "" });

  const primaryLabel =
    phase === "working"
      ? invert
        ? t.invertPrimaryWorking
        : t.primaryWorking
      : phase === "error"
        ? t.chooseAnother
        : invert
          ? t.invertClosingCta
          : t.closingCta;
  const openPicker = useCallback(() => fileInputRef.current?.click(), []);

  return (
    <section
      id="reverse-audio"
      className="ss-tool ra-tool"
      data-capability="reverse-audio-tool"
      data-operation="tool-spec"
      data-state={phase}
      data-playing={playing ? "true" : "false"}
      aria-label={t.toolRegionLabel}
    >
      <div className="ss-tool-body" data-split="">
        <div className="ss-tool-part ra-input-col">
          {(phase === "idle" || phase === "error") && (
            <div
              className={`ss-drop ra-drop${dragOver ? " is-dragover" : ""}${phase === "error" ? " is-error" : ""}`}
              onDragOver={(event) => {
                event.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragOver(false);
                const file = event.dataTransfer.files?.[0];
                if (file) void processFile(file, sourceFormatOf(file.name));
              }}
              onClick={(event) => {
                if ((event.target as HTMLElement).closest("button, a, input, label, summary")) return;
                openPicker();
              }}
            >
              {recording ? (
                <div className="ra-recording">
                  <span className="ra-rec-dot" aria-hidden="true" />
                  <p className="ra-rec-title">{t.recordingLabel}</p>
                  <p className="ra-rec-time">{formatDuration(recordSeconds)}</p>
                  <button type="button" className="ss-primary" onClick={stopRecording}>
                    {t.recordStop}
                  </button>
                </div>
              ) : (
                <>
                  <svg className="ra-drop-icon" viewBox="0 0 88 36" aria-hidden="true" focusable="false">
                    {DROP_ICON_HEIGHTS.map((h, i) => (
                      <rect key={i} x={2 + i * 4.4} y={18 - h / 2} width={2.6} height={h} rx={1.3} />
                    ))}
                  </svg>
                  <p className="ra-drop-hint">
                    {invert ? t.invertDropTitle : recordFirst ? t.recordDropTitle : t.dropTitle}
                    <br />
                    {t.dropHint}
                  </p>
                  <div className={`ra-row-btns${recordFirst ? " is-record-first" : ""}`}>
                    {recordFirst ? (
                      <button
                        type="button"
                        className="ss-primary ra-drop-record"
                        onClick={(event) => {
                          event.stopPropagation();
                          void startRecording();
                        }}
                      >
                        {t.record}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="ss-secondary"
                        onClick={(event) => {
                          event.stopPropagation();
                          openPicker();
                        }}
                      >
                        {t.chooseFile}
                      </button>
                    )}
                    {recordFirst ? (
                      <button
                        type="button"
                        className="ss-secondary"
                        onClick={(event) => {
                          event.stopPropagation();
                          openPicker();
                        }}
                      >
                        {t.chooseFile}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="ss-secondary"
                        onClick={(event) => {
                          event.stopPropagation();
                          void startRecording();
                        }}
                      >
                        {t.record}
                      </button>
                    )}
                  </div>
                  <p className="ra-privacy">{t.privacyLine}</p>
                </>
              )}
              <input
                ref={fileInputRef}
                className="ra-file-input"
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg,.aac,.webm,.opus"
                data-tool-input="source"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void processFile(file, sourceFormatOf(file.name));
                }}
                onClick={(event) => event.stopPropagation()}
              />
            </div>
          )}
          {phase === "error" && errorFix ? (
            <div className="ra-errorbox" role="alert">
              {errorTitle ? <strong className="ra-error-title">{errorTitle}</strong> : null}
              <p className="ra-error-fix">{errorFix}</p>
            </div>
          ) : null}
          {meta && (phase === "working" || phase === "success") ? (
            <div className="ra-filechip">
              <b>{meta.name}</b>
              <span className="ra-chip-meta">{phase === "success" ? metaDetail : meta.sourceFormat}</span>
            </div>
          ) : null}
          {phase === "idle" && !recording ? <p className="ra-fmt">{t.formatsLine}</p> : null}
          {phase !== "idle" ? (
            <div className="ra-cta">
              <button
                type="button"
                className="ss-primary"
                aria-busy={phase === "working" ? "true" : undefined}
                aria-disabled={phase === "working" ? "true" : undefined}
                onClick={() => {
                  if (phase !== "working") openPicker();
                }}
              >
                {primaryLabel}
              </button>
            </div>
          ) : null}
        </div>

        <div className="ss-tool-part ra-stage" data-tool-output aria-live="polite">
          <p className="ra-statusline" data-status>
            {statusText}
          </p>
          {phase !== "success" ? (
            <figure className="ra-standby" role="img" aria-label={t.standbyWaveLabel}>
              <svg viewBox="0 0 640 190" aria-hidden="true" focusable="false">
                <g fill="#1b2830">
                  {STANDBY_HEIGHTS.map((h, i) => (
                    <rect key={`o${i}`} x={30 + i * 22} y={59 - h / 2} width="8" height={h} rx="4" />
                  ))}
                </g>
                <rect x="20" y="93" width="600" height="2.5" rx="1.25" fill="#295b54" />
                <path
                  d="M96 78 l14 16 -14 16"
                  fill="none"
                  stroke="#295b54"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <g fill="#b4186f">
                  {STANDBY_HEIGHTS.map((h, i) => (
                    <rect key={`m${i}`} x={610 - (30 + i * 22)} y={133 - h / 2} width="8" height={h} rx="4" />
                  ))}
                </g>
              </svg>
            </figure>
          ) : null}
          {phase === "working" ? (
            <div
              className="ra-progress"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
              aria-label={invert ? t.invertProgressLabel : t.progressLabel}
            >
              <div className="ra-progress-fill" style={{ width: `${progress}%` }} />
            </div>
          ) : null}
          {phase === "success" && result ? (
            <>
              <div className="ra-wavecard">
                <div
                  ref={waveRef}
                  className="ra-wave"
                  role="slider"
                  tabIndex={0}
                  aria-label={t.seekLabel}
                  aria-valuemin={0}
                  aria-valuemax={Math.round(result.duration)}
                  aria-valuenow={0}
                  aria-valuetext={formatMessage(t.timeAria, {
                    position: formatDuration(0),
                    duration: formatDuration(result.duration),
                  })}
                  onPointerDown={onWavePointerDown}
                  onPointerMove={onWavePointerMove}
                  onPointerUp={onWavePointerEnd}
                  onPointerCancel={onWavePointerEnd}
                  onKeyDown={onWaveKeyDown}
                >
                  <canvas ref={canvasRef} className="ra-wave-canvas" role="img" aria-label={t.waveLabel} />
                </div>
                <div className="ra-wave-controls">
                  <button
                    type="button"
                    className="ra-playtoggle"
                    aria-label={playing ? t.pauseLabel : t.playLabel}
                    onClick={togglePlay}
                  >
                    <span aria-hidden="true">{playing ? GLYPH_PAUSE : GLYPH_PLAY}</span>
                  </button>
                  <label className="ra-speed">
                    <span>{t.speedLabel}</span>
                    <input
                      type="range"
                      min={0.25}
                      max={2}
                      step={0.05}
                      value={speed}
                      onChange={(event) => setSpeed(Number(event.target.value))}
                      aria-valuetext={formatMessage(t.speedValue, { value: speed.toFixed(2) })}
                    />
                    <output>{formatMessage(t.speedValue, { value: speed.toFixed(2) })}</output>
                  </label>
                  <a
                    className="ss-primary ra-dl"
                    href={wavUrl || undefined}
                    download={`${meta?.name ?? (invert ? "inverted-audio" : "reversed-audio")}.wav`}
                    onClick={() => reportExport({ format: "wav" })}
                  >
                    {t.downloadWav}
                  </a>
                </div>
              </div>
              <details className="ra-more">
                <summary>{t.moreOptions}</summary>
                <div className="ra-more-grid">
                  <label>
                    <span>{t.exportRateLabel}</span>
                    <span className="ra-select-wrap">
                      <select
                        className="ra-select"
                        value={rateChoice}
                        disabled={exportBusy}
                        onChange={(event) => {
                          const v = event.target.value as RateChoice;
                          setRateChoice(v);
                          if (resultRef.current) void applyExport(resultRef.current, v, channelChoice);
                        }}
                      >
                        <option value="keep">{t.exportRateKeep}</option>
                        <option value="48">{t.exportRate48}</option>
                      </select>
                    </span>
                  </label>
                  <label>
                    <span>{t.channelsLabel}</span>
                    <span className="ra-select-wrap">
                      <select
                        className="ra-select"
                        value={channelChoice}
                        disabled={exportBusy}
                        onChange={(event) => {
                          const v = event.target.value as ChannelChoice;
                          setChannelChoice(v);
                          if (resultRef.current) void applyExport(resultRef.current, rateChoice, v);
                        }}
                      >
                        <option value="stereo">{t.channelsStereo}</option>
                        <option value="mono">{t.channelsMono}</option>
                      </select>
                    </span>
                  </label>
                </div>
                <p className="ra-more-hint">
                  {t.exportHint} {exportDetail ? `· ${exportDetail}` : ""}
                </p>
                {exportNote ? (
                  <p className="ra-more-note" role="status">
                    {exportNote}
                  </p>
                ) : null}
              </details>
            </>
          ) : null}
        </div>
      </div>
      <audio
        ref={audioRef}
        className="ra-audio"
        preload="auto"
        src={audioUrl || undefined}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          paintPlayback();
        }}
      />
    </section>
  );
}

function sourceFormatOf(name: string): string {
  const dot = name.lastIndexOf(".");
  if (dot < 0) return "audio";
  const ext = name.slice(dot + 1).toUpperCase();
  return ext.length <= 5 ? `${ext} file` : "audio";
}
