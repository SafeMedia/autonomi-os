/* eslint-disable typescript/no-unsafe-argument, typescript/no-unsafe-assignment, typescript/no-unsafe-call, typescript/no-unsafe-member-access, typescript/no-unsafe-return, unicorn/consistent-function-scoping, unicorn/prefer-module */
(() => {
  "use strict";

  const { os } = window;
  const byId = (id) => document.querySelector(`#${id}`);
  const log = byId("log");
  const summary = byId("summary");
  const MOST_LINES = 50;
  let objectUrl = "";
  let reading;
  let sending;

  const say = (text) => {
    summary.textContent = text;
  };
  const sizeText = (bytes) => {
    if (bytes < 1024) return `${bytes} bytes`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;

    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  };
  const line = ({ loaded, phase, total }) => {
    const item = document.createElement("li");

    item.textContent = total
      ? `${phase}: ${sizeText(loaded || 0)} of ${sizeText(total)}`
      : phase;
    log.append(item);
    while (log.children.length > MOST_LINES) log.firstElementChild.remove();
  };
  const failure = (error) =>
    [
      error && error.code ? `${error.code}:` : "",
      error && error.message ? error.message : String(error),
      error && error.size > 0 ? `(${sizeText(error.size)})` : "",
    ]
      .filter(Boolean)
      .join(" ");
  const address = () => byId("address").value.trim();

  const show = (bytes, contentType) => {
    const player = byId("player");
    const picture = byId("picture");
    const playable = /^(?:audio|video)\//.test(contentType);
    const shown = /^image\/(?:avif|bmp|gif|jpeg|png|webp)$/.test(contentType);

    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = "";
    player.hidden = true;
    picture.hidden = true;
    if (!playable && !shown) return;

    objectUrl = URL.createObjectURL(new Blob([bytes], { type: contentType }));

    const element = playable ? player : picture;

    element.src = objectUrl;
    element.hidden = false;
  };

  const readsRunning = (running) => {
    byId("cancel").disabled = !running;
    byId("head").disabled = running;
    byId("download").disabled = running;
  };

  if (!os || !os.autonomi) {
    say("This page runs inside Autonomi OS, as a pack.");
    return;
  }

  byId("head").addEventListener("click", async () => {
    reading = new AbortController();
    readsRunning(true);
    log.textContent = "";
    say("Reading the file's head…");
    try {
      const { contentType, size } = await os.autonomi.head(address(), {
        signal: reading.signal,
      });

      say(`${sizeText(size)}, ${contentType}.`);
    } catch (error) {
      say(failure(error));
    } finally {
      reading = undefined;
      readsRunning(false);
    }
  });

  byId("download").addEventListener("click", async () => {
    reading = new AbortController();
    readsRunning(true);
    log.textContent = "";
    say("Downloading…");
    try {
      const { bytes, contentType, size } = await os.autonomi.download(
        address(),
        { onProgress: line, signal: reading.signal }
      );

      say(`Downloaded ${sizeText(size)}, ${contentType}.`);
      show(bytes, contentType);
    } catch (error) {
      say(failure(error));
    } finally {
      reading = undefined;
      readsRunning(false);
    }
  });

  byId("cancel").addEventListener("click", () => {
    if (reading) reading.abort();
  });

  byId("browse").addEventListener("click", async () => {
    try {
      await os.request("shell.open", { url: `autonomi://${address()}` });
    } catch (error) {
      say(failure(error));
    }
  });

  byId("file").addEventListener("change", () => {
    byId("upload").disabled = byId("file").files.length === 0 || !!sending;
  });

  byId("upload").addEventListener("click", async () => {
    const [file] = byId("file").files;

    if (!file || sending) return;

    sending = new AbortController();
    byId("upload").disabled = true;
    byId("stop").disabled = false;
    log.textContent = "";
    say(`Uploading ${file.name}…`);
    try {
      const { address: uploaded, size } = await os.autonomi.upload(
        {
          bytes: await file.arrayBuffer(),
          contentType: file.type || undefined,
          name: file.name,
        },
        { onProgress: line, signal: sending.signal }
      );

      byId("address").value = uploaded;
      say(`Uploaded ${sizeText(size)}: ${uploaded}`);
    } catch (error) {
      say(failure(error));
    } finally {
      sending = undefined;
      byId("stop").disabled = true;
      byId("upload").disabled = byId("file").files.length === 0;
    }
  });

  byId("stop").addEventListener("click", () => {
    if (sending) sending.abort();
  });
})();
