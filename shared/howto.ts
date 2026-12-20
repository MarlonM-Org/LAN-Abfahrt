import type { MiniKind } from './types';
import { MINI_HOWTO, MINI_INFO, type HowToControl, type HowToKind } from './games';
import { BALANCE_KINDS } from './balance';

/**
 * Regelkarte als Bild („Text-Diät“): Aus den Steuer-Zeilen in `MINI_HOWTO` und der Haltung aus `MINI_INFO` wird ein
 * Bauplan für eine Handy-Silhouette mit den echten Bedienelementen des Spiels (`howToPlan`) – Stick links, Knöpfe
 * rechts (quer) bzw. Knopfreihen unten (hochkant), Tastatur, Liste, Malfläche … Balance-Board-Spiele zeigen statt des
 * Handys das Board von oben.
 *
 * `drawHowTo` zeichnet den Bauplan zu einem Zeitpunkt in einen Canvas (Welt-Pixel, ohne DOM-Abhängigkeit) – TV
 * (IntroScene/WarmupScene über eine CanvasTexture) und Handy (screens/intro.ts) nutzen dieselbe Zeichnung. Jede
 * Steuer-Zeile ist ein Schritt von `HOWTO_STEP_MS`: Der Daumen geht zum passenden Element und zeigt die Geste
 * (Stick kreist, Knopf blinkt/wird gehalten, Handy schwingt/wackelt, Finger wischt/tippt/schreibt/malt); die Zeile
 * daneben leuchtet mit (`howToStep`).
 *
 * Neue Spiele brauchen nichts weiter als ihren `MINI_HOWTO`-Eintrag: Die Art jeder Zeile wird aus Icon + Text
 * abgeleitet (`controlKind`), Knöpfe aus „KNOPF: …“ bzw. „A / B: …“ (`controlKeys`). Nur wo das danebenliegt, setzt
 * der Eintrag `kind` bzw. `keys`. Den Stick links zeigt auch `stick: true` ohne eigene Zeile – er kreist dann die ganze
 * Zeit mit (Text-Diät 2: „Stick: laufen“ muss niemand lesen).
 */

/** Längen-Grenzen der Regelkarte (`npm run check:texte`): Ziel ein Blick, höchstens 2 Stichpunkte */
export const HOWTO_GOAL_MAX = 50;
export const HOWTO_CTRL_MAX = 32;
export const HOWTO_CTRL_COUNT = 2;
/** Dauer eines Animations-Schritts (eine Steuer-Zeile) */
export const HOWTO_STEP_MS = 2200;

export type HowToDir = 'up' | 'down' | 'side' | 'free' | 'center' | 'jump';

export interface HowToStep {
  kind: HowToKind;
  icon: string;
  text: string;
  /** Knöpfe dieses Schritts (bei `button`/`hold`) */
  keys: string[];
  dir: HowToDir;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PadKey extends Rect {
  label: string;
  icon: string;
  step: number;
  /** Nummer innerhalb des Schritts (bei „A / B“ wechselt der Daumen) */
  n: number;
  hold: boolean;
}

export interface HowToPlan {
  kind: MiniKind;
  device: 'phone' | 'board';
  land: boolean;
  steps: HowToStep[];
  /** Größe der Zeichenfläche in Welt-Pixeln */
  w: number;
  h: number;
  // ---- Geometrie (intern, von howToPlan berechnet)
  body: Rect;
  screen: Rect;
  /** Fläche für Schritt-Inhalte (Tastatur, Liste, Icon …) */
  content: Rect;
  keys: PadKey[];
  /** Stick-Mitte + Radius (null = kein Stick); `step` -1 = Stick ohne eigene Zeile (`HowTo.stick`) */
  stick: { x: number; y: number; r: number; step: number } | null;
  /** Ruheplatz des (rechten) Daumens */
  rest: { x: number; y: number };
}

// ------------------------------------------------------------------ Ableitung aus Icon + Text

const plain = (s: string) => s.replace(/\uFE0F/g, '');

const ICON_KIND: Record<string, HowToKind> = Object.fromEntries(
  (
    [
      ['🕹️', 'stick'],
      ['📳', 'shake'],
      ['📱', 'tilt'],
      ['✍️', 'type'],
      ['⌨️', 'type'],
      ['🔢', 'type'],
      ['🗳️', 'vote'],
      ['✏️', 'draw'],
      ['🖍️', 'draw'],
      ['🎨', 'draw'],
      ['📺', 'tv'],
      ['🗣️', 'say'],
      ['📣', 'say'],
      ['🎙️', 'say'],
      ['🤫', 'secret'],
      ['🃏', 'secret'],
    ] as [string, HowToKind][]
  ).map(([k, v]) => [plain(k), v]),
);

/** Ein Knopf-Name: GROSS geschrieben (auch mit Leerzeichen/!) oder ein Pfeil-Symbol */
const KEY_RE = /^(?:[A-ZÄÖÜ][A-ZÄÖÜß!? ]*[A-ZÄÖÜ!?]|[◀▶▲▼⟳])$/;

/** Knopf-Beschriftungen einer Zeile: „BOMBE: …“ → BOMBE, „LINKS / RECHTS: …“ → LINKS, RECHTS */
export function controlKeys(c: HowToControl): string[] {
  if (c.keys) return c.keys;
  const i = c.text.indexOf(':');
  if (i <= 0) return [];
  const parts = c.text
    .slice(0, i)
    .split('/')
    .map((p) => plain(p).trim());
  return parts.every((p) => KEY_RE.test(p) && p !== 'TV' && p !== 'VIP') ? parts : [];
}

/** Art des Bedienelements: `kind` aus dem Eintrag, sonst Knöpfe vor dem Doppelpunkt, sonst Icon, sonst Stichworte */
export function controlKind(c: HowToControl): HowToKind {
  if (c.kind) return c.kind;
  if (controlKeys(c).length) return /\bhalten\b/i.test(c.text) ? 'hold' : 'button';
  const byIcon = ICON_KIND[plain(c.icon)];
  if (byIcon) return byIcon;
  const t = c.text.toLowerCase();
  if (/wisch|zieh/.test(t)) return 'swipe';
  if (/schüttel/.test(t)) return 'shake';
  if (/schwing|pendel|kipp|richten|sensor/.test(t)) return 'tilt';
  if (/\bstick\b/.test(t)) return 'stick';
  if (/schreib|eintipp|beantwort/.test(t)) return 'type';
  if (/\bmal(en|t)\b/.test(t)) return 'draw';
  if (/wähl|stimm/.test(t)) return 'vote';
  if (/tipp|drück/.test(t)) return 'tap';
  return 'info';
}

function controlDir(c: HowToControl, kind: HowToKind): HowToDir {
  const t = c.text.toLowerCase();
  if (kind === 'lean') {
    if (/spring/.test(t)) return 'jump';
    if (/mittig|mitte|ruhig/.test(t)) return 'center';
    // „Hinten = steigen, vorn = sinken“: die zuerst genannte Richtung zählt
    const vorn = t.search(/vorn/);
    const hinten = t.search(/hinten/);
    if (vorn >= 0 && (hinten < 0 || vorn < hinten)) return 'up';
    if (hinten >= 0) return 'down';
    return 'side';
  }
  if (/oben|hoch|schwung|wurf/.test(t)) return 'up';
  if (/unten|zurück/.test(t)) return 'down';
  if (/links|rechts/.test(t)) return 'side';
  return 'free';
}

/** Ziel-Piktogramme (2–3 Emojis) – ohne Eintrag: Spiel-Icon → 🏆 */
export const howToPicto = (kind: MiniKind): string[] => MINI_HOWTO[kind]?.picto ?? [MINI_INFO[kind]?.icon ?? '🎮', '🏆'];

/** Welcher Schritt (Index in `plan.steps`) zur Zeit `t` (ms) gezeigt wird */
export const howToStep = (plan: HowToPlan, t: number) => (plan.steps.length ? Math.floor(Math.max(0, t) / HOWTO_STEP_MS) % plan.steps.length : 0);

// ------------------------------------------------------------------ Bauplan

export function howToPlan(kind: MiniKind): HowToPlan {
  const info = MINI_INFO[kind];
  const how = MINI_HOWTO[kind];
  const board = (BALANCE_KINDS as readonly string[]).includes(kind);
  const land = !board && info?.orientation === 'landscape';
  const steps: HowToStep[] = (how?.controls ?? []).slice(0, HOWTO_CTRL_COUNT).map((c) => {
    const k: HowToKind = board ? 'lean' : controlKind(c);
    return { kind: k, icon: c.icon, text: c.text, keys: k === 'button' || k === 'hold' ? controlKeys(c) : [], dir: controlDir(c, k) };
  });
  const stickStep = steps.findIndex((s) => s.kind === 'stick');
  // Stick ohne eigene Zeile (`stick: true`): kreist immer, leuchtet nie als eigener Schritt (Schritt -1)
  const hasStick = !board && (stickStep >= 0 || !!how?.stick);
  // Knopf-Reihen: eine Reihe je Steuer-Zeile, „A / B“ nebeneinander
  const rows: { step: number; labels: string[]; hold: boolean; side: 'L' | 'R' }[] = [];
  // Quer: zwei Knöpfe nebeneinander nur, wenn beide Beschriftungen in die halbe Breite passen – sonst untereinander
  const sideBySide = (labels: string[]) => labels.length < 2 || labels.every((l) => [...l].length * 5 <= (76 - 4 * (labels.length - 1)) / labels.length - 1);
  const pushRight = (step: number, labels: string[], hold: boolean) => {
    if (!land || sideBySide(labels)) rows.push({ step, labels, hold, side: 'R' });
    else for (const l of labels) rows.push({ step, labels: [l], hold, side: 'R' });
  };
  steps.forEach((s, i) => {
    if (!s.keys.length) return;
    const hold = s.kind === 'hold';
    if (land && !hasStick) {
      // Quer ohne Stick: ◀ ▶ (Wackelturm) bzw. LINKS links, alles andere rechts (Kurven-Duell: RECHTS rechts)
      const left = s.keys.filter((k) => /^(◀|▶|LINKS)$/.test(k));
      const right = s.keys.filter((k) => !left.includes(k));
      if (left.length) rows.push({ step: i, labels: left, hold, side: 'L' });
      if (right.length) pushRight(i, right, hold);
    } else pushRight(i, s.keys, hold);
  });

  const keys: PadKey[] = [];
  const placeRows = (zone: Rect, list: typeof rows, rowH: number, gap: number) => {
    const total = list.length * rowH + (list.length - 1) * gap;
    let y = Math.round(zone.y + (zone.h - total) / 2);
    for (const r of list) {
      const n = r.labels.length;
      const w = (zone.w - (n - 1) * gap) / n;
      r.labels.forEach((label, j) => {
        const n0 = steps[r.step].keys.indexOf(label);
        keys.push({ label, icon: steps[r.step].icon, step: r.step, n: Math.max(0, n0), hold: r.hold, x: Math.round(zone.x + j * (w + gap)), y, w: Math.round(w), h: rowH });
      });
      y += rowH + gap;
    }
  };

  if (board) {
    const body = { x: 10, y: 16, w: 120, h: 52 };
    return { kind, device: 'board', land: false, steps, w: 140, h: 84, body, screen: body, content: body, keys, stick: null, rest: { x: 70, y: 90 } };
  }

  if (land) {
    const w = 176;
    const h = 84;
    const body = { x: 2, y: 2, w: 172, h: 80 };
    const screen = { x: 14, y: 7, w: 148, h: 70 };
    const hasL = hasStick || rows.some((r) => r.side === 'L');
    const hasR = rows.some((r) => r.side === 'R');
    // Rechts breiter, wenn zwei Knöpfe nebeneinander stehen (SCHLAG / SPEZIAL) – die Mitte zeigt dann nur wenig
    const rw = !hasR ? 0 : rows.some((r) => r.side === 'R' && r.labels.length > 1) ? 76 : 56;
    const L = { x: screen.x + 3, y: screen.y + 4, w: hasL ? 50 : 0, h: screen.h - 8 };
    const R = { x: screen.x + screen.w - 3 - rw, y: screen.y + 4, w: rw, h: screen.h - 8 };
    const midX = hasL ? L.x + L.w + 3 : screen.x + 3;
    const content = { x: midX, y: screen.y + 4, w: (hasR ? R.x - 3 : screen.x + screen.w - 3) - midX, h: screen.h - 8 };
    const rr = rows.filter((r) => r.side === 'R');
    const rl = rows.filter((r) => r.side === 'L');
    placeRows(R, rr, Math.min(24, Math.floor((R.h - (rr.length - 1) * 4) / Math.max(1, rr.length))), 4);
    placeRows(L, rl, Math.min(28, Math.floor((L.h - (rl.length - 1) * 4) / Math.max(1, rl.length))), 4);
    const stick = hasStick ? { x: L.x + L.w / 2, y: L.y + L.h * 0.55, r: 16, step: stickStep } : null;
    return { kind, device: 'phone', land, steps, w, h, body, screen, content, keys, stick, rest: { x: hasR ? R.x + R.w * 0.7 : screen.x + screen.w * 0.75, y: screen.y + screen.h + 10 } };
  }

  // Hochkant (auch „egal“): Inhalt oben, Knopf-Reihen unten
  const w = 96;
  const h = 92;
  const body = { x: 25, y: 2, w: 46, h: 88 };
  const screen = { x: body.x + 3, y: body.y + 9, w: body.w - 6, h: body.h - 18 };
  const rowH = rows.length ? Math.max(12, Math.min(20, Math.floor((screen.h * 0.5 - (rows.length - 1) * 3) / rows.length))) : 0;
  const padH = rows.length ? rows.length * rowH + (rows.length - 1) * 3 + 6 : 0;
  const stickH = hasStick ? 30 : 0;
  const content = { x: screen.x + 3, y: screen.y + 3, w: screen.w - 6, h: screen.h - 6 - padH - stickH };
  placeRows({ x: screen.x + 3, y: screen.y + screen.h - padH, w: screen.w - 6, h: padH - 3 }, rows, rowH, 3);
  const stick = hasStick ? { x: screen.x + screen.w / 2, y: content.y + content.h + stickH / 2, r: 12, step: stickStep } : null;
  return { kind, device: 'phone', land: false, steps, w, h, body, screen, content, keys, stick, rest: { x: screen.x + screen.w * 0.72, y: screen.y + screen.h + 12 } };
}

// ------------------------------------------------------------------ Zeichnen

const C = {
  body: '#2a2d36',
  bodyHi: '#454b59',
  outline: '#14151a',
  screen: '#f3e3b8',
  screenEdge: '#c9a96e',
  ink: '#3d2414',
  soft: '#9a7a52',
  key: '#d98b3a',
  keyDark: '#9c5a1f',
  keyHi: '#f2b06a',
  keyText: '#fff4d6',
  gold: '#ffd25e',
  green: '#4caf50',
  skin: '#f1c19a',
  skinShade: '#d39a70',
  skinLine: '#6b3f25',
  nail: '#fde6d4',
};
const PIXEL_FONT = '"Press Start 2P", monospace';
const EMOJI_FONT = '"Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';

type Ctx = CanvasRenderingContext2D;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const q = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + q, y);
  ctx.lineTo(x + w - q, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + q);
  ctx.lineTo(x + w, y + h - q);
  ctx.quadraticCurveTo(x + w, y + h, x + w - q, y + h);
  ctx.lineTo(x + q, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - q);
  ctx.lineTo(x, y + q);
  ctx.quadraticCurveTo(x, y, x + q, y);
  ctx.closePath();
}

function emoji(ctx: Ctx, e: string, x: number, y: number, size: number, alpha = 1) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = `${Math.round(size)}px ${EMOJI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = C.ink;
  ctx.fillText(e, x, y + size * 0.06);
  ctx.restore();
}

/** Beschriftung in der Pixelschrift; false, wenn sie selbst in 5 px nicht passt. Pfeile (ein Zeichen) groß. */
function label(ctx: Ctx, text: string, x: number, y: number, maxW: number, maxH: number, color: string): boolean {
  if ([...text].length === 1 && !/[A-Z0-9]/.test(text)) {
    const size = Math.max(6, Math.min(maxH - 2, maxW - 2, 13));
    ctx.font = `${size}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, Math.round(x), Math.round(y) + 0.5);
    return true;
  }
  for (const size of [7, 6, 5]) {
    if (text.length * size > maxW || size > maxH) continue;
    ctx.font = `${size}px ${PIXEL_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, Math.round(x), Math.round(y) + 0.5);
    return true;
  }
  return false;
}

/** Zeigefinger/Daumen: Spitze bei (x, y), `ang` = Richtung von der Spitze zur Hand (Radiant), `press` 0..1 */
function finger(ctx: Ctx, x: number, y: number, ang: number, press: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang - Math.PI / 2);
  const s = 1 - press * 0.12;
  ctx.scale(s, s);
  ctx.globalAlpha *= 0.96;
  rr(ctx, -6.5, -6.5, 13, 60, 6.5);
  ctx.fillStyle = C.skinLine;
  ctx.fill();
  rr(ctx, -5.5, -5.5, 11, 58, 5.5);
  ctx.fillStyle = C.skin;
  ctx.fill();
  ctx.fillStyle = C.skinShade;
  ctx.fillRect(2, 1, 3.5, 50);
  // Gelenk-Falte + Nagel
  ctx.fillStyle = C.skinShade;
  ctx.fillRect(-4, 13, 8, 1);
  rr(ctx, -3.5, -4, 7, 7, 2.5);
  ctx.fillStyle = C.nail;
  ctx.fill();
  ctx.restore();
}

function ripple(ctx: Ctx, x: number, y: number, k: number) {
  if (k <= 0 || k >= 1) return;
  ctx.save();
  ctx.strokeStyle = C.gold;
  ctx.globalAlpha *= 1 - k;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, 3 + k * 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** Ein Ablauf-Fenster innerhalb des Schritts: 0 vorher, 1 währenddessen */
const win = (u: number, a: number, b: number) => (u >= a && u <= b ? 1 : 0);

interface Touch {
  x: number;
  y: number;
  press: number;
  ripple?: number;
}

/**
 * Bauplan zur Zeit `t` (ms seit Start) in `ctx` zeichnen – in Welt-Pixeln (0..plan.w × 0..plan.h); der Aufrufer
 * skaliert den Kontext vorher passend (TV: Render-Auflösung, Handy: CSS-Größe × devicePixelRatio).
 */
export function drawHowTo(ctx: Ctx, plan: HowToPlan, t: number) {
  ctx.clearRect(0, 0, plan.w, plan.h);
  if (plan.device === 'board') return drawBoard(ctx, plan, t);
  const s = howToStep(plan, t);
  const step = plan.steps[s];
  const u = (Math.max(0, t) % HOWTO_STEP_MS) / HOWTO_STEP_MS;
  const { body, screen } = plan;

  ctx.save();
  // Ganzes Handy bewegt sich: schwingen/kippen (um die Unterkante) bzw. schütteln
  if (step?.kind === 'tilt') {
    const a = Math.sin(u * Math.PI * 3) * (plan.land ? 0.14 : 0.28) * ease(u / 0.15) * ease((1 - u) / 0.15);
    ctx.translate(body.x + body.w / 2, body.y + body.h);
    ctx.rotate(a);
    ctx.translate(-(body.x + body.w / 2), -(body.y + body.h));
  } else if (step?.kind === 'shake') {
    ctx.translate(Math.round(Math.sin(u * Math.PI * 22) * 3 * win(u, 0.1, 0.85)), 0);
  }

  // Gehäuse + Bildschirm
  rr(ctx, body.x, body.y, body.w, body.h, plan.land ? 11 : 8);
  ctx.fillStyle = C.outline;
  ctx.fill();
  rr(ctx, body.x + 1.5, body.y + 1.5, body.w - 3, body.h - 3, plan.land ? 10 : 7);
  ctx.fillStyle = C.body;
  ctx.fill();
  ctx.fillStyle = C.bodyHi;
  if (plan.land) ctx.fillRect(body.x + 4, body.y + body.h / 2 - 8, 2, 16);
  else ctx.fillRect(body.x + body.w / 2 - 7, body.y + 4, 14, 2);
  rr(ctx, screen.x, screen.y, screen.w, screen.h, 2);
  ctx.fillStyle = C.screen;
  ctx.fill();
  ctx.strokeStyle = C.screenEdge;
  ctx.lineWidth = 1;
  ctx.stroke();

  const blink = 0.5 + 0.5 * Math.sin(t / 140);
  const touches: { at: Touch; ang: number }[] = [];
  const rightAng = plan.land ? 0.62 * Math.PI / 2 + Math.PI * 0.1 : Math.PI * 0.42;
  const leftAng = Math.PI - 0.62 * Math.PI / 2 - Math.PI * 0.1;

  // Stick: kreist immer (linker Daumen), leuchtet in seinem Schritt
  const st = plan.stick;
  if (st) {
    const a = t / 260;
    const kx = st.x + Math.cos(a) * st.r * 0.55;
    const ky = st.y + Math.sin(a) * st.r * 0.55;
    ctx.beginPath();
    ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(160, 120, 70, 0.22)';
    ctx.fill();
    ctx.lineWidth = s === st.step ? 2 : 1.5;
    ctx.strokeStyle = s === st.step ? (blink > 0.5 ? C.gold : '#e0a83a') : '#a27a45';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(kx, ky, st.r * 0.45, 0, Math.PI * 2);
    ctx.fillStyle = '#b9894f';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#7a5530';
    ctx.stroke();
    touches.push({ at: { x: kx, y: ky + 1, press: 1 }, ang: plan.land ? leftAng : Math.PI * 0.5 });
  }

  // Knöpfe: im eigenen Schritt antippen (zweimal) bzw. halten (Balken füllt sich); „A / B“ abwechselnd
  let keyTouch: Touch | null = null;
  for (const k of plan.keys) {
    const mine = k.step === s && !!step;
    const multi = mine ? step.keys.length : 1;
    const turn = mine && Math.min(multi - 1, Math.floor(u * multi)) === k.n;
    const lu = multi > 1 ? (u * multi) % 1 : u;
    const press = turn ? (k.hold ? win(lu, 0.25, 0.85) : Math.max(win(lu, 0.3, 0.42), win(lu, 0.58, 0.7))) : 0;
    const dy = press ? 1 : 0;
    rr(ctx, k.x, k.y + 1, k.w, k.h, 3);
    ctx.fillStyle = C.keyDark;
    ctx.fill();
    rr(ctx, k.x, k.y + dy, k.w, k.h - 1, 3);
    ctx.fillStyle = press ? C.keyDark : turn ? C.keyHi : C.key;
    ctx.fill();
    if (k.hold && turn && press) {
      const fill = clamp01((lu - 0.25) / 0.6);
      ctx.fillStyle = 'rgba(255, 210, 94, 0.75)';
      ctx.fillRect(k.x + 2, k.y + dy + (k.h - 3) * (1 - fill) + 1, k.w - 4, (k.h - 3) * fill);
    }
    if (mine) {
      rr(ctx, k.x - 1, k.y - 1 + dy, k.w + 2, k.h + 1, 4);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = blink > 0.4 ? C.gold : C.keyHi;
      ctx.stroke();
    }
    const cx = k.x + k.w / 2;
    const cy = k.y + dy + (k.h - 1) / 2;
    if (!label(ctx, k.label, cx, cy, k.w - 1, k.h - 4, C.keyText)) {
      const arrow = k.label === 'LINKS' ? '◀' : k.label === 'RECHTS' ? '▶' : '';
      if (arrow) label(ctx, arrow, cx, cy, k.w, k.h, C.keyText);
      else emoji(ctx, k.icon, cx, cy, Math.min(k.h - 4, k.w - 4, 12));
    }
    if (turn) keyTouch = { x: cx + 2, y: cy + Math.min(5, k.h * 0.25), press, ripple: k.hold ? undefined : (lu - 0.3) / 0.3 };
  }

  // Inhalt des Schritts (Liste, Tastatur, Malfläche, Icon …)
  const ct = plan.content;
  let contentTouch: Touch | null = null;
  if (ct.w > 8 && ct.h > 8) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(ct.x, ct.y, ct.w, ct.h);
    ctx.clip();
    contentTouch = drawContent(ctx, plan, step, s, u, t, ct);
    ctx.restore();
  }

  // Finger: Knopf/Inhalt des Schritts, sonst Ruheplatz (halb unterm Rand)
  const target = keyTouch ?? contentTouch;
  const ang = target && plan.land && target.x < screen.x + screen.w * 0.4 && !st ? leftAng : rightAng;
  if (target) {
    const k = ease(u / 0.16);
    const x = lerp(plan.rest.x, target.x, k);
    const y = lerp(plan.rest.y, target.y, k);
    touches.push({ at: { ...target, x, y, press: k >= 1 ? target.press : 0 }, ang });
  } else touches.push({ at: { x: plan.rest.x, y: plan.rest.y, press: 0 }, ang: rightAng });

  for (const { at, ang: a } of touches) {
    if (at.ripple !== undefined) ripple(ctx, at.x, at.y, at.ripple);
    finger(ctx, at.x, at.y, a, at.press);
  }
  ctx.restore();

  // Bewegungslinien neben dem Handy (schwingen/schütteln)
  if (step?.kind === 'tilt' || step?.kind === 'shake') {
    ctx.save();
    ctx.strokeStyle = C.soft;
    ctx.globalAlpha = 0.5 + 0.5 * Math.abs(Math.sin(u * Math.PI * 3));
    ctx.lineWidth = 1.5;
    const y0 = body.y + body.h * 0.3;
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? body.x - 5 : body.x + body.w + 5;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        if (step.kind === 'tilt') ctx.arc(body.x + body.w / 2, body.y + body.h, body.h * (0.8 + i * 0.08), side < 0 ? Math.PI * 1.32 : Math.PI * 1.58, side < 0 ? Math.PI * 1.42 : Math.PI * 1.68);
        else {
          ctx.moveTo(x0, y0 + i * 6);
          ctx.lineTo(x0 + side * 5, y0 + i * 6);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

/** Inhalt eines Schritts in der Inhaltsfläche; liefert, wo der Finger hin soll */
function drawContent(ctx: Ctx, plan: HowToPlan, step: HowToStep | undefined, s: number, u: number, t: number, r: Rect): Touch | null {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const small = Math.min(r.w, r.h);
  const kind = step?.kind ?? 'info';
  const gameIcon = MINI_INFO[plan.kind]?.icon ?? '🎮';
  switch (kind) {
    case 'stick':
    case 'button':
    case 'hold':
      if (kind === 'hold' && !step?.keys.length) {
        // Halten ohne Knopf (Korken, lange Noten): Kreis füllt sich
        const rad = Math.max(6, small * 0.3);
        const p = win(u, 0.2, 0.85);
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fillStyle = '#e8d3a0';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = C.soft;
        ctx.stroke();
        if (p) {
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, rad - 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp01((u - 0.2) / 0.6));
          ctx.closePath();
          ctx.fillStyle = 'rgba(255, 210, 94, 0.85)';
          ctx.fill();
        }
        emoji(ctx, step?.icon ?? gameIcon, cx, cy, Math.min(12, rad * 1.2), 0.9);
        return { x: cx + 2, y: cy + 3, press: p };
      }
      // Gamepad-Schritt: Inhalt zeigt nur das Spiel
      emoji(ctx, gameIcon, cx, cy, Math.min(18, small * 0.55), 0.35);
      return null;
    case 'tap': {
      // 2×2 Kacheln, eine wird angetippt
      const g = 3;
      const tw = (r.w - g * 3) / 2;
      const th = Math.min(tw, (r.h - g * 3) / 2);
      const oy = r.y + (r.h - (th * 2 + g)) / 2;
      const hit = (s + 1) % 4;
      const press = win(u, 0.32, 0.5);
      for (let i = 0; i < 4; i++) {
        const x = r.x + g + (i % 2) * (tw + g);
        const y = oy + Math.floor(i / 2) * (th + g);
        rr(ctx, x, y, tw, th, 2);
        ctx.fillStyle = i === hit && u > 0.32 && u < 0.92 ? C.gold : '#e2cc96';
        ctx.fill();
        ctx.strokeStyle = C.screenEdge;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      if (step) emoji(ctx, step.icon, r.x + g + ((hit % 2) * (tw + g)) + tw / 2, oy + Math.floor(hit / 2) * (th + g) + th / 2, Math.min(10, th * 0.6), u > 0.32 ? 1 : 0.5);
      const hx = r.x + g + (hit % 2) * (tw + g) + tw / 2;
      const hy = oy + Math.floor(hit / 2) * (th + g) + th / 2;
      return { x: hx + 1, y: hy + 3, press, ripple: (u - 0.32) / 0.3 };
    }
    case 'vote': {
      // Drei Zeilen (Avatar + Balken), die mittlere wird gewählt → grün mit Haken
      const n = 3;
      const g = 3;
      const rh = Math.min(12, (r.h - g * (n + 1)) / n);
      const oy = cy - (rh * n + g * (n - 1)) / 2;
      const chosen = u > 0.45;
      const cols = ['#e05a4a', '#3f86d9', '#58b05a'];
      for (let i = 0; i < n; i++) {
        const y = oy + i * (rh + g);
        const on = chosen && i === 1;
        rr(ctx, r.x + 2, y, r.w - 4, rh, 2);
        ctx.fillStyle = on ? '#9fdc8a' : '#e2cc96';
        ctx.fill();
        ctx.strokeStyle = on ? '#2f7d32' : C.screenEdge;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(r.x + 2 + rh / 2 + 1, y + rh / 2, rh * 0.32, 0, Math.PI * 2);
        ctx.fillStyle = cols[i];
        ctx.fill();
        ctx.fillStyle = on ? '#2f7d32' : C.soft;
        ctx.fillRect(r.x + rh + 4, y + rh / 2 - 1, Math.max(4, (r.w - rh - 10) * (0.8 - i * 0.15)), 2);
        if (on) label(ctx, '✓', r.x + r.w - 7, y + rh / 2, 8, rh, '#2f7d32');
      }
      return { x: cx + 4, y: oy + rh + g + rh / 2 + 3, press: win(u, 0.35, 0.5), ripple: (u - 0.35) / 0.3 };
    }
    case 'type': {
      // Eingabefeld oben, Tastatur unten – der Finger tippt Taste für Taste
      const fh = Math.min(10, r.h * 0.22);
      rr(ctx, r.x + 2, r.y + 2, r.w - 4, fh, 2);
      ctx.fillStyle = '#fffaf0';
      ctx.fill();
      ctx.strokeStyle = C.screenEdge;
      ctx.lineWidth = 1;
      ctx.stroke();
      const typed = Math.floor(clamp01((u - 0.12) / 0.75) * 8);
      ctx.fillStyle = C.ink;
      const cw = Math.max(2, Math.min(4, (r.w - 12) / 9));
      for (let i = 0; i < typed; i++) ctx.fillRect(r.x + 5 + i * cw, r.y + 2 + fh / 2 - 1.5, cw - 1, 3);
      if (Math.floor(t / 300) % 2) ctx.fillRect(r.x + 5 + typed * cw, r.y + 4, 1, fh - 4);
      const cols = 6;
      const rowsN = 3;
      const kg = 1.5;
      const ky0 = r.y + fh + 6;
      const kh = Math.min(9, (r.y + r.h - 2 - ky0 - kg * (rowsN - 1)) / rowsN);
      const kw = (r.w - 4 - kg * (cols - 1)) / cols;
      const order = [8, 3, 13, 1, 10, 15, 4, 9];
      const beat = Math.min(order.length - 1, Math.floor(clamp01((u - 0.12) / 0.75) * order.length));
      const active = u > 0.12 && u < 0.87 ? order[beat] : -1;
      for (let i = 0; i < cols * rowsN; i++) {
        const x = r.x + 2 + (i % cols) * (kw + kg);
        const y = ky0 + Math.floor(i / cols) * (kh + kg);
        rr(ctx, x, y, kw, kh, 1.5);
        ctx.fillStyle = i === active ? C.gold : '#fffaf0';
        ctx.fill();
        ctx.strokeStyle = '#d2b98a';
        ctx.stroke();
      }
      if (active < 0) return { x: cx, y: ky0 + kh * 2, press: 0 };
      const ax = r.x + 2 + (active % cols) * (kw + kg) + kw / 2;
      const ay = ky0 + Math.floor(active / cols) * (kh + kg) + kh / 2;
      const local = (clamp01((u - 0.12) / 0.75) * order.length) % 1;
      return { x: ax + 1, y: ay + 3, press: local < 0.5 ? 1 : 0 };
    }
    case 'draw': {
      // Malfläche: eine Schlangenlinie entsteht unter dem Finger
      rr(ctx, r.x + 2, r.y + 2, r.w - 4, r.h - 4, 2);
      ctx.fillStyle = '#fffdf6';
      ctx.fill();
      ctx.strokeStyle = C.screenEdge;
      ctx.lineWidth = 1;
      ctx.stroke();
      const p = clamp01((u - 0.15) / 0.7);
      const pt = (v: number) => ({ x: r.x + r.w * (0.18 + 0.64 * v), y: cy + Math.sin(v * Math.PI * 3) * r.h * 0.22 - (v - 0.5) * r.h * 0.12 });
      ctx.strokeStyle = '#d0402f';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i <= 30; i++) {
        const v = (i / 30) * p;
        const q = pt(v);
        if (i === 0) ctx.moveTo(q.x, q.y);
        else ctx.lineTo(q.x, q.y);
      }
      if (p > 0) ctx.stroke();
      const end = pt(p);
      return { x: end.x + 1, y: end.y + 2, press: u > 0.15 && u < 0.85 ? 1 : 0 };
    }
    case 'slider': {
      // Schieber: Knopf wandert hin und her
      ctx.fillStyle = '#d2b98a';
      ctx.fillRect(r.x + 4, cy - 2, r.w - 8, 4);
      const grad = ['#e05a4a', '#f0c04a', '#58b05a'];
      grad.forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.fillRect(r.x + 4 + ((r.w - 8) / 3) * i, cy - 1, (r.w - 8) / 3, 2);
      });
      const kx = cx + Math.sin(u * Math.PI * 2) * (r.w / 2 - 8);
      rr(ctx, kx - 3, cy - 7, 6, 14, 2);
      ctx.fillStyle = C.key;
      ctx.fill();
      ctx.strokeStyle = C.keyDark;
      ctx.stroke();
      if (step) emoji(ctx, step.icon, cx, r.y + Math.min(10, r.h * 0.2), Math.min(10, small * 0.3), 0.8);
      return { x: kx + 1, y: cy + 4, press: 1 };
    }
    case 'swipe': {
      const d = step?.dir ?? 'up';
      const p = ease((u - 0.18) / 0.5);
      const path =
        d === 'up'
          ? [{ x: cx, y: r.y + r.h * 0.82 }, { x: cx, y: r.y + r.h * 0.2 }]
          : d === 'down'
            ? [{ x: cx, y: r.y + r.h * 0.2 }, { x: cx, y: r.y + r.h * 0.82 }]
            : d === 'side'
              ? [{ x: r.x + r.w * 0.2, y: cy }, { x: r.x + r.w * 0.8, y: cy }]
              : [{ x: r.x + r.w * 0.22, y: r.y + r.h * 0.7 }, { x: r.x + r.w * 0.5, y: r.y + r.h * 0.25 }, { x: r.x + r.w * 0.78, y: r.y + r.h * 0.65 }];
      if (d === 'free') for (const q of path) emoji(ctx, '⭐', q.x, q.y, Math.min(9, small * 0.25), 0.85);
      // Pfad-Länge → Fingerposition
      const segs = path.slice(1).map((q, i) => Math.hypot(q.x - path[i].x, q.y - path[i].y));
      const total = segs.reduce((a, b) => a + b, 0);
      const at = (k: number) => {
        let rest = k * total;
        for (let i = 0; i < segs.length; i++) {
          if (rest <= segs[i] || i === segs.length - 1) {
            const f = segs[i] ? Math.min(1, rest / segs[i]) : 0;
            return { x: lerp(path[i].x, path[i + 1].x, f), y: lerp(path[i].y, path[i + 1].y, f) };
          }
          rest -= segs[i];
        }
        return path[path.length - 1];
      };
      // Leiser Pfeil als Vorgabe, darüber die Spur des Fingers
      ctx.save();
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = C.soft;
      ctx.lineWidth = 1;
      ctx.beginPath();
      path.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
      ctx.stroke();
      ctx.restore();
      const last = path[path.length - 1];
      const prev = path[path.length - 2];
      const ang = Math.atan2(last.y - prev.y, last.x - prev.x);
      ctx.fillStyle = C.soft;
      ctx.beginPath();
      ctx.moveTo(last.x + Math.cos(ang) * 4, last.y + Math.sin(ang) * 4);
      ctx.lineTo(last.x + Math.cos(ang + 2.4) * 4, last.y + Math.sin(ang + 2.4) * 4);
      ctx.lineTo(last.x + Math.cos(ang - 2.4) * 4, last.y + Math.sin(ang - 2.4) * 4);
      ctx.fill();
      if (p > 0) {
        ctx.strokeStyle = 'rgba(255, 210, 94, 0.9)';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i <= 20; i++) {
          const q = at(Math.max(0, p - 0.35) + (p - Math.max(0, p - 0.35)) * (i / 20));
          if (i === 0) ctx.moveTo(q.x, q.y);
          else ctx.lineTo(q.x, q.y);
        }
        ctx.stroke();
      }
      const f = at(p);
      return { x: f.x + 1, y: f.y + 3, press: u > 0.12 && u < 0.72 ? 1 : 0 };
    }
    case 'secret': {
      // Verdeckte Karte – solange der Finger drauf ist, zeigt sie ihr Geheimnis
      const cw = Math.min(r.w * 0.6, r.h * 0.45);
      const ch = cw * 1.4;
      const open = win(u, 0.3, 0.8);
      rr(ctx, cx - cw / 2, cy - ch / 2, cw, ch, 2);
      ctx.fillStyle = open ? '#fffaf0' : '#8f2f2a';
      ctx.fill();
      ctx.strokeStyle = open ? C.screenEdge : '#5a1b18';
      ctx.lineWidth = 1;
      ctx.stroke();
      if (open) emoji(ctx, step?.icon === '🃏' ? '🤫' : (step?.icon ?? '🤫'), cx, cy, Math.min(12, cw * 0.7));
      else {
        ctx.strokeStyle = '#c4554b';
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.moveTo(cx - cw / 2 + 2, cy + i * 4 - 2);
          ctx.lineTo(cx + cw / 2 - 2, cy + i * 4 + 2);
          ctx.stroke();
        }
      }
      return { x: cx + 1, y: cy + ch * 0.32, press: open };
    }
    case 'tv': {
      // Kleiner Fernseher: dort steht’s
      const tw = Math.min(r.w * 0.8, r.h * 1.1);
      const th = tw * 0.62;
      const y0 = cy - th / 2 - 2;
      rr(ctx, cx - tw / 2, y0, tw, th, 2);
      ctx.fillStyle = '#2d1b12';
      ctx.fill();
      ctx.fillStyle = Math.floor(t / 400) % 2 ? '#3a5f8a' : '#4a76a8';
      ctx.fillRect(cx - tw / 2 + 2, y0 + 2, tw - 4, th - 4);
      ctx.fillStyle = '#2d1b12';
      ctx.fillRect(cx - 1, y0 + th, 2, 3);
      ctx.fillRect(cx - tw * 0.2, y0 + th + 3, tw * 0.4, 1.5);
      emoji(ctx, step && plain(step.icon) !== plain('📺') ? step.icon : gameIcon, cx, y0 + th / 2, Math.min(12, th * 0.6));
      return null;
    }
    case 'say': {
      // Sprechblase: laut sagen
      const bw = Math.min(r.w * 0.85, r.h * 1.2);
      const bh = bw * 0.6;
      const by = cy - bh / 2 - 2 + Math.sin(t / 180) * 1;
      rr(ctx, cx - bw / 2, by, bw, bh, 4);
      ctx.fillStyle = '#fffaf0';
      ctx.fill();
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - bw * 0.15, by + bh - 0.5);
      ctx.lineTo(cx - bw * 0.3, by + bh + 5);
      ctx.lineTo(cx, by + bh - 0.5);
      ctx.fillStyle = '#fffaf0';
      ctx.fill();
      emoji(ctx, step?.icon ?? '🗣️', cx, by + bh / 2, Math.min(12, bh * 0.65));
      return null;
    }
    default: {
      // tilt / shake / info: großes Icon (das Handy selbst bewegt sich)
      const bob = kind === 'info' ? Math.sin(t / 220) * 1.5 : 0;
      emoji(ctx, step?.icon ?? gameIcon, cx, cy + bob - (kind === 'tilt' ? 3 : 0), Math.min(20, small * 0.6));
      if (kind === 'tilt') return { x: cx + 2, y: r.y + r.h * 0.82, press: win(u, 0.12, 0.9) };
      return null;
    }
  }
}

/** Balance Board von oben: zwei Fußflächen, der rote Punkt zeigt, wohin man lehnt */
function drawBoard(ctx: Ctx, plan: HowToPlan, t: number) {
  const s = howToStep(plan, t);
  const step = plan.steps[s];
  const u = (Math.max(0, t) % HOWTO_STEP_MS) / HOWTO_STEP_MS;
  const b = plan.body;
  const jump = step?.dir === 'jump' && win(u, 0.35, 0.55);
  ctx.save();
  if (jump) ctx.translate(0, -2);
  rr(ctx, b.x, b.y, b.w, b.h, 14);
  ctx.fillStyle = '#6b6f7a';
  ctx.fill();
  rr(ctx, b.x + 1.5, b.y + 1.5, b.w - 3, b.h - 3, 13);
  ctx.fillStyle = '#eceef2';
  ctx.fill();
  for (const fx of [b.x + b.w * 0.27, b.x + b.w * 0.73]) {
    rr(ctx, fx - 16, b.y + 7, 32, b.h - 14, 8);
    ctx.fillStyle = '#c9ccd4';
    ctx.fill();
    // Fußabdruck
    rr(ctx, fx - 6, b.y + 11, 12, b.h - 22, 6);
    ctx.fillStyle = '#a9adb8';
    ctx.fill();
  }
  ctx.restore();
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const k = ease((u - 0.1) / 0.3) * (1 - ease((u - 0.8) / 0.18));
  let dx = 0;
  let dy = 0;
  const d = step?.dir ?? 'center';
  if (d === 'up') dy = -14 * k;
  else if (d === 'down') dy = 14 * k;
  else if (d === 'side') dx = Math.sin(u * Math.PI * 2) * 34;
  else if (d === 'center') {
    dx = Math.sin(t / 170) * 1.5;
    dy = Math.cos(t / 230) * 1.5;
  }
  // Richtungspfeil
  if (d === 'up' || d === 'down' || d === 'side') {
    ctx.save();
    ctx.strokeStyle = C.gold;
    ctx.fillStyle = C.gold;
    ctx.lineWidth = 3;
    // Pfeil vom Rand des Punkts nach außen (seitlich: beide Richtungen), Spitze als Dreieck
    const arrows = d === 'side' ? [0, Math.PI] : [d === 'up' ? -Math.PI / 2 : Math.PI / 2];
    for (const a of arrows) {
      const from = d === 'side' ? 40 : 20;
      const to = d === 'side' ? 52 : 30;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(cx + ux * from, cy + uy * from);
      ctx.lineTo(cx + ux * to, cy + uy * to);
      ctx.stroke();
      const tx = cx + ux * (to + 5);
      const ty = cy + uy * (to + 5);
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx - ux * 6 - uy * 5, ty - uy * 6 + ux * 5);
      ctx.lineTo(tx - ux * 6 + uy * 5, ty - uy * 6 - ux * 5);
      ctx.fill();
    }
    ctx.restore();
  }
  if (d === 'jump') {
    ctx.save();
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 2;
    ctx.globalAlpha = jump ? 1 : 0.35;
    for (const ox of [-30, 0, 30]) {
      ctx.beginPath();
      ctx.moveTo(cx + ox, b.y - 2);
      ctx.lineTo(cx + ox, b.y - 10);
      ctx.moveTo(cx + ox - 3, b.y - 7);
      ctx.lineTo(cx + ox, b.y - 10);
      ctx.lineTo(cx + ox + 3, b.y - 7);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(cx + dx, cy + dy - (jump ? 2 : 0), jump ? 6 : 4.5, 0, Math.PI * 2);
  ctx.fillStyle = '#d0402f';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#7a1f16';
  ctx.stroke();
  label(ctx, 'VORN', cx, b.y + 5, 40, 6, '#8a8e99');
}
