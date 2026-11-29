/**
 * „Deep-fried“ 😂 für die Zuschauer-Emotes: der Meme-Look – übersättigt, harter Kontrast, warm verfärbt,
 * körnig mit JPEG-Blöcken und rot glühenden Lens-Flare-Augen.
 *
 * Reine Canvas-Zeichenfunktion (keine DOM-Imports): Der TV (`client/host/emotes.ts`) zeichnet sie einmal groß
 * und nutzt sie als Bild, das Handy (`client/controller/spectator.ts`) zeichnet dieselbe Funktion klein in den Knopf.
 * Zufall ist fest geseedet, damit beide gleich aussehen.
 */

/** Augen des 😂 relativ zur Zeichenfläche (Apple- und Noto-Emoji liegen fast gleich) */
const EYES: [number, number][] = [
  [0.345, 0.43],
  [0.655, 0.43],
];

/** Systemschriften mit Farb-Emojis (iPhone, Android, Windows, Linux) */
export const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Twemoji Mozilla", sans-serif';

function rng(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp8 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

/**
 * Zeichnet das deep-fried 😂 in ein `size` × `size` großes Feld ab (0, 0) von `g` (vorher leer).
 * `size` in echten Pixeln (am Handy also CSS-Größe × devicePixelRatio).
 */
export function drawDeepFried(g: CanvasRenderingContext2D, size: number, char = '😂') {
  const s = Math.max(16, Math.round(size));
  g.save();
  g.clearRect(0, 0, s, s);
  // 1) Emoji etwas größer als üblich und leicht schief – „zu nah an der Kamera“
  g.translate(s / 2, s * 0.53);
  g.rotate(-0.07);
  g.font = `${Math.round(s * 0.84)}px ${EMOJI_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffcc33';
  g.fillText(char, 0, 0);
  g.restore();

  // 2) Pixel-Filter: Sättigung + Kontrast hoch, warmer Stich, Tonwerte stufig, Korn und JPEG-Blöcke
  const img = g.getImageData(0, 0, s, s);
  const d = img.data;
  const rnd = rng(0xdeef);
  const grain = Math.max(1, Math.round(s / 42));
  const block = Math.max(4, Math.round(s / 12));
  const bw = Math.ceil(s / block);
  const blockShift: number[] = [];
  for (let i = 0; i < bw * bw; i++) blockShift.push((rnd() - 0.5) * 48);
  const noise: number[] = [];
  const gw = Math.ceil(s / grain);
  for (let i = 0; i < gw * gw; i++) noise.push((rnd() - 0.5) * 95);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const o = (y * s + x) * 4;
      const a = d[o + 3];
      if (a < 30) {
        d[o + 3] = 0;
        continue;
      }
      let r = d[o];
      let gr = d[o + 1];
      let b = d[o + 2];
      // Sättigung ×2,6
      const l = 0.3 * r + 0.59 * gr + 0.11 * b;
      r = l + (r - l) * 2.6;
      gr = l + (gr - l) * 2.6;
      b = l + (b - l) * 2.6;
      // Kontrast ×1,8, etwas heller, warmer Stich (rot/orange hoch, blau runter)
      r = (r - 128) * 1.9 + 190;
      gr = (gr - 128) * 1.9 + 112;
      b = (b - 128) * 1.9 + 40;
      // Korn + Blockartefakte
      const n = noise[Math.floor(y / grain) * gw + Math.floor(x / grain)] + blockShift[Math.floor(y / block) * bw + Math.floor(x / block)];
      r += n;
      gr += n * 0.9;
      b += n * 0.6;
      // stufige Tonwerte (Kompressions-Look)
      d[o] = clamp8(Math.round(clamp8(r) / 51) * 51);
      d[o + 1] = clamp8(Math.round(clamp8(gr) / 51) * 51);
      d[o + 2] = clamp8(Math.round(clamp8(b) / 51) * 51);
      // harte Kanten
      d[o + 3] = a > 110 ? 255 : 0;
    }
  }
  g.putImageData(img, 0, 0);

  // 3) Lens-Flare-Augen: rote Glut deckend über das Gesicht (auf Gelb würde additives Rot verschwinden), dann additiv
  //    weißer Kern, langer Querstreifen und Strahlen
  g.save();
  for (const [ex, ey] of EYES) {
    const cx = ex * s;
    const cy = ey * s;
    const R = s * 0.27;
    g.globalCompositeOperation = 'source-over';
    const glow = g.createRadialGradient(cx, cy, 0, cx, cy, R);
    glow.addColorStop(0, 'rgba(255,240,230,1)');
    glow.addColorStop(0.14, 'rgba(255,70,45,1)');
    glow.addColorStop(0.38, 'rgba(235,0,0,0.78)');
    glow.addColorStop(0.7, 'rgba(210,0,0,0.25)');
    glow.addColorStop(1, 'rgba(200,0,0,0)');
    g.fillStyle = glow;
    g.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    // Strahlen
    g.fillStyle = 'rgba(255,25,15,0.85)';
    for (let k = 0; k < 8; k++) {
      const ang = -Math.PI / 2 + (k * Math.PI) / 4 + 0.3;
      const len = R * (k % 2 ? 1.0 : 1.75);
      const w = Math.max(0.8, s * 0.014);
      g.beginPath();
      g.moveTo(cx + Math.cos(ang + Math.PI / 2) * w, cy + Math.sin(ang + Math.PI / 2) * w);
      g.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
      g.lineTo(cx + Math.cos(ang - Math.PI / 2) * w, cy + Math.sin(ang - Math.PI / 2) * w);
      g.closePath();
      g.fill();
    }
    g.globalCompositeOperation = 'lighter';
    // anamorpher Querstreifen
    const streak = g.createLinearGradient(cx - s * 0.5, cy, cx + s * 0.5, cy);
    streak.addColorStop(0, 'rgba(255,0,0,0)');
    streak.addColorStop(0.5, 'rgba(255,210,195,1)');
    streak.addColorStop(1, 'rgba(255,0,0,0)');
    g.fillStyle = streak;
    g.fillRect(cx - s * 0.5, cy - Math.max(1, s * 0.02), s, Math.max(2, s * 0.04));
    g.fillStyle = 'rgba(255,255,255,1)';
    g.beginPath();
    g.arc(cx, cy, Math.max(1, s * 0.045), 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}
