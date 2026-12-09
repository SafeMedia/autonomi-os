/* eslint-disable typescript/no-unsafe-argument, typescript/no-unsafe-assignment, typescript/no-unsafe-call, typescript/no-unsafe-member-access, typescript/no-unsafe-return, unicorn/consistent-function-scoping, unicorn/prefer-module */
(() => {
  "use strict";

  const { os } = window;

  if (!os || typeof os.request !== "function" || typeof os.on !== "function") {
    return;
  }

  const SCRIPT = "tic80.js";
  const CART_QUERY = "?e=.tic";
  const STORE_PREFIX = "fs:";
  const NAME_MAX_LENGTH = 255;
  const BASE64_CHUNK = 0x8000;

  let started = false;
  let cartName;

  const report = (what, error) =>
    console.error(`[tic80] ${what}: ${String(error && error.message)}`);

  const isLaunchFile = (value) =>
    Boolean(value) &&
    typeof value.name === "string" &&
    value.bytes instanceof ArrayBuffer;

  const safeName = (name) =>
    name
      .replaceAll(/[\0/\\]/g, "_")
      .trim()
      .slice(0, NAME_MAX_LENGTH) || "cart.tic";

  const installTitle = () => {
    const descriptor = Object.getOwnPropertyDescriptor(
      Document.prototype,
      "title"
    );

    if (!descriptor || !descriptor.get || !descriptor.set) return;

    const decorate = (title) =>
      cartName && !title.includes(cartName) ? `${title} - ${cartName}` : title;

    Object.defineProperty(document, "title", {
      configurable: true,
      get() {
        return descriptor.get.call(document);
      },
      set(value) {
        descriptor.set.call(document, decorate(String(value)));
      },
    });
  };

  const toBase64 = (bytes) => {
    let binary = "";

    for (let index = 0; index < bytes.length; index += BASE64_CHUNK) {
      binary += String.fromCodePoint(
        ...bytes.subarray(index, index + BASE64_CHUNK)
      );
    }

    return btoa(binary);
  };

  const fromBase64 = (text) => {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);

    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.codePointAt(index);
    }

    return bytes;
  };

  const storedKeys = (base) =>
    Object.keys(window.localStorage).filter((key) =>
      key.startsWith(`${STORE_PREFIX}${base}`)
    );

  const walkFiles = (FS, dir, visit) => {
    for (const name of FS.readdir(dir)) {
      if (name !== "." && name !== "..") {
        const path = dir.endsWith("/") ? `${dir}${name}` : `${dir}/${name}`;
        const { mode } = FS.stat(path);

        if (FS.isDir(mode)) walkFiles(FS, path, visit);
        else if (FS.isFile(mode)) visit(path);
      }
    }
  };

  const isLaunchCopy = (path) =>
    path.split("/").some((segment) => segment.startsWith("blob:"));

  const persist = (FS, root) => {
    const base = root.endsWith("/") ? root : `${root}/`;
    const kept = new Set();

    walkFiles(FS, root, (path) => {
      if (isLaunchCopy(path)) return;

      const key = `${STORE_PREFIX}${path}`;

      window.localStorage.setItem(key, toBase64(FS.readFile(path)));
      kept.add(key);
    });
    for (const key of storedKeys(base)) {
      if (!kept.has(key)) window.localStorage.removeItem(key);
    }
  };

  const restore = (FS, root) => {
    const base = root.endsWith("/") ? root : `${root}/`;

    for (const key of storedKeys(base)) {
      const path = key.slice(STORE_PREFIX.length);

      try {
        FS.mkdirTree(path.slice(0, path.lastIndexOf("/")));
        FS.writeFile(path, fromBase64(window.localStorage.getItem(key)));
      } catch (error) {
        report(`could not restore ${path}`, error);
      }
    }
  };

  const installStorage = () => {
    const { Module } = window;
    const FS = window.FS || (Module && Module.FS);
    const { MEMFS } = window;

    if (
      !FS ||
      !MEMFS ||
      typeof MEMFS.mount !== "function" ||
      typeof window.IDBFS !== "object"
    ) {
      console.error(
        "[tic80] file system not reachable: saves will not persist"
      );
      return;
    }

    window.IDBFS = {
      mount: (mount) => MEMFS.mount(mount),
      syncfs: (mount, populate, callback) => {
        try {
          (populate ? restore : persist)(FS, String(mount.mountpoint));
          callback();
        } catch (error) {
          report("could not sync the file system", error);
          callback(error);
        }
      },
    };
  };

  const saveAs = (blob, name) => {
    const fileName =
      typeof name === "string" && name ? safeName(name) : "tic80-export";

    if (!(blob instanceof Blob)) return;

    blob
      .arrayBuffer()
      .then((bytes) =>
        os.request(
          "download.save",
          { bytes, name: fileName, type: blob.type },
          [bytes]
        )
      )
      .catch((error) => report(`could not save ${fileName}`, error));
  };

  const start = (file) => {
    if (started) return;
    started = true;

    const Module = window.Module || {};

    window.Module = Module;
    installTitle();

    if (isLaunchFile(file)) {
      cartName = safeName(file.name);
      Module.arguments = [
        `${URL.createObjectURL(
          new Blob([file.bytes], { type: "application/octet-stream" })
        )}${CART_QUERY}`,
      ];
      document.title = `TIC-80 - ${cartName}`;
    }
    Module.preRun = [...(Module.preRun || []), installStorage];
    Module.saveAs = saveAs;

    const script = document.createElement("script");
    const url =
      os.files && typeof os.files.url === "function"
        ? os.files.url(SCRIPT)
        : undefined;

    script.src = url || SCRIPT;
    script.addEventListener("error", () => {
      console.error(`[tic80] ${SCRIPT} did not load`);
    });
    document.body.append(script);
  };

  os.on("launch", (event) => start(event && event.file));
  os.on("focus", () => {
    const canvas = document.querySelector("#canvas");

    window.focus();
    if (canvas) canvas.focus({ preventScroll: true });
  });
})();
