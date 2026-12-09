(() => {
  "use strict";

  if (window.top === window.self) return;
  const config = window.__OS;

  if (
    !config ||
    typeof config !== "object" ||
    typeof config.nonce !== "string" ||
    typeof config.origin !== "string"
  ) {
    return;
  }

  const HANDSHAKE_TYPE = "autonomi-os-handshake";
  const BRIDGE_VERSION = 1;
  const NONCE = config.nonce;
  const OS_ORIGIN = config.origin;
  const MISSING = "about:blank#missing:";
  const DIAGNOSTIC_LIMIT = 200;
  const DEFAULT_STORAGE_LIMIT = 50 * 1024 * 1024;
  const SESSION_STORAGE_LIMIT = 10 * 1024 * 1024;
  const STORAGE_ITEM_LIMIT = 30 * 1024 * 1024;
  const FULL_REPORT_INTERVAL_MS = 10000;
  const CLOSING_DEFAULT_MS = 3000;
  const NOTICE_TEXT_MAX = 300;
  const NOTIFICATION_ACTION = "Show";
  const NESTING_LIMIT = 3;
  const SEND_RATE = { burst: 900, perSecond: 180 };
  const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
  const AUTONOMI_LINK = /^(?:autonomi|ant):\/\//i;
  const HTML_FILE = /\.html?$/i;
  const HANDLE = /^[0-9a-f]{32}$/;
  const FOLDERS_LIMIT = 16;
  const noop = () => undefined;
  const isStorageLimit = (value) => Number.isSafeInteger(value) && value > 0;

  try {
    delete window.__OS;
  } catch {
    window.__OS = undefined;
  }

  let osBase;

  try {
    osBase = new URL(".", document.baseURI).href;
    if (!osBase.startsWith(OS_ORIGIN)) osBase = undefined;
  } catch {
    osBase = undefined;
  }

  const native = {
    Blob: window.Blob,
    Request: window.Request,
    Worker: window.Worker,
    createObjectURL:
      typeof URL.createObjectURL === "function"
        ? URL.createObjectURL.bind(URL)
        : () => {
            throw new Error("URL.createObjectURL is not available");
          },
    fetch:
      typeof window.fetch === "function" ? window.fetch.bind(window) : null,
    setAttribute: Element.prototype.setAttribute,
    setAttributeNS: Element.prototype.setAttributeNS,
    write: Document.prototype.write,
    writeln: Document.prototype.writeln,
  };

  let port = null;
  let initialised = false;
  let closing = false;
  let appId = "";
  let appName = "";
  let grants = {};
  let storageLimit = DEFAULT_STORAGE_LIMIT;
  let fullReportedAt = -Infinity;
  let manifest = { entry: "" };
  let entry = "";
  let entryDir = "";
  let files = new Map();
  const urls = new Map();
  const styleBlobs = new Map();
  const workerUrls = new Map();
  let mappedCount = 0;

  const diagnostics = { blocked: [], droppedHandshakes: 0, misses: [] };
  const reported = new Set();
  const report = (list, kind, detail) => {
    const key = `${kind} ${detail}`;

    if (reported.has(key)) return;
    reported.add(key);
    if (list.length < DIAGNOSTIC_LIMIT) list.push({ detail, kind });
    console.warn(`[os] ${kind}: ${detail}`);
  };
  const missing = (path, from) =>
    report(diagnostics.misses, "missing pack file", `${path} (from ${from})`);
  const blocked = (kind, detail) => report(diagnostics.blocked, kind, detail);

  const dirOf = (path) => path.slice(0, path.lastIndexOf("/") + 1);
  const normalizePath = (path) => {
    const out = [];

    for (const segment of path.split("/")) {
      if (segment === "" || segment === ".") continue;
      if (segment === "..") out.pop();
      else out.push(segment);
    }

    return out.join("/");
  };
  const isPackPath = (path) =>
    typeof path === "string" &&
    path.length > 0 &&
    path.length <= 1024 &&
    !path.startsWith("/") &&
    path
      .split("/")
      .every(
        (segment) => segment !== ".." && /^[^\0/\\:*?"<>|]+$/.test(segment)
      );

  const resolveRef = (ref, baseDir) => {
    if (typeof ref !== "string") return undefined;

    let text = ref.trim();

    if (text === "" || text.startsWith("#") || text.startsWith("//")) {
      return undefined;
    }
    if (SCHEME.test(text)) {
      if (!osBase || !text.startsWith(osBase)) return undefined;
      text = `/${text.slice(osBase.length)}`;
    }

    const hashAt = text.indexOf("#");
    const fragment = hashAt === -1 ? "" : text.slice(hashAt);
    let path = hashAt === -1 ? text : text.slice(0, hashAt);
    const queryAt = path.indexOf("?");

    if (queryAt !== -1) path = path.slice(0, queryAt);
    if (path === "") return undefined;

    const variants = [path];

    try {
      const decoded = decodeURIComponent(path);

      if (decoded !== path) variants.unshift(decoded);
    } catch {
      // empty
    }

    const candidates = [];

    for (const variant of variants) {
      if (variant.startsWith("/")) {
        candidates.push(normalizePath(variant));
        if (baseDir) candidates.push(normalizePath(baseDir + variant.slice(1)));
      } else {
        candidates.push(normalizePath(baseDir + variant));
      }
    }

    const found = candidates.find((candidate) => files.has(candidate));

    return {
      fragment,
      missing: candidates[0],
      path: found === undefined ? null : found,
      ref: text,
    };
  };

  const MIME_TYPES = {
    avif: "image/avif",
    bmp: "image/bmp",
    css: "text/css",
    flac: "audio/flac",
    gif: "image/gif",
    htm: "text/html",
    html: "text/html",
    ico: "image/x-icon",
    jpeg: "image/jpeg",
    jpg: "image/jpeg",
    js: "text/javascript",
    json: "application/json",
    m4a: "audio/mp4",
    map: "application/json",
    mjs: "text/javascript",
    mp3: "audio/mpeg",
    mp4: "video/mp4",
    oga: "audio/ogg",
    ogg: "audio/ogg",
    ogv: "video/ogg",
    otf: "font/otf",
    pdf: "application/pdf",
    png: "image/png",
    svg: "image/svg+xml",
    ttf: "font/ttf",
    txt: "text/plain",
    vtt: "text/vtt",
    wasm: "application/wasm",
    wav: "audio/wav",
    webm: "video/webm",
    webp: "image/webp",
    woff: "font/woff",
    woff2: "font/woff2",
    xml: "application/xml",
  };
  const mimeFor = (path, fallback) => {
    const dot = path.lastIndexOf(".");
    const extension = dot === -1 ? "" : path.slice(dot + 1).toLowerCase();

    return (
      (Object.hasOwn(MIME_TYPES, extension) && MIME_TYPES[extension]) ||
      fallback ||
      "application/octet-stream"
    );
  };
  const typedBlob = (path, blob) => {
    const type = mimeFor(path, blob.type);

    return blob.type === type ? blob : new native.Blob([blob], { type });
  };
  const urlFor = (path) => {
    let url = urls.get(path);

    if (url === undefined) {
      url = native.createObjectURL(
        styleBlobs.get(path) || typedBlob(path, files.get(path))
      );
      urls.set(path, url);
    }

    return url;
  };
  const dataUrls = new Map();
  const dataUrlFor = (path) => {
    const url = dataUrls.get(path);

    if (url === undefined) {
      blocked("nested reference not inlined", path);

      return MISSING + encodeURIComponent(path);
    }

    return url;
  };
  let resolver = urlFor;
  const withResolver = (resolve, work) => {
    const previous = resolver;

    resolver = resolve;
    try {
      return work();
    } finally {
      resolver = previous;
    }
  };
  const toUrl = (resolution, from) => {
    mappedCount += 1;
    if (resolution.path !== null)
      return resolver(resolution.path) + resolution.fragment;
    missing(resolution.missing, from);

    return MISSING + encodeURIComponent(resolution.missing);
  };
  const mapUrl = (ref, baseDir, from) => {
    const resolution = resolveRef(ref, baseDir);

    return resolution === undefined ? ref : toUrl(resolution, from);
  };

  const CSS_URL =
    /url\(\s*(?:"((?:[^"\\]|\\[\S\s])*)"|'((?:[^'\\]|\\[\S\s])*)'|((?:[^\s"'()\\]|\\[\S\s])*))\s*\)/gi;
  const CSS_IMPORT =
    /(@import\s+)(?:"((?:[^"\\]|\\[\S\s])*)"|'((?:[^'\\]|\\[\S\s])*)')/gi;
  const unescapeCss = (text) => text.replace(/\\([\S\s])/g, "$1");
  const quoteCss = (url) => `"${url.replace(/["\\]/g, "\\$&")}"`;
  const rewriteCss = (css, baseDir, from, mapper = mapUrl) =>
    css
      .replace(CSS_URL, (token, dq, sq, bare) => {
        const raw = unescapeCss(dq ?? sq ?? bare);
        const mapped = mapper(raw, baseDir, from);

        return mapped === raw ? token : `url(${quoteCss(mapped)})`;
      })
      .replace(CSS_IMPORT, (token, keyword, dq, sq) => {
        const raw = unescapeCss(dq ?? sq);
        const mapped = mapper(raw, baseDir, from);

        return mapped === raw ? token : `${keyword}${quoteCss(mapped)}`;
      });
  const isStyleSheet = (path) => /\.css$/i.test(path);
  const prepareStyleSheets = async () => {
    const inProgress = new Set();
    const prepare = async (path) => {
      if (styleBlobs.has(path) || inProgress.has(path)) return;
      inProgress.add(path);

      const css = await files.get(path).text();
      const baseDir = dirOf(path);
      const refs = [];

      rewriteCss(css, baseDir, path, (raw) => {
        refs.push(raw);
        return raw;
      });
      for (const raw of refs) {
        const resolution = resolveRef(raw, baseDir);

        if (resolution?.path && isStyleSheet(resolution.path)) {
          await prepare(resolution.path);
        }
      }

      const rewritten = rewriteCss(css, baseDir, path, (raw, dir, from) => {
        const resolution = resolveRef(raw, dir);

        if (resolution === undefined) return raw;
        if (
          resolution.path !== null &&
          isStyleSheet(resolution.path) &&
          !styleBlobs.has(resolution.path)
        ) {
          blocked("circular stylesheet import", resolution.path);
          return raw;
        }

        return toUrl(resolution, from);
      });

      styleBlobs.set(path, new native.Blob([rewritten], { type: "text/css" }));
      inProgress.delete(path);
    };

    for (const path of files.keys()) {
      if (isStyleSheet(path)) await prepare(path);
    }
  };

  const rewriteSrcset = (value, baseDir, from, mapper = mapUrl) => {
    const text = String(value);
    const candidates = [];
    let index = 0;

    while (index < text.length) {
      while (index < text.length && /[\s,]/.test(text[index])) index += 1;
      if (index >= text.length) break;

      let start = index;

      while (index < text.length && !/\s/.test(text[index])) index += 1;

      let url = text.slice(start, index);
      let descriptors = "";

      if (url.endsWith(",")) {
        url = url.replace(/,+$/, "");
      } else {
        let depth = 0;

        start = index;
        while (index < text.length && (text[index] !== "," || depth > 0)) {
          if (text[index] === "(") depth += 1;
          else if (text[index] === ")") depth -= 1;
          index += 1;
        }
        descriptors = text.slice(start, index).trim();
      }

      candidates.push(
        mapper(url, baseDir, from) + (descriptors ? ` ${descriptors}` : "")
      );
    }

    return candidates.join(", ");
  };

  const URL_ATTRIBUTES = new Map([
    ["audio", ["src"]],
    ["embed", ["src"]],
    ["iframe", ["src"]],
    ["image", ["href", "xlink:href"]],
    ["img", ["src", "srcset"]],
    ["input", ["src"]],
    ["link", ["href"]],
    ["object", ["data"]],
    ["script", ["src"]],
    ["source", ["src", "srcset"]],
    ["track", ["src"]],
    ["use", ["href", "xlink:href"]],
    ["video", ["poster", "src"]],
  ]);
  const HINT_RELS =
    /\b(?:dns-prefetch|manifest|preconnect|prefetch|prerender)\b/i;

  const serializeDocument = (doc) => {
    const { doctype } = doc;
    let prefix = "";

    if (doctype) {
      const clean = (text) => (/["<>]/.test(text) ? "" : text);
      const name = clean(doctype.name) || "html";
      const publicId = clean(doctype.publicId);
      const systemId = clean(doctype.systemId);

      prefix = `<!DOCTYPE ${name}${publicId ? ` PUBLIC "${publicId}"` : ""}${
        systemId ? `${publicId ? "" : " SYSTEM"} "${systemId}"` : ""
      }>`;
    }

    return prefix + (doc.documentElement ? doc.documentElement.outerHTML : "");
  };

  const frameFromPack = async (frame, resolution, from, depth) => {
    if (resolution.path === null) {
      missing(resolution.missing, from);
      return;
    }
    if (depth >= NESTING_LIMIT || !HTML_FILE.test(resolution.path)) {
      blocked("nested frame", resolution.path);
      return;
    }

    const html = await files.get(resolution.path).text();

    native.setAttribute.call(
      frame,
      "srcdoc",
      // eslint-disable-next-line no-use-before-define
      await rewriteHtml(html, resolution.path, depth + 1)
    );
  };

  const mapAttributeValue = (
    element,
    name,
    value,
    baseDir,
    from,
    depth,
    tasks
  ) => {
    if (name === "srcset") return rewriteSrcset(value, baseDir, from);
    if (element.localName === "iframe" && name === "src") {
      const resolution = resolveRef(value, baseDir);

      if (resolution === undefined) return value;

      const task = frameFromPack(element, resolution, from, depth).catch(
        (error) =>
          blocked("nested frame failed", String(error && error.message))
      );

      if (tasks) tasks.push(task);

      return "about:blank";
    }

    return mapUrl(value, baseDir, from);
  };

  const fixElement = (element, baseDir, from, depth, tasks) => {
    const tag = element.localName;

    if (tag === "base" || tag === "object" || tag === "embed") {
      element.remove();
      return;
    }
    if (
      tag === "meta" &&
      /^refresh$/i.test(element.getAttribute("http-equiv") || "")
    ) {
      element.remove();
      return;
    }
    if (tag === "link" && HINT_RELS.test(element.getAttribute("rel") || "")) {
      element.remove();
      return;
    }
    if (tag === "style") {
      const css = element.textContent;
      const mapped = rewriteCss(css, baseDir, from);

      if (mapped !== css) element.textContent = mapped;
      return;
    }

    const attributes = URL_ATTRIBUTES.get(tag);

    if (attributes) {
      for (const name of attributes) {
        if (!element.hasAttribute(name)) continue;

        const value = element.getAttribute(name);
        const mapped = mapAttributeValue(
          element,
          name,
          value,
          baseDir,
          from,
          depth,
          tasks
        );

        if (mapped !== value) native.setAttribute.call(element, name, mapped);
      }
    }
    if (tag === "iframe" && element.hasAttribute("srcdoc")) {
      const before = mappedCount;
      const srcdoc = element.getAttribute("srcdoc");
      // eslint-disable-next-line no-use-before-define
      const task = rewriteHtml(srcdoc, from, depth + 1).then(
        (html) => {
          if (mappedCount !== before) {
            native.setAttribute.call(element, "srcdoc", html);
          }
        },
        (error) =>
          blocked("nested srcdoc failed", String(error && error.message))
      );

      if (tasks) tasks.push(task);
    }
    if (element.hasAttribute("style")) {
      const style = element.getAttribute("style");
      const mapped = rewriteCss(style, baseDir, from);

      if (mapped !== style) native.setAttribute.call(element, "style", mapped);
    }
  };

  const collectRefs = (doc, baseDir) => {
    const paths = new Set();
    const collect = (raw, dir) => {
      const resolution = resolveRef(raw, dir);

      if (resolution !== undefined && resolution.path !== null) {
        paths.add(resolution.path);
      }

      return raw;
    };

    for (const element of doc.querySelectorAll("*")) {
      const tag = element.localName;

      if (tag === "style")
        rewriteCss(element.textContent, baseDir, "", collect);
      if (element.hasAttribute("style")) {
        rewriteCss(element.getAttribute("style"), baseDir, "", collect);
      }
      for (const name of URL_ATTRIBUTES.get(tag) || []) {
        if (
          !element.hasAttribute(name) ||
          (tag === "iframe" && name === "src")
        ) {
          continue;
        }
        if (name === "srcset") {
          rewriteSrcset(element.getAttribute(name), baseDir, "", collect);
        } else collect(element.getAttribute(name), baseDir);
      }
    }

    return paths;
  };

  const readDataUrl = (blob) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error || new Error("read failed"));
      reader.readAsDataURL(blob);
    });

  const ensureDataUrl = async (path, inProgress = new Set()) => {
    if (dataUrls.has(path) || inProgress.has(path)) return;
    inProgress.add(path);

    let blob = typedBlob(path, files.get(path));

    if (isStyleSheet(path)) {
      const css = await blob.text();
      const baseDir = dirOf(path);
      const refs = new Set();

      rewriteCss(css, baseDir, path, (raw, dir) => {
        const resolution = resolveRef(raw, dir);

        if (resolution !== undefined && resolution.path !== null)
          refs.add(resolution.path);

        return raw;
      });
      for (const ref of refs) await ensureDataUrl(ref, inProgress);

      blob = new native.Blob(
        [withResolver(dataUrlFor, () => rewriteCss(css, baseDir, path))],
        { type: "text/css" }
      );
    }

    dataUrls.set(path, await readDataUrl(blob));
  };

  const rewriteDocument = async (doc, path, depth) => {
    const baseDir = dirOf(path);
    const tasks = [];
    const walk = (root) => {
      for (const element of root.querySelectorAll("*")) {
        fixElement(element, baseDir, path, depth, tasks);
        if (element.localName === "template" && element.content) {
          walk(element.content);
        }
      }
    };

    if (depth > 0) {
      for (const file of collectRefs(doc, baseDir)) await ensureDataUrl(file);
      withResolver(dataUrlFor, () => walk(doc));
    } else {
      walk(doc);
    }
    await Promise.all(tasks);
  };

  const rewriteHtml = async (html, path, depth) => {
    if (depth > NESTING_LIMIT) return "";

    const doc = new DOMParser().parseFromString(html, "text/html");

    await rewriteDocument(doc, path, depth);

    return serializeDocument(doc);
  };

  const EMSCRIPTEN_SHIM =
    "if (typeof Module === 'object' && Module !== null && !Module.locateFile) Module.locateFile = window.os.loader.locateFile;";
  const inlineScript = (doc, text) => {
    const script = doc.createElement("script");

    script.textContent = text;

    return script;
  };

  const installMemoryIdbfs = () => {
    const syncInMemory = (_mount, _populate, callback) => {
      if (typeof callback === "function") setTimeout(() => callback(null), 0);
    };
    let idbfs;

    Object.defineProperty(window, "IDBFS", {
      configurable: true,
      enumerable: true,
      get: () => idbfs,
      set(value) {
        idbfs = value;
        if (
          value !== null &&
          typeof value === "object" &&
          typeof value.syncfs === "function"
        ) {
          try {
            value.syncfs = syncInMemory;
          } catch {
            // empty
          }
        }
      },
    });
  };

  const finalizeDocument = (doc) => {
    const root = doc.documentElement;
    const head =
      doc.head || root.insertBefore(doc.createElement("head"), root.firstChild);

    if (manifest.bootstrap?.emscripten) {
      for (const script of doc.querySelectorAll("script[src]")) {
        script.parentNode.insertBefore(
          inlineScript(doc, EMSCRIPTEN_SHIM),
          script
        );
      }
      (doc.body || head).appendChild(inlineScript(doc, EMSCRIPTEN_SHIM));
    }
    if (manifest.adapter) {
      const script = doc.createElement("script");

      native.setAttribute.call(script, "src", urlFor(manifest.adapter));
      (doc.body || head).appendChild(script);
    }
  };

  const patchSetter = (proto, property, attribute) => {
    const descriptor =
      proto && Object.getOwnPropertyDescriptor(proto, property);

    if (!descriptor || typeof descriptor.set !== "function") return;
    Object.defineProperty(proto, property, {
      ...descriptor,
      set(value) {
        descriptor.set.call(
          this,
          mapAttributeValue(this, attribute, String(value), entryDir, entry, 0)
        );
      },
    });
  };

  const installRuntimePatches = () => {
    const proto = (name) => window[name] && window[name].prototype;

    patchSetter(proto("HTMLScriptElement"), "src", "src");
    patchSetter(proto("HTMLImageElement"), "src", "src");
    patchSetter(proto("HTMLImageElement"), "srcset", "srcset");
    patchSetter(proto("HTMLLinkElement"), "href", "href");
    patchSetter(proto("HTMLMediaElement"), "src", "src");
    patchSetter(proto("HTMLVideoElement"), "poster", "poster");
    patchSetter(proto("HTMLSourceElement"), "src", "src");
    patchSetter(proto("HTMLSourceElement"), "srcset", "srcset");
    patchSetter(proto("HTMLIFrameElement"), "src", "src");
    patchSetter(proto("HTMLEmbedElement"), "src", "src");
    patchSetter(proto("HTMLObjectElement"), "data", "data");
    patchSetter(proto("HTMLTrackElement"), "src", "src");
    patchSetter(proto("HTMLInputElement"), "src", "src");

    Element.prototype.setAttribute = function setAttribute(name, value) {
      const attribute = String(name).toLowerCase();
      const attributes = URL_ATTRIBUTES.get(this.localName);
      let mapped = value;

      if (attributes && attributes.includes(attribute)) {
        mapped = mapAttributeValue(
          this,
          attribute,
          String(value),
          entryDir,
          entry,
          0
        );
      } else if (attribute === "style") {
        mapped = rewriteCss(String(value), entryDir, entry);
      }

      return native.setAttribute.call(this, name, mapped);
    };
    Element.prototype.setAttributeNS = function setAttributeNS(
      namespace,
      name,
      value
    ) {
      const local = String(name).split(":").pop().toLowerCase();
      const attributes = URL_ATTRIBUTES.get(this.localName);
      const mapped =
        attributes && attributes.includes(local)
          ? mapAttributeValue(this, local, String(value), entryDir, entry, 0)
          : value;

      return native.setAttributeNS.call(this, namespace, name, mapped);
    };

    const wrapConstructor = (name, build) => {
      const Native = window[name];

      if (typeof Native !== "function") return;

      const Patched = function (...args) {
        return build(Native, args);
      };

      Patched.prototype = Native.prototype;
      Object.defineProperty(Patched, "name", { value: name });
      window[name] = Patched;
    };

    wrapConstructor("Image", (Native, args) => new Native(...args));
    wrapConstructor("Audio", (Native, [src]) => {
      const audio = new Native();

      if (src !== undefined) audio.setAttribute("src", String(src));

      return audio;
    });
    wrapConstructor("Request", (Native, [input, init]) => {
      const mapped =
        typeof input === "string" || input instanceof URL
          ? mapUrl(String(input), entryDir, entry)
          : input;

      return new Native(mapped, init);
    });

    if (native.fetch) {
      window.fetch = function fetch(input, init) {
        try {
          if (typeof input === "string" || input instanceof URL) {
            return native.fetch(mapUrl(String(input), entryDir, entry), init);
          }
          if (input && typeof input.url === "string") {
            const mapped = mapUrl(input.url, entryDir, entry);

            if (mapped !== input.url) {
              return native.fetch(
                mapped,
                init || {
                  headers: input.headers,
                  method: input.method,
                  signal: input.signal,
                }
              );
            }
          }
        } catch (error) {
          return Promise.reject(error);
        }

        return native.fetch(input, init);
      };
    }

    if (window.XMLHttpRequest) {
      const open = XMLHttpRequest.prototype.open;

      XMLHttpRequest.prototype.open = function (method, url, ...rest) {
        const resolution = resolveRef(String(url), entryDir);
        let target = url;

        if (resolution !== undefined) {
          if (rest.length > 0 && rest[0] === false) {
            throw new Error(
              `Synchronous XMLHttpRequest for the pack file "${resolution.ref}" is not supported in the sandbox; use an asynchronous request or fetch()`
            );
          }
          target = toUrl(resolution, entry);
        }

        return open.call(this, method, target, ...rest);
      };
    }

    patchWebAssembly(window.WebAssembly);

    if (typeof native.Worker === "function") {
      const Patched = function Worker(scriptUrl, options) {
        const ref =
          scriptUrl instanceof URL ? scriptUrl.href : String(scriptUrl);
        const resolution = resolveRef(ref, entryDir);

        if (resolution === undefined)
          return new native.Worker(scriptUrl, options);
        if (resolution.path === null) {
          return new native.Worker(toUrl(resolution, entry), options);
        }
        if (options && options.type === "module") {
          console.warn(
            `[os] module worker "${resolution.path}": pack paths inside it are not mapped`
          );

          return new native.Worker(urlFor(resolution.path), options);
        }

        return new native.Worker(workerUrlFor(resolution.path), options);
      };

      Patched.prototype = native.Worker.prototype;
      window.Worker = Patched;
    }

    if (window.CSSStyleSheet) {
      const insertRule = CSSStyleSheet.prototype.insertRule;

      CSSStyleSheet.prototype.insertRule = function (rule, index) {
        return insertRule.call(
          this,
          rewriteCss(String(rule), entryDir, entry),
          index
        );
      };
    }

    // eslint-disable-next-line no-use-before-define
    patchStyleDeclarations();

    const HTML_ATTRIBUTE =
      /(\s(src|href|poster|srcset)\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'<=>`]+))/gi;
    const rewriteMarkup = (parts) =>
      parts
        .map((part) =>
          String(part).replace(
            HTML_ATTRIBUTE,
            (token, prefix, name, dq, sq, bare) => {
              const value = dq ?? sq ?? bare;
              const mapped =
                name.toLowerCase() === "srcset"
                  ? rewriteSrcset(value, entryDir, entry)
                  : mapUrl(value, entryDir, entry);

              return mapped === value ? token : `${prefix}"${mapped}"`;
            }
          )
        )
        .join("");

    Document.prototype.write = function write(...parts) {
      return native.write.call(this, rewriteMarkup(parts));
    };
    Document.prototype.writeln = function writeln(...parts) {
      return native.writeln.call(this, rewriteMarkup(parts));
    };
  };

  const URL_STYLE_PROPERTIES = [
    "background",
    "backgroundImage",
    "borderImage",
    "borderImageSource",
    "clipPath",
    "content",
    "cursor",
    "filter",
    "listStyle",
    "listStyleImage",
    "mask",
    "maskImage",
    "shapeOutside",
    "webkitMask",
    "webkitMaskImage",
  ];
  const HAS_CSS_URL = /url\(/i;
  const mapStyleValue = (value) =>
    typeof value === "string" && HAS_CSS_URL.test(value)
      ? rewriteCss(value, entryDir, entry)
      : value;
  const styleNames = (property) => {
    const webkit = property.startsWith("webkit");
    const dashed =
      (webkit ? "-" : "") +
      property.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    const aliases = webkit
      ? [property, `W${property.slice(1)}`, dashed]
      : [property, dashed];

    return { aliases: [...new Set(aliases)], dashed };
  };

  function patchStyleDeclarations() {
    if (typeof CSSStyleDeclaration !== "function") return;

    const proto = CSSStyleDeclaration.prototype;
    const { getPropertyValue, setProperty } = proto;

    if (
      typeof getPropertyValue !== "function" ||
      typeof setProperty !== "function"
    ) {
      return;
    }

    const chain = Object.getPrototypeOf(document.createElement("div").style);
    const ownerOf = (name) => {
      let object = chain;

      while (object && object !== Object.prototype) {
        const descriptor = Object.getOwnPropertyDescriptor(object, name);

        if (descriptor) return { descriptor, object };
        object = Object.getPrototypeOf(object);
      }

      return undefined;
    };
    const wrap = (name) => {
      const found = ownerOf(name);

      if (!found || typeof found.descriptor.set !== "function") return false;
      Object.defineProperty(found.object, name, {
        ...found.descriptor,
        set(value) {
          found.descriptor.set.call(this, mapStyleValue(value));
        },
      });

      return true;
    };
    const define = (name, dashed) => {
      Object.defineProperty(proto, name, {
        configurable: true,
        enumerable: true,
        get() {
          return getPropertyValue.call(this, dashed);
        },
        set(value) {
          setProperty.call(this, dashed, mapStyleValue(value), "");
        },
      });
    };

    for (const property of URL_STYLE_PROPERTIES) {
      const { aliases, dashed } = styleNames(property);

      for (const name of aliases) {
        if (!wrap(name)) define(name, dashed);
      }
    }
    wrap("cssText");

    proto.setProperty = function (name, value, ...rest) {
      return setProperty.call(this, name, mapStyleValue(value), ...rest);
    };
  }

  function patchWebAssembly(wasm) {
    if (!wasm) return;
    for (const name of ["instantiateStreaming", "compileStreaming"]) {
      const original = wasm[name];

      if (typeof original !== "function") continue;
      wasm[name] = async (source, imports) => {
        const response = await source;
        const type = (
          (response &&
            response.headers &&
            response.headers.get("content-type")) ||
          ""
        )
          .split(";")[0]
          .trim()
          .toLowerCase();

        if (type === "application/wasm")
          return original.call(wasm, response, imports);

        const bytes = await response.arrayBuffer();

        return name === "instantiateStreaming"
          ? wasm.instantiate(bytes, imports)
          : wasm.compile(bytes);
      };
    }
  }

  const workerPrelude = function (table, baseDir, missingPrefix, source) {
    const scheme = /^[a-z][a-z0-9+.-]*:/i;
    const normalize = (path) => {
      const out = [];

      for (const segment of path.split("/")) {
        if (segment === "" || segment === ".") continue;
        if (segment === "..") out.pop();
        else out.push(segment);
      }

      return out.join("/");
    };
    const map = (input) => {
      const text = String(input).trim();

      if (
        text === "" ||
        text.startsWith("#") ||
        text.startsWith("//") ||
        scheme.test(text)
      ) {
        return input;
      }

      const path = text.split("#")[0].split("?")[0];
      let decoded = path;

      try {
        decoded = decodeURIComponent(path);
      } catch {
        // empty
      }

      const candidates = decoded.startsWith("/")
        ? [normalize(decoded), normalize(baseDir + decoded.slice(1))]
        : [normalize(baseDir + decoded)];

      for (const candidate of candidates) {
        if (Object.hasOwn(table, candidate)) return table[candidate];
      }

      return missingPrefix + encodeURIComponent(candidates[0]);
    };
    const nativeImport = self.importScripts;

    self.importScripts = (...scripts) =>
      nativeImport.apply(self, scripts.map(map));

    const nativeFetch = self.fetch;

    if (nativeFetch) {
      self.fetch = (input, init) =>
        nativeFetch.call(
          self,
          typeof input === "string" || input instanceof URL
            ? map(String(input))
            : input,
          init
        );
    }
    if (self.XMLHttpRequest) {
      const open = XMLHttpRequest.prototype.open;

      XMLHttpRequest.prototype.open = function (method, url, ...rest) {
        return open.call(this, method, map(String(url)), ...rest);
      };
    }
    if (self.WebAssembly) {
      for (const name of ["instantiateStreaming", "compileStreaming"]) {
        const original = WebAssembly[name];

        if (typeof original !== "function") continue;
        WebAssembly[name] = async (streamed, imports) => {
          const response = await streamed;
          const type = (
            (response &&
              response.headers &&
              response.headers.get("content-type")) ||
            ""
          )
            .split(";")[0]
            .trim()
            .toLowerCase();

          if (type === "application/wasm")
            return original.call(WebAssembly, response, imports);

          const bytes = await response.arrayBuffer();

          return name === "instantiateStreaming"
            ? WebAssembly.instantiate(bytes, imports)
            : WebAssembly.compile(bytes);
        };
      }
    }

    const NativeWorker = self.Worker;

    if (NativeWorker) {
      const Patched = function Worker(url, options) {
        const mapped = map(String(url));

        if (mapped === String(url) || (options && options.type === "module")) {
          return new NativeWorker(mapped, options);
        }

        const body = `(${source})(${JSON.stringify(table)},${JSON.stringify(baseDir)},${JSON.stringify(missingPrefix)},${JSON.stringify(source)});importScripts(${JSON.stringify(mapped)});`;

        return new NativeWorker(
          URL.createObjectURL(new Blob([body], { type: "text/javascript" })),
          options
        );
      };

      Patched.prototype = NativeWorker.prototype;
      self.Worker = Patched;
    }
    self.os = { files: { url: map } };
  };
  const PRELUDE_SOURCE = workerPrelude.toString();
  const workerUrlFor = (path) => {
    let url = workerUrls.get(path);

    if (url === undefined) {
      const table = {};

      for (const file of files.keys()) {
        if (!HTML_FILE.test(file)) table[file] = urlFor(file);
      }

      const body = `(${PRELUDE_SOURCE})(${JSON.stringify(table)},${JSON.stringify(dirOf(path))},${JSON.stringify(MISSING)},${JSON.stringify(PRELUDE_SOURCE)});importScripts(${JSON.stringify(urlFor(path))});`;

      url = native.createObjectURL(
        new native.Blob([body], { type: "text/javascript" })
      );
      workerUrls.set(path, url);
    }

    return url;
  };

  let nextId = 1;
  const pending = new Map();
  const handlers = new Map();
  const REPLAYED = new Set(["launch", "open-file", "drop", "link"]);
  const queuedEvents = [];
  const pacer = {
    last: Date.now(),
    queue: [],
    timer: 0,
    tokens: SEND_RATE.burst,
  };

  const sendNow = ([message, transfer]) => {
    if (transfer) port.postMessage(message, transfer);
    else port.postMessage(message);
  };
  const refill = () => {
    const now = Date.now();

    pacer.tokens = Math.min(
      SEND_RATE.burst,
      pacer.tokens + ((now - pacer.last) / 1000) * SEND_RATE.perSecond
    );
    pacer.last = now;
  };
  const flushQueue = () => {
    pacer.timer = 0;
    refill();
    while (pacer.queue.length > 0 && pacer.tokens >= 1) {
      pacer.tokens -= 1;
      sendNow(pacer.queue.shift());
    }
    if (pacer.queue.length > 0) pacer.timer = setTimeout(flushQueue, 20);
  };
  const post = (message, transfer) => {
    refill();
    if (pacer.queue.length === 0 && pacer.tokens >= 1) {
      pacer.tokens -= 1;
      sendNow([message, transfer]);
    } else {
      pacer.queue.push([message, transfer]);
      if (!pacer.timer) pacer.timer = setTimeout(flushQueue, 20);
    }
  };

  const request = (method, params, transfer) =>
    new Promise((resolve, reject) => {
      if (!port) {
        reject(new Error("The OS bridge is not connected"));
        return;
      }
      if (
        typeof method !== "string" ||
        method.length === 0 ||
        method.length > 64
      ) {
        reject(new TypeError("method must be a short string"));
        return;
      }

      const id = nextId;

      nextId += 1;
      pending.set(id, { reject, resolve });
      try {
        post({ id, method, params, type: "request" }, transfer);
      } catch (error) {
        pending.delete(id);
        reject(error);
      }
    });

  const onResponse = (message) => {
    const entryFor = pending.get(message.id);

    if (!entryFor) return;
    pending.delete(message.id);
    if (message.error && typeof message.error === "object") {
      const error = new Error(
        String(message.error.message || message.error.code || "error")
      );

      error.code = String(message.error.code || "internal");
      if (Number.isSafeInteger(message.error.size)) {
        error.size = message.error.size;
      }
      entryFor.reject(error);
    } else {
      entryFor.resolve(message.result);
    }
  };

  let nextAutonomiId = 1;
  const loadToken = (() => {
    try {
      return [...crypto.getRandomValues(new Uint8Array(4))]
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
    } catch {
      return Math.random().toString(16).slice(2, 10);
    }
  })();
  const autonomiProgress = new Map();

  const onAutonomiProgress = (event) => {
    const listener = autonomiProgress.get(event.requestId);

    if (!listener) return;
    try {
      listener(event);
    } catch {
      // empty
    }
  };

  const mediaHandlers = new Map();

  const onMediaEvent = (event) => {
    const set = mediaHandlers.get(event.id);

    if (!set) return;
    for (const handler of [...set]) {
      try {
        handler(event);
      } catch {
        // empty
      }
    }
  };

  const cancelledError = () => {
    const error = new Error("The request was cancelled");

    error.code = "cancelled";
    return error;
  };

  const autonomiRequest = (method, params, options, transfer) => {
    const { onProgress, requestId: given, signal } = options || {};

    if (signal && signal.aborted) return Promise.reject(cancelledError());

    const requestId =
      typeof given === "string"
        ? given
        : method === "autonomi.upload"
          ? `os-${loadToken}-${nextAutonomiId}`
          : `os-${nextAutonomiId}`;
    const onAbort = () => {
      request("autonomi.cancel", { requestId }).catch(noop);
    };
    const finish = () => {
      autonomiProgress.delete(requestId);
      if (signal) signal.removeEventListener("abort", onAbort);
    };

    nextAutonomiId += 1;
    if (typeof onProgress === "function") {
      autonomiProgress.set(requestId, onProgress);
    }
    if (signal) signal.addEventListener("abort", onAbort, { once: true });

    return request(method, { ...params, requestId }, transfer).then(
      (result) => {
        finish();
        return result;
      },
      (error) => {
        finish();
        throw error;
      }
    );
  };

  const emit = (event) => {
    const set = handlers.get(event.type);

    if (!set || set.size === 0) {
      if (REPLAYED.has(event.type)) queuedEvents.push(event);
      return [];
    }

    return [...set].map((handler) => {
      try {
        return Promise.resolve(handler(event));
      } catch (error) {
        return Promise.reject(error);
      }
    });
  };

  const on = (type, handler) => {
    if (typeof type !== "string" || typeof handler !== "function") {
      throw new TypeError("os.on(type, handler) needs a string and a function");
    }
    if (!handlers.has(type)) handlers.set(type, new Set());
    handlers.get(type).add(handler);

    const replay = queuedEvents.filter((event) => event.type === type);

    if (replay.length > 0) {
      for (const event of replay)
        queuedEvents.splice(queuedEvents.indexOf(event), 1);
      queueMicrotask(() => replay.forEach((event) => emit(event)));
    }

    return () => handlers.get(type).delete(handler);
  };

  const handleClosing = (event) => {
    const deadline =
      typeof event.deadlineMs === "number" && event.deadlineMs > 0
        ? event.deadlineMs
        : CLOSING_DEFAULT_MS;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      closing = true;
      // eslint-disable-next-line no-use-before-define
      flushStorageWrites();
      while (pacer.queue.length > 0) sendNow(pacer.queue.shift());
      port.postMessage({ type: "closed" });
    };

    Promise.allSettled(emit(event)).then(finish, finish);
    setTimeout(finish, Math.max(0, deadline - 200));
  };

  const onPortMessage = (event) => {
    const message = event.data;

    if (!message || typeof message !== "object") return;
    switch (message.type) {
      case "init":
        // eslint-disable-next-line no-use-before-define
        if (!initialised) handleInit(message).catch(noop);
        break;
      case "response":
        if (typeof message.id === "number") onResponse(message);
        break;
      case "closing":
        if (!closing) handleClosing(message);
        break;
      case "launch":
      case "open-file":
      case "drop":
      case "link":
      case "focus":
      case "blur":
      case "media":
      case "fullscreen":
      case "catalogs.change":
        emit(message);
        break;
      case "autonomi.progress":
        onAutonomiProgress(message);
        emit(message);
        break;
      case "media.event":
        onMediaEvent(message);
        emit(message);
        break;
      case "notice":
        onNotice(message);
        emit(message);
        break;
      case "storage-limit":
        if (isStorageLimit(message.limit)) {
          storageLimit = message.limit;
          fullReportedAt = -Infinity;
          emit(message);
        }
        break;
      default:
        break;
    }
  };

  const onHandshake = (event) => {
    const { data } = event;
    const accepted =
      event.source === window.parent &&
      event.origin === OS_ORIGIN &&
      Boolean(data) &&
      typeof data === "object" &&
      data.type === HANDSHAKE_TYPE &&
      data.nonce === NONCE &&
      Boolean(event.ports) &&
      event.ports.length === 1 &&
      Boolean(event.ports[0]) &&
      (typeof MessagePort !== "function" ||
        event.ports[0] instanceof MessagePort);

    if (!accepted) {
      diagnostics.droppedHandshakes += 1;
      return;
    }
    window.removeEventListener("message", onHandshake);
    port = event.ports[0];
    port.onmessage = onPortMessage;
  };

  window.addEventListener("message", onHandshake);

  const pendingWrites = new Map();
  let writesScheduled = false;
  const flushStorageWrites = () => {
    writesScheduled = false;
    for (const [key, value] of pendingWrites) {
      const method = value === null ? "storage.remove" : "storage.set";

      request(method, value === null ? { key } : { key, value }).catch(
        (error) => blocked(`${method} failed`, String(error && error.message))
      );
    }
    pendingWrites.clear();
  };
  const queueWrite = (key, value) => {
    pendingWrites.set(key, value);
    if (!writesScheduled) {
      writesScheduled = true;
      queueMicrotask(flushStorageWrites);
    }
  };

  const itemBytes = (key, value) => 2 * (key.length + value.length);

  const reportFull = (bytes) => {
    const now = Date.now();

    if (!port || now - fullReportedAt < FULL_REPORT_INTERVAL_MS) return;
    fullReportedAt = now;
    queueMicrotask(() => {
      request("storage.full", { bytes }).catch(noop);
    });
  };

  const createStorage = (map, persistent) => {
    let bytes = 0;

    for (const [key, value] of map) bytes += itemBytes(key, value);

    const target = {
      get length() {
        return map.size;
      },
      clear() {
        const keys = [...map.keys()];

        map.clear();
        bytes = 0;
        if (persistent) keys.forEach((key) => queueWrite(key, null));
      },
      getItem(name) {
        const key = String(name);

        return map.has(key) ? map.get(key) : null;
      },
      key(index) {
        const keys = [...map.keys()];
        const position = Number(index);

        return Number.isInteger(position) &&
          position >= 0 &&
          position < keys.length
          ? keys[position]
          : null;
      },
      removeItem(name) {
        const key = String(name);

        if (!map.has(key)) return;
        bytes -= itemBytes(key, map.get(key));
        map.delete(key);
        if (persistent) queueWrite(key, null);
      },
      setItem(name, item) {
        const key = String(name);
        const value = String(item);
        const size = itemBytes(key, value);
        const next =
          bytes - (map.has(key) ? itemBytes(key, map.get(key)) : 0) + size;
        const limit = persistent ? storageLimit : SESSION_STORAGE_LIMIT;

        if (size > STORAGE_ITEM_LIMIT || (next > limit && next > bytes)) {
          if (persistent && size <= STORAGE_ITEM_LIMIT) reportFull(next);
          throw new DOMException(
            "The app's storage quota is exhausted",
            "QuotaExceededError"
          );
        }
        bytes = next;
        map.set(key, value);
        if (persistent) queueWrite(key, value);
      },
    };

    if (typeof Storage === "function")
      Object.setPrototypeOf(target, Storage.prototype);

    return new Proxy(target, {
      deleteProperty(object, property) {
        if (typeof property !== "symbol") object.removeItem(property);
        return true;
      },
      get(object, property) {
        if (typeof property === "symbol" || property in object)
          return object[property];
        return map.has(property) ? map.get(property) : undefined;
      },
      getOwnPropertyDescriptor(object, property) {
        if (
          typeof property !== "symbol" &&
          map.has(property) &&
          !(property in object)
        ) {
          return {
            configurable: true,
            enumerable: true,
            value: map.get(property),
            writable: true,
          };
        }
        return Reflect.getOwnPropertyDescriptor(object, property);
      },
      has(object, property) {
        return (
          (typeof property !== "symbol" && map.has(property)) ||
          property in object
        );
      },
      ownKeys() {
        return [...map.keys()];
      },
      set(object, property, value) {
        if (typeof property === "symbol") object[property] = value;
        else object.setItem(property, value);
        return true;
      },
    });
  };

  let localStore = createStorage(new Map(), false);
  const sessionStore = createStorage(new Map(), false);

  const installShims = () => {
    const expose = (object, name, get) =>
      Object.defineProperty(object, name, {
        configurable: true,
        enumerable: true,
        get,
      });

    expose(window, "localStorage", () => localStore);
    expose(window, "sessionStorage", () => sessionStore);
    Object.defineProperty(document, "cookie", {
      configurable: true,
      get: () => "",
      set: noop,
    });

    const failingRequest = () => {
      const idbRequest = new EventTarget();

      Object.assign(idbRequest, {
        error: null,
        onblocked: null,
        onerror: null,
        onsuccess: null,
        onupgradeneeded: null,
        readyState: "pending",
        result: undefined,
        source: null,
        transaction: null,
      });
      idbRequest.addEventListener("error", (event) => {
        if (typeof idbRequest.onerror === "function") idbRequest.onerror(event);
      });
      setTimeout(() => {
        idbRequest.readyState = "done";
        idbRequest.error = new DOMException(
          "IndexedDB is not available inside an Autonomi OS app",
          "InvalidStateError"
        );
        idbRequest.dispatchEvent(
          new Event("error", { bubbles: true, cancelable: true })
        );
      }, 0);

      return idbRequest;
    };

    Object.defineProperty(window, "indexedDB", {
      configurable: true,
      enumerable: true,
      value: {
        cmp: (a, b) => (a < b ? -1 : a > b ? 1 : 0),
        databases: () => Promise.resolve([]),
        deleteDatabase: failingRequest,
        open: failingRequest,
      },
    });

    const fixedEstimate = () => {
      let usage = 0;

      for (const key of Object.keys(localStore))
        usage += itemBytes(key, localStore[key]);

      return { quota: storageLimit, usage };
    };

    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: {
        estimate: () =>
          request("storage.estimate", {}).then(
            (result) =>
              result &&
              typeof result === "object" &&
              typeof result.quota === "number"
                ? { quota: result.quota, usage: Number(result.usage) || 0 }
                : fixedEstimate(),
            fixedEstimate
          ),
        persist: () => Promise.resolve(false),
        persisted: () => Promise.resolve(false),
      },
    });
    try {
      delete Navigator.prototype.serviceWorker;
    } catch {
      // empty
    }
  };

  let lastTitle = null;
  const titleChanged = () => {
    const title = document.title;

    if (title === lastTitle || !port) return;
    lastTitle = title;
    request("window.setTitle", { title }).catch(noop);
  };

  const saveLink = async (anchor, raw, resolution) => {
    let blob;

    if (resolution && resolution.path !== null) {
      blob = typedBlob(resolution.path, files.get(resolution.path));
    } else if (/^(?:blob|data):/i.test(raw) && native.fetch) {
      blob = await (await native.fetch(raw)).blob();
    } else if (/^https?:/i.test(raw)) {
      await request("shell.open", { url: raw });
      return;
    } else {
      blocked("download", raw.slice(0, 200));
      return;
    }

    const bytes = await blob.arrayBuffer();
    const fallback =
      resolution && resolution.path
        ? resolution.path.split("/").pop()
        : "download";
    const name = (
      anchor.getAttribute("download") ||
      fallback ||
      "download"
    ).slice(0, 255);

    await request("download.save", { bytes, name, type: blob.type }, [bytes]);
  };

  const onClick = (event) => {
    if (event.defaultPrevented || event.button !== 0) return;

    const path =
      typeof event.composedPath === "function" ? event.composedPath() : [];
    const anchor =
      path.find(
        (node) =>
          node &&
          node.nodeType === 1 &&
          (node.localName === "a" || node.localName === "area") &&
          node.hasAttribute("href")
      ) ||
      (event.target && event.target.closest
        ? event.target.closest("a[href], area[href]")
        : null);

    if (!anchor) return;

    const raw = (anchor.getAttribute("href") || "").trim();

    if (/^javascript:/i.test(raw)) return;

    const resolution = resolveRef(raw, entryDir);

    event.preventDefault();
    if (anchor.hasAttribute("download")) {
      saveLink(anchor, raw, resolution).catch((error) =>
        blocked("download failed", String(error && error.message))
      );
    } else if (raw.startsWith("#")) {
      let fragment = raw.slice(1);

      try {
        fragment = decodeURIComponent(fragment);
      } catch {
        // empty
      }

      const target =
        document.getElementById(fragment) ||
        document.getElementsByName(fragment)[0] ||
        (fragment === "top" ? document.documentElement : null);

      if (target) target.scrollIntoView();
    } else if (resolution !== undefined) {
      blocked("navigation to a pack file", resolution.missing);
    } else if (/^https?:\/\//i.test(raw) || raw.startsWith("//")) {
      request("shell.open", { url: anchor.href }).catch(noop);
    } else if (AUTONOMI_LINK.test(raw)) {
      request("shell.open", { url: raw }).catch(noop);
    } else {
      blocked("navigation", raw.slice(0, 200));
    }
  };

  const installIntegration = () => {
    const titleDescriptor = Object.getOwnPropertyDescriptor(
      Document.prototype,
      "title"
    );

    if (titleDescriptor && typeof titleDescriptor.set === "function") {
      Object.defineProperty(Document.prototype, "title", {
        ...titleDescriptor,
        set(value) {
          titleDescriptor.set.call(this, value);
          titleChanged();
        },
      });
    }

    window.open = (url) => {
      const target = url === undefined ? "" : String(url);

      if (/^https?:\/\//i.test(target) || AUTONOMI_LINK.test(target))
        request("shell.open", { url: target }).catch(noop);
      else blocked("window.open", target.slice(0, 200));

      return null;
    };
    window.close = () => {
      request("window.close", {}).catch(noop);
    };

    const writeText = (text) =>
      request("clipboard.write", { text: String(text) }).then(noop);
    const denied = () =>
      Promise.reject(
        new DOMException(
          "Clipboard reading is not available",
          "NotAllowedError"
        )
      );

    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        read: denied,
        readText: denied,
        write: async (items) => {
          for (const item of items || []) {
            if (item && item.types && item.types.includes("text/plain")) {
              await writeText(await (await item.getType("text/plain")).text());
              return;
            }
          }
          throw new DOMException("Only text can be copied", "NotAllowedError");
        },
        writeText,
      },
    });

    const notificationPermission = () =>
      grants.dialogs === true ? "granted" : "denied";
    const noticeWords = (title, body) => {
      const head = title.replace(/\s+/g, " ").trim();
      const rest = body.replace(/\s+/g, " ").trim();
      const joined = !rest
        ? head
        : !head
          ? rest
          : /[.!?:\u2026]$/.test(head)
            ? `${head} ${rest}`
            : `${head}: ${rest}`;

      return joined.length > NOTICE_TEXT_MAX
        ? `${joined.slice(0, NOTICE_TEXT_MAX - 1)}\u2026`
        : joined;
    };
    const OsNotification = class Notification extends EventTarget {
      constructor(title, options) {
        super();
        if (arguments.length === 0) {
          throw new TypeError(
            "Failed to construct 'Notification': 1 argument required, but only 0 present."
          );
        }

        const given = options && typeof options === "object" ? options : {};
        let id;
        let closed = false;
        const fire = (type) => {
          const event = new Event(type);
          const handler = this[`on${type}`];

          if (typeof handler === "function") {
            try {
              handler.call(this, event);
            } catch (error) {
              console.error(error);
            }
          }
          this.dispatchEvent(event);
        };

        this.title = String(title);
        this.body = given.body === undefined ? "" : String(given.body);
        this.tag = given.tag === undefined ? "" : String(given.tag);
        this.icon = given.icon === undefined ? "" : String(given.icon);
        this.data = given.data === undefined ? null : given.data;
        this.onclick = null;
        this.onclose = null;
        this.onerror = null;
        this.onshow = null;
        this.close = () => {
          if (closed) return;

          closed = true;
          if (id !== undefined) request("notice.close", { id }).catch(noop);
        };

        const words = noticeWords(this.title, this.body);

        if (notificationPermission() !== "granted" || !words) {
          queueMicrotask(() => fire("error"));
          return;
        }

        request("notice.show", { action: NOTIFICATION_ACTION, text: words }).then(
          (result) => {
            id = result && typeof result.id === "string" ? result.id : undefined;
            if (id === undefined) {
              fire("error");
              return;
            }
            // eslint-disable-next-line no-use-before-define
            noticeEnds.set(id, (end) => {
              if (end === "action") fire("click");
              fire("close");
            });
            fire("show");
            if (closed) request("notice.close", { id }).catch(noop);
          },
          () => fire("error")
        );
      }

      static get permission() {
        return notificationPermission();
      }

      static requestPermission(callback) {
        const answer = notificationPermission();

        if (typeof callback === "function") callback(answer);

        return Promise.resolve(answer);
      }
    };

    window.Notification = OsNotification;

    const fullscreen = (on) =>
      request("window.setFullscreen", { on }).then(noop, noop);

    for (const name of [
      "requestFullscreen",
      "webkitRequestFullscreen",
      "webkitRequestFullScreen",
    ]) {
      if (name in Element.prototype) {
        Element.prototype[name] = function () {
          return fullscreen(true);
        };
      }
    }
    for (const name of ["exitFullscreen", "webkitExitFullscreen"]) {
      if (name in Document.prototype) {
        Document.prototype[name] = function () {
          return fullscreen(false);
        };
      }
    }
  };

  const isArrayBuffer = (value) =>
    Object.prototype.toString.call(value) === "[object ArrayBuffer]";
  const relative = (path) =>
    path === undefined ? {} : { path: String(path) };
  const makeFolder = ({ folder, handle }) =>
    Object.freeze({
      create: (path) => request("folder.create", { handle, path: String(path) }),
      delete: (path) => request("folder.delete", { handle, path: String(path) }),
      fileHandle: (path) =>
        request("folder.fileHandle", { handle, path: String(path) }),
      folder,
      handle,
      list: (path) => request("folder.list", { handle, ...relative(path) }),
      read: (path) => request("folder.read", { handle, path: String(path) }),
      stat: (path) => request("folder.stat", { handle, ...relative(path) }),
      write: (path, bytes, options) => {
        const { overwrite } = options || {};

        return request(
          "folder.write",
          {
            bytes,
            handle,
            ...(overwrite === undefined ? {} : { overwrite }),
            path: String(path),
          },
          isArrayBuffer(bytes) ? [bytes] : undefined
        );
      },
    });
  const isGrantedFolder = (value) =>
    Boolean(value) &&
    typeof value === "object" &&
    typeof value.folder === "string" &&
    value.folder.length <= 1024 &&
    typeof value.handle === "string" &&
    HANDLE.test(value.handle);
  const folderApi = Object.freeze({
    granted: () =>
      request("folder.granted", {}).then((list) =>
        Array.isArray(list) ? list.filter(isGrantedFolder).map(makeFolder) : []
      ),
    pick: (options) => {
      const { reason, suggested } = options || {};

      return request("pick.folder", {
        ...(reason === undefined ? {} : { reason: String(reason) }),
        ...(suggested === undefined ? {} : { suggested: String(suggested) }),
      }).then((result) => (isGrantedFolder(result) ? makeFolder(result) : null));
    },
  });

  const makeMedia = (opened) => {
    const { id, kind, mime, size, streamed } = opened;
    const set = new Set();
    const call = (method, params) => request(method, { id, ...params });

    mediaHandlers.set(id, set);

    return Object.freeze({
      close: () => {
        mediaHandlers.delete(id);
        return call("media.close", {});
      },
      frame: (options) => {
        const { maxWidth } = options || {};

        return call("media.frame", maxWidth === undefined ? {} : { maxWidth });
      },
      fullscreen: (on) =>
        call("media.fullscreen", on === undefined ? {} : { on: Boolean(on) }),
      id,
      kind,
      mime,
      on: (handler) => {
        if (typeof handler !== "function") {
          throw new TypeError("media.on(handler) needs a function");
        }
        set.add(handler);
        return () => set.delete(handler);
      },
      pause: () => call("media.pause", {}),
      place: (rect) =>
        call("media.place", {
          rect:
            rect === null || rect === undefined
              ? null
              : {
                  height: Number(rect.height),
                  width: Number(rect.width),
                  x: Number(rect.x),
                  y: Number(rect.y),
                },
        }),
      play: () => call("media.play", {}),
      seek: (time) => call("media.seek", { time: Number(time) }),
      set: (values) => {
        const { muted, rate, volume } = values || {};

        return call("media.set", {
          ...(muted === undefined ? {} : { muted: Boolean(muted) }),
          ...(rate === undefined ? {} : { rate: Number(rate) }),
          ...(volume === undefined ? {} : { volume: Number(volume) }),
        });
      },
      size,
      state: () => call("media.state", {}),
      streamed,
    });
  };
  const isOpenedMedia = (value) =>
    Boolean(value) &&
    typeof value === "object" &&
    typeof value.id === "string" &&
    value.id.length > 0 &&
    value.id.length <= 64;
  const mediaApi = Object.freeze({
    open: (address, options) =>
      autonomiRequest("media.open", { address: String(address) }, options).then(
        (opened) => {
          if (!isOpenedMedia(opened)) {
            throw new Error("The OS answered media.open with no media");
          }

          return makeMedia(opened);
        }
      ),
  });

  const isDefaultCatalog = (value) =>
    Boolean(value) &&
    typeof value === "object" &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.kind === "string" &&
    typeof value.text === "string" &&
    typeof value.hidden === "boolean" &&
    (value.from === "os" || value.from === "pack");
  const catalogsApi = Object.freeze({
    defaults: () =>
      request("catalogs.defaults", {}).then((result) =>
        result && Array.isArray(result.catalogs)
          ? result.catalogs
              .filter(isDefaultCatalog)
              .map(({ address, from, hidden, id, kind, text, title }) => ({
                ...(typeof address === "string" && /^[\da-f]{64}$/.test(address)
                  ? { address }
                  : {}),
                from,
                hidden,
                id,
                kind,
                text,
                title,
              }))
          : []
      ),
    edit: (handle) => request("catalogs.edit", { handle: String(handle) }),
    hide: (id) => request("catalogs.hide", { id: String(id) }),
    onChange: (listener) => {
      if (typeof listener !== "function") {
        throw new TypeError("catalogs.onChange(listener) needs a function");
      }

      return on("catalogs.change", (event) =>
        listener({
          hidden: Array.isArray(event.hidden)
            ? event.hidden.filter((id) => typeof id === "string")
            : [],
        })
      );
    },
    show: (id) => request("catalogs.show", { id: String(id) }),
  });

  const noticeEnds = new Map();

  const onNotice = (event) => {
    const ended = noticeEnds.get(event.id);

    if (!ended) return;
    noticeEnds.delete(event.id);
    try {
      ended(event.end);
    } catch {
      // empty
    }
  };

  const noticesApi = Object.freeze({
    close: (id) => request("notice.close", { id: String(id) }),
    show: (text, options) => {
      const { action } = options || {};

      return request("notice.show", {
        ...(action === undefined ? {} : { action: String(action) }),
        text: String(text),
      });
    },
  });

  let resolveReady = noop;
  const ready = new Promise((resolve) => {
    resolveReady = resolve;
  });

  const packPath = (path) => normalizePath(String(path));
  const fileOrThrow = (path) => {
    const key = packPath(path);

    if (!files.has(key)) throw new Error(`No file "${key}" in the pack`);

    return files.get(key);
  };
  const os = Object.freeze({
    get appId() {
      return appId;
    },
    autonomi: Object.freeze({
      ack: (requestId) =>
        request("autonomi.ack", { requestId: String(requestId) }),
      downloadFiles: (given, options) => {
        const { to } = options || {};
        const folderHandle = (value) =>
          value && typeof value === "object" && typeof value.handle === "string"
            ? value.handle
            : String(value);
        const target =
          to === "downloads" || to === "computer"
            ? to
            : to && typeof to === "object" && "folder" in to && !("list" in to)
              ? {
                  folder: folderHandle(to.folder),
                  ...(to.path === undefined ? {} : { path: String(to.path) }),
                }
              : to && typeof to === "object"
                ? { folder: folderHandle(to) }
                : to;
        const files = (Array.isArray(given) ? given : []).map((each) => {
          const { address, name } = each || {};

          return {
            address: String(address),
            ...(name === undefined ? {} : { name: String(name) }),
          };
        });

        return autonomiRequest(
          "autonomi.downloadFiles",
          { files, to: target },
          options
        );
      },
      download: (address, options) => {
        const { maxBytes } = options || {};

        return autonomiRequest(
          "autonomi.download",
          {
            address: String(address),
            ...(maxBytes === undefined ? {} : { maxBytes }),
          },
          options
        );
      },
      frame: (address, options) => {
        const { at, maxWidth } = options || {};

        return autonomiRequest(
          "autonomi.frame",
          {
            address: String(address),
            ...(at === undefined ? {} : { at }),
            ...(maxWidth === undefined ? {} : { maxWidth }),
          },
          options
        );
      },
      head: (address, options) =>
        autonomiRequest(
          "autonomi.head",
          { address: String(address) },
          options
        ),
      outcomes: () => request("autonomi.outcomes", {}),
      pointer: Object.freeze({
        create: (file, options) => {
          const { bytes, contentType, name } = file || {};

          return autonomiRequest(
            "autonomi.pointer.create",
            { bytes, contentType, name },
            options,
            Object.prototype.toString.call(bytes) === "[object ArrayBuffer]"
              ? [bytes]
              : undefined
          );
        },
        resolve: (address, options) =>
          autonomiRequest(
            "autonomi.pointer.resolve",
            { address: String(address) },
            options
          ),
        update: (id, file, options) => {
          const { bytes, contentType, name } = file || {};

          return autonomiRequest(
            "autonomi.pointer.update",
            { bytes, contentType, id: String(id), name },
            options,
            Object.prototype.toString.call(bytes) === "[object ArrayBuffer]"
              ? [bytes]
              : undefined
          );
        },
      }),
      upload: (given, options) => {
        const { bytes, contentType, file, handle, name } = given || {};

        return autonomiRequest(
          "autonomi.upload",
          {
            ...(bytes === undefined ? {} : { bytes }),
            ...(contentType === undefined ? {} : { contentType }),
            ...(file === undefined ? {} : { file }),
            ...(handle === undefined ? {} : { handle }),
            name,
          },
          options,
          Object.prototype.toString.call(bytes) === "[object ArrayBuffer]"
            ? [bytes]
            : undefined
        );
      },
      uploadFiles: (given, options) => {
        const transfer = new Set();
        const files = (Array.isArray(given) ? given : []).map((each) => {
          const {
            bytes,
            contentType,
            file,
            handle,
            name,
            requestId,
          } = each || {};

          if (Object.prototype.toString.call(bytes) === "[object ArrayBuffer]") {
            transfer.add(bytes);
          }

          const id =
            typeof requestId === "string"
              ? requestId
              : `os-${loadToken}-${nextAutonomiId}`;

          if (typeof requestId !== "string") nextAutonomiId += 1;

          return {
            ...(bytes === undefined ? {} : { bytes }),
            ...(contentType === undefined ? {} : { contentType }),
            ...(file === undefined ? {} : { file }),
            ...(handle === undefined ? {} : { handle }),
            name,
            requestId: id,
          };
        });

        return autonomiRequest(
          "autonomi.uploadFiles",
          { files },
          options,
          transfer.size > 0 ? [...transfer] : undefined
        );
      },
    }),
    catalogs: catalogsApi,
    diagnostics,
    files: Object.freeze({
      list: () => [...files.keys()].sort(),
      read: async (path) => fileOrThrow(path).arrayBuffer(),
      text: async (path) => fileOrThrow(path).text(),
      url: (path) =>
        files.has(packPath(path)) ? urlFor(packPath(path)) : undefined,
    }),
    folders: folderApi,
    get grants() {
      return grants;
    },
    loader: Object.freeze({
      locateFile: (path, scriptDirectory) => {
        const text = String(path);
        const resolution = resolveRef(text, entryDir);

        if (resolution === undefined) return `${scriptDirectory || ""}${text}`;
        if (resolution.path !== null) return urlFor(resolution.path);

        const name = resolution.missing.split("/").pop();
        const matches = [...files.keys()].filter(
          (file) => file.split("/").pop() === name
        );

        return matches.length === 1
          ? urlFor(matches[0])
          : toUrl(resolution, "locateFile");
      },
      url: (ref) => mapUrl(String(ref), entryDir, entry),
    }),
    media: mediaApi,
    get name() {
      return appName;
    },
    notices: noticesApi,
    on,
    ready,
    request,
    share: Object.freeze({
      // eslint-disable-next-line no-use-before-define
      link: (link) => request("share.link", shareParams(link)),
      // eslint-disable-next-line no-use-before-define
      open: (link) => request("share.open", shareParams(link)),
    }),
    storage: Object.freeze({
      get: async (key) => localStore.getItem(key),
      keys: async () => Object.keys(localStore),
      remove: async (key) => localStore.removeItem(key),
      set: async (key, value) => localStore.setItem(key, value),
    }),
    window: Object.freeze({
      close: () => request("window.close", {}),
      resize: (width, height) =>
        request("window.resize", {
          height: Number(height),
          width: Number(width),
        }),
      setPeekImage: (image) =>
        request("window.setPeekImage", { url: String(image) }),
      setTitle: (title) => request("window.setTitle", { title: String(title) }),
      setUnsaved: (unsaved, what) =>
        request("window.setUnsaved", {
          unsaved: Boolean(unsaved),
          ...(what === undefined ? {} : { what: String(what) }),
        }),
    }),
  });

  const isPlainObject = (value) =>
    typeof value === "object" && value !== null && !Array.isArray(value);

  const shareParams = (link) => {
    const given = isPlainObject(link) ? link : {};
    const params = {};

    for (const key of ["address", "playlist", "title"]) {
      if (given[key] !== undefined) params[key] = String(given[key]);
    }
    if (given.start !== undefined) params.start = Number(given.start);

    return params;
  };

  const validateInit = (message) => {
    if (typeof message.appId !== "string" || message.appId === "")
      return "appId";
    if (!isPlainObject(message.files)) return "files";

    const table = new Map();

    for (const [path, blob] of Object.entries(message.files)) {
      if (
        !isPackPath(path) ||
        normalizePath(path) !== path ||
        !(blob instanceof native.Blob)
      ) {
        return `files[${JSON.stringify(path.slice(0, 80))}]`;
      }
      table.set(path, blob);
    }

    const given = message.manifest;

    if (!isPlainObject(given) || typeof given.name !== "string")
      return "manifest";
    if (
      typeof given.entry !== "string" ||
      !HTML_FILE.test(given.entry) ||
      !table.has(given.entry)
    ) {
      return "manifest.entry";
    }
    if (
      given.adapter !== undefined &&
      (typeof given.adapter !== "string" ||
        !/\.js$/i.test(given.adapter) ||
        !table.has(given.adapter))
    ) {
      return "manifest.adapter";
    }
    if (given.bootstrap !== undefined && !isPlainObject(given.bootstrap)) {
      return "manifest.bootstrap";
    }
    if (!isPlainObject(message.grants)) return "grants";
    if (
      message.folders !== undefined &&
      (!Array.isArray(message.folders) ||
        message.folders.length > FOLDERS_LIMIT ||
        !message.folders.every(isGrantedFolder))
    ) {
      return "folders";
    }
    if (
      !isPlainObject(message.storage) ||
      !Object.values(message.storage).every(
        (value) => typeof value === "string"
      )
    ) {
      return "storage";
    }

    return table;
  };

  const observer = new MutationObserver((records) => {
    const fixText = (element) => {
      if (element.localName === "style")
        fixElement(element, entryDir, entry, 0, null);
      else if (element.localName === "title") titleChanged();
    };
    const fixLive = (element) => {
      if (element.localName === "title") titleChanged();
      else fixElement(element, entryDir, entry, 0, null);
    };

    for (const record of records) {
      if (record.type === "attributes") {
        if (record.target.nodeType === 1) fixLive(record.target);
      } else if (record.type === "characterData") {
        const parent = record.target.parentNode;

        if (parent && parent.nodeType === 1) fixText(parent);
      } else {
        for (const node of record.addedNodes) {
          if (node.nodeType === 1) {
            fixLive(node);
            for (const child of node.querySelectorAll("*")) fixLive(child);
          } else if (
            node.nodeType === 3 &&
            node.parentNode &&
            node.parentNode.nodeType === 1
          ) {
            fixText(node.parentNode);
          }
        }
      }
    }
  });

  const writeDocument = (markup) => {
    document.open();
    observer.observe(document, {
      attributeFilter: ["data", "href", "poster", "src", "srcset", "style"],
      attributes: true,
      characterData: true,
      childList: true,
      subtree: true,
    });
    window.addEventListener("click", onClick);
    window.addEventListener("load", titleChanged, { once: true });
    native.write.call(document, markup);
    document.close();
    titleChanged();
  };

  const handleInit = async (message) => {
    initialised = true;

    const table = validateInit(message);

    if (typeof table === "string") {
      diagnostics.initError = table;
      console.error(`[os] init rejected: ${table}`);
      return;
    }

    files = table;
    appId = message.appId;
    appName = message.manifest.name;
    manifest = message.manifest;
    entry = manifest.entry;
    entryDir = dirOf(entry);
    grants = Object.freeze({
      ...Object.fromEntries(
        Object.entries(message.grants)
          .filter(([key]) => key !== "folders")
          .map(([key, value]) => [key, value === true])
      ),
      folders: Object.freeze((message.folders || []).map(makeFolder)),
    });
    if (isStorageLimit(message.storageLimit)) {
      storageLimit = message.storageLimit;
    }
    localStore = createStorage(new Map(Object.entries(message.storage)), true);

    try {
      await prepareStyleSheets();

      const html = await files.get(entry).text();
      const doc = new DOMParser().parseFromString(html, "text/html");

      await rewriteDocument(doc, entry, 0);
      finalizeDocument(doc);

      const markup = serializeDocument(doc);

      if (manifest.bootstrap?.emscripten && window.Module === undefined) {
        window.Module = { locateFile: os.loader.locateFile };
      }
      if (manifest.bootstrap?.idbfs === "memfs") installMemoryIdbfs();
      Object.defineProperty(window, "os", {
        configurable: true,
        enumerable: false,
        value: os,
        writable: true,
      });
      resolveReady({ appId, grants, name: appName });
      request("hello", { version: BRIDGE_VERSION }).catch(noop);
      if (document.readyState === "loading") {
        await new Promise((resolve) => {
          document.addEventListener("DOMContentLoaded", resolve, {
            once: true,
          });
        });
      }
      writeDocument(markup);
    } catch (error) {
      diagnostics.initError = String(error && error.message);
      console.error("[os] could not build the app document", error);
    }
  };

  installRuntimePatches();
  installShims();
  installIntegration();
})();
