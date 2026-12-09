/* eslint-disable typescript/no-unsafe-argument, typescript/no-unsafe-call, typescript/no-unsafe-member-access, unicorn/prefer-module */
(() => {
  "use strict";

  const { DXBall: game, os } = window;

  if (
    !os ||
    typeof os.on !== "function" ||
    !os.files ||
    typeof os.files.read !== "function" ||
    !game ||
    typeof game.init !== "function"
  ) {
    return;
  }

  const LEVEL_FILE = "default.bds";
  const FRAME_MS = 1000 / 60;
  const LEVEL_SIZE = 400;
  const RECORDS_KEY = "records";
  const TEXT_CHUNK = 8192;

  const readRecords = () => {
    try {
      const stored = localStorage.getItem(RECORDS_KEY);

      return typeof stored === "string" ? stored : "";
    } catch {
      return "";
    }
  };

  let records = readRecords();

  const saveRecords = (name, score) => {
    if (typeof name === "string" && name !== "") {
      records = `${records ? `${records}\r` : ""}#&${String(score)}&${name}`
        .split("\r")
        .map((record) => record.split("&"))
        .sort(([, scoreA], [, scoreB]) => Number(scoreB) - Number(scoreA))
        .map(
          ([, recordScore, recordName], index) =>
            `${index}&${recordScore}&${recordName}`
        )
        .join("\r");

      try {
        localStorage.setItem(RECORDS_KEY, records);
      } catch (error) {
        console.error(
          `[dx-ball] could not keep the high scores: ${String(error && error.message)}`
        );
      }
    }

    return `${records}\r`;
  };

  const toText = (bytes) => {
    let text = "";

    for (let start = 0; start < bytes.length; start += TEXT_CHUNK) {
      text += String.fromCodePoint(
        ...bytes.subarray(start, start + TEXT_CHUNK)
      );
    }

    return text;
  };

  const nativeFrame = window.requestAnimationFrame.bind(window);
  let nextFrameAt = 0;

  window.requestAnimationFrame = (callback) =>
    nativeFrame(function paced(now) {
      if (now + 1 < nextFrameAt) {
        nativeFrame(paced);
        return;
      }
      nextFrameAt = Math.max(nextFrameAt, now - FRAME_MS) + FRAME_MS;
      callback(now);
    });

  const start = async () => {
    const bytes = new Uint8Array(await os.files.read(LEVEL_FILE));

    if (bytes.length === 0 || bytes.length % LEVEL_SIZE !== 0) {
      throw new Error(`${LEVEL_FILE} does not hold whole levels`);
    }

    game.levels = toText(bytes);
    game.init(() => {
      // empty
    }, saveRecords);
  };

  os.on("focus", () => window.focus());

  start().catch((error) => {
    console.error(
      `[dx-ball] could not start the game: ${String(error && error.message)}`
    );
  });
})();
