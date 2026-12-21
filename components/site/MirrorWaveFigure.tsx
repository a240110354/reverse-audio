// The home page's one drawn picture: a mirrored waveform — the reversed
// swell the "what it's for" section describes — playing right to left, with
// the sweep line where playback sits. Drawn in code from the deck's own
// visual language; deterministic, so server and client render it alike.

import { uiStringsFor } from "@/lib/ui-strings";

const BAR_COUNT = 56;

export function MirrorWaveFigure({ language }: { language: string }) {
  const t = uiStringsFor(language);
  const bars = Array.from({ length: BAR_COUNT }, (_, i) => {
    const height = Math.min(
      52,
      7 + Math.abs(Math.sin(i * 0.55) * 21 + Math.sin(i * 0.21) * 13 + Math.sin(i * 1.3) * 6),
    );
    return { x: 4 + i * 10, height };
  });
  const sweepX = 4 + Math.round(0.32 * (BAR_COUNT - 1) * 10);
  return (
    <figure className="mirror-figure">
      <img
        src="/images/reversed-listening.png"
        alt="Two friends laughing at a reversed voice recording playing on a phone, the phone screen showing a mirrored yellow waveform"
        width={1000}
        height={750}
        loading="lazy"
      />
      <svg viewBox="0 0 560 120" role="img" aria-label={t.figureAlt} focusable="false">
        {bars.map((bar) => (
          <g key={bar.x}>
            <rect x={bar.x} y={60 - bar.height} width={6} height={bar.height} rx={2} className="mirror-bar" />
            <rect x={bar.x} y={60} width={6} height={bar.height} rx={2} className="mirror-bar mirror-bar-dim" />
          </g>
        ))}
        <line x1={0} y1={60} x2={560} y2={60} className="mirror-axis" />
        <line x1={sweepX} y1={8} x2={sweepX} y2={112} className="mirror-sweep" />
      </svg>
      <figcaption>{t.figureCaption}</figcaption>
    </figure>
  );
}
