/**
 * Fallen-Parcours: gemeinsame Geometrie, Karten, Teile-Definitionen, Punktarten und Kollisions-Helfer.
 * Wird vom Server (Physik), von den Bots und vom TV (Zeichnen) benutzt.
 */

import { PLAYER_COLORS } from './players';

export type PartType = 'platform' | 'plank' | 'spring' | 'urchin' | 'cannon' | 'fan' | 'ice' | 'bomb' | 'mover';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ParcoursPart {
  id: number;
  type: PartType;
  /** Mittelpunkt (gerastert) */
  x: number;
  y: number;
  /** 0–3 in 90°-Schritten (0 = rechts bzw. waagerecht) */
  rot: number;
  owner: string;
}

export const PARCOURS = {
  ROUNDS: 6,
  TARGET: 15,
  INTRO_MS: 4000,
  COUNTDOWN_MS: 2500,
  /** Wertung mit Balken-Tabelle (Punkte wachsen am TV animiert an) */
  SCORE_MS: 7500,
  /** Bauen und Laufen haben KEIN Zeitlimit. Nur wer so lange gar nichts eingibt (AFK), wird übersprungen
   *  bzw. scheidet aus – ab AFK_WARN_MS Restzeit sieht er am Handy (und am TV) einen Hinweis. */
  AFK_MS: 60000,
  AFK_WARN_MS: 20000,
  /** Testspieler können sich festlaufen – damit eine reine Bot-Runde nicht ewig hängt */
  BOT_BUILD_MS: 20000,
  BOT_RUN_MS: 30000,
  /** Punkte */
  GOAL_PTS: 4,
  FIRST_PTS: 2,
  TRAP_PTS: 1,
  TRAP_MAX: 2,
  /** Physik (Pixel, Sekunden) */
  GRAVITY: 780,
  RUN: 100,
  GROUND_ACC: 900,
  AIR_ACC: 520,
  ICE_ACC: 120,
  JUMP_V: 300,
  JUMP_CUT: 0.45,
  /** Ein Sprung gilt mindestens so lange als „gehalten“ – auch ein kurzer Tipp reicht auf die nächste Stufe */
  MIN_HOLD_MS: 90,
  SPRING_V: 410,
  MAX_FALL: 330,
  WALL_SLIDE: 55,
  WIND_ACC: 1150,
  /** Großzügig: Wer mit normaler Reaktionszeit kurz nach der Kante drückt, springt noch */
  COYOTE_MS: 150,
  BUFFER_MS: 180,
  /** Spieler-Hitbox (Ursprung = Füße, Mitte) */
  PW: 8,
  PH: 13,
  /** Kokosnüsse */
  NUT_SPEED: 120,
  NUT_R: 3,
  NUT_EVERY_MS: 2400,
  /** Schwebeplattform */
  MOVER_RANGE: 30,
  MOVER_PERIOD_MS: 3200,
  /** Platzieren */
  GHOST_SPEED: 150,
  GRID: 4,
  BOMB_R: 24,
  /** Spielerfarben (bis 12) – Index = Spielerfarbe des Abends (`PLAYER_COLORS`) */
  COLORS: PLAYER_COLORS.map((c) => parseInt(c.hex.slice(1), 16)),
  MAX_RUNNERS: 12,
};

/** Spielfläche (unterhalb der HUD-Leiste) */
export const COURSE = { x: 0, y: 26, w: 480, h: 244 };
/** Ab hier ist Absturz (Wasser, Baugrube, Straße …) – tödlich */
export const WATER_Y = 250;

/** Ein festes Teil der Grundstrecke. `look` wählt nur die Optik am TV (siehe `client/art/parcours.ts`). */
export interface ParcoursSolid extends Rect {
  look: string;
  /** Rutschig wie die Eisfläche (gleiche Physik: kaum Haftung) */
  ice?: boolean;
  /** Von unten durchspringbar wie die Planke */
  oneway?: boolean;
}

export type ParcoursMapId = 'strand' | 'baustelle' | 'eis' | 'dach' | 'spuk';

/**
 * Eine Karte: Grundriss (Start links, Ziel rechts, feste Teile dazwischen) plus die Texte, die TV und Handy
 * zur Karte brauchen. Unten (ab `WATER_Y`) ist überall Absturz – nur die Optik unterscheidet sich.
 */
export interface ParcoursMap {
  id: ParcoursMapId;
  name: string;
  /** „vom Handtuch zur Cocktailbar“ */
  route: string;
  /** „zur Cocktailbar“ (Handy: „Ab zur Cocktailbar!“) */
  toGoal: string;
  /** „an der Bar“ (Handy: „Erster an der Bar!“) */
  atGoal: string;
  /** Ruf am TV, wenn jemand ankommt */
  cheer: string;
  /** Handy-Text nach einem Absturz */
  fall: string;
  /** Absturz-Effekt am TV: Wasser spritzt, Staub wirbelt, Schatten verschlucken */
  fallFx: 'splash' | 'dust' | 'shadow';
  solids: ParcoursSolid[];
  /** Zielbereich (Flagge) – wer ihn berührt, ist angekommen */
  goal: Rect;
  /** Hier darf nichts hingebaut werden (über dem Start und um das Ziel) */
  noBuild: Rect[];
  /** Startfläche: Läufer i steht bei x + (i % 12) · 5 auf Höhe y */
  spawn: { x: number; y: number };
}

/**
 * Alle Karten. Physik zum Bauen neuer Karten: ein voller Sprung schafft ~55 px hoch und ~75 px weit,
 * ein kurzer Tipp ~30 px hoch. Lücken bleiben um 30–40 px, Stufen nach oben höchstens ~30 px und Landeflächen
 * mindestens ~40 px breit, damit Bots (und alle am Tisch) die leere Strecke sicher schaffen – schwer wird
 * sie erst durch die Fallen.
 * `npm run test:parcours` prüft jede Karte (Überlappungen, Start/Ziel frei, Test-Läufer kommen ohne Fallen an).
 */
export const PARCOURS_MAPS: Record<ParcoursMapId, ParcoursMap> = {
  strand: {
    id: 'strand',
    name: 'Strand',
    route: 'vom Handtuch zur Cocktailbar',
    toGoal: 'zur Cocktailbar',
    atGoal: 'an der Bar',
    cheer: 'Prost!',
    fall: 'Platsch – ab ins Wasser!',
    fallFx: 'splash',
    // Strand (Start) → Felsen → Steg mit Cocktailbar (Ziel)
    solids: [
      { x: 0, y: 200, w: 76, h: 70, look: 'beach' },
      { x: 116, y: 214, w: 40, h: 56, look: 'rock' },
      { x: 200, y: 198, w: 32, h: 72, look: 'rock' },
      { x: 290, y: 210, w: 32, h: 60, look: 'rock' },
      { x: 380, y: 196, w: 100, h: 74, look: 'pier' },
    ],
    goal: { x: 440, y: 120, w: 40, h: 76 },
    noBuild: [
      { x: 0, y: 150, w: 80, h: 50 },
      { x: 384, y: 110, w: 96, h: 86 },
    ],
    spawn: { x: 10, y: 200 },
  },
  baustelle: {
    id: 'baustelle',
    name: 'Baustelle',
    route: 'vom Bauwagen zum Richtkranz',
    toGoal: 'zum Richtkranz',
    atGoal: 'am Richtkranz',
    cheer: 'Richtfest!',
    fall: 'Rumms – ab in die Baugrube!',
    fallFx: 'dust',
    // Bauwagen (Start) → Stahlträger auf Stützen → Träger am Kranhaken → Rohbau mit Richtkranz (Ziel)
    solids: [
      { x: 0, y: 198, w: 80, h: 72, look: 'trailer' },
      { x: 112, y: 188, w: 52, h: 8, look: 'beam' },
      { x: 132, y: 196, w: 12, h: 74, look: 'column' },
      { x: 196, y: 162, w: 52, h: 8, look: 'beam' },
      { x: 216, y: 170, w: 12, h: 100, look: 'column' },
      { x: 282, y: 180, w: 48, h: 8, look: 'hook' },
      { x: 364, y: 156, w: 46, h: 114, look: 'shell' },
      { x: 430, y: 134, w: 50, h: 136, look: 'shell' },
    ],
    goal: { x: 444, y: 62, w: 36, h: 72 },
    noBuild: [
      { x: 0, y: 148, w: 84, h: 50 },
      { x: 426, y: 54, w: 54, h: 80 },
    ],
    spawn: { x: 12, y: 198 },
  },
  eis: {
    id: 'eis',
    name: 'Eishöhle',
    route: 'vom Iglu zum heißen Kakao',
    toGoal: 'zum heißen Kakao',
    atGoal: 'beim Kakao',
    cheer: 'Kakao!',
    fall: 'Knack – eingebrochen ins Eiswasser!',
    fallFx: 'splash',
    // Hoch oben am Iglu (Start) → runter auf rutschige Eisschollen → Eissäule → Kristallstufen → Kakao-Stand (Ziel)
    solids: [
      { x: 0, y: 160, w: 80, h: 110, look: 'snow' },
      { x: 110, y: 208, w: 56, h: 62, look: 'floe', ice: true },
      { x: 198, y: 214, w: 48, h: 56, look: 'floe', ice: true },
      { x: 278, y: 188, w: 42, h: 82, look: 'icepillar', ice: true },
      { x: 352, y: 168, w: 44, h: 102, look: 'crystal' },
      { x: 426, y: 150, w: 54, h: 120, look: 'snow' },
      // Eiszapfen von der Decke: nur ein Trampolin schießt so hoch
      { x: 178, y: 26, w: 18, h: 64, look: 'stalactite' },
      { x: 318, y: 26, w: 22, h: 52, look: 'stalactite' },
    ],
    goal: { x: 444, y: 78, w: 36, h: 72 },
    noBuild: [
      { x: 0, y: 110, w: 84, h: 50 },
      { x: 422, y: 70, w: 58, h: 80 },
    ],
    spawn: { x: 10, y: 160 },
  },
  dach: {
    id: 'dach',
    name: 'Dächer bei Nacht',
    route: 'vom Treppenhaus zur Dachparty',
    toGoal: 'zur Dachparty',
    atGoal: 'auf der Party',
    cheer: 'Party!',
    fall: 'Abgestürzt – zum Glück ins Sprungtuch!',
    fallFx: 'dust',
    // Dach mit Treppenhaus (Start) → Lücken zwischen Hochhäusern, Klimagerät, Leuchtreklame → Dachparty (Ziel)
    solids: [
      { x: 0, y: 192, w: 86, h: 78, look: 'roof' },
      { x: 122, y: 208, w: 78, h: 62, look: 'roof' },
      { x: 138, y: 196, w: 18, h: 12, look: 'ac' },
      { x: 234, y: 180, w: 50, h: 90, look: 'tower' },
      { x: 300, y: 140, w: 44, h: 4, look: 'neon', oneway: true },
      { x: 316, y: 206, w: 54, h: 64, look: 'roof' },
      { x: 404, y: 186, w: 76, h: 84, look: 'roof' },
    ],
    goal: { x: 444, y: 110, w: 36, h: 76 },
    noBuild: [
      { x: 0, y: 142, w: 90, h: 50 },
      { x: 400, y: 100, w: 80, h: 86 },
    ],
    spawn: { x: 12, y: 192 },
  },
  spuk: {
    id: 'spuk',
    name: 'Spukschloss',
    route: 'vom Sarg zum Ausgang',
    toGoal: 'zum Ausgang',
    atGoal: 'draußen',
    cheer: 'Gerettet!',
    fall: 'Krach – durch die morschen Dielen!',
    fallFx: 'shadow',
    // Gruft mit Sarg (Start) → Truhe → Bücherregal → Kronleuchter (durchspringbar) → Standuhr → Treppe zum Ausgang (Ziel)
    solids: [
      { x: 0, y: 206, w: 82, h: 64, look: 'crypt' },
      { x: 114, y: 190, w: 44, h: 80, look: 'chest' },
      { x: 190, y: 162, w: 40, h: 108, look: 'shelf' },
      { x: 262, y: 140, w: 50, h: 4, look: 'chandelier', oneway: true },
      { x: 342, y: 160, w: 44, h: 110, look: 'clock' },
      { x: 416, y: 176, w: 64, h: 94, look: 'stairs' },
    ],
    goal: { x: 444, y: 100, w: 36, h: 76 },
    noBuild: [
      { x: 0, y: 156, w: 86, h: 50 },
      { x: 412, y: 90, w: 68, h: 86 },
    ],
    spawn: { x: 10, y: 206 },
  },
};

export const PARCOURS_MAP_IDS = Object.keys(PARCOURS_MAPS) as ParcoursMapId[];
export const isParcoursMap = (id: unknown): id is ParcoursMapId => typeof id === 'string' && id in PARCOURS_MAPS;
export const parcoursMap = (id: ParcoursMapId | undefined) => PARCOURS_MAPS[id ?? 'strand'] ?? PARCOURS_MAPS.strand;

/** Startplatz von Läufer i (bis 12 nebeneinander, 5 px Abstand) */
export function spawnPos(map: ParcoursMap, i: number): { x: number; y: number } {
  return { x: map.spawn.x + (i % 12) * 5, y: map.spawn.y };
}

export interface PartDef {
  name: string;
  desc: string;
  w: number;
  h: number;
  /** Anzahl Drehstufen (1 = nicht drehbar) */
  rots: 1 | 2 | 4;
  kind: 'solid' | 'oneway' | 'hazard' | 'bomb';
}

export const PART_DEFS: Record<PartType, PartDef> = {
  platform: { name: 'Plattform', desc: 'Fester Block zum Draufstellen', w: 32, h: 8, rots: 2, kind: 'solid' },
  plank: { name: 'Planke', desc: 'Von unten durchspringbar', w: 48, h: 4, rots: 1, kind: 'oneway' },
  spring: { name: 'Trampolin', desc: 'Schleudert hoch hinaus', w: 16, h: 8, rots: 1, kind: 'solid' },
  urchin: { name: 'Seeigel', desc: 'Stachelig – Berührung = raus', w: 12, h: 10, rots: 1, kind: 'hazard' },
  cannon: { name: 'Kokosnuss-Kanone', desc: 'Schießt regelmäßig Kokosnüsse', w: 16, h: 12, rots: 4, kind: 'solid' },
  fan: { name: 'Ventilator', desc: 'Pustet alle weg', w: 14, h: 14, rots: 4, kind: 'solid' },
  ice: { name: 'Eisfläche', desc: 'Rutschig wie ein Eis am Stiel', w: 40, h: 8, rots: 1, kind: 'solid' },
  bomb: { name: 'Bombe', desc: 'Sprengt ein Teil weg', w: 16, h: 16, rots: 1, kind: 'bomb' },
  mover: { name: 'Schwebeplattform', desc: 'Fährt hin und her', w: 32, h: 6, rots: 2, kind: 'solid' },
};

export const PART_TYPES = Object.keys(PART_DEFS) as PartType[];

/** Richtungsvektor für Drehstufe (0 = rechts, 1 = unten, 2 = links, 3 = oben) */
export const DIRS: [number, number][] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

export function partSize(type: PartType, rot: number): { w: number; h: number } {
  const d = PART_DEFS[type];
  // Plattform: Drehung 1 = senkrechte Wand. Schwebeplattform bleibt waagerecht (Drehung = Fahrtrichtung).
  if ((type === 'platform' || type === 'cannon' || type === 'fan') && rot % 2 === 1) return { w: d.h, h: d.w };
  return { w: d.w, h: d.h };
}

/** Versatz der Schwebeplattform zum Zeitpunkt t (ms seit Laufbeginn) */
export function moverOffset(p: Pick<ParcoursPart, 'rot' | 'id'>, t: number): { dx: number; dy: number } {
  const ph = (t / PARCOURS.MOVER_PERIOD_MS + p.id * 0.17) * Math.PI * 2;
  const o = Math.sin(ph) * PARCOURS.MOVER_RANGE;
  return p.rot % 2 === 0 ? { dx: o, dy: 0 } : { dx: 0, dy: o };
}

/** Kollisionsbox eines Teils (t = Laufzeit für Schwebeplattformen) */
export function partRect(p: ParcoursPart, t = 0): Rect {
  const { w, h } = partSize(p.type, p.rot);
  let x = p.x - w / 2;
  let y = p.y - h / 2;
  if (p.type === 'mover') {
    const o = moverOffset(p, t);
    x += o.dx;
    y += o.dy;
  }
  return { x, y, w, h };
}

/** Bereich, den eine Schwebeplattform insgesamt überstreicht (fürs Platzieren) */
export function partFootprint(p: ParcoursPart): Rect {
  const r = partRect(p, 0);
  if (p.type !== 'mover') return r;
  const R = PARCOURS.MOVER_RANGE;
  return p.rot % 2 === 0 ? { x: r.x - R, y: r.y, w: r.w + 2 * R, h: r.h } : { x: r.x, y: r.y - R, w: r.w, h: r.h + 2 * R };
}

/** Windzone eines Ventilators */
export function fanZone(p: ParcoursPart): Rect {
  const r = partRect(p);
  const L = 70;
  switch (p.rot % 4) {
    case 0:
      return { x: r.x + r.w, y: r.y - 3, w: L, h: r.h + 6 };
    case 1:
      return { x: r.x - 3, y: r.y + r.h, w: r.w + 6, h: L };
    case 2:
      return { x: r.x - L, y: r.y - 3, w: L, h: r.h + 6 };
    default:
      return { x: r.x - 3, y: r.y - L, w: r.w + 6, h: L };
  }
}

export const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

export const runnerRect = (x: number, y: number): Rect => ({ x: x - PARCOURS.PW / 2, y: y - PARCOURS.PH, w: PARCOURS.PW, h: PARCOURS.PH });

/** Darf hier gebaut werden? */
export function canPlace(type: PartType, x: number, y: number, rot: number, parts: ParcoursPart[], map: ParcoursMap): boolean {
  if (type === 'bomb') return y > COURSE.y && y < WATER_Y && x > 0 && x < COURSE.w;
  const probe: ParcoursPart = { id: 0, type, x, y, rot, owner: '' };
  const r = partFootprint(probe);
  if (r.x < 0 || r.x + r.w > COURSE.w || r.y < COURSE.y + 4 || r.y + r.h > WATER_Y) return false;
  if (map.solids.some((b) => overlaps(r, b))) return false;
  if (map.noBuild.some((b) => overlaps(r, b))) return false;
  return !parts.some((p) => overlaps(r, partFootprint(p)));
}

/** Startposition der Bau-Geister */
export function ghostStart(i: number): { x: number; y: number } {
  return { x: 120 + (i % 4) * 72, y: 70 + Math.floor(i / 4) * 40 };
}

export const snap = (v: number) => Math.round(v / PARCOURS.GRID) * PARCOURS.GRID;

// ---------------------------------------------------------------- Punkte-Tabelle

/** Punktarten in der Reihenfolge, in der sie im Balken anwachsen – Farbe/Kürzel für TV-Tabelle und Handy */
export const GAIN_KINDS = [
  { key: 'goal', label: 'Ziel', short: 'Z', color: 0x46b04a, pts: `+${PARCOURS.GOAL_PTS}` },
  { key: 'first', label: 'Erster', short: '1.', color: 0xf0b62e, pts: `+${PARCOURS.FIRST_PTS}` },
  { key: 'traps', label: 'Falle', short: 'F', color: 0xd8473c, pts: `+${PARCOURS.TRAP_PTS}/Opfer` },
] as const;

export type GainKind = (typeof GAIN_KINDS)[number]['key'];

/** Summe einer Runden-Wertung */
export const gainTotal = (g: Record<GainKind, number>) => GAIN_KINDS.reduce((s, k) => s + g[k.key], 0);

// ---------------------------------------------------------------- Bots / Tests

interface PlanSolid {
  r: Rect;
  oneway: boolean;
  /** Schwebeplattform: Kollisionsbox hängt von der Zeit ab */
  part?: ParcoursPart;
}

/** Haltedauern (ms), die ein Läufer ausprobiert – vom kurzen Tipp bis ganz durchgedrückt */
const HOLDS = [90, 150, 210, 270, 330, 400, 480];

/**
 * Sprung im Kopf durchrechnen (gleiche Physik wie `server/parcours.ts`, ohne Wind und Eis): Der Läufer rennt
 * von (x0, y0) nach rechts, der Sprung kommt nach `press` ms an (über die Kante hinaus nur in der Coyote-Zeit;
 * `Infinity` = gar nicht springen, nur von der Kante laufen), der Knopf bleibt `hold` ms gedrückt.
 * Liefert Absprung- und Landestelle (oder tot / nirgends gelandet).
 */
function simJump(solids: PlanSolid[], hazards: Rect[], map: ParcoursMap, t0: number, x0: number, y0: number, press: number, hold: number) {
  const P = PARCOURS;
  const dt = 0.0125;
  let x = x0;
  let y = y0;
  let vx = P.RUN;
  let vy = 0;
  let ms = 0;
  let ground = true;
  let leftAt = -1;
  let jumpAt = -1;
  let tx = x0;
  let cut = false;
  const dead = { x, y, tx, ground: null, dead: true } as const;
  const at = (s: PlanSolid) => (s.part ? partRect(s.part, t0 + ms) : s.r);
  for (let i = 0; i < 260; i++) {
    ms += dt * 1000;
    if (jumpAt < 0 && ms >= press) {
      // Etwas Sicherheitsabstand zur Coyote-Grenze (der Server wendet Eingaben erst im nächsten Takt an)
      if (!ground && (leftAt < 0 || ms - leftAt > P.COYOTE_MS - 20)) return dead;
      vy = -P.JUMP_V;
      ground = false;
      jumpAt = ms;
      tx = x;
    }
    if (jumpAt >= 0 && !cut && ms - jumpAt >= Math.max(hold, P.MIN_HOLD_MS)) {
      cut = true;
      if (hold < P.MIN_HOLD_MS ? vy < -120 : vy < 0) vy *= P.JUMP_CUT;
    }
    vx = Math.min(P.RUN, vx + (ground ? P.GROUND_ACC : P.AIR_ACC) * dt);
    vy = Math.min(P.MAX_FALL, vy + P.GRAVITY * dt);
    x += vx * dt;
    for (const s of solids) {
      if (s.oneway) continue;
      const r = at(s);
      if (overlaps(runnerRect(x, y), r)) {
        x = r.x - P.PW / 2 - 0.01;
        vx = 0;
      }
    }
    const prevY = y;
    const wasGround = ground;
    y += vy * dt;
    ground = false;
    for (const s of solids) {
      const r = at(s);
      if (!overlaps(runnerRect(x, y), r)) continue;
      if (s.oneway ? vy >= 0 && prevY <= r.y + 1.5 : vy >= 0) {
        if (jumpAt >= 0 || leftAt >= 0) return { x, y: r.y, tx, ground: r, dead: false };
        y = r.y;
        vy = 0;
        ground = true;
      } else if (!s.oneway) {
        y = r.y + r.h + P.PH + 0.01;
        vy = 0;
      }
    }
    if (wasGround && !ground && leftAt < 0) leftAt = ms;
    const box = runnerRect(x, y);
    if (hazards.some((h) => overlaps(box, h)) || y > WATER_Y + 6) return dead;
    if (overlaps(box, map.goal)) return { x, y, tx, ground: map.goal, dead: false };
  }
  return dead;
}

/**
 * Was macht ein Läufer, der nach rechts rennt? Lücke, Wand oder Gefahr vor ihm → springen, sonst null.
 * Sein Sprung kommt `lag` ms (von–bis) verspätet an (Reaktionszeit; das Loslassen genauso, die Haltedauer
 * selbst stimmt), darum schaut er so weit voraus, wie ihn die längste Verzögerung trägt, und rechnet die
 * Haltedauer (ms) im Kopf aus: jede Haltedauer für frühe/mittlere/späte Ankunft durchspielen; es gewinnt die,
 * mit der er am häufigsten (bei Gleichstand: am sichersten) drüben landet. Klappt es einen Takt später
 * deutlich öfter, wartet er noch (null).
 * Gemeinsam für die Testspieler (`server/botclient.ts`) und `npm run test:parcours`.
 */
export function jumpPlan(
  map: ParcoursMap,
  parts: ParcoursPart[],
  t: number,
  nuts: { x: number; y: number }[],
  r: { x: number; y: number },
  lag: readonly [number, number] = [0, 0],
): number | null {
  const lead = (PARCOURS.RUN * lag[1]) / 1000;
  const solids: PlanSolid[] = map.solids.map((s) => ({ r: s, oneway: !!s.oneway }));
  const hazards: Rect[] = [];
  for (const p of parts) {
    const k = PART_DEFS[p.type].kind;
    if (k === 'hazard') hazards.push(partRect(p));
    else if (k === 'solid' || k === 'oneway') solids.push({ r: partRect(p, t), oneway: k === 'oneway', ...(p.type === 'mover' ? { part: p } : {}) });
  }
  const hit = (rc: Rect) => solids.some((s) => overlaps(rc, s.r));
  const gapAhead = !hit({ x: r.x + 3 + lead, y: r.y + 1, w: 6, h: 40 });
  const wallAhead = hit({ x: r.x + 4, y: r.y - PARCOURS.PH + 2, w: 10 + lead / 2, h: PARCOURS.PH - 4 });
  const danger =
    hazards.some((h) => overlaps(h, { x: r.x + 2, y: r.y - 40, w: 26 + lead, h: 44 })) ||
    nuts.some((n) => Math.abs(n.x - r.x) < 34 + lead && Math.abs(n.y - (r.y - 6)) < 14);
  if (!gapAhead && !wallAhead && !danger) return null;
  // Eingaben landen frühestens im nächsten Server-Takt (alle 50 ms)
  const lags = lag[1] > lag[0] ? [lag[0] + 5, lag[0] + 25 + (lag[1] - lag[0]) / 3, lag[1] - 25 + (2 * (lag[1] - lag[0])) / 3, lag[1] + 45].sort((a, b) => a - b) : [lag[0] + 25];
  // Beste Haltedauer, wenn er `later` ms später losdrückt. Kandidaten: gar nicht springen (einfach
  // runterlaufen, z. B. auf eine tiefere Scholle) und jede Haltedauer
  const choose = (later: number) => {
    let best: number | null = HOLDS[HOLDS.length - 1];
    let bestScore = -Infinity;
    for (const hold of [null, ...HOLDS]) {
      let hits = 0;
      let tries = 0;
      let margin = 0;
      for (const press of hold === null ? [Infinity] : lags) {
        tries++;
        const res = simJump(solids, hazards, map, t, r.x, r.y, press + later, hold ?? 0);
        if (res.dead || !res.ground) continue;
        // Auf derselben Fläche kurz dahinter gelandet ist kein Fortschritt
        if (res.ground !== map.goal && res.x < res.tx + 16) continue;
        hits++;
        margin += res.ground === map.goal ? 40 : Math.min(res.x - res.ground.x - PARCOURS.PW / 2, res.ground.x + res.ground.w - res.x - PARCOURS.PW / 2, 40);
      }
      const score = (hits / tries) * 900 + margin / Math.max(1, hits);
      if (score > bestScore + 0.5) {
        bestScore = score;
        best = hold;
      }
    }
    return { best, score: bestScore };
  };
  const now = choose(0);
  // Einen Takt (50 ms) später abspringen klappt deutlich öfter? Dann noch warten (nicht bei Gefahr im Anflug)
  if (!danger && choose(50).score > now.score + 60) return null;
  // Nichts klappt sicher: dann wenigstens voll durchdrücken
  return now.score < 1 ? HOLDS[HOLDS.length - 1] : now.best;
}
