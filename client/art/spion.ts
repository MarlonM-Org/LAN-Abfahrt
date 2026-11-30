/**
 * Pixel-Art für „Spion unter Gästen“: Maskenball im Schloss. Ballsaal von oben – Schachbrett-Marmor,
 * Kronleuchter mit Lichtkreisen, Buffet-Tafel, Champagnerturm, Tanzfläche mit tanzenden Paaren,
 * Streichquartett, Kamin, Balkontür in den nächtlichen Schlossgarten, Säulen, Vorhänge –
 * und der eine maskierte Ballgast in drei Varianten (Frack, Ballkleid bordeaux, Ballkleid smaragd).
 */
import { C } from './palette';
import { Pix, rng, shade } from './pix';
import { BUFFET, CHAMPAGNE, CLOCK, DANCEFLOOR, DECOR, PODIUM, SPION, TABLES, WALL } from '../../shared/spion';

/** Farbwelt Gold / Bordeaux / Creme */
const B = {
  bord: '#8e1f36',
  bordDark: '#5e1222',
  bordDeep: '#3e0c18',
  bordLight: '#b8364f',
  gold: '#e8b84a',
  goldDark: '#a8741e',
  goldLight: '#ffe39a',
  cream: '#f4e9d2',
  creamDark: '#e0cfaa',
  tileA: '#f2e8d4',
  tileB: '#dbc8a8',
  veinA: '#e3d5ba',
  veinB: '#c9b28f',
  marble: '#eee7d9',
  marbleLight: '#fffaf0',
  marbleShade: '#d0c4ae',
  wall: '#5a1424',
  wallPat: '#6e1d2f',
  night: '#141b3a',
  nightMid: '#1b2650',
  nightLow: '#24316a',
  hedge: '#0e271f',
  hedgeLight: '#1a3f33',
  black: '#26212e',
  blackLight: '#463e54',
  shoe: '#141018',
  skin: '#efbf98',
  eye: '#2b2236',
  white: '#fdf7ea',
  flame: '#ffd25e',
  flameHot: '#fff4c2',
  flameOut: '#f0973a',
  glass: '#e9f2f7',
  bubbly: '#f5d77a',
};
const CONFETTI = ['#ffd25e', '#f07aa8', '#93d3f3', '#86cc55', '#fdf7ea', '#e0503f'];

// ------------------------------------------------------------------ Gäste

export const GUEST_W = 9;
export const GUEST_H = 18;
/** Bild-Indizes: 0 stehen, 1/2 gehen, 3 benutzen, 4 plaudern, 5 voller Konfetti (Fehlwurf) */
export const GF = { STAND: 0, WALK_A: 1, WALK_B: 2, USE: 3, CHAT: 4, WET: 5 } as const;
/** Drei Varianten wie früher die drei Hemdfarben: Frack, Ballkleid bordeaux, Ballkleid smaragd */
export const GUEST_DRESSES = ['#26212e', '#a8263f', '#1d8a6c'];

/** Konfetti auf dem Gast (Fehlwurf) – feste Stellen, damit alle Gäste gleich aussehen */
const CONFETTI_ON: [number, number][] = [[2, 3], [6, 6], [3, 8], [5, 10], [2, 12], [4, 14], [1, 9], [5, 5]];
const CONFETTI_AROUND: [number, number][] = [[0, 2], [8, 4], [0, 8], [8, 11], [7, 1]];

/**
 * Der Ballgast: venezianisch angehauchte Halbmaske (Gold, Flügel, Feder), dazu Frack oder Ballkleid mit
 * langen Handschuhen. Alle sehen (fast) gleich aus – das ist das Spiel. Ursprung beim Zeichnen: unten mittig.
 */
export function guestPix(v: number, frame: number): Pix {
  const p = new Pix(GUEST_W, GUEST_H);
  const variant = ((v % 3) + 3) % 3;
  const frack = variant === 0;
  const dress = GUEST_DRESSES[variant];
  const pal: Record<string, string> = {
    H: '#3b2417', f: B.gold, M: B.white, m: B.gold, e: B.eye, S: B.skin, s: shade(B.skin, 0.85),
    K: B.black, k: B.blackLight, W: B.white, O: B.shoe, G: B.gold,
    D: dress, d: shade(dress, 0.72), L: shade(dress, 1.28),
  };
  const head = ['..HHH.f', '.HHHHHf', 'mMMMMMm', '.MeMeM.', '.SSSSS.', frack ? '..sWs..' : '..sGs..'];
  if (frame === GF.CHAT) head[4] = '.SSeSS.';
  let body: string[];
  let legs: string[];
  if (frack) {
    body = ['.KWWWK.', 'KkWWWkK', 'K.KWK.K', 'S.KKK.S', '.KKKKK.', '.KK.KK.', '.KK.KK.'];
    legs = ['.KK.KK.', '.OO.OO.'];
    if (frame === GF.WALK_A) legs = ['.KK..K.', 'OO...OO'];
    if (frame === GF.WALK_B) legs = ['..K.KK.', '..OOOO.'];
    if (frame === GF.USE) body = ['.KWWWKS', 'KkWWWKK', 'K.KWKK.', 'S.KKK..', ...body.slice(4)];
    if (frame === GF.CHAT) body = [body[0], body[1], 'K.KWK.S', 'S.KKK..', ...body.slice(4)];
  } else {
    body = ['.SDDDS.', 'W.DDD.W', 'W.DLD.W', 'W.DDD.W', '.DDDDD.', '.DDLDD.', 'DDDDDDD'];
    legs = ['DdDDDdD', 'DDDDDDD'];
    if (frame === GF.WALK_A) {
      body[6] = '.DDDDDD';
      legs = ['DDdDDdD', 'DDDDDDO'];
    }
    if (frame === GF.WALK_B) {
      body[6] = 'DDDDDD.';
      legs = ['DdDDdDD', 'ODDDDDD'];
    }
    if (frame === GF.USE) body = ['.SDDDSW', 'W.DDDW.', 'W.DLD..', 'W.DDD..', ...body.slice(4)];
    if (frame === GF.CHAT) body = [body[0], body[1], 'W.DLD.W', 'W.DDD..', ...body.slice(4)];
  }
  p.map(1, 1, [...head, ...body, ...legs], pal);
  const wet = frame === GF.WET;
  if (wet) p.overlayOn(() => CONFETTI_ON.forEach(([x, y], i) => p.px(x, y, CONFETTI[i % CONFETTI.length])));
  p.outline(C.outline);
  if (wet) CONFETTI_AROUND.forEach(([x, y], i) => p.px(x, y, CONFETTI[(i + 2) % CONFETTI.length]));
  return p;
}

/** Was von einem enttarnten Spion bleibt: die Maske auf dem Boden, rundherum Konfetti */
export function droppedMask(): Pix {
  const p = new Pix(18, 8);
  p.map(3, 2, ['mMMMMmMMMMm.', 'MMeeMMMeeMMf', '.mMMm.mMMm..'], { M: B.white, m: B.gold, e: B.eye, f: B.gold });
  p.px(2, 3, B.bordLight).px(1, 4, B.bordLight).px(15, 3, B.bordLight).px(16, 4, B.bordLight);
  p.outline(C.outline);
  [[0, 1], [6, 0], [12, 7], [17, 1], [9, 7], [1, 7]].forEach(([x, y], i) => p.px(x, y, CONFETTI[i % CONFETTI.length]));
  return p;
}

/** Konfetti-Bombe: Papierkugel in Bordeaux mit Goldband und brennender Lunte */
export function confettiBomb(): Pix {
  const p = new Pix(9, 10);
  p.disc(4.5, 6, 3.4, B.bordLight);
  p.overlayOn(() => {
    p.hline(0, 6, 9, B.gold).hline(0, 7, 9, B.goldDark);
    p.disc(3.2, 4.4, 1.1, shade(B.bordLight, 1.45));
    p.px(2, 8, CONFETTI[2]).px(6, 4, CONFETTI[3]).px(6, 8, CONFETTI[1]);
  });
  p.px(5, 2, '#5a3a1c').px(6, 1, '#5a3a1c');
  p.outline(C.outline);
  p.px(7, 0, B.flameHot).px(8, 0, B.flame).px(7, 1, B.flameOut);
  return p;
}

// ------------------------------------------------------------------ Kleinteile

/** Flackernde Kerzenflamme (1–2 px), Bild f */
function flame(p: Pix, x: number, y: number, f: number, i: number) {
  const k = (f + i) % 3;
  p.px(x, y, k === 2 ? B.flameOut : B.flame);
  if (k !== 1) p.px(x, y - 1, k === 0 ? B.flameHot : B.flame);
}

/** Nachthimmel mit Schlossgarten (Fenster, Balkon) */
function nightView(p: Pix, x: number, y: number, w: number, h: number, seed: number, moon = false) {
  const r = rng(seed);
  p.clip(x, y, w, h, () => {
    p.rect(x, y, w, h, B.night);
    p.rect(x, y + h * 0.4, w, h, B.nightMid);
    p.rect(x, y + h * 0.7, w, h, B.nightLow);
    for (let i = 0; i < w * h * 0.03; i++) p.px(x + r() * w, y + r() * h * 0.65, r() < 0.7 ? '#fff4d6' : '#aebcf0');
    if (moon) {
      p.disc(x + w - 9, y + 5, 3, '#fff2c8');
      p.disc(x + w - 8, y + 4, 2.4, B.night);
    }
    // Hecken, Bäume und Laternen des Gartens
    for (let hx = x - 2; hx < x + w + 4; hx += 5) p.disc(hx + r() * 2, y + h - 4 + r() * 2, 2.6 + r() * 1.5, B.hedge);
    for (let hx = x; hx < x + w; hx += 7) p.px(hx + r() * 4, y + h - 5, B.hedgeLight);
    for (let i = 0; i < Math.max(1, w / 14); i++) p.px(x + 2 + r() * (w - 4), y + h - 6 - r() * 2, B.flame);
  });
}

/** Samtvorhang (Bordeaux) mit goldener Raffung */
function drape(p: Pix, x: number, y0: number, y1: number, w: number, left: boolean) {
  const tie = y0 + Math.round((y1 - y0) * 0.55);
  for (let y = y0; y <= y1; y++) {
    // oben breit, an der Raffung schmal, unten wieder etwas breiter
    const t = y < tie ? 1 - ((y - y0) / (tie - y0)) * 0.45 : 0.55 + ((y - tie) / (y1 - tie)) * 0.45;
    const ww = Math.max(2, Math.round(w * t));
    const xs = left ? x : x + w - ww;
    p.hline(xs, y, ww, '#a02840');
    p.px(left ? xs + ww - 1 : xs, y, '#6e1528');
    if (ww > 3) p.px(xs + Math.floor(ww / 2), y, '#c4405a');
  }
  p.hline(left ? x : x + w - 3, tie, 3, B.gold).px(left ? x + 1 : x + w - 2, tie + 1, B.goldDark);
}

/** Hohes Fenster mit Rundbogen, Sprossen und Vorhängen */
function tallWindow(p: Pix, cx: number, seed: number) {
  const w = 14;
  const x = cx - w / 2;
  const y0 = WALL.y + 5;
  const y1 = WALL.y + WALL.h - 3;
  p.rect(x - 1, y0 - 1, w + 2, y1 - y0 + 2, B.gold);
  nightView(p, x, y0, w, y1 - y0, seed);
  p.vline(cx, y0, y1 - y0, B.goldDark).hline(x, y0 + 7, w, B.goldDark);
  // Bogen oben
  p.px(x, y0, B.gold).px(x + 1, y0, B.gold).px(x + w - 1, y0, B.gold).px(x + w - 2, y0, B.gold).px(x, y0 + 1, B.gold).px(x + w - 1, y0 + 1, B.gold);
  p.hline(x - 1, y1, w + 2, B.cream);
  drape(p, x - 6, WALL.y + 3, WALL.y + WALL.h - 2, 6, true);
  drape(p, x + w, WALL.y + 3, WALL.y + WALL.h - 2, 6, false);
  // Lambrequin mit Goldfransen
  p.rect(x - 6, WALL.y + 3, w + 12, 2, '#a02840');
  for (let i = x - 6; i < x + w + 6; i += 2) p.px(i, WALL.y + 5, B.gold);
}

/** Wandleuchter mit zwei Kerzen (x = Mitte) */
function sconce(p: Pix, x: number, lit: boolean) {
  const y = WALL.y + 9;
  if (lit) {
    p.disc(x - 3, y - 1, 3, 'rgba(255, 210, 120, 0.16)');
    p.disc(x + 3, y - 1, 3, 'rgba(255, 210, 120, 0.16)');
  }
  // Wandplatte unten, zwei geschwungene Arme nach außen, Tropfschalen, Kerzen
  p.ellipse(x + 0.5, y + 7.5, 1.6, 2, B.gold).px(x, y + 9, B.goldDark);
  p.px(x - 1, y + 7, B.gold).px(x - 2, y + 6, B.gold).px(x + 1, y + 7, B.gold).px(x + 2, y + 6, B.gold);
  p.hline(x - 4, y + 4, 3, B.gold).hline(x + 2, y + 4, 3, B.gold).px(x - 3, y + 5, B.goldDark).px(x + 3, y + 5, B.goldDark);
  p.vline(x - 3, y + 1, 3, B.white).vline(x + 3, y + 1, 3, B.white);
  if (!lit) return;
  flame(p, x - 3, y, 0, 0);
  flame(p, x + 3, y, 0, 1);
}

const WINDOWS = [30, 86, 330, 392];
const SCONCES = [58, 118, 198, 282, 361, 424];
const HEARTH = { x: 158 };
const DOOR = { x: 216, w: 48 };

/** Kerzenflammen an der Wand (Wandleuchter + Kaminsims, unterer Flammenpunkt) – der TV lässt sie flackern */
export const WALL_FLAMES: [number, number][] = [
  ...SCONCES.flatMap((x) => [[x - 3, WALL.y + 9], [x + 3, WALL.y + 9]] as [number, number][]),
  [HEARTH.x - 17, WALL.y + 7],
  [HEARTH.x + 17, WALL.y + 7],
];
/** Mitte des Kamins (für den Feuerschein auf dem Boden) */
export const HEARTH_X = HEARTH.x;

/** Kaminfeuer: Lage im Bild (links oben) und flackernde Bilder */
export const FIRE = { x: HEARTH.x - 9, y: WALL.y + 17, w: 18, h: 11 };
export function fireplaceFire(f: number): Pix {
  const p = new Pix(FIRE.w, FIRE.h);
  const r = rng(300 + f * 17);
  for (let x = 1; x < FIRE.w - 1; x++) {
    const mid = x > 4 && x < FIRE.w - 5 ? 2 : 0;
    const hgt = 1 + Math.floor(r() * 4) + mid;
    for (let k = 0; k < hgt; k++) p.px(x, FIRE.h - 3 - k, k < hgt * 0.35 ? B.flameHot : k < hgt * 0.75 ? B.flame : B.flameOut);
  }
  p.rect(2, FIRE.h - 2, FIRE.w - 4, 2, '#5a3018').hline(4, FIRE.h - 2, 5, '#7a4426').hline(11, FIRE.h - 1, 4, '#7a4426');
  return p;
}

// ------------------------------------------------------------------ Hintergrund

/**
 * Gemalter Ballsaal (Boden, Teppich, Tanzfläche, Podest, Nordwand mit Fenstern, Kamin und Balkon).
 * `animated`: der TV lässt Kaminfeuer und Wandkerzen selbst flackern – dann hier ohne Flammen.
 */
export function paintBallroom(p: Pix, animated = false) {
  const { W, H } = SPION;
  const r = rng(91);
  const top = WALL.y + WALL.h;
  // Schachbrett-Marmor mit Maserung
  const T = 12;
  for (let y = top, row = 0; y < H; y += T, row++) {
    for (let x = 0, col = 0; x < W; x += T, col++) {
      const a = (row + col) % 2 === 0;
      p.rect(x, y, T, T, a ? B.tileA : B.tileB);
      const vein = a ? B.veinA : B.veinB;
      for (let k = 0; k < 2; k++) {
        let vx = x + Math.floor(r() * T);
        let vy = y + Math.floor(r() * 6);
        const dx = r() < 0.5 ? 1 : -1;
        const n = 3 + Math.floor(r() * 6);
        for (let s = 0; s < n && vx >= x && vx < x + T && vy < y + T; s++) {
          p.px(vx, vy, vein);
          if (r() < 0.6) vx += dx;
          vy += 1;
        }
      }
      p.px(x, y, a ? B.marbleLight : '#e6d6b9');
    }
  }
  // Roter Läufer von der Balkontür zur Tanzfläche
  const cx0 = 226, cx1 = 254;
  p.rect(cx0, top, cx1 - cx0, DANCEFLOOR.y - 2 - top, B.bord);
  p.vline(cx0 + 1, top, DANCEFLOOR.y - 2 - top, B.gold).vline(cx1 - 2, top, DANCEFLOOR.y - 2 - top, B.gold);
  for (let y = top + 6; y < DANCEFLOOR.y - 6; y += 8) p.px(240, y, B.gold).px(239, y + 1, B.goldDark).px(241, y + 1, B.goldDark).px(240, y + 2, B.gold);
  // Lichtkreise der Kronleuchter
  const glow = (gx: number, gy: number, rx: number, ry: number, c = 'rgba(255, 238, 180, 0.17)') => {
    for (let k = 0; k < 3; k++) p.ellipse(gx, gy, rx * (1 - k * 0.28), ry * (1 - k * 0.28), c);
  };
  for (const t of TABLES) glow(t.x, t.y - 3, 32, 14);
  glow(HEARTH.x, top + 6, 26, 9, 'rgba(255, 170, 90, 0.12)');
  // Schatten der Wand
  p.rect(0, top, W, 3, 'rgba(70, 18, 30, 0.22)').rect(0, top + 3, W, 5, 'rgba(70, 18, 30, 0.1)');
  // Kaminplatte
  p.rect(HEARTH.x - 16, top, 32, 5, '#3b2f2c').hline(HEARTH.x - 16, top, 32, '#5a4a44').hline(HEARTH.x - 16, top + 4, 32, '#2a201e');

  // Tanzfläche: Parkett-Podest im Würfelmuster mit goldenem Stern
  const fx = DANCEFLOOR.x - 3, fy = DANCEFLOOR.y - 3, fw = DANCEFLOOR.w + 6, fh = DANCEFLOOR.h + 4;
  p.clip(fx, fy, fw, fh, () => {
    for (let y = fy, cy = 0; y < fy + fh; y += 8, cy++) {
      for (let x = fx, cx = 0; x < fx + fw; x += 8, cx++) {
        const c = ['#c68c4b', '#b98042', '#d09656'][Math.floor(r() * 3)];
        p.rect(x, y, 8, 8, c);
        const dark = shade(c, 0.82);
        if ((cx + cy) % 2) for (let k = 0; k < 8; k += 3) p.hline(x, y + k, 8, dark);
        else for (let k = 0; k < 8; k += 3) p.vline(x + k, y, 8, dark);
      }
    }
  });
  // Stern in der Mitte (8 Spitzen, perspektivisch gestaucht)
  const sx = DANCEFLOOR.x + DANCEFLOOR.w / 2, sy = DANCEFLOOR.y + DANCEFLOOR.h / 2 + 1;
  for (let y = -10; y <= 10; y++) {
    for (let x = -22; x <= 22; x++) {
      const nx = x / 22, ny = y / 10;
      const rr = Math.hypot(nx, ny);
      const th = Math.atan2(ny, nx);
      const lim = 0.28 + 0.72 * Math.abs(Math.cos(th * 4)) ** 5;
      if (rr <= lim) p.px(sx + x, sy + y, Math.cos(th * 8) > 0 ? '#e2b25a' : '#b8843a');
      else if (Math.abs(rr - 1) < 0.07) p.px(sx + x, sy + y, '#a8743a');
    }
  }
  p.disc(sx, sy, 1.6, B.goldLight);
  // Rahmen + Vorderkante + Stufen
  p.rect(fx, fy, fw, 2, B.gold).rect(fx, fy, 2, fh, B.gold).rect(fx + fw - 2, fy, 2, fh, B.gold);
  p.hline(fx + 2, fy + 2, fw - 4, B.goldDark);
  const fb = fy + fh;
  p.rect(fx, fb - 1, fw, 6, '#6e3d1e').hline(fx, fb - 1, fw, B.gold).hline(fx, fb + 4, fw, '#4a2414');
  for (let x = fx + 6; x < fx + fw; x += 10) p.vline(x, fb, 4, '#5a3018');
  p.rect(fx, fb + 5, fw, 1, 'rgba(40, 10, 10, 0.2)');
  const st = { x: sx - 12, w: 24 };
  p.rect(st.x, fb - 1, st.w, 3, B.marble).rect(st.x - 1, fb + 2, st.w + 2, 3, B.marble).rect(st.x - 2, fb + 5, st.w + 4, 2, B.marble);
  p.hline(st.x, fb + 1, st.w, B.marbleShade).hline(st.x - 1, fb + 4, st.w + 2, B.marbleShade).hline(st.x - 2, fb + 6, st.w + 4, B.marbleShade);
  p.hline(st.x, fb - 1, st.w, B.gold);
  // Licht über der Tanzfläche
  glow(sx, sy, 72, 28, 'rgba(255, 244, 210, 0.08)');

  // Podest des Streichquartetts
  const Pd = PODIUM;
  p.rect(Pd.x + 1, Pd.y - 2, Pd.w - 2, 9, B.bord).hline(Pd.x + 1, Pd.y - 2, Pd.w - 2, B.gold);
  for (let x = Pd.x + 4; x < Pd.x + Pd.w - 3; x += 6) p.px(x, Pd.y + 2, B.bordLight);
  p.rect(Pd.x + 1, Pd.y + 7, Pd.w - 2, 4, '#5a2a16').hline(Pd.x + 1, Pd.y + 7, Pd.w - 2, B.gold).hline(Pd.x + 1, Pd.y + 10, Pd.w - 2, '#3a1a0c');
  p.rect(Pd.x + 1, Pd.y + 11, Pd.w - 2, 1, 'rgba(40, 10, 10, 0.2)');

  // Seitenwände (schmal)
  p.rect(0, top, 4, H - top, B.wall).vline(3, top, H - top, B.gold);
  p.rect(W - 4, top, 4, H - top, B.wall).vline(W - 4, top, H - top, B.gold);

  paintWall(p, !animated);

  // Ränder etwas dunkler (Abendstimmung)
  p.rect(0, H - 34, W, 34, 'rgba(60, 16, 28, 0.05)').rect(0, H - 22, W, 22, 'rgba(60, 16, 28, 0.06)');
  p.rect(4, top, 10, H - top, 'rgba(60, 16, 28, 0.06)').rect(W - 14, top, 10, H - top, 'rgba(60, 16, 28, 0.06)');
}

/** Nordwand: Damast, Gesims, Lambris, Fenster mit Vorhängen, Kamin mit Spiegel, offene Balkontür */
function paintWall(p: Pix, lit: boolean) {
  const { W } = SPION;
  const wy = WALL.y, wb = WALL.y + WALL.h;
  p.rect(0, wy, W, WALL.h, B.wall);
  for (let y = wy + 5, row = 0; y < wb - 8; y += 5, row++) {
    for (let x = (row % 2) * 4; x < W; x += 8) p.px(x, y, B.wallPat).px(x - 1, y + 1, B.wallPat).px(x + 1, y + 1, B.wallPat).px(x, y + 2, B.wallPat);
  }
  // Gesims oben, Lambris unten
  p.rect(0, wy, W, 3, B.cream).hline(0, wy + 2, W, B.gold).hline(0, wy + 3, W, B.bordDeep);
  p.rect(0, wb - 7, W, 6, B.cream).hline(0, wb - 7, W, B.gold);
  for (let x = 2; x < W; x += 14) p.rect(x, wb - 5, 11, 3, B.creamDark).hline(x, wb - 5, 11, B.marbleLight);
  p.hline(0, wb - 1, W, '#3a1a14');

  WINDOWS.forEach((x, i) => tallWindow(p, x, 120 + i));

  // Balkontür: Blick über die Balustrade in den nächtlichen Schlossgarten
  const dx = DOOR.x, dw = DOOR.w, dy = wy + 3;
  p.rect(dx - 2, dy, dw + 4, wb - dy, B.gold);
  nightView(p, dx, dy + 1, dw, wb - dy - 1, 140, true);
  // Springbrunnen im Garten
  p.px(dx + 18, wb - 11, '#cfe8ff').px(dx + 17, wb - 10, '#93d3f3').px(dx + 19, wb - 10, '#93d3f3').hline(dx + 15, wb - 9, 7, '#5a6a8a');
  // Balustrade
  p.rect(dx, wb - 8, dw, 2, B.marble).hline(dx, wb - 8, dw, B.marbleLight);
  for (let x = dx + 1; x < dx + dw - 1; x += 3) p.vline(x, wb - 6, 4, B.marble).px(x, wb - 5, B.marbleLight).px(x + 1, wb - 5, B.marbleShade);
  p.rect(dx, wb - 2, dw, 2, B.marbleShade);
  // geöffnete Türflügel
  for (const lx of [dx, dx + dw - 4]) {
    p.rect(lx, dy + 1, 4, wb - dy - 3, B.gold);
    for (let y = dy + 3; y < wb - 4; y += 5) p.rect(lx + 1, y, 2, 3, '#8fa6c8');
  }
  p.rect(dx + dw / 2 - 2, dy - 1, 4, 3, B.goldLight);
  drape(p, dx - 8, wy + 3, wb - 2, 6, true);
  drape(p, dx + dw + 2, wy + 3, wb - 2, 6, false);
  p.rect(dx - 8, wy + 3, dw + 16, 2, '#a02840');
  for (let i = dx - 8; i < dx + dw + 8; i += 2) p.px(i, wy + 5, B.gold);

  // Kamin aus Marmor mit Spiegel und Kerzen
  const hx = HEARTH.x;
  p.rect(hx - 11, wy + 3, 22, 9, B.gold).rect(hx - 10, wy + 4, 20, 7, '#9fb1c8');
  p.px(hx - 7, wy + 5, B.marbleLight).px(hx - 6, wy + 6, B.marbleLight).px(hx + 4, wy + 8, '#c4d2e4');
  p.rect(hx - 18, wy + 12, 36, 16, B.marble);
  p.rect(hx - 20, wy + 11, 40, 3, B.marbleLight).hline(hx - 20, wy + 13, 40, B.marbleShade);
  p.vline(hx - 18, wy + 14, 14, B.marbleLight).vline(hx + 17, wy + 14, 14, B.marbleShade);
  p.px(hx - 14, wy + 18, B.marbleShade).px(hx - 13, wy + 19, B.marbleShade).px(hx + 13, wy + 22, B.marbleShade);
  p.rect(hx - 10, wy + 16, 20, 12, '#1a0f0c').hline(hx - 8, wy + 15, 16, '#1a0f0c');
  p.rect(hx - 9, wy + 17, 18, 5, '#3a1a10');
  p.vline(hx - 17, wy + 8, 3, B.white).vline(hx + 17, wy + 8, 3, B.white);
  if (lit) {
    p.draw(fireplaceFire(0), FIRE.x, FIRE.y);
    flame(p, hx - 17, wy + 7, 0, 0);
    flame(p, hx + 17, wy + 7, 0, 1);
  }
  SCONCES.forEach((x) => sconce(p, x, lit));
}

// ------------------------------------------------------------------ Möbel & Deko (tiefensortiert)

/** Buffet-Tafel: Tischtuch mit Girlanden, Etagere, Torte, Kandelaber, Punschschale, Obst */
export function buffetTable(f = 0): Pix {
  const w = BUFFET.w + 4;
  const p = new Pix(w, 28);
  p.rect(2, 11, w - 4, 4, '#fbf5e6');
  p.rect(2, 15, w - 4, 10, '#efe5cf');
  for (let x = 5; x < w - 3; x += 6) p.vline(x, 16, 8, '#e0d3b6');
  p.hline(2, 24, w - 4, B.gold);
  p.clip(2, 0, w - 4, 28, () => {
    for (let x = 2; x < w - 2; x += 16) {
      for (let k = 0; k <= 16; k++) {
        const yy = 15 + Math.round(Math.sin((k / 16) * Math.PI) * 3);
        p.px(x + k, yy, B.bord).px(x + k, yy + 1, B.bordDark);
      }
      p.vline(x, 15, 3, B.gold).px(x, 18, B.goldDark);
    }
  });
  // Etagere mit Petits Fours
  p.hline(6, 12, 13, B.gold).vline(12, 2, 10, B.goldDark).hline(8, 8, 9, B.gold).hline(9, 4, 7, B.gold);
  [[7, '#f07aa8'], [9, '#fdf7ea'], [11, '#7a4a26'], [14, '#93d3f3'], [16, '#f07aa8']].forEach(([x, c]) => p.px(x as number, 11, c as string));
  [[9, '#ffd25e'], [11, '#f07aa8'], [14, '#fdf7ea'], [15, '#86cc55']].forEach(([x, c]) => p.px(x as number, 7, c as string));
  p.px(10, 3, '#f07aa8').px(14, 3, '#7a4a26');
  // Torte
  p.hline(22, 12, 13, B.gold);
  p.rect(23, 7, 11, 5, '#fbeef0').hline(23, 9, 11, '#f07aa8');
  p.rect(25, 3, 7, 4, '#fbeef0').hline(25, 5, 7, '#f07aa8');
  p.px(28, 2, '#e0503f');
  // Kandelaber
  p.hline(39, 12, 7, B.gold).vline(42, 5, 7, B.gold).hline(39, 5, 7, B.gold);
  p.vline(39, 2, 3, B.white).vline(42, 1, 4, B.white).vline(45, 2, 3, B.white);
  // Punschschale
  p.ellipse(56, 10, 6, 2.6, '#cfd5dc').ellipse(56, 9, 5, 1.4, '#c0304a').px(53, 10, '#f4f6f8');
  p.vline(59, 5, 4, '#cfd5dc');
  // Obstschale mit Trauben und Birne
  p.ellipse(70, 11, 6, 2, B.gold);
  p.disc(68, 8, 1.6, '#6e2f86').disc(71, 8, 1.6, '#6e2f86').disc(69.5, 6, 1.6, '#9b5fc0').px(68, 7, '#c08ad8');
  p.rect(73, 6, 2, 4, '#c8c050').px(73, 5, '#7a4a26');
  // Gläser
  p.vline(78, 8, 3, B.glass).px(78, 7, '#c0304a').vline(80, 8, 3, B.glass).px(80, 7, B.bubbly);
  p.outline(C.outline);
  flame(p, 39, 1, f, 0);
  flame(p, 42, 0, f, 1);
  flame(p, 45, 1, f, 2);
  return p;
}

/** Champagnerturm (4-3-2-1 Schalen) auf rundem Tisch mit langer Decke */
export function champagneTower(f = 0): Pix {
  const w = CHAMPAGNE.w + 6;
  const p = new Pix(w, 28);
  const cx = w / 2;
  p.rect(3, 14, w - 6, 10, '#efe5cf');
  for (let x = 5; x < w - 4; x += 4) p.vline(x, 16, 7, '#e0d3b6');
  p.hline(3, 23, w - 6, B.gold);
  p.ellipse(cx, 14, (w - 6) / 2 + 0.5, 2.5, '#fbf5e6');
  p.px(cx - 1, 18, B.bord).px(cx, 18, B.bord).px(cx - 2, 17, B.bord).px(cx + 1, 17, B.bord);
  const glass = (gx: number, gy: number) => {
    p.hline(gx, gy, 4, B.bubbly).px(gx, gy, B.goldLight).px(gx + 3, gy, B.goldLight);
    p.hline(gx + 1, gy + 1, 2, '#e8c45a');
    p.px(gx + 1, gy + 2, B.glass).px(gx + 2, gy + 2, B.glass);
  };
  const rows: [number, number][] = [[4, 10], [3, 7], [2, 4], [1, 1]];
  for (const [n, gy] of rows) for (let k = 0; k < n; k++) glass(Math.round(cx - n * 2 + k * 4), gy);
  p.outline(C.outline);
  // Funkeln
  const r = rng(500 + f);
  for (let i = 0; i < 3; i++) {
    const [n, gy] = rows[Math.floor(r() * rows.length)];
    p.px(Math.round(cx - n * 2 + Math.floor(r() * n) * 4 + 1 + Math.floor(r() * 2)), gy + 1, B.white);
  }
  return p;
}

/** Standuhr an der Wand; Bild f = Pendelstellung (0 links, 1 Mitte, 2 rechts) */
export function grandfatherClock(f = 1): Pix {
  const p = new Pix(16, 34);
  const wood = '#6a3420', woodD = '#4a2214', woodL = '#8a4a2c';
  p.rect(2, 3, 12, 10, wood).hline(2, 3, 12, woodL).vline(13, 3, 10, woodD);
  p.rect(6, 0, 4, 3, B.gold).px(7, 0, B.goldLight);
  p.disc(8, 8, 4, B.goldDark).disc(8, 8, 3, B.cream);
  p.px(8, 6, C.outline).px(8, 7, C.outline).px(9, 8, C.outline).px(10, 8, C.outline);
  p.rect(4, 13, 8, 15, wood).vline(4, 13, 15, woodL).vline(11, 13, 15, woodD);
  p.rect(6, 15, 4, 11, '#2a1a14');
  const off = [-1, 0, 1][f % 3];
  for (let y = 15; y < 22; y++) p.px(8 + Math.round((off * (y - 15)) / 7), y, B.goldDark);
  p.disc(8 + off, 23, 1.5, B.gold);
  p.rect(3, 28, 10, 5, wood).hline(3, 28, 10, woodL).hline(3, 32, 10, woodD);
  p.outline(C.outline);
  return p;
}

/** Stehtisch mit Husse und Schleife, darüber ein Kronleuchter mit Kerzen und Kristallen */
export function chandelierTable(i: number, f = 0): Pix {
  const p = new Pix(34, 44);
  const cx = 17;
  // Kronleuchter
  p.vline(cx, 0, 6, B.goldDark);
  p.disc(cx, 6, 2, B.gold);
  p.vline(cx, 7, 7, B.gold).disc(cx, 14, 1.5, B.gold);
  const ring = (ry: number, c: string) => {
    for (let a = 0; a < 64; a++) {
      const t = (a / 64) * Math.PI * 2;
      p.px(cx + Math.cos(t) * 12, 11 + Math.sin(t) * ry, c);
    }
  };
  p.ellipse(cx, 11, 11.5, 2.6, '#c89a3a');
  for (let k = 0; k < 6; k++) {
    const t = (k / 6) * Math.PI * 2;
    for (let s = 0; s <= 10; s++) p.px(cx + Math.cos(t) * s, 11 + Math.sin(t) * s * 0.25, B.goldLight);
  }
  ring(3, B.gold);
  ring(2.2, B.goldDark);
  for (const k of [-9, -5, -1, 3, 7, 11]) {
    const x = cx + k - 1;
    p.vline(x, 14 + (Math.abs(k) < 6 ? 1 : 0), 2, '#cfe8ff').px(x, 16 + (Math.abs(k) < 6 ? 1 : 0), B.white);
  }
  const candles: [number, number][] = [];
  for (let k = 0; k < 6; k++) {
    const t = (k / 6) * Math.PI * 2 + Math.PI / 6;
    const x = Math.round(cx + Math.cos(t) * 12);
    const y = Math.round(11 + Math.sin(t) * 3);
    p.vline(x, y - 3, 3, B.white);
    candles.push([x, y - 4]);
  }
  // Stehtisch mit Husse: oben rund, in der Mitte gerafft, unten ausgestellt
  const widths = [6, 6, 5, 4, 3, 3, 4, 5, 6];
  widths.forEach((hw, k) => p.hline(cx - hw, 34 + k, hw * 2 + 1, k % 3 === 1 ? '#e4d8bf' : '#efe5cf'));
  p.ellipse(cx + 0.5, 33, 7, 2.2, '#fbf5e6');
  p.hline(cx - 3, 38, 7, B.bord).px(cx - 4, 37, B.bord).px(cx + 4, 37, B.bord).px(cx - 4, 39, B.bordDark).px(cx + 4, 39, B.bordDark);
  p.vline(cx - 2, 31, 2, B.glass).px(cx - 2, 30, i === 1 ? '#c0304a' : B.bubbly);
  p.px(cx + 3, 32, B.gold).px(cx + 3, 31, B.white);
  p.outline(C.outline);
  candles.forEach(([x, y], k) => flame(p, x, y, f, k));
  const out = new Pix(34, 44);
  out.ellipse(cx, 42, 8, 1.6, 'rgba(40, 10, 10, 0.22)');
  out.draw(p, 0, 0);
  return out;
}

/** Marmorsäule mit goldenem Kapitell und Rosenschale obendrauf */
export function column(seed: number): Pix {
  const p = new Pix(16, 58);
  const r = rng(seed);
  // Rosenschale
  p.ellipse(8, 7, 5, 2, B.gold).hline(4, 8, 9, B.goldDark);
  for (let i = 0; i < 6; i++) p.disc(4 + r() * 8, 3 + r() * 3, 1.6, i % 2 ? '#2d6a28' : B.bordLight);
  p.px(6, 3, '#e0607a').px(10, 4, '#e0607a');
  // Abakus + Kapitell
  p.rect(1, 9, 14, 3, B.marble).hline(1, 9, 14, B.marbleLight);
  p.rect(2, 12, 12, 5, B.gold).hline(2, 12, 12, B.goldLight).hline(2, 16, 12, B.goldDark);
  p.px(3, 14, B.goldDark).px(12, 14, B.goldDark).px(6, 14, B.goldDark).px(9, 14, B.goldDark);
  // Schaft mit Kanneluren
  p.rect(4, 17, 8, 31, B.marble);
  p.vline(4, 17, 31, B.marbleLight).vline(11, 17, 31, B.marbleShade).vline(10, 17, 31, '#e2d8c6');
  p.vline(6, 18, 29, '#ddd2bd').vline(8, 18, 29, '#ddd2bd');
  // Basis
  p.rect(2, 48, 12, 2, B.marble).rect(1, 50, 14, 5, B.marble).hline(1, 50, 14, B.marbleLight).hline(1, 54, 14, B.marbleShade);
  p.outline(C.outline);
  const out = new Pix(16, 58);
  out.ellipse(8, 55, 8, 2, 'rgba(40, 10, 10, 0.2)');
  out.draw(p, 0, 0);
  return out;
}

/** Prunkvase mit Rosen und Lilien auf einem Marmorsockel */
export function flowerVase(): Pix {
  const p = new Pix(28, 42);
  const r = rng(77);
  for (let i = 0; i < 14; i++) p.disc(5 + r() * 18, 4 + r() * 9, 2.4, '#2d6a28');
  p.overlayOn(() => {
    for (let i = 0; i < 10; i++) p.px(5 + r() * 18, 3 + r() * 10, '#5fae42');
  });
  for (let i = 0; i < 7; i++) p.disc(6 + r() * 16, 4 + r() * 8, 1.5, i % 3 ? B.bordLight : '#e0607a');
  for (let i = 0; i < 5; i++) p.px(6 + r() * 16, 3 + r() * 9, B.white);
  // Vase
  p.rect(11, 13, 6, 3, B.gold);
  p.ellipse(14, 20, 6, 5, B.cream);
  p.overlayOn(() => p.hline(8, 18, 12, B.gold).hline(8, 22, 12, B.gold).ellipse(12, 19, 1.5, 2, B.marbleLight));
  p.rect(12, 24, 4, 2, B.gold);
  // Sockel
  p.rect(7, 26, 14, 2, B.marble).hline(7, 26, 14, B.marbleLight);
  p.rect(9, 28, 10, 9, B.marble).vline(9, 28, 9, B.marbleLight).vline(18, 28, 9, B.marbleShade);
  p.rect(7, 37, 14, 3, B.marble).hline(7, 39, 14, B.marbleShade);
  p.outline(C.outline);
  const out = new Pix(28, 42);
  out.ellipse(14, 40, 9, 2, 'rgba(40, 10, 10, 0.2)');
  out.draw(p, 0, 0);
  return out;
}

/** Goldener Standleuchter mit drei Kerzen */
export function candelabra(f = 0): Pix {
  const p = new Pix(16, 40);
  p.rect(4, 36, 8, 2, B.gold).px(3, 38, B.goldDark).px(12, 38, B.goldDark).px(8, 38, B.goldDark);
  p.rect(7, 12, 2, 24, B.gold).vline(8, 12, 24, B.goldDark);
  p.disc(8, 21, 2, B.gold).disc(8, 30, 1.5, B.gold);
  for (let x = 2; x <= 13; x++) p.px(x, 11 + Math.round(Math.abs(x - 7.5) < 2 ? 1 : 0), B.gold);
  p.hline(1, 9, 3, B.gold).hline(7, 7, 3, B.gold).hline(12, 9, 3, B.gold).px(2, 10, B.goldDark).px(13, 10, B.goldDark);
  p.rect(1, 5, 2, 4, B.white).rect(7, 3, 2, 4, B.white).rect(12, 5, 2, 4, B.white);
  p.outline(C.outline);
  flame(p, 2, 4, f, 0);
  flame(p, 7, 2, f, 1);
  flame(p, 13, 4, f, 2);
  return p;
}

/** Musiker des Streichquartetts (sitzend, ohne Maske): 0/1 Geige, 2 Bratsche, 3 Cello; Bild f = Bogen hin/her */
export function musician(i: number, f = 0): Pix {
  const p = new Pix(14, 20);
  const bob = f % 2;
  const hair = ['#c9c2b8', '#3b2417', '#8a5a3a', '#e6e0d6'][i % 4];
  const suit = B.black;
  // Stuhl
  p.rect(3, 13, 8, 2, B.bord).hline(3, 13, 8, B.bordLight);
  p.vline(3, 15, 4, B.goldDark).vline(10, 15, 4, B.goldDark);
  // Beine
  p.rect(4, 12, 6, 2, suit).rect(4, 14, 2, 4, suit).rect(8, 14, 2, 4, suit);
  p.hline(3, 18, 3, B.shoe).hline(8, 18, 3, B.shoe);
  // Oberkörper und Kopf (wippen im Takt)
  p.rect(4, 6 + bob, 6, 7 - bob, suit).rect(6, 6 + bob, 2, 4, B.white);
  p.rect(5, 1 + bob, 4, 5, B.skin);
  p.rect(5, bob, 4, 2, hair).px(4, 1 + bob, hair).px(9, 1 + bob, hair);
  p.px(5, 3 + bob, B.eye).px(8, 3 + bob, B.eye);
  if (i % 4 < 3) {
    const wood = i === 2 ? '#8a3c1c' : '#b0562a';
    // Instrument unterm Kinn, linker Arm am Hals
    p.rect(1, 5 + bob, 4, 2, wood).px(0, 5 + bob, '#5a2a14').px(0, 4 + bob, '#5a2a14');
    p.px(3, 7 + bob, suit).px(2, 7 + bob, suit).px(1, 7 + bob, B.skin);
    // Bogen quer über die Saiten, rechte Hand
    const sh = f % 2 ? 2 : 0;
    for (let k = 0; k < 9; k++) p.px(3 + k + sh, 7 + bob - Math.floor(k / 4), '#eadfc4');
    p.px(10 + sh, 6 + bob, B.skin).px(10, 8 + bob, suit);
  } else {
    // Cello zwischen den Knien
    p.ellipse(7, 13, 3.2, 4, '#a24e24');
    p.overlayOn(() => p.vline(7, 10, 7, '#6a2c12').px(6, 12, '#5a2a14').px(8, 12, '#5a2a14'));
    p.vline(7, 2 + bob, 8, '#4a2414').px(7, 1 + bob, '#2a1408');
    p.vline(7, 17, 2, '#8a8a8a');
    const sh = f % 2 ? 2 : -1;
    p.hline(2 + sh, 12, 9, '#eadfc4');
    p.px(10 + sh, 11, B.skin).px(4, 9 + bob, B.skin);
  }
  p.outline(C.outline);
  return p;
}

/** Tanzpaar der Kulisse (Herr im Frack + Dame im hellen Kleid); Bild f = Rock gedreht/ausgestellt */
export function dancerPix(v: number, f = 0): Pix {
  const p = new Pix(16, 20);
  const gown = ['#f4efe2', '#f2cf6a', '#e7a3b6'][v % 3];
  const g2 = shade(gown, 0.82);
  // Herr
  p.rect(2, 1, 4, 2, '#3b2417');
  p.rect(2, 3, 4, 3, B.skin).hline(1, 3, 6, B.gold).px(3, 3, B.eye).px(5, 3, B.eye);
  p.rect(1, 6, 6, 6, B.black).vline(4, 6, 4, B.white);
  if (f % 2) p.rect(1, 12, 2, 5, B.black).rect(5, 12, 2, 5, B.black);
  else p.rect(2, 12, 2, 5, B.black).rect(4, 12, 2, 5, B.black);
  p.hline(1, 17, 2, B.shoe).hline(5, 17, 2, B.shoe);
  // Dame
  p.rect(9, 0, 4, 3, '#6a3a1c');
  p.rect(9, 3, 4, 3, B.skin).hline(8, 3, 6, B.gold).px(10, 3, B.eye).px(12, 3, B.eye);
  p.rect(9, 6, 4, 4, gown).px(10, 7, g2);
  const flare = f % 2 ? 1 : 0;
  for (let y = 10; y <= 17; y++) {
    const hw = 2 + (y - 10) * 0.45 + (y > 13 ? flare : 0);
    p.hline(Math.round(11 - hw), y, Math.round(hw * 2), y % 3 === 0 ? g2 : gown);
  }
  // gefasste Hände, Arm um die Taille
  p.hline(6, 5, 3, B.skin).px(7, 4, B.skin);
  p.px(7, 8, B.black).px(8, 8, B.black);
  p.outline(C.outline);
  return p;
}

// ------------------------------------------------------------------ Aufstellung

/** Feste Deko-/Auftrags-Objekte; `frames` > 1 = animiert (flame: Kerzen flackern, beat: Musiker, swing: Pendel) */
export interface BallProp {
  key: string;
  make: (frame: number) => Pix;
  /** Mitte unten (Tiefensortierung nach y) */
  x: number;
  y: number;
  frames: number;
  anim?: 'flame' | 'beat' | 'swing';
  phase?: number;
}

/** Sitzplätze des Quartetts auf dem Podest (Fußpunkt) */
export const MUSICIANS = [372, 388, 404, 420].map((x) => ({ x, y: PODIUM.y + 7 }));

export function ballProps(): BallProp[] {
  return [
    { key: 'sp_buffet', make: buffetTable, x: BUFFET.x + BUFFET.w / 2, y: BUFFET.y + BUFFET.h + 2, frames: 3, anim: 'flame' },
    { key: 'sp_champ', make: champagneTower, x: CHAMPAGNE.x + CHAMPAGNE.w / 2, y: CHAMPAGNE.y + CHAMPAGNE.h + 2, frames: 3, anim: 'flame' },
    { key: 'sp_clock', make: grandfatherClock, x: CLOCK.x + CLOCK.w / 2, y: CLOCK.y + CLOCK.h + 1, frames: 3, anim: 'swing' },
    { key: 'sp_candL', make: candelabra, x: PODIUM.x, y: PODIUM.y + PODIUM.h, frames: 3, anim: 'flame' },
    { key: 'sp_candR', make: candelabra, x: PODIUM.x + PODIUM.w, y: PODIUM.y + PODIUM.h, frames: 3, anim: 'flame' },
    ...MUSICIANS.map((m, i): BallProp => ({ key: `sp_mus${i}`, make: (f) => musician(i, f), x: m.x, y: m.y, frames: 2, anim: 'beat', phase: i % 2 })),
    ...TABLES.map((t, i): BallProp => ({ key: `sp_table${i}`, make: (f) => chandelierTable(i, f), x: t.x, y: t.y + 1, frames: 3, anim: 'flame' })),
    ...DECOR.map((t, i): BallProp => ({ key: `sp_decor${i}`, make: () => (i === 1 ? flowerVase() : column(60 + i)), x: t.x, y: t.y + 2, frames: 1 })),
  ];
}

/** Mitte der Tanzfläche – um sie drehen sich die Tanzpaare (nur TV) */
export const DANCE_CENTER = { x: DANCEFLOOR.x + DANCEFLOOR.w / 2, y: DANCEFLOOR.y + DANCEFLOOR.h / 2 + 8 };

/** Alles flach in einem Bild (Handy-Karte) */
export function paintBallroomFlat(): Pix {
  const p = new Pix(SPION.W, SPION.H);
  paintBallroom(p);
  const objs = ballProps().map((o) => ({ pix: o.make(0), x: o.x, y: o.y }));
  objs.sort((a, b) => a.y - b.y);
  for (const o of objs) p.draw(o.pix, Math.round(o.x - o.pix.w / 2), Math.round(o.y - o.pix.h));
  return p;
}
