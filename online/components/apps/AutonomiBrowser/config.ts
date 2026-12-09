import {
  type BuiltInUrl,
  SITE_MAKER_ICON,
  SITE_MAKER_TITLE,
  SITE_MAKER_URL,
} from "components/apps/AutonomiBrowser/builtInPages";

export const MAX_FILE_BYTES = 8 * 1024 ** 2;
export const MAX_PAGE_IMAGES = 20;
export const IMAGE_DOWNLOADS_AT_ONCE = 3;
export const FILE_TIMEOUT_MS = 3 * 60_000;
export const MAX_TITLE_LENGTH = 100;
export const MAX_KEPT_PAGES = 24;
export const MAX_KEPT_BYTES = 64 * 1024 ** 2;

type Example = {
  address: string;
  description: string;
  icon: string;
  name: string;
};

export const EXAMPLES: Example[] = [
  {
    address: "52af8a181c6171f8e12896ca734cdf60839c3b324dfbeadf857226dfc7cb453b",
    description: "a short Markdown page",
    icon: "/System/Icons/marked.webp",
    name: "Welcome.md",
  },
  {
    address: "711c7e20006ff3e0ac6c1f3063286a0c1a3e4c409642e8c526173fa60bb7078a",
    description: "a photo",
    icon: "/System/Icons/photo.webp",
    name: "lucky.jpg",
  },
  {
    address: "41852ea4bc68193565974e39552ce3ac1b32edddc7e9695910eaff1fbc34645c",
    description: "a video of 55 MB, which plays here as it streams",
    icon: "/System/Icons/vlc.webp",
    name: "Data That Encrypts Itself (with LEGO)",
  },
  {
    address: "a498aa8b3c89e98a80edd85a4609fbf870a12dabca68225e8908f0d1c16d22f8",
    description:
      "an example website of seven pages that shows what a page can do",
    icon: "/System/Icons/autonomi_browser.webp",
    name: "Lighthouse",
  },
];

type BuiltInBookmark = {
  description: string;
  icon: string;
  name: string;
  url: BuiltInUrl;
};

export const BUILT_IN_BOOKMARKS: BuiltInBookmark[] = [
  {
    description: "design a website, page by page, and publish it on Autonomi",
    icon: SITE_MAKER_ICON,
    name: SITE_MAKER_TITLE,
    url: SITE_MAKER_URL,
  },
];
