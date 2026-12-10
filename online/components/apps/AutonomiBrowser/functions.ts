import { displayText } from "components/apps/AppStore/functions";
import {
  type BuiltInUrl,
  isBuiltInUrl,
} from "components/apps/AutonomiBrowser/builtInPages";
import {
  MAX_FILE_BYTES,
  MAX_PAGE_IMAGES,
  MAX_TITLE_LENGTH,
} from "components/apps/AutonomiBrowser/config";
import {
  DOCUMENT_URI_PATTERN,
  type MarkdownRenderOptions,
  renderMarkdown,
} from "components/apps/Marked/functions";
import {
  CANNOT_PLAY_STREAM_TEXT,
  startingText,
  STREAM_STOPPED_TEXT,
} from "components/apps/VideoPlayer/functions";
import {
  autonomiAddressOf,
  isAutonomiScheme,
  isManifestLink,
  shortAddress,
} from "utils/apps/autonomiLinks";
import {
  type AutonomiMediaKind,
  type AutonomiVideoProgress,
} from "utils/apps/autonomiMedia";
import { isAutonomiDownloadError } from "utils/apps/autonomiSource";
import { getFormattedSize } from "utils/functions";
import {
  headFormat,
  MEDIA_SIGNATURE_BYTES,
  type MediaSignature,
} from "utils/mediaSignature";


export type PageLink =
  | { address: string; kind: "autonomi"; name?: string }
  | { fragment: string; kind: "fragment" }
  | { kind: "invalid" }
  | { kind: "outside" }
  | { kind: "web"; url: string };

export type BuiltInLink = { kind: "builtIn"; name?: string; url: BuiltInUrl };

export type FollowedLink = BuiltInLink | PageLink;

export type FileKind =
  | { format: MediaSignature; kind: "image" }
  | { format: MediaSignature; kind: "media" }
  | { format?: MediaSignature; kind: "other" }
  | { kind: "text"; text: string };

export type RenderedPage = {
  autonomiImages: string[];
  blocked: number;
  html: string;
  title: string;
};

export type BrowserProgress = AutonomiVideoProgress;

export const AUTONOMI_IMAGE_ATTRIBUTE = "data-autonomi-src";
const NAMED_PROPS_PREFIX = "user-content-";

const LANGUAGE_CLASS = /^language-[\w+-]{1,40}$/;
const INLINE_IMAGE = /^data:image\//i;
const UNKNOWN_FILE = "a file of a kind this browser does not know";
const MAX_SHOWN_HREF = 200;

const SHOWN_IMAGE_TYPES = new Set([
  "image/avif",
  "image/bmp",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const SVG_FORMAT: MediaSignature = {
  browserType: "image/svg+xml",
  decoder: false,
  description: "an SVG image",
  ext: ".svg",
  kind: "image",
  mime: "image/svg+xml",
};

export const isObjectUrlType = (type: string): boolean =>
  SHOWN_IMAGE_TYPES.has(type);

export const svgDataUrl = (bytes: Uint8Array): string =>
  `data:${SVG_FORMAT.browserType};base64,${Buffer.from(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength
  ).toString("base64")}`;

const PAGE_FORBIDDEN_TAGS = [
  "area",
  "audio",
  "button",
  "datalist",
  "map",
  "math",
  "optgroup",
  "option",
  "picture",
  "select",
  "source",
  "svg",
  "template",
  "textarea",
  "track",
  "video",
];

const LOADING_ATTRIBUTES = [
  "action",
  "background",
  "data",
  "dynsrc",
  "formaction",
  "imagesizes",
  "imagesrcset",
  "longdesc",
  "lowsrc",
  "ping",
  "poster",
  "sizes",
  "srcset",
  "usemap",
  "xlink:href",
];

const PROLOGUE: [string, string][] = [
  ["<?", "?>"],
  ["<!--", "-->"],
  ["<!", ">"],
];

export {
  BOOKMARKS_TITLE,
  BOOKMARKS_URL,
} from "components/apps/AutonomiBrowser/builtInPages";

export { shortAddress } from "utils/apps/autonomiLinks";

export { headFormat } from "utils/mediaSignature";

export const sentenceCase = (text: string): string =>
  `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

export const describeFile = (format?: MediaSignature): string =>
  format?.description ?? UNKNOWN_FILE;

export const saveName = (address: string, format?: MediaSignature): string =>
  `${address}${format?.ext ?? ".bin"}`;

export const PRIVATE_FILE_TEXT = "Private file";

export const privateFileText = (name: string): string =>
  `${PRIVATE_FILE_TEXT}: ${name}`;

const decodeFragment = (fragment: string): string => {
  try {
    return decodeURIComponent(fragment);
  } catch {
    return fragment;
  }
};

export const classifyLink = (href: string): PageLink => {
  const address = autonomiAddressOf(href);

  if (address) return { address, kind: "autonomi" };
  if (isAutonomiScheme(href)) return { kind: "invalid" };

  const trimmed = href.trim();

  if (trimmed.startsWith("#")) {
    return { fragment: decodeFragment(trimmed.slice(1)), kind: "fragment" };
  }

  try {
    const url = new URL(trimmed);

    if (url.protocol === "https:") return { kind: "web", url: url.href };
  } catch {
    // empty
  }

  return { kind: "outside" };
};

export const classifyOwnLink = (href: string): FollowedLink => {
  const trimmed = href.trim();

  return isBuiltInUrl(trimmed)
    ? { kind: "builtIn", url: trimmed }
    : classifyLink(href);
};

export const historyKey = (url: string): string =>
  autonomiAddressOf(url) ?? url;

export const barText = (url: string): string =>
  autonomiAddressOf(url) ??
  (isBuiltInUrl(url) || isManifestLink(url) ? "" : url);

export const LINKED_FILE_NAME = "Linked file";

export const isCatalogPath = (url: string): boolean =>
  url.startsWith("/") && url.toLowerCase().endsWith(".json");

export const headingSlug = (text: string): string =>
  text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
    .replace(/ /g, "-");

export const fragmentTarget = (
  page: ParentNode,
  fragment: string
): Element | undefined => {
  if (!fragment) return undefined;

  const names = new Set([fragment, `${NAMED_PROPS_PREFIX}${fragment}`]);
  const named = [...page.querySelectorAll("[id], [name]")].find(
    (element) =>
      names.has(element.id) || names.has(element.getAttribute("name") ?? "")
  );

  if (named) return named;

  const slug = fragment.toLowerCase();

  return [...page.querySelectorAll("h1, h2, h3, h4, h5, h6")].find(
    (heading) => headingSlug(heading.textContent ?? "") === slug
  );
};

const TOP_FRAGMENTS = new Set(["", "top"]);

export const scrollToFragment = (page: HTMLElement, fragment: string): void => {
  const target = fragmentTarget(page, fragment);

  if (target) {
    target.scrollIntoView();
  } else if (TOP_FRAGMENTS.has(fragment.toLowerCase())) {
    // eslint-disable-next-line no-param-reassign
    page.scrollTop = 0;
  }
};

export const AUTONOMI_BROWSER_NOTICE_TITLE = "Autonomi Browser";

const afterPrologue = (text: string): string => {
  const rest = text.trimStart();
  const part = PROLOGUE.find(([start]) => rest.startsWith(start));

  if (!part) return rest;

  const [start, end] = part;
  const endsAt = rest.indexOf(end, start.length);

  return endsAt === -1 ? "" : afterPrologue(rest.slice(endsAt + end.length));
};

export const isSvgText = (text: string): boolean =>
  /^<svg[\s/>]/.test(afterPrologue(text.slice(0, MEDIA_SIGNATURE_BYTES)));

export const isPlayable = (format?: MediaSignature): boolean =>
  (format?.kind === "audio" || format?.kind === "video") && !format.decoder;

const kindOfFormat = (format: MediaSignature): FileKind => {
  if (isPlayable(format)) return { format, kind: "media" };

  return format.kind === "image" && SHOWN_IMAGE_TYPES.has(format.mime)
    ? { format, kind: "image" }
    : { format, kind: "other" };
};

export const fileKindOf = (bytes: Uint8Array): FileKind => {
  const format = headFormat(bytes);

  if (format) return kindOfFormat(format);
  if (bytes.subarray(0, MEDIA_SIGNATURE_BYTES).includes(0)) {
    return { kind: "other" };
  }

  let text: string;

  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { kind: "other" };
  }

  return isSvgText(text)
    ? { format: SVG_FORMAT, kind: "image" }
    : { kind: "text", text };
};

const isHttps = (url: string): boolean => {
  try {
    return new URL(url.trim()).protocol === "https:";
  } catch {
    return false;
  }
};

type PageScan = { autonomiImages: string[] };

const keepImage = (image: Element, scan: PageScan): void => {
  const src = image.getAttribute("src") ?? "";
  const address = autonomiAddressOf(src);

  image.removeAttribute("crossorigin");

  if (address) {
    image.removeAttribute("src");

    if (
      scan.autonomiImages.includes(address) ||
      scan.autonomiImages.length < MAX_PAGE_IMAGES
    ) {
      if (!scan.autonomiImages.includes(address)) {
        scan.autonomiImages.push(address);
      }

      image.setAttribute(AUTONOMI_IMAGE_ATTRIBUTE, address);
    } else {
      image.setAttribute(
        "title",
        `Not shown: a page shows at most ${MAX_PAGE_IMAGES} pictures from the Autonomi network`
      );
    }
  } else if (isHttps(src)) {
    image.setAttribute("referrerpolicy", "no-referrer");
  } else if (!INLINE_IMAGE.test(src)) {
    image.removeAttribute("src");
  }
};

const keepLink = (link: Element, ownPage: boolean): void => {
  const href = link.getAttribute("href");

  link.removeAttribute("download");
  link.removeAttribute("target");

  if (href === null) return;

  const { kind } = ownPage ? classifyOwnLink(href) : classifyLink(href);
  const shown = displayText(href, MAX_SHOWN_HREF);

  if (kind === "web") {
    link.setAttribute("rel", "noopener noreferrer");
    link.setAttribute("target", "_blank");
  } else if (kind === "outside" || kind === "invalid") {
    link.removeAttribute("href");
    link.setAttribute("aria-disabled", "true");
    link.setAttribute(
      "title",
      kind === "invalid"
        ? `This link has no valid Autonomi address: ${shown}`
        : `This link leads outside Autonomi: ${shown}`
    );
  }
};

const pageElementHook =
  (
    scan: PageScan,
    ownPage: boolean
  ): NonNullable<MarkdownRenderOptions["onElement"]> =>
  (node) => {
    const tag = node.nodeName.toLowerCase();
    const classes =
      tag === "code"
        ? (node.getAttribute("class") ?? "")
            .split(/\s+/)
            .filter((name) => LANGUAGE_CLASS.test(name))
            .join(" ")
        : "";

    LOADING_ATTRIBUTES.forEach((name) => node.removeAttribute(name));
    if (tag !== "img") node.removeAttribute("src");
    if (tag !== "a") node.removeAttribute("href");

    if (classes) node.setAttribute("class", classes);
    else node.removeAttribute("class");

    if (tag === "img") {
      keepImage(node, scan);
    } else if (tag === "a") {
      keepLink(node, ownPage);
    } else if (tag === "input") {
      node.setAttribute("disabled", "");
    }
  };

const PAGE_URI_PATTERN = new RegExp(
  `^about:|${DOCUMENT_URI_PATTERN.source}`,
  DOCUMENT_URI_PATTERN.flags
);

const PAGE_HTML_CONFIG: NonNullable<MarkdownRenderOptions["config"]> = {
  ALLOW_DATA_ATTR: false,
  ALLOWED_URI_REGEXP: PAGE_URI_PATTERN,
  FORBID_TAGS: PAGE_FORBIDDEN_TAGS,
  SANITIZE_NAMED_PROPS: true,
};

const firstHeading = (html: string): string => {
  const template = document.createElement("template");

  template.innerHTML = html;

  const heading = template.content.querySelector("h1, h2, h3, h4, h5, h6");

  return displayText(
    (heading?.textContent ?? "").replace(/\s+/g, " "),
    MAX_TITLE_LENGTH
  );
};

export const linkName = (text: null | string): string | undefined =>
  displayText((text ?? "").replace(/\s+/g, " "), MAX_TITLE_LENGTH) || undefined;

export const renderPage = (
  markdown: string,
  allowOnline = false,
  ownPage = false
): RenderedPage => {
  const scan: PageScan = { autonomiImages: [] };
  const { blocked, html } = renderMarkdown(markdown, !allowOnline, {
    config: PAGE_HTML_CONFIG,
    onElement: pageElementHook(scan, ownPage),
  });

  return {
    autonomiImages: scan.autonomiImages,
    blocked,
    html,
    title: firstHeading(html),
  };
};

export const onlineImagesText = (blocked: number): string =>
  blocked === 1
    ? "1 online picture is blocked: loading it tells its website that you opened this page."
    : `${blocked} online pictures are blocked: loading them tells their websites that you opened this page.`;

const PROGRESS_TEXT: Record<
  Exclude<BrowserProgress["phase"], "downloading" | "starting">,
  string
> = {
  checking: "Checking the file at that address…",
  connecting: "Connecting to the Autonomi network…",
  locating: "Finding the file on the Autonomi network…",
};

const downloadedName = (kind?: AutonomiMediaKind): string => {
  if (kind === undefined) return "file";

  return kind === "audio" ? "sound" : "video";
};

export const progressText = (progress: BrowserProgress): string => {
  if (progress.phase === "starting") return startingText(progress.kind);
  if (progress.phase === "downloading") {
    return `Downloading the ${downloadedName(progress.kind)} from the Autonomi network: ${getFormattedSize(
      progress.loaded
    )} of ${getFormattedSize(progress.total)}`;
  }

  return PROGRESS_TEXT[progress.phase];
};

export const failureText = (error: unknown): string => {
  const message = error instanceof Error ? error.message : "";

  return isAutonomiDownloadError(error)
    ? `${message}.`
    : `The file at that address could not be opened: ${message || "unknown error"}.`;
};

export const LASTING_NOTE_TEXT =
  "Lasting address: this is its newest version, ";

export const LASTING_UNREAD_TEXT = "The lasting address could not be read.";

export const lastingFailureText = (target: string, reason: string): string =>
  `The lasting address leads to ${shortAddress(target)}. ${reason}`;

export const lastingReadFailureText = (error: unknown): string => {
  const message = error instanceof Error ? error.message.trim() : "";

  if (!message) return LASTING_UNREAD_TEXT;

  return /[!.?…]$/.test(message) ? message : `${message}.`;
};

export const playbackFailureText = (
  streamed: boolean,
  code?: number
): string =>
  streamed && code === MediaError.MEDIA_ERR_NETWORK
    ? STREAM_STOPPED_TEXT
    : CANNOT_PLAY_STREAM_TEXT;

export const unloadMedia = (element: HTMLMediaElement): void => {
  element.removeAttribute("src");
  element.load();
};

export const decoderText = (format: MediaSignature): string =>
  `This browser cannot play ${format.description} here; the Video Player can.`;

export const tooLargeText = (size?: number): string =>
  `It is ${size === undefined ? "larger than" : `${getFormattedSize(size)}, more than`} the ${MAX_FILE_BYTES / 1024 ** 2} MB this browser downloads.`;
