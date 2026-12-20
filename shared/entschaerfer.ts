/**
 * Bombenentschärfer (`entschaerfer`, asymmetrisches Koop-Rätsel à la Keep Talking and Nobody Explodes):
 * gemeinsame Konstanten, Typen und Zeichenhilfen für Server, TV, Handy und Bots.
 *
 * Einer ist der Entschärfer und bedient die Bombe an seinem Handy; die Bombe steht groß auf dem TV (alle sehen sie).
 * Die Regeln stehen nur im Handbuch – und das liegt verteilt auf den Handys der Experten: jeder sieht nur seine Seiten
 * (`EntPrivate.pages`, nur über `privateFor()`). Die Regeln selbst (Texte, Tabellen, Labyrinthe) erzeugt der Server pro
 * Partie neu (`server/entschaerferRegeln.ts`) – hier steht nur, was jeder sehen darf: das Aussehen der Module.
 */

export type EntModKind = 'draehte' | 'knopf' | 'symbole' | 'lampen' | 'morse' | 'schacht';
export const ENT_MOD_KINDS: EntModKind[] = ['draehte', 'knopf', 'symbole', 'lampen', 'morse', 'schacht'];

/** Name/Icon eines Moduls (Handy-Reiter, TV-Beschriftung, Handbuch-Seite) */
export const ENT_MODS: Record<EntModKind, { title: string; tv: string; icon: string }> = {
  draehte: { title: 'Drähte', tv: 'DRÄHTE', icon: '✂️' },
  knopf: { title: 'Not-Aus-Knopf', tv: 'NOT-AUS', icon: '🔴' },
  symbole: { title: 'Symbol-Tasten', tv: 'SYMBOLE', icon: '🔣' },
  lampen: { title: 'Lampen-Echo', tv: 'LAMPEN', icon: '💡' },
  morse: { title: 'Funkgerät', tv: 'FUNK', icon: '📻' },
  schacht: { title: 'Lüftungsschacht', tv: 'SCHACHT', icon: '🌀' },
};

export const ENT = {
  TICK_MS: 200,
  /** Vor jeder Bombe: wer entschärft, Experten schlagen ihr Handbuch auf (die erste etwas länger) */
  FIRST_BRIEF_MS: 9000,
  BRIEF_MS: 7000,
  COUNTDOWN_MS: 3000,
  /** Nach BUMM bzw. ENTSCHÄRFT bis zur nächsten Bombe */
  RESULT_MS: 6000,
  /** Nach der letzten Bombe bis zum Ergebnis-Screen */
  END_MS: 2500,
  MAX_STRIKES: 3,
  /** Bombenuhr: Sockel + Sekunden je Modul (×1,2, wenn nur ein Experte alle Seiten hat) */
  BASE_S: 40,
  MOD_S: { draehte: 30, knopf: 25, symbole: 35, lampen: 40, morse: 60, schacht: 50 } as Record<EntModKind, number>,
  /** Not-Aus-Knopf: kürzer gedrückt = „tippen“; beim Halten zählt der Zähler im Takt hoch (1, 2, 3 …) */
  TAP_MAX_MS: 650,
  HOLD_STEP_MS: 1000,
  /** Loslassen knapp nach dem Weiterzählen zählt noch für die vorige Zahl (WLAN-Verzögerung) */
  HOLD_GRACE_MS: 250,
  /** Funkgerät: Kanäle */
  DIAL_MIN: 1,
  DIAL_MAX: 16,
  /** Lüftungsschacht: Raster */
  MAZE: 6,
  /** Morse: Grundeinheit (Punkt = 1, Strich = 3, Pause im Buchstaben 1, zwischen Buchstaben 3, nach dem Wort 9) */
  MORSE_UNIT_MS: 260,
  MORSE_WORD_GAP: 9,
  /** Funkgerät: nach EMPFANGEN so lange Ruhe, bevor das Wort (einmal) gemorst wird – auch Puffer fürs WLAN */
  MORSE_LEAD_MS: 900,
  /** Zweiter Druck auf EMPFANGEN so kurz danach zählt nicht (Doppeltipp) */
  MORSE_RX_DEBOUNCE_MS: 400,
  /** Lampen-Echo: Blinken der Folge */
  FLASH_ON_MS: 480,
  FLASH_OFF_MS: 260,
  FLASH_PAUSE_MS: 1700,
  /** Bot-Experten „rufen“ dem menschlichen Entschärfer ihre Seite zu (zum Testen ohne Mitspieler) */
  TIP_MS: [3500, 7000] as [number, number],
  TIP_OK: 0.92,
  /** Ereignis-Puffer im Snapshot (TV-Effekte) */
  FX_KEEP: 10,
};

// ------------------------------------------------------------------ Farben

export type EntWire = 'rot' | 'blau' | 'gelb' | 'weiss' | 'schwarz' | 'gruen';
export const ENT_WIRES: EntWire[] = ['rot', 'blau', 'gelb', 'weiss', 'schwarz', 'gruen'];
/** Lampen und Leuchtring: vier Farben */
export type EntLamp = 'rot' | 'gelb' | 'gruen' | 'blau';
export const ENT_LAMPS: EntLamp[] = ['rot', 'gelb', 'gruen', 'blau'];
export type EntBtnColor = 'rot' | 'blau' | 'gelb' | 'weiss';
export const ENT_BTN_COLORS: EntBtnColor[] = ['rot', 'blau', 'gelb', 'weiss'];
export const ENT_BTN_LABELS = ['LOS', 'STOPP', 'HALTEN', 'NEIN'] as const;
export type EntBtnLabel = (typeof ENT_BTN_LABELS)[number];

export const ENT_COLOR_NAME: Record<EntWire, string> = { rot: 'Rot', blau: 'Blau', gelb: 'Gelb', weiss: 'Weiß', schwarz: 'Schwarz', gruen: 'Grün' };
/** Grundfarbe (Draht, Knopf, leuchtende Lampe) */
export const ENT_HEX: Record<EntWire, string> = { rot: '#e0452f', blau: '#3f86e8', gelb: '#f4c534', weiss: '#f1ede2', schwarz: '#2b2b33', gruen: '#4cbf4f' };
/** Dunkle Variante (Lampe aus, Kontur) */
export const ENT_DIM: Record<EntWire, string> = { rot: '#5a1e16', blau: '#1d3558', gelb: '#5e4a14', weiss: '#77746c', schwarz: '#111116', gruen: '#1f4a20' };

// ------------------------------------------------------------------ Bombe (öffentlich)

export type EntDir = 'n' | 'o' | 's' | 'w';
export const ENT_DIRS: EntDir[] = ['n', 'o', 's', 'w'];
export const ENT_DIR_STEP: Record<EntDir, [number, number]> = { n: [0, -1], o: [1, 0], s: [0, 1], w: [-1, 0] };
/** Wand-Bits eines Labyrinth-Felds (gesetzt = Wand) */
export const ENT_WALL: Record<EntDir, number> = { n: 1, o: 2, s: 4, w: 8 };
export const ENT_DIR_ARROW: Record<EntDir, string> = { n: '↑', o: '→', s: '↓', w: '←' };
export const ENT_DIR_WORD: Record<EntDir, string> = { n: 'hoch', o: 'rechts', s: 'runter', w: 'links' };

/** Aussehen eines Moduls – alles, was man auf der Bombe sieht (ohne Lösung) */
export type EntModView =
  | { kind: 'draehte'; done: boolean; wires: EntWire[]; cut: boolean[] }
  | { kind: 'knopf'; done: boolean; color: EntBtnColor; label: EntBtnLabel; held: boolean; heldMs: number; ring: EntLamp | null }
  | { kind: 'symbole'; done: boolean; syms: number[]; pressed: boolean[] }
  | { kind: 'lampen'; done: boolean; stage: number; stages: number; flash: EntLamp[]; got: number; flashSeq: number }
  /** `rx` = wie oft EMPFANGEN gedrückt wurde (0 = noch nie, Lämpchen aus), `rxAge` = ms seit dem letzten Druck (beim Senden) */
  | { kind: 'morse'; done: boolean; code: string; dial: number; rx: number; rxAge: number }
  | { kind: 'schacht'; done: boolean; pos: [number, number]; goal: [number, number]; marks: [number, number][] };

/** Ereignisse für TV-Effekte (Ringpuffer, `seq` steigt) */
export interface EntFx {
  seq: number;
  t: 'strike' | 'solved' | 'cut' | 'press' | 'release' | 'lamp' | 'step' | 'dial' | 'tx' | 'rx';
  m: number;
  /** z. B. gedrückte Lampenfarbe */
  c?: string;
}

export interface EntState {
  /** brief = Rollen + Handbuch aufschlagen, countdown = 3-2-1, defuse = Uhr läuft, boom/safe = Ergebnis der Bombe */
  sub: 'brief' | 'countdown' | 'defuse' | 'boom' | 'safe' | 'over';
  /** Restzeit der aktuellen Zwischenphase (brief/countdown/boom/safe) */
  endsIn: number;
  bomb: number;
  bombs: number;
  /** Ergebnis jeder fertigen Bombe */
  results: ('safe' | 'boom')[];
  players: string[];
  defuser: string;
  experts: string[];
  /** Wer welche Handbuch-Seite hat (nur Namen – die Seiten selbst gibt es nur über privateFor) */
  holders: Partial<Record<EntModKind, string[]>>;
  /** Bombenuhr in ms (läuft nur, solange der Entschärfer verbunden ist) */
  clock: number;
  clockTotal: number;
  paused: boolean;
  strikes: number;
  serial: string;
  batteries: number;
  mods: EntModView[];
  /** Welches Modul der Entschärfer gerade vor sich hat */
  sel: number;
  /** Grund für BUMM */
  why: 'zeit' | 'fehler' | null;
  fx: EntFx[];
  /** Zuruf eines Bot-Experten (nur, wenn ein Mensch entschärft und kein Mensch die Seite hat) */
  tip: { by: string; text: string; seq: number } | null;
}

// ------------------------------------------------------------------ Handbuch (privat)

/** Zelle einer Handbuch-Tabelle: Text, Symbol (Index in `ENT_GLYPHS`) oder Farbfeld */
export type EntCell = string | { sym: number } | { color: EntWire; text?: string };

export interface EntMaze {
  /** Wand-Bits je Feld (Index y · 6 + x), siehe `ENT_WALL` */
  walls: number[];
  /** Zwei Kennzeichen (Schrauben), die auch auf der Bombe zu sehen sind */
  marks: [number, number][];
}

/** Eine Handbuch-Seite – das Handy zeichnet sie (Regeln, Tabelle, Labyrinthe, Morse-Tabelle) */
export interface EntPage {
  mod: EntModKind;
  title: string;
  /** Ein Satz: worauf es ankommt */
  lead: string;
  /** Regel-Blöcke: Überschrift + Regeln von oben nach unten (die erste passende gilt) */
  blocks?: { head: string; rules: string[] }[];
  table?: { head: string[]; rows: EntCell[][]; note?: string };
  mazes?: EntMaze[];
  morse?: [string, string][];
  foot?: string;
}

export interface EntPrivate {
  bomb: number;
  role: 'defuser' | 'expert' | null;
  /** Nur für Experten: ihre Handbuch-Seiten */
  pages: EntPage[];
  /** Nur für einen Bot als Entschärfer: was zu tun ist (Bots können nicht zuhören) */
  bot?: (EntBotStep | null)[] | null;
}

export type EntBotStep =
  | { kind: 'draehte'; cut: number }
  | { kind: 'knopf'; tap: boolean; release: Record<EntLamp, number> }
  | { kind: 'symbole'; order: number[] }
  | { kind: 'lampen'; press: EntLamp[] }
  | { kind: 'morse'; ch: number }
  | { kind: 'schacht'; path: EntDir[] };

// ------------------------------------------------------------------ Hilfen

/** Bombenuhr in ms für eine Modul-Auswahl */
export function entBombMs(kinds: EntModKind[], experts: number): number {
  const s = ENT.BASE_S + kinds.reduce((sum, k) => sum + ENT.MOD_S[k], 0);
  const f = experts <= 1 ? 1.2 : 1;
  return Math.round((s * f) / 5) * 5 * 1000;
}

/** Zähler des Not-Aus-Knopfs nach `ms` Halten (beginnt bei 1) */
export const entHoldCount = (ms: number) => 1 + Math.floor(Math.max(0, ms) / ENT.HOLD_STEP_MS);

/** „2:05“ */
export function entClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ------------------------------------------------------------------ Morse

export const ENT_MORSE: Record<string, string> = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--',
  N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
};

/** Wort → Morse-Code mit Leerzeichen zwischen den Buchstaben („.-.. ..-“) */
export const entMorse = (word: string) => [...word.toUpperCase()].map((ch) => ENT_MORSE[ch] ?? '').filter(Boolean).join(' ');

/** Zeitplan des Blinkens: Leucht-Abschnitte [Start, Ende] in Einheiten und die Länge eines Durchlaufs (inkl. Wortpause) */
export function entMorseTimeline(code: string): { on: [number, number][]; cycle: number } {
  const on: [number, number][] = [];
  let t = 0;
  const letters = code.split(' ').filter(Boolean);
  letters.forEach((l, li) => {
    [...l].forEach((sym, si) => {
      const len = sym === '-' ? 3 : 1;
      on.push([t, t + len]);
      t += len;
      if (si < l.length - 1) t += 1;
    });
    if (li < letters.length - 1) t += 3;
  });
  return { on, cycle: t + ENT.MORSE_WORD_GAP };
}

/** Dauer eines Empfangs: Vorlauf + das Wort einmal (ohne Wortpause) */
export function entMorsePlayMs(code: string): number {
  const tl = entMorseTimeline(code);
  return ENT.MORSE_LEAD_MS + (tl.on[tl.on.length - 1]?.[1] ?? 0) * ENT.MORSE_UNIT_MS;
}

/**
 * Funkgerät nach Druck auf EMPFANGEN: `ms` seit dem Druck → leuchtet das Lämpchen, läuft der Empfang noch, wie weit (0…1).
 * Erst `MORSE_LEAD_MS` Ruhe, dann das Wort genau einmal, danach aus bis zum nächsten Druck.
 */
export function entMorseRx(code: string, ms: number): { lit: boolean; playing: boolean; progress: number } {
  const total = entMorsePlayMs(code);
  if (ms < 0 || ms >= total) return { lit: false, playing: false, progress: ms >= total ? 1 : 0 };
  const u = (ms - ENT.MORSE_LEAD_MS) / ENT.MORSE_UNIT_MS;
  const lit = u >= 0 && entMorseTimeline(code).on.some(([a, b]) => u >= a && u < b);
  return { lit, playing: true, progress: ms / total };
}

/** Lampen-Echo: welche Lampe leuchtet zur Zeit `ms` seit Beginn der Folge (null = alle aus) */
export function entFlashAt(flash: EntLamp[], ms: number): EntLamp | null {
  const step = ENT.FLASH_ON_MS + ENT.FLASH_OFF_MS;
  const cycle = flash.length * step + ENT.FLASH_PAUSE_MS;
  const t = ((ms % cycle) + cycle) % cycle;
  const i = Math.floor(t / step);
  if (i >= flash.length) return null;
  return t - i * step < ENT.FLASH_ON_MS ? flash[i] : null;
}

// ------------------------------------------------------------------ Symbole (eigene Pixel-Zeichen, 11 × 11)

export const ENT_GLYPH_NAMES = ['Anker', 'Auge', 'Blitz', 'Glocke', 'Krone', 'Mond', 'Pilz', 'Schlüssel', 'Spirale', 'Fisch', 'Kerze', 'Sanduhr'];

export const ENT_GLYPHS: string[][] = [
  // Anker
  ['....###....', '....#.#....', '....###....', '..#######..', '.....#.....', '.....#.....', '.....#.....', '#....#....#', '##...#...##', '.###.#.###.', '...#####...'],
  // Auge
  ['...........', '...........', '...#####...', '.##.....##.', '#...###...#', '#..##.##..#', '#...###...#', '.##.....##.', '...#####...', '...........', '...........'],
  // Blitz
  ['......####.', '.....####..', '....####...', '...####....', '..########.', '......###..', '.....###...', '....###....', '...##......', '..#........', '...........'],
  // Glocke
  ['.....#.....', '....###....', '...#####...', '..##...##..', '..#.....#..', '..#.....#..', '.##.....##.', '###########', '...........', '....###....', '.....#.....'],
  // Krone
  ['...........', '#....#....#', '##..###..##', '###.###.###', '###########', '###########', '#.#.#.#.#.#', '###########', '###########', '...........', '...........'],
  // Mond
  ['...#####...', '.####......', '.###.......', '###........', '###........', '###........', '###........', '###........', '.###.......', '.####......', '...#####...'],
  // Pilz
  ['...#####...', '.#########.', '###.###.###', '###########', '.#########.', '....###....', '....###....', '....###....', '...#####...', '...........', '...........'],
  // Schlüssel
  ['...........', '...........', '.###.......', '#...#......', '#...#######', '#...#..#.#.', '.###...#.#.', '...........', '...........', '...........', '...........'],
  // Spirale
  ['###########', '#.........#', '#.#######.#', '#.#.....#.#', '#.#.###.#.#', '#.#.#.#.#.#', '#.#.#...#.#', '#.#.#####.#', '#.#.......#', '#.#########', '#..........'],
  // Fisch
  ['...........', '...........', '.....####..', '#...######.', '##.######.#', '.#########.', '##.########', '#...######.', '.....####..', '...........', '...........'],
  // Kerze
  ['.....#.....', '....##.....', '....###....', '.....#.....', '...#####...', '...#####...', '...####....', '...#####...', '...#####...', '.#########.', '.#########.'],
  // Sanduhr
  ['###########', '.#########.', '..#######..', '...#####...', '....###....', '.....#.....', '....#.#....', '...#...#...', '..#.....#..', '.#########.', '###########'],
];
export const ENT_GLYPH_SIZE = 11;

/** Ruft `plot(x, y)` für jedes gesetzte Pixel des Symbols `i` auf (Handy-Canvas, TV-Pixel-Art) */
export function entGlyphPixels(i: number, plot: (x: number, y: number) => void) {
  const rows = ENT_GLYPHS[i] ?? [];
  rows.forEach((row, y) => [...row].forEach((ch, x) => ch === '#' && plot(x, y)));
}

/** Symbol auf ein Canvas zeichnen (Handy) */
export function drawEntGlyph(g: CanvasRenderingContext2D, i: number, x: number, y: number, scale: number, color: string) {
  g.fillStyle = color;
  entGlyphPixels(i, (px, py) => g.fillRect(x + px * scale, y + py * scale, scale, scale));
}

/** Labyrinth auf ein Canvas zeichnen (Handy-Handbuch und Entschärfer-Ansicht) */
export function drawEntMaze(
  g: CanvasRenderingContext2D,
  o: { x: number; y: number; cell: number; walls?: number[] | null; marks: [number, number][]; pos?: [number, number] | null; goal?: [number, number] | null; ink?: string; bg?: string; grid?: string },
) {
  const N = ENT.MAZE;
  const { x, y, cell } = o;
  g.fillStyle = o.bg ?? '#1c2621';
  g.fillRect(x, y, N * cell, N * cell);
  // Raster-Punkte
  g.fillStyle = o.grid ?? '#3c5248';
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) g.fillRect(x + i * cell + cell / 2 - 1, y + j * cell + cell / 2 - 1, 2, 2);
  const ink = o.ink ?? '#e8f2e0';
  const t = Math.max(2, Math.round(cell / 9));
  if (o.walls) {
    g.fillStyle = ink;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const w = o.walls[j * N + i];
        const cx = x + i * cell;
        const cy = y + j * cell;
        if (w & ENT_WALL.n) g.fillRect(cx - t / 2, cy - t / 2, cell + t, t);
        if (w & ENT_WALL.w) g.fillRect(cx - t / 2, cy - t / 2, t, cell + t);
        if (j === N - 1 && w & ENT_WALL.s) g.fillRect(cx - t / 2, cy + cell - t / 2, cell + t, t);
        if (i === N - 1 && w & ENT_WALL.o) g.fillRect(cx + cell - t / 2, cy - t / 2, t, cell + t);
      }
    }
  } else {
    g.strokeStyle = ink;
    g.lineWidth = t;
    g.strokeRect(x, y, N * cell, N * cell);
  }
  // Kennzeichen: grüne Ringe
  for (const [mx, my] of o.marks) {
    g.strokeStyle = '#6fe07a';
    g.lineWidth = Math.max(2, cell / 8);
    g.beginPath();
    g.arc(x + mx * cell + cell / 2, y + my * cell + cell / 2, cell * 0.32, 0, Math.PI * 2);
    g.stroke();
  }
  if (o.goal) {
    const [gx, gy] = o.goal;
    g.fillStyle = '#ff5a48';
    g.beginPath();
    g.moveTo(x + gx * cell + cell / 2, y + gy * cell + cell * 0.18);
    g.lineTo(x + gx * cell + cell * 0.82, y + gy * cell + cell * 0.8);
    g.lineTo(x + gx * cell + cell * 0.18, y + gy * cell + cell * 0.8);
    g.closePath();
    g.fill();
  }
  if (o.pos) {
    const [px, py] = o.pos;
    g.fillStyle = '#ffffff';
    g.fillRect(x + px * cell + cell * 0.28, y + py * cell + cell * 0.28, cell * 0.44, cell * 0.44);
  }
}
