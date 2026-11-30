import { Pix, rng, shade } from './pix';

/**
 * Bombenentschärfer: Kellerlabor bei Nacht. Graue Betonwand mit Ziegeln und Feuchteflecken, Kupferrohre unter der
 * Decke, eine Neonröhre (das Licht malt die Szene, damit es flackern kann), links ein Metallregal mit Gläsern, Kisten
 * und einer Autobatterie, rechts eine Lochwand mit Werkzeug und ein Sicherungskasten, oben ein vergittertes
 * Kellerfenster. Vorn die Werkbank, auf der die Bombe liegt (Gehäuse + Modul-Platten als eigene Texturen).
 */

const W = 480;
const OUT = '#14171a';

/** Oberkante der Werkbank (die Bombe steht darauf) */
export const TABLE_Y = 214;
/** Bomben-Gehäuse: feste Breite, Höhe nach Modulzahl */
export const CASE = { w: 316, header: 30, pad: 8, modW: 96, modH: 70, gap: 6 };
export const caseRows = (n: number) => (n <= 3 ? 1 : 2);
export const caseH = (n: number) => CASE.header + CASE.pad * 2 + caseRows(n) * CASE.modH + (caseRows(n) - 1) * CASE.gap;
/** Neonröhre (Mitte) */
export const NEON = { x: 240, y: 9, w: 150 };

/** Modul-Positionen (relativ zur linken oberen Ecke des Gehäuses): 3 in einer Reihe, 4 = 2 + 2, 5 = 3 + 2 */
export function moduleSlots(n: number): { x: number; y: number }[] {
  const rows = n <= 3 ? [n] : n === 4 ? [2, 2] : [3, n - 3];
  const out: { x: number; y: number }[] = [];
  rows.forEach((k, r) => {
    const rowW = k * CASE.modW + (k - 1) * CASE.gap;
    const x0 = Math.round((CASE.w - rowW) / 2);
    for (let i = 0; i < k; i++) out.push({ x: x0 + i * (CASE.modW + CASE.gap), y: CASE.header + CASE.pad + r * (CASE.modH + CASE.gap) });
  });
  return out;
}

// ------------------------------------------------------------------ Raum

export function paintLabor(p: Pix) {
  const r = rng(91);
  // Betonwand mit Ziegelfugen
  p.rect(0, 0, W, TABLE_Y, '#2c3639');
  for (let y = 14; y < TABLE_Y; y += 9) {
    p.hline(0, y, W, '#242d30');
    const off = (y / 9) % 2 ? 0 : 11;
    for (let x = off; x < W; x += 22) p.vline(x, y + 1, 8, '#242d30');
    p.hline(0, y + 1, W, '#333e41');
  }
  p.speckle(0, 14, W, TABLE_Y - 14, '#354245', 900, r);
  p.speckle(0, 14, W, TABLE_Y - 14, '#252e31', 700, r);
  // Feuchteflecken
  for (const [x, y, rx, ry] of [[40, 190, 30, 14], [300, 60, 22, 10], [440, 196, 26, 12], [190, 200, 18, 8]]) {
    p.ellipse(x, y, rx, ry, '#283230');
    p.ellipse(x, y + 2, rx * 0.7, ry * 0.6, '#253029');
  }
  // Decke: Betonbalken + Kupferrohre mit Schellen
  p.rect(0, 0, W, 14, '#1d2326');
  p.hline(0, 13, W, '#11161a');
  p.rect(0, 2, W, 3, '#8a5f3a');
  p.hline(0, 2, W, '#b3804f');
  p.rect(0, 7, W, 2, '#6e4c2f');
  for (let x = 18; x < W; x += 64) {
    p.rect(x, 1, 3, 5, '#5c6266');
    p.rect(x + 30, 6, 3, 4, '#5c6266');
  }
  // Kabelkanal an der Wand, Kabel hängt durch
  p.rect(0, 22, 120, 3, '#4a5155');
  for (let x = 120; x < 200; x++) p.px(x, 23 + Math.round(Math.sin(((x - 120) / 80) * Math.PI) * 6), '#1b1b1f');

  // Kellerfenster mit Gitter (Mondlicht)
  const win = { x: 356, y: 24, w: 46, h: 24 };
  p.rect(win.x - 3, win.y - 3, win.w + 6, win.h + 6, '#4c5458');
  p.rect(win.x, win.y, win.w, win.h, '#1e3550');
  p.rect(win.x, win.y + win.h - 7, win.w, 7, '#18263a');
  p.speckle(win.x, win.y, win.w, win.h - 8, '#8fb3d9', 6, r);
  p.disc(win.x + 34, win.y + 7, 3, '#e8eed8');
  for (let x = win.x + 6; x < win.x + win.w; x += 8) p.vline(x, win.y, win.h, '#3d4448');
  p.hline(win.x, win.y + 11, win.w, '#3d4448');
  // Lichtfleck vom Fenster auf der Wand
  p.g.globalAlpha = 0.08;
  p.g.fillStyle = '#9fc4ff';
  p.g.beginPath();
  p.g.moveTo(win.x, win.y + win.h);
  p.g.lineTo(win.x + win.w, win.y + win.h);
  p.g.lineTo(win.x + win.w + 30, win.y + win.h + 60);
  p.g.lineTo(win.x + 10, win.y + win.h + 60);
  p.g.fill();
  p.g.globalAlpha = 1;

  paintShelf(p, r);
  paintPegboard(p, r);
  paintFusebox(p);

  // Werkbank
  p.rect(0, TABLE_Y, W, 4, '#9a6c44');
  p.hline(0, TABLE_Y, W, '#b98653');
  p.rect(0, TABLE_Y + 4, W, 3, '#6a4529');
  p.rect(0, TABLE_Y + 7, W, 270 - TABLE_Y - 7, '#3f2a1b');
  for (let x = 0; x < W; x += 120) {
    p.rect(x + 8, TABLE_Y + 14, 104, 40, '#4a3220');
    p.rect(x + 8, TABLE_Y + 14, 104, 1, '#5d4029');
    p.rect(x + 54, TABLE_Y + 30, 12, 3, '#8b8f93');
  }
  p.speckle(0, TABLE_Y, W, 4, '#86603b', 140, r);
  // Kratzer und Brandfleck auf der Platte
  p.hline(30, TABLE_Y + 1, 18, '#7c5534');
  p.hline(420, TABLE_Y + 2, 24, '#7c5534');
  p.ellipse(452, TABLE_Y + 2, 6, 1.5, '#3a2617');
}

function paintShelf(p: Pix, r: () => number) {
  const x0 = 6;
  const x1 = 82;
  p.rect(x0, 30, 3, TABLE_Y - 30, '#5b6267');
  p.rect(x1 - 3, 30, 3, TABLE_Y - 30, '#5b6267');
  for (const y of [62, 112, 162]) {
    p.rect(x0, y, x1 - x0, 3, '#6d757a');
    p.hline(x0, y, x1 - x0, '#8b9499');
    p.hline(x0, y + 3, x1 - x0, '#1c2023');
  }
  // Gläser mit Flüssigkeit (oben)
  const jar = (x: number, y: number, h: number, liquid: string, lvl: number) => {
    p.rect(x, y - h, 9, h, '#3d5655');
    p.rect(x + 1, y - h + 1, 7, h - 1, '#5f8784');
    p.rect(x + 1, y - Math.round(h * lvl), 7, Math.round(h * lvl), liquid);
    p.rect(x, y - h - 2, 9, 2, '#7d6648');
    p.vline(x + 2, y - h + 2, h - 4, '#a6d0c8');
  };
  jar(12, 62, 14, '#5fbf54', 0.6);
  jar(24, 62, 10, '#c9673a', 0.5);
  jar(36, 62, 16, '#7a6fd0', 0.7);
  jar(50, 62, 12, '#d6c34a', 0.4);
  p.rect(63, 50, 12, 12, '#8a6a42');
  p.rect(63, 50, 12, 2, '#a3825a');
  // Kisten (Mitte)
  p.rect(12, 94, 28, 18, '#9a7447');
  p.rect(12, 94, 28, 2, '#b58c5a');
  p.rect(20, 101, 12, 5, '#d9c29a');
  p.rect(44, 100, 18, 12, '#7d8b5c');
  p.rect(44, 100, 18, 2, '#97a672');
  p.rect(64, 98, 12, 14, '#6d4a2c');
  // Kabelrolle (Mitte rechts) und Autobatterie (unten)
  p.disc(60, 150, 10, '#2b2d31');
  p.disc(60, 150, 8, '#c9542e');
  p.disc(60, 150, 3, '#2b2d31');
  for (let a = 0; a < 6; a++) p.px(60 + Math.round(Math.cos(a) * 6), 150 + Math.round(Math.sin(a) * 6), '#e47a50');
  p.rect(12, 142, 30, 20, '#1f2226');
  p.rect(12, 142, 30, 3, '#34383d');
  p.rect(15, 138, 5, 4, '#c43a2a');
  p.rect(34, 138, 5, 4, '#2f3a8a');
  p.rect(16, 150, 22, 6, '#e8c33a');
  // unten: Benzinkanister und Lappen
  p.rect(14, 184, 22, 30, '#b0312a');
  p.rect(14, 184, 22, 3, '#d04a3b');
  p.rect(26, 178, 6, 6, '#8c8f93');
  p.rect(44, 202, 30, 12, '#c4b49a');
  p.speckle(44, 202, 30, 12, '#9f8f75', 30, r);
}

function paintPegboard(p: Pix, r: () => number) {
  const x0 = 404;
  const y0 = 58;
  const w = 70;
  const h = 86;
  p.rect(x0, y0, w, h, '#a5835a');
  p.rect(x0, y0, w, 2, '#c19e70');
  p.rect(x0, y0 + h - 2, w, 2, '#7b5d3c');
  for (let y = y0 + 5; y < y0 + h - 3; y += 6) for (let x = x0 + 4; x < x0 + w - 2; x += 6) p.px(x, y, '#6f5334');
  // Zange
  p.rect(x0 + 8, y0 + 10, 2, 22, '#c43a2a');
  p.rect(x0 + 13, y0 + 10, 2, 22, '#c43a2a');
  p.rect(x0 + 9, y0 + 32, 5, 4, '#8f969c');
  p.rect(x0 + 10, y0 + 36, 3, 8, '#b4bbc1');
  // Schraubendreher
  for (const [dx, c] of [[24, '#e0b62f'], [31, '#3f86e8'], [38, '#4cbf4f']] as const) {
    p.rect(x0 + dx, y0 + 10, 4, 12, c);
    p.rect(x0 + dx + 1, y0 + 22, 2, 14, '#b4bbc1');
  }
  // Hammer
  p.rect(x0 + 50, y0 + 12, 3, 26, '#8a5f3a');
  p.rect(x0 + 45, y0 + 8, 13, 6, '#6c7378');
  // Lötdraht-Spulen + Multimeter
  p.disc(x0 + 14, y0 + 62, 7, '#5a6066');
  p.disc(x0 + 14, y0 + 62, 5, '#b7bcc1');
  p.disc(x0 + 14, y0 + 62, 2, '#5a6066');
  p.rect(x0 + 30, y0 + 50, 26, 30, '#e3b42d');
  p.rect(x0 + 33, y0 + 53, 20, 9, '#9fc98a');
  p.disc(x0 + 43, y0 + 71, 5, '#2b2d31');
  p.px(x0 + 43, y0 + 67, '#e8e8e8');
  p.speckle(x0, y0, w, h, '#b9976a', 40, r);
}

function paintFusebox(p: Pix) {
  const x0 = 414;
  const y0 = 152;
  p.rect(x0, y0, 50, 50, '#6b7378');
  p.rect(x0, y0, 50, 2, '#8a9398');
  p.rect(x0 + 3, y0 + 5, 44, 42, '#545b60');
  for (let i = 0; i < 6; i++) {
    p.rect(x0 + 6 + i * 7, y0 + 10, 5, 12, '#e9e4d6');
    p.rect(x0 + 7 + i * 7, y0 + (i % 3 ? 12 : 17), 3, 3, '#2b2d31');
  }
  // Blitz-Warnschild
  p.rect(x0 + 14, y0 + 28, 22, 16, '#e8b52c');
  p.map(x0 + 21, y0 + 30, ['..##', '.##.', '####', '.##.', '##..', '#...'], { '#': '#1d1d1d' });
  // Kabel zur Decke
  p.vline(x0 + 25, 14, y0 - 14, '#1b1b1f');
  p.vline(x0 + 27, 14, y0 - 14, '#3a2a1a');
}

// ------------------------------------------------------------------ Bombe

/** Gehäuse: olivgrüne Stahlkiste mit Nieten, Warnstreifen im Kopf und Lüftungsschlitzen */
export function bombCase(n: number): Pix {
  const h = caseH(n);
  const p = new Pix(CASE.w, h);
  const body = '#4b5a3a';
  p.rect(0, 0, CASE.w, h, '#2e3824');
  p.rect(2, 2, CASE.w - 4, h - 4, body);
  p.hline(2, 2, CASE.w - 4, '#68784f');
  p.vline(2, 2, h - 4, '#5e6e47');
  p.hline(2, h - 3, CASE.w - 4, '#323d26');
  p.vline(CASE.w - 3, 2, h - 4, '#323d26');
  const r = rng(13 + n);
  p.speckle(4, 4, CASE.w - 8, h - 8, '#55653f', 160, r);
  p.speckle(4, 4, CASE.w - 8, h - 8, '#435234', 120, r);
  // Kopfzeile mit Warnstreifen links und rechts
  p.rect(4, 4, CASE.w - 8, CASE.header - 4, '#3a4630');
  p.hline(4, CASE.header - 1, CASE.w - 8, '#2a3322');
  p.hline(4, CASE.header, CASE.w - 8, '#5f704a');
  // Lüftungsschlitze in den Rändern zwischen den Modulen
  const slots = moduleSlots(n);
  const free = (x: number, y: number) => !slots.some((s) => x >= s.x - 4 && x <= s.x + CASE.modW + 4 && y >= s.y - 4 && y <= s.y + CASE.modH + 4);
  for (let y = CASE.header + 12; y < h - 10; y += 6) {
    for (const x of [8, CASE.w - 30]) if (free(x, y) && free(x + 22, y)) p.rect(x, y, 22, 2, '#2a3322');
  }
  // Nieten
  for (const [x, y] of [[6, 6], [CASE.w - 8, 6], [6, h - 8], [CASE.w - 8, h - 8], [CASE.w / 2, h - 7]]) {
    p.rect(x, y, 3, 3, '#8f9a76');
    p.px(x, y, '#b6c098');
    p.px(x + 2, y + 2, '#3a4630');
  }
  p.outline(OUT);
  return p;
}

/** Drei Stangen Dynamit mit Klebeband – stehen links und rechts am Gehäuse */
export function dynamite(): Pix {
  const p = new Pix(22, 46);
  for (let i = 0; i < 3; i++) {
    const x = 1 + i * 7;
    p.rect(x, 4, 6, 42, '#c8342a');
    p.vline(x + 1, 5, 40, '#e65a46');
    p.vline(x + 5, 4, 42, '#8f2119');
    p.rect(x, 2, 6, 3, '#e9dcc0');
    p.px(x + 2, 1, '#3a2a1a');
    p.px(x + 3, 0, '#3a2a1a');
  }
  // Klebeband
  for (const y of [12, 34]) {
    p.rect(0, y, 22, 5, '#3c3f44');
    p.hline(0, y, 22, '#5a5f66');
  }
  p.outline(OUT);
  return p;
}

/** Leere Modulplatte: dunkles Blech mit Fase und vier Schrauben */
export function modulePlate(): Pix {
  const p = new Pix(CASE.modW, CASE.modH);
  p.rect(0, 0, CASE.modW, CASE.modH, '#15181b');
  p.rect(1, 1, CASE.modW - 2, CASE.modH - 2, '#2b3035');
  p.hline(1, 1, CASE.modW - 2, '#454c53');
  p.vline(1, 1, CASE.modH - 2, '#3b4248');
  p.hline(1, CASE.modH - 2, CASE.modW - 2, '#1d2125');
  p.vline(CASE.modW - 2, 1, CASE.modH - 2, '#1d2125');
  // Titelleiste
  p.rect(3, 3, CASE.modW - 6, 10, '#1f2327');
  for (const [x, y] of [[4, CASE.modH - 5], [CASE.modW - 6, CASE.modH - 5]]) {
    p.rect(x, y, 2, 2, '#7b838b');
    p.px(x, y, '#a7aeb5');
  }
  return p;
}

/** AA-Batterie (Gehäuse-Kopf) */
export function battery(): Pix {
  const p = new Pix(7, 15);
  p.rect(2, 0, 3, 1, '#c9ccd0');
  p.rect(0, 1, 7, 14, '#1d1f22');
  p.rect(1, 2, 5, 12, '#2f6fd8');
  p.rect(1, 2, 5, 4, '#d8d9db');
  p.vline(2, 6, 7, '#5a8ff0');
  return p;
}

/** Neonröhre im Blechgehäuse */
export function neonFixture(w: number): Pix {
  const p = new Pix(w + 8, 9);
  p.rect(0, 0, w + 8, 4, '#4d5458');
  p.hline(0, 0, w + 8, '#6c7479');
  p.rect(2, 4, 3, 3, '#3a4044');
  p.rect(w + 3, 4, 3, 3, '#3a4044');
  p.rect(4, 5, w, 3, '#eafff6');
  p.hline(4, 5, w, '#ffffff');
  return p;
}

/** Werkzeug auf der Werkbank: Seitenschneider, Taschenlampe, Kaffeebecher, Lötkolben */
export function benchProps(): Pix {
  const p = new Pix(480, 16);
  // Seitenschneider (links)
  p.rect(14, 8, 18, 3, '#c43a2a');
  p.rect(14, 12, 18, 3, '#c43a2a');
  p.rect(32, 9, 6, 5, '#8f969c');
  p.rect(38, 10, 6, 2, '#b4bbc1');
  // Taschenlampe
  p.rect(48, 9, 20, 6, '#2b2d31');
  p.rect(68, 8, 5, 8, '#5a6066');
  p.rect(73, 9, 1, 6, '#fff3b0');
  // Kaffeebecher (rechts)
  p.rect(410, 3, 12, 13, '#e9e4d6');
  p.rect(410, 3, 12, 2, '#c9c2b0');
  p.rect(422, 6, 3, 6, '#e9e4d6');
  p.rect(412, 8, 8, 2, '#c43a2a');
  // Lötkolben im Ständer
  p.rect(436, 12, 30, 4, '#5a6066');
  p.rect(440, 6, 22, 4, '#3a6fb8');
  p.rect(462, 7, 10, 2, '#b4bbc1');
  p.outline(OUT);
  return p;
}

/** Fertiges Rauch-/Rußbild über einer explodierten Bombe */
export function scorch(w: number, h: number): Pix {
  const p = new Pix(w, h);
  const r = rng(7);
  for (let i = 0; i < 70; i++) {
    const x = r() * w;
    const y = r() * h;
    p.g.globalAlpha = 0.25 + r() * 0.35;
    p.disc(x, y, 3 + r() * 9, shade('#1a1716', 0.8 + r() * 0.5));
  }
  p.g.globalAlpha = 1;
  return p;
}
