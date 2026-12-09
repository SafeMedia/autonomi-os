/* eslint-disable typescript/no-unsafe-argument, typescript/no-unsafe-assignment, typescript/no-unsafe-call, typescript/no-unsafe-member-access, typescript/no-unsafe-return, unicorn/consistent-function-scoping, unicorn/prefer-module */
(() => {
  "use strict";

  const { os, tinymce } = window;

  if (
    !os ||
    typeof os.request !== "function" ||
    typeof os.on !== "function" ||
    !tinymce ||
    typeof tinymce.init !== "function"
  ) {
    return;
  }

  const APP_NAME = "TinyMCE";
  const DEFAULT_NAME = "New Rich Text Document.whtml";
  const NAME_MAX_LENGTH = 255;
  const HTML_TYPE = "text/html";
  const LINK_PROTOCOLS = new Set(["http:", "https:"]);
  const CONFIG = {
    a11y_advanced_options: true,
    branding: false,
    browser_spellcheck: true,
    content_css: false,
    contextmenu: "",
    convert_urls: false,
    draggable_modal: true,
    fixed_toolbar_container: "#toolbar",
    help_accessibility: false,
    image_advtab: true,
    inline: true,
    menubar: true,
    plugins: "code help image link save wordcount",
    promotion: false,
    suffix: ".min",
    toolbar:
      "save undo redo | blocks | bold italic underline | forecolor backcolor | alignleft aligncenter alignright | outdent indent | code help",
    toolbar_mode: "wrap",
    toolbar_persist: true,
  };
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const target = document.querySelector("#editor");
  const message = document.querySelector("#message");
  const waiting = [];

  let editor;
  let current;
  let launched = false;
  let saving;
  let queuedSave;

  const report = (what, error) =>
    console.error(`[tinymce] ${what}: ${String(error && error.message)}`);

  const showMessage = (text) => {
    if (!message) return;
    message.textContent = text;
    message.hidden = false;
  };

  const isLaunchFile = (value) =>
    Boolean(value) &&
    typeof value === "object" &&
    typeof value.name === "string" &&
    value.bytes instanceof ArrayBuffer;

  const safeName = (name) => {
    const cleaned =
      typeof name === "string"
        ? name
            // eslint-disable-next-line no-control-regex
            .replaceAll(/[\u0000-\u001F\u007F/\\]/g, "_")
            .trim()
            .slice(0, NAME_MAX_LENGTH)
        : "";

    return cleaned && cleaned !== "." && cleaned !== ".."
      ? cleaned
      : DEFAULT_NAME;
  };

  const isDirty = () => Boolean(editor) && editor.isDirty();

  const endTyping = () => {
    const { undoManager } = editor;

    if (!undoManager || !undoManager.typing) return;
    undoManager.typing = false;
    undoManager.add();
  };

  const updateTitle = () => {
    if (!current) return;
    document.title = `${isDirty() ? "*" : ""}${current.name} - ${APP_NAME}`;
  };

  const run = (work) => {
    try {
      work();
    } catch (error) {
      report("could not open the document", error);
    }
  };

  const whenReady = (work) => {
    if (editor) run(work);
    else waiting.push(work);
  };

  const open = (file) => {
    const valid = isLaunchFile(file);

    current = {
      handle:
        valid && typeof file.handle === "string" && file.handle
          ? file.handle
          : undefined,
      name: valid ? safeName(file.name) : DEFAULT_NAME,
      savedContent: "",
    };
    editor.resetContent(valid ? decoder.decode(file.bytes) : "");
    current.savedContent = editor.getContent();
    if (target) target.scrollTop = 0;
    updateTitle();
  };

  const mayDiscard = () => {
    if (!current || !isDirty()) return true;
    try {
      // eslint-disable-next-line no-alert
      return window.confirm(`Discard the unsaved changes to ${current.name}?`);
    } catch {
      return false;
    }
  };

  const openOther = (file) => {
    if (!isLaunchFile(file) || !mayDiscard()) return;
    open(file);
  };

  const isSaveResult = (value) =>
    Boolean(value) &&
    typeof value === "object" &&
    typeof value.handle === "string" &&
    value.handle.length > 0;

  const save = (saveAs) => {
    if (!current || !editor) return;
    if (saving) {
      queuedSave = {
        saveAs: saveAs || Boolean(queuedSave && queuedSave.saveAs),
      };
      return;
    }

    const doc = current;
    const write = async () => {
      if (!saveAs && doc.handle && !isDirty()) return;

      const content = editor.getContent();
      const { buffer } = new Uint8Array(encoder.encode(content));

      if (doc.handle && !saveAs) {
        await os.request("fs.write", { bytes: buffer, handle: doc.handle }, [
          buffer,
        ]);
      } else {
        const result = await os.request(
          "pick.save",
          { bytes: buffer, name: doc.name, type: HTML_TYPE },
          [buffer]
        );

        if (!isSaveResult(result)) return;
        doc.handle = result.handle;
        if (typeof result.name === "string" && result.name) {
          doc.name = safeName(result.name);
        }
      }
      doc.savedContent = content;
      if (doc === current) {
        endTyping();
        editor.setDirty(editor.getContent() !== content);
      }
    };

    saving = write()
      .catch((error) => {
        report(`could not save ${doc.name}`, error);
      })
      .then(() => {
        saving = undefined;
        updateTitle();
        if (queuedSave) {
          const next = queuedSave;

          queuedSave = undefined;
          save(next.saveAs);
        }
      });
  };

  const idle = () => (saving ? saving.then(idle) : Promise.resolve());

  const isSaveKey = (event) =>
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    (event.code === "KeyS" ||
      (typeof event.key === "string" && event.key.toLowerCase() === "s"));

  const linkAt = (node) => {
    const element =
      node && node.nodeType === Node.ELEMENT_NODE
        ? node
        : node && node.parentElement;
    const anchor =
      element && typeof element.closest === "function"
        ? element.closest("a[href]")
        : undefined;

    return anchor && target && target.contains(anchor) ? anchor : undefined;
  };

  const openLink = (anchor) => {
    const href = (
      anchor.dataset.mceHref ||
      anchor.getAttribute("href") ||
      ""
    ).trim();

    if (href.startsWith("#")) {
      let id = href.slice(1);

      try {
        id = decodeURIComponent(id);
      } catch {
        // empty
      }

      const destination = [...target.querySelectorAll("[id], a[name]")].find(
        (element) => element.id === id || element.getAttribute("name") === id
      );

      if (destination) destination.scrollIntoView();
      return;
    }

    let url;

    try {
      url = new URL(href);
    } catch {
      console.info(`[tinymce] not opened, not a web address: ${href}`);
      return;
    }
    if (!LINK_PROTOCOLS.has(url.protocol)) {
      console.info(`[tinymce] not opened, not a web link: ${url.protocol}`);
      return;
    }
    os.request("shell.open", { url: url.href }).catch((error) =>
      report("could not open the link", error)
    );
  };

  const onLinkClick = (event) => {
    const anchor = linkAt(event.target);

    if (!anchor) return;
    event.preventDefault();
    if (event.type !== "click" || !(event.ctrlKey || event.metaKey)) return;
    event.stopPropagation();
    openLink(anchor);
  };

  const setup = (instance) => {
    instance.on("dirty", updateTitle);
    instance.on("Undo Redo", () => {
      if (current && instance.getContent() === current.savedContent) {
        instance.setDirty(false);
      }
      updateTitle();
    });
    instance.on("BeforeExecCommand", (event) => {
      const command = String(event.command).toLowerCase();

      if (command === "mcesave") {
        event.preventDefault();
        save(false);
      } else if (command === "mcenewdocument" && !mayDiscard()) {
        event.preventDefault();
      }
    });
    instance.on("ExecCommand", (event) => {
      if (String(event.command).toLowerCase() !== "mcenewdocument") return;
      current = {
        handle: undefined,
        name: DEFAULT_NAME,
        savedContent: instance.getContent(),
      };
      instance.undoManager.reset();
      instance.setDirty(false);
      updateTitle();
    });
  };

  window.addEventListener(
    "keydown",
    (event) => {
      if (!isSaveKey(event)) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) save(event.shiftKey);
    },
    true
  );
  window.addEventListener("click", onLinkClick, true);
  window.addEventListener("auxclick", onLinkClick, true);

  os.on("launch", (event) => {
    if (launched) return;
    launched = true;

    const file = event && isLaunchFile(event.file) ? event.file : undefined;

    whenReady(() => open(file));
  });
  os.on("open-file", (event) =>
    whenReady(() => openOther(event && event.file))
  );
  os.on("drop", (event) => {
    const files = event && Array.isArray(event.files) ? event.files : [];

    whenReady(() => openOther(files.find(isLaunchFile)));
  });
  os.on("focus", () => {
    window.focus();
    if (editor) editor.focus();
  });
  os.on("closing", idle);

  let baseUrl;

  try {
    baseUrl = new URL(".", document.baseURI).href;
  } catch (error) {
    report("the frame has no base URL", error);
  }

  if (!target || !baseUrl) {
    showMessage("TinyMCE could not start.");
    return;
  }

  tinymce
    .init({
      ...CONFIG,
      base_url: baseUrl,
      setup,
      target,
    })
    .catch((error) => {
      report("could not start the editor", error);

      return [];
    })
    .then((editors) => {
      const [instance] = Array.isArray(editors) ? editors : [];

      if (!instance) {
        showMessage("TinyMCE could not start.");
        return;
      }
      editor = instance;
      waiting.splice(0).forEach(run);
    });
})();
