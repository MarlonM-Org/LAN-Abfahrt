import type { Look } from './types';

/**
 * Prozedurale Pixel-Figuren (16 × 27) im Cozy-Farm-Look:
 * großer Kopf, Schattierung und automatische dunkle Kontur.
 * Später können hier echte, aus Fotos erzeugte Sprites eingehängt werden.
 */
export const AV_W = 16;
export const AV_H = 27;

export const SKINS = ['#f9d8bd', '#efbf98', '#d79b6a', '#a8693f', '#7a4a2b', '#5a3420'];
export const HAIRS = ['#3a2418', '#6e4426', '#a8642e', '#e2b65a', '#c0442e', '#ece6dc', '#2d2d3a', '#4c7ad8', '#d65a9c', '#4fa36a'];
export const SHIRTS = ['#e0503f', '#3f8fe0', '#46b04a', '#f2c33a', '#9b5fc0', '#f0973a', '#2fb5a5', '#f4efe2', '#3b3b4f', '#f07aa8'];
export const HAIR_STYLES = ['Kurz', 'Lang', 'Stachelig', 'Cap', 'Dutt', 'Zopf', 'Locken', 'Glatze'];
export const BEARDS = ['Kein Bart', '3-Tage', 'Vollbart', 'Schnauzer', 'Kinnbart'];

// ------------------------------------------------------------------ Accessoires (Index 0 = nichts bzw. T-Shirt)
// Gezeichnet wird nach fünf Feldern (Kopf, Augen, Gesicht, Schmuck, Outfit). Wählen kann man aber nur EIN Accessoire
// (Marlon: „eine einzige Auswahl, so wie Haut oder Bart“) – die Liste `ACCESSORIES` fasst alle zusammen, `sanitizeLook`
// lässt höchstens eins stehen.

/** Kopfbedeckung (`Look.hat`) */
export const HATS = ['Kein Hut', 'Zylinder', 'Krone', 'Partyhut', 'Strickmütze', 'Cowboyhut', 'Blumenkranz', 'Schleife', 'Katzenohren', 'Kopfhörer'];
/** Augen (`Look.eyes`) – nur von vorn sichtbar */
export const EYEWEAR = ['Keine', 'Monokel', 'Brille', 'Sonnenbrille', 'Augenklappe', 'Herzbrille'];
/** Gesichts-Deko (`Look.mark`) – nur von vorn sichtbar */
export const MARKS = ['Nichts', 'Nasenring', 'Tribal-Tattoo', 'Sommersprossen', 'Narbe', 'Pflaster', 'Clownsnase', 'Kriegsbemalung'];
/** Schmuck & Halsschmuck (`Look.jewel`) */
export const JEWELS = ['Kein Schmuck', 'Ohrstecker', 'Kreolen', 'Goldkette', 'Perlenkette', 'Fliege', 'Krawatte', 'Schal'];
/** Kleidung (`Look.outfit`) – Hauptfarbe ist die Shirt-Farbe */
export const OUTFITS = ['T-Shirt', 'Sommerkleid', 'Hemd', 'Hoodie', 'Latzhose', 'Sakko', 'Ringelshirt', 'Hawaiihemd', 'Trikot'];

/** Die fünf Accessoire-Felder mit ihren Listen (Editor, Galerie, Tests) */
export const LOOK_EXTRAS = [
  { key: 'hat', label: 'Kopf', names: HATS },
  { key: 'eyes', label: 'Augen', names: EYEWEAR },
  { key: 'mark', label: 'Gesicht', names: MARKS },
  { key: 'jewel', label: 'Schmuck', names: JEWELS },
  { key: 'outfit', label: 'Outfit', names: OUTFITS },
] as const satisfies readonly { key: keyof Look; label: string; names: readonly string[] }[];
export type LookExtraKey = (typeof LOOK_EXTRAS)[number]['key'];

/** Ein Accessoire der Auswahl: Name, Feld und Wert (Index 0 = keins) */
export interface Accessory {
  name: string;
  key: LookExtraKey | null;
  value: number;
}
/** Alle Accessoires in einer Liste – Editor-Zeile „Accessoire“, Zufall, Bots */
export const ACCESSORIES: Accessory[] = [
  { name: 'Keins', key: null, value: 0 },
  ...LOOK_EXTRAS.flatMap((f) => f.names.slice(1).map((name, i) => ({ name, key: f.key, value: i + 1 }))),
];
/** Welches Accessoire trägt die Figur? (0 = keins; bei mehreren – nur alte/Test-Daten – das erste der Liste) */
export function accessoryIndex(look: Partial<Look>): number {
  const i = ACCESSORIES.findIndex((a) => a.key && (look[a.key] ?? 0) === a.value);
  return Math.max(0, i);
}
/** Figur mit genau diesem Accessoire (alle anderen weg) */
export function withAccessory<T extends Partial<Look>>(look: T, index: number): T {
  const a = ACCESSORIES[index] ?? ACCESSORIES[0];
  const out = { ...look, hat: 0, eyes: 0, mark: 0, jewel: 0, outfit: 0 };
  if (a.key) out[a.key] = a.value;
  return out;
}

const OUTLINE = '#2d1b12';
const EYE = '#2d1b12';
const PANTS = '#4a5a86';
const SHOES = '#5b3a24';

/**
 * Zufällige Figur. Accessoire maßvoll: in gut der Hälfte der Fälle keins, sonst eins aus der ganzen Liste.
 * `rnd` nur für Tests (Statistik), sonst `Math.random`.
 */
export function randomLook(rnd: () => number = Math.random): Look {
  const r = (n: number) => Math.floor(rnd() * n);
  const look: Look = { skin: r(SKINS.length), hair: r(HAIRS.length), hairStyle: r(HAIR_STYLES.length), shirt: r(SHIRTS.length), beard: rnd() < 0.3 ? 1 + r(BEARDS.length - 1) : 0 };
  return withAccessory(look, rnd() < 0.55 ? 0 : 1 + r(ACCESSORIES.length - 1));
}

/** Gültige Figur – Werte umgebrochen, Unsinn = 0, höchstens ein Accessoire (das erste der Liste `ACCESSORIES`) */
export function sanitizeLook(look: Partial<Look> | undefined): Look {
  const fix = (v: unknown, n: number) => {
    const i = Math.floor(Number(v));
    return Number.isFinite(i) ? ((i % n) + n) % n : 0;
  };
  const clean: Look = {
    skin: fix(look?.skin, SKINS.length),
    hair: fix(look?.hair, HAIRS.length),
    hairStyle: fix(look?.hairStyle, HAIR_STYLES.length),
    shirt: fix(look?.shirt, SHIRTS.length),
    beard: fix(look?.beard, BEARDS.length),
    hat: fix(look?.hat, HATS.length),
    eyes: fix(look?.eyes, EYEWEAR.length),
    mark: fix(look?.mark, MARKS.length),
    jewel: fix(look?.jewel, JEWELS.length),
    outfit: fix(look?.outfit, OUTFITS.length),
  };
  return withAccessory(clean, accessoryIndex(clean));
}

/**
 * Eindeutiger Schlüssel einer Figur für Texturen/Caches – enthält alle Felder (fehlende Accessoires = 0).
 * Figuren ohne Accessoires behalten ihren bisherigen Schlüssel.
 */
export function lookKey(look: Look): string {
  const base = `${look.skin}_${look.hair}_${look.hairStyle}_${look.shirt}_${look.beard ?? 0}`;
  const ex = [look.hat, look.eyes, look.mark, look.jewel, look.outfit].map((v) => v ?? 0);
  return ex.some((v) => v) ? `${base}_${ex.join('.')}` : base;
}

export function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(f > 1 ? v + (255 - v) * (f - 1) : v * f)));
  const r = ch((n >> 16) & 255);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** Wahrgenommene Helligkeit 0…255 */
function lum(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
}

// Accessoire-Farben (fest, damit jedes Teil auf jeder Shirt-/Haarfarbe erkennbar bleibt)
const GOLD = '#f5c63c';
const GOLD_S = '#c48a22';
const GOLD_L = '#fff2a8';
const WHITE = '#f8f4ea';
const PEARL_S = '#d8d0e4';
const TOPHAT = '#3a3a4e';
const TOPHAT_L = '#6a6a88';
const RED = '#d23a32';
const RED_S = '#9c2622';
const PINK = '#ee5c9c';
const PINK_S = '#b83a72';
const DENIM = '#3d6cb0';
const FRAME = '#262632';
const GLASS = '#bfe6f4';
const INK = '#24304e';
const GREEN = '#4f9a3a';

/**
 * Pose für Animations-Frames – leer = Standbild (Porträts, Listen, alte Texturen bleiben unverändert).
 * Alle Frames entstehen prozedural aus denselben Look-Daten.
 */
export interface AvatarPose {
  /** Oberkörper + Kopf vertikal versetzen (+1 = geduckt, −1 = gestreckt) */
  dy?: number;
  /** Beine: stehen, linken/rechten Fuß anheben (Laufen), angezogen (Sprung) */
  legs?: 'stand' | 'liftL' | 'liftR' | 'tuck';
  /** Arme: hängen, linke/rechte Hand vorn (Laufen), seitlich hoch (Sprung, Treffer), Arme hoch (Jubel) */
  arms?: 'down' | 'swingL' | 'swingR' | 'out' | 'up';
  /** Gesicht: normal, Augen zu (Blinzeln), zugekniffen + Mund auf (Treffer), Grinsen (Jubel) */
  face?: 'normal' | 'blink' | 'hit' | 'happy';
  /** Ansicht: von vorn (Standard) oder von hinten – dann Hinterkopf mit Haaren statt Gesicht (Glatze: glatte Haut) */
  view?: 'front' | 'back';
}

/** Hüte, die den Oberkopf ganz bedecken: Cap, Stachel-Spitzen und Dutt verschwinden darunter */
const COVERING_HATS = new Set([1, 2, 3, 4, 5]);

/**
 * Baut das Pixel-Raster (null = transparent).
 * Reihenfolge: Beine · Kleidung · Arme · Kopf · Gesicht + Gesichts-Deko · Halsschmuck · Frisur · Ohrschmuck · Kopfbedeckung ·
 * hochgereckte Arme · Gesichtsausdruck · Augen-Accessoire · Kontur. Ohne Accessoires (T-Shirt) pixelgleich zur alten Figur.
 */
export function avatarGrid(look: Look, pose: AvatarPose = {}): (string | null)[][] {
  const g: (string | null)[][] = Array.from({ length: AV_H }, () => Array<string | null>(AV_W).fill(null));
  const set = (x: number, y: number, c: string) => {
    if (x >= 0 && y >= 0 && x < AV_W && y < AV_H) g[y][x] = c;
  };
  const rect = (x: number, y: number, w: number, h: number, c: string) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, c);
  };
  const pts = (list: number[][], dy: number, c: string) => {
    for (const [x, y] of list) set(x, dy + y, c);
  };

  const skin = SKINS[look.skin] ?? SKINS[0];
  const skinS = shade(skin, 0.82);
  const skinSoft = shade(skin, 0.92);
  const shirt = SHIRTS[look.shirt] ?? SHIRTS[0];
  const shirtS = shade(shirt, 0.78);
  const shirtL = shade(shirt, 1.18);
  const hair = HAIRS[look.hair] ?? HAIRS[0];
  const hairS = shade(hair, 0.75);
  const hairL = shade(hair, 1.3);
  const Y = 3; // vertikaler Versatz, damit Frisuren oben Platz haben
  const dy = Math.max(-1, Math.min(1, Math.round(pose.dy ?? 0)));
  const U = Y + dy; // Oberkörper + Kopf (Beine bleiben am Boden)
  const legs = pose.legs ?? 'stand';
  const arms = pose.arms ?? 'down';
  const face = pose.face ?? 'normal';
  const back = pose.view === 'back';

  const hat = look.hat ?? 0;
  const eyes = look.eyes ?? 0;
  const mark = look.mark ?? 0;
  const jewel = look.jewel ?? 0;
  const outfit = look.outfit ?? 0;
  const lightShirt = lum(shirt) > 190;
  /** Kontrastfarbe zur Shirt-Farbe (Streifen, Kragen, Hosen …) */
  const contrast = lightShirt ? '#2b3a6b' : WHITE;

  // ---------------------------------------------------------------- Kleidung: Farben je Teil
  /** Ärmel-Pixel i (0 = Schulter … 3+ = Unterarm), `r` = rechte (schattige) Seite */
  const sleeve = (i: number, r: boolean): string => {
    const main = r ? shirtS : shirt;
    const bare = r ? skinS : skin;
    switch (outfit) {
      case 1: // Sommerkleid: Puffärmel, nackte Arme
        return i === 0 ? main : bare;
      case 5: // Sakko: Ärmel in Sakko-Farbe, Manschette
        return i >= 3 ? (r ? shade(WHITE, 0.85) : WHITE) : main;
      case 6: // Ringelshirt: Streifen auch auf den Ärmeln
        return i === 1 || i === 3 ? (r ? shade(contrast, 0.85) : contrast) : main;
      case 7: // Hawaiihemd: kurze Ärmel
        return i <= 1 ? main : bare;
      case 8: // Trikot: kurze Ärmel mit Bündchen
        return i === 0 ? main : i === 1 ? (r ? shade(contrast, 0.85) : contrast) : bare;
      default:
        return main;
    }
  };
  const pants = outfit === 4 ? DENIM : outfit === 5 ? '#34344a' : PANTS;
  const shorts = lightShirt ? '#3b3b4f' : WHITE;
  /** Bein-Reihe i (0 = Hüfte) von n Reihen */
  const legCol = (i: number, n: number): string => {
    if (outfit === 1) return skin; // Kleid: nackte Beine
    if (outfit === 8) return i === 0 ? shorts : i === n - 1 ? shirt : skin; // Trikot: Shorts, Knie, Stutzen
    return pants;
  };
  const hip = outfit === 8 ? shorts : pants;

  // Beine & Schuhe
  const leg = (x: number, lift: number, shoe: number) => {
    const n = 3 - lift;
    for (let i = 0; i < n; i++) rect(x, Y + 19 + i, 3, 1, legCol(i, n));
    set(x + 2, Y + 19, shade(legCol(0, n), 0.8));
    // Kleid: schlanke nackte Beine (2 statt 3 Pixel, die äußere Spalte bleibt frei)
    if (outfit === 1) for (let i = 0; i < n; i++) g[Y + 19 + i][shoe < x ? x : x + 2] = null;
    rect(x, Y + 22 - lift, 3, 1, SHOES);
    set(shoe, Y + 22 - lift, SHOES);
  };
  if (legs === 'tuck') {
    // Sprung: Füße angezogen und leicht gegrätscht
    rect(4, Y + 18, 8, 1, hip);
    leg(3, 1, 2);
    leg(10, 1, 13);
  } else {
    rect(4, Y + 18, 8, 1, hip);
    leg(4, legs === 'liftL' ? 1 : 0, 3);
    leg(9, legs === 'liftR' ? 1 : 0, 12);
  }
  // Gestreckt (Oberkörper höher): Hosenbund nachziehen, damit keine Lücke entsteht
  if (dy < 0) rect(4, Y + 17, 8, -dy, hip);

  // Oberkörper (T-Shirt-Grundform, darauf die Details des Outfits)
  rect(4, U + 12, 8, 6, shirt);
  rect(11, U + 12, 1, 6, shirtS);
  rect(4, U + 17, 8, 1, shirtS);
  rect(5, U + 12, 1, 4, shirtL);
  set(7, U + 12, skinS);
  set(8, U + 12, skinS);
  drawOutfit();

  // Arme (hängend/schwingend; hochgereckte Arme kommen nach der Frisur, damit sie davor liegen)
  const armDown = (x: number, len: number, r: boolean, out = 0) => {
    for (let i = 0; i < len; i++) set(i < 3 ? x : x + out, U + 12 + i, sleeve(i, r));
    set(x + out, U + 12 + len, r ? skinS : skin);
  };
  if (arms === 'down') {
    armDown(3, 4, false);
    armDown(12, 4, true);
  } else if (arms === 'swingL' || arms === 'swingR') {
    // vordere Hand kürzer und etwas nach außen, hintere hängt einen Pixel tiefer
    const l = arms === 'swingL';
    armDown(3, l ? 3 : 5, false, 0);
    armDown(12, l ? 5 : 3, true, 0);
    if (l) set(2, U + 15, skin);
    else set(13, U + 15, skinS);
    if (l) g[U + 15][3] = null;
    else g[U + 15][12] = null;
  }

  // Kopf (abgerundet)
  rect(4, U + 3, 8, 8, skin);
  rect(3, U + 5, 1, 4, skin);
  rect(12, U + 5, 1, 4, skinS);
  rect(5, U + 10, 6, 1, skinSoft);
  rect(11, U + 4, 1, 6, skinSoft);
  g[U + 3][4] = null;
  g[U + 3][11] = null;
  g[U + 10][4] = null;
  g[U + 10][11] = null;
  // Hals
  rect(6, U + 11, 4, 1, skinSoft);

  if (!back) {
    // Gesicht
    set(6, U + 7, EYE);
    set(6, U + 8, EYE);
    set(9, U + 7, EYE);
    set(9, U + 8, EYE);
    set(5, U + 9, '#f0928a');
    set(10, U + 9, '#f0928a');
    set(7, U + 9, shade(skin, 0.7));
    set(8, U + 9, shade(skin, 0.7));

    // Bart (in Haarfarbe)
    const bc = look.beard === 1 ? shade(hair, 1.15) : hair;
    switch (look.beard) {
      case 1: // 3-Tage
        for (const [x, y] of [[4, 9], [5, 10], [7, 10], [9, 10], [11, 9], [6, 10], [10, 10], [8, 10]]) set(x, U + y, bc);
        break;
      case 2: // Vollbart
        rect(4, U + 8, 1, 3, hair);
        rect(11, U + 8, 1, 3, hairS);
        rect(5, U + 10, 6, 2, hair);
        rect(6, U + 9, 1, 1, hair);
        rect(9, U + 9, 1, 1, hair);
        set(7, U + 9, shade(skin, 0.7));
        set(8, U + 9, shade(skin, 0.7));
        break;
      case 3: // Schnauzer
        rect(6, U + 9, 4, 1, hair);
        set(5, U + 9, hairS);
        set(10, U + 9, hairS);
        break;
      case 4: // Kinnbart
        rect(7, U + 10, 2, 2, hair);
        break;
    }

    // Gesichts-Deko (vor der Frisur – Haare dürfen darüber fallen)
    drawMark();
    // Halsschmuck nach Hals und Bart (Ketten, Fliege, Krawatte, Schal – von hinten nur der Schal, der kommt nach der Frisur)
    drawNeckwear();
  }

  // Hut auf dem Kopf: Cap, Stachel-Spitzen und Dutt verschwinden unter Hüten, die den Oberkopf bedecken
  const covered = COVERING_HATS.has(hat);
  const hairStyle = (covered && (look.hairStyle === 2 || look.hairStyle === 4)) || (hat && hat !== 9 && look.hairStyle === 3) ? 0 : look.hairStyle;
  const bald = hairStyle === 7;

  // Kapuze hängt hinten auf dem Rücken (vor der Frisur: langes Haar und Zopf fallen darüber)
  if (back && outfit === 3) {
    rect(4, U + 11, 8, 3, shirtS);
    rect(5, U + 14, 6, 1, shirtS);
    rect(5, U + 11, 6, 1, shade(shirt, 0.6));
    rect(6, U + 12, 4, 2, shade(shirt, 0.6));
    set(4, U + 11, shirt);
    set(11, U + 11, shirt);
  }

  // Frisuren
  const cap = () => {
    rect(4, U + 1, 8, 1, hair);
    rect(3, U + 2, 10, 2, hair);
    rect(3, U + 4, 2, 2, hair);
    rect(11, U + 4, 2, 2, hairS);
    rect(5, U + 4, 6, 1, hair);
    set(6, U + 2, hairL);
    set(7, U + 2, hairL);
    rect(3, U + 3, 10, 1, hairS);
    rect(4, U + 2, 8, 1, hair);
  };
  // Hinterkopf: Haare über dem ganzen Kopf, kein Gesicht (Glatze: glatte Haut mit Glanzpunkt)
  const backHair = () => {
    const style = hairStyle;
    if (style === 7) {
      set(6, U + 4, shade(skin, 1.25));
      set(7, U + 4, shade(skin, 1.15));
      rect(5, U + 9, 6, 1, skinS);
      return;
    }
    if (style === 3) {
      // Cap von hinten: Kappe bis über die Ohren, darunter der Hinterkopf, Verstellband
      rect(5, U + 1, 6, 1, hair);
      rect(3, U + 2, 10, 4, hair);
      rect(11, U + 2, 2, 4, hairS);
      rect(4, U + 6, 8, 1, hairS);
      set(7, U + 6, hairL);
      set(8, U + 6, hairL);
      set(6, U + 2, hairL);
      set(7, U + 1, hairL);
      return;
    }
    rect(4, U + 1, 8, 1, hair);
    rect(3, U + 2, 10, 7, hair);
    rect(4, U + 9, 8, style === 1 ? 4 : 1, hair);
    rect(11, U + 2, 2, 8, hairS);
    set(6, U + 2, hairL);
    set(7, U + 2, hairL);
    set(5, U + 3, hairL);
    set(8, U + 4, hairS);
    set(8, U + 5, hairS);
    set(7, U + 6, hairS);
    if (style === 1) {
      // lang: Haar fällt über den Nacken auf die Schultern
      rect(3, U + 9, 1, 4, hair);
      rect(12, U + 9, 1, 4, hairS);
      set(6, U + 11, hairS);
      set(9, U + 12, hairS);
      set(5, U + 13, hair);
    } else {
      // Nacken: Haaransatz, darunter Haut
      rect(5, U + 10, 6, 1, skinSoft);
    }
    if (style === 2) for (const [x, y] of [[4, 0], [7, 0], [10, 0], [5, 1], [8, 1]]) set(x, U + y, y === 0 ? hair : hairL);
    if (style === 4) {
      rect(6, U - 2, 4, 3, hair);
      set(7, U - 2, hairL);
    }
    if (style === 5) {
      // Zopf: hängt in der Mitte den Rücken hinunter
      rect(7, U + 10, 2, 7, hair);
      set(7, U + 12, hairS);
      set(8, U + 14, hairS);
      set(7, U + 16, hairL);
    }
    if (style === 6) {
      for (const [x, y] of [[2, 3], [2, 6], [13, 3], [13, 6], [5, 0], [9, 0], [3, 8], [12, 8]]) {
        if (covered && y === 0) continue;
        set(x, U + y, hair);
        set(x, U + y + 1, hairS);
      }
    }
  };
  if (back) backHair();
  else switch (hairStyle) {
    case 0: // kurz
      cap();
      set(5, U + 5, hair);
      break;
    case 1: // lang
      cap();
      rect(2, U + 4, 2, 9, hair);
      rect(12, U + 4, 2, 9, hairS);
      set(4, U + 5, hair);
      break;
    case 2: // stachelig
      cap();
      set(4, U, hair);
      set(7, U, hair);
      set(10, U, hair);
      set(5, U + 1, hairL);
      set(8, U + 1, hairL);
      break;
    case 3: {
      // Cap (Mütze in Haarfarbe) mit Schirm
      rect(4, U + 1, 8, 1, hair);
      rect(3, U + 2, 10, 2, hair);
      set(5, U + 2, hairL);
      rect(3, U + 4, 12, 1, hairS);
      set(7, U + 1, hairL);
      break;
    }
    case 4: // Dutt
      cap();
      rect(6, U - 2, 4, 3, hair);
      set(7, U - 2, hairL);
      break;
    case 5: // Zopf
      cap();
      rect(12, U + 6, 2, 3, hairS);
      rect(13, U + 9, 2, 4, hair);
      break;
    case 6: // Locken
      cap();
      for (const [x, y] of [
        [2, 3], [2, 6], [13, 3], [13, 6], [5, 0], [9, 0], [3, 8], [12, 8],
      ]) {
        if (covered && y === 0) continue;
        set(x, U + y, hair);
        set(x, U + y + 1, hairS);
      }
      break;
    default:
      // Glatze mit Glanzpunkt
      set(6, U + 4, shade(skin, 1.25));
      break;
  }

  // Schal von hinten: über Nacken und Haaren
  if (back && jewel === 7) drawScarf();
  drawEarrings();
  drawHat();

  // Hochgereckte Arme (Sprung/Treffer: schräg nach außen, Jubel: senkrecht neben dem Kopf)
  if (arms === 'out') {
    set(3, U + 12, sleeve(0, false));
    set(2, U + 11, sleeve(1, false));
    set(1, U + 10, skin);
    set(12, U + 12, sleeve(0, true));
    set(13, U + 11, sleeve(1, true));
    set(14, U + 10, skinS);
  } else if (arms === 'up') {
    // \o/ – Ärmel schräg nach außen, Unterarme senkrecht bis über die Stirn
    set(3, U + 12, sleeve(0, false));
    set(2, U + 11, sleeve(1, false));
    set(1, U + 10, sleeve(2, false));
    set(1, U + 9, sleeve(3, false));
    rect(1, U + 2, 1, 7, skin);
    set(12, U + 12, sleeve(0, true));
    set(13, U + 11, sleeve(1, true));
    set(14, U + 10, sleeve(2, true));
    set(14, U + 9, sleeve(3, true));
    rect(14, U + 2, 1, 7, skinS);
  }

  // Gesichtsausdruck (über Bart und Frisur)
  const mouth = '#7a2a20';
  if (face === 'blink') {
    // Augen zu: waagrechter Strich auf Höhe der Unterkante
    set(6, U + 7, skin);
    set(9, U + 7, skin);
    set(5, U + 8, EYE);
    set(10, U + 8, EYE);
  } else if (face === 'hit') {
    // > <  zugekniffen, Mund offen
    for (const [x, y] of [[6, 7], [6, 8], [9, 7], [9, 8]]) set(x, U + y, skin);
    set(5, U + 7, EYE);
    set(6, U + 8, EYE);
    set(5, U + 9, EYE);
    set(10, U + 7, EYE);
    set(9, U + 8, EYE);
    set(10, U + 9, EYE);
    rect(7, U + 9, 2, 2, mouth);
  } else if (face === 'happy') {
    // breites Grinsen
    rect(6, U + 9, 4, 1, mouth);
    set(7, U + 10, '#e0605a');
    set(8, U + 10, '#e0605a');
  }

  // Augen-Accessoire (nach dem Ausdruck: Brille sitzt auch beim Blinzeln/Treffer)
  if (!back) drawEyewear();

  // Kontur
  const out = g.map((row) => [...row]);
  for (let y = 0; y < AV_H; y++) {
    for (let x = 0; x < AV_W; x++) {
      if (g[y][x]) continue;
      const n = (xx: number, yy: number) => xx >= 0 && yy >= 0 && xx < AV_W && yy < AV_H && !!g[yy][xx];
      if (n(x - 1, y) || n(x + 1, y) || n(x, y - 1) || n(x, y + 1)) out[y][x] = OUTLINE;
    }
  }
  return out;

  // ================================================================ Teile (Funktions-Deklarationen, nutzen die Werte oben)

  /** Outfit-Details auf der T-Shirt-Grundform (0 = T-Shirt: nichts) */
  function drawOutfit() {
    switch (outfit) {
      case 1: {
        // Sommerkleid: eckiger Ausschnitt, Taille mit Schleifchen, ausgestellter Rock bis übers Knie mit heller Borte, Blümchen
        const trim = lightShirt ? PINK : WHITE;
        const dot = lightShirt ? PINK : '#fff3b0';
        rect(6, U + 12, 4, 1, skinSoft);
        rect(4, U + 16, 8, 1, shirtS);
        set(6, U + 16, trim);
        // Rock: von der Taille bis Y+19, unten breiter
        const top = U + 17;
        for (let y = top; y <= Y + 19; y++) {
          const wide = y >= Y + 18;
          rect(wide ? 3 : 4, y, wide ? 10 : 8, 1, shirt);
          set(wide ? 12 : 11, y, shirtS);
        }
        rect(3, Y + 19, 10, 1, trim);
        set(12, Y + 19, shade(trim, 0.85));
        set(6, Y + 18, shirtL);
        // Blümchen
        pts([[9, 13], [5, 15]], U, dot);
        set(9, Y + 18, dot);
        set(5, Y + 18, dot);
        break;
      }
      case 2: {
        // Hemd: Kragen, Knopfleiste, Gürtel mit Schnalle (von hinten: Kragenband und Gürtel)
        const col = lightShirt ? shade(shirt, 0.86) : WHITE;
        if (!back) {
          pts([[5, 12], [6, 12], [6, 13], [9, 12], [10, 12], [9, 13]], U, col);
          rect(8, U + 13, 1, 4, shirtS);
          set(8, U + 14, col);
          set(8, U + 16, col);
        } else rect(5, U + 12, 6, 1, col);
        rect(4, U + 17, 8, 1, '#4a2e1c');
        if (!back) set(7, U + 17, GOLD);
        break;
      }
      case 3: {
        // Hoodie: Kapuze im Nacken, Kordeln, Bauchtasche
        if (!back) {
          rect(4, U + 11, 2, 1, shirtS);
          rect(10, U + 11, 2, 1, shirtS);
          rect(6, U + 12, 4, 1, shade(shirt, 0.6));
          rect(6, U + 13, 1, 2, WHITE);
          rect(9, U + 13, 1, 2, WHITE);
          rect(5, U + 15, 6, 2, shirtS);
          rect(6, U + 15, 4, 1, shade(shirt, 0.68));
        }
        rect(4, U + 17, 8, 1, shade(shirt, 0.68));
        break;
      }
      case 4: {
        // Latzhose (Jeans) über dem Shirt: Träger, Latz mit Tasche, goldene Knöpfe
        if (!back) {
          rect(5, U + 14, 6, 4, DENIM);
          rect(7, U + 15, 2, 1, shade(DENIM, 0.78));
          set(5, U + 14, GOLD);
          set(10, U + 14, GOLD);
        } else {
          rect(5, U + 15, 6, 3, DENIM);
          rect(6, U + 14, 4, 1, DENIM);
        }
        rect(5, U + 12, 1, 2, DENIM);
        rect(10, U + 12, 1, 2, shade(DENIM, 0.85));
        set(11, U + 17, shade(DENIM, 0.8));
        break;
      }
      case 5: {
        // Sakko in Shirt-Farbe: helles Hemd im Ausschnitt, dunkle Revers, Knopf
        if (!back) {
          rect(7, U + 12, 2, 3, WHITE);
          set(8, U + 14, shade(WHITE, 0.88));
          rect(6, U + 12, 1, 3, shirtS);
          rect(9, U + 12, 1, 3, shirtS);
          set(7, U + 15, shirtS);
          set(8, U + 16, shade(shirt, 0.6));
        } else {
          rect(7, U + 12, 2, 1, shade(WHITE, 0.88));
          rect(8, U + 14, 1, 3, shirtS);
        }
        break;
      }
      case 6: {
        // Ringelshirt: Querstreifen
        for (const y of [13, 15]) {
          rect(4, U + y, 7, 1, contrast);
          set(11, U + y, shade(contrast, 0.85));
        }
        break;
      }
      case 7: {
        // Hawaiihemd: offener Kragen, Blüten mit Blättern
        set(6, U + 12, skinS);
        set(9, U + 12, skinS);
        const petal = lightShirt ? PINK : WHITE;
        const mid = '#ffd23a';
        pts([[5, 13], [4, 14], [6, 14], [5, 15]], U, petal);
        set(5, U + 14, mid);
        pts([[9, 14], [8, 15], [10, 15], [9, 16]], U, petal);
        set(9, U + 15, mid);
        pts([[7, 13], [11, 14], [7, 16]], U, GREEN);
        break;
      }
      case 8: {
        // Trikot: Kragen-Paspel, Rückennummer bzw. Brustnummer, Seitenstreifen
        if (!back) {
          set(6, U + 12, contrast);
          set(9, U + 12, contrast);
          pts([[7, 13], [8, 13], [8, 14], [8, 15], [7, 16], [8, 16], [9, 16]], U, contrast);
        } else {
          pts([[6, 13], [7, 13], [8, 13], [8, 14], [7, 15], [6, 16], [7, 16], [8, 16]], U, contrast);
        }
        rect(4, U + 13, 1, 4, shade(contrast, lightShirt ? 1 : 0.9));
        break;
      }
    }
  }

  /** Halsschmuck von vorn (nach Hals und Bart) */
  function drawNeckwear() {
    switch (jewel) {
      case 3: // Goldkette mit Anhänger
        pts([[5, 12], [6, 13], [9, 13], [10, 12]], U, GOLD);
        pts([[7, 14], [8, 14]], U, GOLD_S);
        pts([[7, 15], [8, 15]], U, GOLD);
        set(7, U + 15, GOLD_L);
        break;
      case 4: // Perlenkette: eng um den Hals, ein Tropfen im Ausschnitt
        pts([[5, 11], [7, 11], [9, 11], [7, 12]], U, WHITE);
        pts([[6, 11], [8, 11], [10, 11], [8, 12]], U, PEARL_S);
        break;
      case 5: {
        // Fliege
        const c = look.shirt === 0 || look.shirt === 9 ? '#2b2b38' : RED;
        pts([[5, 12], [6, 12], [5, 13], [6, 13], [9, 12], [10, 12], [9, 13], [10, 13]], U, c);
        pts([[7, 12], [8, 12]], U, shade(c, 0.7));
        set(5, U + 12, shade(c, 1.3));
        break;
      }
      case 6: {
        // Krawatte
        const c = look.shirt === 0 || look.shirt === 9 ? '#2b3a6b' : RED;
        rect(7, U + 12, 2, 1, shade(c, 0.75));
        rect(7, U + 13, 2, 3, c);
        set(8, U + 14, shade(c, 0.8));
        set(7, U + 16, c);
        set(8, U + 16, shade(c, 0.8));
        break;
      }
      case 7:
        drawScarf();
        break;
    }
  }

  /** Schal um den Hals, ein Ende hängt vorn herunter (von hinten: nur die Windung) */
  function drawScarf() {
    const c = look.shirt === 0 || look.shirt === 5 || look.shirt === 9 ? '#2f8fa5' : RED;
    const cs = shade(c, 0.75);
    rect(4, U + 11, 8, 1, c);
    rect(5, U + 12, 6, 1, cs);
    set(5, U + 11, shade(c, 1.25));
    if (back) return;
    rect(9, U + 13, 2, 3, c);
    set(10, U + 13, cs);
    set(9, U + 14, WHITE);
    set(10, U + 14, shade(WHITE, 0.85));
    set(9, U + 16, c);
    set(10, U + 16, cs);
  }

  /** Ohrschmuck (nach der Frisur: liegt auch auf langen Haaren) */
  function drawEarrings() {
    if (jewel === 1) {
      // Ohrstecker: funkelnder Punkt am Ohrläppchen
      set(3, U + 8, '#bff4ff');
      set(12, U + 8, '#8fd8ee');
    } else if (jewel === 2) {
      // Kreolen: goldener Ring unter dem Ohr
      pts([[2, 9], [1, 10], [3, 10], [2, 11]], U, GOLD);
      pts([[13, 9], [12, 10], [14, 10], [13, 11]], U, GOLD_S);
      set(2, U + 9, GOLD_L);
    }
  }

  /** Kopfbedeckung (nach der Frisur, vor den hochgereckten Armen) */
  function drawHat() {
    // Haarreif-Teile sitzen auf der Glatze zwei Pixel tiefer
    const T = U + (bald ? 2 : 0);
    const mx = (x: number) => (back ? 15 - x : x);
    switch (hat) {
      case 1: {
        // Zylinder: hohe Krone mit rotem Band, breite Krempe tief in der Stirn
        rect(5, U - 2, 6, 5, TOPHAT);
        rect(6, U - 2, 1, 4, TOPHAT_L);
        rect(10, U - 2, 1, 5, shade(TOPHAT, 0.8));
        rect(5, U + 1, 6, 1, RED);
        set(10, U + 1, RED_S);
        rect(2, U + 3, 12, 1, TOPHAT);
        rect(3, U + 2, 2, 1, TOPHAT);
        rect(11, U + 2, 2, 1, TOPHAT);
        break;
      }
      case 2: {
        // Krone: drei Zacken, Edelsteine
        pts([[4, -1], [7, -1], [8, -1], [11, -1], [4, 0], [5, 0], [7, 0], [8, 0], [10, 0], [11, 0]], T, GOLD);
        rect(4, T + 1, 8, 1, GOLD);
        rect(4, T + 2, 8, 1, GOLD_S);
        pts([[4, -1], [7, -1], [11, -1]], T, GOLD_L);
        set(5, T + 1, '#e0405a');
        set(10, T + 1, '#3fa0e0');
        rect(7, T + 1, 2, 1, '#46c060');
        break;
      }
      case 3: {
        // Partyhut: gestreifter Kegel mit Bommel
        const a = '#3fa0e0';
        const b = '#ffd23a';
        rect(7, U - 1, 2, 1, a);
        rect(6, U, 4, 1, b);
        rect(5, U + 1, 6, 1, a);
        rect(4, U + 2, 8, 1, b);
        pts([[7, 0], [6, 2]], U, PINK);
        pts([[9, 1], [10, 2]], U, PINK);
        rect(7, U - 2, 2, 1, WHITE);
        set(8, U - 2, PEARL_S);
        break;
      }
      case 4: {
        // Strickmütze mit Bommel und Umschlag
        const c = '#d8452f';
        rect(7, U - 2, 2, 2, WHITE);
        set(8, U - 1, PEARL_S);
        rect(5, U, 6, 1, c);
        rect(4, U + 1, 8, 1, c);
        rect(3, U + 2, 10, 1, c);
        set(6, U + 1, shade(c, 1.25));
        rect(3, U + 3, 10, 2, shade(c, 0.85));
        for (let x = 4; x <= 12; x += 2) rect(x, U + 3, 1, 2, shade(c, 0.68));
        break;
      }
      case 5: {
        // Cowboyhut: Krone mit Delle und Band, breite, an den Enden hochgebogene Krempe
        const c = '#a8683a';
        rect(5, U - 1, 6, 2, c);
        rect(7, U - 1, 2, 1, shade(c, 0.78));
        set(6, U - 1, shade(c, 1.2));
        rect(5, U + 1, 6, 1, '#4a2e1c');
        rect(1, U + 2, 14, 1, c);
        rect(3, U + 2, 10, 1, shade(c, 1.12));
        set(1, U + 1, c);
        set(14, U + 1, shade(c, 0.85));
        set(14, U + 2, shade(c, 0.85));
        break;
      }
      case 6: {
        // Blumenkranz: Blüten und Blätter quer über den Kopf
        pts([[3, 2], [4, 1], [6, 1], [9, 1], [11, 1], [12, 2]], T, GREEN);
        pts([[5, 1], [5, 0]], T, PINK);
        pts([[7, 1], [8, 1], [7, 0], [8, 0]], T, '#ffd23a');
        set(8, T, '#ffef9a');
        pts([[10, 1], [10, 0]], T, WHITE);
        pts([[3, 1], [12, 1]], T, '#c070e0');
        break;
      }
      case 7: {
        // Schleife oben seitlich
        pts([[8, -1], [9, -1], [8, 0], [9, 0], [10, 0], [8, 1], [9, 1], [12, -1], [13, -1], [11, 0], [12, 0], [13, 0], [12, 1], [13, 1]].map(([x, y]) => [mx(x), y]), T, PINK);
        set(mx(10), T, PINK_S);
        set(mx(11), T, PINK_S);
        set(mx(8), T - 1, '#ffa0c8');
        set(mx(12), T - 1, '#ffa0c8');
        break;
      }
      case 8: {
        // Katzenohren (Haarreif): grau getigert mit hellem Rand (auch auf dunklem Grund sichtbar), innen rosa
        const c = '#5a5a6e';
        const rim = '#a4a4bc';
        const inner = back ? c : '#f08ab0';
        const ear: number[][] = [[3, -2], [3, -1], [4, -1], [3, 0], [4, 0], [5, 0], [3, 1], [4, 1], [5, 1], [6, 1]];
        pts([...ear, ...ear.map(([x, y]) => [15 - x, y])], T, c);
        pts([[3, -2], [3, -1], [3, 0], [12, -2], [12, -1], [12, 0]], T, rim);
        pts([[4, 0], [4, 1], [5, 1], [11, 0], [11, 1], [10, 1]], T, inner);
        rect(4, T + 2, 8, 1, '#3e3e50');
        break;
      }
      case 9: {
        // Kopfhörer: Bügel über den Kopf, Muscheln auf den Ohren
        const band = '#3b3b4f';
        const cup = '#e0503f';
        rect(5, T, 6, 1, band);
        pts([[4, 1], [3, 2], [11, 1], [12, 2]], T, band);
        rect(2, T + 3, 1, 2, band);
        rect(13, T + 3, 1, 2, band);
        rect(2, U + 5, 2, 4, cup);
        rect(12, U + 5, 2, 4, shade(cup, 0.8));
        set(2, U + 5, shade(cup, 1.3));
        rect(2, U + 6, 1, 2, band);
        rect(13, U + 6, 1, 2, band);
        break;
      }
    }
  }

  /** Augen-Accessoire (nur von vorn) */
  function drawEyewear() {
    switch (eyes) {
      case 1: {
        // Monokel: goldener Ring ums rechte Auge, Kettchen zum Hemd
        pts([[9, 6], [8, 7], [8, 8], [10, 7], [10, 8], [9, 9]], U, GOLD);
        set(10, U + 7, GOLD_L);
        pts([[10, 10], [11, 11], [11, 12]], U, GOLD_S);
        break;
      }
      case 2: {
        // Brille: runde Rahmen mit Steg (Horn auf heller Haut, Gold auf dunkler), helle Gläser, die Augen schauen durch
        const fc = lum(skin) > 150 ? '#5a3a2a' : '#d0a040';
        pts([[5, 6], [6, 6], [7, 6], [8, 6], [9, 6], [10, 6], [4, 7], [4, 8], [7, 7], [7, 8], [8, 7], [8, 8], [11, 7], [11, 8], [5, 9], [6, 9], [9, 9], [10, 9]], U, fc);
        for (const x of [5, 6, 9, 10]) for (const y of [7, 8]) if (g[U + y][x] !== EYE) set(x, U + y, GLASS);
        if (g[U + 7][5] === GLASS) set(5, U + 7, WHITE);
        if (g[U + 7][10] === GLASS) set(10, U + 7, WHITE);
        break;
      }
      case 3: {
        // Sonnenbrille: dunkle Gläser mit Glanz
        rect(4, U + 7, 8, 1, FRAME);
        rect(5, U + 8, 2, 1, FRAME);
        rect(9, U + 8, 2, 1, FRAME);
        set(5, U + 7, '#6a7a9a');
        set(9, U + 7, '#6a7a9a');
        break;
      }
      case 4: {
        // Augenklappe (Pirat) über dem linken Auge, Band quer über die Stirn
        rect(5, U + 7, 3, 2, FRAME);
        set(6, U + 9, FRAME);
        pts([[4, 7], [8, 6], [9, 5], [10, 5], [11, 4]], U, '#4a3a30');
        break;
      }
      case 5: {
        // Herzbrille: zwei rote Herzen
        const c = '#e8365e';
        pts([[4, 6], [6, 6], [4, 7], [5, 7], [6, 7], [5, 8], [9, 6], [11, 6], [9, 7], [10, 7], [11, 7], [10, 8]], U, c);
        pts([[5, 6], [10, 6]], U, shade(c, 0.8));
        pts([[4, 6], [9, 6]], U, '#ff9ab4');
        rect(7, U + 7, 2, 1, '#8a1e36');
        break;
      }
    }
  }

  /** Gesichts-Deko (nur von vorn, nach dem Bart) */
  function drawMark() {
    switch (mark) {
      case 1: {
        // Nasenring: Nase angedeutet, goldener Ring darunter, Mund rutscht auf das Kinn
        pts([[7, 8], [8, 8]], U, skinS);
        set(7, U + 9, GOLD);
        set(8, U + 9, GOLD_S);
        if (look.beard !== 2) pts([[7, 10], [8, 10]], U, shade(skin, 0.7));
        break;
      }
      case 2: // Tribal-Tattoo: geschwungenes Muster über und neben dem rechten Auge
        pts([[8, 5], [9, 5], [10, 6], [11, 6], [11, 7], [10, 8], [11, 9], [8, 6]], U, INK);
        break;
      case 3: {
        // Sommersprossen auf Nase und Wangen
        const c = lum(skin) > 150 ? '#c0703e' : shade(skin, 1.35);
        pts([[4, 8], [5, 8], [4, 9], [7, 8], [8, 8], [10, 8], [11, 8], [11, 9]], U, c);
        set(5, U + 8, skin);
        set(10, U + 8, skin);
        break;
      }
      case 4: {
        // Narbe: senkrecht über dem linken Auge, mit Stichen
        const c = '#b04040';
        pts([[6, 4], [6, 5], [6, 6], [6, 9], [6, 10]], U, c);
        pts([[5, 5], [7, 5], [5, 10], [7, 10]], U, shade(c, 1.3));
        break;
      }
      case 5: {
        // Pflaster: zwei gekreuzte Streifen auf der Wange
        const light = lum(skin) > 170;
        pts([[9, 8], [11, 8], [10, 9], [9, 10], [11, 10]], U, light ? '#dcaa6c' : '#f6dca8');
        set(10, U + 9, light ? '#b8864e' : '#d8b47a');
        break;
      }
      case 6: // Clownsnase: rote Kugel mit Glanz
        rect(7, U + 8, 2, 2, '#e8262e');
        set(7, U + 8, '#ff9a9a');
        set(8, U + 9, '#a8161e');
        break;
      case 7: {
        // Kriegsbemalung: je zwei Streifen auf den Wangen
        const a = '#e83a2e';
        const b = lum(skin) > 150 ? '#262632' : WHITE;
        pts([[4, 8], [5, 8], [10, 8], [11, 8]], U, a);
        pts([[4, 9], [5, 9], [10, 9], [11, 9]], U, b);
        break;
      }
    }
  }
}

export function drawAvatar(ctx: CanvasRenderingContext2D, look: Look, ox = 0, oy = 0, scale = 1, pose?: AvatarPose) {
  const grid = avatarGrid(look, pose);
  for (let y = 0; y < AV_H; y++) {
    for (let x = 0; x < AV_W; x++) {
      const c = grid[y][x];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(ox + x * scale, oy + y * scale, scale, scale);
    }
  }
}

// ------------------------------------------------------------------ Animations-Frames

export type AvatarAnim = 'idle' | 'walk' | 'jump' | 'hit' | 'cheer';

/**
 * Spritesheet-Zeilen (je eine Animation, Frames à AV_W × AV_H). Zeile 0 Frame 0 ist das Standbild.
 * idle: Standbild + Blinzeln · walk: 4 Frames (Fuß hoch / Mitte geduckt, Arme gegengleich) ·
 * jump: angezogene Beine, Arme hoch · hit: Treffer-Gesicht · cheer: Arme hoch, zweiter Frame mit Hüpfer.
 */
export const AV_SHEET_ROWS: { anim: AvatarAnim; poses: AvatarPose[] }[] = [
  { anim: 'idle', poses: [{}, { face: 'blink' }] },
  {
    anim: 'walk',
    poses: [
      { legs: 'liftL', arms: 'swingR' },
      { dy: 1 },
      { legs: 'liftR', arms: 'swingL' },
      { dy: 1 },
    ],
  },
  { anim: 'jump', poses: [{ legs: 'tuck', arms: 'out', dy: -1 }] },
  { anim: 'hit', poses: [{ arms: 'out', face: 'hit' }] },
  { anim: 'cheer', poses: [{ arms: 'up', face: 'happy' }, { arms: 'up', face: 'happy', dy: -1, legs: 'tuck' }] },
];
export const AV_SHEET_COLS = Math.max(...AV_SHEET_ROWS.map((r) => r.poses.length));

/** Frame-Nummern (zeilenweise durchgezählt) einer Animation */
export function avatarFrames(anim: AvatarAnim): number[] {
  const row = Math.max(0, AV_SHEET_ROWS.findIndex((r) => r.anim === anim));
  return AV_SHEET_ROWS[row].poses.map((_, i) => row * AV_SHEET_COLS + i);
}

/** Zeichnet das ganze Spritesheet (AV_SHEET_COLS × Zeilen) – leere Zellen bleiben transparent */
export function drawAvatarSheet(ctx: CanvasRenderingContext2D, look: Look, scale = 1, gap = 0) {
  AV_SHEET_ROWS.forEach((row, r) =>
    row.poses.forEach((pose, i) => drawAvatar(ctx, look, i * (AV_W + gap) * scale, r * (AV_H + gap) * scale, scale, pose)),
  );
}
