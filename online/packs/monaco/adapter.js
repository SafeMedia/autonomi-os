/* eslint-disable typescript/no-unsafe-argument, typescript/no-unsafe-assignment, typescript/no-unsafe-call, typescript/no-unsafe-member-access, typescript/no-unsafe-return, unicorn/consistent-function-scoping, unicorn/prefer-module */
(() => {
  "use strict";

  const { os, require: amdRequire } = window;

  if (
    !os ||
    typeof os.request !== "function" ||
    typeof os.on !== "function" ||
    typeof amdRequire !== "function"
  ) {
    return;
  }

  const APP_NAME = "Monaco Editor";
  const DEFAULT_NAME = "Untitled.txt";
  const NAME_MAX_LENGTH = 255;
  const TEXT_TYPE = "text/plain";
  const WORD_WRAP_KEY = "wordWrap";
  const CUSTOM_EXTENSION_LANGUAGES = new Map([[".whtml", ".html"]]);
  const MONACO_EXTENSIONS = new Set(
    `.abap .aes .ascx .asp .aspx .azcli .babelrc .bash .bat .bicep .bowerrc .c
    .cake .cc .clj .cljc .cljs .cls .cmd .coffee .config .cpp .cpy .cs .cshtml
    .csproj .css .csx .ctp .cxx .dart .dats .dax .dockerfile .dtd .ecl .edn .es6
    .eslintrc .ex .exs .flow .fs .fsi .fsscript .fsx .gemspec .gitconfig .go
    .gql .graphql .gyp .gypi .h .handlebars .har .hats .hbs .hcl .hh .hpp .htm
    .html .html.liquid .hxx .i3 .iecplc .iecst .ig .ini .jade .jav .java .jl .js
    .jscsrc .jshintrc .jshtm .json .jsp .jsx .kt .lc3lib .less .lex .ligo
    .liquid .lua .m .m3 .markdown .md .mdoc .mdown .mdtext .mdtxt .mdwn .mg .mjs
    .mkd .mkdn .ml .mli .mligo .msdax .opf .p .pas .php .php4 .php5 .phtml .pl
    .pla .pp .pq .pqm .properties .proto .ps1 .psd1 .psm1 .pug .py .pyw .qs .r
    .rb .rbx .redis .rhistory .rjs .rkt .rlib .rmd .rprofile .rpy .rq .rs .rst
    .rt .s .sats .sb .sbt .sc .scala .sch .scm .scss .sh .shtml .sol .sql .ss .st
    .sv .svg .svgz .svh .swift .tcl .tf .tfvars .ts .tsx .twig .txt .v .vb .vh
    .wxi .wxl .wxs .xaml .xhtml .xml .xsl .yaml .yml`
      .trim()
      .split(/\s+/)
  );
  const encoder = new TextEncoder();
  const decoder = new TextDecoder("utf-8", { ignoreBOM: true });
  const container = document.querySelector("#editor");
  const message = document.querySelector("#message");
  const waiting = [];

  let monaco;
  let editor;
  let current;
  let launched = false;
  let wordWrap = false;
  let saving;
  let queuedSave;

  const report = (what, error) =>
    console.error(`[monaco] ${what}: ${String(error && error.message)}`);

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

  const extensionOf = (name) => {
    const dot = name.lastIndexOf(".");

    if (dot > 0) return name.slice(dot).toLowerCase();

    return name.startsWith(".") ? name.toLowerCase() : "";
  };

  const languageFor = (name) => {
    const extension = extensionOf(name);
    const mapped = CUSTOM_EXTENSION_LANGUAGES.get(extension) || extension;

    if (!MONACO_EXTENSIONS.has(mapped)) return "";

    const language = monaco.languages
      .getLanguages()
      .find(
        ({ extensions }) =>
          Array.isArray(extensions) && extensions.includes(mapped)
      );

    return language && typeof language.id === "string" ? language.id : "";
  };

  const isDirty = (doc) =>
    doc.model.getAlternativeVersionId() !== doc.savedVersion;

  const updateTitle = () => {
    if (!current) return;
    document.title = `${isDirty(current) ? "*" : ""}${current.name} - ${APP_NAME}`;
  };

  const run = (work) => {
    try {
      work();
    } catch (error) {
      report("could not open the file", error);
    }
  };

  const whenReady = (work) => {
    if (editor) run(work);
    else waiting.push(work);
  };

  const open = (file) => {
    const valid = isLaunchFile(file);
    const name = valid ? safeName(file.name) : DEFAULT_NAME;
    const model = monaco.editor.createModel(
      valid ? decoder.decode(file.bytes) : "",
      languageFor(name) || undefined
    );
    const previous = current;

    current = {
      handle:
        valid && typeof file.handle === "string" && file.handle
          ? file.handle
          : undefined,
      model,
      name,
      savedVersion: model.getAlternativeVersionId(),
    };
    model.onDidChangeContent(updateTitle);
    editor.setModel(model);
    editor.updateOptions({ ariaLabel: name });
    if (previous) previous.model.dispose();
    updateTitle();
  };

  const mayDiscard = () => {
    if (!current || !isDirty(current)) return true;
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

  const textOf = (doc) =>
    doc.model.getValue(
      monaco.editor.EndOfLinePreference
        ? monaco.editor.EndOfLinePreference.TextDefined
        : 0,
      true
    );

  const isSaveResult = (value) =>
    Boolean(value) &&
    typeof value === "object" &&
    typeof value.handle === "string" &&
    value.handle.length > 0;

  const save = (saveAs) => {
    if (!current) return;
    if (saving) {
      queuedSave = {
        saveAs: saveAs || Boolean(queuedSave && queuedSave.saveAs),
      };
      return;
    }

    const doc = current;
    const write = async () => {
      if (!saveAs && doc.handle && !isDirty(doc)) return;

      const version = doc.model.getAlternativeVersionId();
      const { buffer } = new Uint8Array(encoder.encode(textOf(doc)));

      if (doc.handle && !saveAs) {
        await os.request("fs.write", { bytes: buffer, handle: doc.handle }, [
          buffer,
        ]);
        doc.savedVersion = version;
        return;
      }

      const result = await os.request(
        "pick.save",
        { bytes: buffer, name: doc.name, type: TEXT_TYPE },
        [buffer]
      );

      if (!isSaveResult(result)) return;

      const name =
        typeof result.name === "string" && result.name
          ? safeName(result.name)
          : doc.name;

      doc.handle = result.handle;
      doc.savedVersion = version;
      if (name !== doc.name) {
        doc.name = name;
        if (doc === current) {
          monaco.editor.setModelLanguage(
            doc.model,
            languageFor(name) || "plaintext"
          );
          editor.updateOptions({ ariaLabel: name });
        }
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

  const readWordWrap = () => {
    try {
      return window.localStorage.getItem(WORD_WRAP_KEY) === "on";
    } catch {
      return false;
    }
  };

  const setWordWrap = (on) => {
    wordWrap = on;
    editor.updateOptions({ wordWrap: on ? "on" : "off" });
    try {
      window.localStorage.setItem(WORD_WRAP_KEY, on ? "on" : "off");
    } catch (error) {
      report("could not keep the word wrap setting", error);
    }
  };

  const confineToFrame = () => {
    try {
      const { IframeUtils } = amdRequire("vs/base/browser/iframe");

      IframeUtils.getSameOriginWindowChain = () => [
        { iframeElement: undefined, window },
      ];
      IframeUtils.hasDifferentOriginAncestor = () => true;
    } catch (error) {
      report("could not keep mouse tracking inside the frame", error);
    }
  };

  const start = (loaded) => {
    const api = window.monaco || loaded;

    if (
      !api ||
      !api.editor ||
      typeof api.editor.create !== "function" ||
      !container
    ) {
      showMessage("Monaco Editor could not start.");
      return;
    }

    monaco = api;
    confineToFrame();
    wordWrap = readWordWrap();
    editor = monaco.editor.create(container, {
      ariaLabel: "Editor content",
      automaticLayout: true,
      // eslint-disable-next-line unicorn/no-null
      model: null,
      theme: "vs-dark",
      wordWrap: wordWrap ? "on" : "off",
    });
    editor.addAction({
      id: "autonomi-os.toggleWordWrap",
      // eslint-disable-next-line no-bitwise
      keybindings: [monaco.KeyMod.Alt | monaco.KeyCode.KeyZ],
      label: "Toggle Word Wrap",
      run: () => setWordWrap(!wordWrap),
    });
    waiting.splice(0).forEach(run);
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

  amdRequire(["vs/editor/editor.main"], start, (error) => {
    report("could not load the editor", error);
    showMessage("Monaco Editor could not be loaded.");
  });
})();
