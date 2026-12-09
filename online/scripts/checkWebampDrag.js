const { readFileSync } = require("fs");
const { JSDOM, VirtualConsole } = require("jsdom");

const [, , bundlePath, scaleArgument] = process.argv;
const VIEW = { height: 1600, width: 2400 };

const main = async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    pretendToBeVisual: true,
    runScripts: "outside-only",
    url: "http://localhost/",
    virtualConsole: new VirtualConsole(),
  });
  const { window } = dom;
  const { document } = window;

  if (scaleArgument) window.__webampScale = Number(scaleArgument);
  Object.defineProperty(window, "innerWidth", { value: VIEW.width });
  Object.defineProperty(window, "innerHeight", { value: VIEW.height });
  [document.body, document.documentElement].forEach((element) => {
    Object.defineProperty(element, "scrollWidth", { get: () => VIEW.width });
    Object.defineProperty(element, "scrollHeight", { get: () => VIEW.height });
  });
  window.HTMLCanvasElement.prototype.getContext = () =>
    new Proxy({}, { get: () => () => ({ data: new Uint8ClampedArray(4) }) });
  window.requestAnimationFrame = () => 0;
  window.cancelAnimationFrame = () => undefined;
  window.Image = class {
    set src(_value) {
      setTimeout(() => this.onload?.(), 0);
    }
  };
  window.eval(
    "window.FakeMedia = class { constructor() { return new Proxy(this, { get: (target, key) => key in target ? target[key] : () => () => {} }); } }"
  );
  window.eval(readFileSync(bundlePath, "latin1"));

  const webamp = new window.Webamp({ __customMediaClass: window.FakeMedia });
  const container = document.createElement("div");
  const settle = () =>
    new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
  const mouse = (target, type, x, y) =>
    target.dispatchEvent(
      new window.MouseEvent(type, {
        bubbles: true,
        button: 0,
        cancelable: true,
        clientX: x,
        clientY: y,
      })
    );

  document.body.append(container);
  await webamp.renderWhenReady(container);
  webamp.store.dispatch({
    positions: { main: { x: 100, y: 50 }, playlist: { x: 100, y: 166 } },
    type: "UPDATE_WINDOW_POSITIONS",
  });
  await settle();

  const titleBar = document.querySelector("#main-window #title-bar");

  mouse(titleBar, "mousedown", 300, 300);
  await settle();
  mouse(window, "mousemove", 340, 320);
  await settle();
  mouse(window, "mouseup", 340, 320);
  await settle();

  process.stdout.write(
    JSON.stringify(webamp.store.getState().windows.genWindows.main.position)
  );
  window.close();
};

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  }
);
