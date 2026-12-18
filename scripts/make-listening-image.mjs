// Draws public/images/reversed-listening.png — the deck's result state as a
// static picture (mirrored waveform, play state, Save WAV) in the site's own
// palette. Run: node scripts/make-listening-image.mjs
import sharp from "sharp";

const W = 1000;
const H = 620;
const bars = Array.from({ length: 46 }, (_, i) => {
  const height = Math.min(
    110,
    16 + Math.abs(Math.sin(i * 0.55) * 44 + Math.sin(i * 0.21) * 27 + Math.sin(i * 1.3) * 13),
  );
  return { x: 44 + i * 20, height };
});
const sweepX = 44 + Math.round(0.32 * 45 * 20);

const barRects = bars
  .map(
    (b, i) =>
      `<rect x="${b.x}" y="${300 - b.height}" width="12" height="${b.height}" rx="4" fill="#f5c518" opacity="${i < 15 ? 0.45 : 0.95}"/>` +
      `<rect x="${b.x}" y="300" width="12" height="${b.height}" rx="4" fill="#f5c518" opacity="0.22"/>`,
  )
  .join("");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" rx="28" fill="#f6f8fa"/>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="27" fill="none" stroke="#e3e8ee" stroke-width="2"/>
  <rect x="44" y="44" width="330" height="56" rx="28" fill="#ffffff" stroke="#e3e8ee" stroke-width="2"/>
  <text x="72" y="80" font-family="sans-serif" font-size="22" fill="#16202b">summer-vibes.mp3</text>
  <circle cx="352" cy="72" r="9" fill="#2f9e44"/>
  ${barRects}
  <line x1="24" y1="300" x2="${W - 24}" y2="300" stroke="#d6dde5" stroke-width="2"/>
  <line x1="${sweepX}" y1="170" x2="${sweepX}" y2="430" stroke="#16202b" stroke-width="4" stroke-linecap="round"/>
  <rect x="44" y="486" width="250" height="72" rx="36" fill="#16202b"/>
  <text x="169" y="530" font-family="sans-serif" font-size="24" font-weight="700" fill="#ffffff" text-anchor="middle">&#9654; Play reversed</text>
  <rect x="318" y="486" width="110" height="72" rx="36" fill="#ffffff" stroke="#e3e8ee" stroke-width="2"/>
  <text x="373" y="530" font-family="sans-serif" font-size="24" font-weight="600" fill="#16202b" text-anchor="middle">1&#215;</text>
  <rect x="452" y="486" width="220" height="72" rx="36" fill="#f5c518"/>
  <text x="562" y="530" font-family="sans-serif" font-size="24" font-weight="700" fill="#10151d" text-anchor="middle">Save WAV</text>
  <text x="956" y="530" font-family="sans-serif" font-size="20" fill="#6b7684" text-anchor="end">stays on your device</text>
</svg>`;

await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile("public/images/reversed-listening.png");
console.log("wrote public/images/reversed-listening.png");
