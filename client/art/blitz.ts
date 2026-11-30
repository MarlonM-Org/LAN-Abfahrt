/**
 * Blitz-Chaos: Pixel-Art der Mikrospiele (120 × 160, hochkant) und der TV-Kulisse „Blitz-Labor“.
 *
 * `drawMicro()` zeichnet ein Mikrospiel zu einem Zeitpunkt in einen Canvas – das Handy mit der eigenen Eingabe
 * (plus Finger, Wischspuren, Neigung), der TV-Bildschirm mit der Vorführ-Eingabe des Lösungs-Fingers bzw. ganz
 * ohne Eingabe (Rätsel). Alles prozedural mit fillRect, Kontur per „eine Nummer größer in Dunkel“, damit es zum
 * übrigen Pixel-Look passt. Zustände (welche Birne an ist, wo die Kugel liegt …) kommen aus denselben
 * Simulationen, mit denen der Server wertet (`shared/blitz.ts`).
 */
import {
  BLITZ_FARBEN,
  BLITZ_H,
  BLITZ_W,
  BZ,
  type BlitzInput,
  type BlitzInputMap,
  type BlitzMicro,
  type BlitzParamMap,
  type BlitzStroke,
  type BlitzVerdict,
  ballonLevel,
  basketAt,
  birnenLit,
  duckX,
  eggLand,
  fangenRun,
  flascheSum,
  fliegeShoo,
  flyPos,
  gridCell,
  kugelSim,
  kurbelAngle,
  putzenClean,
  sockenRun,
  toastBraun,
} from '../../shared/blitz';
import { Pix, rng, shade } from './pix';

type G = CanvasRenderingContext2D;

export const BZ_OUT = '#1a1026';
const FONT = '"Press Start 2P", monospace';

// ------------------------------------------------------------------ Mal-Helfer (ganze Pixel)

function R(g: G, x: number, y: number, w: number, h: number, c: string) {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** Gefüllte Ellipse zeilenweise (pixelig, keine Kantenglättung) */
function ell(g: G, cx: number, cy: number, rx: number, ry: number, c: string) {
  if (rx <= 0 || ry <= 0) return;
  g.fillStyle = c;
  const y0 = Math.floor(cy - ry);
  const y1 = Math.ceil(cy + ry);
  for (let y = y0; y <= y1; y++) {
    const dy = (y + 0.5 - cy) / ry;
    if (Math.abs(dy) > 1) continue;
    const w = rx * Math.sqrt(1 - dy * dy);
    const xa = Math.round(cx - w);
    const xb = Math.round(cx + w);
    if (xb > xa) g.fillRect(xa, y, xb - xa, 1);
  }
}
const disc = (g: G, cx: number, cy: number, r: number, c: string) => ell(g, cx, cy, r, r, c);
/** Scheibe mit Kontur */
function discO(g: G, cx: number, cy: number, r: number, c: string, o = BZ_OUT) {
  disc(g, cx, cy, r + 1, o);
  disc(g, cx, cy, r, c);
}
function ellO(g: G, cx: number, cy: number, rx: number, ry: number, c: string, o = BZ_OUT) {
  ell(g, cx, cy, rx + 1, ry + 1, o);
  ell(g, cx, cy, rx, ry, c);
}
/** Rechteck mit Kontur */
function boxO(g: G, x: number, y: number, w: number, h: number, c: string, o = BZ_OUT) {
  R(g, x - 1, y - 1, w + 2, h + 2, o);
  R(g, x, y, w, h, c);
}
function line(g: G, x1: number, y1: number, x2: number, y2: number, c: string, w = 1) {
  g.fillStyle = c;
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1))));
  for (let i = 0; i <= n; i++) {
    const x = x1 + ((x2 - x1) * i) / n;
    const y = y1 + ((y2 - y1) * i) / n;
    g.fillRect(Math.round(x - (w - 1) / 2), Math.round(y - (w - 1) / 2), w, w);
  }
}
function text(g: G, s: string, x: number, y: number, size: 8 | 16 = 8, c = '#fff4d6', align: CanvasTextAlign = 'center', shadow: string | null = BZ_OUT) {
  g.font = `${size}px ${FONT}`;
  g.textAlign = align;
  g.textBaseline = 'top';
  if (shadow) {
    g.fillStyle = shadow;
    g.fillText(s, Math.round(x) + 1, Math.round(y) + 1);
  }
  g.fillStyle = c;
  g.fillText(s, Math.round(x), Math.round(y));
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** 0 … 1 nach `ms` ab Zeitpunkt `at` (für kurze Animationen) */
const since = (t: number, at: number | null, ms: number) => (at === null || t < at ? -1 : Math.min(1, (t - at) / ms));

// ------------------------------------------------------------------ Gemeinsame Bausteine

/** Dicker Haken bzw. Kreuz (für gewählte Antworten) */
function mark(g: G, x: number, y: number, ok: boolean) {
  if (ok) {
    line(g, x - 7, y, x - 2, y + 5, BZ_OUT, 5);
    line(g, x - 2, y + 5, x + 8, y - 6, BZ_OUT, 5);
    line(g, x - 7, y, x - 2, y + 5, '#7ef08a', 3);
    line(g, x - 2, y + 5, x + 8, y - 6, '#7ef08a', 3);
  } else {
    line(g, x - 6, y - 6, x + 6, y + 6, BZ_OUT, 5);
    line(g, x + 6, y - 6, x - 6, y + 6, BZ_OUT, 5);
    line(g, x - 6, y - 6, x + 6, y + 6, '#ff6a5a', 3);
    line(g, x + 6, y - 6, x - 6, y + 6, '#ff6a5a', 3);
  }
}

/** Kleiner Stern/Funke */
function spark(g: G, x: number, y: number, s: number, c = '#fff1b0') {
  R(g, x - s, y, s * 2 + 1, 1, c);
  R(g, x, y - s, 1, s * 2 + 1, c);
  if (s >= 2) {
    R(g, x - 1, y - 1, 3, 3, c);
  }
}

/** Wischspuren (nur Handy): helle, kurze Linien */
function trails(g: G, list: BlitzStroke[] | undefined, t: number, c = 'rgba(255,255,255,0.75)') {
  if (!list) return;
  g.fillStyle = c;
  for (const s of list) {
    for (let i = 1; i < s.length; i++) {
      const age = t - s[i][2];
      if (age > 260 || age < 0) continue;
      const w = age < 120 ? 2 : 1;
      line(g, s[i - 1][0], s[i - 1][1], s[i][0], s[i][1], c, w);
    }
  }
}

export interface MicroLive {
  /** Finger auf dem Feld (Handy) */
  finger?: { x: number; y: number } | null;
  /** Wischspuren (Handy) */
  trails?: BlitzStroke[];
  /** Aktuelle Neigung (Kugel-Pfeil) */
  tilt?: [number, number] | null;
  /** Ohne Bewegungssensor: Hinweis aufs Reiben/Daumen */
  touch?: boolean;
  /** Ergebnis, falls schon entschieden (Handy: eigene Vorhersage bzw. Server) */
  verdict?: BlitzVerdict | null;
  /** TV: Rätsel nicht auflösen, keine Spuren */
  tv?: boolean;
}

// ------------------------------------------------------------------ Mikrospiele

export function drawMicro(g: G, m: BlitzMicro, input: BlitzInput, t: number, live: MicroLive = {}) {
  g.imageSmoothingEnabled = false;
  g.save();
  g.beginPath();
  g.rect(0, 0, BLITZ_W, BLITZ_H);
  g.clip();
  const tt = clamp(t, 0, m.dur);
  switch (m.id) {
    case 'birnen':
      drawBirnen(g, m.p, input as BlitzInputMap['birnen'], tt, t);
      break;
    case 'ballon':
      drawBallon(g, m.p, input as BlitzInputMap['ballon'], tt, m.dur, t);
      break;
    case 'fliege':
      drawFliege(g, m.p, input as BlitzInputMap['fliege'], tt, t, live);
      break;
    case 'socken':
      drawSocken(g, m.p, input as BlitzInputMap['socken'], tt, t);
      break;
    case 'putzen':
      drawPutzen(g, m.p, input as BlitzInputMap['putzen'], tt, t, live);
      break;
    case 'toast':
      drawToast(g, m.p, input as BlitzInputMap['toast'], tt, t);
      break;
    case 'flasche':
      drawFlasche(g, m.p, input as BlitzInputMap['flasche'], tt, t, live);
      break;
    case 'kugel':
      drawKugel(g, m.p, input as BlitzInputMap['kugel'], tt, m.dur, t, live);
      break;
    case 'knopf':
      drawKnopf(g, m.p, input as BlitzInputMap['knopf'], tt, t);
      break;
    case 'foto':
      drawFoto(g, m.p, input as BlitzInputMap['foto'], tt, m.seq, t);
      break;
    case 'groesser':
      drawGroesser(g, m.p, input as BlitzInputMap['groesser'], tt, live);
      break;
    case 'zaehlen':
      drawZaehlen(g, m.p, input as BlitzInputMap['zaehlen'], tt, live);
      break;
    case 'farbe':
      drawFarbe(g, m.p, input as BlitzInputMap['farbe'], tt, t, live);
      break;
    case 'fangen':
      drawFangen(g, m.p, input as BlitzInputMap['fangen'], tt, t, live);
      break;
    case 'kurbel':
      drawKurbel(g, m.p, input as BlitzInputMap['kurbel'], tt, t, live);
      break;
  }
  if (m.boss) bossFrame(g, t);
  g.restore();
}

/** Boss: Warnstreifen-Rahmen, der wandert */
function bossFrame(g: G, t: number) {
  const off = Math.floor(t / 80) % 8;
  for (let i = -8; i < BLITZ_W + BLITZ_H; i += 8) {
    const c = ((i / 8) | 0) % 2 ? '#ffd25e' : '#2a1a10';
    const x = i + off;
    if (x >= -8 && x < BLITZ_W) {
      R(g, x, 0, 4, 3, c);
      R(g, BLITZ_W - x - 4, BLITZ_H - 3, 4, 3, c);
    }
    if (x >= -8 && x < BLITZ_H) {
      R(g, 0, x, 3, 4, c);
      R(g, BLITZ_W - 3, BLITZ_H - x - 4, 3, 4, c);
    }
  }
}

// ---- TIPPEN! Glühbirnen im dunklen Zimmer

function drawBirnen(g: G, p: BlitzParamMap['birnen'], inp: BlitzInputMap['birnen'], tt: number, t: number) {
  R(g, 0, 0, BLITZ_W, BLITZ_H, '#1b1730');
  for (let x = 0; x < BLITZ_W; x += 12) R(g, x, 0, 6, BLITZ_H, '#201b38');
  R(g, 0, 150, BLITZ_W, 10, '#141022');
  const lit = birnenLit(p, inp.taps, tt);
  const all = lit.every((v) => v !== null);
  if (all) R(g, 0, 0, BLITZ_W, BLITZ_H, 'rgba(255,230,140,0.12)');
  p.bulbs.forEach((b, i) => {
    const on = lit[i];
    R(g, b.x, 0, 1, b.y - 12, '#3a3350');
    boxO(g, b.x - 3, b.y - 13, 7, 5, '#6a6680');
    R(g, b.x - 2, b.y - 12, 5, 1, '#8a86a0');
    if (on !== null) {
      ell(g, b.x, b.y, 15, 15, 'rgba(255,214,94,0.18)');
      discO(g, b.x, b.y, 8, '#ffe680');
      disc(g, b.x - 2, b.y - 3, 2, '#fffbe0');
      R(g, b.x - 2, b.y + 1, 5, 1, '#e0a020');
      const k = since(t, on, 260);
      if (k >= 0 && k < 1) {
        const r = 10 + k * 8;
        for (let a = 0; a < 8; a++) spark(g, b.x + Math.cos(a * 0.785) * r, b.y + Math.sin(a * 0.785) * r, 1);
      }
    } else {
      discO(g, b.x, b.y, 8, '#4c4866');
      disc(g, b.x - 2, b.y - 3, 2, '#6e6a8a');
      R(g, b.x - 1, b.y, 3, 1, '#2c2840');
    }
  });
}

// ---- AUFPUMPEN! Ballon mit Pumpe und Anzeige

function drawBallon(g: G, p: BlitzParamMap['ballon'], inp: BlitzInputMap['ballon'], tt: number, dur: number, t: number) {
  R(g, 0, 0, BLITZ_W, BLITZ_H, '#a8dcff');
  R(g, 0, 50, BLITZ_W, 50, '#bfe6ff');
  R(g, 0, 100, BLITZ_W, 60, '#d6f0ff');
  ell(g, 24, 22, 12, 5, '#ffffff');
  ell(g, 34, 20, 9, 6, '#ffffff');
  R(g, 0, 146, BLITZ_W, 14, '#7cc04a');
  R(g, 0, 146, BLITZ_W, 2, '#9ad65a');
  const r = ballonLevel(p, inp.taps, tt);
  const level = r.burstAt !== null ? p.need + p.slack + 1 : r.level;
  // Anzeige rechts: grüner Zielbereich, rot darüber
  const top = p.need + p.slack + 2;
  const gy = (v: number) => 140 - (clamp(v, 0, top) / top) * 104;
  boxO(g, 103, 34, 10, 108, '#3d2c50');
  R(g, 104, gy(top), 8, gy(p.need + p.slack) - gy(top), '#e0503f');
  R(g, 104, gy(p.need + p.slack), 8, gy(p.need) - gy(p.need + p.slack), '#46b04a');
  R(g, 104, gy(p.need + p.slack), 8, 1, '#c8f5a8');
  const my = gy(level);
  R(g, 100, my - 1, 16, 3, BZ_OUT);
  R(g, 101, my, 14, 1, '#fff4d6');
  // Pumpe unten
  const lastTap = [...inp.taps].reverse().find((x) => x <= tt) ?? -999;
  const push = t - lastTap < 140 ? 5 : 0;
  boxO(g, 40, 128, 16, 18, '#3f8fe0');
  R(g, 42, 130, 3, 14, '#7fb8f0');
  R(g, 47, 112 + push, 2, 16 - push, '#5a5a6a');
  boxO(g, 38, 110 + push, 20, 4, '#2f3a4a');
  line(g, 56, 136, 66, 136, '#3a3a3a', 2);
  if (r.burstAt !== null) {
    // PENG: Fetzen
    const k = since(t, r.burstAt, 500);
    const rnd = rng(7);
    for (let i = 0; i < 9; i++) {
      const a = rnd() * Math.PI * 2;
      const d = 8 + Math.max(0, k) * 30 * (0.5 + rnd());
      R(g, 66 + Math.cos(a) * d, 80 + Math.sin(a) * d, 4, 3, '#e0503f');
    }
    text(g, 'PENG!', 64, 66, 16, '#fff4d6');
    return;
  }
  const rad = 5 + level * 3.3;
  const cy = 132 - rad;
  const wob = Math.sin(t / 90) * (level > p.need + p.slack - 0.6 ? 1 : 0);
  line(g, 66, 136, 66, cy + rad, '#3a3a3a', 1);
  ellO(g, 66 + wob, cy, rad * 0.92, rad, level > p.need + p.slack - 0.5 ? '#ff6a50' : '#e0503f');
  ell(g, 66 - rad * 0.35 + wob, cy - rad * 0.4, Math.max(1, rad * 0.18), Math.max(1, rad * 0.26), '#ffb0a0');
  R(g, 64, cy + rad, 5, 3, '#a8342a');
  void dur;
}

// ---- VERSCHEUCHEN! Fliegen über dem Butterbrot

function flySprite(g: G, x: number, y: number, t: number, s = 1) {
  const wing = Math.floor(t / 40) % 2;
  R(g, x - 2 * s, y - 1 * s, 5 * s, 3 * s, '#1a1a22');
  R(g, x + 2 * s, y - 1 * s, 2 * s, 2 * s, '#a8342a');
  R(g, x - 3 * s, y - (wing ? 4 : 3) * s, 3 * s, 2 * s, 'rgba(210,235,255,0.9)');
  R(g, x, y - (wing ? 3 : 4) * s, 3 * s, 2 * s, 'rgba(210,235,255,0.9)');
}

function drawFliege(g: G, p: BlitzParamMap['fliege'], inp: BlitzInputMap['fliege'], tt: number, t: number, live: MicroLive) {
  // Karierte Tischdecke
  for (let y = 0; y < BLITZ_H; y += 10) for (let x = 0; x < BLITZ_W; x += 10) R(g, x, y, 10, 10, ((x + y) / 10) % 2 ? '#f4efe2' : '#e0503f');
  for (let y = 5; y < BLITZ_H; y += 10) R(g, 0, y, BLITZ_W, 1, 'rgba(255,255,255,0.25)');
  ellO(g, 60, 96, 48, 34, '#fdfaf2');
  ell(g, 60, 98, 40, 27, '#ece6d6');
  // Butterbrot
  boxO(g, 34, 80, 52, 34, '#c98a4a');
  R(g, 36, 82, 48, 30, '#e8c07a');
  R(g, 40, 86, 40, 22, '#ffd25e');
  disc(g, 50, 92, 3, '#f0b030');
  disc(g, 68, 100, 4, '#f0b030');
  const at = fliegeShoo(p, inp.sw, tt);
  p.flies.forEach((f, i) => {
    const shoo = at[i];
    if (shoo === null) {
      const q = flyPos(f, t);
      flySprite(g, q.x, q.y, t, 2);
      return;
    }
    // Verscheucht: davon nach oben
    const k = (t - shoo) / 500;
    if (k > 1) return;
    const q = flyPos(f, shoo);
    const dir = q.x < 60 ? -1 : 1;
    flySprite(g, q.x + dir * k * 70, q.y - k * 110, t, 2);
    if (k < 0.3) text(g, '!', q.x, q.y - 14, 8, '#fff4d6');
  });
  if (!live.tv) trails(g, live.trails ?? inp.sw, t);
}

// ---- SORTIEREN! Socken an der Wäscheleine

function sock(g: G, x: number, y: number, kind: 0 | 1, s = 1) {
  // Schaft 10 × 18, Fuß nach rechts
  const base = kind === 0 ? '#fdfaf2' : '#3f8fe0';
  boxO(g, x, y, 10 * s, 18 * s, base);
  boxO(g, x, y + 14 * s, 17 * s, 8 * s, base);
  R(g, x, y + 14 * s, 10 * s, 4 * s, base);
  R(g, x + 12 * s, y + 18 * s, 5 * s, 4 * s, kind === 0 ? '#e0503f' : '#2b6ba6');
  R(g, x, y, 10 * s, 3 * s, kind === 0 ? '#c9c2b0' : '#2b6ba6');
  if (kind === 0) for (let k = 5; k < 22; k += 4) R(g, x, y + k * s, k < 14 ? 10 * s : 17 * s, 2 * s, '#e0503f');
  else
    for (const [dx, dy] of [
      [2, 5],
      [6, 8],
      [3, 11],
      [7, 14],
      [12, 17],
      [3, 17],
    ])
      R(g, x + dx * s, y + dy * s, 2 * s, 2 * s, '#ffffff');
}

function basket(g: G, x: number, y: number, kind: 0 | 1) {
  boxO(g, x, y, 40, 30, '#b8783f');
  for (let k = 0; k < 40; k += 5) R(g, x + k, y, 2, 30, '#8d5629');
  for (let k = 4; k < 30; k += 6) R(g, x, y + k, 40, 2, '#d39a5c');
  R(g, x - 1, y - 3, 42, 4, '#5e3518');
  sock(g, x + 12, y + 3, kind, 1);
}

function drawSocken(g: G, p: BlitzParamMap['socken'], inp: BlitzInputMap['socken'], tt: number, t: number) {
  R(g, 0, 0, BLITZ_W, BLITZ_H, '#cfe3e8');
  for (let y = 10; y < 116; y += 14) R(g, 0, y, BLITZ_W, 1, '#bdd4da');
  R(g, 0, 116, BLITZ_W, 44, '#9a8a7a');
  R(g, 0, 116, BLITZ_W, 2, '#7a6a5a');
  line(g, 0, 30, BLITZ_W, 34, '#5a4a3a');
  const run = sockenRun(p, inp.s, tt);
  basket(g, 4, 124, 0);
  basket(g, 76, 124, 1);
  text(g, '◀', 10, 108, 8, '#e0503f', 'center', null);
  text(g, '▶', 110, 108, 8, '#2b6ba6', 'center', null);
  // Restliche Socken klein auf der Leine
  for (let k = run.done + 1; k < p.socks.length; k++) {
    const x = 64 + (k - run.done) * 10;
    if (x > 112) break;
    sock(g, x, 36, p.socks[k], 0.5);
  }
  // Fliegende (gerade sortierte) Socke
  const lastOk = run.done > 0 ? inp.s[run.done - 1] : null;
  if (lastOk) {
    const k = since(t, lastOk[1], 260);
    if (k >= 0 && k < 1) {
      const dir = lastOk[0];
      sock(g, 52 + dir * k * 38, 40 + k * 86, p.socks[run.done - 1], 1);
    }
  }
  if (run.wrongAt !== null) {
    sock(g, 52, 40, p.socks[run.done], 1);
    line(g, 44, 38, 76, 70, '#e0503f', 3);
    line(g, 76, 38, 44, 70, '#e0503f', 3);
    return;
  }
  if (run.done < p.socks.length) {
    sock(g, 52, 40, p.socks[run.done], 1);
    R(g, 54, 33, 3, 8, '#d8a03c');
    text(g, `${p.socks.length - run.done}`, 60, 92, 8, '#3d2414', 'center', null);
  }
}

// ---- PUTZEN! Fenster mit Dreck

function drawPutzen(g: G, p: BlitzParamMap['putzen'], inp: BlitzInputMap['putzen'], tt: number, t: number, live: MicroLive) {
  const G0 = BZ.GRID;
  R(g, 0, 0, BLITZ_W, BLITZ_H, '#e8d8b8');
  // Rahmen
  boxO(g, G0.x - 6, G0.y - 6, G0.cols * G0.cell + 12, G0.rows * G0.cell + 12, '#b8783f');
  // Aussicht: Himmel, Hügel, Sonne
  const wx = G0.x;
  const wy = G0.y;
  const ww = G0.cols * G0.cell;
  const wh = G0.rows * G0.cell;
  g.save();
  g.beginPath();
  g.rect(wx, wy, ww, wh);
  g.clip();
  R(g, wx, wy, ww, wh, '#8fd0ff');
  disc(g, wx + 72, wy + 22, 9, '#ffe680');
  ell(g, wx + 20, wy + wh - 10, 40, 26, '#7cc04a');
  ell(g, wx + 80, wy + wh - 4, 46, 30, '#5fa437');
  R(g, wx, wy + wh - 8, ww, 8, '#4a8a2c');
  g.restore();
  R(g, wx + ww / 2 - 1, wy, 3, wh, '#8d5629');
  R(g, wx, wy + wh / 2 - 1, ww, 3, '#8d5629');
  const clean = putzenClean(p, inp.sw, tt);
  for (const i of p.dirt) {
    const c = gridCell(i);
    if (clean.has(i)) continue;
    const rnd = rng(i * 31 + 5);
    for (let k = 0; k < 5; k++) ell(g, c.x + 4 + rnd() * 16, c.y + 4 + rnd() * 16, 3 + rnd() * 4, 2 + rnd() * 4, k % 2 ? '#7a6248' : '#8f7a5e');
    R(g, c.x + 6 + rnd() * 10, c.y + 6 + rnd() * 10, 2, 2, '#5e4a36');
  }
  // Glitzern auf frisch Geputztem
  const k = Math.floor(t / 120) % 4;
  for (const i of clean) {
    const c = gridCell(i);
    if ((i + k) % 4 === 0) spark(g, c.x + 12, c.y + 10, 2, '#ffffff');
  }
  if (!live.tv) trails(g, live.trails ?? inp.sw, t, 'rgba(255,255,255,0.6)');
  // Schwamm
  const f = live.finger ?? (live.tv ? lastPoint(inp.sw, tt) : null);
  if (f) {
    boxO(g, f.x - 7, f.y - 5, 14, 10, '#ffd25e');
    R(g, f.x - 7, f.y + 2, 14, 3, '#46b04a');
    R(g, f.x - 4, f.y - 3, 2, 2, '#e0b030');
    R(g, f.x + 2, f.y - 2, 2, 2, '#e0b030');
  }
  text(g, `${p.dirt.length - clean.size}`, 6, 6, 8, '#3d2414', 'left', null);
}

function lastPoint(sw: BlitzStroke[], tt: number): { x: number; y: number } | null {
  let best: { x: number; y: number; t: number } | null = null;
  for (const s of sw) for (const [x, y, t] of s) if (t <= tt && (!best || t >= best.t) && tt - t < 200) best = { x, y, t };
  return best;
}

// ---- HALTEN! Toaster

function toastColor(b: number) {
  if (b < 0.3) return '#f4e2b0';
  if (b < 0.55) return '#e8c27a';
  if (b < 0.75) return '#d48c38';
  if (b < 0.9) return '#8a4a1c';
  return '#3a2010';
}

function drawToast(g: G, p: BlitzParamMap['toast'], inp: BlitzInputMap['toast'], tt: number, t: number) {
  R(g, 0, 0, BLITZ_W, BLITZ_H, '#f2e6c8');
  for (let y = 0; y < 124; y += 12) R(g, 0, y, BLITZ_W, 1, '#e2d2ae');
  for (let y = 0; y < 124; y += 12) for (let x = (y / 12) % 2 ? 0 : 8; x < BLITZ_W; x += 16) R(g, x, y, 1, 12, '#e2d2ae');
  R(g, 0, 124, BLITZ_W, 36, '#8d5629');
  R(g, 0, 124, BLITZ_W, 3, '#b8783f');
  const b = toastBraun(p, inp, tt);
  const holding = inp.d !== null && inp.d <= tt && (inp.u === null || inp.u > tt);
  const popped = inp.u !== null && inp.u <= tt;
  // Anzeige links
  const gy = (v: number) => 132 - clamp(v, 0, 1) * 96;
  boxO(g, 8, 34, 10, 100, '#3d2c50');
  for (let k = 0; k < 10; k++) R(g, 9, gy((k + 1) / 10), 8, 9.6, toastColor(k / 10 + 0.05));
  R(g, 7, gy(p.hi), 12, gy(p.lo) - gy(p.hi), 'rgba(255,214,94,0.55)');
  R(g, 6, gy(p.hi) - 1, 14, 1, '#ffd25e');
  R(g, 6, gy(p.lo), 14, 1, '#ffd25e');
  R(g, 4, gy(b) - 1, 18, 3, BZ_OUT);
  R(g, 5, gy(b), 16, 1, '#ffffff');
  // Toast (springt nach dem Loslassen hoch)
  const pop = popped ? Math.min(1, (t - inp.u!) / 180) : 0;
  const ty = 66 - pop * 26 + (holding ? 14 : 0);
  if (pop > 0 || !holding) {
    boxO(g, 46, ty, 30, 28, toastColor(b));
    R(g, 46, ty, 30, 4, shade(toastColor(b), 0.8));
  } else {
    R(g, 48, 82, 26, 6, toastColor(b));
  }
  // Toaster
  boxO(g, 36, 84, 50, 40, '#c9ced8');
  R(g, 38, 86, 46, 4, '#eef2f8');
  R(g, 38, 118, 46, 4, '#9aa0ac');
  R(g, 44, 84, 34, 3, '#2a2a34');
  if (holding) {
    R(g, 42, 94, 38, 2, '#ff8a3a');
    R(g, 42, 100, 38, 2, '#ff6a20');
  }
  // Hebel rechts
  const lever = holding ? 112 : 92;
  R(g, 86, 90, 4, 28, '#6a6f7a');
  boxO(g, 88, lever, 10, 5, '#2a2a34');
  if (b > p.hi) {
    for (let k = 0; k < 3; k++) ell(g, 60 + Math.sin(t / 200 + k) * 6, ty - 8 - k * 10 - ((t / 20) % 10), 5, 4, 'rgba(80,80,80,0.5)');
  }
  if (popped) text(g, b >= p.lo && b <= p.hi ? 'LECKER!' : b > p.hi ? 'VERKOHLT' : 'ZU BLASS', 60, 18, 8, '#3d2414', 'center', null);
}

// ---- SCHÜTTELN! Sprudelflasche

function drawFlasche(g: G, p: BlitzParamMap['flasche'], inp: BlitzInputMap['flasche'], tt: number, t: number, live: MicroLive) {
  R(g, 0, 0, BLITZ_W, BLITZ_H, '#3b2a5a');
  for (let x = 0; x < BLITZ_W; x += 20) R(g, x, 0, 10, 110, '#43305f');
  R(g, 0, 132, BLITZ_W, 28, '#8d5629');
  R(g, 0, 132, BLITZ_W, 3, '#d39a5c');
  const sum = flascheSum(inp.e, tt);
  const k = clamp(sum / p.need, 0, 1);
  const done = k >= 1;
  // Zittern beim Schütteln
  const lastE = inp.e.length && (inp.e.length - 1) * 100 <= tt ? inp.e[inp.e.length - 1] : 0;
  const jit = lastE > 0.25 && !done ? Math.round(Math.sin(t / 25) * 2) : 0;
  const x = 46 + jit;
  // Flasche: Bauch + Hals
  boxO(g, x, 64, 28, 68, '#2f8a4a');
  boxO(g, x + 8, 36, 12, 28, '#2f8a4a');
  R(g, x + 3, 68, 4, 58, '#5fc07a');
  R(g, x + 2, 88, 24, 22, '#f4efe2');
  text(g, 'BLUB', x + 14, 95, 8, '#a8342a', 'center', null);
  // Schaum steigt
  const fy = 130 - k * 92;
  g.save();
  g.beginPath();
  g.rect(x, 36, 28, 96);
  g.clip();
  for (let yy = Math.max(38, fy); yy < 130; yy += 5) {
    for (let xx = x + 2; xx < x + 26; xx += 6) {
      if (yy < 64 && (xx < x + 9 || xx > x + 19)) continue;
      disc(g, xx + ((yy * 7) % 4), yy + Math.sin((t + xx * 40) / 120) * 1.5, 2, 'rgba(255,255,255,0.75)');
    }
  }
  g.restore();
  if (done) {
    // Korken fliegt, Fontäne
    const at = (inp.e.length - 1) * 100;
    const f = since(t, at, 600);
    const cy = 30 - Math.max(0, f) * 60;
    boxO(g, x + 9, cy, 10, 8, '#c98a4a');
    for (let i = 0; i < 14; i++) {
      const a = -Math.PI / 2 + Math.sin(i * 1.7) * 0.6;
      const d = 8 + ((t / 4 + i * 13) % 40);
      disc(g, x + 14 + Math.cos(a) * d * 0.6, 32 + Math.sin(a) * d, 2, '#ffffff');
    }
    text(g, 'PLOPP!', 60, 6, 16, '#ffd25e');
  } else {
    boxO(g, x + 9, 30, 10, 8, '#c98a4a');
  }
  // Druckanzeige unten
  boxO(g, 10, 137, 100, 6, '#1a1026');
  R(g, 10, 137, Math.round(100 * k), 6, done ? '#46b04a' : '#ffd25e');
  if (live.touch) text(g, 'REIBEN!', 60, 148, 8, '#fff4d6');
}

// ---- KIPPEN! Kugel-Brett

function drawKugel(g: G, p: BlitzParamMap['kugel'], inp: BlitzInputMap['kugel'], tt: number, dur: number, t: number, live: MicroLive) {
  const K = BZ.KUGEL;
  R(g, 0, 0, BLITZ_W, BLITZ_H, '#5e3518');
  boxO(g, K.X0, K.Y0, K.X1 - K.X0, K.Y1 - K.Y0, '#d39a5c');
  const rnd = rng(3);
  for (let y = K.Y0 + 3; y < K.Y1; y += 4 + Math.floor(rnd() * 4)) R(g, K.X0, y, K.X1 - K.X0, 1, '#c48a4c');
  // Rand
  R(g, K.X0, K.Y0, K.X1 - K.X0, 2, '#8d5629');
  R(g, K.X0, K.Y0, 2, K.Y1 - K.Y0, '#8d5629');
  // Loch mit Zielring
  disc(g, p.hx, p.hy, p.r + 3, '#b8783f');
  discO(g, p.hx, p.hy, p.r, '#1a1026', '#5e3518');
  const pulse = Math.floor(t / 300) % 2;
  if (pulse) for (let a = 0; a < 8; a++) R(g, p.hx + Math.cos(a * 0.785) * (p.r + 5), p.hy + Math.sin(a * 0.785) * (p.r + 5), 1, 1, '#ffd25e');
  const sim = kugelSim(p, inp.s, tt);
  if (sim.inAt !== null) {
    const k = since(t, sim.inAt, 300);
    const rr = Math.max(1, K.R * (1 - Math.max(0, k) * 0.7));
    discO(g, p.hx, p.hy, rr, '#cfd6e2');
    text(g, 'DRIN!', 60, 8, 8, '#ffd25e');
  } else {
    ell(g, sim.x + 1, sim.y + 2, K.R, K.R - 1, 'rgba(0,0,0,0.25)');
    discO(g, sim.x, sim.y, K.R, '#cfd6e2');
    R(g, sim.x - 2, sim.y - 2, 2, 2, '#ffffff');
  }
  // Neigungs-Pfeil oben
  const tl = live.tilt;
  if (tl && (Math.abs(tl[0]) > 0.05 || Math.abs(tl[1]) > 0.05)) {
    const cx = 60;
    const cy = 13;
    line(g, cx, cy, cx + tl[0] * 10, cy + tl[1] * 8, '#ffd25e', 2);
    disc(g, cx + tl[0] * 10, cy + tl[1] * 8, 2, '#ffd25e');
  }
  if (live.touch) text(g, 'DAUMEN ZIEHEN', 60, 152, 8, '#fff4d6');
  void dur;
}

// ---- NICHT DRÜCKEN! Großer roter Knopf

const LURES = ['DRÜCK MICH!', 'BITTE!', 'NUR 1 MAL!', 'GRATIS KEKS', 'LOS, DOCH!', 'NIEMAND GUCKT'];

function drawKnopf(g: G, p: BlitzParamMap['knopf'], inp: BlitzInputMap['knopf'], tt: number, t: number) {
  R(g, 0, 0, BLITZ_W, BLITZ_H, '#3a3f4a');
  for (let i = -BLITZ_H; i < BLITZ_W; i += 10) line(g, i, BLITZ_H, i + BLITZ_H, 0, '#353a44');
  // Warnstreifen
  for (let x = -10; x < BLITZ_W; x += 10) {
    g.fillStyle = '#ffd25e';
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + 5, 0);
    g.lineTo(x + 10, 6);
    g.lineTo(x + 5, 6);
    g.fill();
  }
  R(g, 0, 0, BLITZ_W, 1, '#2a1a10');
  const hit = inp.taps.find(([x, y, tm]) => tm <= tt && Math.hypot(x - BZ.KNOPF.x, y - BZ.KNOPF.y) <= BZ.KNOPF.r);
  const pressed = !!hit;
  const wob = pressed ? 0 : Math.round(Math.sin(t / 70) * (Math.floor(t / 600) % 2 ? 1 : 0));
  const { x, y } = BZ.KNOPF;
  // Gehäuse
  ellO(g, x, y + 10, 38, 18, '#6a6f7a');
  ell(g, x, y + 8, 34, 15, '#8a909c');
  ellO(g, x + wob, y + (pressed ? 6 : 0), 28, 20, '#c0392b');
  ell(g, x + wob, y + (pressed ? 6 : 0) - 2, 24, 16, '#e0503f');
  ell(g, x - 8 + wob, y + (pressed ? 6 : 0) - 8, 8, 4, '#ff8a7a');
  if (pressed) {
    if (Math.floor(t / 150) % 2) R(g, 0, 0, BLITZ_W, BLITZ_H, 'rgba(224,80,63,0.35)');
    text(g, 'BUH!', 60, 22, 16, '#ffd25e');
    return;
  }
  const lure = LURES[p.lure % LURES.length];
  if (Math.floor(t / 400) % 3 !== 2) text(g, lure, 60, 26, 8, '#ffd25e');
  text(g, '👆', 60 + Math.sin(t / 300) * 20, 140, 8, '#fff4d6', 'center', null);
}

// ---- KNIPSEN! Gewitter durch den Sucher

function bolt(g: G, seq: number, c: string, w = 2) {
  const rnd = rng(seq * 13 + 1);
  let x = 30 + rnd() * 60;
  let y = 10;
  while (y < 118) {
    const nx = x + (rnd() - 0.5) * 26;
    const ny = y + 8 + rnd() * 12;
    line(g, x, y, nx, ny, c, w);
    if (rnd() < 0.25) line(g, nx, ny, nx + (rnd() - 0.5) * 20, ny + 10, c, 1);
    x = nx;
    y = ny;
  }
}

function drawFoto(g: G, p: BlitzParamMap['foto'], inp: BlitzInputMap['foto'], tt: number, seq: number, t: number) {
  const flash = tt >= p.at && tt < p.at + 110;
  const fake = p.fakes.some((f) => tt >= f && tt < f + 140);
  R(g, 0, 0, BLITZ_W, BLITZ_H, flash ? '#e8ecff' : fake ? '#2c3870' : '#0d1430');
  if (!flash) {
    const rnd = rng(seq + 3);
    for (let i = 0; i < 26; i++) R(g, rnd() * BLITZ_W, rnd() * 100, 1, 1, i % 3 ? '#5a6aa0' : '#d8e0ff');
  }
  // Wolken
  ell(g, 30, 14, 30, 10, flash ? '#c8d0f0' : '#1c2448');
  ell(g, 86, 10, 34, 11, flash ? '#c8d0f0' : '#1c2448');
  if (tt >= p.at && tt < p.at + p.win) bolt(g, seq, tt < p.at + 200 ? '#ffffff' : '#fff1b0', tt < p.at + 200 ? 3 : 2);
  // Hügel
  ell(g, 24, 136, 50, 22, '#141c38');
  ell(g, 96, 140, 50, 26, '#101830');
  R(g, 0, 140, BLITZ_W, 20, '#0c1228');
  // Sucher-Ecken + REC
  const c = '#fff4d6';
  for (const [x, y, dx, dy] of [
    [6, 20, 1, 1],
    [113, 20, -1, 1],
    [6, 140, 1, -1],
    [113, 140, -1, -1],
  ]) {
    R(g, x, y, dx * 10, 2, c);
    R(g, x, y, 2, dy * 10, c);
  }
  if (Math.floor(t / 500) % 2) disc(g, 14, 30, 2, '#e0503f');
  text(g, 'REC', 20, 27, 8, c, 'left', null);
  const shot = inp.taps.find((x) => x <= tt);
  if (shot !== undefined) {
    if (t - shot < 90) R(g, 0, 0, BLITZ_W, BLITZ_H, '#000000');
    // Polaroid mit dem Ergebnis
    const ok = shot >= p.at + 80 && shot <= p.at + p.win;
    boxO(g, 70, 96, 40, 46, '#f4efe2');
    R(g, 74, 100, 32, 30, ok ? '#1c2448' : '#05070f');
    if (ok) {
      g.save();
      g.translate(74, 100);
      g.scale(0.27, 0.27);
      bolt(g, seq, '#fff1b0', 4);
      g.restore();
    }
    text(g, ok ? 'TOP' : shot < p.at ? 'FRÜH' : 'WEG', 90, 132, 8, ok ? '#c98a10' : '#a8342a', 'center', null);
  }
}

// ---- GRÖSSER! Zwei Karten auf der Tafel

function drawGroesser(g: G, p: BlitzParamMap['groesser'], inp: BlitzInputMap['groesser'], tt: number, live: MicroLive) {
  R(g, 0, 0, BLITZ_W, BLITZ_H, '#2f5a3a');
  R(g, 0, 0, BLITZ_W, 4, '#8d5629');
  R(g, 0, BLITZ_H - 6, BLITZ_W, 6, '#8d5629');
  R(g, 10, 20, 30, 1, 'rgba(255,255,255,0.12)');
  R(g, 70, 136, 40, 1, 'rgba(255,255,255,0.12)');
  text(g, 'WAS IST MEHR?', 60, 26, 8, 'rgba(255,255,255,0.55)', 'center', null);
  const pick = inp.pick !== null && inp.t <= tt ? inp.pick : null;
  [p.a, p.b].forEach((s, i) => {
    const c = BZ.CARDS[i];
    const chosen = pick === i;
    const right = (i === 0 ? p.va > p.vb : p.vb > p.va);
    let fill = '#f7e4b5';
    if (chosen) fill = right ? '#9ad65a' : '#ff8a7a';
    boxO(g, c.x, c.y + (chosen ? 2 : 0), c.w, c.h, fill);
    R(g, c.x, c.y + c.h - 4 + (chosen ? 2 : 0), c.w, 4, shade(fill, 0.85));
    const big = s.length <= 3;
    text(g, s, c.x + c.w / 2, c.y + c.h / 2 - (big ? 8 : 4) + (chosen ? 2 : 0), big ? 16 : 8, '#3d2414', 'center', null);
  });
  if (pick === null && !live.tv) text(g, '?', 60, 128, 16, '#fff4d6');
}

// ---- ZÄHLEN! Enten auf dem Teich

function duck(g: G, x: number, y: number, right: boolean, t: number) {
  const bob = Math.floor((t / 220 + x) % 2);
  const yy = y + bob;
  ellO(g, x, yy, 7, 4, '#ffd25e');
  discO(g, x + (right ? 5 : -5), yy - 5, 3, '#ffd25e');
  R(g, x + (right ? 8 : -10), yy - 5, 3, 2, '#f0973a');
  R(g, x + (right ? 5 : -6), yy - 6, 1, 1, '#1a1026');
  R(g, x - (right ? 6 : -4), yy - 2, 3, 2, '#e8b830');
}

function drawZaehlen(g: G, p: BlitzParamMap['zaehlen'], inp: BlitzInputMap['zaehlen'], tt: number, live: MicroLive) {
  R(g, 0, 0, BLITZ_W, BLITZ_H, '#7cc04a');
  for (let x = 2; x < BLITZ_W; x += 7) R(g, x, 32 + (x % 3), 1, 4, '#9ad65a');
  ellO(g, 60, 86, 58, 50, '#4aa2dc', '#2b6ba6');
  ell(g, 60, 88, 52, 44, '#3f96d2');
  for (let k = 0; k < 6; k++) R(g, 20 + ((k * 37 + Math.floor(tt / 40)) % 80), 50 + k * 12, 6, 1, '#93d3f3');
  // Ducks sortiert nach y (hintere zuerst)
  const order = p.ducks.map((d, i) => ({ d, i })).sort((a, b) => a.d.y - b.d.y);
  for (const { d } of order) {
    const q = duckX(d, tt);
    duck(g, q.x, d.y, q.right, tt);
  }
  const pick = inp.pick !== null && inp.t <= tt ? inp.pick : null;
  p.opts.forEach((n, i) => {
    const c = BZ.ANSWERS[i];
    const chosen = pick === i;
    let fill = '#f7e4b5';
    if (chosen) fill = n === p.ducks.length ? '#9ad65a' : '#ff8a7a';
    boxO(g, c.x, c.y, c.w, c.h, fill);
    R(g, c.x, c.y + c.h - 3, c.w, 3, shade(fill, 0.82));
    text(g, String(n), c.x + c.w / 2, c.y + 5, 16, '#3d2414', 'center', null);
  });
  void live;
}

// ---- FARBE! Wort in falscher Farbe

function drawFarbe(g: G, p: BlitzParamMap['farbe'], inp: BlitzInputMap['farbe'], tt: number, t: number, live: MicroLive) {
  R(g, 0, 0, BLITZ_W, BLITZ_H, '#1e1a2e');
  for (let y = 0; y < BLITZ_H; y += 4) R(g, 0, y, BLITZ_W, 1, '#221d34');
  const word = BLITZ_FARBEN[p.word].name;
  const ink = BLITZ_FARBEN[p.ink].hex;
  const jig = Math.round(Math.sin(t / 90) * 1);
  boxO(g, 8, 32, 104, 36, '#2c2640', '#4c4466');
  text(g, word, 60 + jig, 42, 16, ink, 'center', '#000000');
  const pick = inp.pick !== null && inp.t <= tt ? inp.pick : null;
  p.opts.forEach((ci, i) => {
    const c = BZ.SWATCHES[i];
    const chosen = pick === i;
    boxO(g, c.x, c.y, c.w, c.h, BLITZ_FARBEN[ci].hex, chosen ? '#ffffff' : BZ_OUT);
    R(g, c.x, c.y, c.w, 3, shade(BLITZ_FARBEN[ci].hex, 1.25));
    R(g, c.x, c.y + c.h - 3, c.w, 3, shade(BLITZ_FARBEN[ci].hex, 0.75));
    if (chosen) mark(g, c.x + c.w / 2, c.y + c.h / 2, ci === p.ink);
  });
  void live;
}

// ---- FANGEN! Eier aus dem Hühnerstall

function hen(g: G, x: number, y: number, lay: boolean) {
  const sq = lay ? 1 : 0;
  ellO(g, x, y - sq, 8, 6 - sq, '#fdfaf2');
  discO(g, x + 6, y - 7, 4, '#fdfaf2');
  R(g, x + 9, y - 7, 3, 2, '#f0973a');
  R(g, x + 5, y - 12, 3, 2, '#e0503f');
  R(g, x + 7, y - 8, 1, 1, '#1a1026');
  R(g, x - 6, y - 3, 4, 2, '#e6dccb');
}

function drawFangen(g: G, p: BlitzParamMap['fangen'], inp: BlitzInputMap['fangen'], tt: number, t: number, live: MicroLive) {
  R(g, 0, 0, BLITZ_W, BLITZ_H, '#a8dcff');
  R(g, 0, 0, BLITZ_W, 24, '#a5602a');
  for (let x = 0; x < BLITZ_W; x += 8) R(g, x, 0, 1, 24, '#8d5629');
  R(g, 0, 22, BLITZ_W, 4, '#5e3518');
  R(g, 0, 146, BLITZ_W, 14, '#7cc04a');
  R(g, 0, 146, BLITZ_W, 2, '#9ad65a');
  const st = fangenRun(p, inp.s, tt);
  // Hühner über den Ei-Stellen (die noch kommen)
  p.eggs.forEach((e, i) => {
    if (st[i] !== 'wait' && t - e.t0 > 400) return;
    hen(g, e.x, 20, st[i] === 'fall' && t - e.t0 < 150);
  });
  // Korb: Handy = Finger, TV = Vorführung
  const bx = live.finger ? clamp(live.finger.x, 0, BLITZ_W) : basketAt(inp.s, tt);
  const caught = st.filter((s) => s === 'ok').length;
  p.eggs.forEach((e, i) => {
    const s = st[i];
    if (s === 'wait') return;
    if (s === 'fall') {
      const y = BZ.FANGEN.TOP + (tt - e.t0) * e.v;
      ellO(g, e.x, y, 3, 4, '#fdfaf2');
      R(g, e.x - 1, y - 2, 1, 2, '#ffffff');
      return;
    }
    if (s === 'miss') {
      // Spiegelei auf der Wiese
      ell(g, e.x, 150, 7, 3, '#fdfaf2');
      disc(g, e.x, 150, 2, '#ffd25e');
      const k = since(t, eggLand(e), 300);
      if (k >= 0 && k < 1) text(g, 'PLATSCH', e.x, 128, 8, '#a8342a', 'center', null);
    }
  });
  boxO(g, bx - 16, 140, 32, 10, '#b8783f');
  for (let k = -14; k < 16; k += 5) R(g, bx + k, 140, 2, 10, '#8d5629');
  R(g, bx - 17, 138, 34, 3, '#5e3518');
  for (let k = 0; k < Math.min(caught, 6); k++) ell(g, bx - 10 + k * 4, 138, 2, 3, '#fdfaf2');
}

// ---- AUFZIEHEN! Spielzeug-Roboter mit Schlüssel

function drawKurbel(g: G, p: BlitzParamMap['kurbel'], inp: BlitzInputMap['kurbel'], tt: number, t: number, live: MicroLive) {
  const K = BZ.KURBEL;
  R(g, 0, 0, BLITZ_W, BLITZ_H, '#2d3a5a');
  for (let y = 0; y < BLITZ_H; y += 16) R(g, 0, y, BLITZ_W, 8, '#30406a');
  const ang = kurbelAngle(p, inp.sw, tt);
  const need = p.turns * 2 * Math.PI;
  const k = clamp(ang / need, 0, 1);
  const done = k >= 1;
  // Fortschrittsring (24 Segmente)
  for (let i = 0; i < 24; i++) {
    const a = -Math.PI / 2 + (p.dir * i * Math.PI * 2) / 24;
    const on = i / 24 < k;
    R(g, K.x + Math.cos(a) * 44 - 2, K.y + Math.sin(a) * 44 - 2, 4, 4, on ? '#ffd25e' : '#4c5a80');
  }
  // Richtungspfeil
  const a0 = -Math.PI / 2 + p.dir * 0.4;
  for (let i = 0; i < 10; i++) {
    const a = a0 + p.dir * i * 0.12;
    R(g, K.x + Math.cos(a) * 54 - 1, K.y + Math.sin(a) * 54 - 1, 3, 3, '#ff8a7a');
  }
  const ae = a0 + p.dir * 1.2;
  disc(g, K.x + Math.cos(ae) * 54, K.y + Math.sin(ae) * 54, 3, '#ff8a7a');
  // Roboter (wackelt, wenn aufgezogen)
  const hop = done ? Math.abs(Math.sin(t / 90)) * 4 : 0;
  boxO(g, K.x - 12, K.y - 14 - hop, 24, 26, '#c9ced8');
  boxO(g, K.x - 8, K.y - 28 - hop, 16, 12, '#c9ced8');
  R(g, K.x - 5, K.y - 24 - hop, 3, 3, done ? '#46b04a' : '#e0503f');
  R(g, K.x + 2, K.y - 24 - hop, 3, 3, done ? '#46b04a' : '#e0503f');
  R(g, K.x - 1, K.y - 34 - hop, 2, 6, '#6a6f7a');
  disc(g, K.x, K.y - 35 - hop, 2, '#ffd25e');
  R(g, K.x - 8, K.y - 8 - hop, 16, 3, '#9aa0ac');
  R(g, K.x - 8, K.y - 2 - hop, 16, 3, '#9aa0ac');
  R(g, K.x - 10, K.y + 12 - hop, 6, 6, '#6a6f7a');
  R(g, K.x + 4, K.y + 12 - hop, 6, 6, '#6a6f7a');
  // Schlüssel seitlich (dreht sich)
  const rot = ang;
  const kx = K.x + 18;
  const ky = K.y - 2 - hop;
  R(g, K.x + 12, ky - 1, 6, 3, '#d8a03c');
  const w = Math.abs(Math.cos(rot)) * 9 + 2;
  ellO(g, kx + 4, ky, w * 0.5, 8, '#ffd25e');
  if (done) text(g, 'TRRRR!', 60, 132, 8, '#ffd25e');
  else text(g, `${Math.max(0, p.turns - ang / (2 * Math.PI)).toFixed(1)}`, 60, 132, 8, '#fff4d6');
  if (!live.tv) trails(g, live.trails ?? inp.sw, t);
}

// ------------------------------------------------------------------ Zwischen-Bildschirme (TV-Monitor)

/** Titelkarte (Countdown/Übergänge): Logo mit Blitz */
export function drawTitleCard(g: G, t: number, sub: string) {
  R(g, 0, 0, BLITZ_W, BLITZ_H, '#1b1236');
  for (let y = 0; y < BLITZ_H; y += 3) R(g, 0, y, BLITZ_W, 1, '#1f163e');
  const fl = Math.floor(t / 140) % 9 === 0;
  if (fl) R(g, 0, 0, BLITZ_W, BLITZ_H, 'rgba(255,255,255,0.18)');
  // Großer Blitz
  g.fillStyle = '#ffd25e';
  g.beginPath();
  const pts = [
    [70, 18],
    [38, 74],
    [58, 74],
    [44, 128],
    [86, 62],
    [64, 62],
    [80, 18],
  ];
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fill();
  g.strokeStyle = BZ_OUT;
  g.lineWidth = 2;
  g.stroke();
  text(g, 'BLITZ', 60, 132, 16, '#ff4fa3');
  text(g, sub, 60, 150, 8, '#fff4d6');
}

/** „SCHNELLER!“ – Tacho mit zitterndem Zeiger */
export function drawSpeedCard(g: G, t: number, tempo: number) {
  R(g, 0, 0, BLITZ_W, BLITZ_H, '#3a0f22');
  for (let i = 0; i < 12; i++) {
    const y = (i * 17 + t / 3) % BLITZ_H;
    R(g, 0, y, BLITZ_W, 2, '#5a1a30');
  }
  ellO(g, 60, 92, 44, 44, '#f4efe2');
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.8 + (i / 10) * Math.PI * 1.4;
    line(g, 60 + Math.cos(a) * 34, 92 + Math.sin(a) * 34, 60 + Math.cos(a) * 40, 92 + Math.sin(a) * 40, i >= 7 ? '#e0503f' : '#3d2414', 2);
  }
  const k = clamp((tempo + 1) / 6, 0, 1);
  const a = Math.PI * 0.8 + k * Math.PI * 1.4 + Math.sin(t / 30) * 0.05;
  line(g, 60, 92, 60 + Math.cos(a) * 32, 92 + Math.sin(a) * 32, '#e0503f', 3);
  disc(g, 60, 92, 4, '#3d2414');
  text(g, `TEMPO ${tempo + 1}`, 60, 120, 8, '#3d2414', 'center', null);
  text(g, 'SCHNELLER!', 60, 16, 8, '#ffd25e');
}

// ------------------------------------------------------------------ TV-Kulisse: Blitz-Labor

export const LAB = {
  /** Maschine in der Mitte */
  MX: 162,
  MW: 156,
  /** Bildschirm (120 × 160) */
  SX: 180,
  SY: 46,
  /** Röhre (Zeit) unter dem Bildschirm */
  TUBE_Y: 222,
};

/** Hintergrund 480 × 270: Laborwand mit Kacheln, Kabeln, Warnstreifen am Boden, Maschine in der Mitte */
export function paintLab(p: Pix) {
  const r = rng(11);
  const W = 480;
  const H = 270;
  // Wand: dunkle Kacheln
  p.rect(0, 0, W, H, '#1d1a33');
  for (let y = 0; y < 236; y += 12) {
    for (let x = (y / 12) % 2 ? -8 : 0; x < W; x += 16) {
      p.rect(x + 1, y + 1, 14, 10, r() < 0.12 ? '#26224a' : '#221e40');
      p.hline(x + 1, y + 1, 14, '#2a2650');
    }
  }
  // Kabel an der Wand
  for (const [x, c] of [
    [150, '#3a3f4a'],
    [156, '#5a2a2a'],
    [324, '#3a3f4a'],
    [330, '#2a4a3a'],
  ] as [number, string][]) {
    p.rect(x, 0, 3, 236, c);
    for (let y = 8; y < 236; y += 26) p.rect(x - 1, y, 5, 3, '#6a6f7a');
  }
  // Boden mit Warnstreifen
  p.rect(0, 236, W, 34, '#2a2438');
  for (let x = -20; x < W; x += 20) {
    for (let k = 0; k < 8; k++) p.rect(x + k, 236 + k, 10, 1, '#ffd25e');
  }
  p.rect(0, 244, W, 26, '#2a2438');
  p.hline(0, 244, W, '#3a3450');
  // Maschine
  const { MX, MW, SX, SY } = LAB;
  p.rect(MX - 2, 8, MW + 4, 236, '#0c0918');
  p.rect(MX, 10, MW, 232, '#4a4f60');
  p.rect(MX + 2, 12, MW - 4, 2, '#6a7084');
  p.rect(MX, 238, MW, 4, '#3a3f4e');
  for (let y = 18; y < 238; y += 14) {
    p.px(MX + 4, y, '#2a2d38');
    p.px(MX + MW - 5, y, '#2a2d38');
  }
  // Kopf der Maschine (Befehlsschild)
  p.rect(MX + 8, 14, MW - 16, 24, '#0c0918');
  p.rect(MX + 10, 16, MW - 20, 20, '#14102a');
  // Bildschirm-Rahmen
  p.rect(SX - 10, SY - 8, 140, 176, '#0c0918');
  p.rect(SX - 8, SY - 6, 136, 172, '#2c2f3c');
  p.rect(SX - 2, SY - 2, 124, 164, '#0c0918');
  // Röhren-Halter
  p.rect(MX + 10, LAB.TUBE_Y - 3, MW - 20, 16, '#0c0918');
  p.rect(MX + 12, LAB.TUBE_Y - 1, MW - 24, 12, '#2a2d38');
  // Seitliche Spulen (Tesla) oben links/rechts
  for (const cx of [20, 460]) {
    p.rect(cx - 6, 30, 12, 10, '#0c0918');
    p.rect(cx - 5, 31, 10, 8, '#5a5f70');
    for (let y = 6; y < 30; y += 3) p.rect(cx - 3, y, 6, 2, '#c98a4a');
    p.rect(cx - 1, 4, 2, 26, '#8d5629');
    p.disc(cx, 4, 4, '#9aa0ac');
    p.disc(cx - 1, 3, 1, '#ffffff');
  }
}

/** Kapsel-Hintergrund für einen Spieler (dunkle Glaskapsel mit Metallrand) */
export function capsulePix(w: number, h: number, accent: string) {
  const p = new Pix(w, h);
  p.rect(0, 0, w, h, BZ_OUT);
  p.rect(1, 1, w - 2, h - 2, '#3a3f4e');
  p.rect(2, 2, w - 4, h - 4, '#161228');
  p.rect(2, 2, 3, h - 4, accent);
  p.hline(5, 2, w - 7, '#262040');
  return p;
}

/** Herz (9 × 8): voll oder leer */
export function heartPix(full: boolean) {
  const p = new Pix(9, 8);
  const c = full ? '#ff4f6a' : '#3a3450';
  p.map(0, 0, ['.OO...OO.', 'OccO.OccO', 'OcccOcccO', 'OcccccccO', '.OcccccO.', '..OcccO..', '...OcO...', '....O....'], { O: BZ_OUT, c });
  if (full) p.px(2, 2, '#ffd0d8');
  return p;
}

/** Haken bzw. Kreuz (11 × 11) für Lampen und den ✓-Regen */
export function markPix(ok: boolean) {
  const p = new Pix(11, 11);
  const rows = ok
    ? ['..........O', '.........Oc', '........Occ', '.O.....Occ.', 'OcO...Occ..', 'OccO.Occ...', '.OccOcc....', '..Occcc....', '...Occ.....', '....O......', '...........']
    : ['OO.......OO', 'OcO.....OcO', '.OcO...OcO.', '..OcO.OcO..', '...OcOcO...', '....OcO....', '...OcOcO...', '..OcO.OcO..', '.OcO...OcO.', 'OcO.....OcO', 'OO.......OO'];
  p.map(0, 0, rows, { O: BZ_OUT, c: ok ? '#7ef08a' : '#ff6a5a' });
  return p;
}

/** Stern (7 × 7) vor den Punkten */
export function starPix() {
  const p = new Pix(7, 7);
  p.map(0, 0, ['...c...', '..ccc..', 'ccccccc', '.ccccc.', '..ccc..', '.cc.cc.', 'c.....c'], { c: '#ffd25e' });
  return p;
}

/** Glühbirne der Lauflicht-Kette (5 × 5) */
export function chaserPix(c: string) {
  const p = new Pix(5, 5);
  p.disc(2.5, 2.5, 2.5, c);
  p.px(1, 1, '#ffffff');
  return p;
}
