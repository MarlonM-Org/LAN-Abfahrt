import { C } from './palette';
import { Pix, rng, shade } from './pix';
import { paintSky, paintWater } from './ground';
import { PART_DEFS, type ParcoursMap, type ParcoursMapId, type PartType, type Rect, WATER_Y } from '../../shared/parcours';

/**
 * Fallen-Parcours: Teile und Karten in Pixel-Art. Jedes Teil wird ungedreht in Größe (w × h)
 * plus 1 px Kontur gemalt – gedreht wird in Phaser. Die Plattform (und die Planke) sehen auf jeder Karte
 * anders aus (Holzblock, Stahlträger, Steinquader …), alle anderen Teile überall gleich.
 */
export function partPix(type: PartType, map: ParcoursMapId = 'strand'): Pix {
  const d = PART_DEFS[type];
  const pad = type === 'urchin' ? 3 : type === 'bomb' ? 3 : 1;
  const p = new Pix(d.w + pad * 2, d.h + pad * 2);
  const x = pad;
  const y = pad;
  const { w, h } = d;
  switch (type) {
    case 'platform':
      platformSkin(p, x, y, w, h, map);
      break;
    case 'plank':
      plankSkin(p, x, y, w, h, map);
      break;
    case 'spring':
      p.rect(x + 1, y + 3, 2, h - 3, C.stoneDark).rect(x + w - 3, y + 3, 2, h - 3, C.stoneDark);
      p.rect(x, y + 1, w, 3, C.red);
      p.hline(x + 1, y + 1, w - 2, '#ff8a7a');
      for (let i = 3; i < w - 3; i += 2) p.px(x + i, y + 5 + (i % 4 === 1 ? 1 : 0), C.stoneLight);
      break;
    case 'urchin': {
      const cx = x + w / 2;
      const cy = y + h / 2 + 1;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        for (let s = 3; s < 8; s++) p.px(cx + Math.cos(a) * s, cy + Math.sin(a) * s * 0.85, '#3a1f4d');
      }
      p.ellipse(cx, cy, 5, 4, '#5b2d7a');
      p.ellipse(cx - 1.5, cy - 1.5, 2, 1.4, '#9b5fc0');
      p.px(cx - 2, cy - 2, '#d8b4f0');
      break;
    }
    case 'cannon':
      // Holzsockel + eisernes Rohr mit Mündungsring (zeigt nach rechts)
      p.rect(x + 1, y + h - 4, w - 4, 4, C.woodDark);
      p.hline(x + 1, y + h - 4, w - 4, C.wood);
      p.ellipse(x + 6, y + 5, 5.5, 4.5, '#3a3a44');
      p.rect(x + 6, y + 2, w - 6, 6, '#4a4a56');
      p.rect(x + w - 2, y + 1, 2, 8, '#2b2b35');
      p.hline(x + 6, y + 3, w - 8, '#7a7a8c');
      p.vline(x + 9, y + 2, 6, '#2b2b35');
      p.px(x + 4, y + 3, '#9a9ab0');
      p.px(x + 3, y + h - 2, '#a7a39a').px(x + w - 5, y + h - 2, '#a7a39a');
      break;
    case 'fan':
      // Gehäuse links, Flügel rechts (pustet nach rechts)
      p.rect(x, y + 2, 5, h - 4, C.stoneDark);
      p.rect(x + 1, y + 3, 3, h - 6, C.stone);
      p.rect(x + 4, y + h / 2 - 1, 3, 2, C.stoneDark);
      p.ellipse(x + 9, y + h / 2, 3, h / 2 - 0.5, '#bfe6ff');
      p.rect(x + 8, y + 1, 2, 4, C.white).rect(x + 8, y + h - 5, 2, 4, C.white);
      p.disc(x + 9, y + h / 2, 1.5, C.red);
      p.vline(x + w - 1, y, h, 'rgba(255,255,255,0.6)');
      break;
    case 'ice':
      p.rect(x, y, w, h, '#a8e4ff');
      p.hline(x, y, w, C.white).hline(x, y + h - 1, w, '#6fb8e0');
      for (let i = 3; i < w; i += 9) p.px(x + i, y + 2, C.white).px(x + i + 1, y + 3, C.white);
      p.rect(x + w - 6, y + 2, 3, 3, '#d8f4ff');
      break;
    case 'bomb':
      p.disc(x + 8, y + 9, 6.5, '#2b2b35');
      p.disc(x + 6, y + 7, 2, '#5a5a6a');
      p.rect(x + 7, y + 1, 3, 2, C.stoneDark);
      p.px(x + 10, y, C.orange).px(x + 11, y - 1, C.gold).px(x + 12, y, C.gold);
      break;
    case 'mover':
      // Aufblasbare Luftmatratze
      p.rect(x + 1, y, w - 2, h, C.pink);
      p.rect(x, y + 1, w, h - 2, C.pink);
      for (let i = 4; i < w; i += 8) p.rect(x + i, y + 1, 3, h - 2, C.white);
      p.hline(x + 2, y + 1, w - 4, '#ffb3d1');
      p.hline(x + 2, y + h - 1, w - 4, shade(C.pink, 0.7));
      break;
  }
  p.outline(C.outline);
  return p;
}

/** Plattform je Karte: Holzblock, Stahlträger, Steinquader, Metallkiste, morsches Brett */
function platformSkin(p: Pix, x: number, y: number, w: number, h: number, map: ParcoursMapId) {
  switch (map) {
    case 'baustelle':
      ibeam(p, x, y, w, h, '#d9542b');
      break;
    case 'eis':
      p.rect(x, y, w, h, '#6f7f99');
      p.hline(x, y, w, '#f4fbff').hline(x, y + 1, w, '#d6ecfa').hline(x, y + h - 1, w, '#4c5a73');
      for (let i = 10; i < w; i += 11) p.vline(x + i, y + 2, h - 3, '#566580');
      p.px(x + 4, y + 2, '#f4fbff').px(x + w - 6, y + 2, '#f4fbff');
      break;
    case 'dach':
      p.rect(x, y, w, h, '#5d6577');
      p.hline(x, y, w, '#9aa3b5').hline(x, y + h - 1, w, '#3b4150');
      for (let i = 0; i < w; i += 8) p.vline(x + i, y + 1, h - 2, '#4b5262');
      p.rect(x + w / 2 - 3, y + 2, 6, 3, C.gold);
      break;
    case 'spuk':
      p.rect(x, y, w, h, '#5b4636');
      p.hline(x, y, w, '#806450').hline(x, y + h - 1, w, '#382a20');
      for (let i = 5; i < w; i += 9) p.vline(x + i, y + 1, h - 2, '#45352a');
      // Spinnweben-Ecke
      p.px(x, y + 1, '#d8d0e8').px(x + 1, y + 1, '#d8d0e8').px(x, y + 2, '#d8d0e8');
      p.px(x + w - 3, y + 4, '#a89cc0').px(x + w - 6, y + 3, C.outline);
      break;
    default:
      p.rect(x, y, w, h, C.wood);
      p.hline(x, y, w, C.woodLight).hline(x, y + h - 2, w, C.woodDark).hline(x, y + h - 1, w, C.woodDarker);
      for (let i = 6; i < w; i += 10) p.vline(x + i, y + 1, h - 2, C.woodDark);
      p.px(x + 2, y + 3, C.woodDarker).px(x + w - 3, y + 3, C.woodDarker);
  }
}

function plankSkin(p: Pix, x: number, y: number, w: number, h: number, map: ParcoursMapId) {
  const base = map === 'baustelle' ? '#e2b04a' : map === 'eis' ? '#c9a677' : map === 'dach' ? '#8a93a8' : map === 'spuk' ? '#7a5e48' : '#c98d4e';
  p.rect(x, y, w, h, base);
  p.hline(x, y, w, shade(base, 1.2)).hline(x, y + h - 1, w, shade(base, 0.7));
  for (let i = 8; i < w; i += 13) p.px(x + i, y + 1, shade(base, 0.55));
  if (map === 'baustelle') {
    // Gerüstbohle mit Warnecken
    for (let i = 0; i < 6; i += 2) p.px(x + i, y + 1, C.outline).px(x + w - 1 - i, y + 1, C.outline);
  } else {
    const rope = map === 'dach' ? '#c9ced8' : map === 'spuk' ? '#a89cc0' : '#e8d8a8';
    p.rect(x, y - 1, 2, h + 2, rope).rect(x + w - 2, y - 1, 2, h + 2, rope);
  }
}

/** Doppel-T-Träger (waagerecht): Flansche oben/unten, Steg mit Nieten */
function ibeam(p: Pix, x: number, y: number, w: number, h: number, c: string) {
  p.rect(x, y, w, h, shade(c, 0.72));
  p.rect(x, y, w, 2, c).hline(x, y, w, shade(c, 1.25));
  p.rect(x, y + h - 2, w, 2, c).hline(x, y + h - 1, w, shade(c, 0.55));
  for (let i = 4; i < w - 2; i += 7) p.px(x + i, y + Math.floor(h / 2), shade(c, 1.35));
}

/** Eiserne Kanonenkugel */
export function cannonballPix(): Pix {
  const p = new Pix(8, 8);
  p.disc(4, 4, 3, '#33333d');
  p.px(3, 3, '#8a8aa0').px(2, 3, '#55556a').px(3, 2, '#55556a').px(5, 5, '#1e1e26');
  p.outline(C.outline);
  return p;
}

// ---------------------------------------------------------------- Karten-Hintergründe

/** Maler für den Hintergrund einer Karte (Himmel/Kulisse + feste Teile + Start/Ziel + Absturzzone) */
export function paintParcours(map: ParcoursMap): (p: Pix) => void {
  return (p) => {
    switch (map.id) {
      case 'baustelle':
        return paintBaustelle(p, map);
      case 'eis':
        return paintEis(p, map);
      case 'dach':
        return paintDach(p, map);
      case 'spuk':
        return paintSpuk(p, map);
      default:
        return paintStrand(p, map);
    }
  };
}

const solidsOf = (map: ParcoursMap, look: string) => map.solids.filter((s) => s.look === look);

/** Zielflagge (Schachbrett) am Mast, Fuß auf Höhe `groundY` */
function goalFlag(p: Pix, goal: Rect, groundY: number, dark = false) {
  const fx = goal.x + 18;
  p.vline(fx, goal.y + 4, groundY - goal.y - 4, C.outline).vline(fx + 1, goal.y + 4, groundY - goal.y - 4, dark ? '#9aa3b5' : C.stoneLight);
  p.disc(fx + 1, goal.y + 3, 2, C.gold);
  for (let j = 0; j < 14; j++) for (let i = 0; i < 20 - j * 0.6; i++) p.px(fx + 2 + i, goal.y + 6 + j, (Math.floor(i / 4) + Math.floor(j / 4)) % 2 ? C.white : C.outline);
}

/** Abwärts zeigendes Dreieck (Eiszapfen, Zacken) */
function spike(p: Pix, cx: number, y: number, w: number, h: number, c: string) {
  for (let j = 0; j < h; j++) {
    const half = (w / 2) * (1 - j / h);
    p.hline(Math.round(cx - half), y + j, Math.max(1, Math.round(half * 2)), c);
  }
}

// ---------------------------------------------------------------- Strand

/** Himmel, Meer, Strand (Start), Felsen und Steg mit Cocktailbar (Ziel) */
function paintStrand(p: Pix, map: ParcoursMap) {
  const r = rng(808);
  paintSky(p, 0, 0, 480, 200, ['#7ec8f0', '#a8dcf5', '#d2effa', '#ffe9c4']);
  // Sonne + Wolken
  p.disc(300, 70, 18, '#fff1b0').disc(300, 70, 14, '#ffe27a');
  for (const [cx, cy, s] of [[60, 50, 1], [180, 38, 0.8], [390, 56, 1.1], [250, 110, 0.7]] as const) {
    p.ellipse(cx, cy, 16 * s, 5 * s, '#ffffff').ellipse(cx - 8 * s, cy - 3 * s, 8 * s, 5 * s, '#ffffff').ellipse(cx + 7 * s, cy - 2 * s, 7 * s, 4 * s, '#f4fbff');
  }
  // Horizont + ferne Insel
  p.ellipse(150, 200, 40, 9, '#7fb07a').ellipse(150, 198, 26, 6, '#5f9a5a');
  paintWater(p, 0, 196, 480, 74, 811);
  for (let x = 0; x < 480; x++) p.px(x, 196, '#bfe6ff');
  for (const b of map.solids) {
    if (b.look === 'beach') {
      p.rect(b.x, b.y, b.w, 270 - b.y, C.sand);
      p.speckle(b.x, b.y, b.w, 270 - b.y, C.sandDark, 140, r);
      p.speckle(b.x, b.y, b.w, 270 - b.y, C.sandLight, 100, r);
      p.hline(b.x, b.y, b.w, C.sandLight);
      p.vline(b.x + b.w - 1, b.y, 270 - b.y, C.sandDark);
      // Handtuch (Start)
      p.rect(10, b.y - 2, 54, 3, C.red);
      for (let x = 10; x < 64; x += 8) p.rect(x, b.y - 2, 4, 3, C.white);
      // Sonnenschirm
      p.vline(66, b.y - 34, 34, C.woodDark);
      p.ellipse(66, b.y - 34, 15, 5, C.red);
      for (let k = -12; k <= 12; k += 8) p.ellipse(66 + k, b.y - 35, 2.5, 3, C.white);
    } else if (b.look === 'pier') {
      // Steg auf Pfählen
      for (let x = b.x + 4; x < b.x + b.w; x += 14) p.rect(x, b.y + 6, 4, 270 - b.y, C.woodDarker);
      p.rect(b.x, b.y, b.w, 7, C.wood);
      p.hline(b.x, b.y, b.w, C.woodLight).hline(b.x, b.y + 6, b.w, C.woodDarker);
      for (let x = b.x; x < b.x + b.w; x += 9) p.vline(x, b.y + 1, 5, C.woodDark);
    } else {
      // Felsen im Wasser
      p.rect(b.x, b.y, b.w, 270 - b.y, C.stoneDark);
      p.rect(b.x + 2, b.y, b.w - 6, 270 - b.y, C.stone);
      p.rect(b.x + 3, b.y + 1, b.w - 12, 4, C.stoneLight);
      p.speckle(b.x, b.y + 6, b.w, 270 - b.y - 6, '#6b675f', 40, r);
      p.hline(b.x - 1, b.y, b.w + 2, C.leafLight).hline(b.x, b.y + 1, b.w, C.leaf);
      for (let k = 0; k < 4; k++) p.px(b.x + 2 + Math.floor(r() * (b.w - 4)), b.y - 1, C.leafTip);
    }
  }
  // Cocktailbar am Ziel
  const pier = solidsOf(map, 'pier')[0];
  const bx = 404;
  const by = pier.y;
  p.rect(bx, by - 18, 30, 18, C.woodDark);
  p.rect(bx - 2, by - 20, 34, 3, C.woodLight);
  for (let x = bx + 2; x < bx + 30; x += 5) p.vline(x, by - 16, 15, C.woodDarker);
  p.vline(bx + 1, by - 42, 22, C.woodDarker).vline(bx + 28, by - 42, 22, C.woodDarker);
  for (let k = 0; k < 9; k++) p.rect(bx - 4 + k * 4, by - 46 + Math.abs(k - 4), 4, 5, k % 2 ? '#e3c26a' : '#c9a24a');
  goalFlag(p, map.goal, by);
  // Wasserkante vorne (tödlich)
  for (let x = 0; x < 480; x++) {
    const off = Math.round(Math.sin(x / 6) * 1.2);
    p.px(x, WATER_Y + off, C.foam).px(x, WATER_Y + off + 1, C.waterLight);
  }
  p.rect(0, WATER_Y + 3, 480, 270 - WATER_Y - 3, 'rgba(43,107,166,0.55)');
}

// ---------------------------------------------------------------- Baustelle

/** Nachmittag auf der Baustelle: Kran, Stahlträger auf Stützen, Bauwagen (Start), Rohbau mit Richtkranz (Ziel) */
function paintBaustelle(p: Pix, map: ParcoursMap) {
  const r = rng(4242);
  paintSky(p, 0, 0, 480, 270, ['#8fc6ea', '#b9dcf0', '#e6e8de', '#f3d3a6', '#e9b98a']);
  // Wolken + ferne Stadt im Dunst
  for (const [cx, cy, s] of [[90, 46, 1], [250, 34, 0.7], [420, 60, 0.9]] as const) {
    p.ellipse(cx, cy, 18 * s, 5 * s, '#fbfbf6').ellipse(cx - 9 * s, cy - 3 * s, 9 * s, 5 * s, '#fbfbf6').ellipse(cx + 8 * s, cy - 2 * s, 7 * s, 4 * s, '#f1f3ee');
  }
  let x = 0;
  while (x < 480) {
    const bw = 14 + Math.floor(r() * 22);
    const bh = 40 + Math.floor(r() * 60);
    p.rect(x, 230 - bh, bw, bh + 40, '#b7c3cf');
    for (let wy = 236 - bh; wy < 228; wy += 7) for (let wx = x + 3; wx < x + bw - 3; wx += 5) if (r() < 0.6) p.rect(wx, wy, 2, 3, '#a3b0bd');
    x += bw + 2 + Math.floor(r() * 6);
  }
  // Baukran (gelb, Gitter) – sein Haken trägt den hängenden Träger
  const hook = solidsOf(map, 'hook')[0];
  const mastX = 340;
  const jibY = 44;
  for (let y = jibY; y < 270; y++) {
    p.px(mastX, y, '#d9a21f').px(mastX + 9, y, '#d9a21f');
    if (y % 9 === 0) p.hline(mastX, y, 10, '#d9a21f');
    const k = y % 9;
    p.px(mastX + k, y, '#e8b93a');
  }
  p.rect(mastX - 4, jibY - 16, 18, 16, '#e8b93a').rect(mastX - 2, jibY - 13, 8, 7, '#9fd3ff');
  p.hline(mastX - 4, jibY - 16, 18, '#f6d36a');
  for (let i = 100; i < mastX + 70; i++) {
    p.px(i, jibY, '#d9a21f').px(i, jibY + 6, '#d9a21f');
    if (i % 8 === 0) p.vline(i, jibY, 7, '#d9a21f');
    p.px(i, jibY + (i % 8 < 4 ? i % 8 : 8 - (i % 8)) + 1, '#e8b93a');
  }
  p.rect(mastX + 52, jibY + 7, 16, 12, '#8a8f98').hline(mastX + 52, jibY + 7, 16, '#b0b5be');
  p.vline(mastX + 4, jibY - 34, 18, '#d9a21f');
  p.disc(mastX + 4, jibY - 35, 1.5, C.red);
  for (let i = 0; i < 30; i++) {
    p.px(mastX + 4 - i * 8, jibY - 34 + i * 1.1, '#5d5d66');
    p.px(mastX + 4 + i * 2.2, jibY - 34 + i * 1.3, '#5d5d66');
  }
  // Laufkatze + Seil zum Haken
  const hx = hook.x + hook.w / 2;
  p.rect(hx - 5, jibY + 7, 10, 4, '#5d5d66');
  p.vline(hx - 3, jibY + 11, hook.y - jibY - 21, '#3b3b44').vline(hx + 2, jibY + 11, hook.y - jibY - 21, '#3b3b44');
  p.rect(hx - 4, hook.y - 12, 8, 6, '#e8b93a').hline(hx - 4, hook.y - 12, 8, '#f6d36a');
  // Ketten vom Haken zu den Trägerenden
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    p.px(hx + (hook.x + 3 - hx) * t, hook.y - 6 + 6 * t, '#3b3b44').px(hx + (hook.x + hook.w - 4 - hx) * t, hook.y - 6 + 6 * t, '#3b3b44');
  }
  // Gerüst hinter dem Rohbau
  for (let gx = 352; gx < 480; gx += 22) p.vline(gx, 70, 200, '#a9a9a9');
  for (let gy = 90; gy < 270; gy += 26) p.hline(350, gy, 130, '#a9a9a9');
  for (let gy = 90; gy < 250; gy += 26) for (let i = 0; i < 22; i++) p.px(352 + i, gy + i * 1.18, '#bdbdbd');
  // Baugrube unten (tödlich): Erde, Pfützen, Absperrband
  p.rect(0, 238, 480, 32, '#7a5a3a');
  p.speckle(0, 238, 480, 32, '#654a30', 400, r);
  p.speckle(0, 238, 480, 32, '#8e6c48', 300, r);
  for (const [px, pw] of [[96, 26], [262, 34], [400, 20]] as const) p.ellipse(px, 260, pw / 2, 3, '#6f8fa8').ellipse(px - 3, 259, pw / 4, 1, '#a9c6da');
  for (let x2 = 0; x2 < 480; x2++) p.vline(x2, WATER_Y - 1, 3, Math.floor(x2 / 6) % 2 ? C.outline : '#f2c230');
  // Feste Teile
  for (const b of map.solids) {
    if (b.look === 'trailer') {
      // Bauwagen: grüner Kasten mit Fenster und Tür, Räder unten
      const h = 40;
      p.rect(b.x, b.y, b.w, h, '#4f8f5a');
      p.hline(b.x, b.y, b.w, '#7cc088').hline(b.x, b.y + 1, b.w, '#62a46d');
      for (let i = b.x + 3; i < b.x + b.w; i += 6) p.vline(i, b.y + 3, h - 4, '#478051');
      p.rect(b.x + 8, b.y + 9, 16, 10, '#2d1b12').rect(b.x + 9, b.y + 10, 14, 8, '#9fd3ff').hline(b.x + 9, b.y + 10, 14, '#d9f0ff');
      p.rect(b.x + 46, b.y + 8, 14, h - 8, '#3e7348').px(b.x + 57, b.y + 22, C.gold);
      p.rect(b.x, b.y + h, b.w, 270 - b.y - h, '#5a4a3a');
      p.disc(b.x + 16, b.y + h + 3, 5, '#2b2b35').disc(b.x + 16, b.y + h + 3, 2, '#8a8f98');
      p.disc(b.x + 62, b.y + h + 3, 5, '#2b2b35').disc(b.x + 62, b.y + h + 3, 2, '#8a8f98');
      // Schild am Wagen
      p.rect(b.x + 28, b.y + 10, 14, 8, '#f2c230').rect(b.x + 30, b.y + 12, 10, 1, C.outline).rect(b.x + 30, b.y + 15, 7, 1, C.outline);
    } else if (b.look === 'beam' || b.look === 'hook') {
      ibeam(p, b.x, b.y, b.w, b.h, b.look === 'hook' ? '#e07b28' : '#d9542b');
    } else if (b.look === 'column') {
      p.rect(b.x, b.y, b.w, 270 - b.y, '#a8452a');
      p.rect(b.x + 3, b.y, b.w - 6, 270 - b.y, '#c4553a');
      p.vline(b.x + b.w / 2, b.y, 270 - b.y, '#8e3a23');
      for (let y = b.y + 8; y < 250; y += 16) p.hline(b.x, y, b.w, '#8e3a23');
    } else if (b.look === 'shell') {
      // Rohbau: Beton mit Deckenkanten, Fensterlöchern und Bewehrung oben
      p.rect(b.x, b.y, b.w, 270 - b.y, '#b9b4aa');
      p.vline(b.x, b.y, 270 - b.y, '#d2cdc2').vline(b.x + b.w - 1, b.y, 270 - b.y, '#8f8a80');
      p.rect(b.x, b.y, b.w, 4, '#cfcabf').hline(b.x, b.y + 4, b.w, '#8f8a80');
      for (let y = b.y + 30; y < 250; y += 30) p.rect(b.x, y, b.w, 3, '#a39e94');
      for (let y = b.y + 10; y + 14 < 250; y += 30) for (let wx = b.x + 6; wx + 10 < b.x + b.w; wx += 16) p.rect(wx, y, 10, 14, '#4a4640').hline(wx, y, 10, '#36332e');
      p.speckle(b.x, b.y + 5, b.w, 270 - b.y - 5, '#a7a297', 60, r);
      for (const ex of [b.x + 2, b.x + b.w - 3]) p.vline(ex, b.y - 5, 5, '#6b4a3a');
    }
  }
  // Richtkranz am Ziel (Tannengrün mit bunten Bändern) + Flagge
  const top = map.solids.find((s) => s.y === map.goal.y + map.goal.h)!;
  const wx = top.x + 14;
  const wy = map.goal.y + 20;
  p.vline(wx, wy, top.y - wy, C.woodDarker);
  p.ellipse(wx, wy + 8, 9, 3, C.leafDark).ellipse(wx, wy + 6, 7, 2, C.leaf);
  for (let k = -6; k <= 6; k += 3) p.vline(wx + k, wy + 9, 6 + Math.abs(k), [C.red, C.gold, C.blue, C.green, C.pink][(k + 6) / 3]);
  spike(p, wx, wy - 8, 10, 10, C.leaf);
  for (let j = 0; j < 14; j++) p.hline(wx - 6 + Math.floor(j / 3), wy - 8 + j, 1, C.leafDark);
  goalFlag(p, map.goal, top.y);
}

// ---------------------------------------------------------------- Eishöhle

/** Blaue Eishöhle: Iglu (Start), Eisschollen im Eiswasser, Eissäule, Kristalle, Kakao-Stand (Ziel) */
function paintEis(p: Pix, map: ParcoursMap) {
  const r = rng(777);
  paintSky(p, 0, 0, 480, 270, ['#0c1630', '#152a52', '#1f3f73', '#2a5890', '#3670a8']);
  // Höhlenwände: dunkle Felszacken an Decke und Rändern
  for (let x = 0; x < 480; x++) {
    const d = 34 + Math.round(Math.sin(x / 17) * 6 + Math.sin(x / 7.3) * 3 + Math.sin(x / 41) * 8);
    p.vline(x, 0, d, '#0a1326');
    p.px(x, d, '#3d6ea8').px(x, d + 1, '#284d7e');
  }
  for (let y = 40; y < 270; y++) {
    const dl = 8 + Math.round(Math.sin(y / 13) * 4 + Math.sin(y / 5) * 2);
    const dr = 8 + Math.round(Math.sin(y / 11 + 2) * 4 + Math.sin(y / 4.3) * 2);
    p.hline(0, y, dl, '#0a1326').hline(480 - dr, y, dr, '#0a1326');
  }
  // Leuchtende Kristalle im Hintergrund
  for (const [cx, cy, c] of [[60, 90, '#7fe3ff'], [150, 130, '#b98cff'], [236, 100, '#7fe3ff'], [400, 96, '#b98cff'], [330, 132, '#7fe3ff']] as const) {
    p.disc(cx, cy, 10, 'rgba(127,227,255,0.10)').disc(cx, cy, 6, 'rgba(185,140,255,0.12)');
    for (const [dx, h] of [[-3, 9], [0, 14], [3, 8]] as const) {
      for (let j = 0; j < h; j++) p.hline(cx + dx - 1 + Math.floor(j / h), cy + 6 - j, 2, j > h - 3 ? '#ffffff' : c);
    }
  }
  // Kleine Eiszapfen an der Decke (Deko)
  for (let x = 20; x < 470; x += 13 + Math.floor(r() * 12)) spike(p, x, 36 + Math.round(Math.sin(x / 17) * 6), 4 + Math.floor(r() * 3), 6 + Math.floor(r() * 10), r() < 0.5 ? '#a8e4ff' : '#d8f4ff');
  // Eiswasser unten (tödlich)
  for (let j = 0; j < 270 - 240; j++) p.hline(0, 240 + j, 480, j < 3 ? '#5fa8d0' : j < 10 ? '#2c6f98' : '#1d4f75');
  for (let i = 0; i < 260; i++) p.hline(Math.floor(r() * 480), 243 + Math.floor(r() * 27), 2 + Math.floor(r() * 4), r() < 0.5 ? '#3b84b0' : '#7cc4e8');
  for (let x = 0; x < 480; x++) p.px(x, WATER_Y + Math.round(Math.sin(x / 5) * 1.2), '#d8f4ff');
  // Feste Teile
  for (const b of map.solids) {
    if (b.look === 'snow') {
      // Schneebedeckter Fels
      p.rect(b.x, b.y, b.w, 270 - b.y, '#3a4a66');
      p.rect(b.x + 2, b.y + 4, b.w - 4, 270 - b.y, '#46597a');
      p.speckle(b.x, b.y + 6, b.w, 270 - b.y, '#2f3d56', 80, r);
      p.rect(b.x, b.y, b.w, 4, '#f4fbff').hline(b.x, b.y + 4, b.w, '#cfe6f7');
      for (let i = b.x + 2; i < b.x + b.w - 2; i += 5 + Math.floor(r() * 5)) p.vline(i, b.y + 4, 2 + Math.floor(r() * 4), '#e6f4ff');
    } else if (b.look === 'floe') {
      // Eisscholle/Eisberg: oben Schnee, darunter Eis bis ins Wasser
      p.rect(b.x, b.y, b.w, 270 - b.y, '#8fd0f0');
      p.rect(b.x + 3, b.y + 3, b.w - 6, 270 - b.y, '#a8e4ff');
      p.vline(b.x, b.y, 270 - b.y, '#d8f4ff').vline(b.x + b.w - 1, b.y, 270 - b.y, '#5fa8d0');
      p.rect(b.x, b.y, b.w, 3, '#ffffff');
      for (let k = 0; k < 4; k++) {
        const cx = b.x + 6 + Math.floor(r() * (b.w - 12));
        for (let j = 0; j < 8; j++) p.px(cx + (j % 3) - 1, b.y + 6 + j * 2, '#6fb8e0');
      }
      p.rect(b.x, 244, b.w, 270 - 244, 'rgba(29,79,117,0.55)');
    } else if (b.look === 'icepillar') {
      p.rect(b.x, b.y, b.w, 270 - b.y, '#7cc4e8');
      p.rect(b.x + 4, b.y, 5, 270 - b.y, '#c8eeff').rect(b.x + 12, b.y, 2, 270 - b.y, '#a8e4ff');
      p.vline(b.x + b.w - 3, b.y, 270 - b.y, '#4f93bd');
      p.rect(b.x, b.y, b.w, 3, '#ffffff');
      for (let i = 0; i < 4; i++) spike(p, b.x + 5 + i * 10, b.y + 3, 4, 5, '#ffffff');
      p.rect(b.x, 244, b.w, 270 - 244, 'rgba(29,79,117,0.55)');
    } else if (b.look === 'crystal') {
      // Kristallblock: violette Facetten
      p.rect(b.x, b.y, b.w, 270 - b.y, '#5b3f8f');
      for (let i = 0; i < b.w; i += 11) {
        p.rect(b.x + i, b.y + 2, 5, 270 - b.y, '#7a5bb8');
        p.vline(b.x + i + 1, b.y + 2, 270 - b.y, '#a98ae0');
      }
      p.rect(b.x, b.y, b.w, 3, '#d9c6ff').hline(b.x, b.y, b.w, '#ffffff');
      p.rect(b.x, 244, b.w, 270 - 244, 'rgba(29,79,117,0.5)');
    } else if (b.look === 'stalactite') {
      spike(p, b.x + b.w / 2, b.y, b.w, b.h, '#8fd0f0');
      spike(p, b.x + b.w / 2 - 2, b.y, b.w / 2, b.h - 6, '#d8f4ff');
    }
  }
  // Iglu am Start (hinter den Läufern)
  const start = map.solids.find((s) => s.y === map.spawn.y)!;
  p.ellipse(28, start.y, 24, 20, '#e6f4ff');
  for (let j = 0; j < 20; j += 5) p.hline(28 - Math.sqrt(Math.max(0, 1 - (j / 20) ** 2)) * 24, start.y - j, Math.sqrt(Math.max(0, 1 - (j / 20) ** 2)) * 48, '#b8d6ec');
  for (let j = 0; j < 20; j += 5) for (let i = -20 + (j % 10); i < 22; i += 10) p.vline(28 + i, start.y - j - 5, 5, '#c8e0f2');
  p.ellipse(44, start.y - 3, 7, 7, '#1d3352').rect(37, start.y - 3, 14, 3, '#1d3352');
  // Kakao-Stand am Ziel: Holzhütte mit dampfender Tasse
  const top = map.solids.find((s) => s.y === map.goal.y + map.goal.h)!;
  const sx = top.x + 4;
  p.rect(sx, top.y - 18, 22, 18, C.woodDark).rect(sx - 2, top.y - 20, 26, 3, C.woodLight);
  p.rect(sx - 2, top.y - 23, 26, 3, '#f4fbff');
  p.rect(sx + 6, top.y - 34, 10, 9, '#f4fbff').rect(sx + 7, top.y - 33, 8, 7, '#8a4a24');
  p.rect(sx + 16, top.y - 31, 3, 4, '#f4fbff');
  for (let k = 0; k < 3; k++) p.px(sx + 8 + k * 3, top.y - 37 - (k % 2), '#e6f4ff').px(sx + 9 + k * 3, top.y - 39, '#e6f4ff');
  goalFlag(p, map.goal, top.y);
}

// ---------------------------------------------------------------- Dächer bei Nacht

/** Großstadt bei Nacht: Treppenhaus (Start), Dächer mit Lücken, Klimagerät, Hochhaus, Leuchtreklame, Dachparty (Ziel) */
function paintDach(p: Pix, map: ParcoursMap) {
  const r = rng(1313);
  paintSky(p, 0, 0, 480, 270, ['#090c26', '#141a46', '#262a63', '#43306e', '#6a3a6e']);
  for (let i = 0; i < 140; i++) p.px(Math.floor(r() * 480), 26 + Math.floor(r() * 120), r() < 0.2 ? '#ffe9a8' : r() < 0.6 ? '#c8d0ff' : '#ffffff');
  // Mond
  p.disc(84, 62, 13, '#f7f0c8').disc(90, 58, 12, '#1a2050');
  p.disc(84, 62, 16, 'rgba(247,240,200,0.06)');
  // Ferne Skyline mit Fenstern
  const sky = (seed: number, base: number, col: string, win: string, dens: number) => {
    const rr = rng(seed);
    let x = -4;
    while (x < 480) {
      const bw = 16 + Math.floor(rr() * 26);
      const bh = base + Math.floor(rr() * 70);
      p.rect(x, 270 - bh, bw, bh, col);
      if (rr() < 0.3) p.vline(x + Math.floor(bw / 2), 270 - bh - 10, 10, col);
      for (let wy = 274 - bh; wy < 262; wy += 6) for (let wx = x + 3; wx < x + bw - 2; wx += 4) if (rr() < dens) p.rect(wx, wy, 2, 3, rr() < 0.8 ? win : '#9fd3ff');
      x += bw + Math.floor(rr() * 4);
    }
  };
  sky(21, 90, '#1b2048', '#c9a85a', 0.28);
  sky(22, 50, '#141836', '#ffd877', 0.35);
  // Straße weit unten (tödlich): Dunst mit Laternenlicht
  for (let j = 0; j < 22; j++) p.hline(0, 248 + j, 480, j < 2 ? '#6a4a6a' : `rgba(255,170,90,${0.08 + j * 0.012})`);
  for (let x = 12; x < 480; x += 46) p.disc(x, 262, 2, '#ffd877').disc(x, 262, 5, 'rgba(255,216,119,0.18)');
  // Feste Teile
  for (const b of map.solids) {
    if (b.look === 'roof' || b.look === 'tower') {
      const tower = b.look === 'tower';
      const face = tower ? '#2a3d63' : '#3a2f4a';
      p.rect(b.x, b.y, b.w, 270 - b.y, face);
      p.vline(b.x, b.y, 270 - b.y, shade(face, 1.3)).vline(b.x + b.w - 1, b.y, 270 - b.y, shade(face, 0.7));
      // Fenster (manche hell)
      const step = tower ? 7 : 9;
      for (let wy = b.y + 8; wy < 262; wy += step) {
        for (let wx = b.x + 4; wx + 4 < b.x + b.w - 2; wx += tower ? 6 : 9) {
          const lit = r() < (tower ? 0.55 : 0.4);
          p.rect(wx, wy, tower ? 3 : 4, tower ? 4 : 5, lit ? (r() < 0.8 ? '#ffd877' : '#9fd3ff') : shade(face, 0.75));
        }
      }
      // Dachkante (Brüstung)
      p.rect(b.x - 1, b.y, b.w + 2, 3, '#8b8fa3').hline(b.x - 1, b.y, b.w + 2, '#c4c8d8');
      if (tower) {
        p.rect(b.x + b.w / 2 - 6, b.y - 1, 12, 1, '#ffd877');
        p.vline(b.x + b.w - 6, b.y - 14, 14, '#8b8fa3');
        p.disc(b.x + b.w - 6, b.y - 15, 1.5, '#ff4a4a');
      }
    } else if (b.look === 'ac') {
      p.rect(b.x, b.y, b.w, b.h, '#9aa3b5');
      p.hline(b.x, b.y, b.w, '#c4c8d8').hline(b.x, b.y + b.h - 1, b.w, '#5d6577');
      p.disc(b.x + b.w / 2, b.y + b.h / 2, 4, '#5d6577');
      p.hline(b.x + b.w / 2 - 3, b.y + b.h / 2, 7, '#c4c8d8').vline(b.x + b.w / 2, b.y + b.h / 2 - 3, 7, '#c4c8d8');
    } else if (b.look === 'neon') {
      // Leuchtreklame an Drähten: Brett oben (begehbar), Schrift darunter
      p.vline(b.x + 4, 26, b.y - 26, '#5d6577').vline(b.x + b.w - 5, 26, b.y - 26, '#5d6577');
      p.rect(b.x, b.y, b.w, b.h, '#5d6577').hline(b.x, b.y, b.w, '#c4c8d8');
      p.rect(b.x + 2, b.y + b.h, b.w - 4, 13, '#1c1430');
      p.rect(b.x + 1, b.y + b.h, b.w - 2, 1, '#ff5fb0').rect(b.x + 1, b.y + b.h + 12, b.w - 2, 1, '#ff5fb0');
      p.vline(b.x + 1, b.y + b.h, 13, '#ff5fb0').vline(b.x + b.w - 2, b.y + b.h, 13, '#ff5fb0');
      neonWord(p, b.x + 6, b.y + b.h + 3, '#7ff4ff');
    }
  }
  // Treppenhaus am Start (hinter den Läufern)
  const start = map.solids.find((s) => s.y === map.spawn.y)!;
  p.rect(0, start.y - 30, 26, 30, '#4a3f5e').rect(0, start.y - 33, 28, 3, '#8b8fa3');
  p.rect(8, start.y - 22, 11, 22, '#2a2238').rect(9, start.y - 21, 9, 21, '#6a5a3a');
  p.px(16, start.y - 11, C.gold);
  p.disc(13, start.y - 27, 2, '#ffd877').disc(13, start.y - 27, 5, 'rgba(255,216,119,0.2)');
  // Wassertank auf dem zweiten Dach
  const b2 = map.solids.filter((s) => s.look === 'roof')[1];
  if (b2) {
    const tx = b2.x + b2.w - 30;
    p.vline(tx + 2, b2.y - 14, 14, '#5a4a3a').vline(tx + 20, b2.y - 14, 14, '#5a4a3a');
    p.rect(tx, b2.y - 34, 23, 20, '#7a5a3a');
    for (let i = 0; i < 23; i += 4) p.vline(tx + i, b2.y - 34, 20, '#5e4228');
    for (let j = 0; j < 8; j++) p.hline(tx + 11 - j * 1.5, b2.y - 42 + j, j * 3 + 1, '#5e4228');
  }
  // Dachparty am Ziel: Lichterkette, DJ-Pult mit Boxen, Discokugel
  const top = map.solids.find((s) => s.y === map.goal.y + map.goal.h)!;
  p.vline(top.x + 4, top.y - 46, 46, '#8b8fa3');
  for (let i = 0; i <= 36; i++) {
    const lx = top.x + 4 + i;
    const ly = top.y - 46 + Math.round(Math.sin((i / 36) * Math.PI) * 8);
    p.px(lx, ly, '#2a2238');
    if (i % 4 === 0) p.disc(lx, ly + 2, 1.2, ['#ff5fb0', '#7ff4ff', '#ffd877', '#8aff7a'][(i / 4) % 4]);
  }
  p.rect(top.x + 10, top.y - 12, 24, 12, '#2a2238').hline(top.x + 10, top.y - 12, 24, '#5d6577');
  p.rect(top.x + 14, top.y - 15, 6, 3, '#1a1a22').rect(top.x + 24, top.y - 15, 6, 3, '#1a1a22');
  p.disc(top.x + 17, top.y - 14, 1.2, '#ff5fb0').disc(top.x + 27, top.y - 14, 1.2, '#7ff4ff');
  for (const sx of [top.x + 6, top.x + 34]) p.rect(sx, top.y - 16, 6, 16, '#1a1a22').disc(sx + 3, top.y - 11, 2, '#5d6577').disc(sx + 3, top.y - 4, 2.5, '#5d6577');
  p.vline(top.x + 22, top.y - 52, 8, '#8b8fa3');
  p.disc(top.x + 22, top.y - 41, 4, '#c4c8d8');
  for (let k = 0; k < 6; k++) p.px(top.x + 20 + (k % 3) * 2, top.y - 43 + Math.floor(k / 3) * 3, '#ffffff');
  goalFlag(p, map.goal, top.y, true);
}

/** „DISCO“ in 3×5-Pixelbuchstaben */
function neonWord(p: Pix, x: number, y: number, c: string) {
  const glyphs: Record<string, string[]> = {
    D: ['xx.', 'x.x', 'x.x', 'x.x', 'xx.'],
    I: ['xxx', '.x.', '.x.', '.x.', 'xxx'],
    S: ['.xx', 'x..', '.x.', '..x', 'xx.'],
    C: ['.xx', 'x..', 'x..', 'x..', '.xx'],
    O: ['.x.', 'x.x', 'x.x', 'x.x', '.x.'],
  };
  [...'DISCO'].forEach((ch, i) => p.map(x + i * 7, y, glyphs[ch].map((row) => row.replace(/x/g, 'c')), { c }));
}

// ---------------------------------------------------------------- Spukschloss

/** Spukschloss bei Vollmond: Gruft mit Sarg (Start), Truhe, Bücherregal, Kronleuchter, Standuhr, Treppe zum Ausgang (Ziel) */
function paintSpuk(p: Pix, map: ParcoursMap) {
  const r = rng(6666);
  // Steinmauer
  p.rect(0, 0, 480, 270, '#2a1f3d');
  for (let y = 26; y < 250; y += 8) {
    const off = (y / 8) % 2 ? 0 : 10;
    for (let x = -off; x < 480; x += 20) {
      p.rect(x + 1, y + 1, 18, 6, r() < 0.5 ? '#33264a' : '#2f2344');
      p.hline(x + 1, y + 1, 18, '#3c2e55');
    }
  }
  // Deckenbalken
  p.rect(0, 26, 480, 8, '#3a2a20').hline(0, 26, 480, '#5b4636').hline(0, 33, 480, '#22180f');
  for (let x = 30; x < 480; x += 90) {
    p.rect(x, 34, 6, 10, '#3a2a20');
    for (let i = 0; i < 10; i++) p.px(x + 6 + i, 34 + i, '#3a2a20');
  }
  // Spitzbogenfenster mit Vollmond
  const wx = 132;
  const wy = 54;
  p.rect(wx - 2, wy + 10, 54, 72, '#1c1428');
  p.ellipse(wx + 25, wy + 12, 27, 16, '#1c1428');
  p.rect(wx, wy + 12, 50, 68, '#26305a');
  p.ellipse(wx + 25, wy + 12, 25, 14, '#26305a');
  p.disc(wx + 30, wy + 26, 12, '#f7f0c8').disc(wx + 30, wy + 26, 16, 'rgba(247,240,200,0.08)');
  for (let i = 0; i < 14; i++) p.px(wx + 4 + Math.floor(r() * 42), wy + 40 + Math.floor(r() * 36), '#c8d0ff');
  p.vline(wx + 25, wy, 80, '#1c1428').hline(wx, wy + 40, 50, '#1c1428');
  p.rect(wx - 4, wy + 80, 58, 4, '#4a3a5e');
  // Ahnengalerie: Bilderrahmen mit grimmigen Gesichtern
  for (const [fx, fy] of [[272, 60], [384, 52]] as const) {
    p.rect(fx, fy, 26, 32, '#8a6a2a').rect(fx + 2, fy + 2, 22, 28, '#3a2e44');
    p.ellipse(fx + 13, fy + 14, 6, 7, '#b8a890').rect(fx + 6, fy + 21, 14, 9, '#4a2030');
    p.px(fx + 10, fy + 13, '#ff4a4a').px(fx + 16, fy + 13, '#ff4a4a');
    p.hline(fx + 10, fy + 18, 6, '#5a3a3a');
  }
  // Spinnweben in den Ecken
  const web = (cx: number, cy: number, dir: number) => {
    for (let k = 0; k < 5; k++) for (let i = 0; i < 16; i++) p.px(cx + dir * i, cy + Math.floor(i * (k / 4) * 0.9), 'rgba(216,208,232,0.45)');
    for (let ring = 4; ring < 16; ring += 4) for (let i = 0; i <= ring; i++) p.px(cx + dir * i, cy + ring - i, 'rgba(216,208,232,0.35)');
  };
  web(0, 34, 1);
  web(479, 34, -1);
  // Abgrund unten (tödlich): morsche Dielen und violetter Nebel
  p.rect(0, 240, 480, 30, '#140e1e');
  for (let x = 0; x < 480; x += 14 + Math.floor(r() * 10)) {
    const h = 4 + Math.floor(r() * 10);
    p.rect(x, 240 - h + 8, 5, h, '#3a2a20');
    spike(p, x + 2, 240 + 8, 6, 3, '#3a2a20');
  }
  for (let j = 0; j < 20; j++) p.hline(0, 250 + j, 480, `rgba(150,110,190,${0.1 + j * 0.02})`);
  for (let x = 0; x < 480; x++) p.px(x, WATER_Y + Math.round(Math.sin(x / 9) * 1.5), 'rgba(200,170,230,0.7)');
  // Feste Teile
  for (const b of map.solids) {
    if (b.look === 'crypt' || b.look === 'stairs') {
      // Steinquader
      p.rect(b.x, b.y, b.w, 270 - b.y, '#4a4256');
      for (let y = b.y + 4; y < 270; y += 9) {
        const off = ((y - b.y) / 9) % 2 ? 0 : 7;
        for (let x = b.x - off; x < b.x + b.w; x += 14) p.rect(Math.max(b.x, x) + 1, y, Math.min(13, b.x + b.w - x - 1), 8, '#5a5068');
      }
      p.rect(b.x, b.y, b.w, 4, '#7a6f8c').hline(b.x, b.y, b.w, '#9a90ac');
      p.speckle(b.x, b.y + 4, b.w, 270 - b.y, '#3c3548', 50, r);
    } else if (b.look === 'chest') {
      p.rect(b.x, b.y, b.w, 270 - b.y, '#6b4a2e');
      p.rect(b.x, b.y, b.w, 12, '#7a5636').hline(b.x, b.y, b.w, '#9a7048').hline(b.x, b.y + 12, b.w, '#3a2818');
      for (const ex of [b.x + 4, b.x + b.w - 8]) p.rect(ex, b.y, 4, 270 - b.y, '#8a8f98');
      p.rect(b.x + b.w / 2 - 3, b.y + 9, 6, 7, C.gold).px(b.x + b.w / 2, b.y + 12, C.outline);
      for (let y = b.y + 24; y < 250; y += 18) p.hline(b.x, y, b.w, '#4e3420');
    } else if (b.look === 'shelf') {
      p.rect(b.x, b.y, b.w, 270 - b.y, '#4a3020');
      p.rect(b.x, b.y, b.w, 3, '#6a4a30').hline(b.x, b.y, b.w, '#8a6440');
      for (let y = b.y + 3; y < 246; y += 18) {
        p.hline(b.x, y + 16, b.w, '#6a4a30');
        let bx = b.x + 2;
        while (bx < b.x + b.w - 3) {
          const bw = 2 + Math.floor(r() * 3);
          const bh = 9 + Math.floor(r() * 6);
          p.rect(bx, y + 16 - bh, bw, bh, ['#8a2a3a', '#2a5a8a', '#3a7a3a', '#8a6a2a', '#5a3a7a'][Math.floor(r() * 5)]);
          bx += bw + (r() < 0.2 ? 2 : 0);
        }
      }
      p.vline(b.x, b.y, 270 - b.y, '#2e1e14').vline(b.x + b.w - 1, b.y, 270 - b.y, '#2e1e14');
    } else if (b.look === 'chandelier') {
      // Kronleuchter an der Kette: Ring oben begehbar, Kerzen an den Enden
      p.vline(b.x + b.w / 2, 34, b.y - 34, '#8a8f98');
      p.rect(b.x, b.y, b.w, b.h, '#b08a3a').hline(b.x, b.y, b.w, '#e0c070');
      for (let i = 0; i < 6; i++) p.px(b.x + b.w / 2 - 6 + i * 2, b.y + b.h + 1 + (i % 2), '#b08a3a');
      spike(p, b.x + b.w / 2, b.y + b.h, 14, 7, '#b08a3a');
      for (const cx of [b.x + 1, b.x + b.w - 3]) {
        p.rect(cx, b.y - 4, 2, 4, '#f4ead0');
        p.px(cx, b.y - 6, '#ffd25e').px(cx + 1, b.y - 5, '#f0973a');
      }
    } else if (b.look === 'clock') {
      // Standuhr: dunkles Holz, Zifferblatt oben, Pendelfenster
      p.rect(b.x, b.y, b.w, 270 - b.y, '#3e2618');
      p.rect(b.x, b.y, b.w, 4, '#5e3a24').hline(b.x, b.y, b.w, '#7e5434');
      p.disc(b.x + b.w / 2, b.y + 16, 10, '#8a6a2a').disc(b.x + b.w / 2, b.y + 16, 8, '#efe4c4');
      p.vline(b.x + b.w / 2, b.y + 10, 6, C.outline).hline(b.x + b.w / 2, b.y + 16, 5, C.outline);
      for (let k = 0; k < 12; k++) p.px(b.x + b.w / 2 + Math.cos((k / 12) * Math.PI * 2) * 7, b.y + 16 + Math.sin((k / 12) * Math.PI * 2) * 7, C.outline);
      p.rect(b.x + 8, b.y + 32, b.w - 16, 40, '#1c1428').rect(b.x + 9, b.y + 33, b.w - 18, 38, '#2a2040');
      p.vline(b.x + b.w / 2, b.y + 33, 26, '#b08a3a').disc(b.x + b.w / 2, b.y + 60, 4, '#d9b050');
      p.vline(b.x + 2, b.y + 4, 266 - b.y, '#5e3a24').vline(b.x + b.w - 3, b.y + 4, 266 - b.y, '#2a180e');
    }
  }
  // Sarg am Start (hinter den Läufern)
  const start = map.solids.find((s) => s.y === map.spawn.y)!;
  const cx = 6;
  p.map(cx, start.y - 9, ['..xxxxxxxxxxxxxxxxxxxxxx...', '.xxxxxxxxxxxxxxxxxxxxxxxxx.', 'xxxxxxxxxxxxxxxxxxxxxxxxxxxx', 'xxxxxxxxxxxxxxxxxxxxxxxxxxxx', 'xxxxxxxxxxxxxxxxxxxxxxxxxxx.', '.xxxxxxxxxxxxxxxxxxxxxxxxx..', '..xxxxxxxxxxxxxxxxxxxxxxx...', '..xxxxxxxxxxxxxxxxxxxxxxx...', '...xxxxxxxxxxxxxxxxxxxxx....'], { x: '#4a2a1e' });
  p.hline(cx + 2, start.y - 9, 22, '#6e4430');
  p.rect(cx + 8, start.y - 7, 2, 6, '#b08a3a').rect(cx + 6, start.y - 5, 6, 2, '#b08a3a');
  // Ausgang am Ziel: hohe Tür mit Mondlicht
  const top = map.solids.find((s) => s.y === map.goal.y + map.goal.h)!;
  const dx = top.x + 4;
  p.rect(dx, top.y - 40, 20, 40, '#1c1428');
  p.ellipse(dx + 10, top.y - 40, 10, 8, '#1c1428');
  p.rect(dx + 2, top.y - 38, 16, 38, '#c8d0ff');
  p.ellipse(dx + 10, top.y - 38, 8, 6, '#c8d0ff');
  p.rect(dx + 4, top.y - 36, 12, 36, '#eef0ff');
  p.rect(dx - 3, top.y - 50, 26, 5, '#7a6f8c');
  // Treppenstufen in der Front des Podests
  for (let s = 1; s <= 4; s++) p.hline(top.x, top.y + s * 9, top.w - s * 10, '#7a6f8c');
  goalFlag(p, map.goal, top.y, true);
}

/** Absturz-Partikel je Karte (Juice-Vorlage) */
export const FALL_BURST: Record<ParcoursMap['fallFx'], 'splash' | 'smoke' | 'shadow'> = { splash: 'splash', dust: 'smoke', shadow: 'shadow' };
