/* eslint-disable typescript/no-unsafe-argument, typescript/no-unsafe-assignment, typescript/no-unsafe-call, typescript/no-unsafe-member-access, unicorn/consistent-function-scoping, unicorn/prefer-module */
(() => {
  "use strict";

  const { os } = window;
  const game = window.Module;

  if (!os || typeof os.on !== "function") return;
  if (!game || typeof game.callMain !== "function") {
    console.error("[quake3] Quake3Game.js did not load");
    return;
  }

  const CONFIG_KEY = "q3config.cfg";
  const CONFIG_PATH = "/base/baseq3/q3config.cfg";
  const CONFIG_MAX_LENGTH = 64 * 1024;
  const SAVE_INTERVAL_MS = 30 * 1000;
  const QUIT_MESSAGE = "SDL_Quit called";

  let quitting = false;

  const report = (what, error) =>
    console.error(`[quake3] ${what}: ${String(error && error.message)}`);

  const isConfig = (text) =>
    typeof text === "string" &&
    text.length > 0 &&
    text.length <= CONFIG_MAX_LENGTH;

  const storedConfig = () => {
    let text;

    try {
      text = window.localStorage.getItem(CONFIG_KEY);
    } catch {
      // empty
    }

    return isConfig(text) ? text : undefined;
  };

  const saveConfig = () => {
    const fs = window.FS;
    let text;

    if (!fs || typeof fs.readFile !== "function") return;
    try {
      text = fs.readFile(CONFIG_PATH, { encoding: "utf8" });
    } catch {
      return;
    }
    if (!isConfig(text)) return;
    try {
      if (window.localStorage.getItem(CONFIG_KEY) !== text) {
        window.localStorage.setItem(CONFIG_KEY, text);
      }
    } catch (error) {
      report("could not keep the settings", error);
    }
  };

  const saved = storedConfig();

  if (saved !== undefined) window.profileData = saved;
  window.clearProfileData = () => {
    window.profileData = undefined;
  };

  const closeWindow = () => {
    if (os.window && typeof os.window.close === "function") {
      os.window
        .close()
        .catch((error) => report("could not close the window", error));
    } else {
      window.close();
    }
  };

  const quit = () => {
    if (quitting) return;
    quitting = true;
    saveConfig();
    closeWindow();
  };

  const stop = () => {
    quitting = true;
    saveConfig();
    if (typeof game.exit !== "function") return;
    try {
      game.exit(0);
    } catch {
      // empty
    }
  };

  const { print } = game;

  game.print = (text) => {
    if (String(text).startsWith(QUIT_MESSAGE)) quit();
    if (typeof print === "function") print(text);
  };

  os.on("closing", stop);
  os.on("focus", () => {
    window.focus();
    if (game.canvas) game.canvas.focus({ preventScroll: true });
  });
  window.setInterval(saveConfig, SAVE_INTERVAL_MS);

  try {
    game.callMain([]);
  } catch (error) {
    report("the game did not start", error);
  }
})();
