import { type LinkHandler } from "hooks/useLinkHandler";
import {
  autonomiAddressOf,
  autonomiLink,
  isAutonomiScheme,
} from "utils/apps/autonomiLinks";
import { DOCUMENT_HTML_CONFIG } from "utils/previewHtml";


export type MarkedOptions = {
  breaks?: boolean;
  headerIds?: boolean;
  mangle?: boolean;
};

type SanitizeHook = (node: Element) => void;

declare global {
  interface Window {
    DOMPurify: {
      addHook: (
        entryPoint: "afterSanitizeAttributes",
        hook: SanitizeHook
      ) => void;
      removeHook: (entryPoint: "afterSanitizeAttributes") => void;
      sanitize: (text: string, config?: typeof DOCUMENT_HTML_CONFIG) => string;
    };
    marked: {
      parse: (markdownString: string, options: MarkedOptions) => string;
    };
  }
}

export type RenderedMarkdown = {
  blocked: number;
  html: string;
};

type SanitizeConfig = typeof DOCUMENT_HTML_CONFIG;

export type MarkdownRenderOptions = {
  config?: SanitizeConfig;
  onElement?: SanitizeHook;
};

export const DOCUMENT_URI_PATTERN =
  /^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|autonomi|ant):|[^a-z]|[-+.a-z]+(?:[^-+.:a-z]|$))/i;

const MARKDOWN_HTML_CONFIG: SanitizeConfig = {
  ...DOCUMENT_HTML_CONFIG,
  ALLOWED_URI_REGEXP: DOCUMENT_URI_PATTERN,
};

const withConfig = (config?: SanitizeConfig): SanitizeConfig =>
  config
    ? {
        ...MARKDOWN_HTML_CONFIG,
        ...config,
        FORBID_ATTR: [
          ...(MARKDOWN_HTML_CONFIG.FORBID_ATTR ?? []),
          ...(config.FORBID_ATTR ?? []),
        ],
        FORBID_TAGS: [
          ...(MARKDOWN_HTML_CONFIG.FORBID_TAGS ?? []),
          ...(config.FORBID_TAGS ?? []),
        ],
      }
    : MARKDOWN_HTML_CONFIG;

const FETCHING_ATTRIBUTES = new Set([
  "action",
  "background",
  "data",
  "dynsrc",
  "formaction",
  "href",
  "imagesrcset",
  "lowsrc",
  "ping",
  "poster",
  "src",
  "srcset",
]);
const LINK_ELEMENTS = new Set(["a", "area"]);
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const CSS_LOADER = /(?:url|src|image|image-set|cross-fade)\s*\(/i;

const isInlineUrl = (url: string): boolean =>
  /^(?:data:|blob:|#)/i.test(url.trim());

const srcsetUrls = (value: string): string[] =>
  value
    .split(",")
    .map((candidate) => candidate.trim().split(/\s+/)[0])
    .filter(Boolean);

const loadsThroughCss = (value: string): boolean =>
  value.includes("\\") ||
  CSS_LOADER.test(
    value.replace(/url\s*\(\s*(?:["']\s*)?(?:data:|blob:|#)[^)]*\)/gi, "")
  );

const removeRemoteLoads =
  (onRemoved: () => void): SanitizeHook =>
  (node) => {
    const tag = node.nodeName.toLowerCase();

    [...node.attributes].forEach(({ name, value }) => {
      const attribute = name.toLowerCase();
      const isHref = attribute === "href" || attribute.endsWith(":href");
      let remote: boolean;

      if (isHref && LINK_ELEMENTS.has(tag)) {
        remote = false;
      } else if (attribute === "srcset" || attribute === "imagesrcset") {
        remote = !srcsetUrls(value).every(isInlineUrl);
      } else if (isHref || FETCHING_ATTRIBUTES.has(attribute)) {
        remote = !isInlineUrl(value);
      } else {
        remote = node.namespaceURI === SVG_NAMESPACE && loadsThroughCss(value);
      }

      if (remote) {
        node.removeAttribute(name);
        onRemoved();
      }
    });
  };

export const AUTONOMI_LINK_ATTRIBUTE = "data-autonomi-address";

const LINK_ATTRIBUTES = ["href", "xlink:href"];

const keepAutonomiLink: SanitizeHook = (node) => {
  node.removeAttribute(AUTONOMI_LINK_ATTRIBUTE);

  LINK_ATTRIBUTES.forEach((name) => {
    const value = node.getAttribute(name);
    const address = value === null ? undefined : autonomiAddressOf(value);

    if (value === null || (!address && !isAutonomiScheme(value))) return;

    if (name === "href" && node.nodeName === "A") {
      node.setAttribute(AUTONOMI_LINK_ATTRIBUTE, address ?? value.trim());
      node.setAttribute("href", "#");

      if (address && !node.hasAttribute("title")) {
        node.setAttribute("title", autonomiLink(address));
      }
    } else {
      node.removeAttribute(name);
    }
  });
};

export const renderMarkdown = (
  markdown: string,
  blockRemote = false,
  { config, onElement }: MarkdownRenderOptions = {}
): RenderedMarkdown => {
  const purify = window.DOMPurify;
  const parsed = window.marked.parse(markdown, {
    headerIds: false,
    mangle: false,
  });
  const sanitizeConfig = withConfig(config);
  let blocked = 0;
  const hooks = [
    ...(onElement ? [onElement] : []),
    keepAutonomiLink,
    ...(blockRemote
      ? [
          removeRemoteLoads(() => {
            blocked += 1;
          }),
        ]
      : []),
  ];

  purify.addHook("afterSanitizeAttributes", (node) =>
    hooks.forEach((hook) => hook(node))
  );

  try {
    const html = purify.sanitize(parsed, sanitizeConfig);

    return { blocked, html };
  } finally {
    purify.removeHook("afterSanitizeAttributes");
  }
};

export const markdownToHtml = (markdown: string): string =>
  renderMarkdown(markdown).html;

export const followLinks = (
  container: ParentNode,
  openLink: LinkHandler
): void => {
  container.querySelectorAll("a").forEach((link) => {
    const target = link.getAttribute(AUTONOMI_LINK_ATTRIBUTE);
    const title = link.textContent || "";

    if (target === null) {
      link.addEventListener("click", (event) =>
        openLink(event, link.href || "", link.pathname, title)
      );

      return;
    }

    const follow = (event: MouseEvent): void => {
      if (event.button === 0 || event.button === 1) {
        openLink(event, target, "", title);
      }
    };

    link.addEventListener("click", follow);
    link.addEventListener("auxclick", follow);
  });
};

export type MarkedHeading = { occurrence: number; text: string };

const headingKey = (text: string): string =>
  text.replaceAll(/\s+/g, " ").trim().toLowerCase();

export const scrollToHeading = (
  container: ParentNode,
  { occurrence, text }: MarkedHeading
): boolean => {
  const key = headingKey(text);
  const heading = [
    ...container.querySelectorAll<HTMLElement>(
      ":scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > h6"
    ),
  ].filter(({ textContent }) => headingKey(textContent ?? "") === key)[
    occurrence - 1
  ];

  heading?.scrollIntoView?.({ block: "start" });

  return heading !== undefined;
};
