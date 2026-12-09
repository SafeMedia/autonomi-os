import { type Config, type default as DOMPurifyFactory } from "dompurify";


export const DOCUMENT_HTML_CONFIG: Config = {
  FORBID_ATTR: [
    "command",
    "commandfor",
    "popover",
    "popovertarget",
    "popovertargetaction",
    "style",
  ],
  FORBID_TAGS: ["dialog", "form", "style"],
};

type Purifier = ReturnType<typeof DOMPurifyFactory>;

const FORBIDDEN_TAGS = [
  "audio",
  "base",
  "button",
  "dialog",
  "embed",
  "form",
  "frame",
  "frameset",
  "iframe",
  "input",
  "link",
  "math",
  "meta",
  "noscript",
  "object",
  "option",
  "picture",
  "portal",
  "select",
  "slot",
  "source",
  "style",
  "svg",
  "template",
  "textarea",
  "track",
  "video",
];

const FORBIDDEN_ATTRIBUTES = [
  "background",
  "formaction",
  "ping",
  "poster",
  "srcset",
  "xlink:href",
];

const ALLOWED_URI = /^data:image\/[\d+.a-z-]+[,;]/i;

const UNSAFE_STYLE = /url|image|\\|@|expression|var\(|attr\(/i;

const purifiers = new WeakMap<object, Purifier>();

const previewPurifier = (factory: typeof DOMPurifyFactory): Purifier => {
  const existing = purifiers.get(factory);

  if (existing) return existing;

  const purifier = factory(window);

  purifier.addHook("uponSanitizeAttribute", (_node, data) => {
    if (data.attrName === "style" && UNSAFE_STYLE.test(data.attrValue)) {
      // eslint-disable-next-line no-param-reassign
      data.keepAttr = false;
    }
  });
  purifiers.set(factory, purifier);

  return purifier;
};

export const sanitizePreviewHtml = (
  factory: typeof DOMPurifyFactory,
  html: string
): string =>
  previewPurifier(factory).sanitize(html, {
    ALLOW_DATA_ATTR: false,
    ALLOWED_URI_REGEXP: ALLOWED_URI,
    FORBID_ATTR: FORBIDDEN_ATTRIBUTES,
    FORBID_TAGS: FORBIDDEN_TAGS,
  });
