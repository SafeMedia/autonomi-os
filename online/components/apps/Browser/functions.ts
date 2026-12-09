import { basename } from "path";


export const SRCDOC_SANDBOX = "allow-scripts allow-forms allow-modals";

export const OFFLINE_DOCUMENT_CSP = [
  "default-src blob: data:",
  "script-src blob: data: 'unsafe-inline' 'unsafe-eval'",
  "style-src blob: data: 'unsafe-inline'",
  "form-action 'none'",
  "base-uri 'none'",
].join("; ");

export const OFFLINE_WRAPPER_CSP = `${OFFLINE_DOCUMENT_CSP}; frame-src 'none'`;

export const INDEX_LINK_MESSAGE = "autonomi-os-browser-link";

export const NEW_TAB_FEATURES = "noopener,noreferrer";

const WEB_PROTOCOLS = new Set(["http:", "https:"]);

export const webPageAddress = (address: string): string | undefined => {
  try {
    const url = new URL(address);

    return WEB_PROTOCOLS.has(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
};

export const openInNewTab = (address: string): void => {
  const webAddress = webPageAddress(address);

  if (webAddress) window.open(webAddress, "_blank", NEW_TAB_FEATURES);
};

export const NEW_TAB_BAR_CLOSED_KEY = "autonomi-os-browser-new-tab-bar-closed";

export const MAX_NEW_TAB_BAR_CLOSED = 200;

export const closedNewTabBarHosts = (): string[] => {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(NEW_TAB_BAR_CLOSED_KEY) ?? "[]"
    );

    return Array.isArray(value)
      ? value
          .filter((host): host is string => typeof host === "string")
          .slice(-MAX_NEW_TAB_BAR_CLOSED)
      : [];
  } catch {
    return [];
  }
};

export const isNewTabBarClosed = (host: string): boolean =>
  closedNewTabBarHosts().includes(host);

export const keepNewTabBarClosed = (host: string): void => {
  try {
    localStorage.setItem(
      NEW_TAB_BAR_CLOSED_KEY,
      JSON.stringify(
        [
          ...closedNewTabBarHosts().filter((closed) => closed !== host),
          host,
        ].slice(-MAX_NEW_TAB_BAR_CLOSED)
      )
    );
  } catch {
    // empty
  }
};

const MAX_LINK_LENGTH = 4096;
const MAX_TITLE_LENGTH = 200;

export const parseIndexLinkMessage = (data: unknown): string | undefined => {
  if (typeof data !== "object" || data === null) return undefined;

  const { href, type } = data as Record<string, unknown>;

  if (type !== INDEX_LINK_MESSAGE || typeof href !== "string") {
    return undefined;
  }

  return href.length > 0 && href.length <= MAX_LINK_LENGTH ? href : undefined;
};

const toInlineJson = (value: string): string =>
  JSON.stringify(value)
    .replace(/</g, String.raw`\u003c`)
    .replace(/>/g, String.raw`\u003e`)
    .replace(/\u2028/g, String.raw`\u2028`)
    .replace(/\u2029/g, String.raw`\u2029`);

export const indexLinkScript = (targetOrigin: string): string =>
  `<script>(function(){var target=${toInlineJson(
    targetOrigin
  )};document.addEventListener("click",function(event){var node=event.target;var link=node&&node.nodeType===1?node.closest("a[href]"):null;if(!link)return;event.preventDefault();window.parent.postMessage({href:link.getAttribute("href"),type:${toInlineJson(
    INDEX_LINK_MESSAGE
  )}},target);});})();</script>`;

const escapeAttribute = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const cspMeta = (policy: string): string =>
  `<meta http-equiv="Content-Security-Policy" content="${escapeAttribute(policy)}">`;

export const offlineSrcDoc = (html: string): string =>
  [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    cspMeta(OFFLINE_WRAPPER_CSP),
    "<style>html,body{height:100%;margin:0;overflow:hidden}iframe{border:0;display:block;height:100%;width:100%}</style>",
    "</head>",
    "<body>",
    `<iframe referrerpolicy="no-referrer" sandbox="${SRCDOC_SANDBOX}" srcdoc="${escapeAttribute(
      `${cspMeta(OFFLINE_DOCUMENT_CSP)}${html}`
    )}" title="Page"></iframe>`,
    "</body>",
    "</html>",
  ].join("");

export const localDocumentTitle = (html: string, path: string): string => {
  let title = "";

  try {
    title = new DOMParser().parseFromString(html, "text/html").title;
  } catch {
    // empty
  }

  title = title.replace(/\s+/g, " ").trim().slice(0, MAX_TITLE_LENGTH);

  return title || basename(path);
};
