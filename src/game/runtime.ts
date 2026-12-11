import { publicUrl } from "@/game/public-url";
import { createMixer, type Mixer } from "@/game/audio";
import {
  insertScore,
  loadSave,
  qualifies,
  sanitizeName,
  writeSave,
  type SaveData,
  type ScoreRow,
} from "@/game/scores";

export const WORLD = { w: 480, h: 800 };

const W = WORLD.w;
const H = WORLD.h;
const INK = "#090b10";
const BONE = "#efe8dc";
const CINDER = "#ff6a3d";
const ION = "#3ddec8";
const MUTED = "#939aab";
const HOSTILE = "#e23b4a";

export type Mode = "boot" | "title" | "play" | "pause" | "over";
export type Power = "multi" | "shield" | "speed" | "life";

export type UiSnap = {
  mode: Mode;
  ready: boolean;
  error: string;
  score: number;
  best: number;
  wave: number;
  waveReached: number;
  lives: number;
  maxLives: number;
  combo: number;
  multi: number;
  multiT: number;
  shieldT: number;
  speedT: number;
  bossHp: number;
  scores: ScoreRow[];
  mute: boolean;
  shake: boolean;
  qualifies: boolean;
  callsign: string;
};

type Kind = "scout" | "lance" | "bruiser";
type Phase = "announce" | "fight" | "clear";

type Enemy = {
  active: boolean;
  kind: Kind;
  boss: boolean;
  x: number;
  y: number;
  r: number;
  hp: number;
  max: number;
  speed: number;
  phase: number;
  fire: number;
  flash: number;
  angle: number;
  score: number;
  size: number;
};

type Bullet = {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  friendly: boolean;
  life: number;
  dmg: number;
};

type Drop = {
  active: boolean;
  kind: Power;
  x: number;
  y: number;
  life: number;
  bob: number;
};

type Spark = {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
};

type Floater = {
  active: boolean;
  x: number;
  y: number;
  text: string;
  life: number;
  max: number;
  color: string;
};

type Fx = {
  active: boolean;
  kind: "muzzle" | "boom";
  x: number;
  y: number;
  angle: number;
  life: number;
  max: number;
  friendly: boolean;
};

type Star = { x: number; y: number; z: 0 | 1 | 2; s: number };
type Ember = { x: number; y: number; s: number; v: number; a: number };
type Spawn = { kind: Kind; x: number; delay: number; boss?: boolean; y?: number };

export type ControlsProbe = {
  getYaw: () => number;
  getSpeed: () => number;
  getX: () => number;
  getY: () => number;
  getShots: () => number;
  getMode: () => Mode;
  setSteer: (v: number) => void;
  setKeys: (codes: string[]) => void;
};

declare global {
  interface Window {
    __controlsTest?: ControlsProbe;
    __ready?: boolean;
  }
}

type Art = {
  player: HTMLImageElement[];
  scout: HTMLImageElement[];
  lance: HTMLImageElement[];
  bruiser: HTMLImageElement[];
  multi: HTMLImageElement;
  shield: HTMLImageElement;
  speed: HTMLImageElement;
  life: HTMLImageElement;
};

const SIZE: Record<Kind | "player", number> = {
  player: 80,
  scout: 52,
  lance: 60,
  bruiser: 112,
};

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(src));
    img.src = src;
  });
}

async function loadFrames(folder: string) {
  return Promise.all([1, 2, 3, 4].map((n) => loadImage(publicUrl(`/sprites/${folder}/${n}.png`))));
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

function lerpAngle(a: number, b: number, t: number) {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
}

function wavePlan(wave: number): Spawn[] {
  const out: Spawn[] = [];
  const rng = mulberry32(0xc1de0000 + wave * 97);
  const lane = (i: number, n: number) => 48 + (i * (W - 96)) / Math.max(1, n - 1);
  if (wave === 1) {
    for (let i = 0; i < 5; i++) out.push({ kind: "scout", x: lane(i, 5), delay: 0.25 + i * 0.42 });
    return out;
  }
  if (wave % 4 === 0) {
    out.push({ kind: "bruiser", x: W / 2, delay: 0.35, boss: true });
    out.push({ kind: "scout", x: lane(0, 2), delay: 1.15 });
    out.push({ kind: "scout", x: lane(1, 2), delay: 1.45 });
    if (wave >= 8) {
      out.push({ kind: "lance", x: lane(1, 3), delay: 3.1 });
      out.push({ kind: "lance", x: lane(2, 3), delay: 3.7 });
    }
    return out;
  }
  const count = Math.min(14, 4 + wave);
  const gap = Math.max(0.18, 0.48 - wave * 0.02);
  for (let i = 0; i < count; i++) {
    const kind: Kind = wave >= 3 && i % 4 === 3 ? "lance" : "scout";
    out.push({ kind, x: 44 + rng() * (W - 88), delay: i * gap });
  }
  if (wave >= 6 && wave % 2 === 0) out.push({ kind: "bruiser", x: lane(wave % 5, 5), delay: count * gap * 0.6 });
  return out;
}

function makeEnemy(): Enemy {
  return {
    active: false,
    kind: "scout",
    boss: false,
    x: 0,
    y: 0,
    r: 16,
    hp: 1,
    max: 1,
    speed: 120,
    phase: 0,
    fire: 1,
    flash: 0,
    angle: Math.PI / 2,
    score: 100,
    size: 52,
  };
}

function makeBullet(): Bullet {
  return { active: false, x: 0, y: 0, vx: 0, vy: 0, r: 5, friendly: true, life: 0, dmg: 1 };
}

export type Runtime = {
  unlock: () => void;
  start: () => void;
  pause: () => void;
  resume: () => void;
  restart: () => void;
  title: () => void;
  submitScore: (name: string) => void;
  toggleMute: () => void;
  toggleShake: () => void;
  setMove: (x: number, y: number) => void;
  setAim: (x: number, y: number, on: boolean) => void;
  toWorld: (clientX: number, clientY: number) => { x: number; y: number };
  destroy: () => void;
};

export function createRuntime(
  canvas: HTMLCanvasElement,
  stage: HTMLElement,
  onUi: (snap: UiSnap) => void,
): Runtime {
  const gl = canvas.getContext("2d");
  if (!gl) throw new Error("Canvas unavailable");
  const ctx: CanvasRenderingContext2D = gl;

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let save: SaveData = loadSave();
  const audio: Mixer = createMixer(save.mute);
  let art: Art | null = null;
  let mode: Mode = "boot";
  let error = "";
  let ready = false;
  let pendingStart = false;

  const player = {
    x: W / 2,
    y: H - 130,
    vx: 0,
    vy: 0,
    aim: -Math.PI / 2,
    drawAim: -Math.PI / 2,
    bank: 0,
    r: 15,
    lives: 3,
    invuln: 0,
    fireCd: 0,
    multi: 0,
    multiT: 0,
    shieldT: 0,
    speedT: 0,
  };

  const enemies = Array.from({ length: 28 }, makeEnemy);
  const bullets = Array.from({ length: 110 }, makeBullet);
  const drops: Drop[] = Array.from({ length: 12 }, () => ({
    active: false,
    kind: "multi" as Power,
    x: 0,
    y: 0,
    life: 0,
    bob: 0,
  }));
  const sparks: Spark[] = Array.from({ length: 180 }, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
    max: 1,
    size: 2,
    color: BONE,
  }));
  const floaters: Floater[] = Array.from({ length: 24 }, () => ({
    active: false,
    x: 0,
    y: 0,
    text: "",
    life: 0,
    max: 1,
    color: BONE,
  }));
  const fxs: Fx[] = Array.from({ length: 32 }, () => ({
    active: false,
    kind: "muzzle" as const,
    x: 0,
    y: 0,
    angle: 0,
    life: 0,
    max: 0.1,
    friendly: true,
  }));
  const stars: Star[] = Array.from({ length: 90 }, (_, i) => {
    const z = (i % 3) as 0 | 1 | 2;
    return { x: Math.random() * W, y: Math.random() * H, z, s: z === 2 ? 2.2 : z === 1 ? 1.5 : 1 };
  });
  const embers: Ember[] = Array.from({ length: 36 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    s: 1.4 + Math.random() * 2.8,
    v: 22 + Math.random() * 48,
    a: 0.18 + Math.random() * 0.42,
  }));
  let summonCd = 0;

  let score = 0;
  let wave = 1;
  let phase: Phase = "announce";
  let phaseT = 1.5;
  let plan: Spawn[] = [];
  let spawnIndex = 0;
  let spawnT = 0;
  let combo = 0;
  let comboT = 0;
  let downed = 0;
  let shots = 0;
  let trauma = 0;
  let hitstop = 0;
  let hurtFlash = 0;
  let pendingLog = false;
  let animClock = 0;
  let engineT = 0;
  let rng = mulberry32(1);
  let acc = 0;
  let uiTimer = 0;
  let lastKey = "";
  let raf = 0;
  let last = performance.now();

  let realKeys = new Set<string>();
  let qaKeys: Set<string> | null = null;
  let qaSteer = 0;
  const mouse = { x: W / 2, y: H * 0.4, inside: false, down: false };
  let stickX = 0;
  let stickY = 0;
  let aimOn = false;
  let aimX = 0;
  let aimY = 0;

  function bestOf() {
    return save.scores.reduce((m, row) => Math.max(m, row.score), 0);
  }

  function snapshot(): UiSnap {
    return {
      mode,
      ready,
      error,
      score,
      best: Math.max(bestOf(), mode === "play" ? score : 0),
      wave,
      waveReached: wave,
      lives: player.lives,
      maxLives: 5,
      combo,
      multi: player.multi,
      multiT: player.multiT,
      shieldT: player.shieldT,
      speedT: player.speedT,
      bossHp: bossRatio(),
      scores: save.scores,
      mute: save.mute,
      shake: save.shake,
      qualifies: pendingLog,
      callsign: save.callsign,
    };
  }

  function publish(force = false) {
    const snap = snapshot();
    const key = [
      snap.mode,
      snap.ready,
      snap.error,
      snap.lives,
      snap.wave,
      snap.qualifies,
      snap.mute,
      snap.shake,
      snap.scores.length,
      snap.best,
      Math.round(snap.score),
      Math.round(snap.multiT * 5),
      Math.round(snap.shieldT * 5),
      Math.round(snap.speedT * 5),
      snap.combo,
      snap.multi,
      snap.callsign,
      Math.round(snap.bossHp * 24),
    ].join("|");
    if (!force && key === lastKey) return;
    lastKey = key;
    onUi(snap);
  }

  function take<T extends { active: boolean }>(list: T[]) {
    for (const item of list) {
      if (!item.active) {
        item.active = true;
        return item;
      }
    }
    return null;
  }

  function clearPools() {
    for (const list of [enemies, bullets, drops, sparks, floaters, fxs]) {
      for (const item of list) item.active = false;
    }
  }

  function burst(x: number, y: number, color: string, n: number, speed: number) {
    const count = reduce ? Math.ceil(n * 0.45) : n;
    for (let i = 0; i < count; i++) {
      const spark = take(sparks);
      if (!spark) return;
      const a = rng() * Math.PI * 2;
      const s = speed * (0.35 + rng());
      spark.x = x;
      spark.y = y;
      spark.vx = Math.cos(a) * s;
      spark.vy = Math.sin(a) * s;
      spark.life = 0.28 + rng() * 0.35;
      spark.max = spark.life;
      spark.size = 1.4 + rng() * 2.4;
      spark.color = color;
    }
  }

  function floatText(x: number, y: number, text: string, color: string) {
    const item = take(floaters);
    if (!item) return;
    item.x = x;
    item.y = y;
    item.text = text;
    item.life = 0.75;
    item.max = 0.75;
    item.color = color;
  }

  function spawnFx(kind: Fx["kind"], x: number, y: number, angle: number, friendly: boolean) {
    const fx = take(fxs);
    if (!fx) return;
    fx.kind = kind;
    fx.x = x;
    fx.y = y;
    fx.angle = angle;
    fx.friendly = friendly;
    fx.max = kind === "muzzle" ? 0.07 : 0.42;
    fx.life = fx.max;
  }

  function spawnBullet(x: number, y: number, vx: number, vy: number, friendly: boolean, r: number, dmg: number) {
    const b = take(bullets);
    if (!b) return;
    b.x = x;
    b.y = y;
    b.vx = vx;
    b.vy = vy;
    b.r = r;
    b.friendly = friendly;
    b.life = friendly ? 1.05 : 3.2;
    b.dmg = dmg;
  }

  function spawnDrop(kind: Power, x: number, y: number) {
    const drop = take(drops);
    if (!drop) return;
    drop.kind = kind;
    drop.x = x;
    drop.y = y;
    drop.life = 11;
    drop.bob = rng() * Math.PI * 2;
  }

  function bossRatio() {
    for (const e of enemies) {
      if (e.active && e.boss) return clamp(e.hp / e.max, 0, 1);
    }
    return 0;
  }

  function countKind(kind: Kind) {
    let n = 0;
    for (const e of enemies) if (e.active && e.kind === kind && !e.boss) n += 1;
    return n;
  }

  function spawnEnemy(spawn: Spawn) {
    const e = take(enemies);
    if (!e) return;
    const diff = Math.min(1.8, 1 + (wave - 1) * 0.07);
    e.kind = spawn.kind;
    e.boss = Boolean(spawn.boss);
    e.x = clamp(spawn.x, 36, W - 36);
    e.y = spawn.y ?? -36;
    e.phase = rng() * Math.PI * 2;
    e.flash = 0;
    e.angle = Math.PI / 2;
    if (spawn.boss) {
      e.kind = "bruiser";
      e.hp = 36 + wave * 6;
      e.r = 38;
      e.speed = 46;
      e.score = 2200 + wave * 40;
      e.size = 150;
      e.fire = 0.9;
      e.y = -80;
      audio.boom();
    } else if (spawn.kind === "scout") {
      e.hp = wave >= 9 ? 2 : 1;
      e.r = 15;
      e.speed = Math.min(260, 125 + wave * 8);
      e.score = 100;
      e.size = SIZE.scout;
      e.fire = 0.8 + rng() * 1.4;
    } else if (spawn.kind === "lance") {
      e.hp = 2 + Math.floor(wave / 4);
      e.r = 16;
      e.speed = 64 * diff;
      e.score = 250;
      e.size = SIZE.lance;
      e.fire = 0.45 + rng() * 0.6;
    } else {
      e.hp = 6 + wave;
      e.r = 32;
      e.speed = Math.min(78, 32 + wave * 1.6);
      e.score = 600;
      e.size = SIZE.bruiser;
      e.fire = 0.7 + rng() * 0.5;
    }
    e.max = e.hp;
  }

  function killEnemy(e: Enemy) {
    e.active = false;
    const mult = 1 + Math.min(combo, 8) * 0.25;
    const pts = Math.round(e.score * mult);
    score += pts;
    combo += 1;
    comboT = 1.8;
    floatText(e.x, e.y - 10, `+${pts}`, combo > 1 ? CINDER : BONE);
    burst(e.x, e.y, e.kind === "scout" ? "#d85a45" : CINDER, e.boss ? 36 : e.kind === "bruiser" ? 22 : 12, e.boss ? 220 : e.kind === "bruiser" ? 180 : 140);
    spawnFx("boom", e.x, e.y, 0, false);
    if (e.boss) spawnFx("boom", e.x, e.y - 18, 0, false);
    audio.boom();
    trauma = Math.min(1, trauma + (e.boss ? 1 : e.kind === "bruiser" ? 0.55 : 0.28));
    hitstop = Math.max(hitstop, e.boss ? 0.11 : e.kind === "bruiser" ? 0.06 : 0.04);
    if (e.boss) floatText(e.x, e.y - 36, "WARDEN DOWN", CINDER);
    const chance = e.boss ? 1 : e.kind === "bruiser" ? 0.6 : e.kind === "lance" ? 0.22 : 0.1;
    if (e.boss || rng() < chance) {
      const kind: Power = e.boss
        ? (["shield", "multi", "speed"] as const)[Math.floor(rng() * 3)]
        : rng() < 0.16
          ? "life"
          : (["multi", "shield", "speed"] as const)[Math.floor(rng() * 3)];
      spawnDrop(kind, e.x, e.y);
    }
  }

  function hurtPlayer() {
    if (downed > 0 || player.invuln > 0) return;
    if (player.shieldT > 0) {
      player.shieldT = 0;
      player.invuln = 0.45;
      trauma = Math.min(1, trauma + 0.4);
      audio.shield();
      burst(player.x, player.y, ION, 10, 120);
      return;
    }
    player.lives -= 1;
    player.invuln = 1.55;
    trauma = Math.min(1, trauma + 0.85);
    hitstop = Math.max(hitstop, 0.08);
    hurtFlash = 0.22;
    audio.hurt();
    burst(player.x, player.y, CINDER, 16, 160);
    if (player.lives <= 0) {
      downed = 0.9;
      player.lives = 0;
      spawnFx("boom", player.x, player.y, 0, true);
      audio.boom();
    }
  }

  function firePlayer() {
    if (player.fireCd > 0 || downed > 0) return;
    const level = player.multi;
    const spreads = level >= 2 ? [-0.36, -0.18, 0, 0.18, 0.36] : level === 1 ? [-0.2, 0, 0.2] : [0];
    const aim = player.drawAim;
    player.fireCd = level > 0 ? 0.13 : 0.15;
    shots += 1;
    for (const spread of spreads) {
      const a = aim + spread;
      const nose = 34;
      const x = player.x + Math.cos(a) * nose;
      const y = player.y + Math.sin(a) * nose;
      spawnBullet(x, y, Math.cos(a) * 760, Math.sin(a) * 760, true, 5, 1);
      spawnFx("muzzle", x, y, a, true);
    }
    audio.shoot();
  }

  function shootEnemy(e: Enemy, angles: number[], speed: number) {
    for (const a of angles) {
      spawnBullet(
        e.x + Math.cos(a) * (e.r + 4),
        e.y + Math.sin(a) * (e.r + 4),
        Math.cos(a) * speed,
        Math.sin(a) * speed,
        false,
        e.kind === "bruiser" ? 9 : 7,
        1,
      );
    }
    const aim = angles[0] ?? Math.PI / 2;
    spawnFx("muzzle", e.x + Math.cos(aim) * e.r, e.y + Math.sin(aim) * e.r, aim, false);
  }

  function grant(kind: Power) {
    audio.pickup();
    if (kind === "multi") {
      player.multi = player.multiT > 0 ? Math.min(2, player.multi + 1) : 1;
      player.multiT = 9;
      floatText(player.x, player.y - 28, player.multi > 1 ? "PENTA" : "TRI-SHOT", CINDER);
    } else if (kind === "shield") {
      player.shieldT = 8;
      floatText(player.x, player.y - 28, "SHELL", ION);
    } else if (kind === "speed") {
      player.speedT = 8;
      floatText(player.x, player.y - 28, "BURN", BONE);
    } else {
      player.lives = Math.min(5, player.lives + 1);
      floatText(player.x, player.y - 28, "HULL", BONE);
    }
  }

  function beginRun() {
    clearPools();
    score = 0;
    wave = 1;
    phase = "announce";
    phaseT = 1.45;
    plan = wavePlan(1);
    spawnIndex = 0;
    spawnT = 0;
    summonCd = 2.4;
    combo = 0;
    comboT = 0;
    downed = 0;
    shots = 0;
    pendingLog = false;
    trauma = 0;
    hitstop = 0;
    hurtFlash = 0;
    rng = mulberry32((Date.now() ^ 0x9e3779b9) >>> 0);
    player.x = W / 2;
    player.y = H - 140;
    player.vx = 0;
    player.vy = 0;
    player.aim = -Math.PI / 2;
    player.drawAim = -Math.PI / 2;
    player.bank = 0;
    player.lives = 3;
    player.invuln = 1.1;
    player.fireCd = 0.2;
    player.multi = 0;
    player.multiT = 0;
    player.shieldT = 0;
    player.speedT = 0;
    stickX = 0;
    stickY = 0;
    aimOn = false;
    mode = "play";
    audio.stopBed();
    audio.startBed();
    publish(true);
  }

  function endRun() {
    mode = "over";
    pendingLog = qualifies(save, score);
    audio.stopBed();
    audio.over();
    publish(true);
  }

  function gather() {
    const keys = qaKeys ?? realKeys;
    let mx = 0;
    let my = 0;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) mx -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) mx += 1;
    if (keys.has("KeyW") || keys.has("ArrowUp")) my -= 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) my += 1;
    mx -= qaSteer;
    mx += stickX;
    my += stickY;
    const digital = mx !== 0 || my !== 0;
    let ax = mouse.inside ? mouse.x : null;
    let ay = mouse.inside ? mouse.y : null;
    if (aimOn) {
      ax = aimX;
      ay = aimY;
    }
    let fire = keys.has("Space") || mouse.down || aimOn;
    if (!digital && mouse.down && mouse.inside && ax != null && ay != null) {
      const dx = ax - player.x;
      const dy = ay - player.y;
      const len = Math.hypot(dx, dy);
      if (len > 20) {
        mx = dx / len;
        my = dy / len;
      } else {
        mx = 0;
        my = 0;
      }
      fire = true;
    }
    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    return { mx, my, ax, ay, fire };
  }

  function tick(dt: number) {
    if (hitstop > 0) {
      hitstop = Math.max(0, hitstop - dt);
      return;
    }
    trauma = Math.max(0, trauma - dt * 1.8);
    hurtFlash = Math.max(0, hurtFlash - dt);
    if (downed > 0) {
      downed -= dt;
      if (downed <= 0) {
        endRun();
        return;
      }
    }

    const input = downed > 0 ? { mx: 0, my: 0, ax: null as number | null, ay: null as number | null, fire: false } : gather();
    player.bank = input.mx;
    const max = player.speedT > 0 ? 470 : 320;
    const response = player.speedT > 0 ? 12 : 9;
    const k = 1 - Math.exp(-response * dt);
    player.vx += (input.mx * max - player.vx) * k;
    player.vy += (input.my * max - player.vy) * k;
    player.x = clamp(player.x + player.vx * dt, 26, W - 26);
    player.y = clamp(player.y + player.vy * dt, 32, H - 32);

    let aim = -Math.PI / 2;
    if (input.ax != null && input.ay != null) {
      aim = Math.atan2(input.ay - player.y, input.ax - player.x);
    }
    player.aim = aim;
    player.drawAim = lerpAngle(player.drawAim, aim, 1 - Math.exp(-14 * dt));

    if (player.multiT > 0) {
      player.multiT = Math.max(0, player.multiT - dt);
      if (player.multiT === 0) player.multi = 0;
    }
    if (player.shieldT > 0) player.shieldT = Math.max(0, player.shieldT - dt);
    if (player.speedT > 0) player.speedT = Math.max(0, player.speedT - dt);
    if (player.invuln > 0) player.invuln = Math.max(0, player.invuln - dt);
    if (player.fireCd > 0) player.fireCd = Math.max(0, player.fireCd - dt);
    if (comboT > 0) {
      comboT -= dt;
      if (comboT <= 0) combo = 0;
    }
    if (input.fire) firePlayer();

    engineT -= dt;
    if (engineT <= 0 && downed <= 0) {
      engineT = 0.04;
      const back = player.drawAim + Math.PI;
      const spark = take(sparks);
      if (spark) {
        spark.x = player.x + Math.cos(back) * 24;
        spark.y = player.y + Math.sin(back) * 24;
        spark.vx = Math.cos(back) * 40 + (rng() - 0.5) * 20;
        spark.vy = Math.sin(back) * 40 + (rng() - 0.5) * 20;
        spark.life = 0.18;
        spark.max = 0.18;
        spark.size = 2.2;
        spark.color = player.speedT > 0 ? BONE : ION;
      }
    }

    if (phase === "announce") {
      phaseT -= dt;
      if (phaseT <= 0) {
        phase = "fight";
        spawnT = 0;
        spawnIndex = 0;
      }
    } else if (phase === "fight") {
      spawnT += dt;
      while (spawnIndex < plan.length && plan[spawnIndex].delay <= spawnT) {
        spawnEnemy(plan[spawnIndex]);
        spawnIndex += 1;
      }
      let any = false;
      for (const e of enemies) if (e.active) any = true;
      if (spawnIndex >= plan.length && !any) {
        phase = "clear";
        phaseT = 1.65;
        const bonus = 150 * wave;
        score += bonus;
        floatText(W / 2, H * 0.42, `+${bonus}`, ION);
        const gift: Power = wave % 5 === 0 ? "life" : (["multi", "shield", "speed"] as const)[(wave - 1) % 3];
        spawnDrop(gift, W / 2, 90);
        audio.wave();
      }
    } else {
      phaseT -= dt;
      if (phaseT <= 0) {
        wave += 1;
        plan = wavePlan(wave);
        phase = "announce";
        phaseT = 1.35;
        spawnIndex = 0;
        spawnT = 0;
        summonCd = 2.2;
      }
    }

    for (const e of enemies) {
      if (!e.active) continue;
      e.phase += dt;
      e.flash = Math.max(0, e.flash - dt);
      if (e.boss) {
        const rage = e.hp / e.max < 0.34;
        const beat = Math.sin(e.phase * 1.15);
        let vx = 0;
        let vy = 0;
        if (rage && beat > 0.15) {
          vy = 250;
          vx = clamp((player.x - e.x) * 3.1, -220, 220);
        } else {
          vy = clamp((152 - e.y) * 2.4, -170, 130);
          const sweep = Math.sin(e.phase * 0.62);
          vx = clamp((W / 2 + sweep * 156 - e.x) * 2.1, -180, 180);
        }
        e.x = clamp(e.x + vx * dt, 54, W - 54);
        e.y = clamp(e.y + vy * dt, 64, H * 0.7);
        e.angle = Math.PI / 2 + clamp(-vx / 420, -0.38, 0.38);
        e.fire -= dt;
        summonCd = Math.max(0, summonCd - dt);
        if (e.fire <= 0 && e.y > 24 && downed <= 0) {
          const ratio = e.hp / e.max;
          if (ratio > 0.55) {
            e.fire = 1.05;
            shootEnemy(e, [-0.55, -0.28, 0, 0.28, 0.55].map((s) => Math.PI / 2 + s), 205);
          } else if (ratio > 0.28) {
            e.fire = 0.78;
            const a = Math.atan2(player.y - e.y, player.x - e.x);
            shootEnemy(e, [a - 0.2, a, a + 0.2], 270);
            if (summonCd <= 0 && countKind("scout") < 3) {
              summonCd = 2.8;
              spawnEnemy({
                kind: "scout",
                x: clamp(e.x + (rng() - 0.5) * 90, 48, W - 48),
                delay: 0,
                y: e.y + 30,
              });
            }
          } else {
            e.fire = 0.62;
            const base = e.phase * 1.7;
            shootEnemy(e, [0, 1, 2, 3, 4, 5].map((i) => base + (i * Math.PI) / 3), 188);
          }
        }
        continue;
      }
      let vx = 0;
      let vy = e.speed;
      if (e.kind === "scout") {
        vx = Math.cos(e.phase * 2.3) * 100;
        vy = e.speed;
      } else if (e.kind === "lance") {
        const dx = player.x - e.x;
        vx = clamp(dx * 1.4, -140, 140);
        const wantY = 150 + Math.sin(e.phase * 0.8) * 36;
        vy = clamp((wantY - e.y) * 1.6, -50, 110);
      } else {
        vx = Math.sin(e.phase * 0.7) * 36;
        vy = e.speed;
      }
      e.x += vx * dt;
      e.y += vy * dt;
      e.angle = Math.atan2(vy, vx);
      if (e.y > H + 60 || e.x < -80 || e.x > W + 80) {
        e.active = false;
        continue;
      }
      e.fire -= dt;
      if (e.fire <= 0 && e.y > 20 && e.y < H * 0.78 && downed <= 0) {
        if (e.kind === "scout") {
          e.fire = Math.max(1.15, 2.3 - wave * 0.06);
          shootEnemy(e, [Math.PI / 2], 250 + wave * 4);
        } else if (e.kind === "lance") {
          e.fire = Math.max(0.78, 1.45 - wave * 0.035);
          const a = Math.atan2(player.y - e.y, player.x - e.x) + (rng() - 0.5) * 0.16;
          shootEnemy(e, [a], 280 + wave * 3);
        } else {
          e.fire = Math.max(1, 1.75 - wave * 0.03);
          shootEnemy(e, [Math.PI / 2 - 0.42, Math.PI / 2, Math.PI / 2 + 0.42], 210);
        }
      }
    }

    for (let i = 0; i < enemies.length; i++) {
      const a = enemies[i];
      if (!a.active) continue;
      for (let j = i + 1; j < enemies.length; j++) {
        const b = enemies[j];
        if (!b.active) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const min = a.r + b.r + 8;
        const d2 = dx * dx + dy * dy;
        if (d2 > 0 && d2 < min * min) {
          const d = Math.sqrt(d2) || 1;
          const push = (min - d) * 0.5;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
      a.x = clamp(a.x, 24, W - 24);
    }

    for (const b of bullets) {
      if (!b.active) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0 || b.x < -30 || b.x > W + 30 || b.y < -40 || b.y > H + 40) {
        b.active = false;
        continue;
      }
      if (b.friendly) {
        for (const e of enemies) {
          if (!e.active) continue;
          const dx = b.x - e.x;
          const dy = b.y - e.y;
          const reach = b.r + e.r;
          if (dx * dx + dy * dy <= reach * reach) {
            b.active = false;
            e.hp -= b.dmg;
            e.flash = 0.08;
            e.x += (b.vx / (Math.hypot(b.vx, b.vy) || 1)) * 6;
            e.y += (b.vy / (Math.hypot(b.vx, b.vy) || 1)) * 6;
            audio.hit();
            burst(b.x, b.y, BONE, 4, 80);
            if (e.hp <= 0) killEnemy(e);
            break;
          }
        }
      } else if (downed <= 0) {
        const dx = b.x - player.x;
        const dy = b.y - player.y;
        const reach = b.r + player.r;
        if (dx * dx + dy * dy <= reach * reach) {
          b.active = false;
          hurtPlayer();
        }
      }
    }

    if (downed <= 0) {
      for (const e of enemies) {
        if (!e.active) continue;
        const dx = e.x - player.x;
        const dy = e.y - player.y;
        const reach = e.r + player.r;
        if (dx * dx + dy * dy <= reach * reach) {
          e.hp -= 1;
          e.flash = 0.08;
          if (e.hp <= 0) killEnemy(e);
          hurtPlayer();
          break;
        }
      }
    }

    for (const drop of drops) {
      if (!drop.active) continue;
      drop.y += 78 * dt;
      drop.life -= dt;
      if (drop.life <= 0 || drop.y > H + 30) {
        drop.active = false;
        continue;
      }
      if (downed <= 0) {
        const dx = drop.x - player.x;
        const dy = drop.y - player.y;
        if (dx * dx + dy * dy < (player.r + 20) ** 2) {
          drop.active = false;
          grant(drop.kind);
        }
      }
    }

    for (const spark of sparks) {
      if (!spark.active) continue;
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.life -= dt;
      if (spark.life <= 0) spark.active = false;
    }
    for (const item of floaters) {
      if (!item.active) continue;
      item.y -= 36 * dt;
      item.life -= dt;
      if (item.life <= 0) item.active = false;
    }
    for (const fx of fxs) {
      if (!fx.active) continue;
      fx.life -= dt;
      if (fx.life <= 0) fx.active = false;
    }
  }

  function scrollStars(dt: number) {
    const speeds = [26, 62, 128];
    for (const star of stars) {
      star.y += speeds[star.z] * dt;
      if (star.y > H) {
        star.y = 0;
        star.x = Math.random() * W;
      }
    }
    for (const ember of embers) {
      ember.y += ember.v * dt;
      ember.x += Math.sin(ember.y * 0.02 + ember.s) * 12 * dt;
      if (ember.y > H + 8) {
        ember.y = -8;
        ember.x = Math.random() * W;
      }
    }
  }

  function drawShip(img: HTMLImageElement | undefined, x: number, y: number, facing: number, size: number, alpha: number) {
    if (!img) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(facing + Math.PI / 2);
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, -size / 2, -size / 2, size, size);
    ctx.restore();
  }

  function render() {
    const dprScaleX = canvas.width / W;
    const dprScaleY = canvas.height / H;
    const mag = !save.shake || reduce ? 0 : trauma * trauma;
    const sx = Math.sin(animClock * 53) * 12 * mag;
    const sy = Math.cos(animClock * 44) * 9 * mag;
    ctx.setTransform(dprScaleX, 0, 0, dprScaleY, sx * dprScaleX, sy * dprScaleY);
    ctx.fillStyle = INK;
    ctx.fillRect(-30, -30, W + 60, H + 60);

    const drift = animClock;
    ctx.save();
    ctx.globalAlpha = 0.9;
    let g = ctx.createRadialGradient(130 + Math.sin(drift * 0.15) * 24, 180, 10, 140, 200, 260);
    g.addColorStop(0, "rgba(255,106,61,0.16)");
    g.addColorStop(1, "rgba(255,106,61,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    g = ctx.createRadialGradient(350, 560 + Math.cos(drift * 0.12) * 20, 8, 340, 560, 300);
    g.addColorStop(0, "rgba(61,222,200,0.10)");
    g.addColorStop(1, "rgba(61,222,200,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    const parallax = (player.x - W / 2) / W;
    for (const star of stars) {
      const ox = -parallax * (8 + star.z * 16);
      let x = star.x + ox;
      if (x < 0) x += W;
      if (x > W) x -= W;
      const alpha = star.z === 0 ? 0.35 : star.z === 1 ? 0.7 : 1;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = BONE;
      ctx.fillRect(x, star.y, star.s, star.s);
    }
    ctx.globalAlpha = 1;

    ctx.strokeStyle = "rgba(255,106,61,0.28)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(18, H);
    ctx.moveTo(W - 18, 0);
    ctx.lineTo(W - 18, H);
    ctx.stroke();

    for (const ember of embers) {
      ctx.globalAlpha = ember.a;
      ctx.fillStyle = ember.s > 3 ? CINDER : "#ffb089";
      ctx.fillRect(ember.x, ember.y, ember.s, ember.s);
    }
    ctx.globalAlpha = 1;

    const fpsShip = 8;
    for (const drop of drops) {
      if (!drop.active || !art) continue;
      const bob = Math.sin(animClock * 3 + drop.bob) * 5;
      const alpha = drop.life < 2 ? drop.life / 2 : 1;
      drawShip(art[drop.kind], drop.x, drop.y + bob, -Math.PI / 2, 46, alpha);
    }

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const b of bullets) {
      if (!b.active) continue;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.atan2(b.vy, b.vx) + Math.PI / 2);
      ctx.fillStyle = b.friendly ? CINDER : HOSTILE;
      ctx.beginPath();
      ctx.ellipse(0, 0, b.friendly ? 3.1 : 4.6, b.friendly ? 13 : 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = BONE;
      ctx.beginPath();
      ctx.ellipse(0, b.friendly ? -3 : -1, b.friendly ? 1.5 : 2, b.friendly ? 7 : 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    for (const fx of fxs) {
      if (!fx.active) continue;
      const p = 1 - fx.life / fx.max;
      ctx.save();
      ctx.translate(fx.x, fx.y);
      if (fx.kind === "muzzle") {
        ctx.rotate(fx.angle + Math.PI / 2);
        ctx.globalAlpha = 1 - p;
        ctx.fillStyle = fx.friendly ? BONE : HOSTILE;
        ctx.beginPath();
        ctx.ellipse(0, 0, 5 + p * 8, 10 + p * 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = fx.friendly ? CINDER : "#ffb4a8";
        ctx.globalAlpha = 0.8 * (1 - p);
        ctx.fillRect(-2, -16 - p * 10, 4, 18);
      } else {
        ctx.globalAlpha = 1 - p;
        ctx.strokeStyle = p < 0.45 ? CINDER : BONE;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 8 + p * 46, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = CINDER;
        ctx.globalAlpha = 0.45 * (1 - p);
        ctx.beginPath();
        ctx.arc(0, 0, 6 + p * 22, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();

    for (const e of enemies) {
      if (!e.active || !art) continue;
      const frames = art[e.kind];
      const img = frames[Math.floor(animClock * fpsShip + e.phase) % frames.length];
      ctx.save();
      ctx.translate(e.x, e.y + e.size * 0.08);
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.beginPath();
      ctx.ellipse(0, 0, e.size * 0.28, e.size * 0.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      drawShip(img, e.x, e.y, e.angle, e.size, 1);
      if (e.boss) {
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.strokeStyle = CINDER;
        ctx.globalAlpha = 0.5 + Math.sin(animClock * 3) * 0.18;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, e.size * 0.46, animClock * 0.8, animClock * 0.8 + 4.4);
        ctx.stroke();
        ctx.restore();
      }
      if (e.flash > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.85;
        drawShip(img, e.x, e.y, e.angle, e.size, 0.85);
        ctx.restore();
      }
      if (e.max > 1) {
        const bw = e.size * 0.7;
        ctx.fillStyle = "rgba(0,0,0,0.45)";
        ctx.fillRect(e.x - bw / 2, e.y - e.size * 0.52, bw, 4);
        ctx.fillStyle = e.kind === "bruiser" ? CINDER : HOSTILE;
        ctx.fillRect(e.x - bw / 2, e.y - e.size * 0.52, bw * clamp(e.hp / e.max, 0, 1), 4);
      }
    }

    if (art && downed <= 0 && (mode === "play" || mode === "pause")) {
      const blink = player.invuln > 0 && !reduce ? (Math.sin(animClock * 28) > 0 ? 1 : 0.35) : 1;
      const throttle = Math.min(1, Math.hypot(player.vx, player.vy) / 280);
      const frameRate = 6 + throttle * 8;
      const img = art.player[Math.floor(animClock * frameRate) % art.player.length];
      ctx.save();
      ctx.translate(player.x, player.y + 18);
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.beginPath();
      ctx.ellipse(0, 0, 18, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      drawShip(img, player.x, player.y, player.drawAim + player.bank * 0.22, SIZE.player, blink);
      if (player.shieldT > 0) {
        const pulse = 0.55 + Math.sin(animClock * 6) * 0.15;
        ctx.save();
        ctx.translate(player.x, player.y);
        ctx.strokeStyle = ION;
        ctx.globalAlpha = pulse;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 40, animClock * 1.4, animClock * 1.4 + 1.7);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 46, -animClock * 1.1, -animClock * 1.1 + 2.1);
        ctx.stroke();
        ctx.restore();
      }
    } else if (art && (mode === "title" || mode === "boot")) {
      const y = H * 0.3 + Math.sin(animClock * 1.6) * 8;
      const img = art.player[Math.floor(animClock * 8) % art.player.length];
      drawShip(img, W / 2, y, -Math.PI / 2, SIZE.player, 1);
    }

    for (const spark of sparks) {
      if (!spark.active) continue;
      ctx.globalAlpha = spark.life / spark.max;
      ctx.fillStyle = spark.color;
      ctx.fillRect(spark.x, spark.y, spark.size, spark.size);
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = "center";
    ctx.font = "700 18px Syne, sans-serif";
    for (const item of floaters) {
      if (!item.active) continue;
      ctx.globalAlpha = item.life / item.max;
      ctx.fillStyle = item.color;
      ctx.fillText(item.text, item.x, item.y);
    }
    ctx.globalAlpha = 1;

    if (mode === "play" || mode === "pause") {
      const showAnnounce = phase === "announce";
      const showClear = phase === "clear";
      if (showAnnounce || showClear) {
        const t = phaseT;
        const fade = showAnnounce ? clamp(t > 1.1 ? (1.45 - t) / 0.3 : t / 0.28, 0, 1) : clamp(t / 0.35, 0, 1);
        ctx.globalAlpha = fade;
        ctx.fillStyle = BONE;
        ctx.font = "800 52px Syne, sans-serif";
        ctx.fillText(showAnnounce ? `WAVE ${String(wave).padStart(2, "0")}` : "LANE CLEAR", W / 2, H * 0.42);
        ctx.font = "500 16px Outfit, sans-serif";
        ctx.fillStyle = MUTED;
        const hint = showClear
          ? "Ordnance inbound"
          : wave === 1
            ? "Scouts in the ash"
            : wave % 4 === 0
              ? "Ash Warden"
              : "Hold the lane";
        ctx.fillText(hint, W / 2, H * 0.42 + 32);
        ctx.globalAlpha = 1;
      }
    }

    if (hurtFlash > 0) {
      ctx.fillStyle = `rgba(226,59,74,${hurtFlash * 1.2})`;
      ctx.fillRect(0, 0, W, H);
    }

    const vignette = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.72);
    vignette.addColorStop(0, "rgba(0,0,0,0)");
    vignette.addColorStop(1, "rgba(0,0,0,0.5)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);
  }

  function frame(now: number) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (mode === "play") {
      acc += dt;
      let guard = 0;
      while (acc >= 1 / 60 && guard < 5) {
        tick(1 / 60);
        acc -= 1 / 60;
        guard += 1;
      }
      if (guard >= 5) acc = 0;
    }
    if (mode !== "pause") {
      const drift = mode === "play" ? 1 : 0.4;
      scrollStars(dt * drift);
      animClock += dt * (mode === "play" ? 1 : 0.55);
    }
    render();
    uiTimer += dt;
    if (uiTimer > 0.12) {
      uiTimer = 0;
      publish(false);
    }
    raf = requestAnimationFrame(frame);
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  function toWorld(clientX: number, clientY: number) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * W,
      y: ((clientY - rect.top) / rect.height) * H,
    };
  }

  function isUi(target: EventTarget | null) {
    return target instanceof Element && Boolean(target.closest("[data-ui]"));
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    audio.unlock();
    if (e.code === "Escape" || e.code === "KeyP") {
      if (mode === "play") pause();
      else if (mode === "pause") resume();
      e.preventDefault();
      return;
    }
    if (e.code === "Enter" && mode === "title") {
      e.preventDefault();
      start();
      return;
    }
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
    realKeys.add(e.code);
  }

  function onKeyUp(e: KeyboardEvent) {
    realKeys.delete(e.code);
  }

  function onBlur() {
    realKeys.clear();
    mouse.down = false;
  }

  function onPointerDown(e: PointerEvent) {
    if (isUi(e.target)) return;
    if (e.button !== 0) return;
    audio.unlock();
    e.preventDefault();
    const p = toWorld(e.clientX, e.clientY);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.inside = true;
    mouse.down = true;
  }

  function onPointerMove(e: PointerEvent) {
    const p = toWorld(e.clientX, e.clientY);
    const rect = canvas.getBoundingClientRect();
    const inside =
      e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
    if (!inside && !mouse.down) {
      mouse.inside = false;
      return;
    }
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.inside = inside;
  }

  function onPointerUp() {
    mouse.down = false;
  }

  function onVis() {
    if (document.hidden && mode === "play") pause();
    else audio.unlock();
  }

  async function loadAssets() {
    error = "";
    ready = false;
    publish(true);
    try {
      const [playerFrames, scoutFrames, lanceFrames, bruiserFrames, multi, shield, speed, life] = await Promise.all([
        loadFrames("player"),
        loadFrames("scout"),
        loadFrames("lance"),
        loadFrames("bruiser"),
        loadImage(publicUrl("/sprites/multi.png")),
        loadImage(publicUrl("/sprites/shield.png")),
        loadImage(publicUrl("/sprites/speed.png")),
        loadImage(publicUrl("/sprites/life.png")),
      ]);
      art = {
        player: playerFrames,
        scout: scoutFrames,
        lance: lanceFrames,
        bruiser: bruiserFrames,
        multi,
        shield,
        speed,
        life,
      };
      ready = true;
      window.__ready = true;
      if (mode === "boot") mode = "title";
      publish(true);
      if (pendingStart) {
        pendingStart = false;
        beginRun();
      }
    } catch (err) {
      error = err instanceof Error ? err.message : "Art failed to load";
      ready = false;
      publish(true);
    }
  }

  function start() {
    audio.unlock();
    if (!ready) {
      pendingStart = true;
      return;
    }
    if (pendingLog) submitScore(save.callsign);
    beginRun();
  }

  function pause() {
    if (mode !== "play") return;
    mode = "pause";
    realKeys.clear();
    mouse.down = false;
    stickX = 0;
    stickY = 0;
    aimOn = false;
    publish(true);
  }

  function resume() {
    if (mode !== "pause") return;
    audio.unlock();
    mode = "play";
    publish(true);
  }

  function title() {
    if (pendingLog) submitScore(save.callsign);
    mode = "title";
    audio.stopBed();
    downed = 0;
    clearPools();
    publish(true);
  }

  function restart() {
    if (pendingLog) submitScore(save.callsign);
    audio.unlock();
    beginRun();
  }

  function submitScore(name: string) {
    if (!pendingLog) return;
    const row = { name: sanitizeName(name), score, wave };
    save = insertScore(save, row);
    pendingLog = false;
    writeSave(save);
    publish(true);
  }

  function toggleMute() {
    save = { ...save, mute: !save.mute };
    audio.setMuted(save.mute);
    writeSave(save);
    publish(true);
  }

  function toggleShake() {
    save = { ...save, shake: !save.shake };
    writeSave(save);
    publish(true);
  }

  window.__controlsTest = {
    getYaw: () => player.aim,
    getSpeed: () => Math.hypot(player.vx, player.vy),
    getX: () => player.x,
    getY: () => player.y,
    getShots: () => shots,
    getMode: () => mode,
    setSteer: (v: number) => {
      qaSteer = v;
    },
    setKeys: (codes: string[]) => {
      qaKeys = new Set(codes);
    },
  };

  const ro = new ResizeObserver(() => resize());
  ro.observe(canvas);
  resize();
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  stage.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  document.addEventListener("visibilitychange", onVis);
  void loadAssets();
  raf = requestAnimationFrame(frame);

  return {
    unlock: () => audio.unlock(),
    start,
    pause,
    resume,
    restart,
    title,
    submitScore,
    toggleMute,
    toggleShake,
    setMove: (x, y) => {
      stickX = x;
      stickY = y;
    },
    setAim: (x, y, on) => {
      aimX = x;
      aimY = y;
      aimOn = on;
    },
    toWorld,
    destroy: () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      stage.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("visibilitychange", onVis);
      audio.close();
      delete window.__controlsTest;
    },
  };
}
