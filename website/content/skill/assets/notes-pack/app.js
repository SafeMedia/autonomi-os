(async () => {
  const $ = (selector) => document.querySelector(selector);
  const status = $("#status");
  const say = (text) => {
    status.textContent = text;
  };
  const { os } = window;

  if (!os) {
    say("Open this page as an app in Autonomi OS.");
    return;
  }

  const MAX_NOTE_BYTES = 1000000;
  const ADDRESS = /^[0-9a-f]{64}$/i;
  const PHASES = {
    awaitingConfirmation: "Confirm the price in the OS's window, or cancel it there.",
    connecting: "Connecting to the Autonomi network…",
    "connecting-wallet": "Connecting your wallet…",
    downloading: "Downloading the note…",
    locating: "Finding the note on the Autonomi network…",
    paying: "Waiting for your wallet to approve the payment…",
    preparing: "Preparing the upload…",
    quoting: "Asking the network for the price…",
    uploading: "Uploading…",
    verifying: "Checking the upload…",
  };
  const SWITCHES = {
    "autonomi.read": "Autonomi network",
    "autonomi.upload": "Autonomi uploads",
    "clipboard.write": "Clipboard",
    files: "Local files",
    links: "Can open web links",
    storage: "App data",
  };

  const { grants, name: appName } = await os.ready;
  const handles = new Map();
  let reading;
  let uploading = false;
  let saveTimer = 0;

  const problem = (error, permission) =>
    error && error.code === "denied" && /needs the "/.test(error.message)
      ? `Switch on “${SWITCHES[permission]}” for ${appName} in the App Store.`
      : (error && error.message) || String(error);

  const makeId = () =>
    [...crypto.getRandomValues(new Uint8Array(6))].map((byte) => byte.toString(16).padStart(2, "0")).join("");

  const fileName = (title) =>
    `${
      title
        .replace(/[\\/:*?"<>|\t\r\n]/g, " ")
        .replace(/^[.\s]+/, "")
        .trim()
        .slice(0, 180) || "Untitled"
    }.txt`;

  const readNotes = () => {
    try {
      const saved = JSON.parse(localStorage.getItem("notes") ?? "[]");

      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  };

  let notes = readNotes();
  let current = notes.find((note) => note.id === localStorage.getItem("current")) ?? notes[0];

  const saveNow = () => {
    clearTimeout(saveTimer);
    saveTimer = 0;
    try {
      localStorage.setItem("notes", JSON.stringify(notes));
      if (current) localStorage.setItem("current", current.id);
    } catch {
      say(`${appName} cannot keep more: its storage is full. Raise its limit in the App Store.`);
    }
    os.window.setUnsaved(false).catch(() => {});
  };

  const saveSoon = () => {
    if (!saveTimer) os.window.setUnsaved(true, current.title || "a note").catch(() => {});
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 600);
  };

  const renderList = () => {
    $("#list").replaceChildren(
      ...notes.map((note) => {
        const item = document.createElement("li");
        const button = document.createElement("button");

        button.type = "button";
        button.textContent = note.title || "Untitled";
        button.setAttribute("aria-current", String(note === current));
        button.addEventListener("click", () => {
          saveNow();
          current = note;
          render();
        });
        item.append(button);

        return item;
      })
    );
    document.title = current ? current.title || "Untitled" : appName;
  };

  const render = () => {
    renderList();
    $("#title").value = current ? current.title : "";
    $("#text").value = current ? current.text : "";
    $("#title").disabled = !current;
    $("#text").disabled = !current;
    $("#published").hidden = !current || !current.address;
    $("#address").textContent = current && current.address ? current.address : "";
  };

  const addNote = (title, text, extra = {}) => {
    const note = { id: makeId(), text, title, updated: Date.now(), ...extra };

    notes = [note, ...notes];
    current = note;
    saveNow();
    render();

    return note;
  };

  const openFile = ({ bytes, handle, name }) => {
    const note = addNote(name.replace(/\.(?:txt|md)$/i, ""), new TextDecoder().decode(bytes));

    if (handle) handles.set(note.id, { handle, name });
    say(`Opened ${name}.`);
  };

  const settle = async (outcomes) => {
    for (const outcome of outcomes) {
      const note = notes.find((candidate) => outcome.requestId.startsWith(`note-${candidate.id}-`));

      if (note && outcome.address) note.address = outcome.address;
      if (!outcome.failure || outcome.failure.code !== "retained") {
        await os.autonomi.ack(outcome.requestId).catch(() => {});
      }
    }
    saveNow();
    render();
  };

  const missing = Object.keys(SWITCHES).filter((key) => !grants[key]);

  if (missing.length > 0) {
    $("#switched-off").hidden = false;
    $("#switched-off").textContent = `Switched off in the App Store: ${missing.map((key) => SWITCHES[key]).join(", ")}.`;
  }

  if (notes.length === 0) addNote("First note", "");
  render();

  $("#title").addEventListener("input", (event) => {
    current.title = event.target.value;
    current.updated = Date.now();
    renderList();
    saveSoon();
  });

  $("#text").addEventListener("input", (event) => {
    current.text = event.target.value;
    current.updated = Date.now();
    saveSoon();
  });

  $("#new").addEventListener("click", () => {
    addNote("", "");
    $("#title").focus();
  });

  $("#delete").addEventListener("click", () => {
    if (!current) return;
    handles.delete(current.id);
    notes = notes.filter((note) => note !== current);
    current = notes[0];
    saveNow();
    render();
    say("Deleted from Notes. A published copy stays on the Autonomi network.");
  });

  $("#open").addEventListener("click", async () => {
    try {
      const picked = await os.request("pick.open", { types: [".txt", ".md"] });

      if (picked) openFile(picked);
    } catch (error) {
      say(problem(error, "files"));
    }
  });

  $("#save").addEventListener("click", async () => {
    if (!current) return;

    const kept = handles.get(current.id);
    const bytes = new TextEncoder().encode(current.text).buffer;

    try {
      const saved = await os.request(
        "pick.save",
        { bytes, name: kept ? kept.name : fileName(current.title), ...(kept ? { handle: kept.handle } : {}) },
        [bytes]
      );

      if (!saved) {
        say("Not saved to a file.");
        return;
      }
      handles.set(current.id, saved);
      say(`Saved ${saved.name}.`);
    } catch (error) {
      say(problem(error, "files"));
    }
  });

  $("#publish").addEventListener("click", async () => {
    if (!current || uploading) return;

    const note = current;
    const bytes = new TextEncoder().encode(note.text).buffer;
    const requestId = `note-${note.id}-${Date.now()}`;

    if (bytes.byteLength < 3) {
      say("Write a few words first: the network takes files of 3 bytes or more.");
      return;
    }
    uploading = true;
    say("The OS shows the price before anything is paid. A published note is public, and permanent.");
    try {
      const { address } = await os.autonomi.upload(
        { bytes, contentType: "text/plain", name: fileName(note.title) },
        { onProgress: ({ phase }) => say(PHASES[phase] ?? phase), requestId }
      );

      note.address = address;
      saveNow();
      render();
      await os.autonomi.ack(requestId).catch(() => {});
      say("Published. Anyone with its address can read it.");
    } catch (error) {
      if (error.code === "cancelled") say("Not published. Nothing was paid.");
      else if (error.code === "retained") say("It was paid for, and waits in the OS's Uploads window: Resume there finishes it.");
      else say(problem(error, "autonomi.upload"));
    } finally {
      uploading = false;
    }
  });

  $("#copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(current.address);
      say("Address copied.");
    } catch (error) {
      say(problem(error, "clipboard.write"));
    }
  });

  $("#browse").addEventListener("click", async (event) => {
    event.preventDefault();
    try {
      await os.request("shell.open", { url: `autonomi://${current.address}` });
    } catch (error) {
      say(problem(error, "links"));
    }
  });

  $("#import").addEventListener("submit", async (event) => {
    event.preventDefault();

    const typed = $("#import-address").value.trim().replace(/^(?:autonomi|ant):\/\//i, "").replace(/\/$/, "");

    if (!ADDRESS.test(typed)) {
      say("That is not an Autonomi address: 64 characters, each 0-9 or a-f.");
      return;
    }
    reading = new AbortController();
    $("#cancel").hidden = false;
    try {
      const { bytes } = await os.autonomi.download(typed, {
        maxBytes: MAX_NOTE_BYTES,
        onProgress: ({ phase }) => say(PHASES[phase] ?? phase),
        signal: reading.signal,
      });

      addNote(`From Autonomi ${typed.slice(0, 8)}`, new TextDecoder().decode(bytes), { address: typed.toLowerCase() });
      say("Opened the note from the Autonomi network.");
    } catch (error) {
      if (error.code === "too-large") say("That file is larger than a note: Notes opens files of up to 1 MB.");
      else if (error.code === "cancelled") say("Stopped.");
      else say(problem(error, "autonomi.read"));
    } finally {
      reading = undefined;
      $("#cancel").hidden = true;
    }
  });

  $("#cancel").addEventListener("click", () => {
    if (reading) reading.abort();
  });

  os.on("launch", async ({ file, uploads }) => {
    if (file) openFile(file);
    if (uploads && uploads.length > 0) await settle(uploads);
  });
  os.on("open-file", ({ file }) => openFile(file));
  os.on("drop", ({ files }) => {
    for (const file of files) {
      if (/\.(?:txt|md)$/i.test(file.name)) openFile(file);
    }
  });
  os.on("closing", saveNow);
})();
