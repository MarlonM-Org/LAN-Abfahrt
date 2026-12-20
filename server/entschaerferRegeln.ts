/**
 * Bombenentschärfer – die Regeln (nur auf dem Server und auf den Handys der Experten, nie im öffentlichen Zustand).
 *
 * Pro Partie wird eine „Ausgabe“ des Handbuchs erzeugt (`makeEdition`): Zahlen der Symbol-Tabelle, Farben im
 * Lampen-Echo, Loslass-Zahlen am Not-Aus-Knopf, Funk-Wörter mit Kanälen und die vier Labyrinthe sind jedes Mal anders –
 * auswendig lernen hilft nicht, man muss vorlesen. Die Drähte- und Knopf-Regeln sind feste Listen („erste passende
 * Regel gilt“). Alles hier ist eigen erfunden (Regeln, Symbole, Wörter, Labyrinthe).
 *
 * Jede Modul-Art hat einen Generator (`makeMod`) und einen Löser; der Löser ist eindeutig (genau eine richtige
 * Handlung je Schritt) – `scripts/test-bombe.ts` prüft das für viele Zufallsbomben.
 */
import {
  ENT,
  ENT_BTN_COLORS,
  ENT_BTN_LABELS,
  ENT_COLOR_NAME,
  ENT_DIRS,
  ENT_DIR_STEP,
  ENT_GLYPHS,
  ENT_GLYPH_NAMES,
  ENT_LAMPS,
  ENT_MORSE,
  ENT_WALL,
  ENT_WIRES,
  type EntBtnColor,
  type EntBtnLabel,
  type EntDir,
  type EntLamp,
  type EntMaze,
  type EntModKind,
  type EntPage,
  type EntWire,
} from '../shared/entschaerfer';

export type Rng = () => number;
const pick = <T>(arr: readonly T[], rng: Rng): T => arr[Math.floor(rng() * arr.length)];
const int = (a: number, b: number, rng: Rng) => a + Math.floor(rng() * (b - a + 1));
export function shuffled<T>(arr: readonly T[], rng: Rng): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ------------------------------------------------------------------ Gehäuse (Seriennummer, Batterien)

export interface EntEdge {
  serial: string;
  batteries: number;
}

const SERIAL_LETTERS = 'ABCDEFGHIJKLMNOPRSTUVWXZ';
export const lastDigit = (serial: string) => Number(serial[serial.length - 1]);
export const hasVowel = (serial: string) => /[AEIOU]/.test(serial);

export function makeEdge(rng: Rng = Math.random): EntEdge {
  let letters = '';
  for (let i = 0; i < 3; i++) letters += SERIAL_LETTERS[Math.floor(rng() * SERIAL_LETTERS.length)];
  const digits = String(int(0, 999, rng)).padStart(3, '0');
  return { serial: `${letters}-${digits}`, batteries: int(0, 4, rng) };
}

// ------------------------------------------------------------------ Ausgabe des Handbuchs

/** Wörter fürs Funkgerät – alle unterscheiden sich in den ersten zwei Buchstaben, viele teilen sich den ersten */
export const ENT_WORDS = ['KABEL', 'KOLBEN', 'KUPFER', 'LAMPE', 'LUNTE', 'LEITER', 'DRAHT', 'DOSE', 'FUNKE', 'FADEN', 'NAGEL', 'NEON', 'SPULE', 'STROM', 'ZANGE', 'ZINK', 'HEBEL', 'HAMMER', 'RELAIS', 'RUSS', 'MOTOR', 'MUFFE', 'BOLZEN', 'BIRNE'];
export const ENT_WORDS_PER_EDITION = 8;
export const ENT_MAZES_PER_EDITION = 4;

export interface EntEdition {
  /** Not-Aus-Knopf: Farbe des Leuchtrings → bei welcher Zahl loslassen */
  release: Record<EntLamp, number>;
  /** Symbol-Tasten: drei Spalten, je eine Zahl 1–12 pro Symbol (Permutation) */
  symCols: number[][];
  /** Lampen-Echo: aufblinkende Farbe → zu drückende Farbe (mit / ohne Vokal in der Seriennummer) */
  lampMap: { vokal: Record<EntLamp, EntLamp>; ohne: Record<EntLamp, EntLamp> };
  /** Funkgerät: Wort → Kanal */
  words: { word: string; ch: number }[];
  mazes: EntMaze[];
}

/** Permutation der Lampenfarben ohne Fixpunkt (blinkt Rot, ist nie Rot richtig) */
function lampDerangement(rng: Rng): Record<EntLamp, EntLamp> {
  for (;;) {
    const p = shuffled(ENT_LAMPS, rng);
    if (p.every((c, i) => c !== ENT_LAMPS[i])) return Object.fromEntries(ENT_LAMPS.map((c, i) => [c, p[i]])) as Record<EntLamp, EntLamp>;
  }
}

export function makeEdition(rng: Rng = Math.random): EntEdition {
  const nums = shuffled([2, 3, 4, 5, 6], rng);
  const release = Object.fromEntries(ENT_LAMPS.map((c, i) => [c, nums[i]])) as Record<EntLamp, number>;
  const symCols = [0, 1, 2].map(() => shuffled(ENT_GLYPHS.map((_, i) => i + 1), rng));
  const vokal = lampDerangement(rng);
  let ohne = lampDerangement(rng);
  while (ENT_LAMPS.every((c) => ohne[c] === vokal[c])) ohne = lampDerangement(rng);
  const words = shuffled(ENT_WORDS, rng).slice(0, ENT_WORDS_PER_EDITION);
  const chans = shuffled(Array.from({ length: ENT.DIAL_MAX - ENT.DIAL_MIN + 1 }, (_, i) => i + ENT.DIAL_MIN), rng);
  return {
    release,
    symCols,
    lampMap: { vokal, ohne },
    words: words.map((word, i) => ({ word, ch: chans[i] })).sort((a, b) => a.word.localeCompare(b.word)),
    mazes: makeMazes(rng),
  };
}

// ------------------------------------------------------------------ Labyrinthe

const N = ENT.MAZE;
const cellIdx = (x: number, y: number) => y * N + x;
const OPP: Record<EntDir, EntDir> = { n: 's', s: 'n', o: 'w', w: 'o' };

/** Ein Labyrinth: Tiefensuche (perfekt) + ein paar zusätzliche Durchgänge, damit es Abkürzungen gibt */
export function makeMaze(rng: Rng): number[] {
  const walls = Array(N * N).fill(15);
  const seen = new Set<number>();
  const stack: [number, number][] = [[int(0, N - 1, rng), int(0, N - 1, rng)]];
  seen.add(cellIdx(...stack[0]));
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const next = shuffled(ENT_DIRS, rng).find((d) => {
      const [dx, dy] = ENT_DIR_STEP[d];
      const nx = x + dx;
      const ny = y + dy;
      return nx >= 0 && ny >= 0 && nx < N && ny < N && !seen.has(cellIdx(nx, ny));
    });
    if (!next) {
      stack.pop();
      continue;
    }
    const [dx, dy] = ENT_DIR_STEP[next];
    walls[cellIdx(x, y)] &= ~ENT_WALL[next];
    walls[cellIdx(x + dx, y + dy)] &= ~ENT_WALL[OPP[next]];
    seen.add(cellIdx(x + dx, y + dy));
    stack.push([x + dx, y + dy]);
  }
  // 3 zusätzliche Durchgänge (nur innen)
  for (let k = 0; k < 3; k++) {
    const x = int(0, N - 2, rng);
    const y = int(0, N - 1, rng);
    walls[cellIdx(x, y)] &= ~ENT_WALL.o;
    walls[cellIdx(x + 1, y)] &= ~ENT_WALL.w;
  }
  return walls;
}

/** Vier Labyrinthe mit je zwei Kennzeichen – alle acht Kennzeichen auf verschiedenen Feldern (jedes Paar ist eindeutig) */
function makeMazes(rng: Rng): EntMaze[] {
  const cells = shuffled(Array.from({ length: N * N }, (_, i) => i), rng);
  return Array.from({ length: ENT_MAZES_PER_EDITION }, (_, i) => ({
    walls: makeMaze(rng),
    marks: [cells[i * 2], cells[i * 2 + 1]].map((c) => [c % N, Math.floor(c / N)] as [number, number]),
  }));
}

export const canMove = (walls: number[], x: number, y: number, d: EntDir) => !(walls[cellIdx(x, y)] & ENT_WALL[d]);

/** Kürzester Weg (Breitensuche) – null, wenn keiner existiert */
export function mazePath(walls: number[], from: [number, number], to: [number, number]): EntDir[] | null {
  const prev = new Map<number, [number, EntDir]>();
  const start = cellIdx(...from);
  const goal = cellIdx(...to);
  const queue = [start];
  const seen = new Set([start]);
  while (queue.length) {
    const c = queue.shift()!;
    if (c === goal) break;
    const x = c % N;
    const y = Math.floor(c / N);
    for (const d of ENT_DIRS) {
      if (!canMove(walls, x, y, d)) continue;
      const [dx, dy] = ENT_DIR_STEP[d];
      const nc = cellIdx(x + dx, y + dy);
      if (seen.has(nc)) continue;
      seen.add(nc);
      prev.set(nc, [c, d]);
      queue.push(nc);
    }
  }
  if (!seen.has(goal)) return null;
  const path: EntDir[] = [];
  for (let c = goal; c !== start; ) {
    const [p, d] = prev.get(c)!;
    path.unshift(d);
    c = p;
  }
  return path;
}

// ------------------------------------------------------------------ Module (intern, mit Lösung)

export type EntMod =
  | { kind: 'draehte'; done: boolean; misses: number; wires: EntWire[]; cut: boolean[] }
  | { kind: 'knopf'; done: boolean; misses: number; color: EntBtnColor; label: EntBtnLabel; held: boolean; holdStart: number; ring: EntLamp | null }
  | { kind: 'symbole'; done: boolean; misses: number; syms: number[]; pressed: boolean[] }
  | { kind: 'lampen'; done: boolean; misses: number; seq: EntLamp[]; stage: number; got: number; flashSeq: number }
  /** `rx`/`rxAt`: wie oft und wann zuletzt EMPFANGEN gedrückt wurde (das Lämpchen morst nur danach, einmal) */
  | { kind: 'morse'; done: boolean; misses: number; word: string; dial: number; rx: number; rxAt: number }
  | { kind: 'schacht'; done: boolean; misses: number; maze: number; pos: [number, number]; goal: [number, number] };

/** Ein frisches Modul – `level` 0 (erste Bombe) … 2 (letzte) macht es etwas schwerer */
export function makeMod(kind: EntModKind, level: number, ed: EntEdition, rng: Rng = Math.random): EntMod {
  switch (kind) {
    case 'draehte': {
      const n = Math.min(6, 3 + level + int(0, 1, rng));
      return { kind, done: false, misses: 0, wires: Array.from({ length: n }, () => pick(ENT_WIRES, rng)), cut: Array(n).fill(false) };
    }
    case 'knopf':
      return { kind, done: false, misses: 0, color: pick(ENT_BTN_COLORS, rng), label: pick(ENT_BTN_LABELS, rng), held: false, holdStart: 0, ring: null };
    case 'symbole':
      return { kind, done: false, misses: 0, syms: shuffled(ENT_GLYPHS.map((_, i) => i), rng).slice(0, 4), pressed: [false, false, false, false] };
    case 'lampen': {
      const stages = Math.min(4, 2 + level);
      return { kind, done: false, misses: 0, seq: Array.from({ length: stages }, () => pick(ENT_LAMPS, rng)), stage: 0, got: 0, flashSeq: 0 };
    }
    case 'morse': {
      const w = pick(ed.words, rng);
      let dial = int(ENT.DIAL_MIN, ENT.DIAL_MAX, rng);
      while (dial === w.ch) dial = int(ENT.DIAL_MIN, ENT.DIAL_MAX, rng);
      return { kind, done: false, misses: 0, word: w.word, dial, rx: 0, rxAt: 0 };
    }
    case 'schacht': {
      const maze = int(0, ed.mazes.length - 1, rng);
      const m = ed.mazes[maze];
      const marked = new Set(m.marks.map(([x, y]) => cellIdx(x, y)));
      const minLen = 4 + level;
      for (;;) {
        const a = int(0, N * N - 1, rng);
        const b = int(0, N * N - 1, rng);
        if (a === b || marked.has(a) || marked.has(b)) continue;
        const pos: [number, number] = [a % N, Math.floor(a / N)];
        const goal: [number, number] = [b % N, Math.floor(b / N)];
        const path = mazePath(m.walls, pos, goal);
        if (path && path.length >= minLen && path.length <= minLen + 6) return { kind, done: false, misses: 0, maze, pos, goal };
      }
    }
  }
}

// ------------------------------------------------------------------ Löser (eine richtige Handlung)

export interface Rule<T> {
  text: string;
  when: (x: T, e: EntEdge) => boolean;
  then: (x: T, e: EntEdge) => number;
}

const count = (w: EntWire[], c: EntWire) => w.filter((x) => x === c).length;
const firstOf = (w: EntWire[], c: EntWire) => w.indexOf(c);
const lastOf = (w: EntWire[], cs: EntWire[]) => {
  for (let i = w.length - 1; i >= 0; i--) if (cs.includes(w[i])) return i;
  return -1;
};

/** Drähte: Regeln je Anzahl, von oben nach unten – die erste passende gilt. Ergebnis = Index (0 = oberster Draht) */
export const WIRE_RULES: Record<number, Rule<EntWire[]>[]> = {
  3: [
    { text: 'Alle drei verschieden farbig → den MITTLEREN.', when: (w) => new Set(w).size === 3, then: () => 1 },
    { text: 'Ein schwarzer dabei → den (obersten) SCHWARZEN.', when: (w) => w.includes('schwarz'), then: (w) => firstOf(w, 'schwarz') },
    { text: 'Letzte Ziffer der Seriennr. gerade → den OBERSTEN.', when: (_w, e) => lastDigit(e.serial) % 2 === 0, then: () => 0 },
    { text: 'Sonst → den UNTERSTEN.', when: () => true, then: (w) => w.length - 1 },
  ],
  4: [
    { text: 'Genau zwei gelbe → den UNTEREN GELBEN.', when: (w) => count(w, 'gelb') === 2, then: (w) => lastOf(w, ['gelb']) },
    { text: 'Oberster ist weiß → den UNTERSTEN.', when: (w) => w[0] === 'weiss', then: (w) => w.length - 1 },
    { text: 'Mind. 3 Batterien → den ZWEITEN von oben.', when: (_w, e) => e.batteries >= 3, then: () => 1 },
    { text: 'Ein grüner dabei → den OBERSTEN GRÜNEN.', when: (w) => w.includes('gruen'), then: (w) => firstOf(w, 'gruen') },
    { text: 'Sonst → den DRITTEN von oben.', when: () => true, then: () => 2 },
  ],
  5: [
    { text: 'Kein blauer und kein grüner → den VIERTEN von oben.', when: (w) => !w.includes('blau') && !w.includes('gruen'), then: () => 3 },
    { text: 'Vokal in der Seriennr. → den UNTERSTEN blauen oder grünen.', when: (_w, e) => hasVowel(e.serial), then: (w) => lastOf(w, ['blau', 'gruen']) },
    { text: 'Mehr rote als weiße → den OBERSTEN ROTEN.', when: (w) => count(w, 'rot') > count(w, 'weiss'), then: (w) => firstOf(w, 'rot') },
    { text: 'Sonst → den MITTLEREN (dritten).', when: () => true, then: () => 2 },
  ],
  6: [
    { text: 'Oberster und unterster gleiche Farbe → den FÜNFTEN von oben.', when: (w) => w[0] === w[5], then: () => 4 },
    { text: 'Genau ein gelber → den GELBEN.', when: (w) => count(w, 'gelb') === 1, then: (w) => firstOf(w, 'gelb') },
    { text: 'Keine Batterie → den UNTERSTEN.', when: (_w, e) => e.batteries === 0, then: (w) => w.length - 1 },
    { text: 'Sonst → den ZWEITEN von oben.', when: () => true, then: () => 1 },
  ],
};

/** Welche Regel greift (Index) und welcher Draht ist zu schneiden */
export function wireRule(wires: EntWire[], e: EntEdge): { rule: number; cut: number } {
  const rules = WIRE_RULES[wires.length];
  const rule = rules.findIndex((r) => r.when(wires, e));
  return { rule, cut: rules[rule].then(wires, e) };
}

interface BtnRule {
  text: string;
  when: (c: EntBtnColor, l: EntBtnLabel, e: EntEdge) => boolean;
  tap: boolean;
}

/** Not-Aus-Knopf: tippen oder halten? (erste passende Regel gilt) */
export const BUTTON_RULES: BtnRule[] = [
  { text: 'Blau mit „NEIN“ → TIPPEN.', when: (c, l) => c === 'blau' && l === 'NEIN', tap: true },
  { text: 'Mind. 2 Batterien und „LOS“ → TIPPEN.', when: (_c, l, e) => e.batteries >= 2 && l === 'LOS', tap: true },
  { text: 'Gelb → HALTEN.', when: (c) => c === 'gelb', tap: false },
  { text: 'Weiß und letzte Ziffer ungerade → TIPPEN.', when: (c, _l, e) => c === 'weiss' && lastDigit(e.serial) % 2 === 1, tap: true },
  { text: 'Aufschrift „HALTEN“ → TIPPEN.', when: (_c, l) => l === 'HALTEN', tap: true },
  { text: 'Sonst → HALTEN.', when: () => true, tap: false },
];

export function buttonRule(c: EntBtnColor, l: EntBtnLabel, e: EntEdge): { rule: number; tap: boolean } {
  const rule = BUTTON_RULES.findIndex((r) => r.when(c, l, e));
  return { rule, tap: BUTTON_RULES[rule].tap };
}

/** Symbol-Tasten: Spalte nach letzter Ziffer der Seriennummer */
export const symColumn = (e: EntEdge) => {
  const d = lastDigit(e.serial);
  return d <= 3 ? 0 : d <= 6 ? 1 : 2;
};
export const SYM_COL_NAMES = ['I', 'II', 'III'];

/** Reihenfolge der vier Tasten (Indizes 0–3 auf der Bombe), aufsteigend nach der Zahl in der Spalte */
export function symbolOrder(syms: number[], e: EntEdge, ed: EntEdition): number[] {
  const col = ed.symCols[symColumn(e)];
  return syms.map((s, i) => ({ i, n: col[s] })).sort((a, b) => a.n - b.n).map((x) => x.i);
}

export const lampTable = (e: EntEdge, ed: EntEdition) => (hasVowel(e.serial) ? ed.lampMap.vokal : ed.lampMap.ohne);
/** Lampen-Echo: was in Stufe `stage` zu drücken ist */
export const lampAnswer = (seq: EntLamp[], stage: number, e: EntEdge, ed: EntEdition) => seq.slice(0, stage + 1).map((c) => lampTable(e, ed)[c]);

export const morseChannel = (word: string, ed: EntEdition) => ed.words.find((w) => w.word === word)?.ch ?? -1;

// ------------------------------------------------------------------ Handbuch-Seiten

const LAMP_NAME: Record<EntLamp, string> = { rot: 'Rot', gelb: 'Gelb', gruen: 'Grün', blau: 'Blau' };
export const lampName = (c: EntLamp) => LAMP_NAME[c];

/** Alle Seiten dieser Ausgabe – jeder Experte bekommt nur seine über `privateFor()` */
export function entPages(ed: EntEdition): Record<EntModKind, EntPage> {
  const letters = [...new Set(ed.words.flatMap((w) => [...w.word]))].sort();
  return {
    draehte: {
      mod: 'draehte',
      title: 'Drähte',
      lead: 'Genau EINEN Draht schneiden, von OBEN zählen. Erst Drähte zählen, dann gilt die erste passende Regel.',
      blocks: [3, 4, 5, 6].map((n) => ({ head: `${n} Drähte`, rules: WIRE_RULES[n].map((r) => r.text) })),
    },
    knopf: {
      mod: 'knopf',
      title: 'Not-Aus-Knopf',
      lead: 'Kurz TIPPEN oder HALTEN? Die erste passende Regel gilt.',
      blocks: [{ head: 'Tippen oder halten?', rules: BUTTON_RULES.map((r) => r.text) }],
      table: {
        head: ['Ring leuchtet', 'loslassen bei'],
        rows: ENT_LAMPS.map((c) => [{ color: c, text: LAMP_NAME[c] }, String(ed.release[c])]),
        note: 'Beim HALTEN leuchtet ein Ring und ein Zähler zählt 1, 2, 3 … – bei der Zahl loslassen.',
      },
    },
    symbole: {
      mod: 'symbole',
      title: 'Symbol-Tasten',
      lead: 'Spalte nach der LETZTEN ZIFFER der Seriennr. Die vier Tasten von der kleinsten zur größten Zahl drücken.',
      table: {
        head: ['', 'Name', 'I (0–3)', 'II (4–6)', 'III (7–9)'],
        rows: ENT_GLYPHS.map((_, i) => [{ sym: i }, ENT_GLYPH_NAMES[i], String(ed.symCols[0][i]), String(ed.symCols[1][i]), String(ed.symCols[2][i])]),
      },
    },
    lampen: {
      mod: 'lampen',
      title: 'Lampen-Echo',
      lead: 'Für JEDE blinkende Farbe die Farbe aus der Tabelle drücken – die ganze Folge. Jede Stufe blinkt eine Farbe mehr.',
      table: {
        head: ['blinkt', 'Vokal in Seriennr.', 'kein Vokal'],
        rows: ENT_LAMPS.map((c) => [{ color: c, text: LAMP_NAME[c] }, { color: ed.lampMap.vokal[c], text: LAMP_NAME[ed.lampMap.vokal[c]] }, { color: ed.lampMap.ohne[c], text: LAMP_NAME[ed.lampMap.ohne[c]] }]),
        note: 'Vokal = A, E, I, O, U. Fehler: Stufe von vorn.',
      },
    },
    morse: {
      mod: 'morse',
      title: 'Funkgerät',
      lead: 'Auf EMPFANGEN morst das Lämpchen ein Wort (kurz ·, lang –), einmal. Wort finden, Kanal einstellen, FUNKEN.',
      table: { head: ['Wort', 'Kanal'], rows: ed.words.map((w) => [w.word, String(w.ch)]) },
      morse: letters.map((l) => [l, ENT_MORSE[l].replace(/\./g, '·').replace(/-/g, '–')]),
    },
    schacht: {
      mod: 'schacht',
      title: 'Lüftungsschacht',
      lead: 'Die zwei grünen Ringe verraten den Plan. Weißen Punkt zum roten Dreieck lotsen – Wand = Strike.',
      mazes: ed.mazes,
      foot: 'Die Wände sieht nur, wer diese Seite hat.',
    },
  };
}

// ------------------------------------------------------------------ Zurufe der Bot-Experten

export const wireLabel = (w: EntWire[], i: number) => `${i + 1}. Draht (${ENT_COLOR_NAME[w[i]]})`;
export const glyphName = (i: number) => ENT_GLYPH_NAMES[i] ?? '?';
