import { boot } from "./boot";
import { Universe } from "../crate/pkg";

import { startWebGL } from "./render";
import { fps } from "./fps";
import {} from "./paint";
import { startUI } from "./components/ui";
import { startFluid } from "./fluid";
import {} from "./layout";

let n = 300;
const universe = Universe.new(n, n);

let width = n;
let height = n;
const canvas = document.getElementById("sand-canvas");

canvas.height = n * Math.ceil(window.devicePixelRatio);
canvas.width = n * Math.ceil(window.devicePixelRatio);

document.getElementById("background").addEventListener("touchmove", (e) => {
  if (!window.paused) {
    if (e.cancelable) {
      e.preventDefault();
    }
  }
});

const fluid = startFluid({ universe });
const drawSand = startWebGL({ canvas, universe });

const renderLoop = () => {
  if (!window.paused) {
    fps.render();
    universe.tick();
    fluid.update();
  }
  drawSand();

  window.animationId = requestAnimationFrame(renderLoop);
};
renderLoop();
window.u = universe;

function reset() {
  fluid.reset();
  fluid.update();
  fluid.reset();
  fluid.update();

  universe.reset();
}

startUI();
boot(width, height);

document.addEventListener("keydown", function (event) {
  if ((event.ctrlKey || event.metaKey) && event.key === "z") {
    reset();
    universe.pop_undo();
  }
});

document.addEventListener("paste", function (event) {
  const text = event.clipboardData.getData("text/plain");
  if (text.includes("<svg")) {
    event.preventDefault();
    window.UI.loadSVG(text);
  }
});

export { canvas, width, height, universe, reset };
