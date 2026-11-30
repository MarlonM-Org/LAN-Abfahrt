/**
 * Blitz-Chaos (à la WarioWare): Alle spielen gleichzeitig am eigenen Handy eine Folge von Mikrospielen à 3–5 s.
 * Vor jedem ein Ein-Wort-Befehl („TIPPEN!“, „KIPPEN!“ …), wer es nicht schafft, verliert ein Leben (3 Leben). Alle
 * fünf Runden eine Boss-Runde (länger, schwerer, +3 Punkte), danach steigt das Tempo. Letzter Überlebender gewinnt.
 *
 * Hier liegt alles, was Server, Handy, TV und Bots gleich rechnen müssen: Konstanten, die Parameter jedes Mikrospiels
 * (würfelt nur der Server), die Eingabe-Formate, die Plausibilitätsprüfung (`blitzSanitize`) und die Erfolgsregel
 * (`blitzJudge`) samt kleiner Simulationen (Kugel, Korb, Fliegen, Ballon …). Das Handy rechnet mit derselben Regel
 * eine sofortige Rückmeldung vor, entscheiden tut der Server: Er prüft jede Eingabe (Zeitstempel, Anzahl, Tempo,
 * Reaktionszeit ≥ 80 ms) und wertet sie selbst aus. Spielfeld der Mikrospiele: 120 × 160 (hochkant).
 */
import type { SpectatorInfo } from './spectator';

export const BLITZ_W = 120;
export const BLITZ_H = 160;

export const BLITZ = {
  LIVES: 3,
  COUNTDOWN_MS: 3000,
  /** Befehl groß zeigen, bevor die Eingabe zählt (pro Tempo-Stufe etwas kürzer) */
  CMD_MS: 1400,
  CMD_STEP_MS: 90,
  BOSS_CMD_MS: 2300,
  /** ✓/✗ und Herzen nach jeder Runde */
  RESULT_MS: 1600,
  RESULT_STEP_MS: 70,
  /** „SCHNELLER!“ nach jeder Boss-Runde */
  SPEED_MS: 1900,
  /** Alle gleichzeitig auf dem letzten Leben daneben → niemand fliegt, kurze Ansage länger */
  MERCY_MS: 900,
  /** So lange nach Ablauf darf die letzte Eingabe noch eintrudeln (WLAN) */
  GRACE_MS: 600,
  /** Alle haben entschieden → so viel später geht es weiter (✓-Regen sehen) */
  EARLY_MS: 450,
  END_MS: 4200,
  BOSS_EVERY: 5,
  TEMPO_MAX: 5,
  /** Dauer-Faktor je Tempo-Stufe */
  TEMPO_DUR: [1, 0.88, 0.78, 0.7, 0.63, 0.57] as readonly number[],
  BOSS_DUR: 1.7,
  BOSS_PTS: 3,
  /** Sicherheitsnetz: danach zählen Leben und Punkte */
  MAX_ROUNDS: 45,
  /** Schneller reagiert kein Mensch – frühere Antworten gelten als geraten bzw. unplausibel */
  MIN_REACT_MS: 80,
  /** Zeitstempel des Handys dürfen der Server-Uhr höchstens so weit „voraus“ sein */
  CLOCK_SLACK_MS: 150,
  /** Handy schickt seinen Stand zwischendurch so oft (falls die letzte Meldung verloren geht) */
  SEND_EVERY_MS: 600,
  /** Abtastung von Neigung/Korb am Handy */
  SAMPLE_MS: 33,
} as const;

export const blitzTempoFactor = (tempo: number) => BLITZ.TEMPO_DUR[Math.max(0, Math.min(BLITZ.TEMPO_MAX, tempo))];
export const blitzCmdMs = (tempo: number, boss: boolean) => (boss ? BLITZ.BOSS_CMD_MS : BLITZ.CMD_MS - BLITZ.CMD_STEP_MS * Math.min(BLITZ.TEMPO_MAX, tempo));
export const blitzResultMs = (tempo: number) => BLITZ.RESULT_MS - BLITZ.RESULT_STEP_MS * Math.min(BLITZ.TEMPO_MAX, tempo);
/** Runde `round` (ab 1) ist eine Boss-Runde? */
export const blitzIsBoss = (round: number) => round > 0 && round % BLITZ.BOSS_EVERY === 0;

// ------------------------------------------------------------------ Mikrospiele

export type BlitzId = 'birnen' | 'ballon' | 'fliege' | 'socken' | 'putzen' | 'toast' | 'flasche' | 'kugel' | 'knopf' | 'foto' | 'groesser' | 'zaehlen' | 'farbe' | 'fangen' | 'kurbel';

export interface BlitzMeta {
  /** Ein-Wort-Befehl (TV + Handy, groß) */
  cmd: string;
  /** Eine kurze Zeile darunter */
  hint: string;
  /** Hinweis, wenn das Handy keinen Bewegungssensor liefert (Schütteln/Kippen per Finger) */
  alt?: string;
  /** Grunddauer bei Tempo 0 (ms) */
  base: number;
  icon: string;
}

export const BLITZ_MICROS: Record<BlitzId, BlitzMeta> = {
  birnen: { cmd: 'TIPPEN!', hint: 'Alle Birnen anknipsen', base: 3500, icon: '💡' },
  ballon: { cmd: 'AUFPUMPEN!', hint: 'Ins Grüne – nicht platzen!', base: 4000, icon: '🎈' },
  fliege: { cmd: 'VERSCHEUCHEN!', hint: 'Wisch die Fliegen weg', base: 3800, icon: '🪰' },
  socken: { cmd: 'SORTIEREN!', hint: '◀ gestreift · gepunktet ▶', base: 4000, icon: '🧦' },
  putzen: { cmd: 'PUTZEN!', hint: 'Wisch das Fenster sauber', base: 4200, icon: '🧽' },
  toast: { cmd: 'HALTEN!', hint: 'Loslassen bei goldbraun', base: 4500, icon: '🍞' },
  flasche: { cmd: 'SCHÜTTELN!', hint: 'Bis der Korken knallt', alt: 'Flasche schnell reiben', base: 3600, icon: '🍾' },
  kugel: { cmd: 'KIPPEN!', hint: 'Kugel ins Loch kippen', alt: 'Daumen ziehen = kippen', base: 4500, icon: '🔮' },
  knopf: { cmd: 'NICHT DRÜCKEN!', hint: 'Finger weg vom Knopf!', base: 3000, icon: '🔴' },
  foto: { cmd: 'KNIPSEN!', hint: 'Sobald der Blitz zuckt', base: 4200, icon: '📸' },
  groesser: { cmd: 'GRÖSSER!', hint: 'Tipp die größere Zahl', base: 3300, icon: '🔢' },
  zaehlen: { cmd: 'ZÄHLEN!', hint: 'Wie viele Enten?', base: 4600, icon: '🦆' },
  farbe: { cmd: 'FARBE!', hint: 'Welche FARBE hat das Wort?', base: 3400, icon: '🎨' },
  fangen: { cmd: 'FANGEN!', hint: 'Korb schieben – alle Eier!', base: 4800, icon: '🥚' },
  kurbel: { cmd: 'AUFZIEHEN!', hint: 'Im Kreis wischen, Pfeil folgen', base: 4000, icon: '🔑' },
};

export const BLITZ_IDS = Object.keys(BLITZ_MICROS) as BlitzId[];
/** Diese Mikrospiele gibt es auch als Boss (länger, mehr Teile) */
export const BLITZ_BOSS_IDS: BlitzId[] = ['birnen', 'fliege', 'socken', 'putzen', 'fangen', 'flasche', 'kurbel'];
/** Rätsel: der TV zeigt keine Lösung vor */
export const BLITZ_PUZZLE_IDS: BlitzId[] = ['groesser', 'zaehlen', 'farbe'];
/** Brauchen (mit Sensor) den Bewegungssensor */
export const BLITZ_SENSOR_IDS: BlitzId[] = ['flasche', 'kugel'];

/** Geometrie der Mikrospiele im 120 × 160-Feld (Handy, TV und Server rechnen damit) */
export const BZ = {
  /** Glühbirnen: Trefferradius */
  BULB_HIT: 13,
  /** Wischen: Mindest- und Höchsttempo eines Abschnitts (px/ms) */
  SWIPE_MIN: 0.14,
  SWIPE_MAX: 4,
  FLY_HIT: 12,
  /** Fenster putzen: Raster 4 × 5 Felder à 24 px, Schwamm reicht 6 px über das Feld hinaus */
  GRID: { x: 12, y: 32, cols: 4, rows: 5, cell: 24, brush: 6 },
  KUGEL: { ACC: 260, FRICTION: 1.5, VMAX: 150, X0: 10, X1: 110, Y0: 26, Y1: 150, R: 4 },
  KNOPF: { x: 60, y: 98, r: 36 },
  /** GRÖSSER: zwei Karten */
  CARDS: [
    { x: 6, y: 46, w: 52, h: 76 },
    { x: 62, y: 46, w: 52, h: 76 },
  ],
  /** ZÄHLEN: drei Antwort-Knöpfe */
  ANSWERS: [
    { x: 6, y: 128, w: 32, h: 26 },
    { x: 44, y: 128, w: 32, h: 26 },
    { x: 82, y: 128, w: 32, h: 26 },
  ],
  /** FARBE: bis zu vier Farbfelder (2 × 2) */
  SWATCHES: [
    { x: 8, y: 84, w: 48, h: 32 },
    { x: 64, y: 84, w: 48, h: 32 },
    { x: 8, y: 122, w: 48, h: 32 },
    { x: 64, y: 122, w: 48, h: 32 },
  ],
  /** Eier: fallen von TOP bis LAND (Korbrand), Korb fängt bis HALF px neben der Mitte */
  FANGEN: { TOP: 30, LAND: 140, HALF: 15 },
  /** Socken: so weit muss man mindestens wischen (px im Feld) */
  SOCK_SWIPE: 16,
  /** Aufziehen: Mittelpunkt des Schlüssels, innen zählt nichts */
  KURBEL: { x: 60, y: 92, inner: 10 },
};

export const BLITZ_FARBEN = [
  { name: 'ROT', hex: '#e0503f' },
  { name: 'BLAU', hex: '#3f8fe0' },
  { name: 'GRÜN', hex: '#46b04a' },
  { name: 'GELB', hex: '#ffd25e' },
];

// ------------------------------------------------------------------ Parameter (würfelt der Server)

export interface BlitzPt {
  x: number;
  y: number;
}
export interface BlitzFly {
  x: number;
  y: number;
  /** Kreisbahn: Radius, Winkeltempo (rad/s, Vorzeichen = Richtung), Startwinkel */
  r: number;
  w: number;
  ph: number;
}
export interface BlitzDuck {
  y: number;
  /** Startposition, Tempo (px/s), schwimmt zwischen 12 und 108 hin und her */
  x: number;
  v: number;
}
export interface BlitzEgg {
  x: number;
  /** Fällt ab t0 (ms) mit v px/ms */
  t0: number;
  v: number;
}

export interface BlitzParamMap {
  birnen: { bulbs: BlitzPt[] };
  /** Pro Tipp +1, verliert `leak` pro s; am Ende zwischen need und need+slack, nie darüber (platzt) */
  ballon: { need: number; slack: number; leak: number };
  fliege: { flies: BlitzFly[] };
  /** 0 = gestreift (links), 1 = gepunktet (rechts) */
  socken: { socks: (0 | 1)[] };
  /** Schmutzige Felder (Index = Reihe × Spalten + Spalte) */
  putzen: { dirt: number[] };
  /** Bräune pro ms Halten, Zielbereich lo … hi (0 … 1) */
  toast: { speed: number; lo: number; hi: number };
  /** Summe der Schüttel-Stärke (je 100 ms 0 … 1,5) */
  flasche: { need: number };
  kugel: { bx: number; by: number; hx: number; hy: number; r: number };
  /** Welcher Lockruf auf dem Knopf steht */
  knopf: { lure: number };
  /** Blitz bei `at` ms, gilt `win` ms lang; `fakes` = Wetterleuchten (nicht knipsen!) */
  foto: { at: number; win: number; fakes: number[] };
  groesser: { a: string; b: string; va: number; vb: number };
  zaehlen: { ducks: BlitzDuck[]; opts: number[] };
  farbe: { word: number; ink: number; opts: number[] };
  fangen: { eggs: BlitzEgg[] };
  /** So viele Umdrehungen in Richtung `dir` (1 = Uhrzeigersinn) */
  kurbel: { turns: number; dir: 1 | -1 };
}

/** Eingaben – Zeiten in ms seit Spielbeginn am Handy, Koordinaten im 120 × 160-Feld */
export type BlitzTap = [x: number, y: number, t: number];
export type BlitzStroke = [x: number, y: number, t: number][];
export interface BlitzInputMap {
  birnen: { taps: BlitzTap[] };
  ballon: { taps: number[] };
  fliege: { sw: BlitzStroke[] };
  socken: { s: [dir: number, t: number][] };
  putzen: { sw: BlitzStroke[] };
  /** Finger drauf (d) und wieder weg (u) – nur das erste Mal zählt */
  toast: { d: number | null; u: number | null };
  /** Schüttel-Stärke je 100 ms; m = 's' Sensor, 'r' gerieben */
  flasche: { e: number[]; m: 's' | 'r' };
  /** Neigung (−1 … 1) mit Zeit; m = 's' Sensor, 't' Daumen */
  kugel: { s: [tx: number, ty: number, t: number][]; m: 's' | 't' };
  knopf: { taps: BlitzTap[] };
  foto: { taps: number[] };
  groesser: { pick: number | null; t: number };
  zaehlen: { pick: number | null; t: number };
  farbe: { pick: number | null; t: number };
  /** Korb-Position mit Zeit */
  fangen: { s: [x: number, t: number][] };
  kurbel: { sw: BlitzStroke[] };
}

export type BlitzMicro = { [K in BlitzId]: { id: K; seq: number; dur: number; boss: boolean; p: BlitzParamMap[K] } }[BlitzId];
export type BlitzInput<K extends BlitzId = BlitzId> = BlitzInputMap[K];
export type BlitzVerdict = 'ok' | 'fail' | 'open';

/** Was das Handy schickt (`mini:input` Action `res`) */
export interface BlitzPayload {
  seq: number;
  /** Eigene Spielzeit beim Senden (ms) – bis dahin gilt die Eingabe */
  te: number;
  i: unknown;
}

export function blitzEmpty<K extends BlitzId>(id: K): BlitzInputMap[K] {
  const e: { [P in BlitzId]: BlitzInputMap[P] } = {
    birnen: { taps: [] },
    ballon: { taps: [] },
    fliege: { sw: [] },
    socken: { s: [] },
    putzen: { sw: [] },
    toast: { d: null, u: null },
    flasche: { e: [], m: 's' },
    kugel: { s: [], m: 's' },
    knopf: { taps: [] },
    foto: { taps: [] },
    groesser: { pick: null, t: 0 },
    zaehlen: { pick: null, t: 0 },
    farbe: { pick: null, t: 0 },
    fangen: { s: [] },
    kurbel: { sw: [] },
  };
  return e[id];
}

// ------------------------------------------------------------------ Zustand

export interface BlitzPlayer {
  lives: number;
  alive: boolean;
  /** Geschaffte Mikrospiele (Boss zählt 3) */
  pts: number;
  /** Ergebnis der laufenden Runde: null = spielt noch */
  v: 'ok' | 'fail' | null;
  /** Serie geschaffter Runden */
  streak: number;
  /** In welcher Runde rausgeflogen (0 = noch dabei) */
  out: number;
  place: number | null;
  /** Verbindung weg: setzt aus, verliert nichts (nach 15 s raus) */
  away?: boolean;
}

export type BlitzSub = 'countdown' | 'cmd' | 'play' | 'result' | 'speed' | 'over';

export interface BlitzState {
  sub: BlitzSub;
  endsIn: number;
  round: number;
  tempo: number;
  practice: boolean;
  micro: BlitzMicro | null;
  players: Record<string, BlitzPlayer>;
  /** Runde vorbei: wer ein Leben verloren hat, wer dabei rausgeflogen ist */
  lost: string[];
  outNow: string[];
  /** Alle gleichzeitig auf dem letzten Leben daneben → niemand fliegt raus */
  mercy: boolean;
  winner: string | null;
  spectator: SpectatorInfo;
}

// ------------------------------------------------------------------ Kleine Rechen-Helfer

const sq = (v: number) => v * v;
const dist = (ax: number, ay: number, bx: number, by: number) => Math.sqrt(sq(ax - bx) + sq(ay - by));

/** Abstand Punkt → Strecke */
export function segDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  const k = l2 > 0 ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2)) : 0;
  return dist(px, py, x1 + dx * k, y1 + dy * k);
}

export const inRect = (r: { x: number; y: number; w: number; h: number }, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

// ------------------------------------------------------------------ Simulationen (Handy zeichnet damit, Server wertet damit)

export function birnenLit(p: BlitzParamMap['birnen'], taps: BlitzTap[], upto: number): (number | null)[] {
  return p.bulbs.map((b) => {
    for (const [x, y, t] of taps) if (t <= upto && dist(x, y, b.x, b.y) <= BZ.BULB_HIT) return t;
    return null;
  });
}

/** Ballon: Füllstand zur Zeit `upto` und ob/wann er geplatzt ist */
export function ballonLevel(p: BlitzParamMap['ballon'], taps: number[], upto: number): { level: number; burstAt: number | null } {
  let level = 0;
  let last = 0;
  for (const t of taps) {
    if (t > upto) break;
    level = Math.max(0, level - (p.leak * (t - last)) / 1000) + 1;
    last = t;
    if (level > p.need + p.slack) return { level, burstAt: t };
  }
  return { level: Math.max(0, level - (p.leak * (upto - last)) / 1000), burstAt: null };
}

export function flyPos(f: BlitzFly, t: number): BlitzPt {
  const a = f.ph + (f.w * t) / 1000;
  return { x: f.x + Math.cos(a) * f.r, y: f.y + Math.sin(a) * f.r * 0.7 };
}

/** Schnelle Wisch-Abschnitte (Tempo ≥ SWIPE_MIN) bis `upto`: [x1, y1, x2, y2, Mitte-Zeit] */
function fastSegments(sw: BlitzStroke[], upto: number): [number, number, number, number, number][] {
  const out: [number, number, number, number, number][] = [];
  for (const s of sw) {
    for (let i = 1; i < s.length; i++) {
      const [x1, y1, t1] = s[i - 1];
      const [x2, y2, t2] = s[i];
      if (t2 > upto) break;
      const dt = t2 - t1;
      if (dt <= 0) continue;
      if (dist(x1, y1, x2, y2) / dt < BZ.SWIPE_MIN) continue;
      out.push([x1, y1, x2, y2, (t1 + t2) / 2]);
    }
  }
  return out;
}

/** Fliegen: wann jede verscheucht wurde (null = sitzt noch) */
export function fliegeShoo(p: BlitzParamMap['fliege'], sw: BlitzStroke[], upto: number): (number | null)[] {
  const at: (number | null)[] = p.flies.map(() => null);
  for (const [x1, y1, x2, y2, tm] of fastSegments(sw, upto)) {
    p.flies.forEach((f, k) => {
      const cur = at[k];
      if (cur !== null && cur <= tm) return;
      const q = flyPos(f, tm);
      if (segDist(q.x, q.y, x1, y1, x2, y2) <= BZ.FLY_HIT) at[k] = tm;
    });
  }
  return at;
}

export const socksLeft = (p: BlitzParamMap['socken']) => p.socks.length;

/** Socken: wie viele richtig sortiert und ob einer falsch flog */
export function sockenRun(p: BlitzParamMap['socken'], s: [number, number][], upto: number): { done: number; wrongAt: number | null } {
  let done = 0;
  for (const [dir, t] of s) {
    if (t > upto || done >= p.socks.length) break;
    const want = p.socks[done] === 0 ? -1 : 1;
    if (dir !== want) return { done, wrongAt: t };
    done++;
  }
  return { done, wrongAt: null };
}

export function gridCell(i: number) {
  const G = BZ.GRID;
  const c = i % G.cols;
  const r = Math.floor(i / G.cols);
  return { x: G.x + c * G.cell, y: G.y + r * G.cell, w: G.cell, h: G.cell };
}

/** Fenster: welche schmutzigen Felder schon sauber sind (Schwamm-Spur, alle 3 px) */
export function putzenClean(p: BlitzParamMap['putzen'], sw: BlitzStroke[], upto: number): Set<number> {
  const G = BZ.GRID;
  const clean = new Set<number>();
  const cells = p.dirt.map((i) => ({ i, ...gridCell(i) }));
  const mark = (x: number, y: number) => {
    for (const c of cells) {
      if (!clean.has(c.i) && x >= c.x - G.brush && x <= c.x + c.w + G.brush && y >= c.y - G.brush && y <= c.y + c.h + G.brush) clean.add(c.i);
    }
  };
  for (const s of sw) {
    for (let i = 0; i < s.length; i++) {
      const [x2, y2, t2] = s[i];
      if (t2 > upto) break;
      if (i === 0) {
        mark(x2, y2);
        continue;
      }
      const [x1, y1] = s[i - 1];
      const n = Math.max(1, Math.ceil(dist(x1, y1, x2, y2) / 3));
      for (let k = 1; k <= n; k++) mark(x1 + ((x2 - x1) * k) / n, y1 + ((y2 - y1) * k) / n);
    }
  }
  return clean;
}

export function toastBraun(p: BlitzParamMap['toast'], inp: BlitzInputMap['toast'], upto: number): number {
  if (inp.d === null || inp.d > upto) return 0;
  const end = inp.u !== null && inp.u <= upto ? inp.u : upto;
  return Math.max(0, end - inp.d) * p.speed;
}

export const flascheSum = (e: number[], upto: number) => {
  let s = 0;
  for (let i = 0; i < e.length && i * 100 <= upto; i++) s += e[i];
  return s;
};

/** Neigungs-Kugel: feste Schritte (60 pro s), Neigung = letzter Messwert davor. Ergebnis inkl. Zeitpunkt „im Loch“ */
export function kugelSim(p: BlitzParamMap['kugel'], s: [number, number, number][], upto: number) {
  const K = BZ.KUGEL;
  const dt = 1 / 60;
  let x = p.bx;
  let y = p.by;
  let vx = 0;
  let vy = 0;
  let k = 0;
  let tx = 0;
  let ty = 0;
  const steps = Math.floor((upto * 60) / 1000);
  for (let i = 0; i < steps; i++) {
    const t = (i * 1000) / 60;
    while (k < s.length && s[k][2] <= t) {
      tx = s[k][0];
      ty = s[k][1];
      k++;
    }
    vx += tx * K.ACC * dt;
    vy += ty * K.ACC * dt;
    const f = 1 - K.FRICTION * dt;
    vx *= f;
    vy *= f;
    const sp = Math.sqrt(vx * vx + vy * vy);
    if (sp > K.VMAX) {
      vx = (vx / sp) * K.VMAX;
      vy = (vy / sp) * K.VMAX;
    }
    x += vx * dt;
    y += vy * dt;
    if (x < K.X0 + K.R) {
      x = K.X0 + K.R;
      vx = -vx * 0.4;
    } else if (x > K.X1 - K.R) {
      x = K.X1 - K.R;
      vx = -vx * 0.4;
    }
    if (y < K.Y0 + K.R) {
      y = K.Y0 + K.R;
      vy = -vy * 0.4;
    } else if (y > K.Y1 - K.R) {
      y = K.Y1 - K.R;
      vy = -vy * 0.4;
    }
    if (dist(x, y, p.hx, p.hy) < p.r - 1.5) return { x: p.hx, y: p.hy, vx: 0, vy: 0, inAt: t };
  }
  return { x, y, vx, vy, inAt: null as number | null };
}

export const eggLand = (e: BlitzEgg) => e.t0 + (BZ.FANGEN.LAND - BZ.FANGEN.TOP) / e.v;

export function basketAt(s: [number, number][], t: number): number {
  let x = BLITZ_W / 2;
  for (const [sx, st] of s) {
    if (st > t) break;
    x = sx;
  }
  return x;
}

export type EggState = 'wait' | 'fall' | 'ok' | 'miss';
export function fangenRun(p: BlitzParamMap['fangen'], s: [number, number][], upto: number): EggState[] {
  return p.eggs.map((e) => {
    const tl = eggLand(e);
    if (tl > upto) return e.t0 > upto ? 'wait' : 'fall';
    return Math.abs(basketAt(s, tl) - e.x) <= BZ.FANGEN.HALF ? 'ok' : 'miss';
  });
}

/** Aufziehen: gedrehter Winkel (rad) in Pfeil-Richtung, Rückwärtsdrehen zählt dagegen */
export function kurbelAngle(p: BlitzParamMap['kurbel'], sw: BlitzStroke[], upto: number): number {
  const K = BZ.KURBEL;
  let sum = 0;
  for (const s of sw) {
    for (let i = 1; i < s.length; i++) {
      const [x1, y1] = s[i - 1];
      const [x2, y2, t2] = s[i];
      if (t2 > upto) break;
      if (dist(x1, y1, K.x, K.y) < K.inner || dist(x2, y2, K.x, K.y) < K.inner) continue;
      let d = Math.atan2(y2 - K.y, x2 - K.x) - Math.atan2(y1 - K.y, x1 - K.x);
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      sum += d;
    }
  }
  // Bildschirm-y zeigt nach unten: positiver Winkel = im Uhrzeigersinn
  return sum * p.dir;
}

export const duckX = (d: BlitzDuck, t: number) => {
  // Hin und her zwischen 12 und 108 (Dreieckswelle)
  const span = 96;
  let u = (d.x - 12 + (d.v * t) / 1000) % (2 * span);
  if (u < 0) u += 2 * span;
  return { x: 12 + (u <= span ? u : 2 * span - u), right: u <= span };
};

export const knopfHit = (x: number, y: number) => dist(x, y, BZ.KNOPF.x, BZ.KNOPF.y) <= BZ.KNOPF.r;

// ------------------------------------------------------------------ Erfolgsregel

/**
 * Ergebnis einer Eingabe bis `upto` (ms Spielzeit). `end` = das Zeitfenster ist vorbei (dann gibt es kein 'open').
 * Server und Handy rufen dieselbe Funktion auf – der Server mit seinen eigenen Parametern und der geprüften Eingabe.
 */
export function blitzJudge(m: BlitzMicro, input: BlitzInput, upto: number, end: boolean): BlitzVerdict {
  const open: BlitzVerdict = end ? 'fail' : 'open';
  switch (m.id) {
    case 'birnen': {
      const inp = input as BlitzInputMap['birnen'];
      return birnenLit(m.p, inp.taps, upto).every((t) => t !== null) ? 'ok' : open;
    }
    case 'ballon': {
      const inp = input as BlitzInputMap['ballon'];
      const r = ballonLevel(m.p, inp.taps, end ? m.dur : upto);
      if (r.burstAt !== null) return 'fail';
      if (!end) return 'open';
      return r.level >= m.p.need && r.level <= m.p.need + m.p.slack ? 'ok' : 'fail';
    }
    case 'fliege': {
      const inp = input as BlitzInputMap['fliege'];
      return fliegeShoo(m.p, inp.sw, upto).every((t) => t !== null) ? 'ok' : open;
    }
    case 'socken': {
      const inp = input as BlitzInputMap['socken'];
      const r = sockenRun(m.p, inp.s, upto);
      if (r.wrongAt !== null) return 'fail';
      return r.done >= m.p.socks.length ? 'ok' : open;
    }
    case 'putzen': {
      const inp = input as BlitzInputMap['putzen'];
      return putzenClean(m.p, inp.sw, upto).size >= m.p.dirt.length ? 'ok' : open;
    }
    case 'toast': {
      const inp = input as BlitzInputMap['toast'];
      if (inp.d !== null && inp.u !== null && inp.u <= upto) {
        const b = toastBraun(m.p, inp, inp.u);
        return b >= m.p.lo && b <= m.p.hi ? 'ok' : 'fail';
      }
      // Noch gedrückt: verbrannt, sobald es über den Zielbereich geht
      if (inp.d !== null && toastBraun(m.p, inp, end ? m.dur : upto) > m.p.hi) return 'fail';
      return open;
    }
    case 'flasche': {
      const inp = input as BlitzInputMap['flasche'];
      return flascheSum(inp.e, upto) >= m.p.need ? 'ok' : open;
    }
    case 'kugel': {
      const inp = input as BlitzInputMap['kugel'];
      return kugelSim(m.p, inp.s, end ? m.dur : upto).inAt !== null ? 'ok' : open;
    }
    case 'knopf': {
      const inp = input as BlitzInputMap['knopf'];
      if (inp.taps.some(([x, y, t]) => t <= upto && knopfHit(x, y))) return 'fail';
      return end ? 'ok' : 'open';
    }
    case 'foto': {
      const inp = input as BlitzInputMap['foto'];
      const t = inp.taps.find((x) => x <= upto);
      if (t === undefined) return open;
      // Zu früh (auch aufs Wetterleuchten) oder zu spät
      if (t < m.p.at + BLITZ.MIN_REACT_MS) return 'fail';
      return t <= m.p.at + m.p.win ? 'ok' : 'fail';
    }
    case 'groesser': {
      const inp = input as BlitzInputMap['groesser'];
      if (inp.pick === null || inp.t > upto) return open;
      return (inp.pick === 0 ? m.p.va > m.p.vb : m.p.vb > m.p.va) ? 'ok' : 'fail';
    }
    case 'zaehlen': {
      const inp = input as BlitzInputMap['zaehlen'];
      if (inp.pick === null || inp.t > upto) return open;
      return m.p.opts[inp.pick] === m.p.ducks.length ? 'ok' : 'fail';
    }
    case 'farbe': {
      const inp = input as BlitzInputMap['farbe'];
      if (inp.pick === null || inp.t > upto) return open;
      return m.p.opts[inp.pick] === m.p.ink ? 'ok' : 'fail';
    }
    case 'fangen': {
      const inp = input as BlitzInputMap['fangen'];
      const st = fangenRun(m.p, inp.s, end ? m.dur : upto);
      if (st.includes('miss')) return 'fail';
      return st.every((x) => x === 'ok') ? 'ok' : open;
    }
    case 'kurbel': {
      const inp = input as BlitzInputMap['kurbel'];
      return kurbelAngle(m.p, inp.sw, upto) >= m.p.turns * 2 * Math.PI ? 'ok' : open;
    }
  }
}

// ------------------------------------------------------------------ Plausibilität (Server)

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Höchstens so viele Tipps pro Sekunde (zwei Daumen im Wechsel) */
const TAPS_PER_S = 20;
const MAX_STROKES = 16;
const MAX_STROKE_PTS = 80;
const MAX_POINTS = 600;

/**
 * Rohe Eingabe vom Handy prüfen und in die saubere Form bringen. `te` = Spielzeit des Handys beim Senden
 * (schon geprüft: ≤ Server-Zeit + Spielraum). Liefert null, wenn etwas nicht sein kann: Zeiten außerhalb von
 * 0 … te bzw. rückwärts, zu viele/zu schnelle Tipps, Wischen schneller als ein Finger, Antwort schneller als 80 ms,
 * Werte außerhalb des Felds – das zählt dann als nicht geschafft.
 */
export function blitzSanitize<K extends BlitzId>(id: K, raw: unknown, te: number): BlitzInputMap[K] | null {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!r) return null;
  const time = (t: unknown, min = 0): t is number => isNum(t) && t >= min && t <= te + 1;
  const sorted = (ts: number[]) => ts.every((t, i) => i === 0 || t >= ts[i - 1]);
  const inField = (x: unknown, y: unknown) => isNum(x) && isNum(y) && x >= -30 && x <= BLITZ_W + 30 && y >= -30 && y <= BLITZ_H + 30;
  const tapCap = Math.ceil(2 + (TAPS_PER_S * te) / 1000);

  const taps3 = (v: unknown): BlitzTap[] | null => {
    if (!Array.isArray(v) || v.length > tapCap) return null;
    const out: BlitzTap[] = [];
    for (const e of v) {
      if (!Array.isArray(e) || e.length !== 3 || !inField(e[0], e[1]) || !time(e[2])) return null;
      out.push([e[0], e[1], e[2]]);
    }
    return sorted(out.map((e) => e[2])) ? out : null;
  };
  const times = (v: unknown): number[] | null => {
    if (!Array.isArray(v) || v.length > tapCap || !v.every((t) => time(t))) return null;
    return sorted(v as number[]) ? [...(v as number[])] : null;
  };
  const strokes = (v: unknown): BlitzStroke[] | null => {
    if (!Array.isArray(v) || v.length > MAX_STROKES) return null;
    let total = 0;
    const out: BlitzStroke[] = [];
    for (const s of v) {
      if (!Array.isArray(s) || !s.length || s.length > MAX_STROKE_PTS) return null;
      total += s.length;
      const st: BlitzStroke = [];
      for (const e of s) {
        if (!Array.isArray(e) || e.length !== 3 || !inField(e[0], e[1]) || !time(e[2])) return null;
        const prev = st[st.length - 1];
        if (prev) {
          if (e[2] < prev[2]) return null;
          // Schneller als jeder Finger (oder Sprung ohne Zeit dazwischen)
          const d = dist(prev[0], prev[1], e[0], e[1]);
          if (d > 2 && d / Math.max(1, e[2] - prev[2]) > BZ.SWIPE_MAX) return null;
        }
        st.push([e[0], e[1], e[2]]);
      }
      out.push(st);
    }
    return total <= MAX_POINTS ? out : null;
  };
  const samples = <T extends number[]>(v: unknown, n: number, ok: (e: number[]) => boolean): T[] | null => {
    if (!Array.isArray(v) || v.length > Math.ceil(te / 20) + 5) return null;
    const out: T[] = [];
    for (const e of v) {
      if (!Array.isArray(e) || e.length !== n || !e.every(isNum) || !time(e[n - 1]) || !ok(e)) return null;
      out.push([...e] as T);
    }
    return sorted(out.map((e) => e[n - 1])) ? out : null;
  };
  const pick = (count: number): { pick: number | null; t: number } | null => {
    if (r.pick === null || r.pick === undefined) return { pick: null, t: 0 };
    if (!isNum(r.pick) || !Number.isInteger(r.pick) || r.pick < 0 || r.pick >= count) return null;
    // Antwort schneller als ein Mensch reagieren kann → geraten/geschummelt
    if (!time(r.t, BLITZ.MIN_REACT_MS)) return null;
    return { pick: r.pick, t: r.t as number };
  };

  let out: unknown = null;
  switch (id) {
    case 'birnen':
    case 'knopf': {
      const taps = taps3(r.taps);
      out = taps && { taps };
      break;
    }
    case 'ballon':
    case 'foto': {
      const taps = times(r.taps);
      out = taps && { taps };
      break;
    }
    case 'fliege':
    case 'putzen':
    case 'kurbel': {
      const sw = strokes(r.sw);
      out = sw && { sw };
      break;
    }
    case 'socken': {
      const s = samples<[number, number]>(r.s, 2, (e) => e[0] === -1 || e[0] === 1);
      if (!s) break;
      // Zwei Socken schneller als 80 ms nacheinander (oder die erste) schafft kein Daumen
      if (s.some((e, i) => e[1] - (i ? s[i - 1][1] : 0) < BLITZ.MIN_REACT_MS)) break;
      out = { s };
      break;
    }
    case 'toast': {
      const d = r.d === null || r.d === undefined ? null : r.d;
      const u = r.u === null || r.u === undefined ? null : r.u;
      if (d !== null && !time(d)) break;
      if (u !== null && (d === null || !time(u) || (u as number) < (d as number))) break;
      out = { d, u };
      break;
    }
    case 'flasche': {
      const e = r.e;
      if (!Array.isArray(e) || e.length > Math.floor(te / 100) + 2 || !e.every((x) => isNum(x) && x >= 0 && x <= 1.5)) break;
      out = { e: [...e], m: r.m === 'r' ? 'r' : 's' };
      break;
    }
    case 'kugel': {
      const s = samples<[number, number, number]>(r.s, 3, (e) => Math.abs(e[0]) <= 1.001 && Math.abs(e[1]) <= 1.001);
      out = s && { s, m: r.m === 't' ? 't' : 's' };
      break;
    }
    case 'fangen': {
      const s = samples<[number, number]>(r.s, 2, (e) => e[0] >= 0 && e[0] <= BLITZ_W);
      out = s && { s };
      break;
    }
    case 'groesser':
      out = pick(2);
      break;
    case 'zaehlen':
      out = pick(3);
      break;
    case 'farbe':
      out = pick(4);
      break;
  }
  return (out as BlitzInputMap[K] | null) ?? null;
}

/** Für Anzeigen: Ergebnis-Zeile im Endstand */
export const blitzLivesText = (n: number) => (n > 0 ? '❤'.repeat(n) : '💔');
