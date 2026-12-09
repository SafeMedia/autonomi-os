import * as wasm from "../crate/pkg/sandtable_bg.wasm";
import { Species } from "../crate/pkg/sandtable";
import { Universe } from "../crate/pkg";

const memory = wasm.memory;

let fsh = require("./glsl/sand.glsl");
let vsh = require("./glsl/sandVertex.glsl");

const compile = (gl, type, source) => {
  const shader = gl.createShader(type);

  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(
      `Sandspiel's shader did not compile: ${gl.getShaderInfoLog(shader)}`
    );
  }

  return shader;
};

let startWebGL = ({ canvas, universe, isSnapshot = false }) => {
  const gl = canvas.getContext("webgl", { preserveDrawingBuffer: isSnapshot });
  const program = gl.createProgram();

  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vsh));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fsh));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(
      `Sandspiel's shaders did not link: ${gl.getProgramInfoLog(program)}`
    );
  }

  const width = universe.width();
  const height = universe.height();
  const buffer = gl.createBuffer();

  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, 4, -1, -1, 4, -1]),
    gl.STATIC_DRAW
  );

  const texture = gl.createTexture();

  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

  const position = gl.getAttribLocation(program, "position");
  const uniforms = {};

  for (const name of ["t", "data", "resolution", "dpi", "isSnapshot"]) {
    uniforms[name] = gl.getUniformLocation(program, name);
  }

  let tick = 0;

  return () => {
    tick += 1;

    const cells = new Uint8Array(
      memory.buffer,
      universe.cells(),
      width * height * 4
    );

    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      width,
      height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      cells
    );
    gl.uniform1f(uniforms.t, tick);
    gl.uniform1i(uniforms.data, 0);
    gl.uniform2f(
      uniforms.resolution,
      gl.drawingBufferWidth,
      gl.drawingBufferHeight
    );
    gl.uniform1f(uniforms.dpi, window.devicePixelRatio * 2);
    gl.uniform1i(uniforms.isSnapshot, isSnapshot ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
};

let snapshot = (universe) => {
  let canvas = document.createElement("canvas");
  canvas.width = universe.width() / 2;
  canvas.height = universe.height() / 2;
  let render = startWebGL({ universe, canvas, isSnapshot: true });
  render();

  return canvas.toDataURL("image/png");
};

let pallette = () => {
  let canvas = document.createElement("canvas");

  let species = Object.values(Species).filter((x) => Number.isInteger(x));
  let range = Math.max(...species) + 1;
  let universe = Universe.new(range, 1);
  canvas.width = 3;
  canvas.height = range;
  universe.reset();

  species.forEach((id) => universe.paint(id, 0, 1, id));

  let render = startWebGL({ universe, canvas, isSnapshot: true });
  render();
  let ctx = canvas.getContext("webgl");
  let data = new Uint8Array(range * 4);
  ctx.readPixels(0, 0, 1, range, ctx.RGBA, ctx.UNSIGNED_BYTE, data);
  let colors = {};
  species.forEach((id) => {
    let index = (range - 1 - id) * 4;
    let color = `rgba(${data[index]},${data[index + 1]}, ${
      data[index + 2]
    }, 0.25)`;
    colors[id] = color;
  });
  return colors;
};

export { startWebGL, snapshot, pallette };
