
import generated from "./credits.json";

export type Segment = string | { text: string; href: string } | { code: string };

export type SoftwareEntry = {
  name?: string;
  href?: string;
  note?: Segment[];
  text?: Segment[];
  children?: SoftwareEntry[];
};

export type SoftwareBlock = ({ type: "item" } & SoftwareEntry) | { type: "para"; text: Segment[] };

export type SoftwareSection = { id: string; title: string; blocks: SoftwareBlock[] };

export type Work = {
  title: string;
  href?: string;
  by?: string;
  album?: string;
  licence?: string;
  licenceHref?: string;
  credit?: string;
  note?: string;
};

export type Catalog = { id: string; title: string; app: string; noun: string; items: Work[] };

export const SOFTWARE = generated.software as unknown as SoftwareSection[];
export const CATALOGS = generated.content as unknown as Catalog[];

export const BUILT_ON: Work[] = [
  {
    title: "daedalOS",
    href: "https://github.com/DustinBrett/daedalOS",
    by: "Dustin Brett",
    licence: "MIT",
    note: "Autonomi OS began as a fork of daedalOS, Dustin Brett's desktop environment for the browser, and keeps its MIT License.",
  },
  {
    title: "The Autonomi network",
    href: "https://autonomi.com",
    note: "Stores the OS's files, apps and catalogs. The OS reaches it with the Autonomi Browser SDK, listed under Core libraries below.",
  },
];

export const OS_COPYRIGHT = ["Copyright (c) 2025 Dustin Brett", "Copyright (c) 2025 Safemedia"];

export const OWN_PACKS = ["AutoMusic", "AutoTube", "Cube Racer", "DBViewer", "Penguin Glide", "Pinball", "Snake"];

export const PACKS: Work[] = [
  {
    title: "ClassiCube",
    href: "https://github.com/ClassiCube/ClassiCube",
    by: "ClassiCube 1.3.4 (web build) by UnknownShadow200 and the ClassiCube developers",
    licence: "BSD-3-Clause",
    note: "Its textures and player skin were drawn for the pack, partly from Kenney's Voxel Pack (CC0) and Daniel Hepper's font8x8 (public domain).",
  },
  {
    title: "DX-Ball",
    href: "https://habr.com/en/post/147339/",
    by: "Michael P. Welch, 1996–98; based on Megaball by Ed and Al Mackey",
    licence: "Free to pass on, not for sale (the author's words)",
    note: "A JavaScript version of the game, as daedalOS carried it.",
  },
  {
    title: "Flash Player",
    href: "https://github.com/ruffle-rs/ruffle",
    by: "Ruffle (nightly 2024-12-29) by Ruffle LLC and the Ruffle contributors",
    licence: "MIT or Apache-2.0",
  },
  {
    title: "IRC",
    href: "https://github.com/kiwiirc/kiwiirc",
    by: "Kiwi IRC 1.6.1 by the Kiwi IRC team",
    licence: "Apache-2.0",
    note: "With the Font Awesome 4.7.0 icon font.",
  },
  {
    title: "Monaco Editor",
    href: "https://github.com/microsoft/monaco-editor",
    by: "Monaco Editor 0.32.1 by Microsoft",
    licence: "MIT",
  },
  {
    title: "Paint",
    href: "https://github.com/1j01/jspaint",
    by: "JS Paint by Isaiah Odhner",
    licence: "MIT",
    note: "Its pictures were made for the pack from Lucide (ISC) and Microsoft's Fluent Emoji (MIT).",
  },
  {
    title: "Sandspiel",
    href: "https://github.com/MaxBittker/sandspiel",
    by: "Max Bittker",
    licence: "MIT",
  },
  {
    title: "SuperTux",
    href: "https://github.com/SuperTux/supertux",
    by: "SuperTux 0.7.0 by the SuperTux team, built for the web from supertux-wasm",
    licence: "GPL-3.0-or-later",
    note: "The game's artists and musicians are named in its own credits, inside the pack.",
  },
  {
    title: "TIC-80",
    href: "https://github.com/nesbox/TIC-80",
    by: "TIC-80 1.1.2837 by Vadim Grigoruk (nesbox) and its contributors",
    licence: "MIT",
  },
  {
    title: "TinyMCE",
    href: "https://github.com/tinymce/tinymce",
    by: "TinyMCE 6.7.0 by Tiny Technologies",
    licence: "MIT",
    note: "With DOMPurify (Apache-2.0 or MPL-2.0).",
  },
  {
    title: "Vim",
    href: "https://github.com/coolwanglu/vim.js",
    by: "vim.js, Lu Wang's port of Vim 7.4 by Bram Moolenaar and others",
    licence: "Vim licence; vim.js's own code MIT",
  },
];

export const MODELS: Work[] = [
  {
    title: "Qwen3 1.7B",
    href: "https://huggingface.co/Qwen/Qwen3-1.7B",
    by: "The Qwen team, Alibaba Cloud",
    licence: "Apache-2.0",
    note: "MLC's 4-bit build for the browser (Qwen3-1.7B-q4f16_1-MLC), run by WebLLM.",
  },
  {
    title: "Qwen3 4B",
    href: "https://huggingface.co/Qwen/Qwen3-4B",
    by: "The Qwen team, Alibaba Cloud",
    licence: "Apache-2.0",
    note: "MLC's 4-bit build for the browser (Qwen3-4B-q4f16_1-MLC), run by WebLLM.",
  },
];

export const SITE: Work[] = [
  { title: "Next.js", href: "https://nextjs.org", by: "Vercel", licence: "MIT" },
  { title: "React", href: "https://react.dev", by: "Meta", licence: "MIT" },
  {
    title: "Space Grotesk",
    href: "https://github.com/floriankarsten/space-grotesk",
    by: "Florian Karsten",
    licence: "OFL-1.1",
    note: "The headings' typeface.",
  },
  { title: "Inter", href: "https://rsms.me/inter/", by: "Rasmus Andersson", licence: "OFL-1.1", note: "The text's typeface." },
  {
    title: "JetBrains Mono",
    href: "https://www.jetbrains.com/lp/mono/",
    by: "JetBrains",
    licence: "OFL-1.1",
    note: "The labels' and code's typeface.",
  },
  {
    title: "Caddy",
    href: "https://caddyserver.com",
    by: "The Caddy authors",
    licence: "Apache-2.0",
    note: "Serves this site and the OS, with their certificates.",
  },
];
