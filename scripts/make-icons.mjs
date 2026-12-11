// Draws Spotter's app icons in the notebook style and renders them to PNG: `node scripts/make-icons.mjs`
// Uses sharp (installed with Next) to rasterise the SVG. Writes public/icons/*.png and icon.svg.
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const PAPER = "#f8f9f4";
const INK = "#22305a";
const RED = "#e0432c";
const DOT = "#c9cfdc";

/** full: paper to the edges (maskable / apple); otherwise a paper card with a wobbly ink outline. */
function svg(full) {
  const dots = [];
  for (let y = 24; y < 512; y += 40) for (let x = 24; x < 512; x += 40) dots.push(`<circle cx="${x}" cy="${y}" r="3.2"/>`);
  // Maskable icons keep the mark inside the centre 80% safe zone.
  const scale = full ? 0.78 : 0.86;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <filter id="rough" x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="2" seed="3"/>
      <feDisplacementMap in="SourceGraphic" scale="9"/>
    </filter>
    <clipPath id="card"><rect x="${full ? 0 : 22}" y="${full ? 0 : 22}" width="${full ? 512 : 468}" height="${full ? 512 : 468}" rx="${full ? 0 : 96}"/></clipPath>
  </defs>
  <g clip-path="url(#card)">
    <rect width="512" height="512" fill="${PAPER}"/>
    <g fill="${DOT}">${dots.join("")}</g>
  </g>
  ${full ? "" : `<rect x="26" y="26" width="460" height="460" rx="94" fill="none" stroke="${INK}" stroke-width="12" filter="url(#rough)"/>`}
  <g transform="translate(256 262) scale(${scale}) translate(-256 -256)">
    <g transform="rotate(-5 256 256)">
      <rect x="96" y="96" width="320" height="320" rx="64" fill="${INK}" filter="url(#rough)"/>
      <g fill="none" stroke="${PAPER}" stroke-width="30" stroke-linecap="round" stroke-linejoin="round" transform="translate(256 256) scale(9.2) translate(-12 -12)" filter="url(#rough)">
        <path d="M6.5 6.5v11M3.5 9v6M17.5 6.5v11M20.5 9v6M6.5 12h11" stroke-width="2.9"/>
      </g>
    </g>
    <path d="M306 384c22 8 36 30 52 62 4 7 9 7 13 0 30-64 62-110 108-150" fill="none" stroke="${RED}" stroke-width="30" stroke-linecap="round" stroke-linejoin="round" filter="url(#rough)"/>
  </g>
</svg>`;
}

const out = new URL("../public/icons/", import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL("icon.svg", out), svg(false));
const jobs = [
  ["icon-192.png", false, 192],
  ["icon-512.png", false, 512],
  ["maskable-512.png", true, 512],
  ["apple-touch-icon.png", true, 180],
  ["favicon-32.png", false, 32],
];
for (const [name, full, size] of jobs) {
  await sharp(Buffer.from(svg(full)), { density: 72 * (size / 512) * 2 }).resize(size, size).png().toFile(new URL(name, out).pathname);
}
console.log("icons:", jobs.map((j) => j[0]).join(", "));
