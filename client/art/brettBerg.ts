import type { Point } from '../../shared/types';
import type { BoardDef } from '../../shared/boards';
import type { BoardScenery, SceneryProp } from './boards';
import { C } from './palette';
import { Pix, rng, shade } from './pix';
import { paintGrass, paintPath } from './ground';
import { cow, summitCross, tanne } from './turmAlpen';

/**
 * Brett „Berghütte“: unten die Almwiese mit Bergsee und Kühen (Start am Parkplatz), rechts der Fels mit Serpentinen
 * und dem Klettersteig (Leitern und Drahtseil an der Wand), oben rechts der Gipfel mit Kreuz, oben der Grat zur Hütte,
 * links die Hütte mit rauchendem Kamin und Tannen. Die Seilbahn hängt zwischen Tal- und Bergstation quer über dem Massiv.
 * Lesbarkeit: Himmel/Fels hell und kühl, Wege als warmer Erdweg, Felder mit dunkler Kontur davor.
 */

const B = {
  sky: ['#8fc5ea', '#b4dbf3', '#d4ebf7'],
  far: '#c7d9ea',
  farSnow: '#eef5fb',
  rock: '#9a958c',
  rockDark: '#77736b',
  rockLight: '#b9b4a9',
  rockOut: '#5a564f',
  snow: '#f4f8fc',
  snowShade: '#d3e1ee',
  lake: '#3fb0b8',
  lakeDeep: '#2c8f9a',
  lakeLight: '#9fe0e0',
  wood: '#a0683a',
  woodDark: '#734625',
  woodLight: '#c48a52',
  roof: '#6b5a4e',
  roofDark: '#4f4239',
  steel: '#7d838d',
  steelDark: '#555a63',
  outline: '#2d1b12',
};

/** Seilbahn: Seilenden an Tal- und Bergstation (dort hängt die Gondel) */
const ROPE_TAL: Point = { x: 256, y: 219 };
const ROPE_BERG: Point = { x: 357, y: 57 };
const HUT = { x: 66, y: 204 };

// ------------------------------------------------------------------ Boden

/** Linke Kante des Felsmassivs je Höhe (links davon liegt die Alm mit der Hütte) */
function massifLeft(y: number): number {
  const wobble = Math.sin(y * 0.21) * 3 + Math.sin(y * 0.07) * 2;
  return (y < 112 ? 96 + (112 - y) * 1.05 : 96) + wobble;
}
/** Obere Kante: Grat mit Zacken hinter dem Höhenweg (darüber ferne Gipfel und Himmel) */
function massifTop(x: number): number {
  return 46 + Math.sin(x * 0.045) * 7 - Math.abs(Math.sin(x * 0.12)) * 7 + Math.sin(x * 0.31) * 1.5;
}
/** Untere Kante des Massivs je x (darunter liegt die Alm) */
function massifBottom(x: number): number {
  const wobble = Math.sin(x * 0.17) * 2 + Math.sin(x * 0.05) * 2;
  return (x < 350 ? 212 : 212 + (x - 350) * 0.2) + wobble;
}
const inMassif = (x: number, y: number) => x >= massifLeft(y) && y >= massifTop(x) && y <= massifBottom(x);

function paintMassif(p: Pix) {
  const r = rng(4411);
  // Felsschichten: wellige Bänder (hell oben, dunkle Fuge unten), dazu leichtes Rauschen
  for (let y = 20; y < 270; y++) {
    for (let x = 0; x < 480; x++) {
      if (!inMassif(x, y)) continue;
      const s = y + Math.sin(x * 0.05) * 5 + Math.sin(x * 0.13 + y * 0.02) * 2.5;
      const band = ((s % 10) + 10) % 10;
      const dark = Math.floor(s / 10) % 3 === 0;
      let c = band < 1.2 ? B.rockLight : band > 8.6 ? B.rockDark : dark ? shade(B.rock, 0.93) : B.rock;
      if (y - massifTop(x) < 2) c = B.rockOut;
      p.px(x, y, c);
    }
  }
  // Senkrechte Risse
  for (let i = 0; i < 46; i++) {
    const x = 100 + Math.floor(r() * 370);
    const y = 50 + Math.floor(r() * 160);
    const len = 4 + Math.floor(r() * 8);
    for (let k = 0; k < len; k++) if (inMassif(x, y + k)) p.px(x + (k % 3 === 2 ? 1 : 0), y + k, B.rockOut);
  }
  // Schneereste oben auf den Zacken
  for (let x = 0; x < 480; x++) {
    const t = Math.round(massifTop(x));
    if (x < massifLeft(t) || t > 50) continue;
    const n = Math.max(0, Math.round(50 - t + Math.sin(x * 0.7)));
    p.vline(x, t, n, (x + t) % 5 === 0 ? B.snowShade : B.snow);
  }
  // Grasflecken (die Alm reicht ein Stück hinauf) und Latschen
  for (let i = 0; i < 40; i++) {
    const x = 100 + Math.floor(r() * 370);
    const y = 70 + Math.floor(r() * 150);
    if (!inMassif(x - 10, y) || !inMassif(x + 10, y)) continue;
    p.ellipse(x, y, 6 + r() * 10, 2 + r() * 3, r() < 0.5 ? '#7aa84e' : '#8bb85a');
    if (r() < 0.4) p.ellipse(x + 3, y - 1, 3, 2, '#4f7a32');
  }
  // Ränder: Geröll in die Wiese (unten) und Felskante zur Alm (links)
  for (let x = 92; x < 480; x++) {
    const y = Math.round(massifBottom(x));
    if (x < massifLeft(y)) continue;
    p.px(x, y, B.rockOut).px(x, y - 1, B.rockDark);
    if (r() < 0.3) p.rect(x, y + 1 + Math.floor(r() * 3), 2, 1, B.rockLight);
  }
  for (let y = 20; y < 216; y++) {
    const x = Math.round(massifLeft(y));
    if (y < massifTop(x) || y > massifBottom(x)) continue;
    p.px(x, y, B.rockOut).px(x + 1, y, B.rockDark);
    if (r() < 0.3) p.rect(x - 2 - Math.floor(r() * 3), y, 1, 2, B.rockLight);
  }
}

function paintSkyAndPeaks(p: Pix) {
  const [a, b, c] = B.sky;
  for (let y = 0; y < 70; y++) p.hline(0, y, 480, y < 20 ? a : y < 45 ? b : c);
  // Ferne Gipfel (dunstig)
  const far = (x: number) => 50 - 22 * Math.abs(Math.sin(x * 0.021 + 0.6)) - 10 * Math.abs(Math.sin(x * 0.057));
  for (let x = 0; x < 480; x++) {
    const top = Math.round(far(x));
    p.vline(x, top, 72 - top, B.far);
    p.vline(x, top, Math.max(1, Math.round((56 - top) * 0.35)), B.farSnow);
  }
  // Hauptgipfel oben rechts
  for (let x = 380; x < 480; x++) {
    const top = Math.round(14 + Math.abs(x - 452) * 0.9 + (x < 452 ? Math.sin(x * 0.3) * 1.5 : 0));
    for (let y = top; y < 96; y++) {
      const snowLine = 40 + Math.sin(x * 0.4) * 3;
      p.px(x, y, y < snowLine ? (x > 452 ? B.snowShade : B.snow) : (x + y) % 7 === 0 ? B.rockDark : x > 452 ? B.rockDark : B.rock);
    }
    p.px(x, top, B.rockOut);
  }
}

function paintLake(p: Pix) {
  const cx = 188, cy = 225;
  p.ellipse(cx, cy, 50, 12, '#6f8a5a');
  p.ellipse(cx, cy, 48, 10.5, B.lakeDeep);
  p.ellipse(cx - 2, cy - 1, 44, 8.5, B.lake);
  const r = rng(616);
  for (let i = 0; i < 30; i++) p.hline(cx - 38 + Math.floor(r() * 72), cy - 6 + Math.floor(r() * 12), 2 + Math.floor(r() * 4), B.lakeLight);
  // Spiegelung der Tannen
  p.rect(cx + 26, cy - 4, 3, 6, '#2c7a70').rect(cx - 34, cy - 3, 2, 5, '#2c7a70');
  // Schilf am Ufer
  for (const [x, y] of [[144, 224], [148, 228], [230, 222], [233, 226]]) p.vline(x, y - 4, 4, '#4f7a32').px(x, y - 5, '#7a5a3a');
}

/** Klettersteig: Felsband mit Eisenklammern und Drahtseil */
function paintKlettersteig(p: Pix, pts: Point[]) {
  const r = rng(909);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y));
    for (let s = 0; s <= steps; s++) {
      const t = s / Math.max(1, steps);
      const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      p.disc(x, y, 5.5, B.rockDark);
      p.disc(x, y, 4.5, '#aca79c');
      if (r() < 0.15) p.px(x + (r() - 0.5) * 6, y + (r() - 0.5) * 6, B.rockLight);
    }
    // Klammern quer zum Weg, Drahtseil daneben
    const nx = -(b.y - a.y) / Math.hypot(b.x - a.x, b.y - a.y), ny = (b.x - a.x) / Math.hypot(b.x - a.x, b.y - a.y);
    for (let s = 4; s < steps; s += 6) {
      const t = s / steps;
      const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      for (let k = -3; k <= 3; k++) p.px(x + nx * k, y + ny * k, '#4b4f57');
    }
    for (let s = 0; s <= steps; s++) {
      const t = s / Math.max(1, steps);
      p.px(a.x + (b.x - a.x) * t + nx * 6, a.y + (b.y - a.y) * t + ny * 6, '#3b3f47');
    }
  }
}

/** Seilbahn: Trag- und Zugseil von Station zu Station, eine Stütze in der Mitte */
function paintRope(p: Pix) {
  const mid = { x: (ROPE_TAL.x + ROPE_BERG.x) / 2 + 4, y: (ROPE_TAL.y + ROPE_BERG.y) / 2 + 6 };
  // Stütze
  p.rect(mid.x - 2, mid.y, 4, 36, B.steel).vline(mid.x + 1, mid.y, 36, B.steelDark);
  for (let y = mid.y + 4; y < mid.y + 34; y += 6) p.hline(mid.x - 3, y, 6, B.steelDark);
  p.rect(mid.x - 6, mid.y - 2, 12, 3, B.steelDark);
  const line = (a: Point, b: Point, off: number, c: string) => {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      p.px(a.x + (b.x - a.x) * t + off, a.y + (b.y - a.y) * t + Math.sin(t * Math.PI) * 3, c);
    }
  };
  line(ROPE_TAL, mid, 0, '#3b3f47');
  line(mid, ROPE_BERG, 0, '#3b3f47');
  line(ROPE_TAL, mid, 3, '#555a63');
  line(mid, ROPE_BERG, 3, '#555a63');
}

function bergBackdrop(b: BoardDef): Pix {
  const p = new Pix(480, 270);
  paintGrass(p, 0, 0, 480, 270, 31);
  paintSkyAndPeaks(p);
  // Alm links (die Hütte steht auf der Wiese): Gras bis an die Felskante, darüber Himmel
  const alm = new Pix(480, 270);
  paintGrass(alm, 0, 0, 480, 270, 33);
  for (let y = 44; y < 270; y++) {
    const x1 = Math.min(480, Math.round(massifLeft(y)) + 2);
    p.clip(0, y, x1, 1, () => p.draw(alm, 0, 0));
  }
  paintMassif(p);
  paintLake(p);
  paintRope(p);
  // Wege: Erdweg (Rundweg inkl. Serpentinen), Klettersteig als Fels mit Klammern
  paintPath(p, b.loop.map((i) => b.pos[i]), 12, 41, true);
  paintKlettersteig(p, [b.pos[b.fork.at], ...b.fork.short.map((i) => b.pos[i]), b.pos[b.fork.merge]]);
  // Zaun am Parkplatz
  for (let x = 4; x < 70; x += 8) p.rect(x, 262, 2, 7, C.woodDark);
  p.hline(4, 264, 66, C.wood);
  return p;
}

// ------------------------------------------------------------------ Requisiten

/** Berghütte: Steinsockel, Blockwand, flaches Schindeldach mit Steinen, Kamin, Balkon mit Geranien, erleuchtete Fenster */
function hut(): Pix {
  const p = new Pix(50, 48);
  // Sockel
  p.rect(4, 38, 42, 9, '#b8b2a6');
  for (let y = 39; y < 47; y += 3) for (let x = 4 + ((y >> 1) % 2) * 3; x < 46; x += 6) p.rect(x, y, 5, 2, '#cfc9bc').px(x + 5, y, '#958f84');
  // Blockwand
  for (let y = 18; y < 38; y += 3) p.rect(6, y, 38, 2, B.wood).hline(6, y + 2, 38, B.woodDark);
  for (const x of [5, 44]) p.vline(x, 18, 20, B.woodDark);
  // Fenster mit Läden, warmes Licht (Kaminfeuer)
  for (const wx of [10, 31]) {
    p.rect(wx, 22, 8, 7, '#ffcf6a').rect(wx + 1, 23, 3, 2, '#fff0b8').vline(wx + 4, 22, 7, B.woodDark).hline(wx, 25, 8, B.woodDark);
    p.rect(wx - 3, 22, 3, 7, '#2f6b3a').rect(wx + 8, 22, 3, 7, '#2f6b3a');
  }
  // Tür
  p.rect(21, 27, 8, 11, B.woodDark).rect(22, 28, 6, 10, '#5a3418').px(26, 33, C.gold);
  // Balkon mit Geranien
  p.rect(6, 16, 38, 2, B.woodLight);
  for (let x = 7; x < 44; x += 3) p.px(x, 15, ['#e0403a', '#f07aa8', '#e0403a'][x % 3]).px(x + 1, 15, '#3f8a32');
  // Dach (flach, weit überstehend) mit Steinen
  for (let y = 4; y < 16; y++) {
    const inset = Math.round((16 - y) * 1.9);
    p.hline(inset, y, 50 - inset * 2, (y - 4) % 3 === 2 ? B.roofDark : B.roof);
  }
  p.rect(0, 14, 50, 2, B.roofDark);
  for (const [x, y] of [[14, 10], [24, 6], [33, 9], [19, 13], [38, 13]]) p.rect(x, y, 3, 2, '#9a958c').px(x, y, '#c6c1b6');
  // Kamin (Rauch macht der TV)
  p.rect(34, 0, 6, 10, '#8c877e').rect(33, 0, 8, 2, '#6f6a62');
  p.outline(B.outline);
  // Schild über der Tür
  p.rect(18, 19, 14, 4, '#e8d7a8').hline(20, 20, 10, B.woodDark);
  return p;
}

/** Bank vor der Hütte */
function bench(): Pix {
  const p = new Pix(16, 6);
  p.rect(0, 1, 16, 2, B.woodLight).vline(2, 3, 3, B.woodDark).vline(13, 3, 3, B.woodDark);
  p.outline(B.outline);
  return p;
}

/** Talstation: kleines Holzhaus mit Seilrad oben */
function talstation(): Pix {
  const p = new Pix(28, 30);
  p.rect(3, 12, 22, 18, '#d8cfbd').rect(3, 12, 22, 2, '#b7ad99');
  p.rect(9, 18, 10, 12, '#5a3418').rect(10, 19, 8, 11, '#7a4a26');
  p.rect(5, 16, 3, 3, '#9fd0f0').rect(20, 16, 3, 3, '#9fd0f0');
  for (let y = 6; y < 13; y++) p.hline(1 + (12 - y), y, 26 - (12 - y) * 2, y % 2 ? '#b9493a' : '#8e3329');
  p.rect(0, 11, 28, 2, '#8e3329');
  p.disc(14, 4, 3.5, B.steel).disc(14, 4, 1.5, B.steelDark);
  p.outline(B.outline);
  return p;
}

/** Bergstation (am Grat) */
function bergstation(): Pix {
  const p = new Pix(26, 24);
  p.rect(2, 8, 22, 16, '#c9c0ad').rect(4, 12, 4, 4, '#9fd0f0').rect(18, 12, 4, 4, '#9fd0f0').rect(10, 14, 6, 10, '#5a3418');
  p.rect(0, 5, 26, 4, '#6b5a4e').hline(0, 5, 26, '#8a776a');
  p.disc(13, 3, 3, B.steel).disc(13, 3, 1, B.steelDark);
  p.outline(B.outline);
  return p;
}

/** Gondel der Seilbahn (Ursprung: Laufwerk oben auf dem Seil) – fährt am TV */
export function bergGondola(): Pix {
  const p = new Pix(16, 22);
  p.rect(6, 0, 4, 2, B.steelDark).vline(7, 2, 5, B.steelDark).vline(8, 2, 5, B.steelDark);
  p.rect(1, 7, 14, 13, '#d9433a').rect(1, 7, 14, 2, '#b8322b');
  p.rect(3, 10, 4, 4, '#cfeaf7').rect(9, 10, 4, 4, '#cfeaf7');
  p.hline(1, 17, 14, '#b8322b');
  p.outline(B.outline);
  return p;
}

/** Wegweiser an der Gabelung (gelbe Wanderschilder) */
function signpost(): Pix {
  const p = new Pix(16, 20);
  p.rect(7, 4, 2, 16, B.woodDark);
  p.rect(0, 3, 13, 4, '#f2c94c').px(0, 4, '#f2c94c');
  p.rect(4, 8, 12, 4, '#f2c94c');
  p.hline(2, 5, 8, '#8a6c24').hline(6, 10, 8, '#8a6c24');
  p.outline(B.outline);
  return p;
}

function boulder(seed: number): Pix {
  const r = rng(seed);
  const p = new Pix(14, 9);
  p.ellipse(7, 5, 6.5, 4, B.rock);
  p.overlayOn(() => {
    p.ellipse(5, 3, 4, 2, B.rockLight);
    p.speckle(0, 0, 14, 9, B.rockDark, 6, r);
  });
  p.outline(B.rockOut);
  return p;
}

// ------------------------------------------------------------------ Kulisse

export function bergScenery(b: BoardDef): BoardScenery {
  const props: SceneryProp[] = [
    { key: 'berg_hut', make: hut, x: HUT.x, y: HUT.y },
    { key: 'berg_bench', make: bench, x: HUT.x + 14, y: HUT.y + 8 },
    { key: 'berg_tal', make: talstation, x: 256, y: 247 },
    { key: 'berg_bergst', make: bergstation, x: 357, y: 76 },
    { key: 'berg_cross', make: summitCross, x: 457, y: 74 },
    { key: 'berg_sign', make: signpost, x: 446, y: 254 },
    { key: 'berg_gondola', make: bergGondola, x: ROPE_TAL.x, y: ROPE_TAL.y + 22, depth: 300 },
    { key: 'berg_tanne_a', make: () => tanne(34, 3), x: 10, y: 128 },
    { key: 'berg_tanne_b', make: () => tanne(26, 7), x: 12, y: 232 },
    { key: 'berg_tanne_c', make: () => tanne(30, 9), x: 110, y: 246 },
    { key: 'berg_tanne_d', make: () => tanne(24, 11), x: 470, y: 268 },
    { key: 'berg_tanne_e', make: () => tanne(22, 13), x: 236, y: 232 },
    { key: 'berg_cow_a', make: () => cow(0, 0), x: 306, y: 238 },
    { key: 'berg_cow_b', make: () => cow(1, 1), x: 330, y: 234 },
    { key: 'berg_cow_c', make: () => cow(0, 1), x: 94, y: 228 },
    { key: 'berg_rock_a', make: () => boulder(1), x: 406, y: 226 },
    { key: 'berg_rock_b', make: () => boulder(2), x: 414, y: 150 },
    { key: 'berg_rock_c', make: () => boulder(3), x: 300, y: 92 },
  ];
  return {
    backdrop: () => bergBackdrop(b),
    props,
    labels: [],
    night: false,
    sunX: 404,
    lights: [{ x0: 42, x1: 92, y0: 170, sag: 6 }],
    glows: [
      { x: HUT.x - 11, y: HUT.y - 22, r: 9, color: 0xffcf6a },
      { x: HUT.x + 10, y: HUT.y - 22, r: 9, color: 0xffcf6a },
      { x: 256, y: 230, r: 6, color: 0xffe08a },
      { x: 357, y: 64, r: 6, color: 0xffe08a },
    ],
    stars: [[8, 6], [22, 28], [50, 8], [436, 34], [472, 6], [428, 6], [56, 30], [470, 26]],
    ride: 'rope',
    anchors: { [b.teleport.fields[0]]: ROPE_TAL, [b.teleport.fields[1]]: ROPE_BERG },
    vehicle: bergGondola,
    stationColor: 0xc33a35,
    smoke: { x: HUT.x + 12, y: HUT.y - 48 },
  };
}
