import { C } from './palette';
import { Pix, rng, shade } from './pix';
import { paintSky } from './ground';
import * as A from './wackel';
import { WACKEL, type WackelPlatform, type WackelStage, type WackelStageId, wackelStage } from '../../shared/wackel';

/**
 * Wackel-Prügelei: Bühnen-Grafik, die TV-Szene UND Vorschaubilder (Bühnenwahl an Handy und TV) gemeinsam nutzen.
 * - `wackelPlatArt()`: welche Textur wo für eine Plattform (gleiche Platzierung in Szene und Vorschau)
 * - `wackelLayers()`: Parallax-Ebenen (Güterzug: Berge, Felder, Gleisbett rasen vorbei)
 * - `wackelPreview()`: die komplette Bühne (Hintergrund, Ebenen, Plattformen, Wasser, Gefahr) klein gerendert –
 *   ohne Phaser, also auch am Handy; funktioniert automatisch für jede Bühne aus `WACKEL_STAGES`.
 * Dazu die Pixel-Art der neuen Bühnen: Baugerüst hoch über der Stadt, Güterzug mit Brücken.
 */

const STEEL = '#9aa3ad';
const STEEL_DARK = '#66707b';
const STEEL_LIGHT = '#c8d0d8';

// ================================================================== Platzierung (Szene + Vorschau)

export interface PlatArt {
  /** Textur-Schlüssel (Phaser) */
  key: string;
  make: () => Pix;
  x: number;
  y: number;
  /** Ursprung (Anteil der Texturgröße), wie Phaser `setOrigin` */
  ox: number;
  oy: number;
  depth: number;
}

/** Textur und Platzierung einer Plattform – identisch für TV-Szene und Vorschaubild */
export function wackelPlatArt(stage: WackelStage, p: WackelPlatform): PlatArt {
  switch (p.kind) {
    case 'deck':
      return { key: `wk_deck_${p.w}`, make: () => A.wackelDeckPix(p.w, p.h, WACKEL.SEA_Y + 8 - p.y - p.h), x: p.x, y: p.y, ox: 0, oy: 0, depth: 2 };
    case 'low':
      return { key: `wk_low_${p.w}`, make: () => A.wackelLowPix(p.w, p.h), x: p.x, y: p.y, ox: 0, oy: 0, depth: 1 };
    case 'high': {
      const below = stage.platforms.find((q) => q.kind === 'deck');
      const postsTo = below ? below.y - p.y - p.h : 30;
      return { key: `wk_high_${p.w}`, make: () => A.wackelHighPix(p.w, p.h, postsTo), x: p.x, y: p.y - 12, ox: 0, oy: 0, depth: 3 };
    }
    case 'boat':
      return { key: `wk_boat_${p.w}`, make: () => A.wackelBoatPix(p.w, p.h), x: p.x + p.w / 2, y: p.y + p.h / 2, ox: 0.5, oy: p.h / 2 / (p.h + 44), depth: 2 };
    case 'plank':
      return { key: `wk_plank_${p.w}_${p.style ?? 0}`, make: () => wackelPlankPix(p.w, p.h, p.style ?? 0), x: p.x, y: p.y, ox: 0, oy: 0, depth: 2 };
    case 'wagon':
      return { key: `wk_wagon_${p.w}_${p.style ?? 0}`, make: () => wackelWagonPix(p.w, p.h, p.style ?? 0), x: p.x - WAGON_PAD, y: p.y, ox: 0, oy: 0, depth: 2 };
    default: {
      const deck = stage.platforms.find((q) => q.kind === 'boat');
      if (deck && p.y < deck.y - 20) {
        return { key: `wk_nest_${p.w}`, make: () => A.wackelNestPix(p.w, p.h, deck.y - p.y - p.h + 6), x: p.x + p.w / 2, y: p.y, ox: 0.5, oy: 0, depth: 1 };
      }
      return { key: `wk_crate_${p.w}`, make: () => A.wackelCratePix(p.w, p.h), x: p.x, y: p.y, ox: 0, oy: 0, depth: 1 };
    }
  }
}

export interface ParallaxLayer {
  key: string;
  make: () => Pix;
  /** Oberkante im Bild */
  y: number;
  /** Tempo (px pro Sekunde, nach links) */
  speed: number;
  depth: number;
}

/** Parallax-Ebenen einer Bühne (nur Güterzug: Berge langsam, Felder mittel, Gleisbett so schnell wie die Brücken) */
export function wackelLayers(id: WackelStageId): ParallaxLayer[] {
  if (id !== 'zug') return [];
  return [
    { key: 'wk_zug_far', make: zugFarPix, y: 104, speed: 24, depth: -990 },
    { key: 'wk_zug_mid', make: zugMidPix, y: 146, speed: 150, depth: -980 },
    { key: 'wk_zug_track', make: zugTrackPix, y: ZUG_TRACK_Y, speed: WACKEL.BRIDGE_SPEED * 60, depth: -970 },
  ];
}

/** Hintergrund (fest) – Steg/Kutter wie bisher, Baugerüst, Güterzug-Himmel */
export function wackelBackdropFor(id: WackelStageId): Pix {
  if (id === 'geruest') return geruestBackdrop();
  if (id === 'zug') return zugSkyPix();
  return A.wackelBackdrop(id);
}

const previews = new Map<string, HTMLCanvasElement>();

/**
 * Vorschaubild einer Bühne in w × h (weich verkleinert): Hintergrund, Ebenen, Plattformen, Wasser, Gefahr in Ruhe.
 * Wird pro Größe einmal gezeichnet und gemerkt.
 */
export function wackelPreview(id: WackelStageId, w: number, h: number): HTMLCanvasElement {
  const key = `${id}_${w}_${h}`;
  const hit = previews.get(key);
  if (hit) return hit;
  const stage = wackelStage(id);
  const full = new Pix(480, 270);
  full.draw(wackelBackdropFor(id), 0, 0);
  for (const l of wackelLayers(id)) full.draw(l.make(), 0, l.y);
  // Pfeiler der Brücke hinter den Waggons, Balken davor (wie sie gerade heranrauscht)
  if (stage.hazard === 'bridge') {
    const pillar = bridgePillarPix(0);
    full.draw(pillar, 414 - pillar.w / 2, (stage.bridgeY ?? 155) - 2);
  }
  const arts = stage.platforms.map((p) => wackelPlatArt(stage, p)).sort((a, b) => a.depth - b.depth);
  for (const a of arts) {
    const pix = a.make();
    full.draw(pix, Math.round(a.x - a.ox * pix.w), Math.round(a.y - a.oy * pix.h));
  }
  if (stage.fallY === undefined) {
    full.rect(0, WACKEL.SEA_Y, 480, 270 - WACKEL.SEA_Y, 'rgba(43,107,166,0.45)');
    full.hline(0, WACKEL.SEA_Y, 480, 'rgba(234,248,255,0.8)');
  }
  if (stage.hazard === 'hook' && stage.hookPivot) {
    const pv = stage.hookPivot;
    full.rect(pv.x, pv.y, 1, WACKEL.HOOK_LEN - 8, '#5c6168');
    const hook = A.wackelHookPix();
    full.draw(hook, pv.x - 7, pv.y + WACKEL.HOOK_LEN - Math.round(18 * 0.78));
  }
  if (stage.hazard === 'wave') full.draw(A.wackelWavePix(), 40 - 32, WACKEL.SEA_Y + 4 - 30);
  if (stage.hazard === 'wind') {
    full.draw(geruestFlagPix(0), GERUEST_FLAG.x, GERUEST_FLAG.y);
    // Windlinien
    for (const [x, y, l] of [[150, 70, 46], [230, 92, 30], [60, 100, 26], [300, 60, 38]]) full.rect(x, y, l, 2, 'rgba(255,255,255,0.75)');
  }
  if (stage.hazard === 'bridge') full.draw(bridgeBeamPix(0), 414 - BRIDGE_W / 2, BRIDGE_TOP);
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const g = out.getContext('2d')!;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  // erst auf halbe Größe, dann aufs Ziel – weicher als ein einzelner großer Sprung
  const half = document.createElement('canvas');
  half.width = 240;
  half.height = 135;
  const hg = half.getContext('2d')!;
  hg.imageSmoothingEnabled = true;
  hg.imageSmoothingQuality = 'high';
  hg.drawImage(full.canvas, 0, 0, 240, 135);
  g.drawImage(w <= 240 ? half : full.canvas, 0, 0, w, h);
  previews.set(key, out);
  return out;
}

/** „Alle im Wechsel“: die vier Bühnen als 2 × 2-Kacheln */
export function wackelMixPreview(ids: WackelStageId[], w: number, h: number): HTMLCanvasElement {
  const key = `mix_${w}_${h}`;
  const hit = previews.get(key);
  if (hit) return hit;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const g = out.getContext('2d')!;
  g.fillStyle = C.outline;
  g.fillRect(0, 0, w, h);
  const hw = Math.floor((w - 1) / 2);
  const hh = Math.floor((h - 1) / 2);
  ids.slice(0, 4).forEach((id, i) => {
    g.drawImage(wackelPreview(id, hw, hh), (i % 2) * (hw + 1), Math.floor(i / 2) * (hh + 1) + (h - 1 - hh * 2));
  });
  previews.set(key, out);
  return out;
}

// ================================================================== Baugerüst

/** Fahne oben am Gerüst (flattert mit dem Wind) */
export const GERUEST_FLAG = { x: 413, y: 66 };
/** Lose Plane rechts am Gerüst (schwingt im Wind) – Aufhängung oben */
export const GERUEST_TARP = { x: 430, y: 132, w: 30, h: 46 };

function geruestBackdrop(): Pix {
  const p = new Pix(480, 270);
  const r = rng(5101);
  paintSky(p, 0, 0, 480, 240, ['#5b97d2', '#86b8e4', '#bcd7ee', '#ead9c6']);
  // Sonne, Wolken
  p.disc(388, 46, 18, 'rgba(255,240,180,0.3)');
  p.disc(388, 46, 11, '#ffe9a6');
  p.disc(385, 43, 6, '#fff6d2');
  for (const [cx, cy, s] of [[120, 40, 1], [250, 26, 0.7], [320, 70, 0.6], [40, 78, 0.55]]) {
    p.ellipse(cx, cy, 22 * s, 6 * s, '#ffffff');
    p.ellipse(cx - 9 * s, cy - 4 * s, 10 * s, 6 * s, '#ffffff');
    p.ellipse(cx + 9 * s, cy - 4 * s, 12 * s, 7 * s, '#ffffff');
    p.hline(cx - 20 * s, cy + 5 * s, 40 * s, '#d9ebf6');
  }
  // Ferne Hochhäuser im Dunst (zwei Reihen)
  for (const far of [true, false]) {
    let x = far ? -6 : 4;
    while (x < 480) {
      const w = (far ? 14 : 18) + Math.floor(r() * (far ? 18 : 22));
      const top = far ? 128 + Math.floor(r() * 50) : 150 + Math.floor(r() * 50);
      const body = far ? '#a7bad0' : '#8ea3bc';
      const win = far ? '#bccbdb' : '#a9bbd0';
      p.rect(x, top, w, 240 - top, body);
      p.vline(x + w - 1, top, 240 - top, shade(body, 0.92));
      if (r() < 0.3) p.rect(x + Math.floor(w / 2) - 1, top - 8, 2, 8, body);
      for (let y = top + 3; y < 238; y += 4) for (let wx = x + 2; wx < x + w - 2; wx += 3) if (r() < 0.45) p.px(wx, y, win);
      x += w + (far ? -2 : 6) + Math.floor(r() * (far ? 4 : 18));
    }
  }
  // Dunst über der Tiefe
  for (let y = 196; y < 240; y++) p.rect(0, y, 480, 1, `rgba(232,224,214,${(((y - 196) / 44) * 0.55).toFixed(3)})`);
  // Ferner Baukran
  const crane = 'rgba(214,170,60,0.75)';
  for (let y = 58; y < 232; y += 1) {
    p.px(254, y, crane).px(260, y, crane);
    if (y % 8 === 0) p.hline(254, y, 7, crane);
  }
  p.rect(206, 54, 120, 2, crane);
  p.rect(206, 60, 120, 1, crane);
  for (let x = 208; x < 326; x += 8) for (let k = 0; k < 5; k++) p.px(x + k, 55 + k, crane);
  p.rect(316, 56, 8, 10, 'rgba(150,150,150,0.6)');
  // Straße tief unten (Draufsicht schräg): Gehweg, Fahrbahn mit Mittellinie, winzige Autos, Baumkronen
  p.rect(0, 240, 480, 30, '#8f8a80');
  p.rect(0, 244, 480, 3, '#b8b0a2');
  p.rect(0, 248, 480, 14, '#5e6168');
  for (let x = 0; x < 480; x += 14) p.rect(x, 254, 7, 1, '#e8e4d6');
  for (let x = 200; x < 230; x += 4) p.rect(x, 248, 2, 14, '#e8e4d6');
  p.rect(0, 262, 480, 3, '#b8b0a2');
  p.rect(0, 265, 480, 5, '#a3988a');
  const cars = ['#e04a3f', '#f2c33a', '#3f8fe0', '#f4efe2', '#46b04a', '#9b5fc0'];
  for (let i = 0; i < 14; i++) {
    const cx = Math.floor(r() * 470);
    const lane = r() < 0.5 ? 249 : 256;
    if (cx > 194 && cx < 236) continue;
    p.rect(cx, lane, 6, 4, cars[i % cars.length]);
    p.rect(cx + 2, lane + 1, 2, 2, '#bfe0f0');
  }
  for (let x = 12; x < 480; x += 40 + Math.floor(r() * 20)) {
    p.disc(x, 242, 4, '#5f9a4a');
    p.disc(x - 1, 241, 2, '#7cc04a');
  }
  for (let i = 0; i < 30; i++) p.px(Math.floor(r() * 480), 245 + Math.floor(r() * 2), r() < 0.5 ? '#3d2414' : '#e04a3f');
  // Rohbau links hinter dem Gerüst: Betondecken mit Fensterlöchern, oben Bewehrung
  const conc = '#b9b4aa';
  p.rect(0, 92, 162, 178, conc);
  for (let y = 92; y < 270; y += 44) {
    p.rect(0, y, 166, 5, '#d3cec4');
    p.hline(0, y + 5, 166, '#8f8a80');
    for (let x = 10; x < 156; x += 30) {
      p.rect(x, y + 12, 18, 24, '#4a4f5a');
      p.rect(x, y + 12, 18, 3, '#3a3e47');
    }
  }
  p.speckle(0, 92, 162, 178, '#a9a397', 900, r);
  for (let x = 4; x < 160; x += 7) p.vline(x, 84, 8, '#8a5a3a');
  // Gerüst: Ständer, Riegel, Diagonalen, Leitern (Bretter kommen als Plattformen davor)
  const stand = (x: number, top: number) => {
    p.rect(x, top, 3, 270 - top, STEEL);
    p.vline(x, top, 270 - top, STEEL_LIGHT);
    p.vline(x + 2, top, 270 - top, STEEL_DARK);
    for (let y = top + 6; y < 270; y += 44) p.rect(x - 1, y, 5, 3, STEEL_DARK);
  };
  const ledger = (x0: number, x1: number, y: number) => {
    p.rect(x0, y, x1 - x0, 2, STEEL);
    p.hline(x0, y, x1 - x0, STEEL_LIGHT);
  };
  const brace = (x0: number, y0: number, x1: number, y1: number) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= n; i++) p.rect(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, 2, 1, STEEL_DARK);
  };
  // Netz hinter dem oberen Teil (grünes Schutznetz)
  for (const [x0, x1, y0, y1] of [[140, 238, 116, 178], [240, 322, 116, 178]]) {
    p.rect(x0, y0, x1 - x0, y1 - y0, 'rgba(60,130,80,0.28)');
    for (let x = x0; x < x1; x += 4) p.vline(x, y0, y1 - y0, 'rgba(40,100,60,0.35)');
    for (let y = y0; y < y1; y += 4) p.hline(x0, y, x1 - x0, 'rgba(40,100,60,0.35)');
  }
  for (const [x0, y0, x1, y1] of [[102, 192, 240, 262], [240, 192, 378, 262], [16, 232, 102, 270], [378, 232, 464, 270], [58, 146, 138, 176]]) brace(x0, y0, x1, y1);
  for (const [x, top] of [[16, 204], [58, 112], [101, 160], [137, 112], [239, 160], [322, 100], [377, 160], [413, 100], [463, 204]]) stand(x, top);
  for (const [x0, x1, y] of [[12, 104, 231], [376, 468, 231], [100, 380, 187], [48, 140, 141], [320, 416, 133], [56, 140, 118], [320, 416, 110], [100, 380, 164]]) ledger(x0, x1, y);
  // Leitern: Hauptdeck ↔ oben links, unten rechts ↔ Hauptdeck
  const ladder = (x: number, y0: number, y1: number) => {
    p.rect(x, y0, 2, y1 - y0, '#d0a24a').rect(x + 8, y0, 2, y1 - y0, '#d0a24a');
    for (let y = y0 + 3; y < y1; y += 5) p.hline(x + 2, y, 6, '#b8862e');
  };
  ladder(146, 132, 178);
  ladder(384, 178, 222);
  // Absperrband und Schild
  for (let x = 102; x < 378; x += 6) p.rect(x, 168, 3, 1, (x / 6) % 2 ? '#e04a3f' : '#f4efe2');
  p.rect(196, 188, 26, 14, '#f2c33a');
  p.rect(197, 189, 24, 12, '#2d1b12');
  p.rect(198, 190, 22, 10, '#f2c33a');
  p.rect(208, 192, 2, 4, '#2d1b12').rect(208, 197, 2, 2, '#2d1b12');
  return p;
}

/** Gerüstbrett: Holzbohlen auf einem Stahlriegel, Metallkappen an den Enden */
export function wackelPlankPix(w: number, h: number, style = 0): Pix {
  const p = new Pix(w, h + 3);
  const r = rng(w * 13 + style * 7);
  const wood = style === 1 ? '#b98448' : style === 2 ? '#d09a58' : '#c38c4c';
  p.rect(0, 0, w, h - 2, wood);
  p.hline(0, 0, w, shade(wood, 1.22));
  p.hline(0, h - 3, w, shade(wood, 0.78));
  for (let x = 30 + Math.floor(r() * 20); x < w - 8; x += 36 + Math.floor(r() * 18)) p.vline(x, 0, h - 2, shade(wood, 0.7));
  for (let i = 0; i < w / 5; i++) p.hline(Math.floor(r() * (w - 6)), 2 + Math.floor(r() * (h - 5)), 3 + Math.floor(r() * 5), shade(wood, 0.88));
  for (let x = 6; x < w - 4; x += 18) p.px(x, 2, '#5e3518');
  // Stahlriegel darunter
  p.rect(0, h - 2, w, 3, STEEL);
  p.hline(0, h - 2, w, STEEL_LIGHT);
  p.hline(0, h, w, STEEL_DARK);
  // Endkappen
  p.rect(0, 0, 3, h + 1, STEEL_DARK).rect(w - 3, 0, 3, h + 1, STEEL_DARK);
  p.px(1, 1, STEEL_LIGHT).px(w - 2, 1, STEEL_LIGHT);
  p.outline(C.outline);
  return p;
}

/** Fahne am Mast (frame 0–2 = Flattern); nach rechts wehend, die Szene spiegelt sie für Wind von rechts */
export function geruestFlagPix(frame = 0): Pix {
  const p = new Pix(26, 40);
  p.rect(0, 0, 2, 40, STEEL_DARK);
  p.px(0, 0, STEEL_LIGHT);
  for (let x = 0; x < 22; x++) {
    const wave = Math.round(Math.sin((x / 22) * Math.PI * 2 + frame * 2.1) * (x / 22) * 2.5);
    const y0 = 2 + wave;
    p.vline(2 + x, y0, 5, '#e04a3f');
    p.vline(2 + x, y0 + 5, 5, '#f4efe2');
  }
  p.outline(C.outline);
  return p;
}

/** Lose Plane, die an zwei Ecken hängt (die Szene schwingt sie im Wind) */
export function geruestTarpPix(): Pix {
  const { w, h } = GERUEST_TARP;
  const p = new Pix(w, h);
  for (let y = 0; y < h; y++) {
    const inset = Math.round(Math.sin((y / h) * Math.PI) * 2);
    p.hline(inset, y, w - inset * 2, y % 6 < 3 ? '#3f7fb8' : '#3a76ad');
  }
  for (let x = 4; x < w; x += 8) p.vline(x, 0, h - 2, 'rgba(255,255,255,0.18)');
  p.rect(0, 0, w, 2, '#2f5f8f');
  p.px(1, 1, '#d9d9d9').px(w - 2, 1, '#d9d9d9');
  p.outline(C.outline);
  return p;
}

// ================================================================== Güterzug

/** Schienen-Oberkante (Räder stehen hier) und Oberkante des Gleisbetts */
const ZUG_RAIL_Y = 234;
const ZUG_TRACK_Y = 226;
/** Waggon-Textur ragt links/rechts so weit über die Plattform hinaus (Puffer) */
const WAGON_PAD = 4;

function zugSkyPix(): Pix {
  const p = new Pix(480, 270);
  paintSky(p, 0, 0, 480, 200, ['#6cb2ec', '#93c8f0', '#c3e1f5', '#f2e6c8']);
  p.disc(80, 40, 16, 'rgba(255,240,170,0.32)');
  p.disc(80, 40, 10, '#ffe58a');
  p.disc(78, 38, 6, '#fff3c0');
  for (const [cx, cy, s] of [[200, 34, 0.9], [340, 56, 0.7], [440, 28, 0.8], [130, 84, 0.5]]) {
    p.ellipse(cx, cy, 22 * s, 6 * s, '#ffffff');
    p.ellipse(cx - 10 * s, cy - 4 * s, 10 * s, 6 * s, '#ffffff');
    p.ellipse(cx + 9 * s, cy - 5 * s, 12 * s, 7 * s, '#ffffff');
    p.hline(cx - 20 * s, cy + 5 * s, 40 * s, '#d8eef9');
  }
  p.rect(0, 200, 480, 70, '#7fae6a');
  return p;
}

/** Ferne Berge (kachelbar, 480 breit) */
function zugFarPix(): Pix {
  const p = new Pix(480, 100);
  const H = (x: number, k: number) => Math.sin((x / 480) * Math.PI * 2 * k);
  for (let x = 0; x < 480; x++) {
    const m = Math.round(42 + H(x, 2) * 18 + H(x + 40, 5) * 8 + H(x, 9) * 3);
    p.vline(x, m, 100 - m, '#9ab5cf');
    const snow = Math.max(0, 52 - m);
    if (snow > 0) p.vline(x, m, Math.min(snow, 4), '#eef5fb');
    const hill = Math.round(70 + H(x + 120, 3) * 9 + H(x, 7) * 3);
    p.vline(x, hill, 100 - hill, '#86ac8e');
  }
  return p;
}

/** Felder, Bäume, Telegrafenmasten (kachelbar, 480 breit) */
function zugMidPix(): Pix {
  const p = new Pix(480, 84);
  const r = rng(8811);
  const H = (x: number, k: number) => Math.sin((x / 480) * Math.PI * 2 * k);
  for (let x = 0; x < 480; x++) {
    const top = Math.round(34 + H(x, 3) * 6 + H(x + 60, 8) * 2);
    p.vline(x, top, 84 - top, '#6fa055');
    p.vline(x, top, 2, '#86b866');
    if (Math.floor(x / 60) % 2 === 0) p.vline(x, top + 10, 84 - top - 10, '#e0c563');
  }
  for (let y = 46; y < 84; y += 5) for (let x = 0; x < 480; x += 2) if (Math.floor(x / 60) % 2 === 0) p.px(x, y, '#c9a947');
  // Bäume (kachelbar: auch um 480 versetzt zeichnen)
  const tree = (x: number, s: number) => {
    for (const dx of [0, -480, 480]) {
      p.rect(x + dx - 1, 30 - 2 * s, 2, 8 + s, C.trunk);
      p.disc(x + dx, 26 - 2 * s, 6 + s, C.leaf);
      p.disc(x + dx - 2, 24 - 2 * s, 3 + s / 2, C.leafLight);
    }
  };
  for (let i = 0; i < 9; i++) tree(Math.floor(r() * 480), Math.floor(r() * 3));
  // Häuschen
  for (const hx of [150, 380]) {
    p.rect(hx, 22, 20, 14, '#f0e2c4').rect(hx - 2, 16, 24, 7, C.roof).rect(hx + 5, 27, 4, 5, '#4a4f5a').rect(hx + 12, 26, 4, 4, '#9ad6f0');
  }
  // Telegrafenmasten mit Leitungen
  for (let x = 40; x < 480 + 40; x += 120) {
    const px = x % 480;
    p.rect(px, 4, 2, 40, '#6b4a2a');
    p.rect(px - 4, 7, 10, 1, '#6b4a2a');
    for (let k = 0; k < 120; k++) {
      const sag = Math.round(Math.sin((k / 120) * Math.PI) * 4);
      p.px((px + k) % 480, 8 + sag, 'rgba(50,40,40,0.55)');
    }
  }
  p.outline('rgba(45,27,18,0.35)');
  return p;
}

/** Gleisbett: Schotter, Schwellen, Schienen (kachelbar, 480 breit) */
function zugTrackPix(): Pix {
  const p = new Pix(480, 270 - ZUG_TRACK_Y);
  const r = rng(9911);
  const h = p.h;
  p.rect(0, 0, 480, h, '#8c8378');
  p.speckle(0, 0, 480, h, '#a39a8e', 1600, r);
  p.speckle(0, 0, 480, h, '#6e675f', 1200, r);
  const rail = ZUG_RAIL_Y - ZUG_TRACK_Y;
  for (let x = 0; x < 480; x += 12) {
    p.rect(x, rail + 2, 8, 4, '#5b4636');
    p.hline(x, rail + 2, 8, '#7a5f48');
  }
  p.rect(0, rail, 480, 2, '#d3d8de');
  p.rect(0, rail + 2, 480, 1, '#6b7078');
  p.rect(0, h - 10, 480, 10, '#6f9a58');
  for (let x = 0; x < 480; x += 3) p.vline(x, h - 11 - (x % 2), 2, '#86b866');
  return p;
}

/** Waggon: Dach = Plattform-Oberkante, Aufbau, Rahmen, Drehgestelle mit Rädern bis auf die Schiene; Puffer ragen über */
export function wackelWagonPix(w: number, h: number, style = 0): Pix {
  const pad = WAGON_PAD;
  const below = ZUG_RAIL_Y - 172 - h; // Rahmen + Räder bis zur Schiene
  const p = new Pix(w + pad * 2, h + below + 1);
  const r = rng(w + style * 31);
  const x0 = pad;
  const body = style === 1 ? '#2f6fb0' : style === 2 ? '#4f7a4a' : '#a0442e';
  if (style === 1) {
    // Containertragwagen: flacher Wagen, Container obendrauf (bündig mit der Plattform)
    p.rect(x0, 0, w, h - 8, body);
    for (let x = x0 + 3; x < x0 + w - 2; x += 4) p.vline(x, 2, h - 12, shade(body, 0.82));
    p.hline(x0, 0, w, shade(body, 1.3));
    p.rect(x0, 0, w, 2, shade(body, 1.15));
    p.rect(x0 + w - 22, 6, 18, h - 18, shade(body, 0.9));
    p.vline(x0 + w - 13, 6, h - 18, shade(body, 0.7));
    for (const yy of [12, 24]) p.rect(x0 + w - 20, yy, 3, 2, '#d8dde3');
    p.rect(x0 + 14, 10, 34, 6, '#f4efe2');
    p.rect(x0 + 16, 12, 30, 2, body);
    p.rect(x0, h - 8, w, 8, '#4a4f5a');
    p.hline(x0, h - 8, w, '#6b7078');
  } else {
    p.rect(x0, 0, w, h, body);
    p.rect(x0, 0, w, 3, shade(body, 1.25));
    p.hline(x0, 3, w, shade(body, 0.75));
    for (let x = x0 + 4; x < x0 + w - 2; x += 8) p.vline(x, 4, h - 8, shade(body, 0.85));
    // Schiebetür
    const dw = 34;
    const dx = x0 + Math.round(w / 2 - dw / 2);
    p.rect(dx, 6, dw, h - 10, shade(body, 0.9));
    p.rect(dx, 6, dw, 2, shade(body, 0.7));
    p.vline(dx + dw / 2, 6, h - 10, shade(body, 0.7));
    p.rect(dx + dw / 2 - 4, h / 2, 2, 5, '#d8dde3').rect(dx + dw / 2 + 2, h / 2, 2, 5, '#d8dde3');
    // Beschriftung
    p.rect(x0 + 8, 10, 22, 2, '#f4efe2').rect(x0 + 8, 14, 14, 2, '#f4efe2');
    p.rect(x0 + w - 30, h - 12, 20, 2, '#f4efe2');
    p.rect(x0, h - 4, w, 4, '#3a3e47');
    p.speckle(x0, 4, w, h - 8, shade(body, 0.8), w / 3, r);
  }
  // Dach-Laufsteg (zeigt, dass man oben stehen kann)
  p.rect(x0 + 2, 0, w - 4, 1, shade(body, 1.4));
  // Rahmen, Puffer, Kupplung
  p.rect(x0 + 2, h, w - 4, 3, '#2b2d33');
  for (const side of [0, 1]) {
    const bx = side ? x0 + w : 0;
    p.rect(bx, h - 7, pad, 4, '#3a3e47');
    p.rect(side ? bx + pad - 1 : bx, h - 8, 1, 6, '#8a9099');
  }
  // Drehgestelle mit Rädern
  for (const cx of [x0 + 22, x0 + w - 22]) {
    p.rect(cx - 14, h + 3, 28, 4, '#33363d');
    for (const wx of [cx - 8, cx + 8]) {
      p.disc(wx, h + below - 5, 5, '#2b2d33');
      p.disc(wx, h + below - 5, 3, '#5c6168');
      p.px(wx, h + below - 5, '#c9cdd2');
    }
  }
  p.outline(C.outline);
  return p;
}

/** Brücke: Breite (Welt-px) und Oberkante des Bilds; Unterkante = `stage.bridgeY` (155) */
export const BRIDGE_W = WACKEL.BRIDGE_HALF * 2 + 8;
export const BRIDGE_TOP = 119;

/**
 * Brücke in Kopfhöhe (rauscht vor den Puppen durch), Seitenansicht quer zum Gleis:
 * 0 = Straßenbrücke (Betonplatte mit Warnstreifen, Geländer, Auto obendrauf), 1 = Signalbrücke (Stahl-Fachwerk mit Signalen)
 */
export function bridgeBeamPix(type: number): Pix {
  const h = 155 - BRIDGE_TOP;
  const w = BRIDGE_W;
  const p = new Pix(w, h);
  if (type === 1) {
    const st = '#5b6573';
    const top = h - 16;
    p.rect(0, top, w, 3, st).rect(0, h - 7, w, 3, st);
    for (let x = 0; x < w; x += 8) {
      for (let i = 0; i < 6; i++) {
        p.px(x + (i * 8) / 6, top + 3 + i, st);
        p.px(x + 8 - (i * 8) / 6, top + 3 + i, st);
      }
      p.vline(x, top, 12, '#717c8b');
    }
    p.hline(0, top, w, '#8e99a8');
    // Signale hängen bis zur Unterkante
    for (const sx of [10, w - 18]) {
      p.rect(sx, h - 9, 8, 9, '#2b2d33');
      p.disc(sx + 4, h - 5, 2, '#ff5a3c');
      p.px(sx + 3, h - 6, '#ffd2a8');
    }
  } else {
    const conc = '#bdb6a8';
    const top = h - 20;
    p.rect(0, top, w, 20, conc);
    p.rect(0, top, w, 3, '#d8d2c4');
    p.hline(0, top + 3, w, '#a59d90');
    p.speckle(0, top + 4, w, 12, '#a9a294', w, rng(41));
    // Warnstreifen an der Unterkante
    for (let x = 0; x < w; x += 8) {
      p.rect(x, h - 5, 4, 5, '#f2c33a');
      p.rect(x + 4, h - 5, 4, 5, '#2d1b12');
    }
    // Geländer und ein Auto, das gerade drüberfährt
    for (let x = 2; x < w; x += 6) p.rect(x, top - 7, 1, 7, '#6b7078');
    p.rect(0, top - 8, w, 2, '#8a9099');
    p.rect(16, top - 8, 20, 6, '#e04a3f').rect(20, top - 12, 11, 5, '#e04a3f').rect(22, top - 11, 7, 3, '#bfe0f0');
    p.disc(20, top - 2, 2, '#2b2d33').disc(31, top - 2, 2, '#2b2d33');
  }
  p.outline(C.outline);
  return p;
}

/** Pfeiler (Beton) bzw. Mast (Stahl) der Brücke – steht hinter dem Zug bis zum Boden */
export function bridgePillarPix(type: number): Pix {
  const w = type === 1 ? 12 : 24;
  const p = new Pix(w, 82);
  if (type === 1) {
    const c = '#4a525e';
    p.rect(1, 0, 2, 82, c).rect(w - 3, 0, 2, 82, c);
    for (let y = 0; y < 82; y += 8) for (let i = 0; i < 8; i++) p.px(3 + (i * (w - 6)) / 8, y + i, '#6b7380');
  } else {
    const c = '#9d9688';
    p.rect(1, 0, w - 2, 82, c);
    p.vline(1, 0, 82, shade(c, 1.2));
    p.vline(w - 2, 0, 82, shade(c, 0.72));
    p.rect(1, 0, w - 2, 4, shade(c, 0.8));
    p.speckle(2, 4, w - 4, 76, shade(c, 0.88), 60, rng(43));
  }
  p.outline(C.outline);
  return p;
}

/** Warnschild „DUCKEN!“ mit Pfeil nach unten und Blinklicht oben (frame 1 = Licht an) */
export function duckSignPix(frame: number): Pix {
  const p = new Pix(30, 44);
  p.rect(14, 22, 2, 22, '#6b7078');
  p.disc(15, 5, 4, frame ? '#ff5a3c' : '#7a2a1f');
  if (frame) p.disc(15, 5, 2, '#ffd2a8');
  p.rect(13, 9, 4, 3, '#33363d');
  // Raute (gelb), Pfeil nach unten
  for (let y = 0; y < 18; y++) {
    const half = y < 9 ? y + 1 : 18 - y;
    p.hline(15 - half, 12 + y, half * 2, '#f2c33a');
  }
  p.rect(14, 15, 2, 7, '#2d1b12');
  p.hline(11, 21, 8, '#2d1b12').hline(12, 22, 6, '#2d1b12').hline(13, 23, 4, '#2d1b12').hline(14, 24, 2, '#2d1b12');
  p.outline(C.outline);
  return p;
}
