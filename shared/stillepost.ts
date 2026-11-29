import type { PostDrawing } from './types';

/** Stille Post mit Bildern – Zeiten, Pinsel, Farben, Startsätze */
export const POST = {
  /**
   * Schreiben/Malen/Raten/Abstimmen: `null` = kein Zeitlimit (vorher 45 s / 70 s / 45 s / 25 s).
   * Ein Schritt endet, sobald alle fertig sind – oder wenn der VIP im Menü überspringt
   * (dann zählt, was bis dahin geschrieben/gemalt wurde).
   */
  WRITE_MS: null as number | null,
  DRAW_MS: null as number | null,
  DESCRIBE_MS: null as number | null,
  VOTE_MS: null as number | null,
  /** Mehr Schritte pro Kette werden zu lang (6 Schritte ≈ 5 Minuten Spielzeit) */
  MAX_STEPS: 6,
  MAX_TEXT: 90,
  /** Zeichenfläche: Koordinaten 0 … GRID (ganzzahlig, 1 Byte) */
  GRID: 255,
  MAX_POINTS: 2400,
  MAX_STROKES: 300,
};

/** Gemütliche 8-Farben-Palette (Index 8 = Radierer = Papierfarbe) */
export const POST_COLORS = ['#3d2414', '#e04a3f', '#f0973a', '#f2c33a', '#46b04a', '#3f8fe0', '#8f4a7d', '#c98a5e'];
export const POST_PAPER = '#fff6dc';
export const POST_ERASER = POST_COLORS.length;
/** Pinseldicken in Raster-Einheiten (bei GRID = 255) */
export const POST_BRUSHES = [3, 7, 16];

export const postColor = (c: number) => (c >= 0 && c < POST_COLORS.length ? POST_COLORS[c] : POST_PAPER);

/** Anzahl Punkte einer Zeichnung */
export const drawingPoints = (d: PostDrawing | null | undefined) => (d?.s ?? []).reduce((n, st) => n + st.p.length / 2, 0);

/**
 * Zeichnet eine Zeichnung weich (Canvas 2D, Kurven durch Mittelpunkte) – fürs Handy.
 * `size` = Kantenlänge in Canvas-Pixeln.
 */
export function paintDrawing(g: CanvasRenderingContext2D, d: PostDrawing | null | undefined, size: number, bg = true) {
  if (bg) {
    g.fillStyle = POST_PAPER;
    g.fillRect(0, 0, size, size);
  }
  for (const st of d?.s ?? []) paintStroke(g, st.c, st.w, st.p, size);
}

export function paintStroke(g: CanvasRenderingContext2D, c: number, w: number, p: number[], size: number) {
  if (p.length < 2) return;
  const k = size / POST.GRID;
  g.strokeStyle = g.fillStyle = postColor(c);
  g.lineWidth = (POST_BRUSHES[w] ?? POST_BRUSHES[1]) * k;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const n = p.length / 2;
  if (n === 1) {
    g.beginPath();
    g.arc(p[0] * k, p[1] * k, g.lineWidth / 2, 0, Math.PI * 2);
    g.fill();
    return;
  }
  g.beginPath();
  g.moveTo(p[0] * k, p[1] * k);
  for (let i = 1; i < n - 1; i++) {
    const mx = ((p[i * 2] + p[i * 2 + 2]) / 2) * k;
    const my = ((p[i * 2 + 1] + p[i * 2 + 3]) / 2) * k;
    g.quadraticCurveTo(p[i * 2] * k, p[i * 2 + 1] * k, mx, my);
  }
  g.lineTo(p[(n - 1) * 2] * k, p[(n - 1) * 2 + 1] * k);
  g.stroke();
}

/**
 * Pixelgenaues Nachzeichnen für den TV (keine Kantenglättung → passt zum Pixel-Look).
 * `advance(n)` malt die nächsten n Punkte – damit lässt sich die Zeichnung Strich für Strich abspielen.
 */
export class DrawingRaster {
  readonly data: Uint8ClampedArray;
  readonly total: number;
  drawn = 0;
  private si = 0;
  private pi = 0;
  private rgb: [number, number, number][];

  constructor(
    private d: PostDrawing | null | undefined,
    readonly size: number,
  ) {
    this.data = new Uint8ClampedArray(size * size * 4);
    this.rgb = [...POST_COLORS, POST_PAPER].map(hexRgb);
    const [r, g, b] = hexRgb(POST_PAPER);
    for (let i = 0; i < size * size; i++) {
      this.data[i * 4] = r;
      this.data[i * 4 + 1] = g;
      this.data[i * 4 + 2] = b;
      this.data[i * 4 + 3] = 255;
    }
    this.total = drawingPoints(d);
  }

  get finished() {
    return this.drawn >= this.total;
  }

  /** Malt bis zu n weitere Punkte; gibt true zurück, wenn sich etwas geändert hat */
  advance(n = Infinity): boolean {
    const strokes = this.d?.s ?? [];
    let changed = false;
    while (n > 0 && this.si < strokes.length) {
      const st = strokes[this.si];
      const k = this.size / POST.GRID;
      const r = ((POST_BRUSHES[st.w] ?? POST_BRUSHES[1]) * k) / 2;
      const col = this.rgb[Math.min(st.c, POST_COLORS.length)] ?? this.rgb[0];
      const i = this.pi;
      const x = st.p[i * 2] * k;
      const y = st.p[i * 2 + 1] * k;
      if (i === 0) this.disc(x, y, r, col);
      else this.segment(st.p[i * 2 - 2] * k, st.p[i * 2 - 1] * k, x, y, r, col);
      changed = true;
      this.drawn++;
      n--;
      this.pi++;
      if (this.pi >= st.p.length / 2) {
        this.si++;
        this.pi = 0;
      }
    }
    return changed;
  }

  private segment(x0: number, y0: number, x1: number, y1: number, r: number, col: [number, number, number]) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(len / Math.max(0.5, r * 0.6)));
    for (let i = 1; i <= steps; i++) this.disc(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, r, col);
  }

  private disc(cx: number, cy: number, r: number, [cr, cg, cb]: [number, number, number]) {
    const S = this.size;
    const rr = Math.max(0.5, r);
    const x0 = Math.max(0, Math.floor(cx - rr));
    const x1 = Math.min(S - 1, Math.ceil(cx + rr));
    const y0 = Math.max(0, Math.floor(cy - rr));
    const y1 = Math.min(S - 1, Math.ceil(cy + rr));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        if (dx * dx + dy * dy > rr * rr + 0.25) continue;
        const o = (y * S + x) * 4;
        this.data[o] = cr;
        this.data[o + 1] = cg;
        this.data[o + 2] = cb;
      }
    }
  }
}

function hexRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** Lustige, malbare Startsätze für "Zufällig" (und für Bots) – Alltag, Büro, Familie, Schule, Sport, Märchen, Tiere … */
export const POST_PROMPTS = [
  'Ein Vampir beim ersten Date',
  'Oma überholt alle beim Marathon',
  'Ein Nilpferd auf dem Trampolin',
  'Der Kühlschrank ist leer, alle weinen',
  'Eine Möwe klaut eine Pommes',
  'Papa grillt im Regen',
  'Ein Drucker frisst eine Krawatte',
  'Der Koffer platzt am Flughafen',
  'Ein Torwart fängt eine Torte',
  'Zwei Schnecken beim Wettrennen',
  'Der Chef tanzt auf dem Konferenztisch',
  'Der Bus fährt ohne uns los',
  'Das Handy fällt ins Klo',
  'Ein Bär klaut das Picknick',
  'Sandburg wird von einer Welle zerstört',
  'Ein Zauberer zieht einen Elefanten aus dem Hut',
  'Der Pilot macht ein Nickerchen',
  'Ein Pirat kämpft mit dem Selfie-Stick',
  'Opa telefoniert mit der Fernbedienung',
  'Ein Skelett schreibt eine Klassenarbeit',
  'Ein Hund surft auf einer Welle',
  'Der Eiswagen fährt weg',
  'Ein Schneemann im Hochsommer',
  'Ein Regenschirm trägt den Postboten davon',
  'Ein Tintenfisch spielt Schlagzeug',
  'Die Klimaanlage ist kaputt',
  'Rotkäppchen fährt Motorrad',
  'Ein Huhn liest die Nachrichten vor',
  'Karaoke-Abend mit einem Esel',
  'Mama saugt eine Spinne mit dem Staubsauger',
  'Ein Spiegelei macht Yoga',
  'Ein Drache bläst Geburtstagskerzen aus',
  'Ein Toaster schießt Toast an die Decke',
  'Eine Ameise stemmt eine Hantel',
  'Ein Papierflieger trifft die Direktorin',
  'Ein Faultier beim Frühsport',
  'Der Nachbar mäht um 6 Uhr Rasen',
  'Ein Bierfass rollt den Berg runter',
  'Eine Kuh auf Skiern',
  'Ein Geist im Kleiderschrank',
  'Ein Saugroboter jagt die Katze',
  'Die Kaffeemaschine explodiert im Büro',
  'Die Schwiegermutter kommt mit',
  'Ein Dino beim Elternabend',
  'Ein Kaktus will umarmt werden',
  'Zwei Igel beim Candle-Light-Dinner',
  'Ein Vulkan bricht beim Grillen aus',
  'Ein Robbenbaby lernt schwimmen',
  'Der Hund frisst die Hausaufgaben',
  'Ein Einhorn an der Supermarktkasse',
  'Ein Brokkoli flüchtet vom Teller',
  'Eine Eule hält eine Vorlesung',
  'Ein Bauarbeiter tanzt Ballett',
  'Ein Hamster im Hamsterrad-Marathon',
  'Ein Pferd im Autoscooter',
  'Der Froschkönig beim Zahnarzt',
  'Ein Alien parkt sein UFO im Halteverbot',
  'Die Mücke gewinnt',
  'Ein Kängurustaffellauf',
  'Ein Tiger hat Angst vor Gurken',
  'Ein Ritter in der Waschanlage',
  'Ein Fisch angelt einen Menschen',
  'Ein Eichhörnchen hortet Chips',
  'Ein Zug voller Schafe',
  'Ein Roboter lernt Flunkyball',
  'Der Grill ist zu heiß',
  'Eine Spinne strickt eine Hängematte',
  'Ein Pfau beim Bewerbungsgespräch',
  'Sieben Zwerge in einem Kleinwagen',
  'Ein Riesenkrake im Whirlpool',
  'Ein Hai hat Angst vor Wasser',
  'Eine Katze tippt die Kündigung',
  'Der Taxifahrer fährt in den See',
  'Ein Schaf im Fallschirm',
  'Eine Giraffe im Doppeldeckerbus',
  'Ein Rockstar zertrümmert eine Blockflöte',
  'Eine Wurst hält eine Rede',
  'Das Navi schickt uns in den Wald',
  'Ein Maulwurf beim Minigolf',
  'Ein Fernsehkoch setzt die Küche in Brand',
  'Ein Gorilla im Bademantel',
  'Der Osterhase steckt im Kamin fest',
  'Ein Pinguin verkauft Eis in der Wüste',
  'Die Waschmaschine hüpft durchs Bad',
  'Eine Schildkröte gewinnt das Wettrennen',
  'Oma springt vom Zehnmeterbrett',
  'Ein Dackel leitet die Videokonferenz',
  'Das Baby malt die Wohnzimmerwand an',
  'Der Verlobungsring steckt im Kuchen',
  'Der Schiedsrichter zeigt einer Taube Rot',
  'Ein Rollator mit Turbo-Antrieb',
  'Ein Gartenzwerg wird geblitzt',
  'Ein Stachelschwein im Luftballon-Laden',
  'Eine Drohne klaut eine Bratwurst',
  'Rapunzels Zopf klemmt im Ventilator',
  'Die Hexe fliegt auf einem Wischmopp',
  'Der Wolf trägt Omas Nachthemd',
  'Ein Astronaut verliert seinen Schuh im All',
];
