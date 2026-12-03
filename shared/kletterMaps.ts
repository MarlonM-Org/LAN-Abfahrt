/**
 * Gipfelsturm: die Karten. Jede Karte ist ein Turm (`H` hoch, 446 breit), unten der Startboden (Fähnchen 0), oben die
 * Ziel-Plattform. Fähnchen höchstens ~190 px auseinander, damit im Bild immer eins zum Wiedereinsteigen liegt
 * (`npm run test:kletter` prüft das, dazu: nichts ragt aus dem Turm, keine Überlappungen, jeder Weg-Schritt hat einen
 * Sprung-Plan, keine Sackgassen, ein Test-Läufer mit Bot-Plan kommt auf der echten Physik oben an).
 *
 * Physik zum Bauen (`KL` in shared/kletter.ts): kurzer Tipp ≈ 27 px hoch / 40 px weit, ganz gehalten ≈ 56 px hoch /
 * 61 px weit (aus dem Stand), Hechtsprung ≈ 120 px weit (+ ~10 px höher), Trampolin ≈ 120 px hoch. Stufen nach oben
 * meist 34–42 px, Lücken 10–40 px; eine Hechtsprung-Lücke (≈ 80 px) pro Karte – und immer genug Platz für 12 Leute.
 *
 * `look` wählt nur die Optik (`client/art/kletter.ts`).
 */
import type { KlLadder, KlMap, KlMapId, KlPendulum, KlPlat, KlRollerSrc, KlSweeper, KlWind } from './kletter';

type Extra = Omit<KlPlat, 'x0' | 'x1' | 'y' | 'look'>;
const P = (x0: number, x1: number, y: number, look: string, extra: Extra = {}): KlPlat => ({ x0, x1, y, look, ...extra });

interface MapDef {
  id: KlMapId;
  name: string;
  icon: string;
  route: string;
  top: string;
  H: number;
  /** Plattformen mit Namen (für den Weg) */
  plats: Record<string, KlPlat>;
  path: string[];
  ladders?: KlLadder[];
  pendulums?: KlPendulum[];
  sweepers?: KlSweeper[];
  rollers?: KlRollerSrc[];
  winds?: KlWind[];
}

function build(d: MapDef): KlMap {
  const names = Object.keys(d.plats);
  return {
    id: d.id,
    name: d.name,
    icon: d.icon,
    route: d.route,
    top: d.top,
    H: d.H,
    plats: names.map((n) => d.plats[n]),
    path: d.path.map((n) => {
      const i = names.indexOf(n);
      if (i < 0) throw new Error(`Kletter-Karte ${d.id}: Weg-Punkt ${n} fehlt`);
      return i;
    }),
    ladders: d.ladders ?? [],
    pendulums: d.pendulums ?? [],
    sweepers: d.sweepers ?? [],
    rollers: d.rollers ?? [],
    winds: d.winds ?? [],
  };
}

// ================================================================== Baustellen-Kran

/**
 * Vom Bauzaun zur Kranspitze: Paletten, Stahlträger und Gerüstbretter im Zickzack, zwei Leitern am Gerüst, schwingende
 * Kranlasten, ein Förderband, lose Bretter (bröckeln), ein Matratzen-Stapel als Trampolin, eine Palette am Kranhaken
 * (fährt) und ganz oben der Lastenaufzug zur Kranspitze mit dem Richtkranz.
 */
const kran = build({
  id: 'kran',
  name: 'Baustellen-Kran',
  icon: '🏗️',
  route: 'vom Bauzaun zur Kranspitze',
  top: 'die Kranspitze',
  H: 1500,
  plats: {
    floor: P(0, 446, 1490, 'ground', { cp: true }),
    a1: P(40, 100, 1452, 'pallet'),
    a2: P(125, 215, 1414, 'girder'),
    a3: P(240, 310, 1376, 'board'),
    a4: P(330, 440, 1338, 'girder'),
    a5: P(180, 320, 1300, 'deck', { cp: true }),
    b1: P(30, 150, 1262, 'belt', { belt: -38 }),
    b2: P(0, 84, 1222, 'girder'),
    b3: P(110, 180, 1186, 'board', { crumble: true }),
    b4: P(205, 290, 1150, 'girder'),
    b5: P(300, 440, 1112, 'deck', { cp: true }),
    c1: P(250, 300, 1076, 'girder'),
    c2: P(120, 172, 1060, 'hook', { move: { dx: 70, dy: 0, ms: 5600 } }),
    c3: P(40, 110, 1020, 'girder'),
    c4: P(0, 32, 1036, 'mattress', { spring: true }),
    c5: P(0, 150, 925, 'deck', { cp: true }),
    d1: P(170, 250, 888, 'girder'),
    d2: P(270, 350, 852, 'board'),
    d3: P(360, 440, 816, 'girder'),
    d4: P(200, 272, 792, 'girder'),
    d5: P(20, 170, 756, 'deck', { cp: true }),
    e1: P(190, 260, 720, 'board'),
    e2: P(280, 340, 684, 'board', { crumble: true }),
    e3: P(350, 440, 648, 'girder'),
    e5: P(250, 310, 610, 'girder'),
    e4: P(300, 440, 560, 'deck', { cp: true }),
    f1: P(150, 280, 524, 'belt', { belt: 42 }),
    f2: P(60, 130, 488, 'girder'),
    f3: P(0, 80, 450, 'board'),
    f4: P(100, 190, 412, 'girder'),
    f5: P(170, 320, 374, 'deck', { cp: true }),
    g1: P(336, 400, 338, 'lift', { move: { dx: 0, dy: 40, ms: 6000, ph: 0.25 } }),
    g2: P(256, 326, 262, 'girder'),
    g3: P(140, 230, 226, 'deck', { cp: true }),
    g4: P(40, 116, 190, 'girder'),
    g5: P(130, 200, 152, 'board'),
    g6: P(220, 290, 116, 'girder'),
    goal: P(300, 440, 80, 'jib', { goal: true }),
  },
  path: ['floor', 'a1', 'a2', 'a3', 'a4', 'a5', 'b1', 'b2', 'b3', 'b4', 'b5', 'c1', 'c2', 'c3', 'c5', 'd1', 'd2', 'd3', 'd4', 'd5', 'e1', 'e2', 'e3', 'e4', 'f1', 'f2', 'f3', 'f4', 'f5', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'goal'],
  ladders: [
    { x: 424, top: 1338, bottom: 1490 },
    { x: 424, top: 560, bottom: 648 },
  ],
  pendulums: [
    { x: 228, y: 1272, len: 82, amp: 0.62, ms: 3400, r: 10, look: 'load' },
    { x: 310, y: 750, len: 70, amp: 0.7, ms: 3000, ph: 0.3, r: 10, look: 'load' },
    { x: 186, y: 120, len: 70, amp: 0.65, ms: 3200, ph: 0.6, r: 9, look: 'load' },
  ],
});

// ================================================================== Eis-Gipfel

/**
 * Vom Basislager zum Gipfelkreuz: Felsnasen und spiegelglatte Eiskanten (rutschen nach), Eisschollen, die unter den
 * Füßen brechen, Seilleitern, eine Gondel über die Gletscherspalte, Schneesturm-Böen und Schneebälle, die von oben
 * herunterkullern.
 */
const eis = build({
  id: 'eis',
  name: 'Eis-Gipfel',
  icon: '🏔️',
  route: 'vom Basislager zum Gipfelkreuz',
  top: 'das Gipfelkreuz',
  H: 1480,
  plats: {
    floor: P(0, 446, 1470, 'snow', { cp: true }),
    a1: P(60, 130, 1432, 'rock'),
    a2: P(160, 230, 1396, 'ice', { ice: true }),
    a3: P(250, 320, 1360, 'rock'),
    a4: P(340, 446, 1324, 'ice', { ice: true }),
    a5: P(170, 330, 1286, 'ledge', { cp: true }),
    b1: P(40, 150, 1250, 'rock'),
    b2: P(0, 70, 1212, 'rock'),
    b3: P(95, 165, 1176, 'floe', { crumble: true }),
    b4: P(185, 265, 1140, 'ice', { ice: true }),
    b5: P(280, 446, 1102, 'ledge', { cp: true }),
    c1: P(330, 400, 1066, 'rock'),
    c2: P(200, 250, 1040, 'gondola', { move: { dx: 88, dy: 0, ms: 6200 } }),
    c3: P(20, 92, 1004, 'rock'),
    c4: P(112, 182, 966, 'ice', { ice: true }),
    c5: P(200, 340, 928, 'ledge', { cp: true }),
    d1: P(360, 446, 892, 'rock'),
    d2: P(260, 330, 856, 'ice', { ice: true }),
    d3: P(96, 170, 846, 'rock'),
    d4: P(10, 80, 810, 'rock'),
    d5: P(40, 200, 772, 'ledge', { cp: true }),
    e1: P(220, 300, 736, 'ice', { ice: true }),
    e2: P(320, 380, 700, 'floe', { crumble: true }),
    e3: P(390, 446, 664, 'rock'),
    e4: P(280, 360, 630, 'rock'),
    e5: P(100, 250, 598, 'ledge', { cp: true }),
    f1: P(260, 340, 562, 'ice', { ice: true }),
    f2: P(360, 446, 526, 'rock'),
    f3: P(250, 320, 490, 'rock'),
    f4: P(150, 220, 456, 'floe', { crumble: true }),
    f5: P(0, 140, 420, 'ledge', { cp: true }),
    g1: P(160, 230, 384, 'rock'),
    g2: P(250, 320, 348, 'ice', { ice: true }),
    g3: P(340, 446, 312, 'rock'),
    g4: P(180, 320, 274, 'ledge', { cp: true }),
    g5: P(60, 160, 238, 'ice', { ice: true }),
    g6: P(0, 62, 200, 'rock'),
    g7: P(60, 160, 164, 'ledge', { cp: true }),
    g8: P(170, 240, 128, 'ice', { ice: true }),
    goal: P(250, 446, 92, 'summit', { goal: true }),
  },
  path: ['floor', 'a1', 'a2', 'a3', 'a4', 'a5', 'b1', 'b2', 'b3', 'b4', 'b5', 'c1', 'c2', 'c3', 'c4', 'c5', 'd1', 'd2', 'd3', 'd4', 'd5', 'e1', 'e2', 'e3', 'e4', 'e5', 'f1', 'f2', 'f3', 'f4', 'f5', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'goal'],
  ladders: [
    { x: 300, top: 1360, bottom: 1470 },
    { x: 180, top: 598, bottom: 772 },
  ],
  rollers: [
    { x: 436, y: 80, dir: -1, every: 6400, speed: 70, r: 6, look: 'snowball', until: 470 },
    { x: 436, y: 652, dir: -1, every: 6400, ph: 0.5, speed: 64, r: 6, look: 'snowball', until: 960 },
  ],
  winds: [
    { x0: 0, x1: 446, y0: 1180, y1: 1262, dir: 1, every: 9000, warn: 1500, on: 1700, v: 50 },
    { x0: 0, x1: 446, y0: 418, y1: 570, dir: -1, every: 9400, warn: 1500, on: 1700, ph: 0.4, v: 42 },
  ],
});

// ================================================================== Dschungel-Tempel

/**
 * Vom Flussufer zum goldenen Götzen: Tempelstufen aus Stein (manche bröckeln), Trampolin-Blätter, Baumstämme an Lianen
 * (Pendel), Lianen-Leitern, ein Steinblock, der auf und ab fährt, und rollende Steinkugeln.
 */
const tempel = build({
  id: 'tempel',
  name: 'Dschungel-Tempel',
  icon: '🗿',
  route: 'vom Flussufer zum goldenen Götzen',
  top: 'den goldenen Götzen',
  H: 1500,
  plats: {
    floor: P(0, 446, 1490, 'mud', { cp: true }),
    a1: P(40, 110, 1452, 'stone'),
    a2: P(140, 210, 1416, 'stone'),
    a3: P(224, 256, 1430, 'leaf', { spring: true }),
    a4: P(300, 370, 1380, 'stone'),
    a6: P(380, 446, 1344, 'stone', { crumble: true }),
    a5: P(200, 340, 1316, 'temple', { cp: true }),
    b1: P(360, 446, 1280, 'stone'),
    b2: P(250, 330, 1244, 'stone'),
    b3: P(140, 220, 1208, 'stone'),
    b4: P(30, 110, 1172, 'stone'),
    b5: P(100, 260, 1134, 'temple', { cp: true }),
    c1: P(280, 350, 1098, 'stone'),
    c2: P(370, 430, 1040, 'block', { move: { dx: 0, dy: 45, ms: 6000 } }),
    c3: P(300, 360, 962, 'stone'),
    c4: P(120, 280, 940, 'temple', { cp: true }),
    d1: P(40, 100, 904, 'stone', { crumble: true }),
    d2: P(0, 50, 868, 'stone', { crumble: true }),
    d3: P(70, 140, 832, 'stone'),
    d4: P(228, 300, 822, 'stone'),
    d5: P(300, 446, 786, 'temple', { cp: true }),
    e1: P(330, 400, 750, 'stone'),
    e2: P(220, 300, 714, 'stone'),
    e3: P(150, 182, 726, 'leaf', { spring: true }),
    e4: P(30, 110, 680, 'stone'),
    e6: P(0, 60, 644, 'stone'),
    e5: P(60, 200, 610, 'temple', { cp: true }),
    f1: P(210, 280, 574, 'stone'),
    f2: P(300, 370, 538, 'stone'),
    f3: P(390, 446, 502, 'stone', { crumble: true }),
    f4: P(290, 360, 466, 'stone'),
    f5: P(120, 280, 430, 'temple', { cp: true }),
    g1: P(36, 96, 380, 'block', { move: { dx: 0, dy: 40, ms: 6000, ph: 0.5 } }),
    g2: P(120, 190, 300, 'stone'),
    g3: P(210, 280, 264, 'stone'),
    g4: P(290, 446, 228, 'temple', { cp: true }),
    g5: P(200, 270, 192, 'stone'),
    g6: P(100, 170, 156, 'stone'),
    g7: P(0, 80, 120, 'stone'),
    goal: P(90, 250, 84, 'altar', { goal: true }),
  },
  path: ['floor', 'a1', 'a2', 'a5', 'b1', 'b2', 'b3', 'b4', 'b5', 'c1', 'c2', 'c3', 'c4', 'd1', 'd2', 'd3', 'd4', 'd5', 'e1', 'e2', 'e5', 'f1', 'f2', 'f3', 'f4', 'f5', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'goal'],
  ladders: [{ x: 232, top: 430, bottom: 574 }],
  pendulums: [
    { x: 236, y: 1140, len: 62, amp: 0.8, ms: 3200, r: 9, look: 'log' },
    { x: 306, y: 648, len: 54, amp: 0.75, ms: 2900, ph: 0.4, r: 9, look: 'log' },
    { x: 186, y: 96, len: 48, amp: 0.8, ms: 3000, ph: 0.15, r: 8, look: 'log' },
  ],
  rollers: [
    { x: 240, y: 72, dir: 1, every: 6000, speed: 62, r: 6, look: 'stoneball', until: 460 },
    { x: 360, y: 526, dir: -1, every: 7000, ph: 0.3, speed: 58, r: 6, look: 'stoneball', until: 950 },
  ],
});

// ================================================================== Wolken-Schloss

/**
 * Von der Wolkenwiese zum Schlossturm: Wolken, Sprungkissen, Wolken-Förderbänder, drehende Balken, fahrende Wolken,
 * Wölkchen, die verpuffen, und Windstöße.
 */
const wolken = build({
  id: 'wolken',
  name: 'Wolken-Schloss',
  icon: '🏰',
  route: 'von der Wolkenwiese zum Schlossturm',
  top: 'den Schlossturm',
  H: 1460,
  plats: {
    floor: P(0, 446, 1450, 'cloudbank', { cp: true }),
    a1: P(60, 140, 1412, 'cloud'),
    a2: P(170, 250, 1376, 'cloud'),
    a3: P(262, 298, 1392, 'cushion', { spring: true }),
    a4: P(330, 446, 1340, 'cloud'),
    a5: P(200, 380, 1280, 'castle', { cp: true }),
    b1: P(30, 180, 1244, 'beltc', { belt: -44 }),
    b2: P(0, 60, 1206, 'cloud'),
    b3: P(80, 160, 1170, 'cloud'),
    b4: P(200, 270, 1134, 'cloud'),
    b5: P(280, 446, 1098, 'castle', { cp: true }),
    c1: P(330, 400, 1062, 'cloud'),
    c2: P(180, 240, 1040, 'cloudmove', { move: { dx: 80, dy: 0, ms: 6000, ph: 0.25 } }),
    c3: P(16, 90, 1000, 'cloud'),
    c5: P(60, 200, 962, 'castle', { cp: true }),
    d1: P(220, 280, 926, 'puff', { crumble: true }),
    d2: P(300, 360, 890, 'puff', { crumble: true }),
    d3: P(380, 446, 854, 'cloud'),
    d4: P(206, 280, 846, 'cloud'),
    d5: P(40, 190, 810, 'castle', { cp: true }),
    e1: P(210, 280, 774, 'cloud'),
    e2: P(320, 390, 738, 'cloud'),
    e3: P(404, 440, 752, 'cushion', { spring: true }),
    e5: P(290, 446, 638, 'castle', { cp: true }),
    f1: P(130, 280, 602, 'beltc', { belt: 48 }),
    f2: P(40, 110, 566, 'cloud'),
    f3: P(130, 260, 530, 'beltc', { belt: -48 }),
    f4: P(280, 350, 494, 'cloud'),
    f5: P(300, 446, 458, 'castle', { cp: true }),
    g1: P(190, 260, 422, 'cloud'),
    g2: P(90, 160, 386, 'cloud'),
    g3: P(0, 70, 330, 'cloudmove', { move: { dx: 0, dy: 40, ms: 6000 } }),
    g4: P(80, 230, 266, 'castle', { cp: true }),
    g5: P(270, 340, 230, 'cloud'),
    g6: P(360, 446, 194, 'cloud'),
    g7: P(230, 330, 158, 'castle', { cp: true }),
    g8: P(140, 210, 122, 'cloud'),
    goal: P(0, 130, 86, 'tower', { goal: true }),
  },
  path: ['floor', 'a1', 'a2', 'a5', 'b1', 'b2', 'b3', 'b4', 'b5', 'c1', 'c2', 'c3', 'c5', 'd1', 'd2', 'd3', 'd4', 'd5', 'e1', 'e2', 'e5', 'f1', 'f2', 'f3', 'f4', 'f5', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'goal'],
  sweepers: [
    { x: 180, y: 1086, len: 30, ms: 3600, look: 'bar' },
    { x: 300, y: 690, len: 28, ms: -3200, look: 'bar' },
    { x: 348, y: 104, len: 24, ms: 3000, ph: 0.3, look: 'bar' },
  ],
  winds: [
    { x0: 0, x1: 446, y0: 1000, y1: 1100, dir: -1, every: 6800, warn: 1500, on: 2000 },
    { x0: 0, x1: 446, y0: 300, y1: 462, dir: 1, every: 7400, warn: 1600, on: 2200, ph: 0.5 },
  ],
});

export const KL_MAPS: Record<KlMapId, KlMap> = { kran, eis, tempel, wolken };
export const KL_MAP_IDS = Object.keys(KL_MAPS) as KlMapId[];
export const isKlMap = (id: unknown): id is KlMapId => typeof id === 'string' && id in KL_MAPS;
export const klMap = (id: KlMapId | undefined) => KL_MAPS[id ?? 'kran'] ?? KL_MAPS.kran;
