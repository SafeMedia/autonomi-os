/* eslint-disable typescript/no-unsafe-argument, typescript/no-unsafe-assignment, typescript/no-unsafe-call, typescript/no-unsafe-member-access, typescript/no-unsafe-return, no-bitwise, unicorn/consistent-function-scoping */
(() => {
  const DIFFICULTIES = ["Slow", "Normal", "Fast"];
  const DIRECTIONS = { down: 2, left: 3, right: 1, up: 0 };
  const KEYS = {
    ArrowDown: "down",
    ArrowLeft: "left",
    ArrowRight: "right",
    ArrowUp: "up",
    KeyA: "left",
    KeyD: "right",
    KeyS: "down",
    KeyW: "up",
  };
  const PHASE = { over: 2, running: 1, title: 0, won: 3 };
  const ATE = 1;
  const ATE_BONUS = 2;
  const DIED = 4;
  const BONUS_APPEARED = 8;
  const WON = 32;
  const BONUS_TICKS = 45;
  const NO_BONUS = 0xffff;
  const MAX_CATCH_UP = 4;
  const SWIPE_PX = 24;
  const STICK = 0.5;
  const HUD_PX = 44;
  const COLORS = {
    background: "#0b1320",
    board: "#102332",
    boardAlt: "#12283a",
    bonus: "#ffd166",
    food: "#ef476f",
    head: "#9be564",
    hud: "#d8e2ec",
    leaf: "#57cc99",
    muted: "#7c8ea3",
    shadow: "rgba(0, 0, 0, 0.55)",
    tail: "#1f8a5b",
  };

  let storage;

  try {
    storage = window.localStorage;
  } catch {
    storage = undefined;
  }
  const load = (key, fallback) => {
    try {
      const value = storage && storage.getItem(key);

      return value === null || value === undefined ? fallback : value;
    } catch {
      return fallback;
    }
  };
  const keep = (key, value) => {
    try {
      if (storage) storage.setItem(key, String(value));
    } catch {
      // empty
    }
  };

  let audio;
  let muted = load("muted", "false") === "true";

  const tone = (frequency, at, length, options = {}) => {
    const { slideTo, type = "square", volume = 0.06 } = options;

    if (!audio || muted) return;

    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const start = audio.currentTime + at;

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (slideTo) {
      oscillator.frequency.exponentialRampToValueAtTime(
        slideTo,
        start + length
      );
    }
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + length + 0.02);
  };
  const SOUNDS = {
    bonus: () => [784, 988, 1319].forEach((f, i) => tone(f, i * 0.06, 0.09)),
    bonusAppeared: () => tone(1568, 0, 0.12, { type: "sine", volume: 0.05 }),
    died: () =>
      tone(330, 0, 0.45, { slideTo: 55, type: "sawtooth", volume: 0.07 }),
    eat: () => tone(660, 0, 0.06, { slideTo: 990, volume: 0.05 }),
    start: () =>
      [523, 659].forEach((f, i) =>
        tone(f, i * 0.07, 0.08, { type: "triangle", volume: 0.07 })
      ),
    won: () =>
      [523, 659, 784, 1047].forEach((f, i) =>
        tone(f, i * 0.09, 0.14, { type: "triangle", volume: 0.08 })
      ),
  };
  const wakeAudio = () => {
    const Context = window.AudioContext || window.webkitAudioContext;

    if (!audio && Context) {
      try {
        audio = new Context();
      } catch {
        audio = undefined;
      }
    }
    if (audio && audio.state === "suspended") {
      audio.resume().catch(() => {
        // empty
      });
    }
  };

  const start = async () => {
    const canvas = document.querySelector("#snake");

    if (!canvas) return;

    const context = canvas.getContext("2d");
    const { instance } = await WebAssembly.instantiate(
      await (await fetch("snake.wasm")).arrayBuffer()
    );
    const rules = instance.exports;

    rules.snake_init((Math.random() * 0xffffffff) >>> 0, 0, 0);

    const cols = rules.snake_cols();
    const rows = rules.snake_rows();
    let difficulty = Math.min(
      2,
      Math.max(0, Number(load("difficulty", "1")) || 0)
    );
    let paused = false;
    let newBest = false;
    let lastTime = 0;
    let due = 0;
    let pointer;
    let pads = {};
    let flash = 0;

    const best = (level) => Number(load(`best-${level}`, "0")) || 0;
    const phase = () => rules.snake_phase();
    const cellOf = (packed) =>
      packed === NO_BONUS ? undefined : [packed >> 8, packed & 0xff];
    const body = () => {
      const length = rules.snake_length();
      const bytes = new Uint8Array(
        rules.memory.buffer,
        rules.snake_body_ptr(),
        length * 2
      );
      const cells = [];

      for (let i = 0; i < length; i += 1) {
        cells.push([bytes[i * 2], bytes[i * 2 + 1]]);
      }

      return cells;
    };

    const play = () => {
      wakeAudio();
      rules.snake_start(difficulty);
      keep("difficulty", difficulty);
      paused = false;
      newBest = false;
      due = 0;
      SOUNDS.start();
    };
    const ended = (won) => {
      const score = rules.snake_score();

      if (score > best(difficulty)) {
        keep(`best-${difficulty}`, score);
        newBest = score > 0;
      }
      (won ? SOUNDS.won : SOUNDS.died)();
      flash = won ? 0 : 1;
    };
    const tick = () => {
      const events = rules.snake_step();

      if (events & ATE) SOUNDS.eat();
      if (events & ATE_BONUS) SOUNDS.bonus();
      if (events & BONUS_APPEARED) SOUNDS.bonusAppeared();
      if (events & DIED) ended(false);
      if (events & WON) ended(true);
    };
    const turn = (name) => rules.snake_turn(DIRECTIONS[name]);
    const pickDifficulty = (level) => {
      difficulty = (level + DIFFICULTIES.length) % DIFFICULTIES.length;
      keep("difficulty", difficulty);
    };
    const togglePause = () => {
      if (phase() === PHASE.running) paused = !paused;
    };

    const layout = () => {
      const { width } = canvas;
      const { height } = canvas;
      const ratio = window.devicePixelRatio || 1;
      const hud = HUD_PX * ratio;
      const cell = Math.max(
        4,
        Math.floor(
          Math.min(
            (width - 16 * ratio) / cols,
            (height - hud - 12 * ratio) / rows
          )
        )
      );
      const boardWidth = cell * cols;
      const boardHeight = cell * rows;

      return {
        boardHeight,
        boardWidth,
        cell,
        hud,
        ratio,
        x: Math.floor((width - boardWidth) / 2),
        y: Math.floor(hud + (height - hud - boardHeight) / 2),
      };
    };
    const roundRect = (x, y, w, h, r) => {
      context.beginPath();
      context.roundRect(x, y, w, h, r);
    };
    const drawBoard = (view) => {
      context.fillStyle = COLORS.board;
      roundRect(
        view.x - 3 * view.ratio,
        view.y - 3 * view.ratio,
        view.boardWidth + 6 * view.ratio,
        view.boardHeight + 6 * view.ratio,
        8 * view.ratio
      );
      context.fill();
      context.fillStyle = COLORS.boardAlt;
      for (let y = 0; y < rows; y += 1) {
        for (let x = y % 2; x < cols; x += 2) {
          context.fillRect(
            view.x + x * view.cell,
            view.y + y * view.cell,
            view.cell,
            view.cell
          );
        }
      }
    };
    const mix = (from, to, amount) => {
      const parse = (hex) =>
        [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
      const [a, b] = [parse(from), parse(to)];

      return `rgb(${a.map((value, i) => Math.round(value + (b[i] - value) * amount)).join(",")})`;
    };
    const drawSnake = (view, cells) => {
      const { cell } = view;
      const inset = cell * 0.08;

      for (let i = cells.length - 1; i >= 0; i -= 1) {
        const [x, y] = cells[i];

        context.fillStyle = mix(
          COLORS.head,
          COLORS.tail,
          cells.length > 1 ? i / (cells.length - 1) : 0
        );
        roundRect(
          view.x + x * cell + inset,
          view.y + y * cell + inset,
          cell - inset * 2,
          cell - inset * 2,
          cell * (i === 0 ? 0.38 : 0.28)
        );
        context.fill();
        if (i > 0) {
          const [px, py] = cells[i - 1];
          const jx = Math.min(x, px);
          const jy = Math.min(y, py);

          context.fillRect(
            view.x + jx * cell + (px === x ? inset : cell / 2),
            view.y + jy * cell + (py === y ? inset : cell / 2),
            px === x ? cell - inset * 2 : cell,
            py === y ? cell - inset * 2 : cell
          );
        }
      }

      const [hx, hy] = cells[0];
      const dir = rules.snake_dir();
      const cx = view.x + (hx + 0.5) * cell;
      const cy = view.y + (hy + 0.5) * cell;
      const ahead = [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ][dir];
      const side = [-ahead[1], ahead[0]];
      const dead = phase() === PHASE.over;

      for (const sign of [-1, 1]) {
        const ex = cx + ahead[0] * cell * 0.14 + side[0] * sign * cell * 0.2;
        const ey = cy + ahead[1] * cell * 0.14 + side[1] * sign * cell * 0.2;

        context.fillStyle = "#ffffff";
        context.beginPath();
        context.arc(ex, ey, cell * 0.12, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = "#0b1320";
        if (dead) {
          context.fillRect(
            ex - cell * 0.08,
            ey - cell * 0.02,
            cell * 0.16,
            cell * 0.04
          );
        } else {
          context.beginPath();
          context.arc(
            ex + ahead[0] * cell * 0.04,
            ey + ahead[1] * cell * 0.04,
            cell * 0.06,
            0,
            Math.PI * 2
          );
          context.fill();
        }
      }
    };
    const drawFood = (view, [x, y], time) => {
      const { cell } = view;
      const cx = view.x + (x + 0.5) * cell;
      const cy = view.y + (y + 0.55) * cell;
      const r = cell * (0.33 + Math.sin(time / 260) * 0.02);

      context.fillStyle = COLORS.food;
      context.beginPath();
      context.arc(cx, cy, r, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "rgba(255, 255, 255, 0.35)";
      context.beginPath();
      context.arc(cx - r * 0.35, cy - r * 0.35, r * 0.28, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = COLORS.leaf;
      context.beginPath();
      context.ellipse(
        cx + r * 0.3,
        cy - r * 1.05,
        r * 0.42,
        r * 0.2,
        -0.6,
        0,
        Math.PI * 2
      );
      context.fill();
    };
    const drawBonus = (view, [x, y], time) => {
      const { cell } = view;
      const cx = view.x + (x + 0.5) * cell;
      const cy = view.y + (y + 0.5) * cell;
      const left = rules.snake_bonus_ticks() / BONUS_TICKS;
      const outer = cell * (0.42 + Math.sin(time / 120) * 0.04);

      context.fillStyle = COLORS.bonus;
      context.beginPath();
      for (let i = 0; i < 10; i += 1) {
        const angle = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 === 0 ? outer : outer * 0.45;

        context.lineTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
      }
      context.closePath();
      context.fill();
      context.strokeStyle = "rgba(255, 209, 102, 0.6)";
      context.lineWidth = Math.max(1, cell * 0.06);
      context.beginPath();
      context.arc(
        cx,
        cy,
        cell * 0.5,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * left
      );
      context.stroke();
    };
    const text = (
      value,
      x,
      y,
      size,
      color = COLORS.hud,
      align = "center",
      weight = "600"
    ) => {
      context.fillStyle = color;
      context.font = `${weight} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      context.textAlign = align;
      context.textBaseline = "middle";
      context.fillText(value, x, y);
    };
    const panel = (view, lines) => {
      const { ratio } = view;
      const cx = view.x + view.boardWidth / 2;
      const cy = view.y + view.boardHeight / 2;
      const width = Math.min(view.boardWidth - 24 * ratio, 420 * ratio);
      const height = lines.reduce(
        (sum, line) => sum + line.size * 1.7 * ratio,
        28 * ratio
      );
      let y = cy - height / 2 + 14 * ratio;

      context.fillStyle = COLORS.shadow;
      roundRect(cx - width / 2, cy - height / 2, width, height, 14 * ratio);
      context.fill();
      for (const line of lines) {
        y += (line.size * 1.7 * ratio) / 2;
        text(
          line.text,
          cx,
          y,
          line.size * ratio,
          line.color,
          "center",
          line.weight
        );
        y += (line.size * 1.7 * ratio) / 2;
      }
    };
    const difficultyLine = () =>
      DIFFICULTIES.map((name, i) =>
        i === difficulty ? `[ ${name} ]` : name
      ).join("   ");
    const draw = (time) => {
      const view = layout();
      const { ratio } = view;
      const state = phase();

      context.fillStyle = COLORS.background;
      context.fillRect(0, 0, canvas.width, canvas.height);
      drawBoard(view);

      if (state !== PHASE.title) {
        drawFood(view, cellOf(rules.snake_food()), time);

        const bonus = cellOf(rules.snake_bonus());

        if (bonus) drawBonus(view, bonus, time);
        drawSnake(view, body());
      }

      const barY = view.hud / 2;

      text(
        `Score ${state === PHASE.title ? 0 : rules.snake_score()}`,
        view.x,
        barY,
        18 * ratio,
        COLORS.hud,
        "left"
      );
      text(
        `${DIFFICULTIES[difficulty]}${muted ? " · muted" : ""}`,
        view.x + view.boardWidth / 2,
        barY,
        15 * ratio,
        COLORS.muted
      );
      text(
        `Best ${best(difficulty)}`,
        view.x + view.boardWidth,
        barY,
        18 * ratio,
        COLORS.hud,
        "right"
      );

      if (flash > 0) {
        context.fillStyle = `rgba(239, 71, 111, ${flash * 0.35})`;
        context.fillRect(view.x, view.y, view.boardWidth, view.boardHeight);
        flash = Math.max(0, flash - 0.04);
      }

      if (state === PHASE.title) {
        panel(view, [
          { color: COLORS.head, size: 40, text: "Snake", weight: "800" },
          { color: COLORS.hud, size: 16, text: difficultyLine() },
          { color: COLORS.muted, size: 13, text: "1 2 3 or ← → to choose" },
          { color: COLORS.hud, size: 16, text: "Space or Enter to play" },
          {
            color: COLORS.muted,
            size: 13,
            text: "Arrows or WASD to turn · P to pause · M to mute",
          },
        ]);
      } else if (state === PHASE.over || state === PHASE.won) {
        panel(view, [
          {
            color: state === PHASE.won ? COLORS.bonus : COLORS.food,
            size: 30,
            text: state === PHASE.won ? "You filled the board!" : "Game over",
            weight: "800",
          },
          {
            color: COLORS.hud,
            size: 18,
            text: `Score ${rules.snake_score()} · length ${rules.snake_length()}`,
          },
          ...(newBest
            ? [{ color: COLORS.bonus, size: 15, text: "A new best!" }]
            : []),
          { color: COLORS.hud, size: 16, text: "Space to play again" },
          { color: COLORS.muted, size: 13, text: "Esc for the title" },
        ]);
      } else if (paused) {
        panel(view, [
          { color: COLORS.hud, size: 28, text: "Paused", weight: "800" },
          {
            color: COLORS.muted,
            size: 14,
            text: "P, Space or a click to go on",
          },
        ]);
      }
    };

    const primary = () => {
      const state = phase();

      wakeAudio();
      if (state === PHASE.running) togglePause();
      else play();
    };

    window.addEventListener("keydown", (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const state = phase();
      const direction = KEYS[event.code];

      if (direction) {
        event.preventDefault();
        if (state === PHASE.running) {
          if (paused) paused = false;
          turn(direction);
        } else if (
          state === PHASE.title &&
          (direction === "left" || direction === "right")
        ) {
          pickDifficulty(difficulty + (direction === "left" ? -1 : 1));
        }
        return;
      }

      switch (event.code) {
        case "Space":
        case "Enter":
          event.preventDefault();
          if (state === PHASE.running && !paused) return;
          if (state === PHASE.running) paused = false;
          else play();
          return;
        case "KeyP":
          togglePause();
          return;
        case "Escape":
          if (state === PHASE.running) togglePause();
          else if (state !== PHASE.title) {
            rules.snake_init((Math.random() * 0xffffffff) >>> 0, 0, 0);
          }
          return;
        case "KeyM":
          muted = !muted;
          keep("muted", muted);
          return;
        case "Digit1":
        case "Digit2":
        case "Digit3":
          if (state !== PHASE.running) {
            pickDifficulty(Number(event.code.slice(-1)) - 1);
          }
          break;
        default:
      }
    });

    canvas.addEventListener("pointerdown", (event) => {
      canvas.focus();
      pointer = { x: event.clientX, y: event.clientY };
    });
    canvas.addEventListener("pointerup", (event) => {
      if (!pointer) return;

      const dx = event.clientX - pointer.x;
      const dy = event.clientY - pointer.y;

      pointer = undefined;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) {
        primary();
        return;
      }
      if (phase() === PHASE.running) {
        if (paused) paused = false;
        turn(
          Math.abs(dx) > Math.abs(dy)
            ? dx > 0
              ? "right"
              : "left"
            : dy > 0
              ? "down"
              : "up"
        );
      }
    });

    const pollPads = () => {
      const list = navigator.getGamepads ? navigator.getGamepads() : [];
      const now = {};

      for (const pad of [...list].filter(Boolean)) {
        const pressed = (index) =>
          pad.buttons[index] !== undefined && pad.buttons[index].pressed;
        const [ax = 0, ay = 0] = pad.axes;

        now.up ||= pressed(12) || ay < -STICK;
        now.down ||= pressed(13) || ay > STICK;
        now.left ||= pressed(14) || ax < -STICK;
        now.right ||= pressed(15) || ax > STICK;
        now.primary ||= pressed(0) || pressed(9);
      }
      for (const name of ["up", "down", "left", "right"]) {
        if (now[name] && !pads[name]) {
          if (phase() === PHASE.running) turn(name);
          else if (
            phase() === PHASE.title &&
            (name === "left" || name === "right")
          ) {
            pickDifficulty(difficulty + (name === "left" ? -1 : 1));
          }
        }
      }
      if (now.primary && !pads.primary) primary();
      pads = now;
    };

    window.addEventListener("blur", () => {
      if (phase() === PHASE.running) paused = true;
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && phase() === PHASE.running) paused = true;
    });

    const fit = () => {
      const ratio = window.devicePixelRatio || 1;
      const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
      const height = Math.max(1, Math.round(canvas.clientHeight * ratio));

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
    };
    const frame = (time) => {
      const elapsed = lastTime ? Math.min(250, time - lastTime) : 0;

      lastTime = time;
      fit();
      pollPads();
      if (phase() === PHASE.running && !paused) {
        due += elapsed;

        let steps = 0;

        while (
          due >= rules.snake_tick_ms() &&
          steps < MAX_CATCH_UP &&
          phase() === PHASE.running
        ) {
          due -= rules.snake_tick_ms();
          tick();
          steps += 1;
        }
        if (steps === MAX_CATCH_UP) due = 0;
      } else {
        due = 0;
      }
      draw(time);
      window.requestAnimationFrame(frame);
    };

    canvas.focus();
    window.requestAnimationFrame(frame);
  };

  start().catch((error) => {
    console.error(`[snake] could not start: ${error && error.message}`);
  });
})();
