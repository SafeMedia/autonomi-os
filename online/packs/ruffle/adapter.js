/* eslint-disable unicorn/no-null, consistent-return, typescript/no-unsafe-argument, typescript/no-unsafe-assignment, typescript/no-unsafe-call, typescript/no-unsafe-member-access, typescript/no-unsafe-return, unicorn/consistent-function-scoping, unicorn/prefer-module, no-await-in-loop */
(() => {
  "use strict";

  const { os, RufflePlayer: ruffle } = window;

  if (
    !os ||
    typeof os.on !== "function" ||
    !ruffle ||
    typeof ruffle.newest !== "function"
  ) {
    return;
  }

  const APP_NAME = "Flash Player";
  const NAME_MAX_LENGTH = 255;
  const ADDRESS = /^(?:(?:autonomi|ant):\/\/)?(?:0x)?([0-9a-f]{64})\/?$/i;
  const MAX_MOVIE_BYTES = 256 * 1024 * 1024;
  const MOVIE_HEADS = new Set(["FWS", "CWS", "ZWS"]);
  const MOVIE_FILE = /\.(?:swf|spl)$/i;
  const SUGGESTED_FOLDER = "/Users/Public/Documents/Flash";
  const DOWNLOADS_CATALOG = "Downloaded Flash.json";
  const DOWNLOADS_TITLE = "Downloaded Flash";
  const CATALOG_KIND = "flash";
  const MAX_CATALOG_BYTES = 16 * 1024 * 1024;
  const CATALOG_FILE_TYPES = [".json"];
  const IMPORTED_TITLE = "Flash catalog";
  const IMPORT_TITLE_MAX_LENGTH = 200;
  const RECENT_KEY = "flash-recent";
  const RECENT_MOST = 12;
  const IMPORTED_KEY = "flash-imported";
  const IMPORTED_MOST = 200;
  const THUMBS_KEY = "flash-thumbs";
  const THUMBS_MOST = 60;
  const THUMB_WIDTH = 240;
  const THUMB_TRIES_MS = [3000, 6000, 12_000];
  const NOT_ADDRESS_TEXT =
    "That is not an Autonomi address: 64 hex digits, or an autonomi:// link.";
  const FINDING_TEXT = "Finding the file on the Autonomi network…";
  const DOWNLOADING_TEXT = "Downloading…";
  const NOT_MOVIE_TEXT =
    "The file at that address is not a Flash movie (a SWF or SPL file).";
  const NOT_DOWNLOADED_TEXT = "The file could not be downloaded.";
  const OPENING_TEXT = "Opening…";
  const STARTING_TEXT = "Starting…";
  const CANCEL_TEXT = "Cancel";
  const BACK_TEXT = "◀ Library";
  const READY_TEXT =
    "On the Autonomi network: nothing is downloaded until you press Play.";
  const OPENING_MOVIE_TEXT = "Opening the shared movie…";
  const OPENING_CATALOG_TEXT = "Opening the shared catalog…";
  const NOT_SHARED_TEXT = "The Share window could not be opened.";
  const SHARE_TEXT = "Share";
  const IMPORT_TEXT = "Import";
  const TRY_AGAIN_TEXT = "Try again";
  const FROM_LINK_TEXT = "From a link: not in your Flash folder";
  const NO_LINKED_MOVIES_TEXT = "This catalog lists no movies.";
  const WAIT_HINT_TEXT =
    "Files on the Autonomi network can take a minute to arrive.";
  const KEPT_HINT_TEXT = `${WAIT_HINT_TEXT} This one is then kept in your Flash folder and opens at once next time.`;
  const NO_ITEMS_TEXT =
    "No Flash files here yet. Put SWF files in your folder, download one with Download from Autonomi, or import a Flash catalog into the folder.";
  const NO_OWN_FILES_TEXT =
    "None of your own yet: SWF files you put in your Flash folder show here. A movie you play from a catalog is kept in the folder too, and shows with its catalog.";
  const UPLOAD_HINT_TEXT =
    "Choose Upload on a file of your folder to add it to Autonomi. The OS shows the price first.";
  const HIDE_TEXT = "Hide";
  const SHOW_TEXT = "Show";
  const NOT_HIDDEN_TEXT = "The catalog could not be hidden.";
  const NOT_SHOWN_TEXT = "The catalog could not be shown again.";
  const IMPORTING_TEXT = "Downloading the catalog…";
  const NO_FOLDER_TO_IMPORT_TEXT =
    "Choose your Flash folder first: imported catalogs are kept there.";
  const NOT_CATALOG_TEXT = "That file is not a Flash catalog.";
  const NOT_IMPORTED_TEXT = "The catalog could not be downloaded.";
  const NOT_OPENED_TEXT = "The file could not be opened.";
  const NOT_SAVED_TEXT = "The catalog could not be saved in your folder.";
  const NO_FOLDER_CHOSEN_TEXT = "No folder was chosen.";
  const CATALOGS_TEXT = "Catalogs";
  const EDIT_TEXT = "Edit";
  const REMOVE_TEXT = "Remove";
  const HIDDEN_CATALOGS_TEXT = "Hidden catalogs";
  const WITH_THE_OS_TEXT = "Comes with the OS";
  const NO_CATALOGS_TEXT =
    "No Flash catalogs in your folder yet: Import Flash catalog brings one in, and the Catalog Crafter makes one (kind Flash, saved into your Flash folder).";
  const NOT_EDITED_TEXT =
    "The catalog could not be opened in the Catalog Crafter.";
  const NOT_REMOVED_TEXT = "The catalog's file could not be deleted.";
  const JSON_LEAD = new Set([0x09, 0x0a, 0x0d, 0x20, 0xbb, 0xbf, 0xef]);
  const hiddenText = (count) => `Show hidden catalogs (${count})`;
  const countText = (count) => `${count} ${count === 1 ? "movie" : "movies"}`;
  const removeQuestion = (title, name) =>
    `Remove ${title}? Its file, ${name}, is deleted from your Flash folder.`;
  const removedText = (title) => `Removed ${title}.`;
  const otherKindText = (kind) =>
    `That is a ${kind} catalog, not a Flash catalog.`;
  const catalogTooLargeText = (size) =>
    `The file is ${Math.ceil(size / 1024 / 1024)} MB; a Flash catalog is at most 16 MB.`;
  const importedText = (title, count) =>
    `Imported ${title} (${countText(count)}) into your folder.`;
  const alreadyImportedText = (name) =>
    `That catalog is in your folder already, as ${name}.`;
  const tooLargeText = (size) =>
    `The file is ${Math.ceil(size / 1024 / 1024)} MB; the Flash Player plays files up to 256 MB.`;
  const alreadyText = (address) =>
    `That file is on Autonomi already, at ${address.slice(0, 8)}…${address.slice(-4)}: nothing to upload or pay.`;
  const uploadedText = (address) => `Uploaded. Its address: ${address}`;

  ruffle.config = {
    allowScriptAccess: false,
    autoplay: "on",
    backgroundColor: "#000000",
    contextMenu: "off",
    letterbox: "on",
    menu: false,
    polyfills: false,
    splashScreen: false,
    unmuteOverlay: "hidden",
  };

  const $ = (selector) => document.querySelector(selector);
  const message = $("#message");
  const form = $("#address-form");
  const addressBox = $("#address");
  const status = $("#status");
  const scroller = $(".screen");
  const shelves = $("#shelves");
  const setup = $("#setup");
  const playbar = $("#playbar");
  const playing = $("#playing");
  const sharePlaying = $("#share");
  const uploadMode = $("#upload-mode");
  const downloadMode = $("#download-mode");
  const importMode = $("#import-mode");
  const importForm = $("#import-form");
  const importBox = $("#import-address");
  const importButton = $("#import-button");
  const chooseCatalog = $("#import-file");
  const loading = $("#loading");
  const loadingCover = $("#loading-cover");
  const loadingTitle = $("#loading-title");
  const loadingStatus = $("#loading-status");
  const loadingMeter = $("#loading-meter");
  const loadingTime = $("#loading-time");
  const loadingHint = $("#loading-hint");
  const retryButton = $("#loading-retry");
  const cancelButton = $("#loading-cancel");
  const playButton = $("#loading-play");
  const shareReady = $("#loading-share");
  const hiddenCatalogs = $("#hidden-catalogs");
  const hiddenSummary = $("#hidden-catalogs summary");
  const hiddenList = $("#hidden-catalogs ul");
  const catalogsView = $("#catalogs");
  const catalogsMode = $("#catalogs-mode");
  const openingView = $("#opening");
  const openingLine = $("#opening-text");
  let player;
  let volumeBeforeMute;
  let fetching;
  let loadToken = 0;
  let loadAgain;
  let loadStarted = 0;
  let loadClock;
  let loadFrom;
  let folder;
  let uploading = false;
  let importing = false;
  let renderToken = 0;
  let focusNext;
  let shelfNext;
  let saving = Promise.resolve();
  const waiting = [];
  let view = "library";
  let hiddenCount = 0;
  let linked;
  let linkToken = 0;
  let sharing;
  let linkedCatalog;
  let opening;
  const canDownload = Boolean(
    os.autonomi &&
    typeof os.autonomi.head === "function" &&
    typeof os.autonomi.download === "function"
  );
  const canUpload = Boolean(
    os.autonomi && typeof os.autonomi.upload === "function"
  );
  const canFolder = Boolean(
    os.folders && typeof os.folders.pick === "function"
  );
  const canPick = typeof os.request === "function";
  const canResolve = Boolean(
    os.autonomi &&
    os.autonomi.pointer &&
    typeof os.autonomi.pointer.resolve === "function"
  );
  const canDefaults = Boolean(
    os.catalogs && typeof os.catalogs.defaults === "function"
  );
  const canEdit = Boolean(
    os.catalogs && typeof os.catalogs.edit === "function"
  );
  const canShare = Boolean(os.share && typeof os.share.open === "function");

  const isLaunchFile = (value) =>
    Boolean(value) &&
    typeof value.name === "string" &&
    value.bytes instanceof ArrayBuffer;

  const safeName = (name, fallback = "movie.swf") =>
    name
      .replaceAll(/[\0/\\]/g, "_")
      .trim()
      .slice(0, NAME_MAX_LENGTH) || fallback;

  const say = (text) => {
    if (status) status.textContent = text;
  };

  const addressOf = (text) => {
    const [, hex] = ADDRESS.exec(String(text).trim()) || [];

    return hex ? hex.toLowerCase() : undefined;
  };

  const isMovie = (bytes) =>
    bytes.length >= 3 &&
    MOVIE_HEADS.has(String.fromCodePoint(...bytes.subarray(0, 3)));

  const isJsonFile = (file) => {
    const bytes = new Uint8Array(file.bytes);

    if (isMovie(bytes)) return false;
    if (/\.json$/i.test(file.name)) return true;

    const first = bytes.find((byte) => !JSON_LEAD.has(byte));

    return first === 0x7b || first === 0x5b;
  };

  const percentOf = (loaded, total) =>
    total > 0 ? ` ${Math.min(100, Math.floor((loaded / total) * 100))}%` : "";

  const titleOf = (name) => name.replace(/\.[^.]+$/, "");

  const shortAddress = (address) =>
    `${address.slice(0, 8)}…${address.slice(-8)}`;

  const ownTitleOf = (title, address) =>
    typeof title === "string" &&
    title !== shortAddress(address) &&
    title !== address.slice(0, 12)
      ? title
      : undefined;

  const shareOf = (address, title) =>
    ownTitleOf(title, address) ? { address, title } : { address };


  const readRecent = () => {
    try {
      const list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");

      return Array.isArray(list)
        ? list.filter(
            (entry) =>
              entry &&
              typeof entry.title === "string" &&
              entry.source &&
              (typeof entry.source.address === "string" ||
                typeof entry.source.path === "string")
          )
        : [];
    } catch {
      return [];
    }
  };

  const sameSource = (one, other) =>
    one.address
      ? one.address === other.address
      : Boolean(one.path) && one.path === other.path;

  const noteRecent = (entry) => {
    const next = [
      { ...entry, at: Date.now() },
      ...readRecent().filter(({ source }) => !sameSource(source, entry.source)),
    ].slice(0, RECENT_MOST);

    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // empty
    }
  };

  const fingerprintOf = (bytes) => {
    let hash = 0;

    for (const byte of bytes) {
      hash = (hash * 257 + byte + 1) % 4_294_967_291;
    }

    return hash.toString(16);
  };

  const readImported = () => {
    try {
      const list = JSON.parse(localStorage.getItem(IMPORTED_KEY) || "[]");

      return Array.isArray(list)
        ? list.filter(
            (entry) =>
              entry &&
              typeof entry.name === "string" &&
              typeof entry.address === "string" &&
              typeof entry.size === "number" &&
              typeof entry.print === "string"
          )
        : [];
    } catch {
      return [];
    }
  };

  const noteImported = (name, address, bytes) => {
    const next = [
      ...(address
        ? [{ address, name, print: fingerprintOf(bytes), size: bytes.length }]
        : []),
      ...readImported().filter((entry) => entry.name !== name),
    ].slice(0, IMPORTED_MOST);

    try {
      localStorage.setItem(IMPORTED_KEY, JSON.stringify(next));
    } catch {
      // empty
    }
  };


  const thumbKeyOf = (source) => {
    if (!source) return;
    if (source.address) return `a:${source.address}`;
    if (source.path) return `p:${source.path}`;
    if (source.name && folder && typeof folder.folder === "string") {
      return `p:${folder.folder.replace(/\/$/, "")}/${source.name}`;
    }
  };

  const readThumbs = () => {
    try {
      const list = JSON.parse(localStorage.getItem(THUMBS_KEY) || "[]");

      return Array.isArray(list)
        ? list.filter(
            (entry) =>
              Array.isArray(entry) &&
              typeof entry[0] === "string" &&
              typeof entry[1] === "string" &&
              entry[1].startsWith("data:image/")
          )
        : [];
    } catch {
      return [];
    }
  };

  const thumbOf = (source) => {
    const key = thumbKeyOf(source);

    if (key) return (readThumbs().find(([kept]) => kept === key) || [])[1];
  };

  const keepThumb = (key, url) => {
    const next = [
      [key, url],
      ...readThumbs().filter(([kept]) => kept !== key),
    ].slice(0, THUMBS_MOST);

    try {
      localStorage.setItem(THUMBS_KEY, JSON.stringify(next));
    } catch {
      // empty
    }
  };

  const hasContent = (context, width, height) => {
    try {
      const { data } = context.getImageData(0, 0, width, height);
      const step = Math.max(4, Math.floor(data.length / 4 / 400) * 4);
      const [red, green, blue] = data;

      for (let at = step; at < data.length; at += step) {
        if (
          Math.abs(data[at] - red) +
            Math.abs(data[at + 1] - green) +
            Math.abs(data[at + 2] - blue) >
          24
        ) {
          return true;
        }
      }
    } catch {
      // empty
    }

    return false;
  };

  const grabFrame = (target) => {
    const source =
      target && target.shadowRoot && target.shadowRoot.querySelector("canvas");

    if (!source || !source.width || !source.height) return;

    const canvas = document.createElement("canvas");
    const height = Math.max(
      1,
      Math.round((THUMB_WIDTH * source.height) / source.width)
    );
    const context = canvas.getContext("2d");

    if (!context) return;
    canvas.width = THUMB_WIDTH;
    canvas.height = height;
    try {
      context.drawImage(source, 0, 0, THUMB_WIDTH, height);
    } catch {
      return;
    }

    if (hasContent(context, THUMB_WIDTH, height)) {
      return canvas.toDataURL("image/jpeg", 0.8);
    }
  };

  let playToken = 0;

  const captureLater = (source) => {
    const key = thumbKeyOf(source);

    if (!key || thumbOf(source)) return;

    const token = playToken;
    const tryAt = (index) => {
      if (index >= THUMB_TRIES_MS.length) return;
      setTimeout(
        () => {
          if (token !== playToken || !player) return;
          requestAnimationFrame(() => {
            if (token !== playToken || !player) return;

            const url = grabFrame(player);

            if (url) keepThumb(key, url);
            else tryAt(index + 1);
          });
        },
        THUMB_TRIES_MS[index] - (index > 0 ? THUMB_TRIES_MS[index - 1] : 0)
      );
    };

    tryAt(0);
  };

  const tileColors = (title) => {
    let hash = 0;

    for (const character of title) {
      hash = (hash * 31 + (character.codePointAt(0) || 0)) % 360;
    }

    return [`hsl(${hash} 70% 42%)`, `hsl(${(hash + 40) % 360} 75% 28%)`];
  };

  const coverOf = (item) => {
    const cover = document.createElement("span");
    const [start, end] = tileColors(item.title);
    const picture =
      typeof item.cover === "string" && item.cover.startsWith("data:image/")
        ? item.cover
        : thumbOf(item.source);

    cover.className = "cover";
    cover.style.background = `linear-gradient(135deg, ${start}, ${end})`;
    if (picture) {
      const image = document.createElement("img");

      image.alt = "";
      image.src = picture;
      cover.append(image);
    } else {
      const letter = document.createElement("span");

      letter.className = "letter";
      letter.setAttribute("aria-hidden", "true");
      letter.textContent = item.title.trim().charAt(0).toUpperCase() || "?";
      cover.append(letter);
    }

    return cover;
  };


  const ensurePlayer = () => {
    if (!player) {
      player = ruffle.newest().createPlayer();
      document.body.append(player);
    }

    return player;
  };

  const openBox = () => {
    if (form && !form.hidden) return addressBox;
    if (importForm && !importForm.hidden && canDownload) return importBox;
  };

  const showLibrary = (shown) => {
    if (message) message.hidden = !shown;
    if (playbar) playbar.hidden = shown;

    const box = shown ? openBox() : undefined;

    if (box) box.focus({ preventScroll: true });
  };

  const toggleRow = (button, row, focused) => {
    const shown = row.hidden;

    row.toggleAttribute("hidden", !shown);
    button.setAttribute("aria-pressed", String(shown));
    if (shown && focused) focused.focus({ preventScroll: true });
  };

  const applyView = () => {
    const library = view === "library";
    const onShelves = library && !opening;

    if (shelves) shelves.hidden = !onShelves;
    if (setup) setup.hidden = !onShelves || Boolean(folder) || !canFolder;
    if (hiddenCatalogs) hiddenCatalogs.hidden = !onShelves || hiddenCount === 0;
    if (catalogsView) catalogsView.hidden = library || Boolean(opening);
    if (openingView) openingView.hidden = !opening;
    if (catalogsMode) {
      catalogsMode.setAttribute("aria-pressed", String(!library));
    }
  };

  const setView = (next) => {
    if (view === next) return;
    view = next;
    opening = undefined;
    applyView();
    if (next === "catalogs") {
      if (catalogsView) catalogsView.focus({ preventScroll: true });
    } else if (catalogsMode) {
      catalogsMode.focus({ preventScroll: true });
    }
  };

  const endOpening = () => {
    if (!opening) return;
    opening = undefined;
    applyView();
  };


  const stopClock = () => {
    if (loadClock) clearInterval(loadClock);
    loadClock = undefined;
  };

  const showClock = () => {
    const seconds = Math.floor((Date.now() - loadStarted) / 1000);

    if (loadingTime) {
      loadingTime.textContent = seconds > 0 ? `${seconds} s` : "";
    }
  };

  const sayLoading = (text, share) => {
    if (loadingStatus) loadingStatus.textContent = text;
    if (!loadingMeter) return;

    const known = typeof share === "number";
    const fill = loadingMeter.firstElementChild;
    const percent = known ? Math.round(share * 100) : 0;

    loadingMeter.classList.toggle("unknown", !known);
    if (fill) fill.style.width = known ? `${percent}%` : "";
    if (known) loadingMeter.setAttribute("aria-valuenow", String(percent));
    else loadingMeter.removeAttribute("aria-valuenow");
  };

  const showCard = (item, ready) => {
    endOpening();
    if (message) message.hidden = true;
    if (playbar) playbar.hidden = true;
    if (loadingCover) loadingCover.replaceChildren(coverOf(item));
    if (loadingTitle) loadingTitle.textContent = item.title;
    if (loadingHint) loadingHint.textContent = "";
    if (loadingTime) loadingTime.textContent = "";
    if (retryButton) retryButton.hidden = true;
    if (playButton) playButton.hidden = !ready;
    if (shareReady) shareReady.hidden = !ready || !canShare;
    if (cancelButton) {
      cancelButton.textContent = ready ? BACK_TEXT : CANCEL_TEXT;
    }
    if (loading) {
      loading.classList.remove("failed");
      loading.classList.toggle("ready", ready);
      loading.hidden = false;
    }
  };

  const startLoading = (item, again) => {
    stopClock();
    loadToken += 1;
    loadAgain = again;
    if (!loading || !loading.contains(document.activeElement)) {
      loadFrom = document.activeElement;
    }
    loadStarted = Date.now();
    showCard(item, false);
    sayLoading(OPENING_TEXT);
    if (loading) loading.focus({ preventScroll: true });
    loadClock = setInterval(showClock, 1000);

    return loadToken;
  };

  const failLoading = (token, text) => {
    if (token !== loadToken) return;

    stopClock();
    if (loading) loading.classList.add("failed");
    sayLoading(text);
    if (cancelButton) cancelButton.textContent = BACK_TEXT;
    if (retryButton && loadAgain) {
      retryButton.hidden = false;
      retryButton.focus({ preventScroll: true });
    } else if (cancelButton) {
      cancelButton.focus({ preventScroll: true });
    }
  };

  const endLoad = () => {
    loadToken += 1;
    loadAgain = undefined;
    stopClock();
    if (fetching) fetching.abort();
    if (loading) loading.hidden = true;
  };

  const leaveLoading = () => {
    const from = loadFrom;

    endLoad();
    showLibrary(true);
    if (from && from.isConnected && typeof from.focus === "function") {
      from.focus({ preventScroll: true });
    }
  };


  const play = (file, source) => {
    if (!isLaunchFile(file)) return;

    const name = safeName(file.name);
    const title = titleOf(name);
    const target = ensurePlayer();

    endLoad();
    endOpening();
    linked = undefined;
    showLibrary(false);
    target.hidden = false;
    if (playing) playing.textContent = title;
    document.title = `${APP_NAME} - ${title}`;
    playToken += 1;
    sharing =
      canShare && source && typeof source.address === "string"
        ? shareOf(source.address, title)
        : undefined;
    if (sharePlaying) sharePlaying.hidden = !sharing;
    if (source) {
      noteRecent({ source, title });
      captureLater(source);
    }
    Promise.resolve(
      target.load({ data: new Uint8Array(file.bytes), swfFileName: name })
    ).catch((error) => {
      console.error(
        `[ruffle] could not load ${name}: ${String(error && error.message)}`
      );
    });
  };


  const inFolder = (path) => {
    if (!folder || typeof folder.folder !== "string") return;

    const base = `${folder.folder.replace(/\/$/, "")}/`;

    return path.startsWith(base) ? path.slice(base.length) : undefined;
  };

  const listFolder = async () => {
    if (!folder) return [];

    try {
      return await folder.list();
    } catch {
      return [];
    }
  };

  const parseCatalog = (text) => {
    try {
      const json = JSON.parse(text);

      return json &&
        json.version === 1 &&
        json.kind === CATALOG_KIND &&
        Array.isArray(json.movies)
        ? json
        : undefined;
    } catch {
      // empty
    }
  };

  const readCatalogFile = async (name) => {
    try {
      const bytes = new Uint8Array((await folder.read(name)).bytes);
      const catalog = parseCatalog(new TextDecoder().decode(bytes));

      return catalog ? { bytes, catalog } : undefined;
    } catch {
      // empty
    }
  };

  const readCatalog = async (name) => {
    const file = await readCatalogFile(name);

    return file && file.catalog;
  };

  const catalogAddressOf = (name, { bytes, catalog }) => {
    const lasting =
      catalog.lasting && typeof catalog.lasting === "object"
        ? addressOf(catalog.lasting.address)
        : undefined;

    if (lasting) return lasting;

    const imported = readImported().find((entry) => entry.name === name);

    return imported &&
      imported.size === bytes.length &&
      imported.print === fingerprintOf(bytes)
      ? imported.address
      : undefined;
  };

  const moviesOf = (catalog) =>
    catalog.movies
      .filter(
        (movie) =>
          movie &&
          typeof movie.title === "string" &&
          movie.source &&
          (typeof movie.source.address === "string" ||
            typeof movie.source.path === "string")
      )
      .map((movie) => ({
        cover: movie.cover,
        source: movie.source,
        title: movie.title,
      }));

  const addToDownloads = async (address, name, size) => {
    if (!folder) return;

    const catalog = (await readCatalog(DOWNLOADS_CATALOG)) || {
      kind: CATALOG_KIND,
      movies: [],
      title: DOWNLOADS_TITLE,
      version: 1,
    };

    if (
      catalog.movies.some(({ source }) => source && source.address === address)
    ) {
      return;
    }

    catalog.movies.push({
      addedAt: new Date().toISOString(),
      id: `m-${address.slice(0, 12)}`,
      size,
      source: { address },
      title: titleOf(name),
    });
    await folder.write(
      DOWNLOADS_CATALOG,
      new TextEncoder().encode(`${JSON.stringify(catalog, null, 2)}\n`).buffer,
      { overwrite: true }
    );
  };


  const readDefaults = async () => {
    if (!canDefaults) return [];

    let answer;

    try {
      answer = await os.catalogs.defaults();
    } catch {
      return [];
    }

    const entries = Array.isArray(answer) ? answer : answer && answer.catalogs;

    return (Array.isArray(entries) ? entries : []).flatMap((entry) => {
      const catalog =
        entry &&
        entry.kind === CATALOG_KIND &&
        typeof entry.id === "string" &&
        typeof entry.text === "string"
          ? parseCatalog(entry.text)
          : undefined;
      const movies = catalog ? moviesOf(catalog) : [];

      return movies.length === 0
        ? []
        : [
            {
              address: addressOf(entry.address),
              hidden: entry.hidden === true,
              id: entry.id,
              movies,
              title: String(entry.title || catalog.title || entry.id),
            },
          ];
    });
  };

  const defaultAt = (defaults, address) =>
    address
      ? defaults.find((catalog) => catalog.address === address)
      : undefined;


  const fetchMovie = async (address, name, token, keep = true) => {
    if (fetching) fetching.abort();

    const controller = new AbortController();
    const { signal } = controller;
    const shown = (text, share) => {
      if (!signal.aborted && token === loadToken) sayLoading(text, share);
    };

    fetching = controller;
    try {
      shown(FINDING_TEXT);
      if (loadingHint && token === loadToken) {
        loadingHint.textContent =
          folder && keep ? KEPT_HINT_TEXT : WAIT_HINT_TEXT;
      }

      const head = await os.autonomi.head(address, { signal });

      if (head.size > MAX_MOVIE_BYTES) {
        failLoading(token, tooLargeText(head.size));
        return;
      }

      const file = await os.autonomi.download(address, {
        maxBytes: MAX_MOVIE_BYTES,
        onProgress: ({ loaded, phase, total }) => {
          if (phase === "downloading") {
            const expected = typeof total === "number" ? total : head.size;
            const done = loaded || 0;

            shown(
              `${DOWNLOADING_TEXT}${percentOf(done, expected)}`,
              expected > 0 ? Math.min(1, done / expected) : undefined
            );
          }
        },
        signal,
      });
      const bytes = new Uint8Array(file.bytes);

      if (!isMovie(bytes)) {
        failLoading(token, NOT_MOVIE_TEXT);
        return;
      }

      shown(STARTING_TEXT, 1);

      if (folder && keep) {
        try {
          await folder.write(name, Uint8Array.from(bytes).buffer, {
            overwrite: false,
          });
        } catch {
          // empty
        }
      }

      return { bytes: file.bytes, name };
    } catch (error) {
      if (!error || error.code !== "cancelled") {
        failLoading(
          token,
          error && error.message ? String(error.message) : NOT_DOWNLOADED_TEXT
        );
      }
    } finally {
      if (fetching === controller) fetching = undefined;
    }
  };

  const downloadAddress = async (address) => {
    const name = `${address.slice(0, 12)}.swf`;
    const token = startLoading(
      {
        source: { address },
        title: `${address.slice(0, 8)}…${address.slice(-4)}`,
      },
      () => downloadAddress(address)
    );
    const file = await fetchMovie(address, name, token);

    if (!file || token !== loadToken) return;
    if (addressBox) addressBox.value = "";
    await addToDownloads(address, name, file.bytes.byteLength).catch(() => {
      // empty
    });
    if (token === loadToken) play(file, { address });
  };

  const upload = async (name) => {
    say("");
    try {
      const { handle } = await folder.fileHandle(name);
      const result = await os.autonomi.upload({ handle, name });

      say(
        result.known
          ? alreadyText(result.address)
          : uploadedText(result.address)
      );
    } catch (error) {
      if (!error || error.code !== "cancelled") {
        say(
          error && error.message
            ? String(error.message)
            : "The file was not uploaded."
        );
      }
    }
  };


  const runItem = async (item) => {
    const { source } = item;
    const token = startLoading(item, () => runItem(item));

    if (source.path || source.name) {
      const name = source.name || inFolder(source.path);

      if (!name) {
        failLoading(
          token,
          `${source.path} is not in your Flash folder. Put the file there, or change the catalog's source.`
        );
        return;
      }

      try {
        const { bytes } = await folder.read(name);

        if (token !== loadToken) return;
        play(
          { bytes, name },
          source.path
            ? { path: source.path }
            : { path: `${folder.folder}/${name}` }
        );
      } catch {
        failLoading(token, `${name} could not be read from your Flash folder.`);
      }
      return;
    }

    const kept = `${source.address.slice(0, 12)}.swf`;

    if (folder) {
      try {
        const { bytes } = await folder.read(kept);

        if (token !== loadToken) return;
        play({ bytes, name: `${item.title}.swf` }, { address: source.address });
        return;
      } catch {
        // empty
      }
    }
    if (token !== loadToken) return;

    const file = await fetchMovie(source.address, kept, token, !item.fromLink);

    if (file && token === loadToken) {
      play(
        { bytes: file.bytes, name: `${item.title}.swf` },
        { address: source.address }
      );
    }
  };

  const tile = (item, from) => {
    const button = document.createElement("button");
    const cover = coverOf(item);

    button.className = "tile";
    button.type = "button";
    button.title = `Play ${item.title}`;

    const kind = document.createElement("span");

    kind.className = "kind";
    kind.textContent = "Flash";
    cover.append(kind);

    const name = document.createElement("span");
    const source = document.createElement("span");

    name.className = "name";
    name.textContent = item.title;
    source.className = "from";
    source.textContent = from;
    button.append(cover, name, source);
    button.addEventListener("click", () => {
      runItem(item);
    });

    return button;
  };

  const catalogButton = (catalog, hide) => {
    const button = document.createElement("button");
    const text = hide ? HIDE_TEXT : SHOW_TEXT;

    button.type = "button";
    button.textContent = text;
    button.title = `${text} ${catalog.title}`;
    if (hide) button.dataset.hide = catalog.id;
    else button.dataset.show = catalog.id;

    return button;
  };

  const listHidden = (catalogs) => {
    hiddenCount = catalogs.length;
    if (!hiddenCatalogs) return;

    if (catalogs.length === 0) hiddenCatalogs.open = false;
    if (hiddenSummary) hiddenSummary.textContent = hiddenText(catalogs.length);
    if (hiddenList) {
      hiddenList.replaceChildren(
        ...catalogs.map((catalog) => {
          const item = document.createElement("li");
          const name = document.createElement("span");

          name.textContent = catalog.title;
          item.append(name, catalogButton(catalog, false));

          return item;
        })
      );
    }
  };

  const section = (
    title,
    items,
    from,
    { action, defaultId, emptyText = NO_ITEMS_TEXT, file } = {}
  ) => {
    const block = document.createElement("section");
    const heading = document.createElement("h2");

    block.setAttribute("aria-label", title);
    if (defaultId) block.dataset.default = defaultId;
    if (file) block.dataset.file = file;
    heading.textContent =
      items.length === 0 ? title : `${title} (${items.length})`;
    if (action) {
      const head = document.createElement("div");

      head.className = "shelf-head";
      head.append(heading, action);
      block.append(head);
    } else {
      block.append(heading);
    }
    if (items.length === 0) {
      const empty = document.createElement("p");

      empty.className = "empty";
      empty.textContent = emptyText;
      block.append(empty);
    } else {
      const tiles = document.createElement("div");

      tiles.className = "tiles";
      items.forEach((item) => {
        const element = tile(item, from(item));

        if (uploading && item.source.name) {
          const button = document.createElement("button");

          button.className = "upload";
          button.type = "button";
          button.textContent = "Upload";
          button.title = `Upload ${item.title} to Autonomi`;
          button.addEventListener("click", (event) => {
            event.stopPropagation();
            upload(item.source.name);
          });
          element.append(button);
        }
        tiles.append(element);
      });
      block.append(tiles);
    }

    return block;
  };

  const emptyNote = (text) => {
    const note = document.createElement("p");

    note.className = "empty";
    note.textContent = text;

    return note;
  };

  const catalogRow = (title, where, count, buttons, file) => {
    const row = document.createElement("li");
    const text = document.createElement("span");
    const name = document.createElement("span");
    const place = document.createElement("span");
    const actions = document.createElement("span");

    if (file) row.dataset.file = file;
    text.className = "text";
    name.className = "name";
    name.textContent = title;
    place.className = "where";
    place.textContent = `${where} · ${countText(count)}`;
    text.append(name, place);
    actions.className = "actions";
    actions.append(...buttons);
    row.append(text, actions);

    return row;
  };

  const rowButton = (kind, title, value, linkTitle) => {
    const button = document.createElement("button");
    const text = { edit: EDIT_TEXT, remove: REMOVE_TEXT, share: SHARE_TEXT }[
      kind
    ];

    button.type = "button";
    button.textContent = text;
    button.title = `${text} ${title}`;
    button.dataset[kind] = value;
    if (linkTitle) button.dataset.linkTitle = linkTitle;

    return button;
  };

  const catalogGroup = (title, rows, head) => {
    const block = document.createElement("section");
    const heading = document.createElement("h2");

    block.className = "catalogs";
    block.setAttribute("aria-label", title);
    heading.textContent =
      rows.length === 0 ? title : `${title} (${rows.length})`;
    if (head) {
      const line = document.createElement("div");

      line.className = "shelf-head";
      line.append(head, heading);
      block.append(line);
    } else {
      block.append(heading);
    }
    if (rows.length > 0) {
      const list = document.createElement("ul");

      list.append(...rows);
      block.append(list);
    }

    return block;
  };

  const listCatalogs = (defaults, own) => {
    if (!catalogsView) return;

    const backToLibrary = document.createElement("button");
    const rows = [];
    const hidden = [];

    backToLibrary.type = "button";
    backToLibrary.textContent = BACK_TEXT;
    backToLibrary.addEventListener("click", () => setView("library"));
    for (const catalog of defaults) {
      const shareButtons =
        canShare && catalog.address && !catalog.hidden
          ? [rowButton("share", catalog.title, catalog.address, catalog.title)]
          : [];

      (catalog.hidden ? hidden : rows).push(
        catalogRow(catalog.title, WITH_THE_OS_TEXT, catalog.movies.length, [
          ...shareButtons,
          catalogButton(catalog, !catalog.hidden),
        ])
      );
    }
    for (const { address, items, linkTitle, name, title } of own) {
      rows.push(
        catalogRow(
          title,
          name,
          items.length,
          [
            ...(canEdit ? [rowButton("edit", title, name)] : []),
            ...(canShare && address
              ? [rowButton("share", title, address, linkTitle)]
              : []),
            rowButton("remove", title, name),
          ],
          name
        )
      );
    }

    const group = catalogGroup(CATALOGS_TEXT, rows, backToLibrary);

    if (!folder && canFolder) {
      group.append(emptyNote(NO_FOLDER_TO_IMPORT_TEXT));
    } else if (folder && own.length === 0) {
      group.append(emptyNote(NO_CATALOGS_TEXT));
    }
    catalogsView.replaceChildren(
      group,
      ...(hidden.length > 0 ? [catalogGroup(HIDDEN_CATALOGS_TEXT, hidden)] : [])
    );
  };

  const linkShelf = (shown) => {
    const { catalog } = shown;
    const ownTitle =
      catalog && typeof catalog.title === "string" ? catalog.title.trim() : "";
    const title = ownTitle || shown.title || shortAddress(shown.address);
    const items = catalog
      ? moviesOf(catalog).map((movie) => ({ ...movie, fromLink: true }))
      : [];
    const note = document.createElement("span");
    const words = document.createElement("span");

    note.className = "from-link";
    words.textContent = FROM_LINK_TEXT;
    note.append(words);
    if (catalog || shown.problem) {
      const button = document.createElement("button");

      button.type = "button";
      if (catalog) {
        button.textContent = IMPORT_TEXT;
        button.title = `${IMPORT_TEXT} ${title}`;
        button.dataset.linkImport = "";
        button.disabled = Boolean(shown.importing);
      } else {
        button.textContent = TRY_AGAIN_TEXT;
        button.dataset.linkRetry = "";
      }
      note.append(button);
    }

    const block = section(title, items, () => title, {
      action: note,
      emptyText:
        shown.problem || (catalog ? NO_LINKED_MOVIES_TEXT : IMPORTING_TEXT),
    });

    block.dataset.link = shown.address;

    return block;
  };

  const render = async () => {
    if (!shelves) return;

    renderToken += 1;

    const token = renderToken;

    applyView();
    if (uploadMode) uploadMode.hidden = !folder || !canUpload;

    const blocks = [];
    const own = [];
    const recent = readRecent();
    const covers = new Map();
    const keptCopies = new Set();
    const noteMovies = (items) => {
      for (const { cover, source } of items) {
        if (typeof source.address === "string") {
          keptCopies.add(`${source.address.slice(0, 12)}.swf`.toLowerCase());
          if (typeof cover === "string" && !covers.has(source.address)) {
            covers.set(source.address, cover);
          }
        }
      }
    };
    const defaults = await readDefaults();

    for (const catalog of defaults) {
      noteMovies(catalog.movies);
      if (!catalog.hidden) {
        blocks.push(
          section(catalog.title, catalog.movies, () => catalog.title, {
            action: catalogButton(catalog, true),
            defaultId: catalog.id,
          })
        );
      }
    }

    noteMovies(recent);

    if (folder) {
      const entries = await listFolder();
      const catalogs = entries.filter(
        ({ kind, name }) =>
          kind === "file" && name.toLowerCase().endsWith(".json")
      );

      for (const { name } of catalogs) {
        const file = await readCatalogFile(name);

        if (file) {
          const { catalog } = file;
          const items = moviesOf(catalog);
          const title = catalog.title || titleOf(name);

          noteMovies(items);
          own.push({
            address: catalogAddressOf(name, file),
            items,
            linkTitle:
              typeof catalog.title === "string" ? catalog.title.trim() : "",
            name,
            title,
          });
          blocks.push(section(title, items, () => title, { file: name }));
        }
      }

      const files = entries
        .filter(
          ({ kind, name }) =>
            kind === "file" &&
            MOVIE_FILE.test(name) &&
            !keptCopies.has(name.toLowerCase())
        )
        .map(({ name }) => ({ source: { name }, title: titleOf(name) }));

      blocks.push(
        section("Your Flash files", files, () => "Your folder", {
          emptyText:
            blocks.length > 0 || recent.length > 0
              ? NO_OWN_FILES_TEXT
              : NO_ITEMS_TEXT,
        })
      );
    }

    if (recent.length > 0) {
      blocks.unshift(
        section(
          "Recently played",
          recent.map((entry) => {
            const cover =
              entry.source.address && covers.get(entry.source.address);

            return cover ? { ...entry, cover } : entry;
          }),
          ({ source }) =>
            source.address
              ? `${source.address.slice(0, 8)}…`
              : (source.path || "").split("/").slice(-2, -1)[0] || ""
        )
      );
    }

    if (linkedCatalog && !defaultAt(defaults, linkedCatalog.address)) {
      blocks.unshift(linkShelf(linkedCatalog));
    }

    if (token !== renderToken) return;
    shelves.replaceChildren(...blocks);
    listHidden(defaults.filter(({ hidden }) => hidden));
    listCatalogs(defaults, own);
    if (opening && opening.done) opening = undefined;
    applyView();

    const target = focusNext && focusNext();

    focusNext = undefined;
    if (target) target.focus({ preventScroll: true });

    const { mark, value } = shelfNext || {};
    const shelf =
      mark &&
      [...shelves.querySelectorAll("section")].find(
        (block) => block.dataset[mark] === value
      );

    shelfNext = undefined;
    if (shelf && scroller && view === "library") {
      scroller.scrollTop +=
        shelf.getBoundingClientRect().top -
        scroller.getBoundingClientRect().top -
        (Number.parseFloat(getComputedStyle(scroller).paddingTop) || 0);
    }
  };


  const otherKindOf = (text) => {
    try {
      const json = JSON.parse(text);

      if (
        json &&
        typeof json.kind === "string" &&
        json.kind !== CATALOG_KIND &&
        json.version !== undefined
      ) {
        return json.kind.slice(0, 40);
      }
    } catch {
      // empty
    }
  };

  const sameBytes = (one, other) =>
    one.length === other.length && one.every((byte, at) => byte === other[at]);

  const findSameCatalog = async (entries, bytes) => {
    for (const { kind, name, size } of entries) {
      if (
        kind === "file" &&
        name.toLowerCase().endsWith(".json") &&
        (typeof size !== "number" || size === bytes.length)
      ) {
        try {
          const read = await folder.read(name);

          if (sameBytes(new Uint8Array(read.bytes), bytes)) return name;
        } catch {
          // empty
        }
      }
    }
  };

  const importNameOf = (catalog, address) => {
    const title =
      typeof catalog.title === "string"
        ? safeName(catalog.title, "").slice(0, IMPORT_TITLE_MAX_LENGTH).trim()
        : "";

    return title || (address ? address.slice(0, 12) : IMPORTED_TITLE);
  };

  const setImporting = (busy) => {
    importing = busy;
    if (importButton) importButton.disabled = busy;
    if (chooseCatalog) chooseCatalog.disabled = busy;
  };

  const catalogFrom = (bytes) => {
    if (bytes.length > MAX_CATALOG_BYTES) {
      return { refusal: catalogTooLargeText(bytes.length) };
    }

    const text = new TextDecoder().decode(bytes);
    const catalog = parseCatalog(text);

    if (catalog) return { catalog };

    const kind = otherKindOf(text);

    return { refusal: kind ? otherKindText(kind) : NOT_CATALOG_TEXT };
  };

  const saveCatalog = async (bytes, address) => {
    const { catalog, refusal } = catalogFrom(bytes);

    if (refusal) {
      say(refusal);
      return false;
    }

    const entries = await listFolder();
    const same = await findSameCatalog(entries, bytes);

    if (same) {
      if (address) noteImported(same, address, bytes);
      say(alreadyImportedText(same));
      shelfNext = { mark: "file", value: same };
      await render();
      return false;
    }

    const taken = new Set(entries.map(({ name }) => name.toLowerCase()));
    const base = importNameOf(catalog, address);
    let name = `${base}.json`;

    for (let count = 2; taken.has(name.toLowerCase()); count += 1) {
      name = `${base} (${count}).json`;
    }
    await folder.write(name, Uint8Array.from(bytes).buffer, {
      overwrite: false,
    });
    noteImported(name, address, bytes);
    say(
      importedText(
        String(catalog.title || titleOf(name)),
        moviesOf(catalog).length
      )
    );
    shelfNext = { mark: "file", value: name };
    await render();

    return true;
  };

  const importCatalog = (bytes, address) => {
    const saved = saving.then(() => saveCatalog(bytes, address));

    saving = saved.catch(() => {
      // empty
    });

    return saved;
  };

  const downloadCatalog = async (given) => {
    let address = given;

    if (canResolve) {
      try {
        const target = await os.autonomi.pointer.resolve(address);

        address = addressOf(target && target.address) || address;
      } catch {
        // empty
      }
    }

    const head = await os.autonomi.head(address);

    if (head.size > MAX_CATALOG_BYTES) {
      return { refusal: catalogTooLargeText(head.size) };
    }

    const file = await os.autonomi.download(address, {
      maxBytes: MAX_CATALOG_BYTES,
    });

    return { address, bytes: new Uint8Array(file.bytes) };
  };

  const importAddress = async (text) => {
    if (importing) return;
    if (!folder) {
      say(NO_FOLDER_TO_IMPORT_TEXT);
      return;
    }

    const address = addressOf(text);

    if (!address) {
      say(NOT_ADDRESS_TEXT);
      if (importBox) importBox.focus({ preventScroll: true });
      return;
    }

    setImporting(true);
    say(IMPORTING_TEXT);
    try {
      const read = await downloadCatalog(address);

      if (read.refusal) {
        say(read.refusal);
        return;
      }
      if ((await importCatalog(read.bytes, read.address)) && importBox) {
        importBox.value = "";
      }
    } catch (error) {
      if (!error || error.code !== "cancelled") {
        say(error && error.message ? String(error.message) : NOT_IMPORTED_TEXT);
      }
    } finally {
      setImporting(false);
    }
  };

  const importChosen = async () => {
    if (importing) return;
    if (!folder) {
      say(NO_FOLDER_TO_IMPORT_TEXT);
      return;
    }

    setImporting(true);
    try {
      const picked = await os.request("pick.open", {
        types: [...CATALOG_FILE_TYPES],
      });

      if (
        isLaunchFile(picked) &&
        (await importCatalog(new Uint8Array(picked.bytes))) &&
        importBox
      ) {
        importBox.value = "";
      }
    } catch (error) {
      if (!error || error.code !== "cancelled") {
        say(error && error.message ? String(error.message) : NOT_OPENED_TEXT);
      }
    } finally {
      setImporting(false);
    }
  };

  const importHandedNow = async (bytes) => {
    try {
      await importCatalog(bytes);
    } catch (error) {
      say(error && error.message ? String(error.message) : NOT_SAVED_TEXT);
    }
  };

  const importWaiting = async () => {
    if (!folder) return;
    for (const bytes of waiting.splice(0)) {
      await importHandedNow(bytes);
    }
  };

  const findCatalogButton = (root, action, id) =>
    root
      ? [...root.querySelectorAll(`button[data-${action}]`)].find(
          (button) => button.dataset[action] === id
        )
      : undefined;

  const setHidden = async (id, hide) => {
    try {
      await (hide ? os.catalogs.hide(id) : os.catalogs.show(id));
    } catch (error) {
      say(
        error && error.message
          ? String(error.message)
          : hide
            ? NOT_HIDDEN_TEXT
            : NOT_SHOWN_TEXT
      );
      return;
    }
    focusNext =
      view === "catalogs"
        ? () => findCatalogButton(catalogsView, hide ? "show" : "hide", id)
        : hide
          ? () => hiddenSummary
          : () => findCatalogButton(shelves, "hide", id);
    await render();
  };

  const editCatalog = async (name) => {
    say("");
    try {
      const { handle } = await folder.fileHandle(name);

      await os.catalogs.edit(handle);
    } catch (error) {
      say(error && error.message ? String(error.message) : NOT_EDITED_TEXT);
    }
  };

  const removeCatalog = async (title, name) => {
    say("");
    try {
      await folder.delete(name);
      noteImported(name);
      say(removedText(title));
    } catch (error) {
      say(error && error.message ? String(error.message) : NOT_REMOVED_TEXT);
    }
    focusNext = () => catalogsView;
    await render();
  };

  const askRemove = (button) => {
    const row = button.closest("li");
    const actions = button.parentElement;
    const name = row && row.dataset.file;
    const named = row && row.querySelector(".name");

    if (!name || !named || !actions) return;

    const title = named.textContent;
    const question = document.createElement("div");
    const words = document.createElement("p");
    const confirm = document.createElement("button");
    const cancel = document.createElement("button");

    question.className = "question";
    question.setAttribute("role", "alertdialog");
    question.setAttribute("aria-label", `${REMOVE_TEXT} ${title}`);
    words.textContent = removeQuestion(title, name);
    confirm.type = "button";
    confirm.textContent = REMOVE_TEXT;
    cancel.type = "button";
    cancel.textContent = CANCEL_TEXT;
    confirm.addEventListener("click", () => {
      confirm.disabled = true;
      cancel.disabled = true;
      removeCatalog(title, name);
    });
    cancel.addEventListener("click", () => {
      question.replaceWith(actions);
      button.focus({ preventScroll: true });
    });
    question.append(words, confirm, cancel);
    actions.replaceWith(question);
    confirm.focus({ preventScroll: true });
  };

  const chooseFolder = async () => {
    try {
      const picked = await os.folders.pick({
        reason:
          "Keeps your Flash movies and games, and the ones you download from Autonomi.",
        suggested: SUGGESTED_FOLDER,
      });

      if (picked) {
        folder = picked;
        say(uploading ? UPLOAD_HINT_TEXT : "");
      }
    } catch (error) {
      say(
        error && error.message ? String(error.message) : NO_FOLDER_CHOSEN_TEXT
      );
    }
    await render();
    await importWaiting();
  };

  const stopMovie = () => {
    playToken += 1;
    if (player) {
      if (typeof player.pause === "function") player.pause();
      player.remove();
      player = undefined;
    }
    sharing = undefined;
    document.title = APP_NAME;
  };

  const back = () => {
    stopMovie();
    linked = undefined;
    showLibrary(true);
    if (view !== "library") {
      view = "library";
      applyView();
    }
    render();
  };


  const granting =
    os.ready && typeof os.ready.then === "function"
      ? os.ready
          .then((ready) => {
            const [granted] =
              (ready && ready.grants && ready.grants.folders) || [];

            if (granted && !folder) {
              folder = granted;
              if (message && !message.hidden) render();
            }
          })
          .catch(() => {
            // empty
          })
      : Promise.resolve();

  const importHanded = async (bytes) => {
    endOpening();
    endLoad();
    back();
    await granting;
    if (folder) {
      await importHandedNow(bytes);
      return;
    }

    const { refusal } = catalogFrom(bytes);

    if (refusal) {
      say(refusal);
      return;
    }
    waiting.push(bytes);
    say(NO_FOLDER_TO_IMPORT_TEXT);
  };

  const openFile = (file) => {
    if (!isLaunchFile(file)) return;
    if (isJsonFile(file)) importHanded(new Uint8Array(file.bytes));
    else play(file);
  };


  const linkOf = (event) => {
    if (!event) return {};

    const { link } = event;

    if (link && typeof link === "object") {
      return {
        address: addressOf(link.address),
        playlist: addressOf(link.playlist),
        title: typeof link.title === "string" ? link.title.trim() : "",
      };
    }

    const argued = (Array.isArray(event.arguments) ? event.arguments : [])
      .map((argument) => addressOf(argument))
      .find(Boolean);

    return { address: argued, title: "" };
  };

  const listsAt =
    (address) =>
    ({ source, title }) =>
      typeof source.address === "string" &&
      addressOf(source.address) === address &&
      Boolean(ownTitleOf(title, address));

  const listedMovie = async (address) => {
    const listsIt = listsAt(address);

    for (const { movies } of await readDefaults()) {
      const movie = movies.find(listsIt);

      if (movie) return movie;
    }
    for (const { kind, name } of await listFolder()) {
      const catalog =
        kind === "file" && name.toLowerCase().endsWith(".json")
          ? await readCatalog(name)
          : undefined;
      const movie = catalog && moviesOf(catalog).find(listsIt);

      if (movie) return movie;
    }

    return readRecent().find(listsIt);
  };

  const share = (link, refused) => {
    try {
      Promise.resolve(os.share.open(link)).catch(refused);
    } catch (error) {
      refused(error);
    }
  };

  const showReady = (item) => {
    stopMovie();
    endLoad();
    linked = item;
    showCard(item, true);
    sayLoading(READY_TEXT);
    if (playButton) playButton.focus({ preventScroll: true });
  };

  const openLink = async ({ address, title }, from) => {
    linkToken += 1;

    const token = linkToken;

    await granting;

    const listed =
      (await listedMovie(address)) ||
      (from && from.catalog
        ? moviesOf(from.catalog).find(listsAt(address))
        : undefined);

    if (token !== linkToken) return;
    showReady({
      cover: listed && listed.cover,
      fromLink: true,
      listed: Boolean(listed),
      source: { address },
      title: (listed && listed.title) || title || shortAddress(address),
      via: from,
    });
  };

  const showLinkedDefault = async (shown, builtIn) => {
    if (linkedCatalog !== shown) return;
    if (builtIn.hidden) {
      try {
        await os.catalogs.show(builtIn.id);
      } catch (error) {
        say(error && error.message ? String(error.message) : NOT_SHOWN_TEXT);
      }
      if (linkedCatalog !== shown) return;
    }
    linkedCatalog = undefined;
    shelfNext = { mark: "default", value: builtIn.id };
    if (opening && opening.shown === shown) opening.done = true;
    await render();
  };

  const readLinkedCatalog = async (shown) => {
    const builtIn = defaultAt(await readDefaults(), shown.address);

    if (builtIn) {
      await showLinkedDefault(shown, builtIn);
      return;
    }

    let read;

    try {
      const { bytes, refusal } = await downloadCatalog(shown.address);

      read = refusal ? { problem: refusal } : { bytes, ...catalogFrom(bytes) };
    } catch (error) {
      read = {
        problem:
          error && error.message ? String(error.message) : NOT_IMPORTED_TEXT,
      };
    }
    if (linkedCatalog !== shown) return;
    if (read.catalog) {
      Object.assign(linkedCatalog, {
        bytes: read.bytes,
        catalog: read.catalog,
      });
    } else {
      linkedCatalog.problem = read.problem || read.refusal;
    }

    const named =
      read.catalog &&
      linked &&
      linked.via === shown &&
      !linked.listed &&
      loading &&
      loading.classList.contains("ready")
        ? moviesOf(read.catalog).find(listsAt(linked.source.address))
        : undefined;

    if (named) {
      linked = {
        ...linked,
        cover: named.cover,
        listed: true,
        title: named.title,
      };
      showCard(linked, true);
      sayLoading(READY_TEXT);
    }
    if (opening && opening.shown === shown) opening.done = true;
    await render();
  };

  const openCatalogLink = (shown) => {
    linkedCatalog = shown;
    if (scroller) scroller.scrollTop = 0;
    readLinkedCatalog(shown);
  };

  const rereadLinkedCatalog = () => {
    if (!linkedCatalog || !linkedCatalog.problem) return;

    const shown = {
      address: linkedCatalog.address,
      title: linkedCatalog.title,
    };

    linkedCatalog = shown;
    render();
    readLinkedCatalog(shown);
  };

  const importLinkedCatalog = async () => {
    const shown = linkedCatalog;

    if (!shown || !shown.bytes || shown.importing) return;
    shown.importing = true;
    if (!folder) {
      say(NO_FOLDER_TO_IMPORT_TEXT);
      if (canFolder) await chooseFolder();
    }
    if (!folder || linkedCatalog !== shown) {
      shown.importing = false;
      if (linkedCatalog === shown) await render();
      return;
    }
    linkedCatalog = undefined;
    try {
      await importCatalog(shown.bytes, shown.address);
    } catch (error) {
      shown.importing = false;
      linkedCatalog = shown;
      say(error && error.message ? String(error.message) : NOT_SAVED_TEXT);
      await render();
    }
  };

  const startOpening = (text, shown) => {
    opening = { shown };
    if (openingLine) openingLine.textContent = text;
    endLoad();
    back();
  };

  const followLink = ({ address, playlist, title }) => {
    const shown = playlist ? { address: playlist, title } : undefined;

    if (address) startOpening(OPENING_MOVIE_TEXT);
    else if (shown) startOpening(OPENING_CATALOG_TEXT, shown);
    else return false;
    if (shown) openCatalogLink(shown);
    if (address) openLink({ address, title }, shown);

    return true;
  };

  const shareCatalog = (playlist, title) => {
    share(title ? { playlist, title } : { playlist }, (error) => {
      say(error && error.message ? String(error.message) : NOT_SHARED_TEXT);
    });
  };

  const leaveCard = () => {
    if (!linked) {
      leaveLoading();
      return;
    }

    const onItsWay =
      Boolean(loading) &&
      !loading.classList.contains("ready") &&
      !loading.classList.contains("failed");

    if (onItsWay) {
      showReady(linked);
      return;
    }
    endLoad();
    back();
  };


  const onAddress = (event) => {
    event.preventDefault();

    const address = addressOf(addressBox ? addressBox.value : "");

    if (!address) {
      say(NOT_ADDRESS_TEXT);
      if (addressBox) addressBox.focus({ preventScroll: true });
      return;
    }

    downloadAddress(address);
  };

  const onMedia = (command) => {
    if (!player) return;
    switch (command) {
      case "pause":
        if (typeof player.pause === "function") player.pause();
        break;
      case "play":
        if (typeof player.play === "function") player.play();
        break;
      case "mute":
        if (volumeBeforeMute === undefined) {
          volumeBeforeMute =
            typeof player.volume === "number" ? player.volume : 1;
          player.volume = 0;
        }
        break;
      case "unmute":
        if (volumeBeforeMute !== undefined) {
          player.volume = volumeBeforeMute;
          volumeBeforeMute = undefined;
        }
        break;
      default:
        break;
    }
  };

  const onCatalogButton = (event) => {
    const button =
      event.target instanceof Element
        ? event.target.closest("button[data-hide], button[data-show]")
        : undefined;

    if (!button) return;

    const { hide, show } = button.dataset;

    setHidden(hide || show, hide !== undefined);
  };

  const onRowButton = (event) => {
    const button =
      event.target instanceof Element
        ? event.target.closest(
            "button[data-edit], button[data-remove], button[data-share]"
          )
        : undefined;

    if (!button) return;

    const { edit, linkTitle, share: playlist } = button.dataset;

    if (playlist !== undefined) shareCatalog(playlist, linkTitle);
    else if (edit === undefined) askRemove(button);
    else editCatalog(edit);
  };

  const onLinkShelfButton = (event) => {
    const button =
      event.target instanceof Element
        ? event.target.closest(
            "button[data-link-import], button[data-link-retry]"
          )
        : undefined;

    if (!button) return;
    if (button.dataset.linkImport === undefined) rereadLinkedCatalog();
    else importLinkedCatalog();
  };

  os.on("launch", (event) => {
    if (event && isLaunchFile(event.file)) openFile(event.file);
    else if (!followLink(linkOf(event))) {
      showLibrary(true);
      render();
    }
  });
  os.on("link", (event) => {
    followLink(linkOf(event));
  });
  os.on("open-file", (event) => openFile(event && event.file));
  os.on("drop", (event) => {
    if (event && Array.isArray(event.files)) openFile(event.files[0]);
  });
  os.on("media", (event) => onMedia(event && event.command));
  os.on("focus", () => {
    window.focus();
    if (player) player.focus({ preventScroll: true });
  });

  const backButton = $("#back");

  if (backButton) backButton.addEventListener("click", back);
  if (cancelButton) cancelButton.addEventListener("click", leaveCard);
  if (retryButton) {
    retryButton.addEventListener("click", () => {
      if (loadAgain) loadAgain();
    });
  }
  if (playButton) {
    playButton.addEventListener("click", () => {
      if (linked) runItem(linked);
    });
  }
  if (shareReady && canShare) {
    shareReady.addEventListener("click", () => {
      if (!linked) return;
      share(shareOf(linked.source.address, linked.title), (error) => {
        if (loading && loading.classList.contains("ready")) {
          sayLoading(
            error && error.message ? String(error.message) : NOT_SHARED_TEXT
          );
        }
      });
    });
  }
  if (sharePlaying && canShare) {
    sharePlaying.addEventListener("click", () => {
      const link = sharing;

      if (!link) return;
      share(link, (error) => {
        console.error(
          `[ruffle] could not share ${link.title || link.address}: ${String(error && error.message)}`
        );
      });
    });
  }
  for (const id of ["#choose-folder", "#setup-folder"]) {
    const button = $(id);

    if (button && canFolder) button.addEventListener("click", chooseFolder);
    else if (button) button.hidden = true;
  }
  if (uploadMode && canUpload) {
    uploadMode.addEventListener("click", () => {
      uploading = !uploading;
      uploadMode.setAttribute("aria-pressed", String(uploading));
      say(uploading ? UPLOAD_HINT_TEXT : "");
      render();
    });
  }
  if (shelves) {
    shelves.addEventListener("click", onCatalogButton);
    shelves.addEventListener("click", onLinkShelfButton);
  }
  if (hiddenList) hiddenList.addEventListener("click", onCatalogButton);
  if (catalogsView) {
    catalogsView.addEventListener("click", onCatalogButton);
    catalogsView.addEventListener("click", onRowButton);
  }
  if (catalogsMode) {
    catalogsMode.addEventListener("click", () => {
      setView(view === "catalogs" ? "library" : "catalogs");
    });
  }

  if (canDefaults && typeof os.catalogs.onChange === "function") {
    os.catalogs.onChange(() => {
      if (message && !message.hidden) render();
    });
  }

  if (form && canDownload) {
    form.addEventListener("submit", onAddress);
    if (downloadMode) {
      downloadMode.addEventListener("click", () => {
        toggleRow(downloadMode, form, addressBox);
      });
    }
  } else {
    if (form) form.hidden = true;
    if (downloadMode) downloadMode.hidden = true;
  }

  if (importForm && (canDownload || canPick)) {
    if (importMode) {
      importMode.addEventListener("click", () => {
        toggleRow(
          importMode,
          importForm,
          canDownload ? importBox : chooseCatalog
        );
      });
    }
    importForm.addEventListener("submit", (event) => {
      event.preventDefault();
      importAddress(importBox ? importBox.value : "");
    });
    if (!canDownload) {
      if (importBox) importBox.hidden = true;
      if (importButton) importButton.hidden = true;
    }
    if (chooseCatalog && canPick) {
      chooseCatalog.addEventListener("click", importChosen);
    } else if (chooseCatalog) {
      chooseCatalog.hidden = true;
    }
  } else {
    if (importForm) importForm.hidden = true;
    if (importMode) importMode.hidden = true;
  }
})();
