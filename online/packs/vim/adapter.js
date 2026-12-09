/* eslint-disable typescript/no-unsafe-argument, typescript/no-unsafe-assignment, typescript/no-unsafe-call, typescript/no-unsafe-member-access, typescript/no-unsafe-return, unicorn/consistent-function-scoping, unicorn/prefer-module */
(() => {
  "use strict";

  const { os, VimWrapperModule: wrapper } = window;

  if (
    !os ||
    typeof os.request !== "function" ||
    typeof os.on !== "function" ||
    !wrapper ||
    typeof wrapper.init !== "function"
  ) {
    return;
  }

  const HOME = "/root";
  const DEFAULT_NAME = "Untitled.txt";
  const VIMRC_KEY = "vimrc";
  const VIMRC_PATH = `${HOME}/.vimrc`;
  const NAME_MAX_LENGTH = 255;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  let started = false;
  let armed = false;
  let vim;
  let fileName = DEFAULT_NAME;
  let filePath = `${HOME}/${DEFAULT_NAME}`;
  let handle;
  let lastSaved = new Uint8Array(0);
  let saving;
  let writtenWhileSaving = false;
  let flushTimer = 0;
  let quitting = false;

  const isLaunchFile = (value) =>
    Boolean(value) &&
    typeof value.name === "string" &&
    value.bytes instanceof ArrayBuffer;

  const safeName = (name) => {
    const cleaned =
      typeof name === "string"
        ? name
            .replaceAll(/[\0/\\]/g, "_")
            .trim()
            .slice(0, NAME_MAX_LENGTH)
        : "";

    return cleaned && cleaned !== "." && cleaned !== ".."
      ? cleaned
      : DEFAULT_NAME;
  };

  const sameBytes = (a, b) => {
    if (a.length !== b.length) return false;
    for (let index = 0; index < a.length; index += 1) {
      if (a[index] !== b[index]) return false;
    }

    return true;
  };

  const readCurrent = () => {
    let bytes;

    try {
      bytes = vim.FS.readFile(filePath, { encoding: "binary" });
    } catch {
      // empty
    }

    return bytes;
  };

  const setTitle = () => {
    document.title = `${fileName} - Vim`;
  };

  const ignore = () => {
    // empty
  };

  const report = (what, error) =>
    console.error(`[vim] ${what}: ${String(error && error.message)}`);

  const saveThroughOs = async (bytes) => {
    const { buffer } = new Uint8Array(bytes);

    if (typeof handle === "string") {
      await os.request("fs.write", { bytes: buffer, handle }, [buffer]);

      return true;
    }

    const result = await os.request(
      "pick.save",
      { bytes: buffer, name: fileName, type: "text/plain" },
      [buffer]
    );

    if (
      !result ||
      typeof result !== "object" ||
      typeof result.handle !== "string"
    ) {
      return false;
    }

    handle = result.handle;
    if (typeof result.name === "string" && result.name) {
      fileName = result.name;
      setTitle();
    }

    return true;
  };

  const flush = () => {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = 0;
    }
    if (saving) {
      writtenWhileSaving = true;
      return;
    }

    const bytes = readCurrent();

    if (bytes === undefined || sameBytes(bytes, lastSaved)) return;

    saving = saveThroughOs(bytes)
      .then(
        (saved) => {
          if (saved) lastSaved = bytes;
        },
        (error) => {
          report(`could not save ${fileName}`, error);
        }
      )
      .then(() => {
        saving = undefined;
        if (writtenWhileSaving) {
          writtenWhileSaving = false;
          flush();
        }
      });
  };

  const onWrite = () => {
    if (!vim || flushTimer) return;
    flushTimer = setTimeout(flush, 0);
  };

  const persistVimrc = () => {
    if (!armed) return;
    try {
      const text = decoder.decode(
        vim.FS.readFile(VIMRC_PATH, { encoding: "binary" })
      );

      window.localStorage.setItem(VIMRC_KEY, text);
    } catch (error) {
      report("could not keep ~/.vimrc", error);
    }
  };

  const hookVimrc = (vimModule) => {
    const { FS } = vimModule;

    if (!FS || typeof FS.close !== "function") return;

    const { close } = FS;

    FS.close = (stream, ...rest) => {
      const result = close.call(FS, stream, ...rest);

      if (
        stream &&
        stream.path === VIMRC_PATH &&
        typeof stream.flags === "number" &&
        stream.flags % 4 !== 0
      ) {
        persistVimrc();
      }

      return result;
    };
  };

  const restoreVimrc = (vimModule) => {
    let saved;

    try {
      saved = window.localStorage.getItem(VIMRC_KEY);
    } catch {
      // empty
    }
    if (typeof saved !== "string") return;
    try {
      vimModule.FS_createDataFile(
        HOME,
        ".vimrc",
        encoder.encode(saved),
        true,
        true
      );
    } catch (error) {
      report("could not restore ~/.vimrc", error);
    }
  };

  const quit = () => {
    if (quitting) return;
    quitting = true;
    flush();
    Promise.resolve(saving)
      .catch(ignore)
      .then(() => window.close());
  };

  const start = (file) => {
    if (started) return;
    started = true;

    let bytes = new Uint8Array(0);

    if (isLaunchFile(file)) {
      fileName = safeName(file.name);
      handle = typeof file.handle === "string" ? file.handle : undefined;
      bytes = new Uint8Array(file.bytes);
    }
    filePath = `${HOME}/${fileName}`;
    lastSaved = bytes;
    setTitle();

    wrapper.init({
      arguments: [filePath],
      containerWindow: document.body,
      locateFile: (path, scriptDirectory) =>
        os.loader.locateFile(path, scriptDirectory),
      onExit: quit,
      postRun: [
        () => {
          armed = true;
        },
      ],
      preRun: [
        () => {
          const vimModule = wrapper.VimModule;

          vimModule.FS_createPath("/", HOME.slice(1), true, true);
          vimModule.FS_createDataFile(HOME, fileName, bytes, true, true);
          restoreVimrc(vimModule);
        },
      ],
      print: (line) => console.info(line),
      printErr: (line) => console.info(line),
      quitCallback: quit,
      VIMJS_ALLOW_EXIT: true,
      writeCallback: onWrite,
    });
    vim = wrapper.VimModule;
    if (vim) hookVimrc(vim);
  };

  os.on("launch", (event) => start(event && event.file));
  os.on("focus", () => {
    const canvas = document.querySelector("#vimjs-canvas");

    window.focus();
    if (canvas) canvas.focus({ preventScroll: true });
  });
  os.on("closing", () => {
    flush();

    return Promise.resolve(saving).catch(ignore);
  });
})();
