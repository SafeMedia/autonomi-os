import * as wasm from "../../crate/pkg/sandtable_bg.wasm";
import { Species } from "../../crate/pkg/sandtable";
import { height, universe, width, reset } from "../index.js";
import { pallette } from "../render.js";
import { svgToImageData, rgbaToSpecies } from "../convertSVG";

const sizeMap = [1, 3, 7, 19, 39];
const FILE_NAME = "creation.data.png";
const FILE_TYPE = "image/png";
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const ABOUT_URL = "https://github.com/MaxBittker/sandspiel";

const os = () => window.os;
const inOs = () =>
  Boolean(window.os && typeof window.os.request === "function");

const element = (tag, props = {}, children = []) => {
  const node = document.createElement(tag);

  Object.assign(node, props);
  for (const child of children) {
    node.append(
      typeof child === "string" ? document.createTextNode(child) : child
    );
  }

  return node;
};

const svgIcon = (inner) => {
  const span = element("span");

  span.innerHTML = `<svg height="20" width="20" viewBox="0 0 300 300">${inner}</svg>`;

  return span.firstChild;
};
const PLAY = '<polygon points="0,0 , 300,150 0,300" />';
const PAUSE =
  '<polygon points="0,0 110,0 110,300 0,300" /><polygon points="190,0 300,0 300,300 190,300" />';

const cellsToPng = () => {
  const cells = new Uint8Array(
    wasm.memory.buffer,
    universe.cells(),
    width * height * 4
  );
  const canvas = element("canvas", { height, width });
  const context = canvas.getContext("2d");
  const image = context.createImageData(width, height);

  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) {
      const cell = (y + x * height) * 4;
      const pixel = (x + y * width) * 4;

      for (let i = 0; i < 4; i += 1) {
        image.data[pixel + i] = i === 3 ? 255 : cells[cell + i];
      }
    }
  }
  context.putImageData(image, 0, 0);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob
          ? blob.arrayBuffer().then(resolve, reject)
          : reject(new Error("The picture could not be made.")),
      FILE_TYPE
    );
  });
};

const pngToCells = async (bytes) => {
  const bitmap = await createImageBitmap(
    new Blob([bytes], { type: FILE_TYPE })
  );

  if (bitmap.width !== width || bitmap.height !== height) {
    throw new Error(
      `This is not a Sandspiel creation: it is ${bitmap.width} x ${bitmap.height} pixels, not ${width} x ${height}.`
    );
  }

  const canvas = element("canvas", { height, width });
  const context = canvas.getContext("2d", { willReadFrequently: true });

  context.drawImage(bitmap, 0, 0);

  const image = context.getImageData(0, 0, width, height);
  const cells = new Uint8Array(width * height * 4);

  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) {
      const cell = (y + x * height) * 4;
      const pixel = (x + y * width) * 4;

      for (let i = 0; i < 4; i += 1) cells[cell + i] = image.data[pixel + i];
    }
  }

  return cells;
};

const reasonOf = (error) => (error && error.message) || "Something went wrong.";

class UI {
  constructor(root) {
    this.root = root;
    this.state = { paused: false, selectedElement: Species.Water, size: 2 };
    this.palette = pallette();
    this.message = element("p", { className: "os-message", hidden: true });
    this.panel = element("div", { className: "os-panel", hidden: true });
    window.UI = this;
    this.render();
  }

  setState(changes) {
    Object.assign(this.state, changes);
    this.render();
  }

  togglePause() {
    this.state.paused ? this.play() : this.pause();
  }

  play() {
    window.paused = false;
    this.setState({ paused: false });
  }

  pause() {
    window.paused = true;
    this.setState({ paused: true });
  }

  reset() {
    universe.push_undo();
    this.play();
    reset();
    this.say("");
  }

  say(text) {
    this.message.textContent = text;
    this.message.hidden = !text;
  }

  cellBytes() {
    return new Uint8Array(
      wasm.memory.buffer,
      universe.cells(),
      width * height * 4
    ).slice();
  }

  showCells(cells) {
    const target = new Uint8Array(
      wasm.memory.buffer,
      universe.cells(),
      width * height * 4
    );

    reset();
    window.stopboot = true;
    target.set(cells);
    universe.flush_undos();
    universe.push_undo();
    this.pause();
  }

  async loadSVG(svgString) {
    const imgData = await svgToImageData(svgString);
    const cells = new Uint8Array(width * height * 4);

    for (let i = 0, len = width * height * 4; i < len; i += 4) {
      cells[i] = rgbaToSpecies(
        imgData.data[i],
        imgData.data[i + 1],
        imgData.data[i + 2],
        imgData.data[i + 3]
      );
      cells[i + 1] = Math.floor(100 + Math.random() * 50);
      cells[i + 2] = 0;
      cells[i + 3] = 0;
    }
    this.showCells(cells);
  }

  async save() {
    try {
      const bytes = await cellsToPng();
      const saved = await os().request(
        "pick.save",
        { bytes, name: FILE_NAME, type: FILE_TYPE },
        [bytes]
      );

      if (saved) this.say(`Saved as ${saved.name}.`);
    } catch (error) {
      this.say(`Not saved: ${reasonOf(error)}`);
    }
  }

  async open() {
    try {
      const picked = await os().request("pick.open", { types: [".png"] });

      if (!picked) return;
      if (picked.bytes.byteLength > MAX_FILE_BYTES) {
        throw new Error("This file is too large to be a Sandspiel creation.");
      }
      this.showCells(await pngToCells(picked.bytes));
      this.say(`Opened ${picked.name}.`);
    } catch (error) {
      this.say(`Not opened: ${reasonOf(error)}`);
    }
  }

  async upload() {
    this.pause();
    try {
      const bytes = await cellsToPng();

      this.say("Putting it on Autonomi…");

      const { address } = await os().autonomi.upload({
        bytes,
        contentType: FILE_TYPE,
        name: FILE_NAME,
      });

      this.showAddress(address);
      this.say("");
    } catch (error) {
      this.say(`Not put on Autonomi: ${reasonOf(error)}`);
    }
  }

  async openAddress() {
    try {
      const typed = await os().request("dialog.prompt", {
        message: "The Autonomi address of a Sandspiel creation:",
      });
      const address =
        typeof typed === "string" ? typed.trim().toLowerCase() : "";

      if (!address) return;
      if (!/^[\da-f]{64}$/.test(address)) {
        throw new Error("An address is 64 characters of 0-9 and a-f.");
      }
      this.say("Reading it from Autonomi…");

      const { bytes } = await os().autonomi.download(address, {
        maxBytes: MAX_FILE_BYTES,
      });

      this.showCells(await pngToCells(bytes));
      this.say("Opened from Autonomi.");
    } catch (error) {
      this.say(`Not opened: ${reasonOf(error)}`);
    }
  }

  showAddress(address) {
    const copy = element("button", { textContent: "Copy" });

    copy.addEventListener("click", () => {
      os()
        .request("clipboard.write", { text: address })
        .then(() => this.say("Address copied."))
        .catch((error) => this.say(`Not copied: ${reasonOf(error)}`));
    });
    this.openPanel([
      element("h4", { textContent: "On Autonomi" }),
      element("p", {
        textContent: "Anyone with this address can open your creation:",
      }),
      element("code", { className: "os-address", textContent: address }),
      element("div", {}, [copy]),
    ]);
  }

  about() {
    const link = element("button", { textContent: "Sandspiel's source" });

    link.addEventListener("click", () => {
      os()
        .request("shell.open", { url: ABOUT_URL })
        .catch(() => {});
    });
    this.openPanel([
      element("h4", { textContent: "Sandspiel" }),
      element("p", {
        textContent:
          "A falling sand game by Max Bittker (2018), with Lu Wilson and others; MIT licence. Paint with the elements and watch them mix, burn, grow and flow. Ctrl+Z undoes, and an SVG pasted into the box is drawn in elements.",
      }),
      element("p", {
        textContent:
          "In Autonomi OS, creations are saved as files, and can be put on Autonomi and opened by their address; the sandspiel.club gallery is not part of it.",
      }),
      element("div", {}, [link]),
    ]);
  }

  openPanel(children) {
    const close = element("button", {
      className: "os-close",
      textContent: "Close",
    });

    close.addEventListener("click", () => {
      this.panel.hidden = true;
    });
    this.panel.replaceChildren(...children, close);
    this.panel.hidden = false;
  }

  button(label, onClick, { className = "", style = {} } = {}) {
    const node = element("button", { className });

    if (typeof label === "string") node.textContent = label;
    else node.append(label);
    Object.assign(node.style, style);
    node.addEventListener("click", onClick);

    return node;
  }

  elementButton(name) {
    const id = Species[name];
    const color = this.palette[id];
    const selected = id === this.state.selectedElement;
    const node = this.button(
      `  ${name}  `,
      () => this.setState({ selectedElement: id }),
      {
        className: selected ? "selected" : "",
      }
    );

    node.style.backgroundColor = selected
      ? color.replace("0.25", "1.5")
      : color;
    if (id === 14) {
      const rainbow =
        "linear-gradient(45deg, rgba(202, 121, 125, 0.25), rgba(169, 120, 200, 0.25), rgba(117, 118, 195, 0.25), rgba(117, 196, 193, 0.25), rgba(122, 203, 168, 0.25), rgba(185, 195, 117, 0.25), rgba(204, 186, 122, 0.25))";

      node.style.background = selected
        ? rainbow.replace(/0.25/g, "1.0")
        : rainbow;
    }

    return node;
  }

  render() {
    const { paused, selectedElement, size } = this.state;
    const sizes = element(
      "span",
      { className: "sizes" },
      sizeMap.map((radius, index) => {
        const node = this.button(
          svgIcon(`<circle cx="150" cy="150" r="${(3 + radius) * 3}" />`),
          (event) => {
            event.preventDefault();
            this.setState({ size: index });
          },
          {
            className: index === size ? "selected" : "",
            style: { padding: "0px" },
          }
        );

        node.title = `Brush ${index + 1}`;

        return node;
      })
    );
    const undo = this.button(
      "↜",
      () => {
        reset();
        universe.pop_undo();
      },
      { style: { fontSize: "35px" } }
    );

    undo.title = "Undo (Ctrl+Z)";

    const controls = [
      this.button(svgIcon(paused ? PLAY : PAUSE), () => this.togglePause(), {
        className: paused ? "selected" : "",
      }),
      this.button("Reset", () => this.reset()),
      ...(inOs()
        ? [
            this.button("Save", () => this.save()),
            this.button("Open", () => this.open()),
            this.button("Upload to Autonomi", () => this.upload(), {
              className: "os-wide",
            }),
            this.button("Open address", () => this.openAddress(), {
              className: "os-wide",
            }),
          ]
        : []),
      this.button("About", () => this.about()),
      sizes,
      undo,
      this.button("Wind", () => this.setState({ selectedElement: -1 }), {
        className: selectedElement === -1 ? "selected" : "",
      }),
      ...Object.keys(Species)
        .filter((key) => !Number.isInteger(Number.parseInt(key, 10)))
        .map((name) => this.elementButton(name)),
    ];

    this.root.replaceChildren(...controls, this.message, this.panel);
  }
}

const startUI = () => new UI(document.getElementById("ui"));

export { sizeMap, startUI };
