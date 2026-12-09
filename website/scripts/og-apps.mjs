
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const OS = join(root, "..", "online");

const APPS = [
  { file: "og-autotube.png", icon: "packs/autotube/icon.webp", name: "AutoTube", what: "A video shared from the Autonomi network." },
  { file: "og-automusic.png", icon: "packs/automusic/icon.webp", name: "AutoMusic", what: "Music shared from the Autonomi network." },
  { file: "og-flash.png", icon: "public/System/Icons/144x144/ruffle.png", name: "Flash Player", what: "A Flash game or movie from the Autonomi network." },
  { file: "og-browser.png", icon: "public/System/Icons/144x144/autonomi_browser.png", name: "Autonomi Browser", what: "A page on the Autonomi network." },
  { file: "og-pdf.png", icon: "public/System/Icons/144x144/pdf.png", name: "PDF viewer", what: "A PDF or a reading list from the Autonomi network." },
  { file: "og-emulator.png", icon: "public/System/Icons/144x144/emulator.png", name: "Emulator", what: "Games shared from the Autonomi network." },
  { file: "og-v86.png", icon: "public/System/Icons/144x144/v86.png", name: "Virtual x86", what: "Operating systems shared from the Autonomi network." },
  { file: "og-boxedwine.png", icon: "public/System/Icons/144x144/boxedwine.png", name: "BoxedWine", what: "Windows programs shared from the Autonomi network." },
  { file: "og-appstore.png", icon: "public/System/Icons/144x144/wapm.png", name: "App Store", what: "Apps shared from the Autonomi network." },
  { file: "og-upload.png", icon: "public/System/Icons/144x144/autonomi_add_file.png", name: "Add files to Autonomi", size: 80, what: "Put files on the Autonomi network, public or private." },
  { file: "og-download.png", icon: "public/System/Icons/144x144/autonomi_download.png", name: "Download from Autonomi", size: 72, what: "A file shared from the Autonomi network." },
];

const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

for (const { file, icon, name, size = 96, what } of APPS) {
  const png = await sharp(readFileSync(join(OS, icon))).resize(168, 168, { fit: "contain", background: { alpha: 0, b: 0, g: 0, r: 0 } }).png().toBuffer();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630" viewBox="0 0 1200 630">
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
  <image x="96" y="104" width="168" height="168" xlink:href="data:image/png;base64,${png.toString("base64")}"/>
  <text x="96" y="380" font-family="Helvetica Neue, Arial, sans-serif" font-size="${size}" font-weight="700" letter-spacing="-3" fill="#e7e9ef">${escape(name)}</text>
  <text x="100" y="446" font-family="Helvetica Neue, Arial, sans-serif" font-size="34" fill="#a7adbb">${escape(what)}</text>
  <rect x="100" y="500" width="220" height="2" fill="url(#g)"/>
  <text x="100" y="548" font-family="Menlo, DejaVu Sans Mono, monospace" font-size="20" letter-spacing="4" fill="#6b7280">OPENS IN AUTONOMI OS · SAFEMEDIA.COM</text>
</svg>`;
  const out = await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
  writeFileSync(join(process.env.OG_OUT || join(root, "public"), file), out);
  console.log(`${file}: ${out.length} bytes`);
}
