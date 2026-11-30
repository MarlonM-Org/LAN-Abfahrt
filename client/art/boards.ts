import type { FieldType, Point } from '../../shared/types';
import { type BoardDef, type BoardId, type BoardPick, BOARDS, BOARD_IDS } from '../../shared/boards';
import { C } from './palette';
import { Pix } from './pix';
import * as O from './objects';
import { paintGrass, paintPath, paintWater } from './ground';
import { hafenScenery } from './brettHafen';
import { bergScenery } from './brettBerg';

/**
 * Kulissen der Spielbretter (Party 3.0, Stufe 2): TV-Szene (`client/host/BoardScene.ts`) UND Vorschaubilder der
 * Brett-Wahl (Handy, TV-Lobby) zeichnen aus denselben Teilen – Boden, Requisiten, Feldsteine. Ohne Phaser, also auch
 * am Handy. Neue Bretter: Wege in `shared/boards.ts`, Kulisse hier eintragen.
 */

/** Requisite mit Ursprung unten Mitte (wie `prop()` am TV, Tiefe = y) */
export interface SceneryProp {
  key: string;
  make: () => Pix;
  x: number;
  y: number;
  /** Tiefe am TV (Standard: y) */
  depth?: number;
}

/** Lichterkette (durchhängende Leine mit bunten Birnen) */
export interface SceneryLights {
  x0: number;
  x1: number;
  y0: number;
  sag: number;
}

/** Leuchtender Punkt nachts (Fenster, Laterne, Leuchtturm): Farbe als Zahl, Radius in Pixeln */
export interface SceneryGlow {
  x: number;
  y: number;
  r: number;
  color: number;
}

export interface BoardScenery {
  /** Boden: Gras/Pflaster/Fels, Wege, Wasser (480 × 270) */
  backdrop: () => Pix;
  props: SceneryProp[];
  /** Wegweiser-Text am TV (`angle` in Grad) */
  labels: { x: number; y: number; text: string; color: string; angle?: number }[];
  /** Hafenstadt: immer Nacht (Mond, Lichter an, keine Sonne) */
  night: boolean;
  /** Sonne bei Tag (Mittelpunkt x) */
  sunX: number;
  lights: SceneryLights[];
  glows: SceneryGlow[];
  stars: [number, number][];
  /**
   * Teleport-Fahrt am TV: `arc` = Lok im Bogen über den Garten (Emoji), `boat` = Fähre übers Wasser, `rope` = Gondel
   * am Seil. `anchors` = Start/Ziel der Fahrt je Station (sonst das Feld), `vehicle` = Sprite (sonst das Emoji).
   */
  ride: 'arc' | 'boat' | 'rope';
  anchors?: Record<number, Point>;
  vehicle?: () => Pix;
  /** Schild an den Stationen: Farbe der Tafel */
  stationColor: number;
  /** Rauch aus dem Kamin (TV, Tweens) */
  smoke?: Point;
  /** Leuchtturm: Drehpunkt des Lichtstrahls (TV) */
  beacon?: Point;
}

/** Edelstein-Farbe und Symbol der Feldsteine je Feldtyp (TV + Vorschau) */
export const FIELD_GEM: Record<FieldType, [string, 'q' | 's' | 'd' | 'b' | 'z' | 'v' | 't' | undefined]> = {
  start: [C.green, 's'],
  blue: [C.blue, undefined],
  red: [C.red, undefined],
  event: [C.orange, 'q'],
  shop: [C.purple, 'b'],
  duel: [C.pink, 'd'],
  blitz: [C.gold, 'z'],
  showdown: ['#5b3c9e', 'v'],
  bahn: ['#2f9e8f', 't'],
};

// ------------------------------------------------------------------ Gartenfest (Kulisse wie seit Stufe 3/4)

function gartenBackdrop(b: BoardDef): Pix {
  const p = new Pix(480, 270);
  const pos = b.pos;
  paintGrass(p, 0, 0, 480, 270, 12);
  // Rundweg (geschlossen) + Abkürzung durch den Garten (Gabelung → Einmündung)
  paintPath(p, b.loop.map((i) => pos[i]), 12, 14, true);
  paintPath(p, [pos[b.fork.at], ...b.fork.short.map((i) => pos[i]), pos[b.fork.merge]], 10, 9);
  // Kleiner Teich zwischen Abkürzung und unterer Reihe
  p.ellipse(260, 236, 30, 9, C.stoneDark);
  const water = new Pix(60, 18);
  paintWater(water, 0, 0, 60, 18, 4);
  const pond = new Pix(60, 18);
  pond.ellipse(30, 9, 28, 7, '#000');
  pond.overlayOn(() => pond.draw(water, 0, 0));
  p.draw(pond, 230, 227);
  return p;
}

const GARTEN_LIGHT_BULBS: SceneryLights[] = [{ x0: 64, x1: 176, y0: 106, sag: 12 }];

function gartenScenery(b: BoardDef): BoardScenery {
  return {
    backdrop: () => gartenBackdrop(b),
    props: [
      { key: 'cottage', make: O.cottage, x: 120, y: 186 },
      { key: 'bush3', make: () => O.bush(3), x: 70, y: 120 },
      { key: 'bush4', make: () => O.bush(4, true), x: 176, y: 118 },
      { key: 'flowerPink', make: () => O.flower(C.pink), x: 64, y: 186 },
      { key: 'flowerWhite', make: () => O.flower(C.white), x: 178, y: 190 },
      { key: 'rock', make: () => O.rock(), x: 466, y: 200 },
      { key: 'tree7', make: () => O.tree(7), x: 466, y: 46 },
      { key: 'tree1', make: () => O.tree(1), x: 14, y: 46 },
    ],
    labels: [{ x: 254, y: 203, text: 'Abkürzung', color: '#7a5a3a' }],
    night: false,
    sunX: 438,
    lights: GARTEN_LIGHT_BULBS,
    glows: [],
    stars: [[8, 6], [22, 30], [50, 8], [436, 34], [472, 6], [428, 6], [56, 30], [470, 26]],
    ride: 'arc',
    stationColor: 0x2f9e8f,
  };
}

const sceneries = new Map<BoardId, BoardScenery>();
/** Kulisse eines Bretts (einmal gebaut, dann gemerkt) */
export function boardScenery(id: BoardId): BoardScenery {
  let s = sceneries.get(id);
  if (!s) {
    const b = BOARDS[id];
    s = id === 'hafen' ? hafenScenery(b) : id === 'berg' ? bergScenery(b) : gartenScenery(b);
    sceneries.set(id, s);
  }
  return s;
}

// ------------------------------------------------------------------ Vorschaubild (Brett-Wahl)

/** Stations-Schild als Pixel (Vorschau; am TV baut die Szene es aus Phaser-Formen) */
function stationSign(color: number): Pix {
  const p = new Pix(18, 18);
  const hex = `#${color.toString(16).padStart(6, '0')}`;
  p.rect(8, 10, 2, 8, '#5e3518');
  p.rect(0, 0, 18, 11, hex);
  p.rect(5, 3, 8, 4, C.white).rect(6, 7, 2, 2, C.white).rect(10, 7, 2, 2, C.white);
  p.outline('#2d1b12');
  return p;
}

const fulls = new Map<BoardId, Pix>();

/** Ganzes Brett in 480 × 270: Boden, Requisiten, Stationsschilder, Feldsteine (nach Tiefe sortiert; einmal gezeichnet) */
export function boardFull(id: BoardId): Pix {
  const hit = fulls.get(id);
  if (hit) return hit;
  const b = BOARDS[id];
  const sc = boardScenery(id);
  const full = new Pix(480, 270);
  full.draw(sc.backdrop(), 0, 0);
  const items: { y: number; pix: Pix; x: number; top: number }[] = [];
  for (const pr of sc.props) {
    const pix = pr.make();
    items.push({ y: pr.depth ?? pr.y, pix, x: Math.round(pr.x - pix.w / 2), top: Math.round(pr.y - pix.h) });
  }
  b.pos.forEach((pt, i) => {
    const [gem, sym] = FIELD_GEM[b.types[i]];
    const pix = O.fieldStone(gem, sym);
    items.push({ y: pt.y - 20, pix, x: Math.round(pt.x - pix.w / 2), top: Math.round(pt.y + 7 - pix.h) });
  });
  for (const i of b.teleport.fields) {
    const pt = b.pos[i];
    const inner = pt.x < 240 ? 1 : -1;
    const pix = stationSign(sc.stationColor);
    items.push({ y: pt.y - 21, pix, x: Math.round(pt.x + inner * 20 - 9), top: Math.round(pt.y - 17) });
  }
  items.sort((a, c) => a.y - c.y);
  for (const it of items) full.draw(it.pix, it.x, it.top);
  if (sc.night) full.rect(0, 0, 480, 270, 'rgba(20,24,60,0.08)');
  fulls.set(id, full);
  return full;
}

/** Weich verkleinern (erst auf halbe Größe, dann aufs Ziel) */
function shrink(src: HTMLCanvasElement, w: number, h: number): HTMLCanvasElement {
  const half = document.createElement('canvas');
  half.width = 240;
  half.height = 135;
  const hg = half.getContext('2d')!;
  hg.imageSmoothingEnabled = true;
  hg.imageSmoothingQuality = 'high';
  hg.drawImage(src, 0, 0, 240, 135);
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const g = out.getContext('2d')!;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(w > 240 ? src : half, 0, 0, w, h);
  return out;
}

const previews = new Map<string, HTMLCanvasElement>();

/**
 * Vorschaubild für die Brett-Wahl (w × h, z. B. 192 × 108): das ganze Brett aus denselben Teilen wie am TV;
 * „Zufall“ = die Bretter in schrägen Streifen mit einem Würfel. Wird pro Größe einmal gezeichnet.
 */
export function boardPreview(id: BoardPick, w: number, h: number): HTMLCanvasElement {
  const key = `${id}_${w}_${h}`;
  const hit = previews.get(key);
  if (hit) return hit;
  let out: HTMLCanvasElement;
  if (id !== 'zufall') out = shrink(boardFull(id).canvas, w, h);
  else {
    const full = document.createElement('canvas');
    full.width = 480;
    full.height = 270;
    const g = full.getContext('2d')!;
    const n = BOARD_IDS.length;
    BOARD_IDS.forEach((bid, k) => {
      g.save();
      g.beginPath();
      const x0 = (k / n) * 480, x1 = ((k + 1) / n) * 480;
      g.moveTo(x0 + 40, 0);
      g.lineTo(x1 + 40, 0);
      g.lineTo(x1 - 40, 270);
      g.lineTo(x0 - 40, 270);
      g.closePath();
      g.clip();
      g.drawImage(boardFull(bid).canvas, 0, 0);
      g.restore();
    });
    // Würfel in der Mitte
    const d = new Pix(60, 60);
    d.rect(4, 4, 52, 52, C.white);
    for (const [x, y] of [[16, 16], [44, 16], [30, 30], [16, 44], [44, 44]]) d.disc(x, y, 5, C.ink);
    d.outline(C.outline).outline(C.outline);
    g.drawImage(d.canvas, 210, 105);
    out = shrink(full, w, h);
  }
  previews.set(key, out);
  return out;
}
