import type { FieldType, Point } from './types';

/**
 * Spielbretter der Party als Themenwelten (Party 3.0, Stufe 2): Jedes Brett hat seinen eigenen Wege-Graphen
 * (`fields` mit `next`), eine Gabelung mit langem Weg und Abkürzung, ein Teleport-Paar (Gartenbahn, Fähre, Seilbahn),
 * Startfeld, erste Bar, Platz für die Tafel am TV und die Namen für Handy, TV und Sprecher. Die Spielregeln
 * (Felder, Items, Blitz, Showdown …) sind auf allen Brettern gleich – nur die Ereignisse sind je Brett eigene
 * (`server/brettEvents.ts`), die Kulisse zeichnet `client/art/boards.ts`.
 *
 * Feldnummern sind pro Brett: `next[0]` folgt dem Rundweg (an der Gabelung = langer Weg), `next[1]` ist die Abkürzung.
 * Wege-Helfer (`fieldSteps`, `prevField`, `bahnPartner`) bekommen deshalb immer das Brett mit.
 */

export type BoardId = 'garten' | 'hafen' | 'berg';
/** Wahl in der Party-Einstellung: ein Brett oder „Zufall“ (nicht dasselbe wie beim letzten Mal) */
export type BoardPick = BoardId | 'zufall';

export interface BoardField {
  x: number;
  y: number;
  type: FieldType;
  /** Mögliche nächste Felder; an der Gabelung [langer Weg, Abkürzung] */
  next: number[];
}

/** Gabelung: langer Weg (`next[0]`) oder Abkürzung (`next[1]`), beide treffen sich an `merge` wieder */
export interface BoardFork {
  at: number;
  merge: number;
  /** Felder des langen Wegs bzw. der Abkürzung zwischen Gabelung und Einmündung */
  long: number[];
  short: number[];
  /** Knöpfe am Handy */
  shortLabel: { icon: string; title: string };
  longLabel: { icon: string; title: string };
  /** „Abkürzung oder langer Weg?“ */
  question: string;
  /** „nimmt die Abkürzung!“ / „nimmt den langen Weg.“ */
  shortSay: string;
  longSay: string;
}

/** Teleport-Paar (Typ `bahn`): gegen Münzen von einer Station zur anderen – Name immer weiblich („an der …“, „mit der …“) */
export interface BoardTeleport {
  fields: [number, number];
  name: string;
  icon: string;
  /** Handy: wohin die Fahrt geht („zur anderen Station – eine halbe Runde weiter“) */
  desc: string;
}

export interface BoardDef {
  id: BoardId;
  /** „Gartenfest“ */
  name: string;
  icon: string;
  /** Ein kurzer Satz für die Brett-Wahl */
  desc: string;
  /** „Willkommen zum Gartenfest!“ */
  welcome: string;
  /** Für den Sprecher: „Wer gewinnt das Gartenfest?“ */
  party: string;
  fields: BoardField[];
  start: number;
  fork: BoardFork;
  teleport: BoardTeleport;
  /** Erste Bar (in Reichweite der ersten Würfe) – eins davon per Zufall */
  firstBar: number[];
  /** Tafel mit dem Spielstand am TV (links oben): x bei 1 bzw. 2 Spalten, y – dort liegt kein Feld darunter */
  panel: { x1: number; x2: number; y: number };
  /**
   * Zeitplan der Kurzparty: so viele Minuten dauert die Brett-Phase einer Runde hier länger als `PARTY_PLAN.boardMin`
   * (mehr Entscheidungen früh im Weg) – `npm run test:party` misst es nach.
   */
  planExtraMin: number;
  // ------------------------------------------------ abgeleitet (makeBoard)
  pos: Point[];
  types: FieldType[];
  /** Rundweg über `next[0]` ab dem Start (inkl. langem Weg) */
  loop: number[];
  /** Vorgänger (Windstoß/Nebelhorn pusten zurück): auf dem Rundweg der Rundweg-Vorgänger, sonst der einzige Vorgänger */
  prev: number[];
  /** Wo die Bar stehen darf: blaue Felder des Rundwegs (nie auf der Abkürzung) */
  barFields: number[];
}

type RawBoard = Omit<BoardDef, 'pos' | 'types' | 'loop' | 'prev' | 'barFields'>;

function makeBoard(raw: RawBoard): BoardDef {
  const f = raw.fields;
  const loop: number[] = [];
  const onLoop = new Set<number>();
  for (let i = raw.start; !onLoop.has(i) && f[i] && loop.length <= f.length; i = f[i].next[0]) {
    loop.push(i);
    onLoop.add(i);
  }
  const prev = f.map((_, i) => {
    const k = loop.indexOf(i);
    if (k >= 0) return loop[(k + loop.length - 1) % loop.length];
    return f.findIndex((o) => o.next.includes(i));
  });
  return {
    ...raw,
    pos: f.map((p) => ({ x: p.x, y: p.y })),
    types: f.map((p) => p.type),
    loop,
    prev,
    barFields: loop.filter((i) => f[i].type === 'blue').sort((a, b) => a - b),
  };
}

// ------------------------------------------------------------------ Gartenfest (unverändert seit Stufe 3/4)

/**
 * Gartenfest: Rundweg am Rand der 480 × 270-Welt (0–23, Start oben links, im Uhrzeigersinn) und eine Abkürzung
 * durch den Garten (24–27): An der Gabelung (Feld 12, unten rechts) führt der lange Weg über die untere Reihe
 * (Bar, Ereignis, Duell, Blitz, zwei rote Felder), die Abkürzung spart drei Felder, hat aber auch ein rotes Feld und keine Bar.
 * Dazu je zwei Blitz-Felder (7, 18), Showdown-Felder (9, 11 – im ersten Umlauf, damit sie auch in der Kurzparty
 * vorkommen) und die Gartenbahn-Stationen (10 ↔ 22).
 */
const GARTEN_SIZE = 24;
const GARTEN_FORK = 12;
const GARTEN_MERGE = 20;
const gartenFields: BoardField[] = (() => {
  const pts: Point[] = [];
  const left = 36, right = 444, top = 80, bottom = 252;
  const stepX = (right - left) / 8;
  const stepY = (bottom - top) / 4;
  for (let i = 0; i <= 8; i++) pts.push({ x: left + i * stepX, y: top });
  for (let i = 1; i <= 3; i++) pts.push({ x: right, y: top + i * stepY });
  for (let i = 0; i <= 8; i++) pts.push({ x: right - i * stepX, y: bottom });
  for (let i = 1; i <= 3; i++) pts.push({ x: left, y: bottom - i * stepY });
  // Abkürzung durch den Garten
  pts.push({ x: 392, y: 222 }, { x: 300, y: 220 }, { x: 208, y: 220 }, { x: 116, y: 222 });
  const types: Record<number, FieldType> = {
    0: 'start', 2: 'shop', 3: 'event', 4: 'red', 6: 'duel', 7: 'blitz', 9: 'showdown', 10: 'bahn', 11: 'showdown',
    14: 'red', 15: 'event', 17: 'duel', 18: 'blitz', 19: 'red', 21: 'event', 22: 'bahn', 25: 'red',
  };
  return pts.map((p, i) => {
    let next: number[];
    if (i === GARTEN_FORK) next = [i + 1, GARTEN_SIZE];
    else if (i < GARTEN_SIZE) next = [(i + 1) % GARTEN_SIZE];
    else if (i === pts.length - 1) next = [GARTEN_MERGE];
    else next = [i + 1];
    return { x: p.x, y: p.y, type: types[i] ?? 'blue', next };
  });
})();

const GARTEN = makeBoard({
  id: 'garten',
  name: 'Gartenfest',
  icon: '🌷',
  desc: 'Landhaus-Garten mit Gartenbahn',
  welcome: 'Willkommen zum Gartenfest!',
  party: 'das Gartenfest',
  fields: gartenFields,
  start: 0,
  fork: {
    at: GARTEN_FORK,
    merge: GARTEN_MERGE,
    long: [13, 14, 15, 16, 17, 18, 19],
    short: [24, 25, 26, 27],
    shortLabel: { icon: '🏃', title: 'Abkürzung' },
    longLabel: { icon: '🍹', title: 'Langer Weg' },
    question: 'Abkürzung oder langer Weg?',
    shortSay: 'nimmt die Abkürzung!',
    longSay: 'nimmt den langen Weg.',
  },
  teleport: { fields: [10, 22], name: 'Gartenbahn', icon: '🚂', desc: 'zur anderen Station – eine halbe Runde weiter' },
  firstBar: [5, 8],
  panel: { x1: 214, x2: 168, y: 92 },
  planExtraMin: 0,
});

// ------------------------------------------------------------------ Hafenstadt bei Nacht

/** Felder aus einer Liste [x, y, Typ] – `next` kommt aus `links` (Standard: das nächste in der Liste) */
function fieldsOf(list: [number, number, FieldType][], links: Record<number, number[]>): BoardField[] {
  return list.map(([x, y, type], i) => ({ x, y, type, next: links[i] ?? [i + 1] }));
}

/**
 * Hafenstadt bei Nacht: Rundweg um das Hafenbecken im Uhrzeigersinn – oben die Lagerhallen-Straße (Start bei der
 * Hafenmeisterei), rechts der Kai mit den Kränen, unten am Leuchtturm vorbei die Kaimauer, links der Fischmarkt.
 * Die Fähre pendelt quer übers Becken (Anleger Nord 4 ↔ Süd 16). An der Gabelung (19, unten links) geht der lange
 * Weg außen um den Fischmarkt (20–23), die Kistengasse (25–26) spart zwei Felder, hat aber ein rotes.
 */
const HAFEN = makeBoard({
  id: 'hafen',
  name: 'Hafenstadt bei Nacht',
  icon: '⚓',
  desc: 'Kaimauern, Kräne, Fähre übers Becken',
  welcome: 'Willkommen in der Hafenstadt!',
  party: 'die Hafennacht',
  fields: fieldsOf(
    [
      [60, 84, 'start'], // 0 Hafenmeisterei
      [106, 80, 'blue'],
      [152, 78, 'shop'],
      [198, 78, 'event'],
      [244, 78, 'bahn'], // 4 Anleger Nord
      [290, 78, 'blue'],
      [336, 80, 'duel'],
      [382, 82, 'blitz'],
      [438, 104, 'blue'], // 8 Ecke am Kran
      [458, 140, 'showdown'],
      [462, 176, 'red'],
      [452, 212, 'showdown'],
      [424, 242, 'blue'], // 12 am Leuchtturm
      [380, 254, 'blue'],
      [334, 256, 'event'],
      [288, 256, 'blue'],
      [242, 256, 'bahn'], // 16 Anleger Süd
      [196, 256, 'duel'],
      [150, 254, 'blitz'],
      [106, 246, 'blue'], // 19 Gabelung
      [62, 256, 'red'], // 20–23 außen um den Fischmarkt
      [26, 236, 'blue'],
      [18, 198, 'event'],
      [22, 160, 'red'],
      [44, 124, 'blue'], // 24 Einmündung
      [102, 206, 'red'], // 25–26 Kistengasse
      [94, 166, 'blue'],
    ],
    { 19: [20, 25], 24: [0], 26: [24] },
  ),
  start: 0,
  fork: {
    at: 19,
    merge: 24,
    long: [20, 21, 22, 23],
    short: [25, 26],
    shortLabel: { icon: '📦', title: 'Kistengasse' },
    longLabel: { icon: '🐟', title: 'Fischmarkt' },
    question: 'Kistengasse oder Fischmarkt?',
    shortSay: 'nimmt die Kistengasse!',
    longSay: 'geht über den Fischmarkt.',
  },
  teleport: { fields: [4, 16], name: 'Fähre', icon: '⛴️', desc: 'quer übers Hafenbecken zum anderen Anleger' },
  firstBar: [5, 8],
  panel: { x1: 214, x2: 168, y: 92 },
  planExtraMin: 0,
});

// ------------------------------------------------------------------ Berghütte

/**
 * Berghütte: Rundweg gegen den Uhrzeigersinn – unten über die Almwiese (Start am Parkplatz), an der Gabelung (8)
 * rechts die Serpentinen hinauf (9–13) oder steil über den Klettersteig (24–25, spart drei Felder, ein rotes),
 * oben am Gipfelkreuz (14) über den Grat zur Hütte und links hinunter ins Tal. Die Seilbahn fährt von der
 * Talstation (4) zur Bergstation (16) und zurück. Die Tafel steht hier weiter links (rechts liegen die Serpentinen).
 */
const BERG = makeBoard({
  id: 'berg',
  name: 'Berghütte',
  icon: '🏔️',
  desc: 'Serpentinen, Klettersteig, Seilbahn',
  welcome: 'Willkommen auf der Berghütte!',
  party: 'den Hüttenabend',
  fields: fieldsOf(
    [
      [38, 246, 'start'], // 0 Parkplatz im Tal
      [86, 252, 'blue'],
      [134, 254, 'shop'],
      [182, 254, 'event'],
      [230, 254, 'bahn'], // 4 Talstation
      [278, 254, 'blue'],
      [326, 252, 'duel'],
      [374, 246, 'blitz'],
      [424, 232, 'blue'], // 8 Gabelung
      [386, 208, 'showdown'], // 9–13 Serpentinen
      [430, 186, 'red'],
      [390, 162, 'event'],
      [432, 138, 'showdown'],
      [394, 112, 'blue'],
      [430, 84, 'blue'], // 14 Gipfel (Einmündung)
      [380, 80, 'duel'],
      [330, 78, 'bahn'], // 16 Bergstation
      [278, 78, 'red'],
      [226, 78, 'blitz'],
      [174, 82, 'blue'],
      [122, 90, 'event'], // 20 an der Hütte
      [72, 108, 'red'],
      [36, 146, 'blue'],
      [26, 190, 'blue'],
      [462, 186, 'red'], // 24–25 Klettersteig
      [464, 130, 'blue'],
    ],
    { 8: [9, 24], 13: [14], 23: [0], 25: [14] },
  ),
  start: 0,
  fork: {
    at: 8,
    merge: 14,
    long: [9, 10, 11, 12, 13],
    short: [24, 25],
    shortLabel: { icon: '🧗', title: 'Klettersteig' },
    longLabel: { icon: '🥾', title: 'Serpentinen' },
    question: 'Klettersteig oder Serpentinen?',
    shortSay: 'nimmt den Klettersteig!',
    longSay: 'nimmt die Serpentinen.',
  },
  teleport: { fields: [4, 16], name: 'Seilbahn', icon: '🚡', desc: 'zur anderen Station – Tal ↔ Gipfel' },
  firstBar: [5, 8],
  panel: { x1: 120, x2: 88, y: 100 },
  // Die Gabelung liegt früh (Feld 8): im Schnitt rund eine Entscheidung mehr pro Runde als im Gartenfest
  planExtraMin: 0.1,
});

export const BOARDS: Record<BoardId, BoardDef> = { garten: GARTEN, hafen: HAFEN, berg: BERG };
export const BOARD_IDS = Object.keys(BOARDS) as BoardId[];
export const isBoardId = (v: unknown): v is BoardId => typeof v === 'string' && v in BOARDS;
export const boardDef = (id: unknown): BoardDef => (isBoardId(id) ? BOARDS[id] : GARTEN);
export const asBoardPick = (v: unknown): BoardPick => (v === 'zufall' || isBoardId(v) ? v : 'zufall');

/** Karten der Brett-Wahl (Party-Einstellung): die Bretter und „Zufall“ */
export const BOARD_PICKS: { id: BoardPick; name: string; short: string; icon: string; desc: string }[] = [
  ...BOARD_IDS.map((id) => ({ id, name: BOARDS[id].name, short: BOARDS[id].name.replace(/ bei Nacht$/, ''), icon: BOARDS[id].icon, desc: BOARDS[id].desc })),
  { id: 'zufall', name: 'Zufall', short: 'Zufall', icon: '🎲', desc: 'Jedes Mal ein anderes Brett' },
];

/** „Zufall“ auflösen: nicht dasselbe Brett wie zuletzt */
export function resolveBoardPick(pick: BoardPick, last: BoardId | null, rnd = Math.random): BoardId {
  if (pick !== 'zufall') return pick;
  const pool = BOARD_IDS.filter((id) => id !== last);
  return pool[Math.floor(rnd() * pool.length)] ?? 'garten';
}

// ------------------------------------------------------------------ Wege-Helfer

/** Vorgänger eines Felds (Windstoß pustet zurück): Rundweg rückwärts, Abkürzung zurück zur Gabelung */
export const prevField = (b: BoardDef, i: number): number => b.prev[i] ?? b.start;

/** Partner-Station des Teleports */
export const bahnPartner = (b: BoardDef, i: number): number => (i === b.teleport.fields[0] ? b.teleport.fields[1] : b.teleport.fields[0]);

/** Kürzester Weg (Felder) von `from` nach `to` vorwärts über den Wege-Graphen (Gabelung: beide Wege) – -1 = unerreichbar */
export function fieldSteps(b: BoardDef, from: number, to: number): number {
  if (from === to) return 0;
  const seen = new Set([from]);
  let front = [from];
  for (let d = 1; d <= b.fields.length; d++) {
    const nextFront: number[] = [];
    for (const f of front) {
      for (const n of b.fields[f]?.next ?? []) {
        if (n === to) return d;
        if (!seen.has(n)) {
          seen.add(n);
          nextFront.push(n);
        }
      }
    }
    front = nextFront;
  }
  return -1;
}

const COUNT_WORDS = ['kein', 'ein', 'zwei', 'drei', 'vier', 'fünf'];
const redText = (n: number) => (n === 1 ? 'ein rotes Feld' : `${COUNT_WORDS[n] ?? n} rote Felder`);
const SPECIAL_NAMES: [FieldType, string][] = [['event', 'Ereignis'], ['duel', 'Duell'], ['blitz', 'Blitz'], ['showdown', 'Showdown'], ['shop', 'Kiosk'], ['bahn', 'Station']];

/**
 * Was am Handy unter den Knöpfen der Gabelung steht – aus dem Wege-Graphen: Abkürzung „3 Felder kürzer · ein rotes
 * Feld · keine Bar“, langer Weg „Ereignis · Duell · Blitz · zwei rote Felder“ (davor steht, ob die Bar dort ist).
 */
export function forkInfo(b: BoardDef): { short: string; long: string } {
  const describe = (ids: number[]) => {
    const types = ids.map((i) => b.types[i]);
    const reds = types.filter((t) => t === 'red').length;
    const special = SPECIAL_NAMES.filter(([t]) => types.includes(t)).map(([, n]) => n);
    return { reds, special };
  };
  const s = describe(b.fork.short);
  const l = describe(b.fork.long);
  const saved = b.fork.long.length - b.fork.short.length;
  return {
    short: [`${saved} ${saved === 1 ? 'Feld' : 'Felder'} kürzer`, ...s.special, s.reds ? redText(s.reds) : 'kein rotes Feld', 'keine Bar'].join(' · '),
    long: [...l.special, ...(l.reds ? [redText(l.reds)] : [])].join(' · '),
  };
}

// ------------------------------------------------------------------ Prüfung (Tests)

/**
 * Ist das Brett spielbar? Liefert die Probleme als Text (leer = in Ordnung): jedes Feld von überall erreichbar
 * (keine Sackgasse ohne Rückweg), Nachfolger gültig, Gabelung mit zwei Wegen, die sich wieder treffen, Teleport-Paar
 * auf dem Rundweg, alle Spezialfelder da, genug Plätze für die Bar, Felder im Bild, nicht übereinander und nicht unter
 * der Tafel bzw. der Kopfzeile am TV.
 */
export function boardProblems(b: BoardDef): string[] {
  const out: string[] = [];
  const n = b.fields.length;
  b.fields.forEach((f, i) => {
    if (!f.next.length || f.next.some((k) => !Number.isInteger(k) || k < 0 || k >= n || k === i)) out.push(`Feld ${i}: ungültige Nachfolger ${JSON.stringify(f.next)}`);
    if (f.next.length > 1 && i !== b.fork.at) out.push(`Feld ${i}: Gabelung, die nicht als Gabelung eingetragen ist`);
  });
  if (b.fields[b.fork.at]?.next.length !== 2) out.push('Gabelung hat keine zwei Wege');
  for (let a = 0; a < n; a++) for (let c = 0; c < n; c++) if (fieldSteps(b, a, c) < 0) out.push(`Feld ${c} von ${a} aus nicht erreichbar`);
  if (b.types[b.start] !== 'start') out.push('Startfeld hat nicht den Typ start');
  if (b.loop.length + b.fork.short.length !== n) out.push(`Rundweg (${b.loop.length}) + Abkürzung (${b.fork.short.length}) ≠ ${n} Felder`);
  const walk = (from: number, choice: 0 | 1) => {
    const path: number[] = [];
    let i = b.fields[from].next[choice];
    while (i !== b.fork.merge && path.length < n) (path.push(i), (i = b.fields[i].next[0]));
    return path;
  };
  if (JSON.stringify(walk(b.fork.at, 0)) !== JSON.stringify(b.fork.long)) out.push(`langer Weg ist ${JSON.stringify(walk(b.fork.at, 0))}`);
  if (JSON.stringify(walk(b.fork.at, 1)) !== JSON.stringify(b.fork.short)) out.push(`Abkürzung ist ${JSON.stringify(walk(b.fork.at, 1))}`);
  if (b.fork.short.length >= b.fork.long.length) out.push('Abkürzung ist nicht kürzer');
  if (b.fork.short.some((i) => b.loop.includes(i))) out.push('Abkürzung liegt auf dem Rundweg');
  const [t0, t1] = b.teleport.fields;
  if (t0 === t1 || b.types[t0] !== 'bahn' || b.types[t1] !== 'bahn' || !b.loop.includes(t0) || !b.loop.includes(t1)) out.push('Teleport-Paar ungültig');
  if (b.types.filter((t) => t === 'bahn').length !== 2) out.push('nicht genau zwei Stationen');
  const half = b.loop.length / 2;
  const there = fieldSteps(b, t0, t1), back = fieldSteps(b, t1, t0);
  if (Math.min(there, back) < half - 4) out.push(`Stationen zu nah beieinander (${there}/${back} Felder)`);
  const need: [FieldType, number][] = [['shop', 1], ['event', 2], ['red', 3], ['duel', 2], ['blitz', 2], ['showdown', 2]];
  for (const [t, k] of need) if (b.types.filter((x) => x === t).length < k) out.push(`zu wenige Felder vom Typ ${t}`);
  if (b.barFields.length < 6) out.push(`nur ${b.barFields.length} Bar-Plätze`);
  if (!b.firstBar.length || b.firstBar.some((i) => !b.barFields.includes(i))) out.push('erste Bar nicht auf einem Bar-Platz');
  // Am TV: im Bild, nicht übereinander, nicht unter Kopfzeile (bis y 58) und Tafel (größte Form: 2 Spalten, 12 Spieler)
  const PANEL_H = 26 + 6 * 14;
  b.fields.forEach((f, i) => {
    if (f.x < 12 || f.x > 468 || f.y < 66 || f.y > 262) out.push(`Feld ${i} außerhalb des Bilds`);
    // Unter der Kopfzeile (x 60–420) verschwänden sonst die Köpfe der Figuren
    if (f.x + 9 > 60 && f.x - 9 < 420 && f.y < 78) out.push(`Feld ${i} zu dicht an der Kopfzeile`);
    const under = (x0: number, w: number) => f.x + 9 > x0 && f.x - 9 < x0 + w && f.y + 8 > b.panel.y && f.y - 8 < b.panel.y + PANEL_H;
    if (under(b.panel.x2, 260) || under(b.panel.x1, 200)) out.push(`Feld ${i} liegt unter der Tafel`);
    for (let k = 0; k < i; k++) if (Math.hypot(f.x - b.fields[k].x, f.y - b.fields[k].y) < 30) out.push(`Felder ${k} und ${i} zu dicht`);
  });
  return out;
}
