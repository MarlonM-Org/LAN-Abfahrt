import { Pix, rng, shade } from './pix';

/**
 * Herrenhaus bei Gewitternacht – Grundriss-Malerei und Möbel für „Mord im Herrenhaus“ und
 * „Verräter in der Villa“ (Grundriss aus shared/house.ts). Farbwelt Bordeaux / Dunkelgrün / Messing,
 * dunkles Würfelparkett, Teppiche mit Bordüre, Kamin mit Glut, Wintergarten mit Glasdach.
 * Bewegtes (Licht, Glut, Regen, Blitz) baut client/host/house.ts aus den Teilen hier.
 */

export const M = {
  outline: '#1c110c',
  wall: '#3a261c',
  wallHi: '#5a3d2b',
  wallLo: '#21150f',
  outside: '#10141b',
  door: '#7a5a34',
  doorHi: '#a07c48',
  doorLo: '#4e3820',

  parquetA: '#6c4429',
  parquetB: '#5d3922',
  parquetC: '#7a4e30',
  parquetLine: '#3e2516',

  bord: '#7a1f2e',
  bordDark: '#541421',
  bordLight: '#a3384a',
  green: '#264a3b',
  greenDark: '#173127',
  greenLight: '#3c6b55',
  brass: '#c9a04a',
  brassDark: '#8c6a2c',
  brassLight: '#f0d68e',

  woodD: '#4a2c1a',
  wood: '#663d24',
  woodL: '#875634',
  marble: '#d9d2c3',
  marbleD: '#aea492',
  cream: '#e9dcc0',
  glass: '#1d2b42',
  glassHi: '#3c5579',
  iron: '#1f3a30',
  ironHi: '#3b6455',
  flame: '#ffcf5a',
  flameHi: '#fff3c0',
  ember: '#e0582a',

  lawn: '#2c4529',
  lawnD: '#223820',
  lawnL: '#3a5934',
  gravel: '#6b665c',
  gravelD: '#514d45',
  gravelL: '#8a857a',
  puddle: '#25304a',
  puddleHi: '#4d618a',
};

// ------------------------------------------------------------------ Böden

/** Würfelparkett: 8er-Felder mit je vier Stäben, abwechselnd waagerecht/senkrecht */
export function paintParquet(p: Pix, x: number, y: number, w: number, h: number, seed = 1, tone = 0) {
  const r = rng(seed);
  const A = shade(M.parquetA, 1 + tone);
  const B = shade(M.parquetB, 1 + tone);
  const Cc = shade(M.parquetC, 1 + tone);
  const line = M.parquetLine;
  p.clip(x, y, w, h, () => {
    for (let j = 0; j < h; j += 8) {
      for (let i = 0; i < w; i += 8) {
        const horiz = ((i + j) / 8) % 2 === 0;
        for (let k = 0; k < 4; k++) {
          const roll = r();
          const c = roll < 0.4 ? A : roll < 0.8 ? B : Cc;
          if (horiz) p.rect(x + i, y + j + k * 2, 8, 2, c).hline(x + i, y + j + k * 2 + 1, 8, shade(c, 0.88));
          else p.rect(x + i + k * 2, y + j, 2, 8, c).vline(x + i + k * 2 + 1, y + j, 8, shade(c, 0.88));
        }
        p.hline(x + i, y + j + 7, 8, line).vline(x + i + 7, y + j, 8, line);
      }
    }
    // Glanz und Kratzer
    p.speckle(x, y, w, h, shade(M.parquetC, 1.18 + tone), (w * h) / 70, r);
  });
}

/** Fliesen im Schachbrett mit Fugen */
export function paintCheck(p: Pix, x: number, y: number, w: number, h: number, a: string, b: string, grout: string, size = 9, seed = 2) {
  const r = rng(seed);
  p.clip(x, y, w, h, () => {
    p.rect(x, y, w, h, grout);
    for (let j = 0; j < h; j += size) {
      for (let i = 0; i < w; i += size) {
        const c = ((i + j) / size) % 2 === 0 ? a : b;
        p.rect(x + i, y + j, size - 1, size - 1, c);
        p.hline(x + i, y + j, size - 1, shade(c, 1.08));
        if (r() < 0.25) p.px(x + i + 1 + Math.floor(r() * (size - 3)), y + j + 1 + Math.floor(r() * (size - 3)), shade(c, 0.9));
      }
    }
  });
}

/** Bad: cremefarbene Achteck-Fliesen mit kleinen dunkelgrünen Einlegern an den Ecken (ruhig, viktorianisch) */
export function paintOctagonTiles(p: Pix, x: number, y: number, w: number, h: number, base = '#d2c8ad', grout = '#b4aa90', dot = M.green) {
  const S = 9;
  p.clip(x, y, w, h, () => {
    p.rect(x, y, w, h, base);
    for (let j = 0; j <= h + S; j += S) p.hline(x, y + j, w, grout);
    for (let i = 0; i <= w + S; i += S) p.vline(x + i, y, h, grout);
    for (let j = 0; j <= h + S; j += S) {
      for (let i = 0; i <= w + S; i += S) {
        const cx = x + i;
        const cy = y + j;
        p.rect(cx - 1, cy - 1, 3, 3, dot).px(cx, cy - 2, dot).px(cx, cy + 2, dot).px(cx - 2, cy, dot).px(cx + 2, cy, dot);
        p.px(cx - 1, cy - 1, shade(dot, 1.35));
      }
    }
  });
}

/** Wintergarten: Harlekin-Rauten aus Terrakotta und Sandstein, dunkelgrüner Fries mit Messing am Rand */
export function paintConservatoryFloor(p: Pix, x: number, y: number, w: number, h: number) {
  const S = 12;
  const a = '#93603f';
  const b = '#a98a64';
  const grout = '#6e4a32';
  const img = p.g.getImageData(x, y, w, h);
  const set = (i: number, j: number, hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    const k = (j * w + i) * 4;
    img.data[k] = (n >> 16) & 255;
    img.data[k + 1] = (n >> 8) & 255;
    img.data[k + 2] = n & 255;
    img.data[k + 3] = 255;
  };
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const u = (i + j) / S;
      const v = (i - j + 600) / S;
      const fu = u - Math.floor(u);
      const fv = v - Math.floor(v);
      const odd = (Math.floor(u) + Math.floor(v)) % 2 === 0;
      let c = odd ? a : b;
      if (fu < 1 / S || fv < 1 / S) c = grout;
      else if (fu < 2 / S || fv < 2 / S) c = shade(c, 1.08);
      set(i, j, c);
    }
  }
  p.g.putImageData(img, x, y);
  // Fries
  const bw = 4;
  p.rect(x, y, w, bw, M.green).rect(x, y + h - bw, w, bw, M.green).rect(x, y, bw, h, M.green).rect(x + w - bw, y, bw, h, M.green);
  p.hline(x + bw, y + bw, w - 2 * bw, M.greenDark).hline(x + bw, y + h - bw - 1, w - 2 * bw, M.greenDark);
  p.vline(x + bw, y + bw, h - 2 * bw, M.greenDark).vline(x + w - bw - 1, y + bw, h - 2 * bw, M.greenDark);
  for (let i = x + 2; i < x + w - 2; i += 4) p.px(i, y + 1, M.brassDark).px(i, y + h - 2, M.brassDark);
  for (let j = y + 2; j < y + h - 2; j += 4) p.px(x + 1, j, M.brassDark).px(x + w - 2, j, M.brassDark);
}

/** Rechteckiger Teppich mit Bordüre, Eckrosetten, Mittelmedaillon und Fransen */
export function paintRug(p: Pix, cx: number, cy: number, w: number, h: number, field = M.bord, border = M.green, accent = M.brass) {
  const x = Math.round(cx - w / 2);
  const y = Math.round(cy - h / 2);
  // Fransen links/rechts
  for (let j = y + 1; j < y + h - 1; j += 2) p.px(x - 1, j, M.cream).px(x + w, j, M.cream);
  p.rect(x, y, w, h, border);
  p.rect(x + 1, y + 1, w - 2, h - 2, shade(border, 1.15));
  p.rect(x + 2, y + 2, w - 4, h - 4, border);
  // Bordüren-Muster
  for (let i = x + 3; i < x + w - 3; i += 3) p.px(i, y + 3, accent).px(i, y + h - 4, accent);
  for (let j = y + 5; j < y + h - 5; j += 3) p.px(x + 3, j, accent).px(x + w - 4, j, accent);
  p.rect(x + 5, y + 5, w - 10, h - 10, accent);
  p.rect(x + 6, y + 6, w - 12, h - 12, field);
  // Feld: feines Rautenraster
  for (let j = y + 8; j < y + h - 8; j += 4) for (let i = x + 8 + ((j - y) % 8 === 0 ? 2 : 0); i < x + w - 8; i += 4) p.px(i, j, shade(field, 0.78));
  // Medaillon
  const mw = Math.max(6, Math.round(w * 0.22));
  const mh = Math.max(4, Math.round(h * 0.3));
  p.ellipse(cx, cy, mw, mh, accent);
  p.ellipse(cx, cy, mw - 1, mh - 1, border);
  p.ellipse(cx, cy, mw - 3, mh - 2, shade(field, 1.25));
  p.ellipse(cx, cy, Math.max(1, mw - 6), Math.max(1, mh - 4), accent);
  // Eckrosetten
  for (const [ex, ey] of [[x + 9, y + 9], [x + w - 10, y + 9], [x + 9, y + h - 10], [x + w - 10, y + h - 10]]) {
    p.rect(ex - 1, ey - 1, 3, 3, accent).px(ex, ey, field);
  }
}

/** Nasser Rasen bei Nacht */
export function paintNightLawn(p: Pix, x: number, y: number, w: number, h: number, seed = 5) {
  const r = rng(seed);
  p.clip(x, y, w, h, () => {
    p.rect(x, y, w, h, M.lawn);
    for (let i = 0; i < (w * h) / 700; i++) p.ellipse(x + r() * w, y + r() * h, 8 + r() * 14, 5 + r() * 8, r() < 0.5 ? M.lawnD : '#304d2c');
    for (let i = 0; i < (w * h) / 20; i++) {
      const bx = x + Math.floor(r() * w);
      const by = y + Math.floor(r() * h);
      const roll = r();
      p.rect(bx, by, 1, 2, roll < 0.45 ? M.lawnD : roll < 0.85 ? M.lawnL : '#4d7044');
    }
    // nasse Glanzpunkte
    for (let i = 0; i < (w * h) / 260; i++) p.px(x + Math.floor(r() * w), y + Math.floor(r() * h), '#6f8fa0');
  });
}

/** Kiesweg entlang eines Polygonzugs (mit dunklem Rand) */
export function paintGravelPath(p: Pix, pts: { x: number; y: number }[], width: number, seed = 7) {
  const r = rng(seed);
  const m = new Pix(p.w, p.h);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y));
    for (let s = 0; s <= steps; s++) {
      const t = s / Math.max(1, steps);
      m.disc(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, width / 2, M.gravel);
    }
  }
  m.overlayOn(() => {
    m.speckle(0, 0, m.w, m.h, M.gravelD, (m.w * m.h) / 9, r);
    m.speckle(0, 0, m.w, m.h, M.gravelL, (m.w * m.h) / 14, r);
  });
  m.outline('#3b3833');
  p.draw(m, 0, 0);
}

/** Pfütze (flach, im Hintergrund) */
export function paintPuddle(p: Pix, cx: number, cy: number, rx: number, ry: number) {
  p.ellipse(cx, cy, rx + 1, ry + 1, '#3b3833');
  p.ellipse(cx, cy, rx, ry, M.puddle);
  p.hline(Math.round(cx - rx / 2), Math.round(cy - ry / 2), Math.max(2, Math.round(rx * 0.6)), M.puddleHi);
}

/** Fenster in einer Außenwand (waagerecht oder senkrecht), Glas dunkel mit Regentropfen */
export function paintWindow(p: Pix, x: number, y: number, w: number, h: number, seed = 9) {
  const r = rng(seed);
  p.rect(x - 1, y, w + 2, h, M.wallLo);
  p.rect(x, y, w, h, M.glass);
  const horiz = w >= h;
  if (horiz) {
    for (let i = x + 2; i < x + w - 1; i += 5) p.vline(i, y, h, M.brassDark);
    for (let i = 0; i < w / 3; i++) p.px(x + Math.floor(r() * w), y + Math.floor(r() * h), M.glassHi);
  } else {
    for (let j = y + 2; j < y + h - 1; j += 5) p.hline(x, j, w, M.brassDark);
    for (let i = 0; i < h / 3; i++) p.px(x + Math.floor(r() * w), y + Math.floor(r() * h), M.glassHi);
  }
}

// ------------------------------------------------------------------ Möbel (Ursprung unten mittig, Kontur dunkel)

const OUT = M.outline;

/** Bücherregal an der Rückwand */
export function bookshelf(w = 18, h = 26): Pix {
  const p = new Pix(w, h);
  const r = rng(w * 31 + h);
  p.rect(0, 0, w, h, M.woodD);
  p.rect(0, 0, w, 2, M.woodL).hline(0, 2, w, M.wood);
  const books = [M.bord, M.green, M.brass, '#2c3d5c', M.cream, M.bordLight, '#5c4a2a'];
  for (let sy = 3; sy + 6 <= h - 2; sy += 6) {
    let bx = 1;
    while (bx < w - 1) {
      const bw = r() < 0.7 ? 1 : 2;
      const bh = 4 + Math.floor(r() * 2);
      if (r() < 0.12) {
        bx += 1;
        continue;
      }
      const c = books[Math.floor(r() * books.length)];
      p.rect(bx, sy + 5 - bh, Math.min(bw, w - 1 - bx), bh, c);
      p.px(bx, sy + 5 - bh, shade(c, 1.3));
      bx += bw;
    }
    p.hline(0, sy + 5, w, M.wood);
  }
  p.rect(0, h - 2, w, 2, M.wood);
  p.outline(OUT);
  return p;
}

/** Kamin (Marmor, Messinggitter); `frame` wechselt die Glut */
export function fireplace(frame = 0): Pix {
  const w = 30;
  const h = 26;
  const p = new Pix(w, h);
  // Sims
  p.rect(0, 2, w, 3, M.marble).hline(0, 2, w, '#f2ece0').hline(0, 4, w, M.marbleD);
  // Uhr und Kerzen auf dem Sims
  p.rect(13, 0, 4, 2, M.brass).px(14, 0, M.brassLight);
  p.vline(4, 0, 2, M.cream).px(4, -1 + 1, M.flame);
  p.vline(25, 0, 2, M.cream).px(25, 0, M.flame);
  // Einfassung
  p.rect(2, 5, w - 4, h - 5, M.marble);
  p.rect(2, 5, 3, h - 5, M.marbleD).rect(w - 5, 5, 3, h - 5, M.marbleD);
  for (let j = 7; j < h - 1; j += 3) p.px(3, j, '#c7bfae').px(w - 4, j, '#c7bfae');
  // Feueröffnung
  p.rect(6, 9, w - 12, h - 10, '#120a07');
  p.rect(7, 10, w - 14, 2, '#2a1610');
  // Holz + Glut
  p.rect(9, h - 5, w - 18, 2, '#3d2414').rect(10, h - 6, w - 20, 1, '#5a3418');
  const r = rng(frame ? 77 : 33);
  for (let i = 0; i < 10; i++) {
    const ex = 8 + Math.floor(r() * (w - 16));
    const ey = h - 7 - Math.floor(r() * 7);
    p.px(ex, ey, r() < 0.5 ? M.ember : M.flame);
  }
  p.ellipse(w / 2 + (frame ? 1 : -1), h - 8, 4, 3.5, M.ember);
  p.ellipse(w / 2 + (frame ? 1 : -1), h - 7, 2.6, 2.4, M.flame);
  p.ellipse(w / 2 + (frame ? 0 : -1), h - 6, 1.4, 1.4, M.flameHi);
  p.px(w / 2 - 5, h - 9 - frame, M.flame).px(w / 2 + 4, h - 10 + frame, M.ember);
  // Messinggitter
  p.hline(6, h - 2, w - 12, M.brass);
  for (let i = 7; i < w - 6; i += 2) p.vline(i, h - 4, 2, M.brassDark);
  p.outline(OUT);
  return p;
}

/** Ohrensessel von vorn (Samt mit Messingnieten) */
export function wingChair(c = M.bord): Pix {
  const p = new Pix(18, 19);
  const d = shade(c, 0.72);
  const l = shade(c, 1.25);
  // Rückenlehne mit Ohren
  p.rect(3, 0, 12, 10, c).rect(1, 2, 3, 8, d).rect(14, 2, 3, 8, d);
  p.rect(5, 1, 8, 7, l).rect(6, 2, 6, 5, c);
  // Armlehnen (gerollt)
  p.rect(0, 8, 4, 7, d).rect(14, 8, 4, 7, d);
  p.hline(0, 8, 4, c).hline(14, 8, 4, c);
  // Sitzkissen
  p.rect(4, 9, 10, 5, l).hline(4, 13, 10, d);
  // Front + Nieten
  p.rect(1, 14, 16, 2, d);
  for (let i = 2; i < 16; i += 2) p.px(i, 14, M.brass);
  // Füße
  p.rect(2, 16, 2, 2, M.woodD).rect(14, 16, 2, 2, M.woodD);
  p.outline(OUT);
  return p;
}

/** Chesterfield-Sofa von vorn (Leder, geknöpft) */
export function chesterfield(c = '#6e2a1e'): Pix {
  const w = 36;
  const p = new Pix(w, 18);
  const d = shade(c, 0.72);
  const l = shade(c, 1.22);
  p.rect(2, 1, w - 4, 8, c);
  for (let i = 5; i < w - 4; i += 4) p.px(i, 3, d).px(i + 2, 6, d);
  p.hline(2, 1, w - 4, l);
  // Armlehnen
  p.rect(0, 4, 5, 11, d).rect(w - 5, 4, 5, 11, d);
  p.rect(0, 3, 5, 2, c).rect(w - 5, 3, 5, 2, c);
  // Kissen
  p.rect(5, 9, 13, 5, l).rect(18, 9, 13, 5, l);
  p.vline(18, 9, 5, d).hline(5, 13, w - 10, d);
  p.rect(1, 14, w - 2, 2, d);
  p.rect(2, 16, 2, 2, M.woodD).rect(w - 4, 16, 2, 2, M.woodD);
  p.outline(OUT);
  return p;
}

/** Standuhr; `frame` 0/1 = Pendel links/rechts */
export function grandfatherClock(frame = 0): Pix {
  const p = new Pix(12, 32);
  // Krone
  p.rect(1, 0, 10, 3, M.woodD).hline(2, 0, 8, M.woodL).px(5, -0 + 0, M.brass).px(6, 0, M.brass);
  // Kopf mit Zifferblatt
  p.rect(1, 3, 10, 9, M.wood);
  p.disc(6, 7.5, 3.6, M.brass);
  p.disc(6, 7.5, 2.8, M.cream);
  p.vline(6, 5, 3, OUT).hline(6, 7, 2, OUT);
  // Korpus mit Pendelfenster
  p.rect(2, 12, 8, 17, M.wood).vline(2, 12, 17, M.woodL);
  p.rect(4, 14, 4, 11, '#1a120d');
  const px = frame ? 7 : 5;
  p.vline(6, 14, 7, M.brassDark);
  p.disc(px, 22, 1.4, M.brass);
  p.px(px - 1, 21, M.brassLight);
  // Sockel
  p.rect(1, 29, 10, 3, M.woodD).hline(1, 29, 10, M.wood);
  p.outline(OUT);
  return p;
}

/** Kleiner runder Beistelltisch mit Messinglampe */
export function sideTable(): Pix {
  const p = new Pix(12, 18);
  // Lampe
  p.rect(3, 0, 6, 4, '#e6c77a').hline(3, 3, 6, M.brassDark).hline(4, 0, 4, '#f6e3a8');
  p.vline(6, 4, 4, M.brass);
  p.ellipse(6, 9.5, 5.5, 2, M.woodL);
  p.ellipse(6, 9.8, 5, 1.6, M.wood);
  p.vline(6, 11, 5, M.woodD);
  p.rect(3, 16, 7, 1, M.woodD);
  p.outline(OUT);
  return p;
}

/** Himmelbett mit Bordeaux-Vorhängen */
export function canopyBed(): Pix {
  const w = 32;
  const h = 44;
  const p = new Pix(w, h);
  // Pfosten
  p.rect(1, 0, 2, h - 1, M.woodD).rect(w - 3, 0, 2, h - 1, M.woodD);
  // Himmel
  p.rect(0, 0, w, 6, M.bord).hline(0, 0, w, M.bordLight);
  for (let i = 1; i < w; i += 4) p.vline(i, 3, 3, M.bordDark);
  p.hline(0, 5, w, M.brass);
  // seitliche Vorhänge
  p.rect(0, 6, 4, 22, M.bordDark).rect(w - 4, 6, 4, 22, M.bordDark);
  p.vline(1, 6, 22, M.bord).vline(w - 2, 6, 22, M.bord);
  p.rect(0, 16, 4, 2, M.brass).rect(w - 4, 16, 4, 2, M.brass);
  // Kopfteil
  p.rect(4, 6, w - 8, 6, M.wood).hline(4, 6, w - 8, M.woodL);
  // Kissen
  p.rect(6, 10, 9, 5, M.cream).rect(17, 10, 9, 5, M.cream);
  p.hline(6, 14, 9, '#c9bb9a').hline(17, 14, 9, '#c9bb9a');
  // Decke (dunkelgrün mit Messing-Saum)
  p.rect(4, 15, w - 8, h - 19, M.green);
  p.hline(4, 15, w - 8, M.cream).hline(4, 16, w - 8, M.greenLight);
  for (let j = 20; j < h - 5; j += 5) p.hline(5, j, w - 10, M.greenDark);
  p.hline(4, h - 5, w - 8, M.brass);
  // Fußteil
  p.rect(2, h - 4, w - 4, 3, M.wood).hline(2, h - 4, w - 4, M.woodL);
  p.outline(OUT);
  return p;
}

/** Kleiderschrank mit Kranz und zwei Türen */
export function wardrobe(): Pix {
  const p = new Pix(24, 30);
  p.rect(0, 0, 24, 3, M.woodD).hline(1, 0, 22, M.woodL);
  p.rect(1, 3, 22, 24, M.wood);
  p.vline(12, 4, 22, M.woodD);
  p.rect(3, 5, 7, 20, shade(M.wood, 0.9)).rect(14, 5, 7, 20, shade(M.wood, 0.9));
  p.vline(3, 5, 20, M.woodL).vline(14, 5, 20, M.woodL);
  p.px(10, 15, M.brass).px(13, 15, M.brass);
  p.rect(0, 27, 24, 2, M.woodD);
  p.rect(1, 29, 2, 1, M.woodD).rect(21, 29, 2, 1, M.woodD);
  p.outline(OUT);
  return p;
}

/** Nachttisch mit Kerze */
export function nightstand(): Pix {
  const p = new Pix(10, 14);
  p.vline(5, 0, 3, M.cream).px(5, 0, M.flame);
  p.rect(3, 3, 5, 1, M.brass);
  p.rect(0, 4, 10, 8, M.wood).hline(0, 4, 10, M.woodL).hline(1, 8, 8, M.woodD).px(5, 6, M.brass).px(5, 10, M.brass);
  p.rect(1, 12, 2, 2, M.woodD).rect(7, 12, 2, 2, M.woodD);
  p.outline(OUT);
  return p;
}

/** Truhe am Fußende */
export function chest(): Pix {
  const p = new Pix(22, 12);
  p.rect(0, 0, 22, 4, M.woodL).hline(0, 0, 22, shade(M.woodL, 1.2));
  p.rect(0, 4, 22, 7, M.wood);
  p.vline(3, 0, 11, M.brassDark).vline(18, 0, 11, M.brassDark);
  p.rect(10, 4, 2, 3, M.brass);
  p.hline(0, 10, 22, M.woodD);
  p.outline(OUT);
  return p;
}

/** Kommode mit ovalem Spiegel; `basin` = Waschtisch mit Marmorplatte und Becken */
export function mirrorTable(basin: boolean): Pix {
  const p = new Pix(20, 26);
  // Spiegel
  p.ellipse(10, 6.5, 4.6, 6.5, M.brass);
  p.ellipse(10, 6.5, 3.4, 5.3, '#4a6282');
  p.px(8, 4, '#b9cde6').px(9, 3, '#b9cde6').px(8, 5, '#8aa2c2').px(11, 9, '#6f88a8');
  p.px(10, 0, M.brassLight);
  p.vline(10, 11, 3, M.brassDark);
  // Platte
  const top = basin ? M.marble : M.woodL;
  p.rect(0, 13, 20, 3, top).hline(0, 15, 20, basin ? M.marbleD : M.woodD);
  if (basin) {
    p.ellipse(10, 14, 4, 1.4, '#9fb8c4');
    p.px(10, 12, M.brass).px(11, 12, M.brass);
  } else {
    p.px(4, 12, M.bordLight).px(15, 12, M.cream).px(16, 12, M.cream);
  }
  // Korpus
  p.rect(1, 16, 18, 8, M.wood);
  p.hline(2, 19, 16, M.woodD).px(6, 17, M.brass).px(13, 17, M.brass).px(6, 21, M.brass).px(13, 21, M.brass);
  p.rect(1, 24, 2, 2, M.woodD).rect(17, 24, 2, 2, M.woodD);
  p.outline(OUT);
  return p;
}

/** Freistehende Badewanne mit Löwenfüßen */
export function clawTub(): Pix {
  const w = 36;
  const p = new Pix(w, 20);
  p.ellipse(w / 2, 6, w / 2 - 1, 5.5, '#f1ebdd');
  p.ellipse(w / 2, 6, w / 2 - 3, 3.8, '#c9d8dc');
  p.ellipse(w / 2, 6.4, w / 2 - 4, 3, '#7fb0c6');
  p.hline(9, 5, 5, '#d8eef5').hline(20, 7, 4, '#d8eef5');
  // Wannenkörper
  p.rect(2, 7, w - 4, 7, '#e6dfcf');
  p.hline(2, 7, w - 4, '#f7f2e6');
  p.rect(3, 12, w - 6, 3, '#cfc6b2');
  // Armatur
  p.rect(w - 6, 2, 2, 3, M.brass).px(w - 7, 2, M.brassLight);
  // Löwenfüße
  for (const fx of [4, w - 7]) p.rect(fx, 15, 3, 3, M.brass).px(fx, 17, M.brassDark).px(fx + 2, 17, M.brassDark);
  p.outline(OUT);
  return p;
}

/** Paravent (Wandschirm) mit Blumenmuster */
export function screen(): Pix {
  const p = new Pix(24, 24);
  for (let k = 0; k < 3; k++) {
    const x = k * 8;
    const c = k % 2 ? '#efe2c4' : '#e3d3b0';
    p.rect(x, 1, 8, 20, M.woodD);
    p.rect(x + 1, 2, 6, 18, c);
    p.px(x + 3, 6 + k, M.bord).px(x + 4, 7 + k, M.bordLight).px(x + 3, 8 + k, M.green).px(x + 5, 12, M.bord).px(x + 4, 13, M.green);
    p.px(x + 2, 15 - k, M.bordLight).px(x + 3, 16 - k, M.green);
    p.rect(x + 1, 21, 2, 2, M.woodD).rect(x + 5, 21, 2, 2, M.woodD);
  }
  p.outline(OUT);
  return p;
}

/** Gusseiserner Küchenherd mit Messingstange und Kessel */
export function range(): Pix {
  const p = new Pix(26, 24);
  // Rauchrohr
  p.rect(18, 0, 4, 6, '#2a2a30').hline(18, 2, 4, '#45454e');
  // Herdplatte
  p.rect(0, 6, 26, 5, '#34343c').hline(0, 6, 26, '#55555f');
  p.disc(6, 8.5, 2, '#1c1c22').disc(14, 8.5, 2, '#1c1c22');
  // Kessel
  p.ellipse(6, 6, 3.5, 2.6, '#b5652f').px(5, 4, '#e08d4c').px(9, 5, '#b5652f').px(10, 4, '#b5652f');
  // Messingstange
  p.hline(0, 12, 26, M.brass);
  // Ofentüren
  p.rect(0, 13, 26, 9, '#2b2b33');
  p.rect(2, 14, 10, 7, '#3c3c46').rect(14, 14, 10, 7, '#3c3c46');
  p.rect(5, 16, 4, 2, '#e0582a').px(6, 16, '#ffb24a');
  p.px(11, 17, M.brass).px(15, 17, M.brass);
  p.rect(1, 22, 2, 2, '#1c1c22').rect(23, 22, 2, 2, '#1c1c22');
  p.outline(OUT);
  return p;
}

/** Küchenzeile: Holz mit Marmorplatte, Spüle, Kupfertöpfe an der Wand */
export function kitchenCounter(): Pix {
  const w = 44;
  const p = new Pix(w, 24);
  // Topfleiste mit Kupfertöpfen
  p.hline(2, 1, w - 4, M.woodD);
  for (const [x, r] of [[8, 2.6], [16, 2], [30, 3], [38, 2.2]] as const) {
    p.vline(x, 1, 2, '#3a3a40');
    p.disc(x, 4 + r, r, '#b5652f');
    p.px(x - 1, 3 + r, '#e08d4c');
  }
  // Platte
  p.rect(0, 10, w, 4, M.marble).hline(0, 13, w, M.marbleD).hline(0, 10, w, '#f3eee4');
  // Spüle
  p.rect(22, 10, 10, 3, '#9aa7ad').rect(23, 11, 8, 1, '#7d8a90');
  p.vline(27, 7, 3, M.brass).px(28, 7, M.brass);
  // Brett mit Brot
  p.rect(6, 11, 8, 2, M.woodL).ellipse(10, 10.5, 2.5, 1.4, '#c98b46');
  // Schränke
  p.rect(0, 14, w, 9, M.wood);
  for (let x = 1; x < w; x += 11) p.rect(x, 15, 9, 7, shade(M.wood, 0.9)).vline(x, 15, 7, M.woodL).px(x + 7, 18, M.brass);
  p.hline(0, 23, w, M.woodD);
  p.outline(OUT);
  return p;
}

/** Langer Eichentisch mit zwei Stühlen und Kerzenleuchter */
export function longTable(): Pix {
  const w = 36;
  const p = new Pix(w, 24);
  // Stühle dahinter (Lehnen)
  for (const sx of [8, 24]) p.rect(sx, 0, 6, 7, M.woodD).rect(sx + 1, 1, 4, 3, M.wood);
  // Tischplatte
  p.rect(0, 6, w, 9, M.woodL).hline(0, 6, w, shade(M.woodL, 1.2)).hline(0, 14, w, M.wood);
  for (let x = 3; x < w; x += 7) p.hline(x, 9 + (x % 2), 3, shade(M.woodL, 0.9));
  // Leuchter + Brot + Teller
  p.vline(18, 2, 4, M.cream).px(18, 1, M.flame).rect(16, 6, 5, 1, M.brass).px(18, 7, M.brassDark);
  p.ellipse(8, 10, 2.6, 1.4, M.cream).ellipse(28, 10, 2.6, 1.4, M.cream);
  p.ellipse(24, 9, 2.5, 1.5, '#c98b46');
  // Zarge + Beine
  p.rect(0, 15, w, 2, M.wood);
  p.rect(1, 17, 3, 6, M.woodD).rect(w - 4, 17, 3, 6, M.woodD);
  p.outline(OUT);
  return p;
}

/** Küchenbuffet (Anrichte) mit Tellern */
export function dresser(): Pix {
  const p = new Pix(22, 28);
  p.rect(0, 0, 22, 2, M.woodD).hline(1, 0, 20, M.woodL);
  p.rect(1, 2, 20, 11, '#2e1c12');
  for (const y of [7, 12]) p.hline(1, y, 20, M.wood);
  for (let i = 0; i < 4; i++) {
    const c = i % 2 ? '#e9e2d0' : '#c8d6e6';
    p.ellipse(4 + i * 4.6, 4.5, 2, 2, c);
    p.ellipse(4 + i * 4.6, 9.5, 2, 2, i % 2 ? '#c8d6e6' : '#e9e2d0');
    p.px(4 + i * 4.6, 4, '#3f6fa8');
  }
  p.rect(0, 13, 22, 2, M.woodL);
  p.rect(1, 15, 20, 11, M.wood);
  p.vline(11, 15, 11, M.woodD).px(9, 20, M.brass).px(13, 20, M.brass);
  p.rect(1, 26, 2, 2, M.woodD).rect(19, 26, 2, 2, M.woodD);
  p.outline(OUT);
  return p;
}

/** Farn im Kübel */
export function fern(big = true): Pix {
  const w = big ? 20 : 16;
  const h = big ? 22 : 18;
  const p = new Pix(w, h);
  const cx = w / 2;
  const pot = big ? 7 : 6;
  // Kübel (Terrakotta)
  p.rect(cx - pot / 2, h - 7, pot, 6, '#9a4f30').rect(cx - pot / 2 - 1, h - 8, pot + 2, 2, '#b8643e');
  p.hline(cx - pot / 2, h - 2, pot, '#723a22');
  // Wedel: gebogene Linien mit Fiedern
  const fronds: [number, number, number][] = big
    ? [[-1, -1, 9], [1, -1, 9], [-1, -0.3, 9], [1, -0.3, 9], [0, -1, 8], [-0.5, -1, 9], [0.5, -1, 9]]
    : [[-1, -1, 7], [1, -1, 7], [-1, -0.3, 7], [1, -0.3, 7], [0, -1, 6]];
  const by = h - 8;
  for (const [dx, dy, len] of fronds) {
    for (let t = 0; t <= len; t++) {
      const k = t / len;
      const x = cx + dx * t * 0.9;
      const y = by + dy * t * (1 - k * 0.9) + k * k * 4;
      p.px(x, y, k > 0.7 ? '#4f8a3e' : M.greenLight);
      if (t > 1 && t % 2 === 0) p.px(x, y - 1, '#356b33').px(x + (dx >= 0 ? 1 : -1), y + 1, '#5a9a44');
    }
  }
  p.outline(OUT);
  return p;
}

/** Blumenständer (Etagere) mit Orchideen */
export function orchidStand(): Pix {
  const p = new Pix(20, 28);
  // Gestell (Schmiedeeisen)
  p.vline(3, 6, 21, M.iron).vline(16, 6, 21, M.iron);
  for (const y of [9, 17, 25]) p.hline(2, y, 16, M.ironHi);
  // Töpfe + Orchideen
  const pots: [number, number, string][] = [[6, 9, '#f2c6dd'], [13, 9, '#ffffff'], [10, 17, '#d77fb0'], [6, 25, '#ffffff'], [14, 25, '#f2c6dd']];
  for (const [x, y, c] of pots) {
    p.rect(x - 2, y - 3, 4, 3, '#d8d0c0');
    p.vline(x, y - 8, 5, '#4f8a3e');
    p.px(x - 1, y - 4, '#3c6b35').px(x + 1, y - 4, '#3c6b35');
    for (const [ox, oy] of [[-1, -8], [1, -7], [0, -9], [2, -9]]) p.px(x + ox, y + oy, c);
    p.px(x, y - 8, '#c8306a');
  }
  p.outline(OUT);
  return p;
}

/** Schmiedeeiserne Bank (dunkelgrün) */
export function ironBench(): Pix {
  const p = new Pix(28, 17);
  const c = M.iron;
  const hi = M.ironHi;
  // Lehne: Ranken
  p.hline(2, 1, 24, c).hline(2, 7, 24, c);
  for (let x = 3; x < 26; x += 4) {
    p.px(x, 3, hi).px(x + 1, 2, hi).px(x + 2, 3, hi).px(x + 1, 4, hi).px(x + 1, 5, c).px(x + 1, 6, c);
  }
  p.vline(2, 1, 13, c).vline(25, 1, 13, c);
  // Sitz
  p.rect(1, 8, 26, 3, c).hline(1, 8, 26, hi);
  // Beine (geschwungen)
  p.vline(3, 11, 5, c).vline(24, 11, 5, c).px(2, 15, c).px(25, 15, c);
  p.outline(OUT);
  return p;
}

/** Gießkanne aus Messing (Aufgabe im Wintergarten) */
export function wateringCan(): Pix {
  const p = new Pix(14, 10);
  p.rect(3, 3, 7, 6, M.brass).hline(3, 3, 7, M.brassLight).hline(3, 8, 7, M.brassDark);
  p.ellipse(6.5, 2, 3, 1.5, M.brassDark);
  // Ausguss
  for (let i = 0; i < 4; i++) p.px(10 + i, 6 - i, M.brass);
  p.rect(12, 1, 2, 2, M.brassDark);
  p.outline(OUT);
  return p;
}

/** Rosenbusch (dunkel, rote Blüten) */
export function roseBush(seed = 1): Pix {
  const p = new Pix(20, 16);
  const r = rng(seed * 13 + 5);
  p.ellipse(10, 10, 9, 5.5, '#1e3a22');
  p.overlayOn(() => {
    p.ellipse(9, 8, 7, 4, '#2c5230');
    for (let i = 0; i < 14; i++) p.px(2 + Math.floor(r() * 16), 5 + Math.floor(r() * 9), '#3e6b3e');
  });
  for (let i = 0; i < 7; i++) {
    const x = 3 + Math.floor(r() * 14);
    const y = 5 + Math.floor(r() * 7);
    p.rect(x, y, 2, 2, '#b3263d').px(x, y, '#e05a6e');
  }
  p.outline(OUT);
  return p;
}

/** Gartenlaterne auf einem Pfahl */
export function gardenLantern(): Pix {
  const p = new Pix(10, 28);
  p.rect(2, 0, 6, 2, '#26262c').px(4, -0 + 0, '#26262c');
  p.rect(2, 2, 6, 6, '#26262c');
  p.rect(3, 3, 4, 4, '#ffd77a').px(4, 3, '#fff3c0').px(5, 4, '#fff3c0');
  p.hline(1, 8, 8, '#26262c');
  p.vline(4, 9, 17, '#2e2e35').vline(5, 9, 17, '#45454f');
  p.rect(2, 26, 6, 2, '#26262c');
  p.outline(OUT);
  return p;
}

/** Vogeltränke aus Stein (Gartenmitte) */
export function birdBath(): Pix {
  const p = new Pix(16, 16);
  p.ellipse(8, 3.5, 7, 2.8, '#8c877b');
  p.ellipse(8, 3.5, 5.5, 1.8, M.puddle);
  p.hline(5, 3, 3, M.puddleHi);
  p.rect(6, 6, 4, 7, '#7a756a').vline(6, 6, 7, '#9a958a');
  p.rect(4, 13, 8, 3, '#6a665c').hline(4, 13, 8, '#8c877b');
  p.outline(OUT);
  return p;
}

/** Dunkler Laubbaum (Nacht) */
export function nightTree(): Pix {
  const p = new Pix(40, 46);
  p.rect(18, 28, 5, 17, '#3a2418').vline(22, 28, 17, '#25170f');
  p.px(16, 44, '#3a2418').px(24, 44, '#3a2418');
  const blobs: [number, number, number][] = [[20, 18, 13], [10, 22, 8], [30, 22, 8], [13, 11, 8], [27, 11, 8], [20, 7, 8]];
  for (const [x, y, r] of blobs) p.disc(x, y, r, '#17301c');
  p.overlayOn(() => {
    for (const [x, y, r] of blobs) p.disc(x - 1, y - 2, r - 2, '#22432a');
    for (const [x, y, r] of blobs) p.disc(x - 2, y - 3, Math.max(1, r - 5), '#2f5a36');
    const rr = rng(4);
    for (let i = 0; i < 30; i++) p.px(Math.floor(rr() * 40), Math.floor(rr() * 32), rr() < 0.5 ? '#3c6b40' : '#7d9db0');
  });
  p.outline(OUT);
  return p;
}

/** Kronleuchter von oben: Messingring mit Kerzen, Kristallen und Nabe */
export function chandelier(small = false): Pix {
  const s = small ? 13 : 17;
  const p = new Pix(s, s);
  const c = (s - 1) / 2;
  const R = small ? 4 : 6;
  const n = small ? 6 : 8;
  // Ring
  for (let a = 0; a < 64; a++) {
    const ang = (a / 64) * Math.PI * 2;
    p.px(Math.round(c + Math.cos(ang) * R), Math.round(c + Math.sin(ang) * R), M.brassDark);
  }
  // Speichen + Kristalle
  for (let k = 0; k < n; k += 2) {
    const ang = (k / n) * Math.PI * 2;
    for (let t = 2; t < R; t++) p.px(Math.round(c + Math.cos(ang) * t), Math.round(c + Math.sin(ang) * t), M.brassDark);
  }
  for (let k = 0; k < n; k++) {
    const ang = ((k + 0.5) / n) * Math.PI * 2;
    p.px(Math.round(c + Math.cos(ang) * (R - 2)), Math.round(c + Math.sin(ang) * (R - 2)), '#cfe6ff');
  }
  // Nabe
  p.rect(c - 1, c - 1, 3, 3, M.brass).px(c - 1, c - 1, M.brassLight);
  // Kerzen mit Flamme auf dem Ring
  for (let k = 0; k < n; k++) {
    const ang = (k / n) * Math.PI * 2;
    const x = Math.round(c + Math.cos(ang) * R);
    const y = Math.round(c + Math.sin(ang) * R);
    p.px(x, y, M.cream);
    p.px(x + (Math.cos(ang) > 0.3 ? 1 : Math.cos(ang) < -0.3 ? -1 : 0), y + (Math.sin(ang) > 0.3 ? 1 : Math.sin(ang) < -0.3 ? -1 : 0), M.flameHi);
  }
  p.outline('#2a1a10');
  return p;
}

/** Weicher Lichtkreis (weiß, in Stufen gedithert) – die Szene färbt und mischt additiv */
export function lightPool(rx: number, ry: number, steps = 5): Pix {
  const w = Math.ceil(rx * 2) + 2;
  const h = Math.ceil(ry * 2) + 2;
  const p = new Pix(w, h);
  const img = p.g.createImageData(w, h);
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x + 0.5 - w / 2) / rx;
      const dy = (y + 0.5 - h / 2) / ry;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d >= 1) continue;
      const v = (1 - d) * steps;
      const th = (bayer[(y % 4) * 4 + (x % 4)] + 0.5) / 16;
      const lvl = Math.min(steps, Math.floor(v + th * 0.9));
      if (lvl <= 0) continue;
      const i = (y * w + x) * 4;
      img.data[i] = 255;
      img.data[i + 1] = 255;
      img.data[i + 2] = 255;
      img.data[i + 3] = Math.round((lvl / steps) * 255);
    }
  }
  p.g.putImageData(img, 0, 0);
  return p;
}

/** Glasdach von oben: Sprossen + Regentropfen (Ursprung oben links, Raumgröße) */
export function glassRoof(w: number, h: number, seed = 21): Pix {
  const p = new Pix(w, h);
  const r = rng(seed);
  // Tropfen auf dem Glas
  for (let i = 0; i < (w * h) / 55; i++) {
    const x = Math.floor(r() * w);
    const y = Math.floor(r() * h);
    const big = r() < 0.25;
    p.px(x, y, 'rgba(200,220,255,0.55)');
    if (big) p.px(x, y + 1, 'rgba(120,150,200,0.45)').px(x + 1, y, 'rgba(200,220,255,0.35)');
  }
  return p;
}

/** Schatten des Glasdachs auf dem Boden (Mondlicht) – im Hintergrund gemalt */
export function paintRoofShadow(p: Pix, x: number, y: number, w: number, h: number) {
  const step = 25;
  for (let i = x + step; i < x + w - 4; i += step) p.vline(i, y + 4, h - 8, 'rgba(20,40,30,0.18)');
  p.hline(x + 4, y + Math.round(h / 2), w - 8, 'rgba(20,40,30,0.18)');
}

/** Lichtkarte für den Blitz (weiß, additiv): Fensterkegel, Glasdach und draußen */
export function lightningMap(
  W: number,
  H: number,
  windows: { x: number; y: number; w: number; h: number; dir: 'down' | 'up' | 'left' | 'right' }[],
  glassRooms: { x: number; y: number; w: number; h: number }[],
  outside: { x: number; y: number; w: number; h: number }[],
): Pix {
  const p = new Pix(W, H);
  for (const o of outside) p.rect(o.x, o.y, o.w, o.h, 'rgba(255,255,255,0.75)');
  for (const g of glassRooms) {
    p.rect(g.x, g.y, g.w, g.h, 'rgba(255,255,255,0.55)');
    // Sprossen-Schatten
    for (let i = g.x + 25; i < g.x + g.w - 4; i += 25) p.g.clearRect(i, g.y + 4, 2, g.h - 8);
    p.g.clearRect(g.x + 4, g.y + Math.round(g.h / 2), g.w - 8, 2);
  }
  const r = rng(404);
  for (const wd of windows) {
    const len = 34;
    for (let k = 0; k < len; k++) {
      const a = (0.8 * (1 - k / len)).toFixed(2);
      const spread = Math.floor(k * 0.45);
      const col = `rgba(255,255,255,${a})`;
      if (wd.dir === 'down') p.rect(wd.x - spread, wd.y + k, wd.w + spread * 2, 1, col);
      else if (wd.dir === 'up') p.rect(wd.x - spread, wd.y - k, wd.w + spread * 2, 1, col);
      else if (wd.dir === 'right') p.rect(wd.x + k, wd.y - spread, 1, wd.h + spread * 2, col);
      else p.rect(wd.x - k, wd.y - spread, 1, wd.h + spread * 2, col);
    }
    // Fensterkreuz und Schatten der Regentropfen im Lichtfleck
    const vert = wd.dir === 'down' || wd.dir === 'up';
    if (vert) p.g.clearRect(wd.x + Math.floor(wd.w / 2), wd.dir === 'down' ? wd.y + 3 : wd.y - 26, 1, 24);
    else p.g.clearRect(wd.dir === 'right' ? wd.x + 3 : wd.x - 26, wd.y + Math.floor(wd.h / 2), 24, 1);
    for (let k = 0; k < 14; k++) {
      const t = 4 + r() * 22;
      const s = (r() - 0.5) * (wd.w + wd.h + t * 0.6);
      const cx = vert ? wd.x + wd.w / 2 + s : wd.dir === 'right' ? wd.x + t : wd.x - t;
      const cy = vert ? (wd.dir === 'down' ? wd.y + t : wd.y - t) : wd.y + wd.h / 2 + s;
      p.g.clearRect(Math.round(cx), Math.round(cy), 1, 2);
    }
    // Scheibe selbst
    p.rect(wd.x, wd.y, wd.w, wd.h, 'rgba(255,255,255,1)');
  }
  return p;
}
