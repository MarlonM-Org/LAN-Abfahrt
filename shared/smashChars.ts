/**
 * Smash-Arena: Figuren-Register. Namen, Kurztexte für die Auswahl am Handy, Balken (Tempo/Kraft/Gewicht),
 * normale Schläge und die vier Spezialmoves (SPEZIAL + Stick-Richtung) jeder Figur samt Trefferwerten.
 * Körperwerte stehen in `SMASH_BODY` (`shared/smash.ts`), die Move-Logik in `server/smashFiguren.ts`,
 * die Pixelfiguren in `shared/smashFiguren.ts` (Finsterfürst: `shared/smashFuerst.ts`).
 * Wird von Server, TV und Handy benutzt – keine Node- oder DOM-Imports.
 */
import {
  ATTACKS,
  type AttackDef,
  type AttackId,
  FUERST,
  FUERST_ATTACKS,
  FUERST_MOVES,
  type FuerstMove,
  type HitData,
  SMASH_BODY,
  type SmashCharId,
} from './smash';

/** Richtung beim Drücken von SPEZIAL: ● ohne, ◀▶ zur Seite, ▲ hoch, ▼ runter */
export type SpecDir = 'n' | 's' | 'u' | 'd';

export const SPEC_DIRS: SpecDir[] = ['n', 's', 'u', 'd'];

/** Pfeil-Zeichen je Richtung (Handy-Hinweise) */
export const DIR_GLYPH: Record<SpecDir, string> = { n: '●', s: '◀▶', u: '▲', d: '▼' };

/** SPEZIAL + Stick → Richtung (gleiche Schwellen wie bei den normalen Schlägen und beim Finsterfürsten) */
export function specDir(x: number, y: number): SpecDir {
  if (y < -0.5 && -y >= Math.abs(x)) return 'u';
  if (y > 0.5 && y >= Math.abs(x)) return 'd';
  if (Math.abs(x) > 0.35) return 's';
  return 'n';
}

/** Alle Spezialmoves der Figuren (die Gadgets des eigenen Avatars stehen als `SpecialId` in `shared/smash.ts`) */
export type SmashMoveId =
  | FuerstMove
  | 'stern' | 'schnitt' | 'blink' | 'wirbel'
  | 'kugel' | 'funke' | 'besen' | 'bann'
  | 'rfaust' | 'ramme' | 'duese' | 'stampf'
  | 'konter' | 'karten' | 'ballon' | 'falle';

export interface MoveInfo {
  name: string;
  short: string;
  text: string;
  /** Abklingzeit in ms (0 = keine; Rückkehr-Moves gehen dafür nur einmal pro Sprung) */
  cooldown: number;
}

export const SMASH_MOVES: Record<SmashMoveId, MoveInfo> = {
  faust: FUERST_MOVES.faust,
  griff: FUERST_MOVES.griff,
  sprung: FUERST_MOVES.sprung,
  tritt: FUERST_MOVES.tritt,

  stern: { name: 'Wurfstern', short: 'Stern', text: 'Schneller Wurfstern geradeaus – wenig Schaden, aber kaum Pause.', cooldown: 650 },
  schnitt: { name: 'Windschnitt', short: 'Schnitt', text: 'Zischt nach vorn und schneidet durch alle hindurch. In der Luft einmal pro Sprung.', cooldown: 1100 },
  blink: { name: 'Windsprung', short: 'Teleport', text: 'Verschwindet und taucht ein Stück weiter in Stick-Richtung wieder auf. Einmal pro Sprung.', cooldown: 0 },
  wirbel: { name: 'Wirbelwind', short: 'Wirbel', text: 'Dreht sich und trifft mehrmals rundum – in der Luft bremst er den Fall.', cooldown: 1400 },

  kugel: { name: 'Sternkugel', short: 'Kugel', text: 'SPEZIAL halten = aufladen, loslassen = Schuss. Voll geladen fliegt sie groß und hart.', cooldown: 600 },
  funke: { name: 'Funkenbogen', short: 'Funke', text: 'Wirft einen hüpfenden Funken im Bogen – er zerplatzt beim Treffer.', cooldown: 1200 },
  besen: { name: 'Besenflug', short: 'Besen', text: 'Fliegt auf dem Besen nach oben, mit dem Stick lenken. Einmal pro Sprung.', cooldown: 0 },
  bann: { name: 'Bannkreis', short: 'Bann', text: 'Sternenring rundum – schleudert alle nahen Gegner weg.', cooldown: 1200 },

  rfaust: { name: 'Raketenfaust', short: 'Faust', text: 'Schießt die Faust ab – startet langsam, haut aber gewaltig rein.', cooldown: 2200 },
  ramme: { name: 'Rammbock', short: 'Ramme', text: 'Stürmt gepanzert nach vorn und steckt dabei Treffer weg.', cooldown: 2000 },
  duese: { name: 'Düsenhub', short: 'Düse', text: 'Fußdüsen heben ihn langsam, aber weit nach oben – mit dem Stick lenken. Einmal pro Sprung.', cooldown: 0 },
  stampf: { name: 'Bodenwelle', short: 'Welle', text: 'Stampft auf: zwei Druckwellen laufen über den Boden. Aus der Luft erst ein Sturzstampfer.', cooldown: 1800 },

  konter: { name: 'Konter', short: 'Konter', text: 'Kurze Abwehrhaltung: Wer jetzt zuschlägt, kriegt es stärker zurück.', cooldown: 1400 },
  karten: { name: 'Kartenfächer', short: 'Karten', text: 'Wirft drei Spielkarten im Fächer.', cooldown: 1100 },
  ballon: { name: 'Ballonflug', short: 'Ballon', text: 'Ein Ballon zieht ihn hoch, mit dem Stick lenken – am Ende platzt er. Einmal pro Sprung.', cooldown: 0 },
  falle: { name: 'Springfalle', short: 'Falle', text: 'Legt eine Falle vor sich: Wer drauftritt, fliegt hoch. Immer nur eine.', cooldown: 900 },
};

export interface CharInfo {
  id: SmashCharId;
  /** Name in Auswahl, Verwandlungs-Effekt und Handy-Titel */
  name: string;
  /** Kurzname für enge Stellen */
  short: string;
  /** Was für einer (Untertitel) */
  title: string;
  /** Ein Satz zur Spezialität (Figuren-Leiste am Handy) */
  tagline: string;
  /** Balken 1–5 in der Auswahl */
  stats: { tempo: number; kraft: number; gewicht: number };
  /** Spezialmoves je Richtung – fehlt beim eigenen Avatar (ein zugelostes Gadget für alle Richtungen) */
  moves?: Record<SpecDir, SmashMoveId>;
  /** Akzentfarbe (Name am TV beim Verwandeln, Rahmen am Handy) */
  accent: string;
}

/** Reihenfolge in der Auswahl-Leiste */
export const SMASH_CHAR_IDS: SmashCharId[] = ['self', 'fuerst', 'flitz', 'mira', 'bolzen', 'kniff'];

const clamp5 = (v: number) => Math.max(1, Math.min(5, Math.round(v)));
/** Tempo aus der Laufgeschwindigkeit, Gewicht aus dem Rückstoß-Faktor – so passen die Balken immer zu den Werten */
const tempo = (c: SmashCharId) => clamp5(1 + (SMASH_BODY[c].run - 85) / 20);
const gewicht = (c: SmashCharId) => clamp5(1 + (1 / SMASH_BODY[c].weight - 0.78) / 0.16);

export const SMASH_CHARS: Record<SmashCharId, CharInfo> = {
  self: { id: 'self', name: 'Du', short: 'Du', title: 'Du selbst', tagline: 'Allrounder mit Zufalls-Gadget', stats: { tempo: tempo('self'), kraft: 3, gewicht: gewicht('self') }, accent: '#3f8fe0' },
  fuerst: {
    id: 'fuerst', name: FUERST.name, short: FUERST.short, title: 'Dunkelritter', tagline: 'Schwer, packt zu, Rüstungsfaust',
    stats: { tempo: tempo('fuerst'), kraft: 5, gewicht: gewicht('fuerst') }, moves: { n: 'faust', s: 'griff', u: 'sprung', d: 'tritt' }, accent: '#b77cff',
  },
  flitz: {
    id: 'flitz', name: 'Flitz', short: 'Flitz', title: 'Wind-Ninja', tagline: 'Federleicht, 3 Luftsprünge, Teleport',
    stats: { tempo: tempo('flitz'), kraft: 2, gewicht: gewicht('flitz') }, moves: { n: 'stern', s: 'schnitt', u: 'blink', d: 'wirbel' }, accent: '#8fe0d0',
  },
  mira: {
    id: 'mira', name: 'Mira', short: 'Mira', title: 'Sternhexe', tagline: 'Fernkampf: Sternkugel aufladen',
    stats: { tempo: tempo('mira'), kraft: 3, gewicht: gewicht('mira') }, moves: { n: 'kugel', s: 'funke', u: 'besen', d: 'bann' }, accent: '#ffd25e',
  },
  bolzen: {
    id: 'bolzen', name: 'Bolzen', short: 'Bolzen', title: 'Schrottkoloss', tagline: 'Tonnenschwer, Rammbock, Bodenwelle',
    stats: { tempo: tempo('bolzen'), kraft: 5, gewicht: gewicht('bolzen') }, moves: { n: 'rfaust', s: 'ramme', u: 'duese', d: 'stampf' }, accent: '#f0973a',
  },
  kniff: {
    id: 'kniff', name: 'Kniff', short: 'Kniff', title: 'Gaukler', tagline: 'Trickser: Konter und Springfalle',
    stats: { tempo: tempo('kniff'), kraft: 3, gewicht: gewicht('kniff') }, moves: { n: 'konter', s: 'karten', u: 'ballon', d: 'falle' }, accent: '#f07aa8',
  },
};

export const isSmashChar = (c: unknown): c is SmashCharId => typeof c === 'string' && c in SMASH_CHARS;

/** Welcher Spezialmove (bei Figuren mit vier Moves) für SPEZIAL + Stick */
export function charMoveFor(c: SmashCharId, x: number, y: number): SmashMoveId | null {
  return SMASH_CHARS[c].moves?.[specDir(x, y)] ?? null;
}

/** Rückkehr-Move (SPEZIAL ▲) der Figur – beim eigenen Avatar nur, wenn das Gadget der Raketenrucksack ist */
export const upMove = (c: SmashCharId): SmashMoveId | null => SMASH_CHARS[c].moves?.u ?? null;

// ------------------------------------------------------------------ Normale Schläge

/**
 * Normale Schläge einer Figur aus den Standard-Schlägen: Schaden × `dmg`, Rückstoß × `kb`, Anlauf/Nachlauf × `speed`
 * (kleiner = schneller), Hitbox nach Körpergröße (Höhe exakt, Reichweite etwas gedämpft).
 */
function scaledAttacks(c: SmashCharId, k: { dmg: number; kb: number; speed: number }): Record<AttackId, AttackDef> {
  const B = SMASH_BODY[c];
  const hy = B.h / SMASH_BODY.self.h;
  const rx = 1 + (B.w / SMASH_BODY.self.w - 1) * 0.6;
  return Object.fromEntries(
    (Object.keys(ATTACKS) as AttackId[]).map((id) => {
      const a = ATTACKS[id];
      const box = { x: Math.round(a.box.x * rx), y: Math.round(a.box.y * hy), w: Math.round(a.box.w * rx), h: Math.round(a.box.h * hy) };
      return [id, { ...a, startup: Math.round(a.startup * k.speed), end: Math.round(a.end * k.speed), dmg: Math.max(2, Math.round(a.dmg * k.dmg)), base: Math.round(a.base * k.kb), scale: Math.round(a.scale * k.kb * 100) / 100, box }];
    }),
  ) as Record<AttackId, AttackDef>;
}

export const CHAR_ATTACKS: Record<SmashCharId, Record<AttackId, AttackDef>> = {
  self: ATTACKS,
  fuerst: FUERST_ATTACKS,
  /** schwach, aber blitzschnell */
  flitz: scaledAttacks('flitz', { dmg: 0.8, kb: 0.95, speed: 0.72 }),
  /** im Nahkampf fast normal */
  mira: scaledAttacks('mira', { dmg: 0.95, kb: 1, speed: 0.95 }),
  /** langsam und wuchtig */
  bolzen: scaledAttacks('bolzen', { dmg: 1.3, kb: 1.08, speed: 1.35 }),
  kniff: scaledAttacks('kniff', { dmg: 0.95, kb: 1, speed: 0.92 }),
};

// ------------------------------------------------------------------ Spezialmoves: Trefferwerte und Zeiten

export const FIG_HITS = {
  // Flitz
  stern: { dmg: 3, angle: 20, base: 55, scale: 0.6 } as HitData,
  schnitt: { dmg: 7, angle: 32, base: 115, scale: 1.8 } as HitData,
  /** Windstoß beim Auftauchen */
  blink: { dmg: 4, angle: 80, base: 90, scale: 0.8 } as HitData,
  /** trifft mehrmals (alle `FIG.WIRBEL_EVERY` ms) */
  wirbel: { dmg: 2, angle: 80, base: 75, scale: 0.4 } as HitData,
  // Mira
  /** Sternkugel getippt bzw. voll geladen (dazwischen linear, siehe `kugelHit`) */
  kugel: { dmg: 5, angle: 35, base: 80, scale: 0.9 } as HitData,
  kugelFull: { dmg: 18, angle: 40, base: 170, scale: 2.6 } as HitData,
  funke: { dmg: 9, angle: 55, base: 120, scale: 1.6 } as HitData,
  besen: { dmg: 5, angle: 70, base: 100, scale: 1 } as HitData,
  bann: { dmg: 8, angle: 50, base: 165, scale: 1.7 } as HitData,
  // Bolzen
  rfaust: { dmg: 13, angle: 40, base: 150, scale: 2.4 } as HitData,
  ramme: { dmg: 14, angle: 38, base: 170, scale: 2.6 } as HitData,
  /** Düsenflammen unter den Füßen: wenig Schaden, drücken nach unten weg */
  duese: { dmg: 3, angle: -50, base: 90, scale: 0.5 } as HitData,
  /** Stampfer direkt an den Füßen bzw. Sturzstampfer aus der Luft */
  stampf: { dmg: 10, angle: 70, base: 130, scale: 1.8 } as HitData,
  stampfLuft: { dmg: 10, angle: -70, base: 110, scale: 1.6 } as HitData,
  welle: { dmg: 8, angle: 75, base: 120, scale: 1.6 } as HitData,
  // Kniff
  /** Konter-Schlag: Schaden = max(`FIG.KONTER_MIN`, eingesteckter Schaden × `FIG.KONTER_K`) */
  konter: { dmg: 0, angle: 40, base: 160, scale: 2.4 } as HitData,
  karte: { dmg: 2, angle: 25, base: 75, scale: 0.9 } as HitData,
  ballon: { dmg: 5, angle: 85, base: 110, scale: 1 } as HitData,
  falle: { dmg: 8, angle: 88, base: 240, scale: 1.2 } as HitData,
};

export const FIG = {
  // Flitz
  STERN_SPEED: 430,
  STERN_MS: 360,
  SCHNITT_V: 470,
  SCHNITT_MS: 170,
  /** Windsprung: so lange verschwunden (unverwundbar), dann so weit weg in Stick-Richtung */
  BLINK_MS: 130,
  BLINK_DIST: 80,
  WIRBEL_EVERY: 95,
  // Mira
  KUGEL_MAX_MS: 1200,
  KUGEL_GRACE_MS: 80,
  KUGEL_SPEED: 250,
  KUGEL_SPEED_FULL: 360,
  KUGEL_MS: 1400,
  FUNKE_BOUNCES: 2,
  FUNKE_R: 26,
  BESEN_MS: 700,
  BESEN_VY: -270,
  BESEN_VX: 170,
  // Bolzen
  RFAUST_SPEED: 170,
  RFAUST_MAX: 430,
  RFAUST_ACCEL: 700,
  RFAUST_MS: 900,
  RAMME_V: 340,
  RAMME_MS: 380,
  DUESE_MS: 650,
  DUESE_VY: -300,
  DUESE_VX: 140,
  WELLE_V: 230,
  WELLE_MS: 650,
  // Kniff
  KONTER_MS: 320,
  KONTER_K: 1.2,
  KONTER_MIN: 8,
  /** Konter erreicht den Angreifer nur bis zu diesem Abstand (Fernschüsse werden nur abgefangen) */
  KONTER_REACH: 64,
  KARTE_SPEED: 360,
  KARTE_MS: 380,
  KARTE_SPREAD: 12,
  BALLON_MS: 1000,
  BALLON_VY: -190,
  BALLON_VX: 130,
  FALLE_ARM_MS: 400,
  FALLE_MS: 10_000,
};

/** Sternkugel mit Ladung 0…1 */
export function kugelHit(level: number): HitData {
  const a = FIG_HITS.kugel;
  const b = FIG_HITS.kugelFull;
  const m = (x: number, y: number) => x + (y - x) * level;
  return { dmg: Math.round(m(a.dmg, b.dmg)), angle: Math.round(m(a.angle, b.angle)), base: m(a.base, b.base), scale: m(a.scale, b.scale) };
}

/** Ladung 0…1 der Sternkugel aus der Haltezeit */
export const kugelLevel = (ms: number) => Math.max(0, Math.min(1, (ms - FIG.KUGEL_GRACE_MS) / (FIG.KUGEL_MAX_MS - FIG.KUGEL_GRACE_MS)));
