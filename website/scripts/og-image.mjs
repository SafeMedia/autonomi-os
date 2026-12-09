
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <pattern id="grid" width="64" height="64" patternUnits="userSpaceOnUse">
      <path d="M64 0H0V64" fill="none" stroke="#ffffff" stroke-opacity="0.05"/>
    </pattern>
    <radialGradient id="c" cx="0.1" cy="0.05" r="0.75">
      <stop offset="0" stop-color="#22d3ee" stop-opacity="0.22"/>
      <stop offset="1" stop-color="#22d3ee" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="m" cx="0.95" cy="1" r="0.7">
      <stop offset="0" stop-color="#f0abfc" stop-opacity="0.16"/>
      <stop offset="1" stop-color="#f0abfc" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#22d3ee"/>
      <stop offset="0.55" stop-color="#818cf8"/>
      <stop offset="1" stop-color="#f0abfc"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="#06070b"/>
  <rect width="1200" height="630" fill="url(#grid)"/>
  <rect width="1200" height="630" fill="url(#c)"/>
  <rect width="1200" height="630" fill="url(#m)"/>
  <g transform="translate(96 150) scale(4.2)">
    <path d="M16 2.5 27.7 9.25v13.5L16 29.5 4.3 22.75V9.25L16 2.5Z" fill="none" stroke="url(#g)" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M16 9.5 21.6 12.75v6.5L16 22.5l-5.6-3.25v-6.5L16 9.5Z" fill="none" stroke="#22d3ee" stroke-opacity="0.55" stroke-width="1" stroke-linejoin="round"/>
    <circle cx="16" cy="16" r="2.4" fill="#e7e9ef"/>
  </g>
  <text x="96" y="380" font-family="Helvetica Neue, Arial, sans-serif" font-size="96" font-weight="700" letter-spacing="-3" fill="#e7e9ef">Autonomi OS</text>
  <text x="100" y="446" font-family="Helvetica Neue, Arial, sans-serif" font-size="34" fill="#a7adbb">A desktop for the Autonomi network, in a browser tab.</text>
  <rect x="100" y="500" width="220" height="2" fill="url(#g)"/>
  <text x="100" y="548" font-family="Menlo, DejaVu Sans Mono, monospace" font-size="20" letter-spacing="4" fill="#6b7280">SAFEMEDIA.COM/AUTONOMI-OS</text>
</svg>`;

const png = await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
writeFileSync(join(root, "public", "og.png"), png);
console.log(`og.png: ${png.length} bytes`);
