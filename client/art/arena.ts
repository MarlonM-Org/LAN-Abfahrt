import { Pix, rng, shade } from './pix';

/**
 * Pixel-Art für die Bomben-Arena (Kacheln 18 × 18): **das Bomben-Werk** – eine alte Fabrikhalle.
 * Riffelblech-Boden, Stahlwände mit Warnstreifen, genietete Stahlpfeiler (fest), Holzkisten, Ölfässer und
 * Kartons (zerstörbar), schwarze Comic-Bomben mit Lunte, Feuer-Explosionen, Pressblöcke im Endspurt und
 * Power-up-Platten (+1 Bombe, Feuer, Turbo-Schuh).
 */
export const WERK = {
  outline: '#121317',
  floor: '#5d636c',
  floorAlt: '#575d66',
  floorDark: '#4a4f57',
  floorLight: '#6c727c',
  hall: '#2a2d33',
  hallDark: '#212328',
  hallLine: '#33373e',
  steel: '#8b929c',
  steelLight: '#aab1ba',
  steelDark: '#646a73',
  steelDarker: '#43474e',
  rivet: '#c3c9d1',
  iron: '#3a3e45',
  ironDark: '#2b2e33',
  hazard: '#f2c230',
  hazardDark: '#1b1c20',
  crate: '#b87a3e',
  crateDark: '#8a5626',
  crateLight: '#d89a58',
  barrel: '#c8382c',
  barrelDark: '#8f241c',
  barrelLight: '#e8604a',
  card: '#c9a26a',
  cardDark: '#a37f4b',
  cardLight: '#dfbd88',
  tape: '#e8dcc0',
  bomb: '#24252b',
  bombLight: '#4b4d57',
  fuse: '#d8c8a0',
  fire1: '#c8301f',
  fire2: '#f0702a',
  fire3: '#ffc23a',
  fire4: '#fff3b8',
  lampRed: '#ff4a32',
  lampGreen: '#5df27a',
};

/** Riffelblech-Boden einer Kachel (Schachbrett leicht abgesetzt, Rauten-Riffel, Nieten an den Ecken) */
export function paintFloorTile(p: Pix, x: number, y: number, alt: boolean, seed: number) {
  const r = rng(seed);
  p.rect(x, y, 18, 18, alt ? WERK.floorAlt : WERK.floor);
  // Riffel: kurze schräge Striche im Raster
  for (let j = 2; j < 17; j += 4) {
    for (let i = (j / 4) % 2 ? 2 : 4; i < 16; i += 4) {
      p.px(x + i, y + j, WERK.floorLight).px(x + i + 1, y + j + 1, WERK.floorDark);
    }
  }
  // Fugen + Nieten
  p.hline(x, y + 17, 18, WERK.floorDark).vline(x + 17, y, 18, WERK.floorDark);
  p.hline(x, y, 18, shade(alt ? WERK.floorAlt : WERK.floor, 1.08));
  if (r() < 0.25) p.px(x + 2 + Math.floor(r() * 14), y + 2 + Math.floor(r() * 14), WERK.floorDark);
  if (r() < 0.12) p.ellipse(x + 4 + r() * 10, y + 5 + r() * 8, 3, 1.6, 'rgba(18,19,23,0.25)'); // Ölfleck
}

/** Stahlwand-Block für den Rand */
export function wallBlock(seed: number): Pix {
  const p = new Pix(18, 18);
  const r = rng(seed);
  p.rect(0, 0, 18, 18, WERK.iron);
  p.rect(0, 0, 18, 2, shade(WERK.iron, 1.25));
  p.rect(0, 15, 18, 3, WERK.ironDark);
  p.vline(0, 0, 18, shade(WERK.iron, 1.15)).vline(17, 0, 18, WERK.ironDark);
  for (const [nx, ny] of [[3, 4], [14, 4], [3, 12], [14, 12]] as const) p.px(nx, ny, WERK.steelDark).px(nx, ny - 1, WERK.steel);
  p.speckle(1, 2, 16, 12, shade(WERK.iron, 0.85), 6, r);
  if (r() < 0.3) p.rect(5 + Math.floor(r() * 6), 7, 3, 1, '#6a4a32'); // Rost
  return p;
}

/** Fester Stahlpfeiler (Ursprung unten mittig, 18 × 24: 6 px „Höhe“ für den 3D-Look) – drei Bauarten */
export function steelPillar(kind: number): Pix {
  const p = new Pix(18, 24);
  // Vorderseite
  p.rect(0, 12, 18, 12, WERK.steelDarker);
  p.rect(0, 12, 18, 2, WERK.steelDark);
  // Deckfläche
  p.rect(0, 0, 18, 13, WERK.steel);
  p.overlayOn(() => {
    p.rect(1, 1, 16, 1, WERK.steelLight).vline(1, 1, 11, WERK.steelLight);
    p.rect(1, 11, 16, 1, WERK.steelDark).vline(16, 1, 11, WERK.steelDark);
    if (kind === 0) {
      // genietete Platte mit Kreuzstrebe
      for (let i = 3; i < 15; i++) p.px(i, 2 + ((i - 3) * 8) / 11, WERK.steelDark).px(i, 10 - ((i - 3) * 8) / 11, WERK.steelDark);
      for (const [nx, ny] of [[3, 3], [14, 3], [3, 9], [14, 9]] as const) p.px(nx, ny, WERK.rivet);
    } else if (kind === 1) {
      // Lüftungsgitter
      p.rect(4, 3, 10, 7, WERK.steelDarker);
      for (let j = 4; j < 10; j += 2) p.hline(5, j, 8, WERK.steelDark);
      for (const [nx, ny] of [[2, 2], [15, 2], [2, 10], [15, 10]] as const) p.px(nx, ny, WERK.rivet);
    } else {
      // Maschinenblock mit Warnlampe
      p.rect(3, 3, 12, 7, WERK.steelDark);
      p.rect(4, 4, 10, 5, '#2a3a2e');
      p.px(6, 6, WERK.lampGreen).px(7, 6, WERK.lampGreen).px(10, 6, '#ffd25e').px(12, 6, WERK.lampRed);
    }
    // Warnstreifen unten an der Vorderseite
    for (let i = -6; i < 18; i += 6) {
      for (let k = 0; k < 3; k++) {
        for (let j = 0; j < 3; j++) p.px(i + k + j, 20 + j, WERK.hazard);
      }
    }
    p.rect(0, 23, 18, 1, WERK.hazardDark);
  });
  p.outline(WERK.outline);
  const out = new Pix(20, 27);
  out.rect(2, 24, 18, 3, 'rgba(0,0,0,0.3)');
  out.draw(p, 1, 1);
  return out;
}

/** Holzkiste (zerstörbar) */
export function woodCrate(): Pix {
  const p = new Pix(18, 20);
  p.rect(1, 1, 16, 18, WERK.crate);
  p.overlayOn(() => {
    for (const y of [5, 10, 15]) p.hline(1, y, 16, WERK.crateDark);
    p.rect(1, 1, 16, 2, WERK.crateLight).rect(1, 16, 16, 3, WERK.crateDark);
    // X-Strebe
    for (let i = 0; i < 14; i++) {
      p.px(2 + i, 2 + i, WERK.crateLight).px(3 + i, 2 + i, WERK.crateDark);
      p.px(15 - i, 2 + i, WERK.crateLight).px(14 - i, 2 + i, WERK.crateDark);
    }
    p.rect(1, 1, 2, 18, WERK.crateDark).rect(15, 1, 2, 18, WERK.crateDark);
    for (const [nx, ny] of [[2, 2], [15, 2], [2, 16], [15, 16]] as const) p.px(nx, ny, '#5e4020');
  });
  p.outline(WERK.outline);
  return p;
}

/** Ölfass von schräg oben (zerstörbar – brennt beim Sprengen) */
export function oilBarrel(): Pix {
  const p = new Pix(18, 20);
  p.rect(2, 6, 14, 13, WERK.barrel);
  p.ellipse(9, 6, 7, 4, WERK.barrelLight);
  p.overlayOn(() => {
    p.rect(2, 11, 14, 2, WERK.barrelDark).rect(2, 16, 14, 3, WERK.barrelDark);
    p.vline(4, 8, 10, '#f07a62');
    p.ellipse(9, 6, 5, 2.6, WERK.barrel);
    p.disc(12, 6, 1.2, WERK.barrelDark);
    // Warnsymbol (gelbes Dreieck)
    p.px(9, 13, WERK.hazard).rect(8, 14, 3, 1, WERK.hazard).rect(7, 15, 5, 1, WERK.hazard);
  });
  p.outline(WERK.outline);
  return p;
}

/** Karton mit Klebeband (zerstörbar) */
export function cardboardBox(): Pix {
  const p = new Pix(18, 20);
  p.rect(1, 3, 16, 16, WERK.card);
  p.overlayOn(() => {
    p.rect(1, 3, 16, 7, WERK.cardLight);
    p.hline(1, 10, 16, WERK.cardDark);
    p.rect(1, 16, 16, 3, WERK.cardDark);
    p.rect(8, 3, 2, 8, WERK.tape);
    p.rect(3, 13, 5, 1, WERK.cardDark).rect(3, 14, 3, 1, WERK.cardDark); // „Pfeil oben“-Aufdruck
  });
  p.outline(WERK.outline);
  return p;
}

/** Schwarze Comic-Bombe mit Lunte; `band` = Farbe des Rings um den Hals (Spielerfarbe) */
export function comicBomb(band: string): Pix {
  const p = new Pix(16, 17);
  p.disc(8, 10, 6.2, WERK.bomb);
  p.overlayOn(() => {
    p.disc(6, 8, 3, WERK.bombLight);
    p.disc(6, 8, 1.5, '#6c6f7a');
    p.rect(0, 14, 16, 3, '#16171b');
  });
  // Hals in Spielerfarbe + Lunte
  p.rect(6, 3, 5, 2, band).rect(6, 3, 5, 1, shade(band, 1.3));
  p.px(10, 2, WERK.fuse).px(11, 1, WERK.fuse).px(12, 1, WERK.fuse);
  p.outline(WERK.outline);
  p.px(5, 7, '#ffffff');
  return p;
}

/** Funke an der Lunte (zwei Bilder zum Flackern) */
export function fuseSpark(frame: 0 | 1): Pix {
  const p = new Pix(7, 7);
  if (frame === 0) {
    p.disc(3, 3, 2, WERK.fire2).px(3, 3, WERK.fire4).px(2, 3, WERK.fire3);
    p.px(0, 1, WERK.fire3).px(6, 0, WERK.fire4).px(5, 6, WERK.fire3);
  } else {
    p.disc(3, 3, 1.6, WERK.fire3).px(3, 3, '#ffffff');
    p.px(1, 0, WERK.fire4).px(6, 2, WERK.fire3).px(0, 5, WERK.fire2).px(4, 6, WERK.fire4);
  }
  return p;
}

/** Feuer-Explosion: c = Mitte (Feuerball), h = waagerecht, v = senkrecht */
export function fireBlast(k: 'c' | 'h' | 'v'): Pix {
  const p = new Pix(18, 18);
  const r = rng(k === 'c' ? 3 : k === 'h' ? 5 : 7);
  if (k === 'c') {
    p.disc(9, 9, 8.7, WERK.fire1);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      p.disc(9 + Math.cos(a) * 6, 9 + Math.sin(a) * 6, 2.4, WERK.fire1);
    }
    p.disc(9, 9, 6.6, WERK.fire2);
    p.disc(9, 9, 4.4, WERK.fire3);
    p.disc(9, 8, 2.3, WERK.fire4);
  } else {
    const band = (o: number, w: number, c: string) => (k === 'h' ? p.rect(0, 9 - w / 2 + o, 18, w, c) : p.rect(9 - w / 2 + o, 0, w, 18, c));
    band(0, 14, WERK.fire1);
    band(0, 10, WERK.fire2);
    band(0, 6, WERK.fire3);
    band(-1, 2, WERK.fire4);
    // Flammenzungen am Rand
    for (let i = 0; i < 5; i++) {
      const t = 1 + Math.floor(r() * 16);
      if (k === 'h') p.rect(t, r() < 0.5 ? 1 : 15, 2, 2, WERK.fire1);
      else p.rect(r() < 0.5 ? 1 : 15, t, 2, 2, WERK.fire1);
    }
  }
  for (let i = 0; i < 5; i++) p.px(r() * 18, r() * 18, WERK.fire4);
  return p;
}

/** Rußfleck nach einer Explosion (halbtransparent, blendet aus) */
export function scorch(seed: number): Pix {
  const p = new Pix(18, 18);
  const r = rng(seed);
  p.ellipse(9, 10, 7, 5, 'rgba(18,19,23,0.45)');
  p.ellipse(9, 10, 4, 3, 'rgba(18,19,23,0.35)');
  for (let i = 0; i < 6; i++) p.px(2 + r() * 14, 4 + r() * 11, 'rgba(18,19,23,0.5)');
  return p;
}

/** Pressblock (Endspurt: die Wände rücken zu) – schwerer Stahlklotz mit Warnstreifen */
export function pressBlock(seed: number): Pix {
  // Ganz in Warnstreifen (gelb/schwarz schräg) – liest sich sofort als „Gefahr, hier ist zu“, anders als die grauen Pfeiler
  const p = new Pix(18, 18);
  const r = rng(seed);
  for (let y = 0; y < 18; y++) for (let x = 0; x < 18; x++) p.px(x, y, Math.floor((x + y + seed) / 3) % 2 ? WERK.hazard : WERK.hazardDark);
  p.rect(0, 0, 18, 2, WERK.steelDark).rect(0, 15, 18, 3, WERK.steelDarker);
  p.vline(0, 0, 18, WERK.steelDark).vline(17, 0, 18, WERK.steelDarker);
  p.hline(0, 0, 18, WERK.steelLight);
  p.px(2, 1, WERK.rivet).px(15, 1, WERK.rivet).px(2, 16, WERK.rivet).px(15, 16, WERK.rivet);
  p.speckle(1, 2, 16, 13, 'rgba(18,19,23,0.25)', 5, r);
  p.hline(0, 17, 18, WERK.outline);
  return p;
}

/** Power-up-Platte (Stahlrahmen, farbiges Feld, Symbol): +1 Bombe, Feuer (Reichweite), Turbo-Schuh (Tempo) */
export function itemIcon(t: 'bomb' | 'range' | 'speed'): Pix {
  const p = new Pix(16, 16);
  p.rect(0, 0, 16, 16, WERK.steelDark);
  p.rect(1, 1, 14, 14, WERK.steelLight);
  const bg = t === 'bomb' ? '#f2c230' : t === 'range' ? '#e8502e' : '#3fa0e8';
  p.rect(2, 2, 12, 12, bg);
  p.rect(2, 2, 12, 2, shade(bg, 1.3));
  p.rect(2, 12, 12, 2, shade(bg, 0.78));
  if (t === 'bomb') {
    p.disc(8, 9, 3.6, WERK.bomb).px(7, 8, WERK.bombLight).rect(7, 4, 2, 2, WERK.bomb).px(9, 3, WERK.fire4).px(10, 3, WERK.fire2);
  } else if (t === 'range') {
    // Flamme
    p.disc(8, 10, 3.4, WERK.fire3).rect(7, 5, 3, 4, WERK.fire3).px(8, 4, WERK.fire3).px(9, 3, WERK.fire3);
    p.disc(8, 10.5, 1.8, WERK.fire4).px(8, 8, WERK.fire4);
  } else {
    // Turbo-Schuh mit Blitz
    p.rect(4, 6, 4, 5, '#fdf7ea').rect(4, 10, 8, 2, '#fdf7ea').rect(4, 12, 9, 1, WERK.ironDark);
    p.px(5, 7, '#e8502e').px(6, 8, '#e8502e');
    p.px(11, 4, WERK.fire3).px(10, 5, WERK.fire3).px(10, 6, WERK.fire3).px(11, 6, WERK.fire3).px(10, 7, WERK.fire3);
  }
  p.outline(WERK.outline);
  return p;
}

/** Warnleuchte am Hallenrand (an = leuchtet rot, aus = dunkel) */
export function warnLamp(on: boolean): Pix {
  const p = new Pix(10, 12);
  p.rect(1, 8, 8, 4, WERK.steelDarker).rect(1, 8, 8, 1, WERK.steelDark);
  p.ellipse(5, 5, 3.5, 4, on ? WERK.lampRed : '#6a2a22');
  if (on) p.px(4, 3, '#ffd2c8').px(4, 4, '#ffb0a0');
  p.hline(1, 5, 8, WERK.steelDark);
  p.outline(WERK.outline);
  return p;
}

/**
 * Hintergrund der Halle (Welt 480 × 270) um ein Feld cols × rows ab (ox, oy): Beton mit Fugen, Rohre links/rechts,
 * Warnstreifen ums Feld; das Feld selbst: Riffelblech-Boden und Stahlwände mit Warnstreifen an der Innenkante.
 */
export function paintWerk(p: Pix, ox: number, oy: number, cols: number, rows: number, T: number) {
  const r = rng(731);
  const { w, h } = p;
  p.rect(0, 0, w, h, WERK.hall);
  for (let y = 0; y < h; y += 24) p.hline(0, y, w, WERK.hallLine);
  for (let x = 0; x < w; x += 32) p.vline(x, 0, h, WERK.hallLine);
  p.speckle(0, 0, w, h, WERK.hallDark, 900, r);
  for (let i = 0; i < 8; i++) p.ellipse(r() * w, r() * h, 6 + r() * 8, 2 + r() * 3, 'rgba(10,10,12,0.25)');
  const aw = cols * T;
  const ah = rows * T;
  // Rohre an den Seiten
  for (const px of [ox - 14, ox + aw + 8]) {
    p.rect(px, 0, 6, h, WERK.steelDark).vline(px + 1, 0, h, WERK.steel).vline(px + 5, 0, h, WERK.steelDarker);
    for (let y = 10; y < h; y += 36) p.rect(px - 1, y, 8, 3, WERK.steelDarker).hline(px - 1, y, 8, WERK.steel);
  }
  // Warnstreifen ums Feld
  const bx = ox - 4;
  const by = oy - 4;
  const bw = aw + 8;
  const bh = ah + 8;
  for (let y = by; y < by + bh; y++) {
    for (let x = bx; x < bx + bw; x++) {
      const inFrame = x < bx + 4 || x >= bx + bw - 4 || y < by + 4 || y >= by + bh - 4;
      if (!inFrame) continue;
      const on = Math.floor((x - bx + (y - by)) / 4) % 2 === 0;
      p.px(x, y, on ? WERK.hazard : WERK.hazardDark);
    }
  }
  // Boden
  for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) paintFloorTile(p, ox + x * T, oy + y * T, (x + y) % 2 === 0, x * 131 + y * 17);
  // Stahlwände
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (x === 0 || y === 0 || x === cols - 1 || y === rows - 1) p.draw(wallBlock(x * 31 + y * 7), ox + x * T, oy + y * T);
    }
  }
  // Warnstreifen an der Innenkante der Wand + Schatten auf den Boden
  const ix = ox + T;
  const iy = oy + T;
  const iw = aw - 2 * T;
  const ih = ah - 2 * T;
  for (let x = ix - 2; x < ix + iw + 2; x++) {
    const on = Math.floor(x / 3) % 2 === 0;
    p.rect(x, iy - 2, 1, 2, on ? WERK.hazard : WERK.hazardDark);
    p.rect(x, iy + ih, 1, 2, on ? WERK.hazard : WERK.hazardDark);
  }
  for (let y = iy; y < iy + ih; y++) {
    const on = Math.floor(y / 3) % 2 === 0;
    p.rect(ix - 2, y, 2, 1, on ? WERK.hazard : WERK.hazardDark);
    p.rect(ix + iw, y, 2, 1, on ? WERK.hazard : WERK.hazardDark);
  }
  p.rect(ix, iy, iw, 3, 'rgba(0,0,0,0.22)');
}
