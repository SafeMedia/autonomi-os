/* eslint-disable typescript/no-unsafe-argument, typescript/no-unsafe-assignment, typescript/no-unsafe-call, typescript/no-unsafe-member-access, typescript/no-unsafe-return, no-param-reassign, unicorn/consistent-function-scoping */
(() => {
  const FIELD = 12;
  const SHIP_HALF = 0.42;
  const SHIP_LENGTH = 1.2;
  const SPAWN_Z = 70;
  const START_SPEED = 16;
  const LEVEL_SECONDS = 15;
  const SPEED_PER_LEVEL = 1.12;
  const MAX_LEVEL = 30;
  const STEER = 14;
  const STEER_ACCEL = 70;
  const POINTER_GAIN = 7;
  const LANE = 1.25;
  const LANES = Math.floor((2 * FIELD) / LANE);
  const ROW_CUBES = 4;
  const MAX_ROW_CUBES = 12;
  const ROW_GAP = 6;
  const MIN_ROW_GAP = 3;
  const FIRST_ROW_Z = 20;
  const PATH_DRIFT = 2.4;
  const BEAT = 140;
  const STEPS_PER_BAR = 16;
  const CHORDS = {
    Am: { notes: [57, 60, 64, 69], root: 45 },
    C: { notes: [60, 64, 67, 72], root: 48 },
    F: { notes: [53, 57, 60, 65], root: 41 },
    G: { notes: [55, 59, 62, 67], root: 43 },
  };
  const SONG = {
    bars: ["Am", "F", "C", "G", "Am", "F", "C", "G"],
    chords: CHORDS,
    lead: [
      [0, 0, 2, 69],
      [0, 2, 2, 72],
      [0, 4, 4, 76],
      [0, 8, 2, 74],
      [0, 10, 2, 72],
      [0, 12, 4, 74],
      [1, 0, 2, 72],
      [1, 2, 2, 69],
      [1, 4, 4, 77],
      [1, 8, 2, 76],
      [1, 10, 2, 74],
      [1, 12, 4, 72],
      [2, 0, 2, 76],
      [2, 2, 2, 79],
      [2, 4, 4, 84],
      [2, 8, 2, 83],
      [2, 10, 2, 79],
      [2, 12, 4, 76],
      [3, 0, 2, 74],
      [3, 2, 2, 79],
      [3, 4, 4, 83],
      [3, 8, 4, 81],
      [3, 12, 4, 79],
      [4, 0, 2, 69],
      [4, 2, 2, 72],
      [4, 4, 4, 76],
      [4, 8, 2, 74],
      [4, 10, 2, 72],
      [4, 12, 4, 74],
      [5, 0, 2, 72],
      [5, 2, 2, 69],
      [5, 4, 4, 77],
      [5, 8, 2, 76],
      [5, 10, 2, 74],
      [5, 12, 4, 72],
      [6, 0, 2, 76],
      [6, 2, 2, 79],
      [6, 4, 4, 84],
      [6, 8, 2, 83],
      [6, 10, 2, 79],
      [6, 12, 4, 76],
      [7, 0, 2, 74],
      [7, 2, 2, 79],
      [7, 4, 4, 83],
      [7, 8, 2, 81],
      [7, 10, 2, 79],
      [7, 12, 2, 76],
      [7, 14, 2, 71],
    ],
  };
  const tempoAt = (level) => Math.min(1.6, 1.04 ** level);

  const BEST_KEY = "best";
  const MUTED_KEY = "muted";
  const MAX_FRAME_SECONDS = 0.05;

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

  const laneX = (lane) => -FIELD + LANE / 2 + lane * LANE;
  const laneOf = (x) =>
    clamp(Math.round((x + FIELD - LANE / 2) / LANE), 0, LANES - 1);

  const speedAt = (level) => START_SPEED * SPEED_PER_LEVEL ** level;
  const rowCubesAt = (level) => Math.min(MAX_ROW_CUBES, ROW_CUBES + level);
  const rowGapAt = (level) => Math.max(MIN_ROW_GAP, ROW_GAP - level * 0.35);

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

  const createGame = (random = Math.random) => ({
    best: readBest(),
    cubes: [],
    distance: 0,
    level: 0,
    nextRowAt: 0,
    phase: "title",
    random,
    safeX: 0,
    score: 0,
    ship: { vx: 0, x: 0 },
    speed: START_SPEED,
    time: 0,
  });

  const spawnRow = (state, z = SPAWN_Z) => {
    const { random } = state;

    state.safeX = clamp(
      state.safeX + (random() - 0.5) * 2 * PATH_DRIFT,
      -FIELD + 1.5,
      FIELD - 1.5
    );

    const safeLane = laneOf(state.safeX);
    const open = [];

    for (let lane = 0; lane < LANES; lane += 1) {
      if (Math.abs(lane - safeLane) > 1) open.push(lane);
    }

    const count = Math.min(rowCubesAt(state.level), open.length);
    const row = [];

    for (let index = 0; index < count; index += 1) {
      const pick = Math.floor(random() * open.length);
      const [lane] = open.splice(pick, 1);

      row.push({
        hue: (state.level * 29 + lane * 7) % 360,
        x: laneX(lane) + (random() - 0.5) * 0.3,
        z,
      });
    }

    state.cubes.push(...row);

    return row;
  };

  const startRun = (state) => {
    state.cubes = [];
    state.distance = 0;
    state.level = 0;
    state.phase = "running";
    state.safeX = 0;
    state.score = 0;
    state.ship = { vx: 0, x: 0 };
    state.speed = START_SPEED;
    state.time = 0;

    let z = FIRST_ROW_Z;

    while (z <= SPAWN_Z) {
      spawnRow(state, z);
      z += rowGapAt(0);
    }

    state.nextRowAt = z - SPAWN_Z;

    return state;
  };

  const hits = (ship, cube, travel = 0) => {
    const reach = 0.5 + SHIP_LENGTH / 2 - 0.1;

    return (
      cube.z < reach &&
      cube.z + travel > -reach &&
      Math.abs(cube.x - ship.x) < 0.5 + SHIP_HALF * 0.85
    );
  };

  const step = (state, dt, input = {}) => {
    if (state.phase !== "running") return state;

    const { ship } = state;

    state.time += dt;
    state.level = Math.min(MAX_LEVEL, Math.floor(state.time / LEVEL_SECONDS));
    state.speed = speedAt(state.level);
    state.distance += state.speed * dt;
    state.score = Math.floor(state.distance);

    const steer = input.steer || 0;

    let wanted = steer * STEER;

    if (typeof input.targetX === "number") {
      wanted = clamp((input.targetX - ship.x) * POINTER_GAIN, -STEER, STEER);
    }

    ship.vx += clamp(wanted - ship.vx, -STEER_ACCEL * dt, STEER_ACCEL * dt);
    ship.x = clamp(
      ship.x + ship.vx * dt,
      -FIELD + SHIP_HALF,
      FIELD - SHIP_HALF
    );
    if (Math.abs(ship.x) >= FIELD - SHIP_HALF) ship.vx = 0;

    const travel = state.speed * dt;

    state.cubes.forEach((cube) => {
      cube.z -= travel;
    });

    const crashed = state.cubes.some((cube) => hits(ship, cube, travel));

    state.cubes = state.cubes.filter((cube) => cube.z > -4);

    while (state.distance >= state.nextRowAt) {
      spawnRow(state);
      state.nextRowAt += rowGapAt(state.level);
    }

    if (crashed) {
      state.phase = "over";
      if (state.score > state.best) {
        state.best = state.score;
        keepBest(state.best);
      }
    }

    return state;
  };

  window.CubeRacer = {
    BEAT,
    createGame,
    FIELD,
    hits,
    LANE,
    laneOf,
    LEVEL_SECONDS,
    SONG,
    SPAWN_Z,
    spawnRow,
    SPEED_PER_LEVEL,
    START_SPEED,
    startRun,
    step,
    STEPS_PER_BAR,
    tempoAt,
  };

  const canvas = document.querySelector("#cube-racer");
  const context =
    canvas && canvas.getContext ? canvas.getContext("2d") : undefined;

  if (!canvas || !context) return;

  const EYE_HEIGHT = 2.4;
  const EYE_BACK = 6;
  const FOCAL = 0.9;
  const MAX_ROLL = 0.12;
  const MAX_LAG = 0.7;
  const VIEW_FOLLOW = 9;

  const state = createGame();
  const keys = new Map();
  const isHeld = (name) => [...keys.values()].includes(name);
  const keyPlace = (event) => event.code || event.key;
  let pointer;
  let paused = false;
  let crashSaid = false;
  let muted = (() => {
    try {
      return localStorage.getItem(MUTED_KEY) === "true";
    } catch {
      return false;
    }
  })();
  let width = 0;
  let height = 0;
  let scale = 1;
  let roll = 0;
  let lag = 0;
  let lastLevel = 0;
  let last = 0;

  const resize = () => {
    scale = Math.min(2, window.devicePixelRatio || 1);
    width = Math.max(1, Math.floor(window.innerWidth));
    height = Math.max(1, Math.floor(window.innerHeight));
    canvas.width = Math.floor(width * scale);
    canvas.height = Math.floor(height * scale);
  };

  const project = (x, y, z) => {
    const depth = z + EYE_BACK;
    const focal = height * FOCAL;

    return {
      depth,
      x: width / 2 + ((x - state.ship.x + lag) * focal) / depth,
      y: height * 0.42 + ((EYE_HEIGHT - y) * focal) / depth,
    };
  };

  const followSwerve = (dt) => {
    const swerve = clamp(state.ship.vx / STEER, -1, 1);
    const share = Math.min(1, dt * VIEW_FOLLOW);

    roll += (-swerve * MAX_ROLL - roll) * share;
    lag += (swerve * MAX_LAG - lag) * share;
  };

  const halfView = () => ((width / 2) * EYE_BACK) / (height * FOCAL);

  const polygon = (points, fill) => {
    context.beginPath();
    points.forEach(({ x, y }, index) => {
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.closePath();
    context.fillStyle = fill;
    context.fill();
  };

  const drawSky = () => {
    const horizon = height * 0.42;
    const sky = context.createLinearGradient(0, 0, 0, horizon);
    const over = Math.max(width, height);

    sky.addColorStop(0, "#070a14");
    sky.addColorStop(1, `hsl(${(220 + state.level * 11) % 360} 60% 14%)`);
    context.fillStyle = sky;
    context.fillRect(-over, -over, width + 2 * over, horizon + over);

    const ground = context.createLinearGradient(0, horizon, 0, height);

    ground.addColorStop(0, "#0d1226");
    ground.addColorStop(1, "#05070f");
    context.fillStyle = ground;
    context.fillRect(-over, horizon, width + 2 * over, height - horizon + over);
  };

  const drawFloor = () => {
    for (let lane = 0; lane <= LANES; lane += 1) {
      const edge = lane === 0 || lane === LANES;
      const x = -FIELD + lane * LANE;
      const near = project(x, 0, -2);
      const far = project(x, 0, SPAWN_Z);

      context.strokeStyle = edge
        ? "rgba(140, 160, 240, 0.6)"
        : "rgba(120, 140, 220, 0.18)";
      context.lineWidth = edge ? 2 : 1;
      context.beginPath();
      context.moveTo(near.x, near.y);
      context.lineTo(far.x, far.y);
      context.stroke();
    }

    const band = 6;
    const offset = state.distance % band;

    context.strokeStyle = "rgba(120, 140, 220, 0.28)";
    context.lineWidth = 1;
    for (let z = -offset; z < SPAWN_Z; z += band) {
      const left = project(-FIELD, 0, z);
      const right = project(FIELD, 0, z);

      if (left.depth > 0.5) {
        context.beginPath();
        context.moveTo(left.x, left.y);
        context.lineTo(right.x, right.y);
        context.stroke();
      }
    }
  };

  const drawCube = ({ hue, x, z }) => {
    const near = z - 0.5;
    const far = z + 0.5;

    if (near + EYE_BACK <= 0.5) return;

    const left = x - 0.5;
    const right = x + 0.5;
    const top = [
      project(left, 1, far),
      project(right, 1, far),
      project(right, 1, near),
      project(left, 1, near),
    ];
    const front = [
      project(left, 1, near),
      project(right, 1, near),
      project(right, 0, near),
      project(left, 0, near),
    ];
    const sideX = x < 0 ? right : left;
    const side = [
      project(sideX, 1, near),
      project(sideX, 1, far),
      project(sideX, 0, far),
      project(sideX, 0, near),
    ];
    const fade = clamp(1 - z / SPAWN_Z, 0.25, 1);

    context.strokeStyle = "rgba(0, 0, 0, 0.3)";
    context.lineWidth = 1;
    polygon(top, `hsl(${hue} 70% ${55 * fade + 10}%)`);
    context.stroke();
    polygon(side, `hsl(${hue} 70% ${30 * fade + 6}%)`);
    context.stroke();
    polygon(front, `hsl(${hue} 70% ${44 * fade + 8}%)`);
    context.stroke();
  };

  const normalized = ([x, y, z]) => {
    const length = Math.hypot(x, y, z) || 1;

    return [x / length, y / length, z / length];
  };
  const dot = (one, other) =>
    one[0] * other[0] + one[1] * other[1] + one[2] * other[2];
  const cross = ([ax, ay, az], [bx, by, bz]) => [
    ay * bz - az * by,
    az * bx - ax * bz,
    ax * by - ay * bx,
  ];
  const minus = (one, other) => [
    one[0] - other[0],
    one[1] - other[1],
    one[2] - other[2],
  ];

  const LIGHT = normalized([-0.45, 1, -0.35]);
  const SHIP_HUE = 215;
  const NOSE = [0, 0.1, 0.65];
  const TAIL_LEFT = [-SHIP_HALF, 0.02, -0.55];
  const TAIL_RIGHT = [SHIP_HALF, 0.02, -0.55];
  const PEAK = [0, 0.38, -0.15];
  const TAIL_TOP = [0, 0.26, -0.55];
  const HULL = [
    [TAIL_LEFT, PEAK, TAIL_TOP],
    [TAIL_TOP, PEAK, TAIL_RIGHT],
    [NOSE, PEAK, TAIL_LEFT],
    [NOSE, TAIL_RIGHT, PEAK],
  ];
  const CANOPY = [
    [0, 0.36, -0.08],
    [-0.1, 0.27, 0.1],
    [0, 0.22, 0.3],
    [0.1, 0.27, 0.1],
  ];
  const ENGINES = [
    [-0.19, 0.13, -0.56],
    [0.19, 0.13, -0.56],
  ];
  const HULL_MIDDLE = [0, 0.14, 0];
  const MAX_LEAN = 0.5;

  const shipPoint = ([x, y, z], lean) => [
    state.ship.x + x * Math.cos(lean) - y * Math.sin(lean),
    x * Math.sin(lean) + y * Math.cos(lean),
    z,
  ];

  const drawShadow = () => {
    const { x } = state.ship;
    const middle = project(x, 0, 0);
    const ahead = project(x, 0, 0.6);
    const behind = project(x, 0, -0.6);
    const halfWidth = (0.5 * height * FOCAL) / middle.depth;

    context.beginPath();
    context.ellipse(
      middle.x,
      middle.y,
      halfWidth,
      Math.max(1, (behind.y - ahead.y) / 2),
      0,
      0,
      Math.PI * 2
    );
    context.fillStyle = "rgba(0, 0, 0, 0.45)";
    context.fill();
  };

  const drawEngines = (lean) => {
    ENGINES.forEach((engine) => {
      const [x, y, z] = shipPoint(engine, lean);
      const at = project(x, y, z);
      const radius = (0.16 * height * FOCAL) / at.depth;
      const halo = context.createRadialGradient(
        at.x,
        at.y,
        0,
        at.x,
        at.y,
        radius
      );

      halo.addColorStop(0, "rgba(165, 243, 252, 0.95)");
      halo.addColorStop(0.35, "rgba(94, 234, 212, 0.6)");
      halo.addColorStop(1, "rgba(94, 234, 212, 0)");
      context.fillStyle = halo;
      context.beginPath();
      context.arc(at.x, at.y, radius, 0, Math.PI * 2);
      context.fill();
    });
  };

  const drawShip = () => {
    const lean = -clamp(state.ship.vx / STEER, -1, 1) * MAX_LEAN;

    drawShadow();
    drawEngines(lean);
    HULL.forEach((face) => {
      const [a, b, c] = face;
      let normal = normalized(cross(minus(b, a), minus(c, a)));
      const centre = [
        (a[0] + b[0] + c[0]) / 3,
        (a[1] + b[1] + c[1]) / 3,
        (a[2] + b[2] + c[2]) / 3,
      ];

      if (dot(normal, minus(centre, HULL_MIDDLE)) < 0) {
        normal = normal.map((value) => -value);
      }

      const lit = 0.3 + 0.7 * Math.max(0, dot(normal, LIGHT));
      const points = face.map((point) => project(...shipPoint(point, lean)));

      polygon(points, `hsl(${SHIP_HUE} 24% ${22 + 50 * lit}%)`);
      context.strokeStyle = "rgba(8, 12, 28, 0.7)";
      context.lineWidth = 1;
      context.stroke();
    });
    polygon(
      CANOPY.map((point) => project(...shipPoint(point, lean))),
      "rgba(125, 211, 252, 0.85)"
    );
  };

  const text = (value, x, y, size, align = "left", color = "#f8fafc") => {
    context.font = `${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    context.textAlign = align;
    context.textBaseline = "top";
    context.fillStyle = color;
    context.fillText(value, x, y);
  };

  const drawHud = () => {
    const pad = Math.round(height * 0.03);
    const big = Math.round(height * 0.06);
    const small = Math.round(height * 0.028);

    text(String(state.score), pad, pad, big);
    text(`best ${state.best}`, width - pad, pad, small, "right", "#94a3b8");
    text(
      `level ${state.level + 1} · speed ${Math.round(state.speed)}${muted ? " · muted" : ""}`,
      pad,
      pad + big + 4,
      small,
      "left",
      "#94a3b8"
    );
  };

  const drawNotice = (title, lines) => {
    const big = Math.round(height * 0.09);
    const small = Math.round(height * 0.032);
    const middle = height * 0.3;

    context.fillStyle = "rgba(7, 10, 20, 0.55)";
    context.fillRect(0, 0, width, height);
    text(title, width / 2, middle, big, "center");
    lines.forEach((line, index) => {
      text(
        line,
        width / 2,
        middle + big + 12 + index * (small + 8),
        small,
        "center",
        "#cbd5e1"
      );
    });
  };

  const draw = () => {
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.save();
    context.translate(width / 2, height * 0.6);
    context.rotate(roll);
    context.translate(-width / 2, -height * 0.6);
    drawSky();
    drawFloor();
    [...state.cubes].sort((one, other) => other.z - one.z).forEach(drawCube);
    drawShip();
    context.restore();
    drawHud();

    if (state.phase === "title") {
      drawNotice("Cube Racer", [
        "Swerve through the cubes for as long as you can.",
        "Steer with ← → or A D, or drag the pointer.",
        "Space to start · P to pause · M for the sound on or off",
      ]);
    } else if (state.phase === "over") {
      drawNotice(`Crashed at ${state.score}`, [
        state.score >= state.best && state.score > 0
          ? "A new best!"
          : `Best ${state.best}`,
        "Space, or a tap, to race again",
      ]);
    } else if (paused) {
      drawNotice("Paused", ["P to go on"]);
    }
  };

  let audio;
  let master;
  let echo;
  let noise;

  const ensureAudio = () => {
    if (audio) return audio;

    audio = new (window.AudioContext || window.webkitAudioContext)();

    const compressor = audio.createDynamicsCompressor();

    master = audio.createGain();
    master.gain.value = 0.6;
    master.connect(compressor);
    compressor.connect(audio.destination);

    const delay = audio.createDelay(1);
    const feedback = audio.createGain();

    echo = audio.createGain();
    echo.gain.value = 0.35;
    delay.delayTime.value = 0.32;
    feedback.gain.value = 0.3;
    echo.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(master);

    const seconds = 1;
    const buffer = audio.createBuffer(
      1,
      audio.sampleRate * seconds,
      audio.sampleRate
    );
    const samples = buffer.getChannelData(0);

    for (let index = 0; index < samples.length; index += 1) {
      samples[index] = Math.random() * 2 - 1;
    }
    noise = buffer;

    return audio;
  };

  const midiHz = (note) => 440 * 2 ** ((note - 69) / 12);

  const envelope = (at, gain, seconds, into = master) => {
    const volume = audio.createGain();

    volume.gain.setValueAtTime(gain, at);
    volume.gain.exponentialRampToValueAtTime(0.001, at + seconds);
    volume.connect(into);

    return volume;
  };

  const oscillatorAt = (at, type, hz, seconds, into) => {
    const oscillator = audio.createOscillator();

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(hz, at);
    oscillator.connect(into);
    oscillator.start(at);
    oscillator.stop(at + seconds);

    return oscillator;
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

  const tone = (frequency, seconds, type = "square", gain = 0.05) => {
    if (muted) return;

    try {
      ensureAudio();
      oscillatorAt(
        audio.currentTime,
        type,
        frequency,
        seconds,
        envelope(audio.currentTime, gain, seconds)
      );
    } catch {
      // empty
    }
  };

  const kick = (at) => {
    const volume = envelope(at, 0.5, 0.25);
    const oscillator = oscillatorAt(at, "sine", 160, 0.25, volume);

    oscillator.frequency.exponentialRampToValueAtTime(45, at + 0.14);
  };
  const snare = (at) => {
    noiseAt(at, 0.16, "bandpass", 1800, 0.25);
    oscillatorAt(at, "triangle", 200, 0.1, envelope(at, 0.2, 0.1));
  };
  const hat = (at, open) => {
    noiseAt(at, open ? 0.08 : 0.03, "highpass", 7000, open ? 0.12 : 0.06);
  };
  const bass = (at, note, seconds) => {
    const filter = audio.createBiquadFilter();

    filter.type = "lowpass";
    filter.frequency.value = 700;
    filter.connect(envelope(at, 0.14, seconds));
    oscillatorAt(at, "sawtooth", midiHz(note), seconds, filter);
  };
  const arp = (at, note) => {
    oscillatorAt(at, "triangle", midiHz(note), 0.1, envelope(at, 0.05, 0.1));
  };
  const lead = (at, note, seconds) => {
    const filter = audio.createBiquadFilter();
    const volume = envelope(at, 0.07, seconds);

    filter.type = "lowpass";
    filter.frequency.value = 1800 + state.level * 120;
    filter.Q.value = 2;
    filter.connect(volume);
    volume.connect(echo);
    oscillatorAt(at, "square", midiHz(note), seconds, filter);
    oscillatorAt(at, "sawtooth", midiHz(note) * 1.004, seconds, filter);
  };

  const music = {
    nextAt: 0,
    playing: false,
    step: 0,
    timer: undefined,
  };
  const STEPS = SONG.bars.length * STEPS_PER_BAR;

  const stepSeconds = () => 60 / (BEAT * tempoAt(state.level)) / 4;

  const playStep = (index, at) => {
    const bar = Math.floor(index / STEPS_PER_BAR);
    const slot = index % STEPS_PER_BAR;
    const chord = SONG.chords[SONG.bars[bar]];
    const sixteenth = stepSeconds();

    if (slot % 4 === 0) kick(at);
    if (slot === 4 || slot === 12) snare(at);
    hat(at, slot % 4 === 2);
    if (slot % 2 === 0) {
      bass(at, slot % 4 === 0 ? chord.root : chord.root + 12, sixteenth * 1.6);
    }
    arp(at, chord.notes[slot % 4]);
    SONG.lead
      .filter(([leadBar, leadSlot]) => leadBar === bar && leadSlot === slot)
      .forEach((note) => lead(at, note[3], sixteenth * note[2] * 0.9));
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

  const crashSound = () => {
    tone(110, 0.5, "sawtooth", 0.08);
    tone(55, 0.7, "square", 0.06);
  };
  const levelSound = () => {
    tone(660, 0.12);
    setTimeout(() => tone(880, 0.16), 90);
  };

  const steering = () => {
    const left = isHeld("ArrowLeft") || isHeld("a") || isHeld("A");
    const right = isHeld("ArrowRight") || isHeld("d") || isHeld("D");

    return {
      steer: (right ? 1 : 0) - (left ? 1 : 0),
      targetX: pointer === undefined ? undefined : state.ship.x + pointer,
    };
  };

  const begin = () => {
    startRun(state);
    lastLevel = 0;
    paused = false;
    crashSaid = false;
    tone(440, 0.1);
  };

  const onKeyDown = (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;

    const { key } = event;

    if (key === " " || key === "Enter") {
      if (state.phase !== "running") begin();
      else if (paused) paused = false;
      event.preventDefault();
    } else if (key === "p" || key === "P") {
      if (state.phase === "running") paused = !paused;
    } else if (key === "m" || key === "M") {
      muted = !muted;
      try {
        localStorage.setItem(MUTED_KEY, String(muted));
      } catch {
        // empty
      }
    } else if (key.startsWith("Arrow") || "adAD".includes(key)) {
      keys.set(keyPlace(event), key);
      event.preventDefault();
    }
  };

  const onKeyUp = (event) => keys.delete(keyPlace(event));

  const beside = (clientX) =>
    ((clientX - width / 2) / (width / 2)) * halfView();

  const onPointerDown = (event) => {
    canvas.focus({ preventScroll: true });
    if (state.phase !== "running") {
      begin();
      return;
    }
    pointer = beside(event.clientX);
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // empty
    }
  };
  const onPointerMove = (event) => {
    if (pointer !== undefined) pointer = beside(event.clientX);
  };
  const onPointerUp = () => {
    pointer = undefined;
  };

  const frame = (now) => {
    const dt = Math.min(MAX_FRAME_SECONDS, (now - last) / 1000 || 0);

    last = now;
    if (!paused) {
      step(state, dt, steering());
      if (state.phase === "over" && !crashSaid) {
        crashSaid = true;
        crashSound();
      } else if (state.level > lastLevel) {
        lastLevel = state.level;
        levelSound();
      }
    }

    if (state.phase === "running" && !paused && !muted) startMusic();
    else stopMusic();
    followSwerve(paused ? 0 : dt);
    draw();
    window.requestAnimationFrame(frame);
  };

  window.addEventListener("resize", resize);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", () => {
    keys.clear();
    pointer = undefined;
    if (state.phase === "running") paused = true;
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state.phase === "running") paused = true;
  });
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());

  window.CubeRacer.live = () => ({
    audio: audio ? audio.state : "none",
    lag,
    level: state.level,
    music: music.playing,
    paused,
    phase: state.phase,
    roll,
    score: state.score,
    vx: state.ship.vx,
    x: state.ship.x,
  });

  resize();
  canvas.focus({ preventScroll: true });
  window.requestAnimationFrame((now) => {
    last = now;
    frame(now);
  });
})();
