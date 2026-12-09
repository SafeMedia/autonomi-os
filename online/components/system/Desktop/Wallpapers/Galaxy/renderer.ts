import {
  buildViewProjection,
  pointScale,
} from "components/system/Desktop/Wallpapers/Galaxy/camera";
import {
  CAMERA,
  defaultConfig,
  GALAXY,
  type GalaxyConfig,
} from "components/system/Desktop/Wallpapers/Galaxy/config";
import {
  type GalaxyLayer,
  type GalaxyLayerTarget,
  generateGalaxy,
  PARTICLE_FLOATS,
  PARTICLE_STRIDE,
} from "components/system/Desktop/Wallpapers/Galaxy/generate";

export type GalaxyRenderer = {
  destroy: () => void;
  resize: (width: number, height: number) => void;
  setTilt: (x: number, y: number) => void;
  setVisible: (visible: boolean) => void;
};

const MAX_RADIUS_GLSL = GALAXY.maxRadius.toFixed(2);

const NOVA_CYCLE_SECONDS = 55;
const NOVA_RATE_GLSL = (1 / NOVA_CYCLE_SECONDS).toFixed(6);

const buildSpriteVertexShader = (crisp: boolean): string => `
attribute vec2 aCorner;
attribute vec4 aOrbit;
attribute vec4 aMotion;
attribute vec4 aColor;
uniform mat4 uViewProj;
uniform vec2 uViewport;
uniform float uTime;
uniform float uPatternRot;
uniform float uPointScale;
uniform float uAlpha;
uniform float uTwinkleAmp;
uniform vec2 uSizeRange; // sprite footprint limits (px): anti-alias floor, cap
uniform float uVignette;
uniform vec4 uWarp; // x: amplitude, y: cos(node), z: sin(node), w: start
${
  crisp
    ? `uniform float uSpike;
uniform float uNova;
uniform float uSpikeGate; // sprite size (device px) where spikes begin
varying float vSpike;
varying float vNova;`
    : `uniform vec2 uDepthFade; // x: camera distance, y: 1 / depth range
uniform float uDustNear;`
}
varying vec4 vColor;
varying vec2 vCoord;

void main() {
  float a = aOrbit.x;
  float phi = aOrbit.w + aMotion.x * uTime;
  float theta = aOrbit.z + uPatternRot;
  vec2 e = vec2(a * cos(phi), a * aOrbit.y * sin(phi));
  float sT = sin(theta);
  float cT = cos(theta);
  vec2 pos = vec2(cT * e.x - sT * e.y, sT * e.x + cT * e.y);
  // Integral-sign warp of the outer disk: height offset follows
  // sin(azimuth - node), growing towards the rim (Gaia DR2)
  float z = aMotion.y + uWarp.x * smoothstep(uWarp.w, ${MAX_RADIUS_GLSL}, a) *
    (pos.y * uWarp.y - pos.x * uWarp.z) / max(a, 0.2);
  vec4 clip = uViewProj * vec4(pos, z, 1.0);
${
  crisp
    ? `  // Supernova channel: each cycle a rolling hash window elects one star
  // of the layer to flare ~50x and decay over seconds
  float novaTick = uTime * ${NOVA_RATE_GLSL};
  float novaPhase = fract(novaTick);
  float novaPick = uNova * step(
    abs(fract(aMotion.w * 0.159155) - fract(floor(novaTick) * 0.618034)),
    0.00007);
  float nova = novaPick *
    smoothstep(0.0, 0.02, novaPhase) * exp(-novaPhase * 9.0);
  float sizePx = aMotion.z * (1.0 + nova * 3.0) * uPointScale /
    max(clip.w, 0.0001);`
    : `  float sizePx = aMotion.z * uPointScale / max(clip.w, 0.0001);`
}
  float twinkle = 1.0 + uTwinkleAmp *
    sin(uTime * (1.5 + fract(aMotion.w * 0.6366) * 2.5) + aMotion.w);
  // A gaussian narrower than ~half a pixel is undersampled: its summed
  // brightness swings with the sub-pixel position, so slowly drifting stars
  // would shimmer. Smaller sprites spread over the floor footprint instead,
  // dimmed so their total light is unchanged
  float shownSize = clamp(sizePx, uSizeRange.x, uSizeRange.y);
  float coverage = min(sizePx / shownSize, 1.0);
  // Optical vignette, evaluated per sprite (it varies far slower than any
  // sprite's extent) so no fullscreen pass is needed to apply it
  float vignette = 1.0 - uVignette * 0.28 *
    smoothstep(0.4, 0.9, length(clip.xy / max(clip.w, 0.0001)) * 0.5);
  float fade = coverage * coverage * vignette;

  // Sprites are instanced quads, not points: each corner is pushed out in
  // clip space by half the sprite size. Partly off-screen sprites then clip
  // per pixel instead of vanishing once their center leaves the viewport
  // (Metal and most mobile GL drivers cull points that way), and no driver
  // point-size limit can shrink the big glow sprites
  vCoord = aCorner;
  gl_Position = clip +
    vec4(aCorner * shownSize / uViewport * clip.w, 0.0, 0.0);
${
  crisp
    ? `  // Only sprites big enough to read as saturated stars grow spikes; the
  // gate scales with resolution so hiDPI screens spike the same stars.
  // A supernova always spikes hard at peak, so the flare reads as a
  // dazzling star with a cross flare rather than a flat white ball
  vSpike = max(uSpike * clamp((shownSize / uSpikeGate - 1.0) * 1.08, 0.0, 1.0),
    uSpike * nova * 4.0);
  vNova = min(nova * 2.0, 1.0);
  vColor = vec4(aColor.rgb,
    aColor.a * uAlpha * twinkle * fade * (1.0 + nova * 5.0));`
    : `  // Inclination asymmetry of extinction: dust on the near side of a tilted
  // disk blocks the light column behind it, while far-side dust is hidden
  // by the disk's own glow - the cue astronomers read to tell which edge
  // of a galaxy is closer. Near-side lanes darken more, far-side less.
  float nearness = clamp(0.5 + (uDepthFade.x - clip.w) * uDepthFade.y,
    0.0, 1.0);
  float dustBias = mix(1.0, mix(0.72, 1.28, nearness), uDustNear);

  vColor = vec4(aColor.rgb,
    aColor.a * uAlpha * twinkle * fade * dustBias);`
}
}
`;

const buildSpriteFragmentShader = (crisp: boolean): string => `
precision mediump float;
varying vec4 vColor;
varying vec2 vCoord;
${crisp ? "varying float vSpike;\nvarying float vNova;" : ""}
uniform vec3 uFalloff; // x: exponent, y: exp(-exponent), z: 1/(1-y)

void main() {
  vec2 p = vCoord;
  float r2 = dot(p, p);

  if (r2 > 1.0) discard;

  float falloff = (exp(-uFalloff.x * r2) - uFalloff.y) * uFalloff.z;
${
  crisp
    ? `  // A supernova sharpens its profile (cubed falloff) so the flare shows a
  // compact saturated core with a steep skirt instead of a flat disc
  falloff = mix(falloff, falloff * falloff * falloff, vNova);
  // Four-point diffraction spikes along the screen axes, as telescope
  // spider vanes draw them on the saturated stars of NASA/ESA photographs
  float spikes = vSpike * (1.0 - r2) *
    (exp(-48.0 * p.x * p.x) + exp(-48.0 * p.y * p.y));`
    : ""
}
  // The R2 dither needs the integer pixel coordinate intact; GPUs that run
  // mediump at fp16 would collapse the fract, so the coordinate is read at
  // high precision wherever the hardware offers it
#ifdef GL_FRAGMENT_PRECISION_HIGH
  highp vec2 ditherCoord = gl_FragCoord.xy;
#else
  vec2 ditherCoord = gl_FragCoord.xy;
#endif
  float dither =
    fract(dot(ditherCoord, vec2(0.75487767, 0.56984029))) - 0.5;
  float weight =
    vColor.a * ${crisp ? "(falloff + spikes)" : "falloff"} * (1.0 + dither * 0.1);

  gl_FragColor = vec4(vColor.rgb * weight, weight);
}
`;

const COMPOSITE_VERTEX_SHADER = `
attribute vec2 aPos;
varying vec2 vUv;

void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const COMPOSITE_FRAGMENT_SHADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;
uniform sampler2D uTex;
uniform float uTonemap;
uniform float uAberration;
uniform float uGrainSeed; // negative: no grain or vignette (dust composite)

void main() {
  vec3 color;

  if (uAberration > 0.0) {
    // Residual chromatic aberration of long-exposure optics: a slight
    // radial RGB split that grows toward the frame corners, felt on the
    // nebulous glow rather than seen on the stars
    vec2 shift = (vUv - 0.5) * uAberration;

    color = vec3(
      texture2D(uTex, vUv + shift).r,
      texture2D(uTex, vUv).g,
      texture2D(uTex, vUv - shift).b);
  } else {
    color = texture2D(uTex, vUv).rgb;
  }

  // Filmic shoulder for the HDR glow: exactly linear below the knee so the
  // tuned mid-tones pass through untouched, then an exponential rolloff
  // that compresses the core's stacked brightness into a warm gradient
  // instead of letting it clip to flat white
  vec3 over = max(color - 0.6, 0.0);
  vec3 shouldered = min(color, vec3(0.6)) + 0.4 * (1.0 - exp(-over * 2.5));
  // A per-channel rolloff bleaches every overexposed texel to the same
  // white. Scaling all channels by the brightest one's rolloff keeps the
  // bulge's golden hue through the gradient, as film does, so the plateau
  // reads as glowing Population II light and only the nucleus whites out
  float peak = max(max(color.r, color.g), color.b);
  float peakShouldered =
    min(peak, 0.6) + 0.4 * (1.0 - exp(-max(peak - 0.6, 0.0) * 2.5));
  vec3 hueKept = color * (peakShouldered / max(peak, 0.0001));

  color = mix(color, mix(shouldered, hueKept, 0.6), uTonemap);

  if (uGrainSeed >= 0.0) {
    // Sensor grain rides on the glow (the shot noise of a long exposure)
    // and the lens vignette eases the corners down; both multiply, so black
    // stays black. Sprites get the same vignette in their vertex shader.
    // Sine-free hash: sin() of large arguments bands on mobile GPUs
    vec3 p3 = fract(vec3(gl_FragCoord.xy, uGrainSeed) * 0.1031);
    p3 += dot(p3, p3.zyx + 31.32);
    float noise = fract((p3.x + p3.y) * p3.z);

    color *= (1.0 - 0.28 * smoothstep(0.4, 0.9, length(vUv - 0.5))) *
      (1.0 + (noise - 0.5) * 0.07);
  }

  gl_FragColor = vec4(color, 1.0);
}
`;

const ABERRATION_STRENGTH = 0.003;

const QUALITY_FRACTIONS = [1, 0.72, 0.5, 0.32];
const BOUND_POINTS = ((): number[] => {
  const points: number[] = [];

  for (let index = 0; index < 8; index += 1) {
    const angle = (index / 8) * Math.PI * 2;

    points.push(
      1.45 * Math.cos(angle),
      1.45 * Math.sin(angle),
      -0.5,
      1.45 * Math.cos(angle),
      1.45 * Math.sin(angle),
      0.5
    );
  }

  return points;
})();
const SIZE_REFERENCE_HEIGHT = 900;
const MIN_EFFECTIVE_FPS = 60;
const MIN_SPRITE_SIGMA = 0.55;

type GalaxyCanvas = HTMLCanvasElement | OffscreenCanvas;

const getContext = (
  canvas: GalaxyCanvas,
  lowPower: boolean
): WebGLRenderingContext => {
  const attributes: WebGLContextAttributes = {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: lowPower ? "low-power" : "high-performance",
    preserveDrawingBuffer: false,
    stencil: false,
  };
  const context =
    canvas.getContext("webgl2", attributes) ||
    canvas.getContext("webgl", attributes);

  if (!context) throw new Error("Failed to getContext for Galaxy wallpaper");

  return context;
};

const isMobileDevice = (): boolean =>
  typeof navigator === "object" &&
  /android|iphone|ipad|mobi/i.test(navigator.userAgent);

const randomSeed = (): number => Math.trunc(Math.random() * 0x7ffffffe) + 1;

const attachShader = (
  gl: WebGLRenderingContext,
  program: WebGLProgram,
  type: number,
  source: string
): void => {
  const shader = gl.createShader(type) as WebGLShader;

  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  gl.attachShader(program, shader);
};

const startProgram = (
  gl: WebGLRenderingContext,
  vertexSource: string,
  fragmentSource: string,
  attributeNames: string[]
): WebGLProgram => {
  const program = gl.createProgram();

  attachShader(gl, program, gl.VERTEX_SHADER, vertexSource);
  attachShader(gl, program, gl.FRAGMENT_SHADER, fragmentSource);
  attributeNames.forEach((name, location) =>
    gl.bindAttribLocation(program, location, name)
  );
  gl.linkProgram(program);

  return program;
};

const checkProgram = (
  gl: WebGLRenderingContext,
  program: WebGLProgram
): WebGLProgram => {
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const logs = (gl.getAttachedShaders(program) || []).map((shader) =>
      gl.getShaderInfoLog(shader)
    );

    throw new Error(
      [gl.getProgramInfoLog(program), ...logs].filter(Boolean).join("\n") ||
        "Program link failed"
    );
  }

  return program;
};

export const createGalaxyRenderer = (
  canvas: GalaxyCanvas,
  config?: Partial<GalaxyConfig>
): GalaxyRenderer => {
  const { faceOn, speed } = { ...defaultConfig, ...config };
  const isMobile = isMobileDevice();
  const gl = getContext(canvas, isMobile);
  let wideGamut = false;

  try {
    if ("drawingBufferColorSpace" in gl) {
      gl.drawingBufferColorSpace = "display-p3";
      wideGamut = gl.drawingBufferColorSpace === "display-p3";
    }
  } catch {
    // empty
  }

  gl.getExtension("KHR_parallel_shader_compile");

  const spriteAttributes = ["aCorner", "aOrbit", "aMotion", "aColor"];
  const [pendingCrisp, pendingSoft] = [true, false].map((crisp) =>
    startProgram(
      gl,
      buildSpriteVertexShader(crisp),
      buildSpriteFragmentShader(crisp),
      spriteAttributes
    )
  );
  const pendingComposite = startProgram(
    gl,
    COMPOSITE_VERTEX_SHADER,
    COMPOSITE_FRAGMENT_SHADER,
    ["aPos"]
  );
  gl.flush();

  const layers = generateGalaxy(isMobile ? 0.55 : 1, wideGamut, randomSeed());
  const azimuthStart = Math.random() * Math.PI * 2;
  const createSpriteVariant = (
    pendingProgram: WebGLProgram
  ): {
    program: WebGLProgram;
    uniforms: Record<string, null | WebGLUniformLocation>;
  } => {
    const program = checkProgram(gl, pendingProgram);

    return {
      program,
      uniforms: {
        alpha: gl.getUniformLocation(program, "uAlpha"),
        depthFade: gl.getUniformLocation(program, "uDepthFade"),
        dustNear: gl.getUniformLocation(program, "uDustNear"),
        falloff: gl.getUniformLocation(program, "uFalloff"),
        nova: gl.getUniformLocation(program, "uNova"),
        patternRot: gl.getUniformLocation(program, "uPatternRot"),
        pointScale: gl.getUniformLocation(program, "uPointScale"),
        sizeRange: gl.getUniformLocation(program, "uSizeRange"),
        spike: gl.getUniformLocation(program, "uSpike"),
        spikeGate: gl.getUniformLocation(program, "uSpikeGate"),
        time: gl.getUniformLocation(program, "uTime"),
        twinkleAmp: gl.getUniformLocation(program, "uTwinkleAmp"),
        viewport: gl.getUniformLocation(program, "uViewport"),
        viewProj: gl.getUniformLocation(program, "uViewProj"),
        vignette: gl.getUniformLocation(program, "uVignette"),
        warp: gl.getUniformLocation(program, "uWarp"),
      },
    };
  };
  const crispSprites = createSpriteVariant(pendingCrisp);
  const softSprites = createSpriteVariant(pendingSoft);
  const spriteVariants = [crispSprites, softSprites];
  const compositeProgram = checkProgram(gl, pendingComposite);
  const compositeUniforms = {
    aberration: gl.getUniformLocation(compositeProgram, "uAberration"),
    grainSeed: gl.getUniformLocation(compositeProgram, "uGrainSeed"),
    tonemap: gl.getUniformLocation(compositeProgram, "uTonemap"),
  };
  let activeProgram: undefined | WebGLProgram;
  const bindProgram = (program: WebGLProgram): void => {
    if (activeProgram !== program) {
      gl.useProgram(program);
      activeProgram = program;
    }
  };
  const warpNode = Math.random() * Math.PI * 2;
  const warpCos = Math.cos(warpNode);
  const warpSin = Math.sin(warpNode);

  bindProgram(compositeProgram);
  gl.uniform1i(gl.getUniformLocation(compositeProgram, "uTex"), 0);

  const gl2 = gl as WebGL2RenderingContext;
  const isWebGL2 = typeof gl2.createVertexArray === "function";
  const vaoExtension = isWebGL2
    ? undefined
    : gl.getExtension("OES_vertex_array_object") || undefined;
  const instancedExtension = isWebGL2
    ? undefined
    : gl.getExtension("ANGLE_instanced_arrays") || undefined;

  if (!isWebGL2 && !instancedExtension) {
    throw new Error("Instanced arrays unsupported for Galaxy wallpaper");
  }

  const setInstanced = (location: number): void => {
    if (isWebGL2) gl2.vertexAttribDivisor(location, 1);
    else instancedExtension?.vertexAttribDivisorANGLE(location, 1);
  };
  const drawSprites = (count: number): void => {
    if (isWebGL2) gl2.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    else {
      instancedExtension?.drawArraysInstancedANGLE(
        gl.TRIANGLE_STRIP,
        0,
        4,
        count
      );
    }
  };
  const vertexArrays: (WebGLVertexArrayObject | WebGLVertexArrayObjectOES)[] =
    [];
  const createStateBinder = (applyState: () => void): (() => void) => {
    if (isWebGL2) {
      const vertexArray = gl2.createVertexArray();

      gl2.bindVertexArray(vertexArray);
      applyState();
      // eslint-disable-next-line unicorn/no-null
      gl2.bindVertexArray(null);
      vertexArrays.push(vertexArray);

      return () => gl2.bindVertexArray(vertexArray);
    }

    if (vaoExtension) {
      const vertexArray = vaoExtension.createVertexArrayOES();

      vaoExtension.bindVertexArrayOES(vertexArray);
      applyState();
      // eslint-disable-next-line unicorn/no-null
      vaoExtension.bindVertexArrayOES(null);
      vertexArrays.push(vertexArray);

      return () => vaoExtension.bindVertexArrayOES(vertexArray);
    }

    return applyState;
  };
  const buffers = layers.map((layer) => {
    const buffer = gl.createBuffer();
    const uploaded = layer;

    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, layer.data, gl.STATIC_DRAW);
    uploaded.data = new ArrayBuffer(0);

    return buffer;
  });
  const cornerBuffer = gl.createBuffer();

  gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW
  );

  const layerBinders = layers.map((layer, index) =>
    createStateBinder(() => {
      gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuffer);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[index]);
      gl.enableVertexAttribArray(1);
      gl.enableVertexAttribArray(2);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, PARTICLE_STRIDE, 0);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, PARTICLE_STRIDE, 16);
      gl.vertexAttribPointer(
        3,
        4,
        gl.UNSIGNED_BYTE,
        true,
        PARTICLE_STRIDE,
        PARTICLE_FLOATS * 4
      );
      setInstanced(1);
      setInstanced(2);
      setInstanced(3);
    })
  );
  const quadBuffer = gl.createBuffer();

  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW
  );

  const quadBinder = createStateBinder(() => {
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.enableVertexAttribArray(0);
    gl.disableVertexAttribArray(1);
    gl.disableVertexAttribArray(2);
    gl.disableVertexAttribArray(3);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  });

  type RenderTarget = {
    framebuffer: WebGLFramebuffer;
    height: number;
    internalFormat: number;
    texture: WebGLTexture;
    type: number;
    width: number;
  };
  const createRenderTarget = (
    internalFormat: number,
    type: number
  ): RenderTarget => {
    const texture = gl.createTexture();
    const framebuffer = gl.createFramebuffer();

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    return { framebuffer, height: 0, internalFormat, texture, type, width: 0 };
  };
  const sizeRenderTarget = (
    target: RenderTarget,
    toWidth: number,
    toHeight: number
  ): void => {
    const sized = target;

    sized.width = toWidth;
    sized.height = toHeight;
    gl.bindTexture(gl.TEXTURE_2D, sized.texture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      sized.internalFormat,
      toWidth,
      toHeight,
      0,
      gl.RGBA,
      sized.type,
      // eslint-disable-next-line unicorn/no-null
      null
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, sized.framebuffer);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      sized.texture,
      0
    );
  };
  let glowFormat: number = gl.RGBA;
  let glowType: number = gl.UNSIGNED_BYTE;
  let glowHdr = false;

  if (isWebGL2) {
    if (
      gl.getExtension("EXT_color_buffer_float") ||
      gl.getExtension("EXT_color_buffer_half_float")
    ) {
      glowFormat = gl2.RGBA16F;
      glowType = gl2.HALF_FLOAT;
      glowHdr = true;
    }
  } else {
    const halfFloat = gl.getExtension("OES_texture_half_float");

    if (
      halfFloat &&
      gl.getExtension("EXT_color_buffer_half_float") &&
      gl.getExtension("OES_texture_half_float_linear")
    ) {
      glowType = halfFloat.HALF_FLOAT_OES;
      glowHdr = true;
    }
  }

  const glowTarget = createRenderTarget(glowFormat, glowType);
  const dustTarget = createRenderTarget(gl.RGBA, gl.UNSIGNED_BYTE);

  sizeRenderTarget(glowTarget, 2, 2);

  let useRenderTargets =
    gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;

  if (!useRenderTargets && glowHdr) {
    glowHdr = false;
    glowTarget.internalFormat = gl.RGBA;
    glowTarget.type = gl.UNSIGNED_BYTE;
    sizeRenderTarget(glowTarget, 2, 2);
    useRenderTargets =
      gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  }

  // eslint-disable-next-line unicorn/no-null
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.DITHER);
  gl.enable(gl.BLEND);

  let { height, width } = canvas;
  let visible = true;
  let destroyed = false;
  let frameId = 0;
  let lastFrameTime = 0;
  let previousTick = 0;
  let tickInterval = 1000 / 60;
  let ticksSinceRender = 0;
  let quality = 0;
  let frameTimeAverage = 1000 / 60;
  let renderInterval = 1000 / 60;
  let framesAtQuality = 0;
  let tiltX = 0;
  let tiltY = 0;
  let smoothTiltX = 0;
  let smoothTiltY = 0;
  const canvasElement = canvas;
  const baseDistance =
    CAMERA.distance * (isMobile ? CAMERA.mobileDistanceMul : 1);
  const baseElevation = faceOn
    ? CAMERA.elevationFaceOn
    : CAMERA.elevation +
      (isMobile ? CAMERA.mobileElevationAdd : 0) +
      (Math.random() * 2 - 1) * CAMERA.elevationJitter;
  let simTime = Math.random() * NOVA_CYCLE_SECONDS;

  type LayerDraw = {
    binder: () => void;
    falloffCut: number;
    layer: GalaxyLayer;
    minSize: number;
    variant: typeof crispSprites;
  };

  const layerGroups: Record<GalaxyLayerTarget, LayerDraw[]> = {
    background: [],
    dust: [],
    foreground: [],
    glow: [],
    stars: [],
  };

  layers.forEach((layer, index) =>
    layerGroups[layer.target].push({
      binder: layerBinders[index],
      falloffCut: Math.exp(-layer.falloffK),
      layer,
      minSize: MIN_SPRITE_SIGMA * 2 * Math.sqrt(2 * layer.falloffK),
      variant:
        layer.spikeAmp > 0 || layer.novaAmp > 0 ? crispSprites : softSprites,
    })
  );

  const drawGroup = (
    target: GalaxyLayerTarget,
    passScale: number,
    viewportWidth: number,
    viewportHeight: number
  ): void => {
    const fraction = QUALITY_FRACTIONS[quality];
    const alphaBoost = Math.min(1 / fraction, 2.2);
    const sizeScale = (height / SIZE_REFERENCE_HEIGHT) * passScale;
    const basePointScale = pointScale(height) * passScale;
    const vignette =
      target === "dust" || (target === "glow" && useRenderTargets) ? 0 : 1;

    gl.blendFunc(
      target === "dust" ? gl.ZERO : gl.ONE,
      target === "dust" ? gl.ONE_MINUS_SRC_COLOR : gl.ONE
    );

    const draws = layerGroups[target];

    for (const { binder, falloffCut, layer, minSize, variant } of draws) {
      const count = Math.floor(layer.count * fraction);

      if (count > 0) {
        const { uniforms } = variant;

        bindProgram(variant.program);
        binder();
        gl.uniform1f(uniforms.pointScale, basePointScale * layer.sizeMul);
        gl.uniform3f(
          uniforms.falloff,
          layer.falloffK,
          falloffCut,
          1 / (1 - falloffCut)
        );
        gl.uniform1f(uniforms.alpha, layer.alpha * alphaBoost);
        gl.uniform2f(
          uniforms.sizeRange,
          minSize,
          Math.max(layer.maxPointSize * sizeScale, minSize)
        );
        gl.uniform1f(uniforms.vignette, vignette);
        gl.uniform2f(uniforms.viewport, viewportWidth, viewportHeight);
        gl.uniform1f(uniforms.twinkleAmp, layer.twinkleAmp);
        if (uniforms.spike) gl.uniform1f(uniforms.spike, layer.spikeAmp);
        if (uniforms.nova) gl.uniform1f(uniforms.nova, layer.novaAmp);
        if (uniforms.dustNear) {
          gl.uniform1f(uniforms.dustNear, target === "dust" ? 1 : 0);
        }
        gl.uniform4f(
          uniforms.warp,
          GALAXY.warpAmplitude * layer.patternMul,
          warpCos,
          warpSin,
          GALAXY.warpStart
        );
        gl.uniform1f(
          uniforms.patternRot,
          layer.patternMul * GALAXY.patternSpeed * simTime
        );
        drawSprites(count);
      }
    }
  };

  const compositeTarget = (target: RenderTarget, additive: boolean): void => {
    bindProgram(compositeProgram);
    quadBinder();
    gl.blendFunc(additive ? gl.ONE : gl.ZERO, additive ? gl.ONE : gl.SRC_COLOR);
    gl.uniform1f(compositeUniforms.tonemap, additive && glowHdr ? 1 : 0);
    gl.uniform1f(
      compositeUniforms.aberration,
      additive ? ABERRATION_STRENGTH : 0
    );
    gl.uniform1f(
      compositeUniforms.grainSeed,
      additive ? (simTime * 61.8) % 97 : -1
    );
    gl.bindTexture(gl.TEXTURE_2D, target.texture);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const adaptQuality = (frameTime: number): void => {
    frameTimeAverage +=
      (Math.min(frameTime, renderInterval * 4) - frameTimeAverage) * 0.04;
    framesAtQuality += 1;

    if (framesAtQuality < 90) return;

    if (
      frameTimeAverage > renderInterval * 1.6 &&
      quality < QUALITY_FRACTIONS.length - 1
    ) {
      quality += 1;
      framesAtQuality = 0;
    } else if (frameTimeAverage < renderInterval * 1.12 && quality > 0) {
      quality -= 1;
      framesAtQuality = 0;
    }
  };

  const renderFrame = (now: number): void => {
    if (destroyed || !visible) return;

    frameId = requestAnimationFrame(renderFrame);

    if (previousTick) {
      const tickDelta = now - previousTick;

      if (tickDelta > 0 && tickDelta < 90) {
        tickInterval += (tickDelta - tickInterval) * 0.05;
      }
    }

    previousTick = now;
    ticksSinceRender += 1;

    const renderDivisor = Math.max(
      1,
      Math.floor(1000 / tickInterval / MIN_EFFECTIVE_FPS)
    );

    if (ticksSinceRender < renderDivisor) return;

    ticksSinceRender = 0;
    renderInterval = tickInterval * renderDivisor;

    const deltaTime = lastFrameTime ? (now - lastFrameTime) / 1000 : 1 / 60;

    lastFrameTime = now;

    if (deltaTime <= 0) return;

    const clampedDelta = Math.min(deltaTime, 0.1);

    simTime += clampedDelta * speed;
    adaptQuality(deltaTime * 1000);

    const smoothing = Math.min(clampedDelta * CAMERA.smoothing, 1);

    smoothTiltX += (tiltX - smoothTiltX) * smoothing;
    smoothTiltY += (tiltY - smoothTiltY) * smoothing;

    const cameraDistance =
      baseDistance * (1 + 0.025 * Math.sin(simTime * 0.11));
    const viewProjection = buildViewProjection(
      {
        azimuth:
          azimuthStart +
          simTime * CAMERA.azimuthDriftSpeed +
          smoothTiltX * CAMERA.parallaxAzimuth,
        distance: cameraDistance,
        elevation: Math.min(
          Math.max(
            baseElevation - smoothTiltY * CAMERA.parallaxElevation,
            0.15
          ),
          1.5
        ),
        panX: -smoothTiltX * CAMERA.parallaxPan,
        panY: smoothTiltY * CAMERA.parallaxPan,
      },
      width,
      height
    );

    for (const { program, uniforms } of spriteVariants) {
      bindProgram(program);
      gl.uniformMatrix4fv(uniforms.viewProj, false, viewProjection);
      gl.uniform1f(uniforms.time, simTime);

      if (uniforms.depthFade) {
        gl.uniform2f(uniforms.depthFade, cameraDistance, 0.55);
      }

      if (uniforms.spikeGate) {
        gl.uniform1f(
          uniforms.spikeGate,
          Math.max((9 * height) / SIZE_REFERENCE_HEIGHT, 4)
        );
      }
    }

    let boundsMinX = width;
    let boundsMinY = height;
    let boundsMaxX = 0;
    let boundsMaxY = 0;

    for (let point = 0; point < BOUND_POINTS.length; point += 3) {
      const px = BOUND_POINTS[point];
      const py = BOUND_POINTS[point + 1];
      const pz = BOUND_POINTS[point + 2];
      const clipW =
        viewProjection[3] * px +
        viewProjection[7] * py +
        viewProjection[11] * pz +
        viewProjection[15];

      if (clipW <= 0.05) {
        boundsMinX = 0;
        boundsMinY = 0;
        boundsMaxX = width;
        boundsMaxY = height;
        break;
      }

      const screenX =
        (((viewProjection[0] * px +
          viewProjection[4] * py +
          viewProjection[8] * pz +
          viewProjection[12]) /
          clipW) *
          0.5 +
          0.5) *
        width;
      const screenY =
        (((viewProjection[1] * px +
          viewProjection[5] * py +
          viewProjection[9] * pz +
          viewProjection[13]) /
          clipW) *
          0.5 +
          0.5) *
        height;

      boundsMinX = Math.min(boundsMinX, screenX);
      boundsMinY = Math.min(boundsMinY, screenY);
      boundsMaxX = Math.max(boundsMaxX, screenX);
      boundsMaxY = Math.max(boundsMaxY, screenY);
    }

    const boundsMargin = height * 0.08 + 16;
    const scissorX = Math.max(0, Math.floor(boundsMinX - boundsMargin));
    const scissorY = Math.max(0, Math.floor(boundsMinY - boundsMargin));
    const scissorWidth = Math.min(
      width - scissorX,
      Math.ceil(boundsMaxX + boundsMargin) - scissorX
    );
    const scissorHeight = Math.min(
      height - scissorY,
      Math.ceil(boundsMaxY + boundsMargin) - scissorY
    );

    if (useRenderTargets) {
      const targetScale = Math.min(quality >= 2 ? 0.3 : 0.45, 620 / height);
      const targetWidth = Math.max(1, Math.ceil(width * targetScale));
      const targetHeight = Math.max(1, Math.ceil(height * targetScale));

      if (
        glowTarget.width !== targetWidth ||
        glowTarget.height !== targetHeight
      ) {
        sizeRenderTarget(glowTarget, targetWidth, targetHeight);
        sizeRenderTarget(dustTarget, targetWidth, targetHeight);
      }

      gl.viewport(0, 0, targetWidth, targetHeight);
      gl.clearColor(0, 0, 0, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, glowTarget.framebuffer);
      gl.clear(gl.COLOR_BUFFER_BIT);
      drawGroup("glow", targetScale, targetWidth, targetHeight);
      gl.clearColor(1, 1, 1, 1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, dustTarget.framebuffer);
      gl.clear(gl.COLOR_BUFFER_BIT);
      drawGroup("dust", targetScale, targetWidth, targetHeight);
      // eslint-disable-next-line unicorn/no-null
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    gl.viewport(0, 0, width, height);
    gl.clearColor(0.0012, 0.0018, 0.005, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    drawGroup("background", 1, width, height);

    if (useRenderTargets) {
      if (scissorWidth > 0 && scissorHeight > 0) {
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(scissorX, scissorY, scissorWidth, scissorHeight);
      }

      compositeTarget(glowTarget, true);
      drawGroup("stars", 1, width, height);
      compositeTarget(dustTarget, false);
      gl.disable(gl.SCISSOR_TEST);
    } else {
      drawGroup("glow", 1, width, height);
      drawGroup("stars", 1, width, height);
      drawGroup("dust", 1, width, height);
    }

    drawGroup("foreground", 1, width, height);
  };

  const start = (): void => {
    lastFrameTime = 0;
    previousTick = 0;
    ticksSinceRender = 0;
    frameId = requestAnimationFrame(renderFrame);
  };

  start();

  return {
    destroy: () => {
      destroyed = true;

      cancelAnimationFrame(frameId);

      if (gl.isContextLost()) return;

      vertexArrays.forEach((vertexArray) => {
        if (isWebGL2) gl2.deleteVertexArray(vertexArray);
        else vaoExtension?.deleteVertexArrayOES(vertexArray);
      });
      buffers.forEach((buffer) => gl.deleteBuffer(buffer));
      gl.deleteBuffer(quadBuffer);
      gl.deleteBuffer(cornerBuffer);
      [glowTarget, dustTarget].forEach((target) => {
        gl.deleteFramebuffer(target.framebuffer);
        gl.deleteTexture(target.texture);
      });
      gl.deleteProgram(crispSprites.program);
      gl.deleteProgram(softSprites.program);
      gl.deleteProgram(compositeProgram);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
    resize: (newWidth, newHeight) => {
      width = Math.max(1, Math.floor(newWidth));
      height = Math.max(1, Math.floor(newHeight));
      canvasElement.width = width;
      canvasElement.height = height;
    },
    setTilt: (x, y) => {
      tiltX = Math.min(Math.max(x, -1), 1);
      tiltY = Math.min(Math.max(y, -1), 1);
    },
    setVisible: (newVisible) => {
      if (visible === newVisible || destroyed) return;

      visible = newVisible;

      if (visible) start();
      else cancelAnimationFrame(frameId);
    },
  };
};
