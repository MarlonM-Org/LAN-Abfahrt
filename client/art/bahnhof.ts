/**
 * Pixel-Art für „Wer ist der Tourist?“ (TouristScene): eine große Bahnhofshalle.
 *
 * Hintergrund (`paintBahnhof`): Stahl-Glas-Giebel mit Fächerfenster und Gitterbogen, Gitterträger,
 * Bahnsteig gegenüber mit Wartesaal-Fenstern und Reisenden als Silhouetten, Gleis mit einem
 * angeschnittenen, stehenden Zug (erfundene Lackierung, kein Logo) und der eigene Bahnsteig mit
 * Kante und Sicherheitslinie. Bewegliches baut die Szene aus den Teilen hier: Fallblatt-Tafel
 * (Gehäuse + einzelne Blätter), Bahnhofsuhr, Gleisschild, Tauben und ein Reisender mit Rollkoffer.
 * Farbwelt Graublau/Stahl, warmes Gelb nur auf der Tafel (und in den Wartesaal-Fenstern).
 */
import { Pix, rng, shade } from './pix';

export const BH = {
  outline: '#161b24',
  glass: '#bccad8',
  glassAlt: '#b0c0d0',
  glassTop: '#cfdbe6',
  glassLight: '#dde6ee',
  mullion: '#5a697d',
  steel: '#475669',
  steelDark: '#334052',
  steelDarker: '#262f3d',
  steelLight: '#6b7d93',
  steelHi: '#90a3b8',
  wall: '#4a5769',
  wallDark: '#3f4b5c',
  wallLight: '#546277',
  far: '#6d7a8a',
  farDark: '#5f6b7b',
  farLit: '#f6d488',
  farLitDark: '#d8aa58',
  farPlat: '#8a95a3',
  farEdge: '#cfd6de',
  gravel: '#5e5954',
  gravelDark: '#4b4743',
  gravelLight: '#77716b',
  sleeper: '#858b93',
  sleeperDark: '#646a72',
  rail: '#9aa3ad',
  railHi: '#e2e8ee',
  railDark: '#454b54',
  plat: '#7b8695',
  platDark: '#6e7988',
  platLight: '#8893a2',
  edge: '#c3cad3',
  edgeHi: '#dfe4ea',
  edgeDark: '#99a2ad',
  line: '#eef2f5',
  silhouette: '#36435a',
  silhouetteHi: '#4a5a73',
  train: '#c8d0da',
  trainHi: '#e3e8ee',
  trainDark: '#a3aebb',
  trainGlass: '#2b4157',
  trainGlassHi: '#47647f',
  trainStripe: '#f2c14e',
  trainStripeDark: '#c99430',
  under: '#2a3039',
  board: '#28303d',
  boardDark: '#1c222c',
  flap: '#1e222a',
  flapSplit: '#15181e',
  flapGap: '#0c0f13',
  flapText: '#ffcd45',
  flapWhite: '#eef2f5',
  header: '#2c4f7c',
  headerText: '#eef2f5',
  clockFace: '#f4f2ea',
  clockRim: '#2a3342',
  led: '#ffb54a',
} as const;

/** Wichtige Linien der Halle (Welt-Pixel) */
export const HALL = {
  archCx: 240,
  archCy: 132,
  archRx: 252,
  archRy: 128,
  tieY: 122,
  farWallY: 132,
  farPlatY: 160,
  farEdgeY: 166,
  trackY: 171,
  farRailY: 177,
  nearRailY: 189,
  platY: 196,
  /** Nase des stehenden Zugs (er ragt nach rechts aus dem Bild) */
  trainX: 262,
  /** Bahnsteig gegenüber: hier stehen/laufen die Reisenden */
  farFootY: 165,
};

// ---------------------------------------------------------------- 3×5-Pixelschrift (Fallblatt, Schilder, LED)

const FONT: Record<string, string[]> = {
  A: ['.x.', 'x.x', 'xxx', 'x.x', 'x.x'],
  B: ['xx.', 'x.x', 'xx.', 'x.x', 'xx.'],
  C: ['.xx', 'x..', 'x..', 'x..', '.xx'],
  D: ['xx.', 'x.x', 'x.x', 'x.x', 'xx.'],
  E: ['xxx', 'x..', 'xx.', 'x..', 'xxx'],
  F: ['xxx', 'x..', 'xx.', 'x..', 'x..'],
  G: ['.xx', 'x..', 'x.x', 'x.x', '.xx'],
  H: ['x.x', 'x.x', 'xxx', 'x.x', 'x.x'],
  I: ['xxx', '.x.', '.x.', '.x.', 'xxx'],
  J: ['..x', '..x', '..x', 'x.x', '.x.'],
  K: ['x.x', 'x.x', 'xx.', 'x.x', 'x.x'],
  L: ['x..', 'x..', 'x..', 'x..', 'xxx'],
  M: ['x.x', 'xxx', 'xxx', 'x.x', 'x.x'],
  N: ['xx.', 'x.x', 'x.x', 'x.x', 'x.x'],
  O: ['.x.', 'x.x', 'x.x', 'x.x', '.x.'],
  P: ['xx.', 'x.x', 'xx.', 'x..', 'x..'],
  Q: ['.x.', 'x.x', 'x.x', 'xx.', '.xx'],
  R: ['xx.', 'x.x', 'xx.', 'x.x', 'x.x'],
  S: ['.xx', 'x..', '.x.', '..x', 'xx.'],
  T: ['xxx', '.x.', '.x.', '.x.', '.x.'],
  U: ['x.x', 'x.x', 'x.x', 'x.x', 'xxx'],
  V: ['x.x', 'x.x', 'x.x', 'x.x', '.x.'],
  W: ['x.x', 'x.x', 'xxx', 'xxx', 'x.x'],
  X: ['x.x', 'x.x', '.x.', 'x.x', 'x.x'],
  Y: ['x.x', 'x.x', '.x.', '.x.', '.x.'],
  Z: ['xxx', '..x', '.x.', 'x..', 'xxx'],
  '0': ['xxx', 'x.x', 'x.x', 'x.x', 'xxx'],
  '1': ['.x.', 'xx.', '.x.', '.x.', 'xxx'],
  '2': ['xx.', '..x', '.x.', 'x..', 'xxx'],
  '3': ['xx.', '..x', '.x.', '..x', 'xx.'],
  '4': ['x.x', 'x.x', 'xxx', '..x', '..x'],
  '5': ['xxx', 'x..', 'xx.', '..x', 'xx.'],
  '6': ['.xx', 'x..', 'xxx', 'x.x', 'xxx'],
  '7': ['xxx', '..x', '.x.', '.x.', '.x.'],
  '8': ['xxx', 'x.x', 'xxx', 'x.x', 'xxx'],
  '9': ['xxx', 'x.x', 'xxx', '..x', 'xx.'],
  '-': ['...', '...', 'xxx', '...', '...'],
  ':': ['...', '.x.', '...', '.x.', '...'],
  '.': ['...', '...', '...', '...', '.x.'],
  '+': ['...', '.x.', 'xxx', '.x.', '...'],
  ' ': ['...', '...', '...', '...', '...'],
};

/** Zeichen, die eine Fallblatt-Zelle beim Umklappen kurz zeigt */
export const FLAP_CHARS = 'ABCDEFGHIJKLMNOPRSTUVWZ0123456789';

/** Text in 3×5-Pixelschrift (4 px pro Zeichen, `scale` vergrößert) */
export function pixText(p: Pix, x: number, y: number, text: string, c: string, scale = 1) {
  [...text.toUpperCase()].forEach((ch, i) => {
    const g = FONT[ch] ?? FONT[' '];
    g.forEach((row, j) => [...row].forEach((v, k) => v === 'x' && p.rect(x + (i * 4 + k) * scale, y + j * scale, scale, scale, c)));
  });
  return p;
}

// ---------------------------------------------------------------- Fallblatt-Tafel

/** Ein Blatt: 3 px Zeichen + 1 px Fuge, 7 px hoch (Zeichen + je 1 px Rand) */
export const FLAP_W = 4;
export const FLAP_H = 7;
/** Tafel: 15 Blätter pro Zeile, 3 Abfahrten à 2 Zeilen (Zeit · Hinweis · Gleis / Ziel) */
export const BOARD = {
  /** linke obere Ecke des Gehäuses inkl. Kontur (Welt) */
  x: 1,
  y: 54,
  w: 68,
  h: 68,
  cols: 15,
  /** Blatt-Ursprung relativ zum Gehäuse */
  cellX: 4,
  rowY: [13, 21, 31, 39, 49, 57],
};

/**
 * Ein Fallblatt mit Zeichen. `tone` 'y' = gelbe Schrift, 'w' = weiße Schrift (Gleis),
 * 'h' = halb umgeklapptes Blatt (Zwischenbild beim Klappern).
 */
export function flapCell(ch: string, tone: 'y' | 'w' | 'h'): Pix {
  const p = new Pix(FLAP_W, FLAP_H);
  p.rect(0, 0, 3, FLAP_H, BH.flap);
  // Trennfuge zwischen oberem und unterem Halbblatt
  p.hline(0, 3, 3, BH.flapSplit);
  p.vline(3, 0, FLAP_H, BH.flapGap);
  if (tone === 'h') {
    // Oberes Halbblatt fällt gerade: nur ein heller Rand, unten das alte Zeichen angedeutet
    p.rect(0, 0, 3, 3, BH.flapGap).hline(0, 2, 3, '#3a414d');
    const g = FONT[ch] ?? FONT[' '];
    g.slice(3).forEach((row, j) => [...row].forEach((v, k) => v === 'x' && p.px(k, 4 + j, BH.flapText)));
    return p;
  }
  pixText(p, 0, 1, ch, tone === 'w' ? BH.flapWhite : BH.flapText);
  return p;
}

/** Gehäuse der Abfahrtstafel (ohne Blätter): Stahlrahmen, blaue Kopfleiste „ABFAHRT · GL“ */
export function boardFrame(): Pix {
  const { w, h, cellX, cols, rowY } = BOARD;
  const p = new Pix(w, h);
  p.rect(1, 1, w - 2, h - 2, BH.board);
  p.rect(2, 2, w - 4, 1, BH.steelLight); // Lichtkante oben
  p.rect(3, 11, w - 6, h - 14, BH.boardDark);
  // Kopfleiste
  p.rect(3, 3, w - 6, 8, BH.header);
  p.hline(3, 3, w - 6, shade(BH.header, 1.25));
  pixText(p, 5, 5, 'ABFAHRT', BH.headerText);
  pixText(p, cellX + (cols - 2) * FLAP_W, 5, 'GL', BH.headerText);
  // dünne Trennlinien zwischen den Abfahrten
  for (const y of [rowY[2] - 2, rowY[4] - 2]) p.hline(4, y, w - 8, BH.steel);
  // Befestigungen oben
  p.rect(10, 0, 3, 2, BH.steelLight).rect(w - 13, 0, 3, 2, BH.steelLight);
  p.outline(BH.outline);
  return p;
}

// ---------------------------------------------------------------- Uhr, Schild

export const CLOCK = { x: 444, y: 70, r: 14 };

/** Zifferblatt der Bahnhofsuhr (ohne Zeiger – die zeichnet die Szene) */
export function clockFace(): Pix {
  const R = CLOCK.r;
  const S = R * 2 + 5;
  const c = S / 2;
  const p = new Pix(S, S);
  p.disc(c, c, R + 1, BH.clockRim);
  p.disc(c, c, R - 1, BH.clockFace);
  // Stundenstriche, Viertel kräftiger
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const len = i % 3 === 0 ? 3 : 2;
    for (let k = 0; k < len; k++) {
      const rr = R - 2 - k;
      p.px(c - 0.5 + Math.sin(a) * rr, c - 0.5 - Math.cos(a) * rr, BH.outline);
      if (i % 3 === 0) p.px(c - 0.5 + Math.sin(a) * rr + Math.cos(a), c - 0.5 - Math.cos(a) * rr + Math.sin(a), BH.outline);
    }
  }
  // Lichtkante am Rand
  for (let i = 0; i < 10; i++) {
    const a = -2.4 + i * 0.12;
    p.px(c - 0.5 + Math.cos(a) * R, c - 0.5 + Math.sin(a) * R, BH.steelLight);
  }
  p.outline(BH.outline);
  return p;
}

/** Gleisschild „1“ (blau, weiße Ziffer) */
export function trackSign(): Pix {
  const p = new Pix(13, 15);
  p.rect(1, 1, 11, 13, BH.header);
  p.hline(1, 1, 11, shade(BH.header, 1.3));
  pixText(p, 3, 2, '1', BH.headerText, 2);
  p.outline(BH.outline);
  return p;
}

// ---------------------------------------------------------------- Tauben, Reisender

/** Taube nach rechts schauend: 0 stehen, 1 picken, 2/3 fliegen (Flügel oben/unten) */
export function pigeon(frame: 0 | 1 | 2 | 3): Pix {
  const pal = {
    g: '#a9b2c0', // Körper
    l: '#c3cad5', // Brust hell
    d: '#858e9d', // Flügel
    w: '#565e6e', // Flügelbinden/Schwanz
    n: '#5d9481', // Hals grün schillernd
    m: '#8c6fa3', // Hals lila
    e: '#141820', // Auge
    b: '#e6d3b0', // Schnabel
    f: '#d77a72', // Füße
  };
  const frames: string[][] = [
    ['.........gg.', '........gegb', '........nm..', '....gggnml..', 'wwddgggglll.', '.wdwddggll..', '..ddddgg....', '....f..f....'],
    ['............', '............', '...gggg.....', 'wwddggggg...', '.wdwdddgnm..', '..dddddg.nm.', '..........gg', '....f..f.geb'],
    ['....dd......', '.....ddw....', '.....dddw.gg', 'ww..ggggnmge', '.wwgggllm..b', '...gglll....', '............', '............'],
    ['............', '............', '..........gg', 'ww..ggggnmge', '.wwddddglm.b', '....dwdd....', '.....ddw....', '......dd....'],
  ];
  const p = new Pix(14, 10);
  p.map(1, 1, frames[frame], pal);
  p.outline(BH.outline);
  return p;
}

/** Reisender mit Rollkoffer (Silhouette, nach rechts laufend), `step` 0/1 = Beine */
export function walker(step: 0 | 1): Pix {
  const p = new Pix(16, 22);
  const c = BH.silhouette;
  const hi = BH.silhouetteHi;
  p.disc(7, 3.5, 2.6, c); // Kopf
  p.rect(5, 6, 5, 8, c); // Mantel
  p.rect(4, 7, 1, 5, c);
  p.rect(5, 14, 5, 2, c);
  if (step === 0) p.rect(5, 16, 2, 5, c).rect(8, 16, 2, 5, c);
  else p.rect(6, 16, 2, 5, c).rect(7, 16, 2, 4, c).px(6, 20, c).px(9, 20, c);
  p.vline(10, 6, 7, hi); // Lichtkante
  // Rollkoffer hinter sich herziehen
  p.px(3, 11, c).px(2, 12, c).px(1, 13, c);
  p.rect(0, 13, 4, 6, '#2e394c');
  p.px(0, 19, BH.outline).px(3, 19, BH.outline);
  return p;
}

// ---------------------------------------------------------------- Hintergrund

/** Abstand eines Pixels zum Giebelbogen (positiv = innen) und Winkel 0…π */
function archAt(x: number, y: number) {
  const { archCx: cx, archCy: cy, archRx: rx, archRy: ry } = HALL;
  const dx = x + 0.5 - cx;
  const dy = cy - (y + 0.5);
  const u = dx / rx;
  const v = dy / ry;
  const d = Math.hypot(u, v) || 1e-6;
  const grad = Math.hypot(u / rx, v / ry) / d;
  return { d, grad, dist: (1 - d) / grad, t: Math.atan2(v, u), dx, dy };
}

/** Ganze Halle (480 × 270) */
export function paintBahnhof(p: Pix) {
  const W = p.w;
  const H = p.h;
  const r = rng(41);
  paintGable(p, W);
  paintTie(p, W);
  paintFarSide(p, W, r);
  paintTrack(p, W, r);
  paintPlatform(p, W, H, r);
  paintTrain(p, W, r);
}

function paintGable(p: Pix, W: number) {
  const { archRx: rx, archRy: ry, archCy } = HALL;
  const step = Math.PI / 18;
  const rings = [0.34, 0.52, 0.68, 0.83];
  const g = p.g;
  for (let y = 0; y < archCy; y++) {
    for (let x = 0; x < W; x++) {
      const a = archAt(x, y);
      let c: string;
      if (a.dist < 0) {
        // Mauerwerk außerhalb des Bogens: dunkler Backstein in Graublau
        const row = Math.floor(y / 5);
        const joint = y % 5 === 0 || (x + (row % 2) * 5) % 10 === 0;
        c = joint ? BH.wallDark : (x * 7 + row * 13) % 23 === 0 ? BH.wallLight : BH.wall;
      } else if (a.dist < 9) {
        // Gitterbogen: Außen- und Innengurt, dazwischen Zickzack-Streben
        const s = (a.t * Math.hypot(rx, ry)) / Math.SQRT2;
        const ph = ((s / 9) % 1 + 1) % 1;
        const tri = Math.abs(ph * 2 - 1);
        const target = 2.3 + tri * 4.4;
        if (a.dist < 0.9) c = BH.outline;
        else if (a.dist < 2.3) c = a.dist < 1.6 ? BH.steelLight : BH.steel;
        else if (a.dist >= 8.2) c = BH.outline;
        else if (a.dist >= 6.7) c = BH.steel;
        else if (Math.abs(a.dist - target) < 0.85) c = BH.steelDark;
        else c = BH.wallDark;
      } else if (a.d < 0.2) {
        // Rosette in der Mitte
        c = a.d < 0.17 ? (a.d < 0.08 ? BH.steelLight : BH.steelDark) : BH.outline;
      } else {
        // Fächerfenster: radiale Sprossen + Ringe, Scheiben leicht abwechselnd
        const k = Math.round(a.t / step);
        const tk = k * step;
        const Dx = rx * Math.cos(tk);
        const Dy = ry * Math.sin(tk);
        const Dl = Math.hypot(Dx, Dy);
        const perp = Math.abs(a.dx * (Dy / Dl) - a.dy * (Dx / Dl));
        const ringI = rings.findIndex((rr) => Math.abs(a.d - rr) / a.grad < 0.75);
        if (perp < 0.8 || ringI >= 0) c = BH.mullion;
        else {
          const sector = Math.floor(a.t / step);
          const ring = rings.filter((rr) => a.d > rr).length;
          c = (sector + ring) % 2 ? BH.glassAlt : BH.glass;
          if (a.d > 0.9) c = BH.glassTop;
          // Spiegelungen: schräge helle Streifen
          if (((x + y * 1.4) % 71 + 71) % 71 < 5) c = BH.glassLight;
        }
      }
      g.fillStyle = c;
      g.fillRect(x, y, 1, 1);
    }
  }
}

/** Gitterträger quer über den Bogenfuß */
function paintTie(p: Pix, W: number) {
  const y0 = HALL.tieY;
  p.rect(0, y0 - 1, W, 1, BH.outline);
  p.rect(0, y0, W, 2, BH.steel).hline(0, y0, W, BH.steelLight);
  p.rect(0, y0 + 8, W, 2, BH.steel).hline(0, y0 + 8, W, BH.steelLight);
  p.hline(0, y0 + 10, W, BH.outline);
  for (let x = 0; x < W; x += 8) {
    for (let k = 0; k < 6; k++) {
      const up = Math.floor(x / 8) % 2 === 0;
      p.px(x + k + 1, y0 + 2 + (up ? 5 - k : k), BH.steelDark);
    }
  }
  for (let x = 0; x < W; x += 48) p.rect(x, y0 + 2, 2, 6, BH.steelDark);
}

/** Bahnsteig gegenüber: Wand mit Wartesaal-Fenstern, gusseiserne Säulen, Reisende */
function paintFarSide(p: Pix, W: number, r: () => number) {
  const { farWallY: y0, farPlatY, farEdgeY, trackY } = HALL;
  p.rect(0, y0, W, farPlatY - y0, BH.far);
  for (let y = y0 + 6; y < farPlatY; y += 7) p.hline(0, y, W, BH.farDark);
  for (let y = y0; y < farPlatY; y += 7) {
    for (let x = ((y - y0) / 7) % 2 ? 0 : 9; x < W; x += 18) p.vline(x, y, 6, BH.farDark);
  }
  // Warm beleuchtete Rundbogenfenster (Wartesaal, Kiosk)
  for (const wx of [10, 92, 172, 312, 392]) {
    p.rect(wx - 1, y0 + 5, 18, 22, BH.outline);
    p.rect(wx, y0 + 7, 16, 19, BH.farLit);
    p.ellipse(wx + 8, y0 + 7, 8, 4, BH.farLit);
    p.vline(wx + 8, y0 + 4, 22, BH.steelDark);
    p.hline(wx, y0 + 14, 16, BH.steelDark);
    p.rect(wx, y0 + 22, 16, 4, BH.farLitDark);
  }
  // Säulen mit Kapitell
  for (const cx of [58, 136, 216, 296, 376, 456]) {
    p.rect(cx - 1, y0 - 2, 4, farPlatY - y0 + 2, BH.steelDark);
    p.vline(cx, y0 - 2, farPlatY - y0 + 2, BH.steel);
    p.rect(cx - 3, y0 - 1, 8, 2, BH.steelDark);
    p.rect(cx - 2, farPlatY - 2, 6, 2, BH.steelDark);
  }
  // Bahnsteigfläche + Kante + Stirnwand
  p.rect(0, farPlatY, W, farEdgeY - farPlatY, BH.farPlat);
  p.speckle(0, farPlatY, W, farEdgeY - farPlatY, shade(BH.farPlat, 0.92), W / 4, r);
  p.hline(0, farEdgeY, W, BH.farEdge);
  p.rect(0, farEdgeY + 1, W, trackY - farEdgeY - 1, '#424b59');
  p.hline(0, farEdgeY + 1, W, BH.edgeDark);
  // Reisende (Silhouetten) mit Koffern; was hinter dem Zug steht, verdeckt er später
  const foot = HALL.farFootY;
  traveller(p, 16, foot, 'trolley', false);
  traveller(p, 34, foot, 'backpack', true);
  traveller(p, 106, foot, 'case', false);
  traveller(p, 120, foot, 'hat', true);
  traveller(p, 186, foot, 'trolley', true);
  traveller(p, 236, foot, 'case', false);
}

/** Silhouette eines Reisenden auf dem Bahnsteig gegenüber, Füße bei (x, foot) */
function traveller(p: Pix, x: number, foot: number, kind: 'trolley' | 'backpack' | 'case' | 'hat', flip: boolean) {
  const s = new Pix(16, 24);
  const c = BH.silhouette;
  const cx = 8;
  s.disc(cx, 4, 2.6, c);
  if (kind === 'hat') s.rect(cx - 3, 1, 7, 1, c).rect(cx - 2, -1, 5, 2, c);
  s.rect(cx - 2, 7, 5, 9, c);
  s.rect(cx - 3, 8, 1, 6, c).rect(cx + 3, 8, 1, 6, c);
  s.rect(cx - 2, 16, 2, 6, c).rect(cx + 1, 16, 2, 6, c);
  s.vline(cx + 2, 7, 8, BH.silhouetteHi);
  if (kind === 'trolley') {
    s.vline(cx + 5, 10, 6, c);
    s.rect(cx + 4, 15, 5, 7, '#2e394c').hline(cx + 4, 15, 5, BH.silhouetteHi);
  } else if (kind === 'backpack') {
    s.rect(cx - 5, 8, 3, 6, '#2e394c');
  } else if (kind === 'case') {
    s.rect(cx + 4, 16, 4, 4, '#2e394c').hline(cx + 5, 15, 2, c);
  }
  p.draw(s, x - 8, foot - 22, flip);
}

/** Gleisbett zwischen den Bahnsteigen: Schotter, Betonschwellen, zwei Schienen */
function paintTrack(p: Pix, W: number, r: () => number) {
  const { trackY: y0, platY, farRailY, nearRailY } = HALL;
  p.rect(0, y0, W, platY - y0, BH.gravel);
  p.speckle(0, y0, W, platY - y0, BH.gravelDark, W * 2.2, r);
  p.speckle(0, y0, W, platY - y0, BH.gravelLight, W * 1.4, r);
  p.rect(0, y0, W, 2, BH.gravelDark);
  for (let x = 3; x < W; x += 13) {
    p.rect(x, farRailY - 1, 6, nearRailY - farRailY + 5, BH.sleeperDark);
    p.rect(x, farRailY - 1, 6, nearRailY - farRailY + 3, BH.sleeper);
    p.hline(x, farRailY - 1, 6, shade(BH.sleeper, 1.15));
  }
  for (const ry of [farRailY, nearRailY]) {
    p.hline(0, ry - 1, W, BH.outline);
    p.hline(0, ry, W, BH.railHi);
    p.hline(0, ry + 1, W, BH.rail);
    p.hline(0, ry + 2, W, BH.railDark);
    p.hline(0, ry + 3, W, BH.outline);
  }
}

/** Eigener Bahnsteig: Kantensteine, weiße Sicherheitslinie, Platten */
function paintPlatform(p: Pix, W: number, H: number, r: () => number) {
  const y0 = HALL.platY;
  p.rect(0, y0, W, H - y0, BH.plat);
  // Platten (versetzt), einzelne heller/dunkler
  for (let y = y0 + 6, row = 0; y < H; y += 11, row++) {
    for (let x = row % 2 ? -12 : 0; x < W; x += 24) {
      const k = r();
      if (k < 0.18) p.rect(x + 1, y + 1, 23, 10, BH.platLight);
      else if (k < 0.3) p.rect(x + 1, y + 1, 23, 10, BH.platDark);
      p.vline(x, y, 11, BH.platDark);
    }
    p.hline(0, y, W, BH.platDark);
  }
  p.speckle(0, y0, W, H - y0, shade(BH.plat, 0.9), W * 1.5, r);
  p.speckle(0, y0, W, H - y0, shade(BH.plat, 1.08), W, r);
  // Kantensteine
  p.hline(0, y0 - 1, W, BH.outline);
  p.rect(0, y0, W, 4, BH.edge);
  p.hline(0, y0, W, BH.edgeHi);
  p.hline(0, y0 + 3, W, BH.edgeDark);
  for (let x = 0; x < W; x += 16) p.vline(x, y0 + 1, 3, BH.edgeDark);
  p.hline(0, y0 + 4, W, '#5f6977');
  // Sicherheitslinie + Leitstreifen
  p.rect(0, y0 + 8, W, 2, BH.line);
  for (let x = 1; x < W; x += 3) p.px(x, y0 + 12, BH.platLight);
}

/** Stehender Regionalzug (silber, petrolfarbenes Fensterband, gelber Streifen), Nase links */
function paintTrain(p: Pix, W: number, r: () => number) {
  const t = new Pix(W, p.h);
  const x0 = HALL.trainX;
  const top = 108;
  const bot = 176;
  const noseY = 146;
  const xl = (y: number) => (y < noseY ? x0 + Math.round((noseY - y) * 0.42) : x0);
  // Dach
  for (let y = top - 5; y < top; y++) t.hline(xl(y) + 6 + (top - y), y, W, '#8e9aa8');
  t.hline(xl(top - 5) + 11, top - 5, W, '#b1bcc8');
  t.rect(360, top - 9, 40, 4, '#7d8896').hline(360, top - 9, 40, '#9aa5b2');
  // Wagenkasten
  for (let y = top; y < bot; y++) t.hline(xl(y), y, W, BH.train);
  t.hline(xl(top), top, W, BH.trainHi);
  t.rect(x0, 160, W, bot - 160, BH.trainDark);
  t.hline(x0, 160, W, shade(BH.trainDark, 1.1));
  // Gelber Streifen
  for (let y = 147; y < 151; y++) t.hline(xl(y), y, W, y === 150 ? BH.trainStripeDark : BH.trainStripe);
  // Frontscheibe (schräg)
  for (let y = 113; y < 140; y++) t.hline(xl(y) + 2, y, 292 - (xl(y) + 2), BH.trainGlass);
  for (let k = 0; k < 9; k++) t.px(272 + k, 132 - k * 2, BH.trainGlassHi).px(273 + k, 132 - k * 2, BH.trainGlassHi);
  t.vline(296, top + 2, bot - top - 4, BH.trainDark);
  // Scheinwerfer
  t.rect(x0 + 2, 155, 5, 3, BH.under).rect(x0 + 3, 156, 3, 1, '#fff4c8');
  t.rect(x0 + 2, 163, 5, 2, BH.under).rect(x0 + 3, 163, 3, 1, '#e0503f');
  // Fensterband mit Türen
  const doors = [302, 404];
  const winY = 119;
  const winH = 22;
  for (const dx of doors) {
    t.rect(dx, top + 4, 16, bot - top - 6, BH.trainDark);
    t.rect(dx + 1, top + 5, 14, bot - top - 8, BH.train);
    t.rect(dx + 2, winY, 5, winH, BH.trainGlass).rect(dx + 9, winY, 5, winH, BH.trainGlass);
    t.vline(dx + 8, top + 5, bot - top - 8, BH.trainDark);
    t.px(dx + 3, winY + 1, BH.trainGlassHi).px(dx + 10, winY + 1, BH.trainGlassHi);
    for (let y = 147; y < 151; y++) t.hline(dx + 1, y, 14, y === 150 ? BH.trainStripeDark : BH.trainStripe);
  }
  const windows = [322, 348, 374, 422, 448, 474];
  windows.forEach((wx, i) => {
    t.rect(wx, winY, 22, winH, BH.trainGlass);
    t.hline(wx, winY, 22, BH.outline);
    for (let k = 0; k < 6; k++) t.px(wx + 4 + k, winY + 14 - k * 2, BH.trainGlassHi);
    // Fahrgäste als Schatten im Fenster
    if (i % 2 === 0 || r() < 0.4) {
      const hx = wx + 6 + Math.floor(r() * 10);
      t.disc(hx, winY + 12, 2.6, '#1c2836');
      t.rect(hx - 4, winY + 15, 9, winH - 15, '#1c2836');
    }
  });
  // Zugzielanzeiger an der Seite: „LAN-ABFAHRT“ in Orange
  t.rect(419, top + 2, 48, 8, '#14171d');
  pixText(t, 421, top + 3, 'LAN-ABFAHRT', BH.led);
  // Unterboden, Drehgestelle, Räder
  t.rect(x0 + 4, bot, W, 8, BH.under);
  t.rect(x0 - 3, 170, 18, 12, BH.under); // Schürze
  t.hline(x0 - 3, 170, 18, '#3d4550');
  t.rect(x0 - 6, 174, 4, 3, '#3d4550'); // Kupplung
  for (const bx of [300, 452]) {
    t.rect(bx - 20, bot + 1, 40, 7, '#363d48');
    for (const wx of [bx - 11, bx + 11]) {
      t.disc(wx, 186, 4.5, '#1f242b');
      t.disc(wx, 186, 2.2, '#5b636e');
      t.px(wx - 0.5, 185.5, '#8f98a3');
    }
  }
  t.outline(BH.outline);
  p.draw(t, 0, 0);
}
