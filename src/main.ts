import "./style.css";

type Dir = "up" | "down" | "left" | "right";
type Point = { x: number; y: number };
type Phase = "idle" | "running" | "paused";
type EndKind = "stopped" | "over" | "win";
type RGB = [number, number, number];

const COLS = 20;
const CELL = 8;
const FRAME = 8;
let rows = COLS;
let playW = COLS * CELL;
let playH = rows * CELL;
let boardW = playW + FRAME * 2;
let boardH = playH + FRAME * 2;
const initialSnake = (): Point[] => [
  { x: 9, y: rows - 4 },
  { x: 8, y: rows - 4 },
  { x: 7, y: rows - 4 },
];
const DELTA: Record<Dir, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
const OPPOSITE: Record<Dir, Dir> = {
  up: "down",
  down: "up",
  left: "right",
  right: "left",
};
const APPLE = [
  "..gg....",
  "...gg...",
  ".aaaa...",
  "aahaaaa.",
  "aaaaaaa.",
  "aaaaaaa.",
  ".aaaaa..",
  "..aaa...",
];

const TEXT = {
  zh: {
    score: "得分",
    best: "最高",
    pad: "方向控制",
    up: "向上",
    down: "向下",
    left: "向左",
    right: "向右",
    readyTitle: "READY",
    readyHint: "点屏幕 / 按空格 / 回车\n方向键、WASD 或下方按钮控制",
    pausedTitle: "PAUSED",
    pausedHint: "点屏幕 或按空格 / 回车继续",
    stoppedTitle: "STOPPED",
    overTitle: "GAME OVER",
    winTitle: "CLEAR!",
    endHint: (n: number) => `得分 ${n} · 点屏幕 / 按空格 / 回车重新开始`,
    running: "RUN",
    idle: "READY",
    pausedStatus: "PAUSE",
    screen: "游戏显示区域，点击开始、暂停或继续",
    hint: "空格 / 回车：开始 · 暂停 · 继续 ｜ 方向键 / WASD：移动",
  },
  en: {
    score: "Score",
    best: "Best",
    pad: "Direction controls",
    up: "Up",
    down: "Down",
    left: "Left",
    right: "Right",
    readyTitle: "READY",
    readyHint: "Tap screen / press Space or Enter\nArrows, WASD or buttons to steer",
    pausedTitle: "PAUSED",
    pausedHint: "Tap screen or press Space / Enter to resume",
    stoppedTitle: "STOPPED",
    overTitle: "GAME OVER",
    winTitle: "CLEAR!",
    endHint: (n: number) => `Score ${n} · Tap screen or press Space / Enter to restart`,
    running: "RUN",
    idle: "READY",
    pausedStatus: "PAUSE",
    screen: "Game screen, tap to start, pause or resume",
    hint: "Space / Enter: Start · Pause · Resume  |  Arrows / WASD: Move",
  },
} as const;

const PHONE_TEXT = {
  zh: {
    readyHint: "点击屏幕开始\n下方按钮控制方向",
    pausedHint: "点击屏幕继续",
    endHint: (n: number) => `得分 ${n} · 点击屏幕重新开始`,
    screen: "游戏显示区域，点击开始、暂停或继续",
    hint: "点击显示区域开始·暂停·继续",
  },
  en: {
    readyHint: "Tap the screen to start\nUse the buttons below to steer",
    pausedHint: "Tap the screen to resume",
    endHint: (n: number) => `Score ${n} · Tap the screen to restart`,
    screen: "Game screen, tap to start, pause or resume",
    hint: "Tap the screen to start · pause · resume",
  },
} as const;

function el<T extends Element>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`Missing element: ${selector}`);
  return node;
}

const screenEl = el<HTMLElement>("#screen");
const scoreEl = el<HTMLElement>("#score");
const bestEl = el<HTMLElement>("#best");
const scoreLabel = el<HTMLElement>("#score-label");
const bestLabel = el<HTMLElement>("#best-label");
const statusLabel = el<HTMLElement>("#status-label");
const led = el<HTMLElement>("#led");
const hint = el<HTMLElement>("#hint");
const canvas = el<HTMLCanvasElement>("#board");
const overlay = el<HTMLElement>("#overlay");
const device = el<HTMLElement>(".device");
const padNav = el<HTMLElement>(".pad");

const offscreen = document.createElement("canvas");
offscreen.width = boardW;
offscreen.height = boardH;
const offCtx = offscreen.getContext("2d");

const probe = document.createElement("span");
probe.setAttribute("aria-hidden", "true");
probe.style.display = "none";
document.body.append(probe);

let snake: Point[] = [];
let food: Point = { x: 0, y: 0 };
let dir: Dir = "right";
let queue: Dir[] = [];
let phase: Phase = "idle";
let endKind: EndKind | null = null;
let score = 0;
let best = 0;
let persistedBest = 0;
let timer: number | undefined;
let p: Record<string, string> = {};

const hasNt = () => typeof nt !== "undefined";
const lang = () => (hasNt() && nt.context.language === "en" ? "en" : "zh");
const isPhone = () => (hasNt() ? nt.context.layout === "narrow" : typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches);
const t = () => {
  const l = lang();
  return isPhone() ? { ...TEXT[l], ...PHONE_TEXT[l] } : TEXT[l];
};

function readRgb(name: string): RGB {
  probe.style.color = `var(${name})`;
  const raw = getComputedStyle(probe).color;
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(raw);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [128, 128, 128];
}

function rgb(c: RGB): string {
  return `rgb(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])})`;
}

function mix(a: RGB, b: RGB, weight: number): string {
  return rgb([
    a[0] + (b[0] - a[0]) * weight,
    a[1] + (b[1] - a[1]) * weight,
    a[2] + (b[2] - a[2]) * weight,
  ]);
}

function readPalette(): void {
  const invSurface = readRgb("--nt-inverse-surface");
  const onInv = readRgb("--nt-on-inverse-surface");
  const invPrimary = readRgb("--nt-inverse-primary");
  const err = readRgb("--nt-error");
  const success = readRgb("--nt-success");
  const onPrimContainer = readRgb("--nt-on-primary-container");
  const surfaceContainer = readRgb("--nt-surface-container");
  const outline = readRgb("--nt-outline-variant");

  const bezelBase: RGB = [
    onPrimContainer[0] + (invSurface[0] - onPrimContainer[0]) * 0.25,
    onPrimContainer[1] + (invSurface[1] - onPrimContainer[1]) * 0.25,
    onPrimContainer[2] + (invSurface[2] - onPrimContainer[2]) * 0.25,
  ];

  p = {
    lcd: rgb(invSurface),
    lcdGrid: mix(invSurface, onInv, 0.09),
    lcdScan: mix(invSurface, onInv, 0.045),
    lcdFrame: mix(invSurface, onInv, 0.3),
    hudText: rgb(onInv),
    bezel: rgb(bezelBase),
    bezelLight: mix(bezelBase, onInv, 0.22),
    shell: rgb(surfaceContainer),
    shellEdge: mix(outline, onPrimContainer, 0.35),
    shellShadow: mix(outline, onPrimContainer, 0.65),
    snake: rgb(invPrimary),
    snakeLight: mix(invPrimary, onInv, 0.45),
    snakeDark: mix(invPrimary, invSurface, 0.45),
    apple: rgb(err),
    appleLight: mix(err, onInv, 0.5),
    leaf: rgb(success),
  };

  const cssNames: Record<string, string> = {
    "--px-lcd": "lcd",
    "--px-lcd-frame": "lcdFrame",
    "--px-hud-text": "hudText",
    "--px-bezel": "bezel",
    "--px-bezel-light": "bezelLight",
    "--px-shell": "shell",
    "--px-shell-edge": "shellEdge",
    "--px-shell-shadow": "shellShadow",
    "--px-snake": "snake",
    "--px-snake-light": "snakeLight",
    "--px-snake-dark": "snakeDark",
    "--px-apple": "apple",
    "--px-leaf": "leaf",
  };
  for (const [key, value] of Object.entries(cssNames)) device.style.setProperty(key, p[value]);
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function drawSnakeCell(ctx: CanvasRenderingContext2D, seg: Point, i: number): void {
  const x = FRAME + seg.x * CELL;
  const y = FRAME + seg.y * CELL;
  const isHead = i === 0;
  const isTail = i === snake.length - 1 && snake.length > 1;

  px(ctx, x, y, CELL, CELL, p.snakeDark);
  if (isTail) {
    px(ctx, x + 2, y + 2, 4, 4, p.snake);
    px(ctx, x + 3, y + 2, 2, 1, p.snakeLight);
    return;
  }
  px(ctx, x + 1, y + 1, 6, 6, p.snake);
  px(ctx, x + 2, y + 2, 2, 1, p.snakeLight);
  if (!isHead && i % 2 === 0) px(ctx, x + 4, y + 5, 1, 1, p.snakeDark);

  if (isHead) {
    const eyes: Point[] =
      dir === "right" ? [{ x: 5, y: 2 }, { x: 5, y: 5 }]
      : dir === "left" ? [{ x: 2, y: 2 }, { x: 2, y: 5 }]
      : dir === "up" ? [{ x: 2, y: 2 }, { x: 5, y: 2 }]
      : [{ x: 2, y: 5 }, { x: 5, y: 5 }];
    for (const eye of eyes) px(ctx, x + eye.x, y + eye.y, 1, 2, p.lcd);
  }
}

function drawApple(ctx: CanvasRenderingContext2D): void {
  const ox = FRAME + food.x * CELL;
  const oy = FRAME + food.y * CELL;
  const colors: Record<string, string> = {
    a: p.apple,
    h: p.appleLight,
    g: p.leaf,
  };
  for (let y = 0; y < APPLE.length; y++) {
    for (let x = 0; x < APPLE[y].length; x++) {
      const color = colors[APPLE[y][x]];
      if (color) px(ctx, ox + x, oy + y, 1, 1, color);
    }
  }
}

function draw(): void {
  if (!offCtx) return;
  const ctx = offCtx;

  px(ctx, 0, 0, boardW, boardH, p.bezel);
  px(ctx, 0, 0, 4, 4, p.shell);
  px(ctx, boardW - 4, 0, 4, 4, p.shell);
  px(ctx, 0, boardH - 4, 4, 4, p.shell);
  px(ctx, boardW - 4, boardH - 4, 4, 4, p.shell);
  for (let y = FRAME + 8; y < FRAME + playH - 8; y += 12) {
    px(ctx, 2, y, 2, 4, p.bezelLight);
    px(ctx, boardW - 4, y, 2, 4, p.bezelLight);
  }

  px(ctx, FRAME, FRAME, playW, playH, p.lcd);
  for (let x = 1; x < COLS; x++) px(ctx, FRAME + x * CELL, FRAME, 1, playH, p.lcdGrid);
  for (let y = 1; y < rows; y++) px(ctx, FRAME, FRAME + y * CELL, playW, 1, p.lcdGrid);
  for (let y = FRAME; y < FRAME + playH; y += 4) px(ctx, FRAME, y, playW, 1, p.lcdScan);
  px(ctx, FRAME, FRAME, playW, 1, p.lcdFrame);
  px(ctx, FRAME, FRAME + playH - 1, playW, 1, p.lcdFrame);
  px(ctx, FRAME, FRAME, 1, playH, p.lcdFrame);
  px(ctx, FRAME + playW - 1, FRAME, 1, playH, p.lcdFrame);

  drawApple(ctx);
  for (let i = snake.length - 1; i >= 0; i--) drawSnakeCell(ctx, snake[i], i);

  const rect = canvas.getBoundingClientRect();
  const width = Math.round(rect.width);
  const height = Math.round(rect.height);
  if (width <= 0 || height <= 0) return;
  const dpr = window.devicePixelRatio || 1;
  const pw = Math.round(width * dpr);
  const ph = Math.round(height * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  const target = canvas.getContext("2d");
  if (!target) return;
  const scale = Math.min(pw / boardW, ph / boardH);
  const dw = Math.round(boardW * scale);
  const dh = Math.round(boardH * scale);
  target.imageSmoothingEnabled = false;
  target.clearRect(0, 0, pw, ph);
  target.drawImage(offscreen, Math.round((pw - dw) / 2), Math.round((ph - dh) / 2), dw, dh);
}

function resizeBoard(): void {
  const rect = screenEl.getBoundingClientRect();
  const nextRows =
    isPhone() && rect.width > 0 && rect.height > 0
      ? Math.max(COLS, Math.min(48, Math.round((COLS * rect.height) / rect.width)))
      : COLS;
  if (nextRows === rows) return;
  rows = nextRows;
  playH = rows * CELL;
  boardH = playH + FRAME * 2;
  offscreen.width = boardW;
  offscreen.height = boardH;
  snake = initialSnake();
  food = spawnFood();
}

function renderOverlay(): void {
  const text = t();
  const panel = document.createElement("div");
  panel.className = "overlay-panel";
  const title = document.createElement("strong");
  const hintText = document.createElement("span");

  if (phase === "running") {
    overlay.classList.add("hidden");
    overlay.replaceChildren();
    return;
  }

  overlay.classList.remove("hidden");
  if (phase === "paused") {
    title.textContent = text.pausedTitle;
    hintText.textContent = text.pausedHint;
  } else if (endKind === "over") {
    title.textContent = text.overTitle;
    hintText.textContent = text.endHint(score);
  } else if (endKind === "win") {
    title.textContent = text.winTitle;
    hintText.textContent = text.endHint(score);
  } else if (endKind === "stopped") {
    title.textContent = text.stoppedTitle;
    hintText.textContent = text.endHint(score);
  } else {
    title.textContent = text.readyTitle;
    hintText.textContent = text.readyHint;
  }
  panel.replaceChildren(title, hintText);
  overlay.replaceChildren(panel);
}

function renderText(): void {
  const text = t();
  document.body.classList.toggle("phone", isPhone());
  screenEl.setAttribute("aria-label", text.screen);
  scoreLabel.textContent = `${text.score} `;
  bestLabel.textContent = `${text.best} `;
  statusLabel.textContent = phase === "running" ? text.running : phase === "paused" ? text.pausedStatus : text.idle;
  led.classList.toggle("on", phase === "running");
  hint.textContent = text.hint;
  padNav.setAttribute("aria-label", text.pad);
  document.querySelectorAll<HTMLButtonElement>(".pad-btn").forEach((btn) => {
    btn.setAttribute("aria-label", text[btn.dataset.dir as Dir]);
  });
  renderOverlay();
}

function updateScores(): void {
  scoreEl.textContent = String(score).padStart(3, "0");
  bestEl.textContent = String(best).padStart(3, "0");
}

function spawnFood(): Point {
  const free: Point[] = [];
  const occupied = new Set(snake.map((p) => `${p.x},${p.y}`));
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!occupied.has(`${x},${y}`)) free.push({ x, y });
    }
  }
  return free.length ? free[Math.floor(Math.random() * free.length)] : { x: 0, y: 0 };
}

function schedule(): void {
  clearTimeout(timer);
  const delay = Math.max(80, 190 - Math.floor(score / 50) * 15);
  timer = window.setTimeout(tick, delay);
}

function tick(): void {
  if (phase !== "running") return;
  const nextDir = queue.shift();
  if (nextDir && nextDir !== OPPOSITE[dir]) dir = nextDir;
  const head = snake[0];
  const next: Point = { x: head.x + DELTA[dir].x, y: head.y + DELTA[dir].y };
  const eating = next.x === food.x && next.y === food.y;
  const body = eating ? snake : snake.slice(0, -1);
  const hitWall = next.x < 0 || next.x >= COLS || next.y < 0 || next.y >= rows;
  const hitBody = body.some((p) => p.x === next.x && p.y === next.y);
  if (hitWall || hitBody) {
    finish("over");
    return;
  }
  snake = [next, ...body];
  if (eating) {
    score += 10;
    if (score > best) best = score;
    updateScores();
    if (snake.length === COLS * rows) {
      finish("win");
      return;
    }
    food = spawnFood();
  }
  draw();
  schedule();
}

function start(): void {
  clearTimeout(timer);
  snake = initialSnake();
  dir = "right";
  queue = [];
  score = 0;
  endKind = null;
  phase = "running";
  food = spawnFood();
  updateScores();
  renderText();
  draw();
  schedule();
}

function pause(): void {
  if (phase !== "running") return;
  clearTimeout(timer);
  phase = "paused";
  renderText();
  draw();
}

function resume(): void {
  if (phase !== "paused") return;
  phase = "running";
  renderText();
  draw();
  schedule();
}

function finish(kind: EndKind): void {
  clearTimeout(timer);
  phase = "idle";
  endKind = kind;
  if (best > persistedBest) {
    persistedBest = best;
    if (hasNt()) void nt.storage.set("best", best).catch(() => undefined);
  }
  renderText();
  draw();
}

function togglePlay(): void {
  if (phase === "running") pause();
  else if (phase === "paused") resume();
  else start();
}

function turn(next: Dir): void {
  if (phase !== "running") return;
  const last = queue.length ? queue[queue.length - 1] : dir;
  if (next === last || next === OPPOSITE[last]) return;
  if (queue.length < 2) queue.push(next);
}

screenEl.addEventListener("click", () => togglePlay());

const padButtons = document.querySelectorAll<HTMLButtonElement>(".pad-btn");
let releaseTimer: number | undefined;
const releasePads = (): void => {
  if (releaseTimer !== undefined) {
    clearTimeout(releaseTimer);
    releaseTimer = undefined;
  }
  padButtons.forEach((btn) => btn.classList.remove("pressed"));
};
const RELEASE_EVENTS = [
  "pointerup", "pointercancel", "pointerleave", "pointerout",
  "touchend", "touchcancel", "mouseup", "mouseleave", "blur",
];
padButtons.forEach((btn) => {
  btn.addEventListener("click", () => turn(btn.dataset.dir as Dir));
  btn.addEventListener("pointerdown", () => {
    releasePads();
    btn.classList.add("pressed");
    // WebView may drop pointerup; always restore within a short window.
    releaseTimer = window.setTimeout(releasePads, 400);
  });
  RELEASE_EVENTS.forEach((ev) => btn.addEventListener(ev, releasePads));
});
RELEASE_EVENTS.forEach((ev) => {
  window.addEventListener(ev, releasePads);
  document.addEventListener(ev, releasePads);
});

const KEYS: Record<string, Dir> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  w: "up",
  s: "down",
  a: "left",
  d: "right",
};
window.addEventListener("keydown", (e) => {
  if (e.isComposing || e.repeat) return;
  const next = KEYS[e.key];
  if (next) {
    e.preventDefault();
    turn(next);
    return;
  }
  if (e.key === " " || e.key === "Enter") {
    e.preventDefault();
    togglePlay();
  }
});

async function loadBest(): Promise<void> {
  if (!hasNt()) return;
  try {
    const saved = await nt.storage.get("best");
    if (typeof saved === "number" && Number.isFinite(saved) && saved >= 0) {
      best = saved;
      persistedBest = saved;
      updateScores();
    }
  } catch {
    // Storage may be temporarily unavailable; the game still works.
  }
}

readPalette();
renderText();
resizeBoard();
snake = initialSnake();
food = spawnFood();
updateScores();
renderText();
draw();
void loadBest();

if (hasNt()) {
  nt.on("context", () => {
    readPalette();
    renderText();
    resizeBoard();
    draw();
  });
}

new MutationObserver(() => {
  readPalette();
  draw();
}).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ["data-nt-theme", "data-nt-scheme", "class", "style"],
});

new ResizeObserver(() => {
  resizeBoard();
  draw();
}).observe(screenEl);
