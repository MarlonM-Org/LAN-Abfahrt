import { KART, type Track, type TrackDef, project } from '../../shared/kart';
import { C } from './palette';
import { Pix, rng } from './pix';
import { buoy } from './props2';
import { paintWater } from './ground';
import * as D from './kartDeko';

// ------------------------------------------------------------------ Strecke

/** Zeichnet die geschlossene Mittellinie als dicken Strich auf eine Maske (harte Kanten) */
function strokeMask(track: Track, w: number, h: number, width: number): Pix {
  const m = new Pix(w, h);
  const g = m.g;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.strokeStyle = '#000';
  g.lineWidth = width;
  g.beginPath();
  track.samples.forEach((s, i) => (i ? g.lineTo(s.x, s.y) : g.moveTo(s.x, s.y)));
  g.closePath();
  g.stroke();
  const img = g.getImageData(0, 0, w, h);
  for (let i = 3; i < img.data.length; i += 4) img.data[i] = img.data[i] > 110 ? 255 : 0;
  g.putImageData(img, 0, 0);
  return m;
}

function masked(p: Pix, mask: Pix, texture: (m: Pix) => void) {
  mask.overlayOn(() => texture(mask));
  p.draw(mask, 0, 0);
}

/** Kachel über die ganze Fläche legen (Untergrund innerhalb der Welt = Gelände außerhalb, ohne Naht) */
function tile(p: Pix, t: Pix) {
  for (let y = 0; y < p.h; y += t.h) for (let x = 0; x < p.w; x += t.w) p.draw(t, x, y);
}

/** Spiegelbild (links/rechts) */
function mirrored(src: Pix): Pix {
  const p = new Pix(src.w, src.h);
  p.draw(src, 0, 0, true);
  return p;
}

const THEME = {
  city: { road: D.CITY.road, roadDark: D.CITY.roadDark, roadLight: D.CITY.roadLight, curb: ['#ff4fb0', '#ece8f6'], edge: 'rgba(236,232,246,0.55)', dash: 'rgba(236,232,246,0.5)' },
  harbor: { road: '#6f6b75', roadDark: '#5c5862', roadLight: '#88848e', curb: [C.red, C.white], edge: 'rgba(253,247,234,0.7)', dash: '' },
  pass: { road: D.ALP.road, roadDark: D.ALP.roadDark, roadLight: D.ALP.roadLight, curb: [C.red, C.white], edge: 'rgba(250,250,250,0.75)', dash: 'rgba(250,250,250,0.7)' },
} as const;

/** Farbe der Partikel, wenn ein Kart neben der Fahrbahn fährt (Spritzwasser, Pflaster, Schotter) */
export const OFFROAD_DUST: Record<TrackDef['theme'], string> = { city: '#8fb4e0', harbor: '#bdb8ae', pass: '#b8b2a6' };

/** Aufrecht stehende Deko (Hochhaus, Tanne …) mit Fußpunkt in Weltkoordinaten – für die Verfolger-Ansicht als Billboard */
export interface KartProp {
  x: number;
  y: number;
  img: Pix;
  /** Flackernde Leuchtreklame: Bild mit ausgeschalteten Röhren und Takt (siehe `neonOff`) */
  off?: Pix;
  seed?: number;
}

/** Bewegte Kleinigkeiten für die Szene (TV-Draufsicht) */
export interface KartFx {
  /** Flackernde Schilder: Aus-Variante (linke obere Ecke in Weltkoordinaten) wird kurz darübergelegt */
  flicker: { x: number; y: number; off: Pix; seed: number }[];
  /** Kamine (Rauch) */
  smoke: { x: number; y: number }[];
}

/** Komplette Strecke als Hintergrundbild (480 × 270) */
export function paintKartTrack(track: Track, W: number, H: number): Pix {
  return paintKartScene(track, W, H).ground;
}

/**
 * Strecke als Bodentextur plus aufrecht stehende Deko getrennt (Mode-7-Ansicht).
 * Mit `flat = true` wird alles in den Boden gemalt (Draufsicht auf dem TV).
 */
export function paintKartScene(track: Track, W: number, H: number, flat = true): { ground: Pix; props: KartProp[]; fx: KartFx } {
  const props: KartProp[] = [];
  const fx: KartFx = { flicker: [], smoke: [] };
  const p = new Pix(W, H);
  const theme = track.def.theme;
  const T = THEME[theme];
  const r = rng(900 + track.samples.length);
  const half = track.half;
  const band = half + KART.SAND;
  const S = track.samples;
  const n = S.length;
  const L = track.length;
  /** Normale (nach rechts zur Fahrtrichtung) und Punkt im Abstand d neben Sample i */
  const side = (i: number, d: number) => {
    const s = S[((i % n) + n) % n];
    return { x: s.x + Math.cos(s.a + Math.PI / 2) * d, y: s.y + Math.sin(s.a + Math.PI / 2) * d };
  };
  const curvAt = (i: number) => {
    const a = S[(i + 4) % n].a - S[(i - 4 + n) % n].a;
    return Math.atan2(Math.sin(a), Math.cos(a));
  };

  // 1) Untergrund
  if (theme === 'city') {
    tile(p, D.cityTile(961));
  } else if (theme === 'harbor') {
    paintWater(p, 0, 0, W, H, 911);
    for (let y = 0; y < H; y += 3) for (let x = (y * 7) % 11; x < W; x += 11) if (r() < 0.25) p.hline(x, y, 3, C.waterLight);
  } else {
    tile(p, D.meadowTile(971));
  }

  // 2) Randstreifen (bremst): Gehweg / Kaimauer / Schotter
  const bandMask = strokeMask(track, W, H, band * 2);
  if (theme === 'city') {
    masked(p, bandMask, (m) => {
      m.rect(0, 0, W, H, D.CITY.walk);
      for (let y = 0; y < H; y += 6) m.hline(0, y, W, D.CITY.walkDark);
      for (let x = 0; x < W; x += 6) m.vline(x, 0, H, D.CITY.walkDark);
      m.speckle(0, 0, W, H, D.CITY.walkLight, (W * H) / 14, r);
      m.speckle(0, 0, W, H, D.CITY.walkDark, (W * H) / 30, r);
    });
    // Bordstein: 1 px heller Ring um die Fahrbahn
    masked(p, strokeMask(track, W, H, half * 2 + 2), (m) => m.rect(0, 0, W, H, D.CITY.curb));
  } else if (theme === 'harbor') {
    masked(p, bandMask, (m) => {
      m.rect(0, 0, W, H, C.stone);
      for (let y = 0; y < H; y += 5) {
        const off = (y / 5) % 2 ? 4 : 0;
        for (let x = -off; x < W; x += 8) {
          m.rect(x, y, 7, 4, r() < 0.5 ? C.stone : C.stoneLight);
          m.hline(x, y + 4, 8, C.stoneDark).vline(x + 7, y, 4, C.stoneDark);
        }
      }
    });
    const edge = strokeMask(track, W, H, band * 2 + 4);
    edge.overlayOn(() => edge.rect(0, 0, W, H, '#5e5a54'));
    // Kante unter die Pflastersteine legen
    const cut = new Pix(W, H);
    cut.draw(edge, 0, 0);
    cut.g.globalCompositeOperation = 'destination-out';
    cut.draw(strokeMask(track, W, H, band * 2), 0, 0);
    cut.g.globalCompositeOperation = 'source-over';
    p.draw(cut, 0, 0);
  } else {
    masked(p, bandMask, (m) => {
      m.rect(0, 0, W, H, D.ALP.gravel);
      m.speckle(0, 0, W, H, D.ALP.gravelLight, (W * H) / 7, r);
      m.speckle(0, 0, W, H, D.ALP.gravelDark, (W * H) / 9, r);
    });
    // Schneereste am äußeren Rand des Schotters und vom Räumen aufgeschobene Schneewälle hinter der Leitplanke
    for (let i = 0; i < n; i += 3) {
      for (const sd of [-1, 1]) {
        if (r() < 0.45) {
          const q = side(i, sd * (band - 2 - r() * 3));
          if (project(track, q.x, q.y).dist > half + 4) p.ellipse(q.x, q.y, 1.5 + r() * 2.5, 1 + r() * 1.2, r() < 0.3 ? D.ALP.snowShade : D.ALP.snow);
        }
        if (r() < 0.3) {
          const q = side(i, sd * (band + 5 + r() * 4));
          if (project(track, q.x, q.y).dist > band + 2) {
            const rx = 3 + r() * 4;
            p.ellipse(q.x, q.y + 1, rx, 2, D.ALP.snowShade).ellipse(q.x, q.y, rx, 2, D.ALP.snow);
          }
        }
      }
    }
  }

  // 3) Fahrbahn
  masked(p, strokeMask(track, W, H, half * 2), (m) => {
    m.rect(0, 0, W, H, T.road);
    m.speckle(0, 0, W, H, T.roadDark, (W * H) / 9, r);
    m.speckle(0, 0, W, H, T.roadLight, (W * H) / 16, r);
    if (theme === 'city') {
      // nasser Asphalt: dunkle Schlieren
      for (let i = 0; i < 140; i++) m.hline(r() * W, r() * H, 3 + r() * 8, D.CITY.roadDark);
    }
  });

  // 4) Curbs in Kurven, weiße Linie auf Geraden, (Stadt/Pass) gestrichelte Mittellinie
  const startClear = 46;
  for (let i = 0; i < n; i++) {
    const s = S[i];
    const curv = Math.abs(curvAt(i));
    const nx = Math.cos(s.a + Math.PI / 2);
    const ny = Math.sin(s.a + Math.PI / 2);
    for (const sd of [-1, 1]) {
      for (const d of [half - 2, half - 1]) {
        const x = s.x + nx * sd * d;
        const y = s.y + ny * sd * d;
        if (curv > 0.32) p.rect(x - 1, y - 1, 2, 2, Math.floor(s.s / 5) % 2 ? T.curb[0] : T.curb[1]);
        else if (d === half - 2) p.px(x, y, T.edge);
      }
    }
    if (T.dash && curv < 0.25 && s.s > 14 && s.s < L - startClear && Math.floor(s.s / 7) % 2 === 0) p.px(s.x, s.y, T.dash);
  }

  // 4b) Bande: Geländer (Stadt), Leitplanke (Pass) – dort ist Schluss
  if (theme !== 'harbor') {
    for (let i = 0; i < n; i++) {
      for (const sd of [-1, 1]) {
        const q = side(i, sd * (band + 1.5));
        if (project(track, q.x, q.y).dist < band) continue;
        if (theme === 'city') {
          p.px(q.x, q.y, D.CITY.rail);
          if (i % 6 === 0) p.rect(q.x - 1, q.y - 1, 2, 2, '#a9a6c0');
        } else {
          const o = side(i, sd * (band + 2.5));
          p.px(q.x, q.y, D.ALP.rail).px(o.x, o.y, D.ALP.railDark);
          if (i % 5 === 0) p.rect(o.x, o.y, 1, 2, '#4d5158');
        }
      }
    }
  }

  // 5) Start/Ziel (Schachbrett) + Startaufstellung
  const s0 = S[0];
  const tx = Math.cos(s0.a);
  const ty = Math.sin(s0.a);
  const nx = -ty;
  const ny = tx;
  for (let k = -half + 1; k < half - 1; k += 2) {
    for (let row = 0; row < 3; row++) {
      const col = (Math.floor(k / 2) + row) % 2 ? C.outline : C.white;
      p.rect(s0.x + nx * k + tx * (row * 2 - 3), s0.y + ny * k + ty * (row * 2 - 3), 2, 2, col);
    }
  }
  for (const g of track.grid) {
    const gx = Math.cos(g.a);
    const gy = Math.sin(g.a);
    for (let k = -4; k <= 4; k++) p.px(g.x + gx * 6 - gy * k, g.y + gy * 6 + gx * k, 'rgba(253,247,234,0.75)');
  }

  // 6) Deko neben der Strecke
  const free = (x: number, y: number, rad: number) => project(track, x, y).dist > band + rad;
  const spots: { x: number; y: number; r: number }[] = [];
  /** Neue Strecken: erst sammeln, dann von hinten nach vorn malen (Hafen malt wie bisher sofort) */
  const later: (KartProp & { tall: boolean })[] = [];
  /** Grundflächen der neuen Strecken: Deko darf sich verdecken (Häuserreihen, Waldstücke), aber nicht auf demselben Fleck stehen */
  const feet: { x0: number; y0: number; x1: number; y1: number }[] = [];
  const place = (img: Pix, x: number, y: number, rad: number, tall: boolean, extra: Partial<KartProp> = {}) => {
    const cy = y - img.h / 2;
    if (theme !== 'harbor') {
      const hw = img.w / 2;
      if (x - hw < 1 || x + hw > W - 1 || y > H - 1 || y - img.h < 20) return false;
      // Fuß, Mitte und Oberkante (links, Mitte, rechts) müssen neben der Bande liegen – nichts verdeckt die Fahrbahn
      for (const fy of [y, cy, y - img.h + 3]) for (const dx of [-hw + 2, 0, hw - 2]) if (!free(x + dx, fy, dx ? 1 : rad)) return false;
      const d = Math.max(4, Math.min(img.h * 0.4, img.w * 0.5));
      const f = { x0: x - hw + 1, x1: x + hw - 1, y0: y - d, y1: y + 1 };
      if (feet.some((o) => f.x0 < o.x1 && f.x1 > o.x0 && f.y0 < o.y1 && f.y1 > o.y0)) return false;
      if (spots.some((o) => Math.hypot(o.x - x, o.y - (y - d / 2)) < o.r + Math.max(hw, d / 2))) return false;
      feet.push(f);
      later.push({ x, y, img, tall, ...extra });
      return true;
    }
    if (spots.some((o) => Math.hypot(o.x - x, o.y - cy) < o.r + Math.max(img.w, img.h) / 2)) return false;
    if (x - img.w / 2 < 2 || x + img.w / 2 > W - 2 || y > H - 2) return false;
    if (y - img.h < 20 || !free(x, y, rad) || !free(x, y - img.h / 2, Math.max(rad, img.w / 2)) || !free(x, y - img.h + 4, rad)) return false;
    if (tall && !flat) props.push({ x, y, img });
    else p.draw(img, x - img.w / 2, y - img.h);
    spots.push({ x, y: cy, r: Math.max(img.w, img.h) / 2 - 4 });
    return true;
  };
  // `tall`: steht aufrecht (wird in der Verfolger-Ansicht als Billboard gezeichnet)
  const scatter = (count: number, make: (i: number) => Pix, rad: number, tall = true, region = { x: 0, y: 24, w: W, h: H - 24 }) => {
    let placed = 0;
    for (let tries = 0; tries < count * 30 && placed < count; tries++) {
      const x = region.x + r() * region.w;
      const y = region.y + r() * region.h;
      if (place(make(placed), x, y, rad, tall)) placed++;
    }
  };

  if (theme === 'city') {
    paintCity();
  } else if (theme === 'harbor') {
    scatter(5, (i) => boat(['#e0503f', '#3f8fe0', '#f2c33a', '#f4efe2', '#46b04a'][i % 5]), 16);
    scatter(6, () => buoy(), 7);
    // Kisten und Poller auf der Kaimauer
    for (let i = 0; i < n; i += 37) {
      const s = S[i];
      const sd = i % 74 === 0 ? 1 : -1;
      const d = half + KART.SAND - 4;
      const x = s.x + Math.cos(s.a + Math.PI / 2) * sd * d;
      const y = s.y + Math.sin(s.a + Math.PI / 2) * sd * d;
      if (project(track, x, y).dist > half + 5) p.disc(x, y, 2.2, '#3a3440').px(x - 1, y - 1, '#7f7b73');
    }
  } else {
    paintPass();
  }

  // Gesammelte Deko von hinten nach vorn: flach in den Boden, aufrecht als Billboard (bzw. auf dem TV ebenfalls in den Boden)
  if (later.length) {
    later.sort((a, b) => a.y - b.y);
    if (flat && theme === 'city') {
      // Nasse Straße: aufrechte Deko spiegelt sich (gestaucht, halbtransparent) unter dem Fußpunkt
      for (const o of later) if (o.tall) reflect(p, o.img, o.x, o.y, 0.22);
    }
    for (const o of later) {
      const left = Math.round(o.x - o.img.w / 2);
      const top = Math.round(o.y - o.img.h);
      if (o.tall && !flat) props.push({ x: o.x, y: o.y, img: o.img, off: o.off, seed: o.seed });
      else {
        p.draw(o.img, left, top);
        if (o.off && o.seed !== undefined) fx.flicker.push({ x: left, y: top, off: o.off, seed: o.seed });
      }
    }
  }
  // Fahrersicht: Rand außerhalb der Welt (Häuserzeilen bzw. Waldrand), damit der Blick nach außen nicht ins Leere geht
  if (!flat && theme !== 'harbor') rim();
  return { ground: p, props, fx };

  function rim() {
    const rr = rng(4242);
    const pts: { x: number; y: number }[] = [];
    const step = theme === 'city' ? 32 : 18;
    for (let x = -40; x <= W + 40; x += step) pts.push({ x, y: -14 - rr() * 20 }, { x: x + step / 2, y: H + 14 + rr() * 20 });
    for (let y = 10; y <= H - 10; y += step) pts.push({ x: -14 - rr() * 20, y }, { x: W + 14 + rr() * 20, y: y + step / 2 });
    pts.forEach((q, i) => {
      // Waldrand mit Lücken – dahinter sieht man die Berge
      if (theme === 'pass' && rr() < 0.3) return;
      if (theme === 'city') {
        const w = 28 + Math.floor(rr() * 18);
        const h = 50 + Math.floor(rr() * 50);
        const sign = rr() < 0.4 ? { text: ['HOTEL', 'BAR', 'KINO', 'PIXEL', 'TANZ', '24H'][i % 6], color: Object.values(D.NEON)[i % 6], roof: rr() < 0.5 } : undefined;
        props.push({ x: q.x, y: q.y, img: D.tower(200 + i, w, h, { sign }) });
      } else {
        const img = rr() < 0.12 ? D.boulder(60 + i, 14, 10, rr() < 0.5) : D.fir(100 + (i % 12), 22 + Math.floor(rr() * 22), i % 3 === 0);
        props.push({ x: q.x, y: q.y, img });
      }
    });
  }

  // ---------------------------------------------------------------- Neon-City
  function paintCity() {
    const N = D.NEON;
    const colors = [N.pink, N.cyan, N.violet, N.yellow, N.green, N.orange];
    // Pfützen mit Neon-Spiegelung (auch auf der Fahrbahn – nur Optik)
    for (let i = 0; i < 16; i++) {
      const x = 8 + r() * (W - 16);
      const y = 26 + r() * (H - 30);
      const rx = 4 + r() * 7;
      const ry = 1.6 + r() * 1.4;
      p.ellipse(x, y, rx, ry, 'rgba(18,14,32,0.55)');
      p.hline(x - rx * 0.5, y - 0.5, rx * 0.6, colors[i % colors.length] + '66');
      p.hline(x - rx * 0.1, y + 0.6, rx * 0.4, colors[(i + 2) % colors.length] + '44');
    }
    // Zebrastreifen auf der geradesten Stelle (fern von Start und Item-Boxen) mit Ampeln auf beiden Seiten
    let best = -1;
    let bestC = Infinity;
    for (let i = Math.floor(n * 0.36); i < Math.floor(n * 0.6); i++) {
      if (track.def.boxRows.some((f) => Math.abs(f - i / n) < 0.06)) continue;
      let c = 0;
      for (let k = -6; k <= 6; k++) c += Math.abs(curvAt(i + k));
      if (c < bestC) (bestC = c), (best = i);
    }
    if (best >= 0) {
      const s = S[best];
      const fx2 = Math.cos(s.a);
      const fy2 = Math.sin(s.a);
      const nx2 = -fy2;
      const ny2 = fx2;
      for (let u = -4; u <= 4; u += 0.5) {
        for (let v = -half + 3; v <= half - 3; v += 0.5) {
          if (D.zebraOn(v + half)) p.px(s.x + fx2 * u + nx2 * v, s.y + fy2 * u + ny2 * v, '#e8e4f2');
        }
      }
      for (const sd of [-1, 1]) {
        const q = side(best + sd * 3, sd * (band + 4));
        place(D.trafficLight('green'), q.x, q.y, 2, true);
      }
    }
    // Ampeln am Start
    for (const sd of [-1, 1]) {
      const q = side(n - 4, sd * (band + 4));
      place(D.trafficLight(sd < 0 ? 'green' : 'red'), q.x, q.y, 2, true);
    }
    // Straßenlaternen entlang der Strecke, Licht fällt auf Gehweg und Fahrbahn
    const lampL = D.streetLamp();
    const lampR = mirrored(lampL);
    for (let s = 30; s < L - 20; s += 58) {
      const i = Math.round((s / L) * n);
      for (const sd of i % 2 ? [1, -1] : [-1, 1]) {
        const q = side(i, sd * (band + 4));
        // Kopf zur Fahrbahn hin
        const toRoad = S[i].x - q.x;
        if (place(toRoad < 0 ? lampR : lampL, q.x, q.y, 2, true)) {
          const g = side(i, sd * (band - 9));
          D.glow(p, g.x, g.y, 18, 11, D.CITY.lamp, 0.32);
          break;
        }
      }
    }
    // Hochhäuser mit Leuchtschrift (größte zuerst), dazwischen niedrigere Blocks
    const signs = ['HOTEL', 'KINO', 'BAR', 'DISKO', 'NUDELN', 'PIXEL', 'KARAOKE', 'TANZ', '24H', 'ARKADE'];
    let si = 0;
    for (let k = 0; k < 26; k++) {
      const w = 26 + Math.floor(r() * 16);
      const h = Math.max(30, 96 - k * 3 - Math.floor(r() * 14));
      const hasSign = k % 3 !== 2;
      const sign = hasSign ? { text: signs[si % signs.length], color: colors[(si * 2 + k) % colors.length], roof: k % 4 === 1 } : undefined;
      const seed = 5 + k * 13;
      const img = D.tower(seed, w, h, { sign });
      const broken = hasSign && k % 4 === 0;
      const extra = broken ? { off: D.tower(seed, w, h, { sign, on: false }), seed: 3 + k * 7 } : {};
      for (let tries = 0; tries < 70; tries++) {
        const x = r() * W;
        const y = 34 + r() * (H - 34);
        if (place(img, x, y, 6, true, extra)) {
          if (sign) {
            si++;
            D.glow(p, x, y + 2, w * 0.7, 6, sign.color, 0.22);
          }
          break;
        }
      }
    }
    // Leuchtreklame an Masten
    const poleTexts = ['KINO', 'BAR', 'TANZ', 'NUDELN', '24H'];
    poleTexts.forEach((text, k) => {
      const col = colors[(k * 2 + 1) % colors.length];
      for (let tries = 0; tries < 50; tries++) {
        const x = r() * W;
        const y = 30 + r() * (H - 30);
        const broken = k % 2 === 1;
        const extra = broken ? { off: D.neonPole(text, col, false), seed: 41 + k * 5 } : {};
        if (place(D.neonPole(text, col), x, y, 3, true, extra)) {
          D.glow(p, x, y + 1, 12, 5, col, 0.28);
          break;
        }
      }
    });
    // Imbiss
    for (let tries = 0; tries < 60; tries++) {
      const x = r() * W;
      const y = 30 + r() * (H - 30);
      if (place(D.kiosk(N.orange), x, y, 8, true, { off: D.kiosk(N.orange, false), seed: 77 })) {
        D.glow(p, x, y + 2, 18, 6, N.orange, 0.2);
        break;
      }
    }
    scatter(4, () => D.hydrant(), 3, false);
  }

  // ---------------------------------------------------------------- Bergpass
  function paintPass() {
    const lk = lake(p, track);
    if (lk) spots.push({ x: lk.x + lk.w / 2, y: lk.y + lk.h / 2, r: Math.max(lk.w, lk.h) / 2 + 2 });
    // Schneeflecken und Geröll auf der Wiese
    for (let i = 0, k = 0; i < 400 && k < 22; i++) {
      const x = r() * W;
      const y = 24 + r() * (H - 24);
      const w = 8 + r() * 12;
      if (!free(x, y, w / 2 + 2) || (lk && x > lk.x - 6 && x < lk.x + lk.w + 6 && y > lk.y - 6 && y < lk.y + lk.h + 6)) continue;
      if (k % 3 === 2) {
        for (let j = 0; j < 7; j++) p.rect(x + (r() - 0.5) * w, y + (r() - 0.5) * w * 0.4, 2, 1, r() < 0.5 ? D.ALP.rockLight : D.ALP.rockDark);
      } else D.snowPatch(p, x, y, w, 500 + k);
      k++;
    }
    // Kapelle und Almhütte (mit Rauch aus dem Kamin)
    for (let tries = 0; tries < 200; tries++) {
      if (place(D.chapel(), r() * W, 40 + r() * (H - 40), 8, true)) break;
    }
    const hut = D.alpHut();
    for (let tries = 0; tries < 200; tries++) {
      const x = r() * W;
      const y = 40 + r() * (H - 40);
      if (place(hut.img, x, y, 12, true)) {
        fx.smoke.push({ x: x - hut.img.w / 2 + hut.chimney.x, y: y - hut.img.h + hut.chimney.y });
        break;
      }
    }
    // Kühe auf der Weide (in Grüppchen)
    const cows: Pix[] = [];
    for (let i = 0; i < 6; i++) cows.push(i % 3 === 1 ? mirrored(D.cow(i)) : D.cow(i));
    let herd: { x: number; y: number } | null = null;
    for (let i = 0, placed = 0; i < 300 && placed < 6; i++) {
      const h0: { x: number; y: number } | null = placed % 3 ? herd : null;
      const x: number = h0 ? h0.x + (r() - 0.5) * 50 : r() * W;
      const y: number = h0 ? h0.y + (r() - 0.5) * 30 : 30 + r() * (H - 30);
      if (place(cows[placed], x, y, 4, true)) {
        if (placed % 3 === 0) herd = { x, y };
        placed++;
      }
    }
    // Wegweiser
    for (let tries = 0; tries < 100; tries++) {
      if (place(D.signpost('PASS 2104 M'), r() * W, 30 + r() * (H - 30), 3, true)) break;
    }
    // Schneestangen an den Außenseiten der Kurven
    const pole = D.snowPole();
    for (let i = 0; i < n; i += 8) {
      const c = curvAt(i);
      if (Math.abs(c) < 0.35) continue;
      for (const d of [band + 4, band + 4 + pole.h * 0.8]) {
        const q = side(i, -Math.sign(c) * d);
        if (place(pole, q.x, q.y, 1, true)) break;
      }
    }
    // Felsen und Tannen
    for (let i = 0; i < 7; i++) {
      const w = 10 + Math.floor(r() * 10);
      const img = D.boulder(i, w, Math.round(w * 0.7), i % 2 === 0);
      for (let tries = 0; tries < 30; tries++) if (place(img, r() * W, 30 + r() * (H - 30), 3, true)) break;
    }
    // Tannen: kleine Waldstücke und einzelne Bäume
    const firs = Array.from({ length: 10 }, (_, i) => D.fir(i + 3, 16 + ((i * 7) % 6) * 6, i % 3 === 0));
    for (let c = 0; c < 7; c++) {
      const cx = r() * W;
      const cyy = 40 + r() * (H - 40);
      for (let k = 0, got = 0; k < 40 && got < 6; k++) {
        if (place(firs[Math.floor(r() * firs.length)], cx + (r() - 0.5) * 50, cyy + (r() - 0.5) * 34, 3, true)) got++;
      }
    }
    scatter(12, () => firs[Math.floor(r() * firs.length)], 3);
  }
}

/** Gespiegelte, gestauchte Kopie unter dem Fußpunkt (nasse Straße) */
function reflect(p: Pix, img: Pix, x: number, y: number, alpha: number) {
  const g = p.g;
  const h = Math.round(img.h * 0.5);
  g.save();
  g.globalAlpha = alpha;
  g.translate(Math.round(x - img.w / 2), Math.round(y));
  g.scale(1, -1);
  g.drawImage(img.canvas, 0, 0, img.w, img.h, 0, -h, img.w, h);
  g.restore();
}

/** Kachel (32 × 32) für das Gelände außerhalb der 480 × 270-Welt (Mode-7-Ansicht bis zum Horizont) */
export function paintKartOutside(theme: TrackDef['theme']): Pix {
  if (theme === 'city') return D.cityTile(961);
  if (theme === 'pass') return D.meadowTile(971);
  const p = new Pix(32, 32);
  const r = rng(950);
  p.rect(0, 0, 32, 32, C.waterDark);
  p.speckle(0, 0, 32, 32, C.water, 40, r, 2);
  p.speckle(0, 0, 32, 32, C.waterLight, 14, r, 3);
  return p;
}

function boat(color: string): Pix {
  const p = new Pix(30, 14);
  p.ellipse(15, 7, 14, 5.5, color);
  p.overlayOn(() => {
    p.ellipse(15, 7, 11, 3.5, '#b8783f');
    p.hline(4, 7, 22, '#8d5629');
  });
  p.rect(12, 4, 6, 6, C.white);
  p.outline(C.outline);
  const out = new Pix(30, 18);
  out.ellipse(15, 13, 15, 4, 'rgba(234,248,255,0.5)');
  out.draw(p, 0, 2);
  return out;
}

/** Bergsee im Innenfeld des Bergpasses: größtes freies Rechteck (auf 6-px-Raster) suchen, darin ein See mit Ufersteinen */
function lake(p: Pix, track: Track): { x: number; y: number; w: number; h: number } | null {
  const band = track.half + KART.SAND + 8;
  const G = 6;
  const cols = Math.floor(p.w / G);
  const rows = Math.floor(p.h / G);
  const ok: boolean[][] = [];
  for (let j = 0; j < rows; j++) {
    ok.push([]);
    for (let i = 0; i < cols; i++) ok[j].push(j * G > 40 && project(track, i * G + G / 2, j * G + G / 2).dist > band);
  }
  let best = { i: 0, j: 0, w: 0, h: 0 };
  const score = (w: number, h: number) => Math.min(w, 22) * Math.min(h, 11);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      let maxW = Infinity;
      for (let h = 1; j + h - 1 < rows; h++) {
        let w = 0;
        while (i + w < cols && w < maxW && ok[j + h - 1][i + w]) w++;
        maxW = w;
        if (!w) break;
        if (h >= 5 && score(w, h) > score(best.w, best.h)) best = { i, j, w, h };
      }
    }
  }
  if (!best.w) return null;
  const w = Math.min(best.w, 22) * G - 8;
  const h = Math.min(best.h, 11) * G - 8;
  const x = best.i * G + Math.floor((best.w * G - w) / 2);
  const y = best.j * G + Math.floor((best.h * G - h) / 2);
  const r = rng(931);
  const cx = x + w / 2;
  const cy = y + h / 2;
  // Form: zwei überlappende Ellipsen, darum ein Rand aus Kies und Steinen
  const blobs: [number, number, number, number][] = [
    [cx - w * 0.12, cy + h * 0.04, w * 0.4, h * 0.44],
    [cx + w * 0.16, cy - h * 0.04, w * 0.36, h * 0.4],
  ];
  const m = new Pix(p.w, p.h);
  for (const [bx, by, rx, ry] of blobs) m.ellipse(bx, by, rx + 3, ry + 3, D.ALP.gravel);
  m.overlayOn(() => m.speckle(x - 6, y - 6, w + 12, h + 12, D.ALP.gravelLight, (w * h) / 6, r));
  m.outline(C.outline);
  p.draw(m, 0, 0);
  const water = new Pix(p.w, p.h);
  for (const [bx, by, rx, ry] of blobs) water.ellipse(bx, by, rx, ry, D.ALP.lake);
  water.overlayOn(() => {
    for (const [bx, by, rx, ry] of blobs) water.ellipse(bx + 2, by + 2, rx * 0.7, ry * 0.65, D.ALP.lakeDeep);
    // Spiegelung von Bergen und Wellen
    for (let i = 0; i < (w * h) / 40; i++) water.hline(x + r() * w, y + r() * h, 2 + r() * 4, r() < 0.6 ? D.ALP.lakeLight : D.ALP.lake);
    // Eisrand am Nordufer
    for (const [bx, by, rx, ry] of blobs) water.ellipse(bx, by - ry + 1, rx * 0.6, 1.6, '#e6f2f7');
  });
  p.draw(water, 0, 0);
  // Steine und Schilf am Ufer
  for (let i = 0; i < 14; i++) {
    const a = r() * Math.PI * 2;
    const [bx, by, rx, ry] = blobs[i % 2];
    const sx = bx + Math.cos(a) * (rx + 2);
    const sy = by + Math.sin(a) * (ry + 2);
    if (i % 3 === 0 && Math.sin(a) > 0) p.vline(sx, sy - 3, 3, '#5a8a3a').vline(sx + 1, sy - 2, 2, '#7aa84a');
    else p.rect(sx - 1, sy - 1, 3, 2, D.ALP.rockLight).hline(sx - 1, sy + 1, 3, D.ALP.rockDark);
  }
  return { x, y, w, h };
}
