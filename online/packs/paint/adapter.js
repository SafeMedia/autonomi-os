/* eslint-disable no-bitwise, consistent-return, typescript/consistent-return, typescript/no-unsafe-argument, typescript/no-unsafe-assignment, typescript/no-unsafe-call, typescript/no-unsafe-member-access, typescript/no-unsafe-return, unicorn/consistent-function-scoping, unicorn/prefer-module */
(() => {
  "use strict";

  const { os, systemHooks: hooks } = window;
  const defaults = window.systemHookDefaults || {};

  if (!os || typeof os.request !== "function" || !hooks) return;

  const EXTENSION = /^\.[a-z0-9]{1,10}$/;
  const notOffered = new Set();
  const isNotOffered = (error) =>
    Boolean(error) && (error.code === "unsupported" || error.code === "denied");
  const currentFileName = () =>
    typeof file_name === "string" && file_name ? file_name : "untitled.png";
  const cancelled = () =>
    new Promise(() => {
      // empty
    });

  const tryRequest = async (method, params, blob) => {
    if (notOffered.has(method)) return { ok: false };

    try {
      if (!blob) return { ok: true, result: await os.request(method, params) };

      const bytes = await blob.arrayBuffer();

      return {
        ok: true,
        result: await os.request(
          method,
          { ...params, bytes, type: blob.type || "" },
          [bytes]
        ),
      };
    } catch (error) {
      if (!isNotOffered(error)) throw error;
      notOffered.add(method);

      return { ok: false };
    }
  };

  const extensionsOf = (formats) => {
    const types = new Set();

    for (const format of Array.isArray(formats) ? formats : []) {
      for (const extension of (format && format.extensions) || []) {
        const type = `.${String(extension).toLowerCase()}`;

        if (EXTENSION.test(type) && types.size < 64) types.add(type);
      }
    }

    return [...types];
  };

  const isPickedFile = (value) =>
    Boolean(value) &&
    typeof value.name === "string" &&
    value.bytes instanceof ArrayBuffer;

  const saveThroughOs = async (name, blob, handle) => {
    const params = typeof handle === "string" ? { handle, name } : { name };
    const picked = await tryRequest("pick.save", params, blob);

    if (picked.ok) {
      const { result } = picked;

      return result && typeof result === "object"
        ? {
            handle:
              typeof result.handle === "string" ? result.handle : undefined,
            name: typeof result.name === "string" ? result.name : name,
            offered: true,
            saved: true,
          }
        : { offered: true, saved: false };
    }

    const downloaded = await tryRequest("download.save", { name }, blob);

    if (!downloaded.ok) return { offered: false };

    return downloaded.result === true
      ? { handle: undefined, name, offered: true, saved: true }
      : { offered: true, saved: false };
  };

  hooks.showOpenFileDialog = async (options) => {
    const opened = await tryRequest("pick.open", {
      types: extensionsOf(options && options.formats),
    });

    if (!opened.ok) return defaults.showOpenFileDialog(options);
    if (!isPickedFile(opened.result)) return cancelled();

    const { bytes, handle, name } = opened.result;

    return {
      file: new File([bytes], name),
      fileHandle: typeof handle === "string" ? handle : undefined,
    };
  };

  hooks.showSaveFileDialog = async (options) => {
    if (
      notOffered.has("pick.save") &&
      notOffered.has("download.save") &&
      typeof defaults.showSaveFileDialog === "function"
    ) {
      await defaults.showSaveFileDialog(options);
      return;
    }

    const {
      defaultFileFormatID,
      defaultFileName,
      dialogTitle,
      formats,
      getBlob,
      savedCallbackUnreliable,
    } = options;
    const { newFileFormatID, newFileName } = await save_as_prompt({
      defaultFileFormatID,
      defaultFileName,
      dialogTitle,
      formats,
    });
    const blob = await getBlob(newFileFormatID);
    const outcome = await saveThroughOs(newFileName, blob);

    if (!outcome.offered) {
      saveAs(blob, newFileName);
    } else if (!outcome.saved) {
      return;
    }

    if (typeof savedCallbackUnreliable === "function") {
      savedCallbackUnreliable({
        newBlob: blob,
        newFileFormatID,
        newFileHandle: outcome.handle,
        newFileName: outcome.saved ? outcome.name : newFileName,
      });
    }
  };

  hooks.writeBlobToHandle = async (handle, blob) => {
    const outcome = await saveThroughOs(currentFileName(), blob, handle);

    if (!outcome.offered) await defaults.writeBlobToHandle(handle, blob);
  };

  const setWallpaper = (fit, fallback) => (canvas) => {
    canvas.toBlob(async (blob) => {
      if (!blob) return;

      const sent = await tryRequest("session.setWallpaper", { fit }, blob);

      if (!sent.ok && typeof fallback === "function") fallback(canvas);
    }, "image/png");
  };

  hooks.setWallpaperCentered = setWallpaper(
    "center",
    defaults.setWallpaperCentered
  );
  hooks.setWallpaperTiled = setWallpaper("tile", defaults.setWallpaperTiled);

  window.storage_quota_exceeded = () => {
    // empty
  };

  const shownItems = document.createElement("style");

  shownItems.textContent = [
    'tr.menu-item[aria-label="Save As"] { display: table-row; }',
    'tr.menu-item[aria-label="Help Topics"] { display: table-row; }',
    'tr.menu-item[aria-label="Help Topics"] + .menu-row { display: table-row; }',
  ].join("\n");
  document.head.append(shownItems);


  const DRAWING_KEY = "autonomi-os-drawing";
  const ID_PATTERN = /^[\da-f]{32}$/;
  let drawing;

  const crcTable = (() => {
    const table = new Uint32Array(256);

    for (let index = 0; index < 256; index += 1) {
      let crc = index;

      for (let bit = 0; bit < 8; bit += 1) {
        crc = crc & 1 ? 0xed_b8_83_20 ^ (crc >>> 1) : crc >>> 1;
      }
      table[index] = crc >>> 0;
    }

    return table;
  })();

  const crc32 = (bytes) => {
    let crc = 0xff_ff_ff_ff;

    for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);

    return (crc ^ 0xff_ff_ff_ff) >>> 0;
  };

  const isPng = (bytes) =>
    bytes.length > 33 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47;

  const drawingIdOf = (bytes) => {
    if (!isPng(bytes)) return;

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    for (let at = 8; at + 12 <= bytes.length;) {
      const length = view.getUint32(at);
      const type = String.fromCodePoint(...bytes.subarray(at + 4, at + 8));

      if (type === "tEXt" && length === DRAWING_KEY.length + 33) {
        const text = String.fromCodePoint(
          ...bytes.subarray(at + 8, at + 8 + length)
        );
        const [key, value] = text.split("\0");

        if (key === DRAWING_KEY && ID_PATTERN.test(value)) return value;
      }
      if (type === "IDAT" || type === "IEND") return;
      at += 12 + length;
    }
  };

  const withDrawingId = (bytes, id) => {
    const text = Uint8Array.from(`${DRAWING_KEY}\0${id}`, (character) =>
      character.codePointAt(0)
    );
    const chunk = new Uint8Array(12 + text.length);
    const view = new DataView(chunk.buffer);

    view.setUint32(0, text.length);
    chunk.set([0x74, 0x45, 0x58, 0x74], 4);
    chunk.set(text, 8);
    view.setUint32(8 + text.length, crc32(chunk.subarray(4, 8 + text.length)));

    const out = new Uint8Array(bytes.length + chunk.length);

    out.set(bytes.subarray(0, 33), 0);
    out.set(chunk, 33);
    out.set(bytes.subarray(33), 33 + chunk.length);

    return out;
  };

  const newId = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, "0")
    ).join("");

  const ADDRESS = /^(?:(?:autonomi|ant):\/\/)?(?:0x)?([\da-f]{64})\/?$/i;
  const addressOf = (text) => {
    const [, hex] = ADDRESS.exec(String(text).trim()) || [];

    return hex ? hex.toLowerCase() : undefined;
  };

  const say = (text) => {
    if (typeof $status_text !== "undefined" && $status_text) {
      $status_text.text(text);
    }
  };

  const tell = (title, html) => {
    if (typeof showMessageBox === "function") {
      showMessageBox({ messageHTML: html, title });
    } else {
      say(title);
    }
  };

  const escapeHtml = (text) =>
    String(text).replace(
      /[&<>"']/g,
      (character) => `&#${character.codePointAt(0)};`
    );

  const failed = (what, error) => {
    say("");
    if (error && error.code === "cancelled") return;
    tell(
      what,
      `<p>${escapeHtml(error && error.message ? error.message : "Something went wrong.")}</p>`
    );
  };

  const canvasPng = () =>
    new Promise((resolve, reject) => {
      if (typeof main_canvas === "undefined" || !main_canvas) {
        reject(new Error("There is no picture to save."));
        return;
      }
      main_canvas.toBlob((blob) => {
        if (blob) {
          blob
            .arrayBuffer()
            .then((buffer) => resolve(new Uint8Array(buffer)))
            .catch(reject);
        } else reject(new Error("The picture could not be made into a PNG."));
      }, "image/png");
    });

  const pngName = () => `${currentFileName().replace(/\.[^.]+$/, "")}.png`;

  const saveVersion = async (id, isNew) => {
    const what = isNew ? "Save new to Autonomi" : "Update on Autonomi";

    try {
      say(
        "Saving to Autonomi: your wallet signs a message, and the OS shows the price first…"
      );

      const bytes = withDrawingId(await canvasPng(), id);
      const saved = await os.request(
        "autonomi.pointer.update",
        {
          bytes: bytes.buffer,
          contentType: "image/png",
          id,
          name: pngName(),
        },
        [bytes.buffer]
      );

      drawing = { id, pointer: saved.pointer };
      say("Saved to Autonomi.");
      tell(
        what,
        `<p>${isNew ? "Saved." : "Saved as the newest version."} The drawing's address, which always opens its newest version:</p><p><input class="inset-deep" readonly style="width: 420px; font-family: monospace;" value="${escapeHtml(saved.pointer)}"></p><p>This version on its own: <code style="font-size: 11px;">${escapeHtml(saved.address)}</code></p>`
      );
    } catch (error) {
      failed(what, error);
    }
  };

  const saveNewToAutonomi = () => saveVersion(newId(), true);

  const updateOnAutonomi = () => {
    if (!drawing || !drawing.id) {
      tell(
        "Update on Autonomi",
        "<p>This drawing is not on Autonomi yet. Use Save new to Autonomi first: later versions are saved behind the same address with Update.</p>"
      );
      return;
    }
    saveVersion(drawing.id, false);
  };

  const openAddress = async (address) => {
    try {
      say("Opening from Autonomi…");

      let target = address;
      let pointer;

      try {
        const resolved = await os.request("autonomi.pointer.resolve", {
          address,
        });

        if (resolved && typeof resolved.address === "string") {
          target = resolved.address;
          pointer = address;
        }
      } catch (error) {
        if (!error || error.code !== "not-found") throw error;
      }

      const { bytes } = await os.request("autonomi.download", {
        address: target,
        maxBytes: 64 * 1024 * 1024,
      });
      const data = new Uint8Array(bytes);
      const id = drawingIdOf(data);

      open_from_file(new File([data], `drawing-${address.slice(0, 8)}.png`));
      drawing = id ? { id, pointer } : undefined;
      say(pointer ? "Opened the newest version of the drawing." : "Opened.");
    } catch (error) {
      failed("Open from Autonomi", error);
    }
  };

  const openFromAutonomi = () => {
    if (typeof $DialogWindow !== "function") return;

    const $w = new $DialogWindow().addClass("horizontal-buttons");

    $w.title("Open from Autonomi");
    $w.$main.html(`
      <div style="padding: 10px;">
        <label style="display: block; margin-bottom: 5px;" for="autonomi-address">The Autonomi address of a drawing (its pointer) or of a picture:</label>
        <input type="text" value="" id="autonomi-address" class="inset-deep" spellcheck="false" placeholder="Autonomi Address" style="width: 420px; font-family: monospace;"/>
      </div>
    `);

    const $input = $w.$main.find("#autonomi-address");
    const go = () => {
      const address = addressOf($input.val());

      if (!address) {
        if (typeof show_error_message === "function") {
          show_error_message(
            "That is not an Autonomi address: 64 hex digits, or an autonomi:// link."
          );
        }
        return;
      }
      $w.close();
      openAddress(address);
    };

    $input.on("keydown", (event) => {
      if (event.key === "Enter") go();
    });
    $w.$Button(localize("Open"), go);
    $w.$Button(localize("Cancel"), () => $w.close());
    $w.center();
    $input[0].focus();
  };

  if (
    typeof menus === "object" &&
    typeof MenuBar === "function" &&
    typeof menu_bar === "object"
  ) {
    const fileMenu = menus[localize("&File")];
    const saveAs = Array.isArray(fileMenu)
      ? fileMenu.findIndex(
          (entry) => entry && entry.item === localize("Save &As")
        )
      : -1;

    if (saveAs >= 0) {
      fileMenu.splice(
        saveAs + 1,
        0,
        MENU_DIVIDER,
        {
          action: openFromAutonomi,
          description:
            "Opens a drawing or a picture from the Autonomi network by its address.",
          item: "Open from Au&tonomi…",
        },
        {
          action: saveNewToAutonomi,
          description:
            "Saves the picture to the Autonomi network behind a new address of your own.",
          item: "Save ne&w to Autonomi",
        },
        {
          action: updateOnAutonomi,
          description:
            "Saves the picture as the newest version behind its Autonomi address.",
          item: "&Update on Autonomi",
        }
      );

      const rebuilt = MenuBar(menus);

      menu_bar.element.replaceWith(rebuilt.element);
      if (typeof menu_bar.setKeyboardScope === "function") {
        menu_bar.setKeyboardScope();
      }
      if (typeof rebuilt.closeMenus === "function") {
        menu_bar.closeMenus = rebuilt.closeMenus;
      }
      if (typeof $ === "function" && typeof $status_text !== "undefined") {
        $(rebuilt.element).on("info", (event) => {
          $status_text.text(event.detail?.description ?? "");
        });
        $(rebuilt.element).on("default-info", () => {
          $status_text.default();
        });
      }
    }
  }

  if (typeof window.file_new === "function") {
    const fileNew = window.file_new;

    window.file_new = (...args) => {
      drawing = undefined;

      return fileNew(...args);
    };
  }

  if (
    typeof window.file_open === "function" &&
    typeof open_from_file === "function"
  ) {
    window.file_open = async () => {
      const { file, fileHandle } = await hooks.showOpenFileDialog({
        formats: window.image_formats,
      });
      const id = drawingIdOf(new Uint8Array(await file.arrayBuffer()));

      drawing = id ? { id } : undefined;
      open_from_file(file, fileHandle);
    };
  }

  const openFile = (file) => {
    if (!isPickedFile(file) || typeof open_from_file !== "function") return;

    const id = drawingIdOf(new Uint8Array(file.bytes));

    drawing = id ? { id } : undefined;
    open_from_file(
      new File([file.bytes], file.name),
      typeof file.handle === "string" ? file.handle : undefined
    );
  };

  if (typeof os.on === "function") {
    os.on("launch", (event) => openFile(event.file));
    os.on("open-file", (event) => openFile(event.file));
    os.on("drop", (event) => {
      if (Array.isArray(event.files)) openFile(event.files[0]);
    });
  }
})();
