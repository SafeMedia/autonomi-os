/* eslint-disable typescript/no-unsafe-argument, typescript/no-unsafe-assignment, typescript/no-unsafe-call, typescript/no-unsafe-member-access, typescript/no-unsafe-return, no-param-reassign, unicorn/consistent-function-scoping */
(() => {
  const UNITS_A_METRE = 32;
  const GRAVITY = 9.8 * UNITS_A_METRE;
  const DIVE_PUSH =
    (40 / (Math.PI * (14 / UNITS_A_METRE) ** 2)) * UNITS_A_METRE;
  const DIVE_GRAVITY = GRAVITY + DIVE_PUSH;
  const HUG_PUSH = DIVE_PUSH;
  const FRICTION = 0.05;
  const MIN_SPEED = 3 * UNITS_A_METRE;
  const MAX_FALL = 40 * UNITS_A_METRE;
  const MAX_SPEED = 4000;
  const PENGUIN_RADIUS = 14;
  const FLOOR_Y = 320;
  const PERFECT_ANGLE = 0.55;
  const HIT_ANGLE = Math.PI - 2.4;
  const PERFECT_BOOST = 1.04;
  const DAY_SECONDS = 60;
  const PERFECT_SECONDS = 2;
  const DAY_BONUS_MAX = 60;
  const PERFECT_POINTS = 50;
  const FRENZY_COMBO = 4;
  const DUSK_SECONDS = 10;
  const BEAT = 120;
  const STEPS_PER_BAR = 16;
  const CHORDS = {
    Am: { notes: [57, 60, 64, 69], root: 45 },
    C: { notes: [60, 64, 67, 72], root: 48 },
    F: { notes: [57, 60, 65, 69], root: 41 },
    G: { notes: [59, 62, 67, 71], root: 43 },
  };
  const SONG = {
    bars: ["C", "G", "Am", "F", "C", "G", "Am", "F"],
    chords: CHORDS,
    lead: [
      [0, 0, 2, 72],
      [0, 2, 2, 76],
      [0, 4, 2, 79],
      [0, 6, 2, 76],
      [0, 8, 4, 84],
      [0, 12, 4, 79],
      [1, 0, 2, 71],
      [1, 2, 2, 74],
      [1, 4, 2, 79],
      [1, 6, 2, 74],
      [1, 8, 4, 83],
      [1, 12, 4, 79],
      [2, 0, 2, 69],
      [2, 2, 2, 72],
      [2, 4, 2, 76],
      [2, 6, 2, 72],
      [2, 8, 4, 81],
      [2, 12, 4, 76],
      [3, 0, 2, 69],
      [3, 2, 2, 72],
      [3, 4, 2, 77],
      [3, 6, 2, 72],
      [3, 8, 4, 81],
      [3, 12, 2, 79],
      [3, 14, 2, 77],
      [4, 0, 2, 84],
      [4, 2, 2, 83],
      [4, 4, 2, 81],
      [4, 6, 2, 79],
      [4, 8, 4, 76],
      [4, 12, 4, 72],
      [5, 0, 2, 79],
      [5, 2, 2, 81],
      [5, 4, 2, 83],
      [5, 6, 2, 81],
      [5, 8, 4, 79],
      [5, 12, 4, 74],
      [6, 0, 2, 76],
      [6, 2, 2, 79],
      [6, 4, 2, 81],
      [6, 6, 2, 79],
      [6, 8, 4, 76],
      [6, 12, 4, 72],
      [7, 0, 2, 77],
      [7, 2, 2, 76],
      [7, 4, 2, 74],
      [7, 6, 2, 72],
      [7, 8, 4, 74],
      [7, 12, 4, 76],
    ],
  };
  const SUBSTEP = 1 / 240;
  const BEST_KEY = "best";
  const MUTED_KEY = "muted";
  const MAX_FRAME_SECONDS = 0.05;

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

  const HILL = Object.freeze({
    band: [0, 300],
    dx: [160, 240],
    dy: [60, 120],
  });
  const FIRST_DROP = Object.freeze([
    [-120, 80],
    [0, 160],
  ]);
  const FLAT_HILLS = Object.freeze({
    keys: [
      [0, 160],
      [1, 160],
    ],
  });

  const between = (random, [low, high]) => low + random() * (high - low);

  const extendHills = (hills, upTo) => {
    const { keys, random } = hills;

    while (keys[keys.length - 1][0] < upTo) {
      const [x, y] = keys[keys.length - 1];
      const next = clamp(
        y + between(random, HILL.dy) * hills.sign,
        HILL.band[0],
        HILL.band[1]
      );

      keys.push([x + between(random, HILL.dx), next]);
      hills.sign = -hills.sign;
    }
  };

  const createHills = (random) => {
    const hills = { keys: FIRST_DROP.map((key) => [...key]), random, sign: 1 };

    extendHills(hills, 12_000);

    return hills;
  };

  const groundY = (x, hills = FLAT_HILLS) => {
    const { keys } = hills;

    if (x <= keys[0][0]) return keys[0][1];
    if (x >= keys[keys.length - 1][0]) {
      if (!hills.random) return keys[keys.length - 1][1];
      extendHills(hills, x + 10_000);
    }

    let low = 0;
    let high = keys.length - 1;

    while (high - low > 1) {
      const middle = Math.floor((low + high) / 2);

      if (keys[middle][0] <= x) low = middle;
      else high = middle;
    }

    const [x0, y0] = keys[low];
    const [x1, y1] = keys[high];
    const t = (x - x0) / (x1 - x0);

    return y0 + ((y1 - y0) * (1 - Math.cos(Math.PI * t))) / 2;
  };

  const slopeAt = (x, hills) =>
    (groundY(x + 1, hills) - groundY(x - 1, hills)) / 2;

  const readBest = () => {
    try {
      const stored = Number(localStorage.getItem(BEST_KEY));

      return Number.isFinite(stored) && stored > 0 ? Math.floor(stored) : 0;
    } catch {
      return 0;
    }
  };

  const keepBest = (best) => {
    try {
      localStorage.setItem(BEST_KEY, String(best));
    } catch {
      // empty
    }
  };

  const createGame = (random = Math.random) => {
    const hills = createHills(random);

    return {
      best: readBest(),
      bonus: 0,
      combo: 0,
      dayGained: 0,
      dayLeft: DAY_SECONDS,
      events: [],
      grounded: true,
      hills,
      hold: false,
      penguin: { vx: 0, vy: 0, x: 0, y: groundY(0, hills) - PENGUIN_RADIUS },
      perfects: 0,
      phase: "title",
      random,
      score: 0,
      time: 0,
    };
  };

  const emit = (state, type, extra = {}) => {
    state.events.push({
      type,
      x: state.penguin.x,
      y: state.penguin.y,
      ...extra,
    });
  };

  const startRun = (state) => {
    state.bonus = 0;
    state.combo = 0;
    state.dayGained = 0;
    state.dayLeft = DAY_SECONDS;
    state.grounded = true;
    state.penguin = {
      vx: MIN_SPEED,
      vy: 0,
      x: 0,
      y: groundY(0, state.hills) - PENGUIN_RADIUS,
    };
    state.perfects = 0;
    state.phase = "running";
    state.score = 0;
    state.time = 0;
    emit(state, "start");

    return state;
  };

  const scoreOf = (state) =>
    Math.floor(state.penguin.x / UNITS_A_METRE) + state.bonus;

  const endRun = (state) => {
    state.phase = "over";
    state.score = scoreOf(state);
    if (state.score > state.best) {
      state.best = state.score;
      keepBest(state.best);
    }
    emit(state, "over");
  };

  const tangentAt = (x, hills) => {
    const slope = slopeAt(x, hills);
    const length = Math.hypot(1, slope);

    return { tx: 1 / length, ty: slope / length };
  };

  const slide = (state, dt) => {
    const { hills, penguin } = state;
    const { tx, ty } = tangentAt(penguin.x, hills);
    let speed = penguin.vx * tx + penguin.vy * ty;

    speed += (GRAVITY + (state.hold ? HUG_PUSH : 0)) * ty * dt;
    speed *= 1 - FRICTION * dt;
    speed = clamp(speed, MIN_SPEED, MAX_SPEED);
    penguin.x += speed * tx * dt;

    const ahead = tangentAt(penguin.x, hills);

    penguin.y = groundY(penguin.x, hills) - PENGUIN_RADIUS;
    penguin.vx = speed * ahead.tx;
    penguin.vy = speed * ahead.ty;

    if (!state.hold) {
      const look = 1 / 60;
      const freeY = penguin.y + penguin.vy * look + 0.5 * GRAVITY * look * look;
      const hillY =
        groundY(penguin.x + penguin.vx * look, hills) - PENGUIN_RADIUS;

      if (freeY < hillY - 0.5) {
        state.grounded = false;
        emit(state, "launch", { up: -penguin.vy });
      }
    }
  };

  const fly = (state, dt) => {
    const { hills, penguin } = state;

    penguin.vy += (state.hold ? DIVE_GRAVITY : GRAVITY) * dt;
    penguin.vx = Math.max(MIN_SPEED, penguin.vx * (1 - FRICTION * dt));
    penguin.vy = Math.min(MAX_FALL, penguin.vy * (1 - FRICTION * dt));
    penguin.x += penguin.vx * dt;
    penguin.y += penguin.vy * dt;

    const hillY = groundY(penguin.x, hills) - PENGUIN_RADIUS;

    if (penguin.y < hillY) return;

    const { tx, ty } = tangentAt(penguin.x, hills);
    const along = penguin.vx * tx + penguin.vy * ty;
    const into = -penguin.vx * ty + penguin.vy * tx;
    const angle = Math.atan2(Math.max(0, into), Math.max(1, along));
    let speed;

    if (angle < PERFECT_ANGLE && along > 150 && ty > -0.05) {
      state.combo += 1;
      state.perfects += 1;
      state.bonus += PERFECT_POINTS * state.combo;
      const gained = Math.min(
        PERFECT_SECONDS + Math.min(2, state.combo * 0.5),
        DAY_BONUS_MAX - state.dayGained
      );

      state.dayGained += gained;
      state.dayLeft = Math.min(DAY_SECONDS, state.dayLeft + gained);
      speed = along * PERFECT_BOOST;
      emit(state, "perfect", { combo: state.combo });
      if (state.combo === FRENZY_COMBO) emit(state, "frenzy");
    } else {
      speed = along;
      if (angle > HIT_ANGLE) {
        if (state.combo > 0) emit(state, "comboLost");
        state.combo = 0;
      }
      emit(state, angle > HIT_ANGLE && ty < 0 ? "thud" : "land");
    }

    speed = clamp(speed, MIN_SPEED, MAX_SPEED);
    state.grounded = true;
    penguin.y = hillY;
    penguin.vx = speed * tx;
    penguin.vy = speed * ty;
  };

  const step = (state, dt, input = {}) => {
    state.events = [];

    if (state.phase !== "running") {
      if (input.start) startRun(state);
      return state;
    }

    state.hold = Boolean(input.hold);
    state.time += dt;
    if (state.dayLeft > DUSK_SECONDS && state.dayLeft - dt <= DUSK_SECONDS) {
      emit(state, "dusk");
    }
    state.dayLeft -= dt;

    let left = dt;

    while (left > 0 && state.phase === "running") {
      const piece = Math.min(SUBSTEP, left);

      if (state.grounded) slide(state, piece);
      else fly(state, piece);
      left -= piece;
    }

    state.score = scoreOf(state);
    if (state.dayLeft <= 0) {
      state.dayLeft = 0;
      endRun(state);
    }

    return state;
  };

  window.PenguinGlide = {
    BEAT,
    createGame,
    DAY_BONUS_MAX,
    DAY_SECONDS,
    DIVE_GRAVITY,
    DUSK_SECONDS,
    FIRST_DROP,
    FLOOR_Y,
    FRENZY_COMBO,
    GRAVITY,
    groundY,
    HILL,
    PENGUIN_RADIUS,
    PERFECT_ANGLE,
    PERFECT_POINTS,
    PERFECT_SECONDS,
    slopeAt,
    SONG,
    startRun,
    step,
    STEPS_PER_BAR,
    UNITS_A_METRE,
  };

  const canvas = document.querySelector("#penguin-glide");
  const context =
    canvas && canvas.getContext ? canvas.getContext("2d") : undefined;

  if (!canvas || !context) return;

  const state = createGame();
  const keys = new Map();
  const isHeld = (name) => [...keys.values()].includes(name);
  const keyPlace = (event) => event.code || event.key;
  const pointers = new Set();
  let startPressed = false;
  let paused = false;
  let muted = (() => {
    try {
      return localStorage.getItem(MUTED_KEY) === "true";
    } catch {
      return false;
    }
  })();
  let width = 0;
  let height = 0;
  let ratio = 1;
  let last = 0;
  const camera = { x: 0, zoom: 1 };
  const baseZoom = () => height / FLOOR_Y;
  const spray = [];
  const floats = [];
  const stars = Array.from({ length: 80 }, (_, index) => ({
    r: 0.6 + ((index * 7) % 5) / 4,
    x: ((index * 7919) % 1000) / 1000,
    y: ((index * 104_729) % 1000) / 1000,
  }));

  const resize = () => {
    ratio = Math.min(2, window.devicePixelRatio || 1);
    width = Math.max(1, Math.floor(window.innerWidth));
    height = Math.max(1, Math.floor(window.innerHeight));
    canvas.width = Math.floor(width * ratio);
    canvas.height = Math.floor(height * ratio);
  };

  const lerp = (from, to, share) => from + (to - from) * share;
  const mix = (one, other, share) =>
    one.map((value, index) => Math.round(lerp(value, other[index], share)));
  const rgb = ([r, g, b], alpha = 1) => `rgba(${r}, ${g}, ${b}, ${alpha})`;

  const SKY = [
    { at: 0, bottom: [224, 242, 254], top: [56, 189, 248] },
    { at: 0.55, bottom: [254, 240, 138], top: [96, 165, 250] },
    { at: 0.82, bottom: [251, 146, 60], top: [49, 46, 129] },
    { at: 1, bottom: [30, 41, 59], top: [2, 6, 23] },
  ];

  const skyAt = (progress) => {
    let index = 0;

    while (index < SKY.length - 2 && SKY[index + 1].at <= progress) index += 1;

    const from = SKY[index];
    const to = SKY[index + 1];
    const share = clamp((progress - from.at) / (to.at - from.at), 0, 1);

    return {
      bottom: mix(from.bottom, to.bottom, share),
      top: mix(from.top, to.top, share),
    };
  };

  const dayProgress = () =>
    state.phase === "title" ? 0.1 : 1 - state.dayLeft / DAY_SECONDS;

  const drawSky = () => {
    const progress = dayProgress();
    const sky = skyAt(progress);
    const gradient = context.createLinearGradient(0, 0, 0, height);

    gradient.addColorStop(0, rgb(sky.top));
    gradient.addColorStop(1, rgb(sky.bottom));
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);

    const night = clamp((progress - 0.75) / 0.25, 0, 1);

    if (night > 0) {
      context.fillStyle = `rgba(255, 255, 255, ${night * 0.9})`;
      for (const star of stars) {
        context.beginPath();
        context.arc(
          star.x * width,
          star.y * height * 0.7,
          star.r,
          0,
          Math.PI * 2
        );
        context.fill();
      }
    }

    const sunX = width * (0.85 - 0.75 * progress);
    const sunY = height * (0.12 + 0.75 * progress * progress);
    const sunColor = mix(
      [253, 224, 71],
      [249, 115, 22],
      clamp(progress / 0.85, 0, 1)
    );
    const halo = context.createRadialGradient(sunX, sunY, 10, sunX, sunY, 140);

    halo.addColorStop(0, rgb(sunColor, 0.55 * (1 - night)));
    halo.addColorStop(1, rgb(sunColor, 0));
    context.fillStyle = halo;
    context.fillRect(sunX - 140, sunY - 140, 280, 280);
    context.fillStyle = rgb(sunColor, 1 - night);
    context.beginPath();
    context.arc(sunX, sunY, 34, 0, Math.PI * 2);
    context.fill();

    if (night > 0) {
      context.fillStyle = `rgba(241, 245, 249, ${night})`;
      context.beginPath();
      context.arc(width * 0.2, height * 0.18, 22, 0, Math.PI * 2);
      context.fill();
    }
  };

  const drawRange = (factor, base, amplitude, wavelength, color) => {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(0, height);
    for (let screenX = 0; screenX <= width; screenX += 6) {
      const worldX = camera.x * factor + screenX;
      const y =
        base +
        amplitude * Math.sin(worldX / wavelength) +
        amplitude * 0.4 * Math.sin(worldX / (wavelength * 0.37) + 1);

      context.lineTo(screenX, height * y);
    }
    context.lineTo(width, height);
    context.closePath();
    context.fill();
  };

  const toScreen = (x, y) => ({
    x: (x - camera.x) * camera.zoom,
    y: height - (FLOOR_Y - y) * camera.zoom,
  });

  const drawHills = () => {
    const progress = dayProgress();
    const night = clamp((progress - 0.7) / 0.3, 0, 1);
    const snowTop = mix([248, 250, 252], [148, 163, 184], night);
    const snowDeep = mix([148, 163, 184], [51, 65, 85], night);
    const first = toScreen(camera.x, 0);
    const gradient = context.createLinearGradient(0, 0, 0, height);

    gradient.addColorStop(0, rgb(snowTop));
    gradient.addColorStop(1, rgb(snowDeep));
    context.fillStyle = gradient;
    context.beginPath();
    context.moveTo(first.x, height);

    const stepX = 4 / camera.zoom;
    const points = [];

    const until = camera.x + width / camera.zoom + stepX;

    for (let { x } = camera; x <= until; x += stepX) {
      const point = toScreen(x, groundY(x, state.hills));

      points.push(point);
      context.lineTo(point.x, point.y);
    }
    context.lineTo(width, height);
    context.closePath();
    context.fill();

    context.strokeStyle = rgb(mix([186, 230, 253], [71, 85, 105], night), 0.5);
    context.lineWidth = 10 * camera.zoom;
    context.beginPath();
    points.forEach(({ x, y }, index) => {
      if (index === 0) context.moveTo(x, y + 8 * camera.zoom);
      else context.lineTo(x, y + 8 * camera.zoom);
    });
    context.stroke();
    context.strokeStyle = rgb(mix([255, 255, 255], [203, 213, 225], night));
    context.lineWidth = 2.5;
    context.beginPath();
    points.forEach(({ x, y }, index) => {
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.stroke();
  };

  const drawPenguin = () => {
    const { penguin } = state;
    const at = toScreen(penguin.x, penguin.y);
    const flying = !state.grounded;
    const angle = flying
      ? Math.atan2(penguin.vy, penguin.vx) * 0.6
      : Math.atan2(penguin.vy, penguin.vx);
    const size = Math.max(camera.zoom, baseZoom() * 0.35);

    context.save();
    context.translate(at.x, at.y);
    context.rotate(angle);
    context.scale(size, size);

    if (!flying) {
      context.fillStyle = "rgba(15, 23, 42, 0.18)";
      context.beginPath();
      context.ellipse(0, 12, 17, 4, 0, 0, Math.PI * 2);
      context.fill();
    }

    context.fillStyle = "#111827";
    context.beginPath();
    context.ellipse(0, 0, 18, 11, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#f8fafc";
    context.beginPath();
    context.ellipse(2, 3, 12, 6.5, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#1f2937";
    context.beginPath();
    context.ellipse(-2, -2, 8, 3.5, flying ? -0.5 : 0.2, 0, Math.PI * 2);
    context.fill();

    context.fillStyle = "#f8fafc";
    context.beginPath();
    context.arc(10, -4, 3.2, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#111827";
    context.beginPath();
    context.arc(11, -4, 1.6, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#f97316";
    context.beginPath();
    context.moveTo(16, -3);
    context.lineTo(25, 0);
    context.lineTo(16, 2);
    context.closePath();
    context.fill();

    context.fillStyle = "#fb923c";
    context.beginPath();
    context.ellipse(-14, 6, 5, 2.5, 0.3, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.ellipse(-16, 1, 5, 2.5, -0.2, 0, Math.PI * 2);
    context.fill();

    if (state.combo >= 3) {
      context.strokeStyle = `rgba(250, 204, 21, ${0.5 + 0.3 * Math.sin(state.time * 12)})`;
      context.lineWidth = 3;
      context.beginPath();
      context.ellipse(0, 0, 24, 16, 0, 0, Math.PI * 2);
      context.stroke();
    }
    context.restore();
  };

  const drawSpray = () => {
    for (const flake of spray) {
      const at = toScreen(flake.x, flake.y);

      context.globalAlpha = clamp(flake.life / 0.5, 0, 1) * 0.8;
      context.fillStyle = "#ffffff";
      context.beginPath();
      context.arc(at.x, at.y, flake.r * camera.zoom, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  };

  const text = (
    value,
    x,
    y,
    size,
    align = "left",
    color = "#0f172a",
    weight = 700
  ) => {
    context.font = `${weight} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    context.textAlign = align;
    context.textBaseline = "middle";
    context.fillStyle = color;
    context.fillText(value, x, y);
  };

  const metres = (units) =>
    `${Math.floor(units / UNITS_A_METRE).toLocaleString("en-US")} m`;

  const drawHud = () => {
    const progress = dayProgress();
    const dark = progress > 0.7;
    const ink = dark ? "#f8fafc" : "#0f172a";
    const soft = dark ? "#cbd5e1" : "#334155";

    text(metres(state.penguin.x), 18, 30, 30, "left", ink, 800);
    text(
      `speed ${Math.round(Math.hypot(state.penguin.vx, state.penguin.vy) / UNITS_A_METRE)}`,
      18,
      58,
      14,
      "left",
      soft,
      600
    );
    text(
      `best ${state.best.toLocaleString("en-US")}`,
      width - 18,
      30,
      15,
      "right",
      soft,
      600
    );
    if (state.combo > 0) {
      text(
        `PERFECT ×${state.combo}`,
        width - 18,
        58,
        15,
        "right",
        "#f59e0b",
        800
      );
    }

    const barWidth = Math.min(260, width * 0.4);
    const barX = (width - barWidth) / 2;

    context.fillStyle = dark ? "rgba(255,255,255,0.18)" : "rgba(15,23,42,0.15)";
    context.fillRect(barX, 22, barWidth, 8);
    context.fillStyle = dark ? "#fde68a" : "#f59e0b";
    context.fillRect(
      barX,
      22,
      barWidth * clamp(state.dayLeft / DAY_SECONDS, 0, 1),
      8
    );
    text("daylight", width / 2, 44, 12, "center", soft, 600);

    for (const float of floats) {
      context.globalAlpha = clamp(float.life, 0, 1);
      text(
        float.text,
        float.x,
        float.y,
        float.size,
        "center",
        float.color,
        800
      );
    }
    context.globalAlpha = 1;
  };

  const drawNotice = (title, lines) => {
    context.fillStyle = "rgba(15, 23, 42, 0.55)";
    context.fillRect(0, 0, width, height);
    text(
      title,
      width / 2,
      height * 0.36,
      Math.min(56, width / 10),
      "center",
      "#f8fafc",
      800
    );
    lines.forEach((line, index) => {
      text(
        line,
        width / 2,
        height * 0.36 + 50 + index * 26,
        16,
        "center",
        "#e2e8f0",
        500
      );
    });
  };

  const draw = () => {
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawSky();

    const progress = dayProgress();
    const night = clamp((progress - 0.7) / 0.3, 0, 1);

    drawRange(
      0.15,
      0.62,
      0.08,
      420,
      rgb(mix([186, 230, 253], [30, 41, 59], night), 0.7)
    );
    drawRange(
      0.35,
      0.72,
      0.07,
      260,
      rgb(mix([148, 197, 253], [15, 23, 42], night), 0.75)
    );
    drawHills();
    drawSpray();
    drawPenguin();
    drawHud();

    if (state.phase === "title") {
      drawNotice("PENGUIN GLIDE", [
        "Hold Space (or touch) to dive and to hug the hills: downhill is speed.",
        "Let go at a crest to fly. Land along a slope for a PERFECT.",
        "Perfects keep the day going; when the sun sets, the run ends.",
        "Space, or a tap, to start · P pauses · M mutes",
      ]);
    } else if (state.phase === "over") {
      drawNotice(`NIGHT FELL AT ${metres(state.penguin.x).toUpperCase()}`, [
        `Score ${state.score.toLocaleString("en-US")} · ${state.perfects} perfect landing${state.perfects === 1 ? "" : "s"}`,
        state.score >= state.best && state.score > 0
          ? "A new best!"
          : `Best ${state.best.toLocaleString("en-US")}`,
        "Space, or a tap, to glide again",
      ]);
    } else if (paused) {
      drawNotice("PAUSED", ["P to go on"]);
    }
  };

  let audio;
  let master;
  let noise;
  let wind;

  const ensureAudio = () => {
    if (audio) return audio;

    audio = new (window.AudioContext || window.webkitAudioContext)();
    master = audio.createGain();
    master.gain.value = 0.5;
    master.connect(audio.destination);

    const buffer = audio.createBuffer(
      1,
      audio.sampleRate * 2,
      audio.sampleRate
    );
    const samples = buffer.getChannelData(0);

    for (let index = 0; index < samples.length; index += 1) {
      samples[index] = Math.random() * 2 - 1;
    }
    noise = buffer;

    const source = audio.createBufferSource();
    const filter = audio.createBiquadFilter();
    const gain = audio.createGain();

    source.buffer = noise;
    source.loop = true;
    filter.type = "bandpass";
    filter.frequency.value = 700;
    filter.Q.value = 0.7;
    gain.gain.value = 0;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start();
    wind = { filter, gain };

    return audio;
  };

  const envelope = (at, gain, seconds) => {
    const volume = audio.createGain();

    volume.gain.setValueAtTime(gain, at);
    volume.gain.exponentialRampToValueAtTime(0.001, at + seconds);
    volume.connect(master);

    return volume;
  };

  const tone = (type, hz, seconds, gain, slideTo) => {
    if (muted) return;

    try {
      ensureAudio();

      const at = audio.currentTime;
      const oscillator = audio.createOscillator();

      oscillator.type = type;
      oscillator.frequency.setValueAtTime(hz, at);
      if (slideTo) {
        oscillator.frequency.exponentialRampToValueAtTime(
          slideTo,
          at + seconds
        );
      }
      oscillator.connect(envelope(at, gain, seconds));
      oscillator.start(at);
      oscillator.stop(at + seconds);
    } catch {
      // empty
    }
  };

  const hiss = (seconds, hz, gain) => {
    if (muted) return;

    try {
      ensureAudio();

      const at = audio.currentTime;
      const source = audio.createBufferSource();
      const filter = audio.createBiquadFilter();

      source.buffer = noise;
      filter.type = "lowpass";
      filter.frequency.value = hz;
      source.connect(filter);
      filter.connect(envelope(at, gain, seconds));
      source.start(at);
      source.stop(at + seconds);
    } catch {
      // empty
    }
  };

  const jingle = (notes, gap = 0.1) => {
    notes.forEach((hz, index) => {
      setTimeout(() => tone("triangle", hz, 0.22, 0.07), index * gap * 1000);
    });
  };

  const SOUNDS = {
    comboLost: () => tone("sawtooth", 220, 0.25, 0.04, 110),
    dusk: () => jingle([988, 784, 659], 0.22),
    frenzy: () => jingle([784, 988, 1175, 1568, 1976], 0.07),
    land: () => tone("sine", 140, 0.09, 0.05, 90),
    launch: (up) => {
      hiss(0.25, 2500, 0.08);
      if (up > 250) tone("sine", 420, 0.22, 0.05, 840);
    },
    over: () => jingle([659, 523, 440, 330], 0.18),
    perfect: (combo) => {
      tone(
        "sine",
        880 * 1.06 ** Math.min(combo, 12),
        0.18,
        0.09,
        1320 * 1.06 ** Math.min(combo, 12)
      );
      tone("triangle", 1320, 0.12, 0.04);
    },
    start: () => jingle([523, 659, 784, 1047], 0.09),
    thud: () => hiss(0.18, 260, 0.2),
  };

  const midiHz = (note) => 440 * 2 ** ((note - 69) / 12);
  const STEPS = SONG.bars.length * STEPS_PER_BAR;
  const music = { nextAt: 0, playing: false, step: 0, timer: undefined };
  const stepSeconds = () => 60 / BEAT / 4;

  const voice = (at, type, hz, seconds, gain, filterHz) => {
    const oscillator = audio.createOscillator();
    let into = envelope(at, gain, seconds);

    if (filterHz) {
      const filter = audio.createBiquadFilter();

      filter.type = "lowpass";
      filter.frequency.value = filterHz;
      filter.connect(into);
      into = filter;
    }
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(hz, at);
    oscillator.connect(into);
    oscillator.start(at);
    oscillator.stop(at + seconds);
  };

  const noiseAt = (at, seconds, filterType, hz, gain) => {
    const source = audio.createBufferSource();
    const filter = audio.createBiquadFilter();

    source.buffer = noise;
    filter.type = filterType;
    filter.frequency.value = hz;
    source.connect(filter);
    filter.connect(envelope(at, gain, seconds));
    source.start(at);
    source.stop(at + seconds);
  };

  const playStep = (index, at) => {
    const bar = Math.floor(index / STEPS_PER_BAR);
    const slot = index % STEPS_PER_BAR;
    const chord = SONG.chords[SONG.bars[bar]];
    const sixteenth = stepSeconds();
    const frenzy = state.combo >= FRENZY_COMBO;

    if (slot % 8 === 0) voice(at, "sine", 70, 0.18, 0.2);
    if (slot === 4 || slot === 12) noiseAt(at, 0.12, "bandpass", 2200, 0.06);
    if (slot % 2 === 0) {
      noiseAt(at, 0.03, "highpass", 8000, slot % 4 === 2 ? 0.05 : 0.025);
    }
    if (slot % 4 === 0) {
      voice(at, "triangle", midiHz(chord.root), sixteenth * 3, 0.1, 500);
    }
    voice(at, "sine", midiHz(chord.notes[slot % 4]), 0.11, 0.035);
    if (frenzy) {
      voice(
        at,
        "triangle",
        midiHz(chord.notes[(slot + 2) % 4] + 12),
        0.08,
        0.025
      );
    }
    SONG.lead
      .filter(([leadBar, leadSlot]) => leadBar === bar && leadSlot === slot)
      .forEach((note) => {
        const seconds = sixteenth * note[2] * 0.9;

        voice(at, "square", midiHz(note[3]), seconds, 0.03, 2600);
        voice(at, "triangle", midiHz(note[3]), seconds, 0.04);
      });
  };

  const stopMusic = () => {
    if (!music.playing) return;
    clearInterval(music.timer);
    music.playing = false;
  };

  const startMusic = () => {
    if (music.playing) return;

    try {
      ensureAudio();
      if (audio.state === "suspended") audio.resume();
      music.playing = true;
      music.step = 0;
      music.nextAt = audio.currentTime + 0.05;
      music.timer = setInterval(() => {
        while (music.nextAt < audio.currentTime + 0.12) {
          playStep(music.step, music.nextAt);
          music.nextAt += stepSeconds();
          music.step = (music.step + 1) % STEPS;
        }
      }, 25);
    } catch {
      // empty
    }
  };

  const blow = () => {
    if (!wind) return;

    const speed = Math.hypot(state.penguin.vx, state.penguin.vy);
    const share =
      state.phase === "running" && !paused ? clamp(speed / 2600, 0, 1) : 0;
    const level = muted ? 0 : share * (state.grounded ? 0.08 : 0.18);

    wind.gain.gain.setTargetAtTime(level, audio.currentTime, 0.08);
    wind.filter.frequency.setTargetAtTime(
      400 + share * 900,
      audio.currentTime,
      0.1
    );
  };

  const HOLD_KEYS = new Set([" ", "ArrowDown"]);

  const inputNow = () => {
    const input = {
      hold: [...HOLD_KEYS].some(isHeld) || pointers.size > 0,
      start: startPressed,
    };

    startPressed = false;

    return input;
  };

  const onKeyDown = (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;

    const { key } = event;

    if (key === "p" || key === "P") {
      if (state.phase === "running") paused = !paused;
    } else if (key === "m" || key === "M") {
      muted = !muted;
      try {
        localStorage.setItem(MUTED_KEY, String(muted));
      } catch {
        // empty
      }
    } else if (key === "Enter") {
      startPressed = true;
    } else if (HOLD_KEYS.has(key)) {
      if (!event.repeat) startPressed = true;
      keys.set(keyPlace(event), key);
      event.preventDefault();
    }
  };

  const onKeyUp = (event) => keys.delete(keyPlace(event));

  const onPointerDown = (event) => {
    canvas.focus({ preventScroll: true });
    pointers.add(event.pointerId);
    startPressed = true;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // empty
    }
  };
  const onPointerUp = (event) => pointers.delete(event.pointerId);

  const float = (value, color, size, above) => {
    const at = toScreen(state.penguin.x, state.penguin.y);

    floats.push({
      color,
      life: 1.4,
      size,
      text: value,
      x: at.x,
      y: at.y - above,
    });
  };

  const react = (events) => {
    for (const { combo, type, up } of events) {
      if (type === "launch") SOUNDS.launch(up);
      else if (type === "perfect") {
        SOUNDS.perfect(combo);
        float(
          combo > 1 ? `PERFECT ×${combo}` : "PERFECT",
          "#f59e0b",
          22 + Math.min(10, combo),
          58
        );
        float(
          `+${PERFECT_SECONDS + Math.min(2, combo * 0.5)} s of daylight`,
          "#fde68a",
          13,
          34
        );
      } else if (SOUNDS[type]) SOUNDS[type]();
    }
  };

  const follow = (dt) => {
    const { penguin } = state;
    const above = Math.max(1, FLOOR_Y - penguin.y);
    const zoomWanted = baseZoom() * Math.min(1, (0.8 * FLOOR_Y) / above);
    const share = Math.min(1, dt * 6);

    camera.zoom += (zoomWanted - camera.zoom) * share;
    camera.x = penguin.x - (width * 0.3) / camera.zoom;
  };

  const frame = (now) => {
    const dt = Math.min(MAX_FRAME_SECONDS, (now - last) / 1000 || 0);

    last = now;
    if (paused) {
      inputNow();
    } else {
      step(state, dt, inputNow());
      react(state.events);

      const { penguin } = state;
      const speed = Math.hypot(penguin.vx, penguin.vy);

      if (state.grounded && speed > 450 && state.phase === "running") {
        for (let count = 0; count < 2; count += 1) {
          spray.push({
            life: 0.3 + Math.random() * 0.3,
            r: 1 + Math.random() * 1.5,
            vx: -speed * 0.3 - Math.random() * 120,
            vy: -120 - Math.random() * 160,
            x: penguin.x - 12,
            y: penguin.y + 10,
          });
        }
      }
      for (const flake of spray) {
        flake.x += flake.vx * dt;
        flake.y += flake.vy * dt;
        flake.vy += 500 * dt;
        flake.life -= dt;
      }
      for (let index = spray.length - 1; index >= 0; index -= 1) {
        if (spray[index].life <= 0) spray.splice(index, 1);
      }
      for (const word of floats) {
        word.y -= 40 * dt;
        word.life -= dt * 0.8;
      }
      for (let index = floats.length - 1; index >= 0; index -= 1) {
        if (floats[index].life <= 0) floats.splice(index, 1);
      }
      follow(dt);
    }
    if (state.phase === "running" && !paused && !muted) startMusic();
    else stopMusic();
    blow();
    draw();
    window.requestAnimationFrame(frame);
  };

  window.PenguinGlide.live = () => ({
    audio: audio ? audio.state : "none",
    combo: state.combo,
    dayLeft: state.dayLeft,
    grounded: state.grounded,
    hills: state.hills,
    paused,
    penguin: { ...state.penguin },
    phase: state.phase,
    score: state.score,
  });

  window.addEventListener("resize", resize);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", () => {
    keys.clear();
    pointers.clear();
    if (state.phase === "running") paused = true;
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state.phase === "running") paused = true;
  });
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());

  resize();
  camera.zoom = baseZoom();
  follow(1);
  canvas.focus({ preventScroll: true });
  window.requestAnimationFrame((now) => {
    last = now;
    frame(now);
  });
})();
