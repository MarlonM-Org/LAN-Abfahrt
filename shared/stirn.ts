/**
 * Stirnraten (à la Heads Up, intern „stirn“) – Konstanten, Begriffe, Zustand und die Kipp-Erkennung.
 *
 * Team Gelb gegen Team Blau, reihum ist pro Team einer Rater: Er hält sein Handy quer an die Stirn, das Display zeigt
 * den Begriff nach außen. Sein Team erklärt, ohne das Wort zu sagen. Kippen nach unten = erraten (+1), nach oben =
 * weiter. Der Begriff steht nie im Spielzustand – Rater-Handy, Erklärer und Gegner bekommen ihn über `privateFor()`,
 * der TV zeigt ihn erst, wenn er gewertet ist (Kategorie als Hilfe für den Rater schon vorher).
 */
import type { Team } from './types';

export const STIRN = {
  /** Spieldauer pro Rater */
  TURN_MS: 60_000,
  /** 3-2-1 nach „LOS“ (Handy an die Stirn heben) */
  COUNT_MS: 3_000,
  /** Auflösung nach jeder Runde (Liste der Begriffe) */
  DONE_MS: 7_000,
  /** Mindestabstand zwischen zwei Wertungen (Doppel-Tipp, Rater + Teamkollege gleichzeitig) */
  GAP_MS: 400,
  /** Runden je Team, die der VIP einstellen kann */
  ROUNDS_MIN: 1,
  ROUNDS_MAX: 6,
  /** Längster Begriff (passt quer aufs Handy und auf die TV-Tafel) */
  WORD_MAX: 22,
  /** So viele gewertete Begriffe einer Runde gehen höchstens mit dem Snapshot raus */
  LOG_MAX: 40,
  /** Kippen: so weit (°) darf die Bildschirm-Normale um die Waagrechte schwanken, damit das Handy „an der Stirn“ gilt */
  TILT_ARM_DEG: 25,
  /** … und so lange ruhig dort bleiben, bevor ein Ausschlag zählt (gegen Prellen und Hochheben) */
  TILT_ARM_MS: 300,
  /** Ausschlag gegenüber der Ruhelage, ab dem gewertet wird */
  TILT_DEG: 40,
} as const;

/** Runden je Team ohne VIP-Wahl: jeder einmal Rater (mindestens 2, höchstens 4 – sonst wird’s lang) */
export const stirnAutoRounds = (a: number, b: number) => Math.max(2, Math.min(4, Math.max(a, b)));

// ------------------------------------------------------------------ Kategorien & Begriffe

export type StirnCat = 'tiere' | 'berufe' | 'alltag' | 'essen' | 'sport' | 'orte' | 'figuren' | 'taetigkeiten';

/** `short` für die TV-Tafel */
export const STIRN_CATS: { id: StirnCat; name: string; short: string; icon: string }[] = [
  { id: 'tiere', name: 'Tiere', short: 'Tiere', icon: '🐾' },
  { id: 'berufe', name: 'Berufe', short: 'Berufe', icon: '👷' },
  { id: 'alltag', name: 'Alltag', short: 'Alltag', icon: '🏠' },
  { id: 'essen', name: 'Essen & Trinken', short: 'Essen', icon: '🍝' },
  { id: 'sport', name: 'Sport & Freizeit', short: 'Sport', icon: '⚽' },
  { id: 'orte', name: 'Orte', short: 'Orte', icon: '🗺️' },
  { id: 'figuren', name: 'Märchen & Figuren', short: 'Märchen', icon: '🧙' },
  { id: 'taetigkeiten', name: 'Tätigkeiten', short: 'Tätigkeiten', icon: '🤸' },
];

export const STIRN_CAT_IDS: StirnCat[] = STIRN_CATS.map((c) => c.id);
export const isStirnCat = (v: unknown): v is StirnCat => typeof v === 'string' && (STIRN_CAT_IDS as string[]).includes(v);
export const stirnCatName = (id: StirnCat | null | undefined) => STIRN_CATS.find((c) => c.id === id)?.name ?? '';

/**
 * Begriffe nach Kategorie – familientauglich, ohne Markennamen und ohne geschützte Figuren (Märchen der Brüder
 * Grimm und alte Sagengestalten sind gemeinfrei). Jeder Begriff kommt in der ganzen Liste nur einmal vor
 * (`npm run test:stirn` prüft das, auch ohne Groß/klein und Umlaute).
 */
export const STIRN_WORDS: Record<StirnCat, readonly string[]> = {
  tiere: [
    'Katze', 'Hund', 'Pferd', 'Kuh', 'Schwein', 'Schaf', 'Ziege', 'Huhn', 'Esel', 'Kaninchen', 'Hamster', 'Igel',
    'Eichhörnchen', 'Fuchs', 'Wolf', 'Eisbär', 'Pinguin', 'Löwe', 'Tiger', 'Elefant', 'Giraffe', 'Zebra', 'Nashorn',
    'Nilpferd', 'Krokodil', 'Schlange', 'Schildkröte', 'Frosch', 'Affe', 'Känguru', 'Koala', 'Panda', 'Kamel',
    'Delfin', 'Wal', 'Hai', 'Krake', 'Qualle', 'Biene', 'Spinne', 'Schmetterling', 'Marienkäfer', 'Schnecke', 'Eule',
    'Papagei', 'Flamingo', 'Fledermaus', 'Faultier', 'Stinktier', 'Waschbär', 'Maulwurf', 'Biber', 'Lama', 'Hummer',
    'Storch', 'Seepferdchen', 'Regenwurm', 'Ameisenbär',
  ],
  berufe: [
    'Arzt', 'Zahnarzt', 'Tierarzt', 'Polizist', 'Feuerwehrmann', 'Lehrer', 'Bäcker', 'Metzger', 'Koch', 'Kellner',
    'Friseur', 'Gärtner', 'Bauer', 'Pilot', 'Astronaut', 'Kapitän', 'Lokführer', 'Taxifahrer', 'Postbote', 'Müllmann',
    'Bauarbeiter', 'Elektriker', 'Klempner', 'Schreiner', 'Mechaniker', 'Detektiv', 'Richter', 'Fotograf', 'Sänger',
    'Schauspieler', 'Bademeister', 'Schornsteinfeger', 'Imker', 'Förster', 'Tierpfleger', 'Kassierer', 'Hausmeister',
    'Dirigent', 'Bürgermeister', 'Clown', 'Rettungssanitäter', 'Tätowierer', 'Fischer', 'Optiker', 'Programmierer',
    'Stuntman', 'Hebamme', 'Pfarrer', 'Nachrichtensprecher', 'Dachdecker', 'Archäologe', 'Krankenpfleger',
  ],
  alltag: [
    'Zahnbürste', 'Regenschirm', 'Kühlschrank', 'Waschmaschine', 'Staubsauger', 'Bügeleisen', 'Wecker', 'Brille',
    'Schlüssel', 'Kopfkissen', 'Handtuch', 'Spiegel', 'Toaster', 'Kaffeemaschine', 'Mikrowelle', 'Fernbedienung',
    'Ladekabel', 'Kerze', 'Glühbirne', 'Taschenlampe', 'Schere', 'Klebeband', 'Kugelschreiber', 'Radiergummi',
    'Briefmarke', 'Geldbeutel', 'Rucksack', 'Koffer', 'Hausschuhe', 'Gummistiefel', 'Sonnenbrille', 'Mütze',
    'Krawatte', 'Badewanne', 'Toilettenpapier', 'Wäscheklammer', 'Kleiderbügel', 'Besen', 'Mülleimer', 'Gießkanne',
    'Leiter', 'Hammer', 'Bohrmaschine', 'Fahrrad', 'Kinderwagen', 'Hängematte', 'Luftballon', 'Pflaster',
    'Taschentuch', 'Wattestäbchen', 'Handy', 'Fernseher', 'Kuscheltier', 'Wärmflasche', 'Thermometer', 'Briefkasten',
    'Türklingel', 'Sparschwein', 'Dosenöffner', 'Korkenzieher',
  ],
  essen: [
    'Pizza', 'Spaghetti', 'Pommes', 'Bratwurst', 'Brezel', 'Schnitzel', 'Döner', 'Hamburger', 'Sushi', 'Pfannkuchen',
    'Waffel', 'Croissant', 'Brötchen', 'Butter', 'Käse', 'Spiegelei', 'Joghurt', 'Müsli', 'Honig', 'Marmelade',
    'Schokolade', 'Gummibärchen', 'Popcorn', 'Chips', 'Eis am Stiel', 'Apfel', 'Banane', 'Erdbeere', 'Wassermelone',
    'Ananas', 'Zitrone', 'Kartoffel', 'Karotte', 'Zwiebel', 'Knoblauch', 'Gurke', 'Tomate', 'Brokkoli', 'Pilz',
    'Kürbis', 'Kaffee', 'Kakao', 'Limonade', 'Milch', 'Tee', 'Suppe', 'Lasagne', 'Zuckerwatte', 'Lebkuchen',
    'Raclette', 'Currywurst', 'Senf', 'Ketchup', 'Kokosnuss', 'Avocado', 'Kaiserschmarrn', 'Sauerkraut',
    'Geburtstagstorte', 'Apfelstrudel', 'Fischstäbchen',
  ],
  sport: [
    'Fußball', 'Basketball', 'Tennis', 'Tischtennis', 'Volleyball', 'Handball', 'Golf', 'Bowling', 'Darts', 'Schach',
    'Skifahren', 'Snowboard', 'Eishockey', 'Boxen', 'Karate', 'Yoga', 'Joggen', 'Marathon', 'Reiten', 'Surfen',
    'Segeln', 'Rudern', 'Tauchen', 'Klettern', 'Fallschirmspringen', 'Bungeespringen', 'Trampolin', 'Turnen',
    'Hochsprung', 'Kugelstoßen', 'Billard', 'Minigolf', 'Angeln', 'Kegeln', 'Schlittenfahren', 'Fechten',
    'Bogenschießen', 'Gewichtheben', 'Seilspringen', 'Tauziehen', 'Sackhüpfen', 'Eierlauf', 'Puzzle', 'Karaoke',
    'Camping', 'Picknick', 'Wandern', 'Schlittschuhlaufen', 'Inlineskaten', 'Autorennen', 'Domino', 'Drachensteigen',
  ],
  orte: [
    'Bahnhof', 'Flughafen', 'Krankenhaus', 'Schule', 'Kindergarten', 'Bibliothek', 'Museum', 'Kino', 'Theater', 'Zoo',
    'Zirkus', 'Supermarkt', 'Kirche', 'Schloss', 'Burg', 'Leuchtturm', 'Bauernhof', 'Spielplatz', 'Schwimmbad',
    'Sauna', 'Fitnessstudio', 'Rathaus', 'Gefängnis', 'Feuerwache', 'Tankstelle', 'Parkhaus', 'Baustelle', 'Friedhof',
    'Wald', 'Wüste', 'Dschungel', 'Vulkan', 'Höhle', 'Insel', 'Wasserfall', 'Bergwerk', 'Raumstation', 'Freizeitpark',
    'Weihnachtsmarkt', 'Flohmarkt', 'Disco', 'Kneipe', 'Hotel', 'Stadion', 'Waschanlage', 'Jahrmarkt', 'Gewächshaus',
    'Windmühle', 'Dachboden', 'Keller', 'Aufzug', 'Bushaltestelle', 'Iglu', 'Baumhaus', 'Autobahn', 'Brücke',
    'Hafen', 'Nordpol', 'Pyramide', 'Mond',
  ],
  figuren: [
    'Rotkäppchen', 'Schneewittchen', 'Aschenputtel', 'Dornröschen', 'Rapunzel', 'Rumpelstilzchen', 'Froschkönig',
    'Frau Holle', 'Hänsel und Gretel', 'Gestiefelter Kater', 'Bremer Stadtmusikanten', 'Pinocchio', 'Robin Hood',
    'Dracula', 'Hexe', 'Zauberer', 'Drache', 'Einhorn', 'Riese', 'Zwerg', 'Fee', 'Meerjungfrau', 'Vampir', 'Werwolf',
    'Gespenst', 'Pirat', 'Ritter', 'Prinzessin', 'König', 'Weihnachtsmann', 'Osterhase', 'Zahnfee', 'Nikolaus',
    'Sandmann', 'Engel', 'Mumie', 'Zombie', 'Troll', 'Kobold', 'Schneemann', 'Superheld', 'Außerirdischer', 'Roboter',
    'Cowboy', 'Ninja', 'Wikinger', 'Sensenmann', 'Yeti', 'Zyklop', 'Nussknacker',
  ],
  taetigkeiten: [
    'Zähneputzen', 'Schnarchen', 'Niesen', 'Gähnen', 'Pfeifen', 'Jonglieren', 'Staubsaugen', 'Bügeln', 'Abwaschen',
    'Backen', 'Grillen', 'Tanzen', 'Singen', 'Klatschen', 'Flüstern', 'Lachen', 'Weinen', 'Kitzeln', 'Umarmen',
    'Winken', 'Schwimmen', 'Rasenmähen', 'Fensterputzen', 'Einkaufen', 'Telefonieren', 'Fotografieren', 'Stricken',
    'Nähen', 'Schlafwandeln', 'Zwinkern', 'Hüpfen', 'Kopfstand', 'Purzelbaum', 'Liegestütze', 'Einparken',
    'Schuhe binden', 'Geschenke auspacken', 'Seifenblasen', 'Kaugummi kauen', 'Haare föhnen', 'Schminken', 'Rasieren',
    'Zelt aufbauen', 'Witze erzählen', 'Selfie', 'Luftgitarre', 'Schneeballschlacht', 'Kissenschlacht', 'Verstecken',
    'Händewaschen', 'Gurgeln', 'Bauchreden', 'Armdrücken', 'Schaukeln', 'Wäsche aufhängen', 'Bett machen',
  ],
};

export interface StirnCard {
  word: string;
  cat: StirnCat;
}

/** Alle Begriffe der gewählten Kategorien (keine gewählt = alle) */
export function stirnCards(cats: readonly StirnCat[]): StirnCard[] {
  const use = cats.length ? cats : STIRN_CAT_IDS;
  return use.flatMap((cat) => STIRN_WORDS[cat].map((word) => ({ word, cat })));
}

/** Vergleichsform für die Dubletten-Prüfung: klein, Umlaute/ß ausgeschrieben, ohne Leer- und Bindestriche */
export const stirnNorm = (w: string) =>
  w.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]/g, '');

// ------------------------------------------------------------------ Zustand

/**
 * setup = VIP wählt Kategorien/Runden · ready = Rater hält das Handy bereit und drückt LOS · countdown = 3-2-1 ·
 * play = 60 s raten · done = Auflösung der Runde · over = Ende
 */
export type StirnSub = 'setup' | 'ready' | 'countdown' | 'play' | 'done' | 'over';

/** Wie der Rater wertet: Handy kippen (Sensor) oder blind tippen */
export type StirnMode = 'tilt' | 'tap';

/** Ein gewerteter Begriff: ok = erraten, false = weiter, null = Zeit war um */
export interface StirnEntry {
  word: string;
  ok: boolean | null;
}

export interface StirnState {
  sub: StirnSub;
  endsIn: number;
  /** Dauer der laufenden Phase (Zeitbalken/Sanduhr am TV) */
  total: number;
  teams: Record<Team, string[]>;
  score: Record<Team, number>;
  /** Runde 1 … turns (0 im Setup), je Runde rät ein Team */
  turn: number;
  turns: number;
  /** Runden je Team (VIP wählt im Setup) */
  rounds: number;
  /** Team, das gerade rät */
  active: Team;
  rater: string;
  /** Wertet der Rater per Kippen oder Tippen (Anzeige am TV) */
  mode: StirnMode | null;
  /** Gewählte Kategorien (leer = alle) */
  cats: StirnCat[];
  /** Kategorie des aktuellen Begriffs – Hilfe für den Rater am TV (der Begriff selbst steht nie hier) */
  cat: StirnCat | null;
  /** Nummer des aktuellen Begriffs in dieser Runde (Eingaben nennen sie, damit nichts doppelt zählt) */
  wordNo: number;
  /** Gewertete Begriffe dieser Runde (erst nach der Wertung öffentlich) */
  log: StirnEntry[];
  /** Erratene Begriffe pro Spieler als Rater (für Ergebnis und TV) */
  guessed: Record<string, number>;
  /** Wie oft jeder schon Rater war */
  rated: Record<string, number>;
  /** Beste Runde des Spiels */
  best: { id: string; n: number } | null;
}

export interface StirnPrivate {
  turn: number;
  wordNo: number;
  role: 'rater' | 'team' | 'gegner' | 'none';
  /** Aktueller Begriff – nur in `play`: Rater (zeigt ihn nach außen), Erklärer und das Gegnerteam */
  word: string | null;
}

/** Wie viele Begriffe einer Runde erraten bzw. weitergegeben wurden */
export function stirnTally(log: readonly StirnEntry[]) {
  let ok = 0;
  let skip = 0;
  for (const e of log) {
    if (e.ok === true) ok++;
    else if (e.ok === false) skip++;
  }
  return { ok, skip };
}

// ------------------------------------------------------------------ Kipp-Erkennung (Handy, testbar ohne Sensor)

const DEG = Math.PI / 180;

/**
 * Neigung der Bildschirm-Normalen gegen die Waagrechte in Grad (aus `deviceorientation` beta/gamma, auf iOS und Android
 * gleich definiert): +90 = Display zeigt zur Decke, 0 = senkrecht (Handy an der Stirn), −90 = Display zeigt zum Boden.
 * Rechnet über den „Oben“-Vektor im Gerätesystem (z-Anteil = cos β · cos γ) und bleibt deshalb auch dort stetig, wo die
 * Euler-Winkel beim Hochkant-/Querhalten springen – egal ob das Handy quer oder hochkant an der Stirn liegt.
 */
export function stirnPitch(betaDeg: number, gammaDeg: number): number {
  const uz = Math.cos(betaDeg * DEG) * Math.cos(gammaDeg * DEG);
  return Math.asin(Math.max(-1, Math.min(1, uz))) / DEG;
}

export interface StirnTilt {
  /** An der Stirn und ruhig → ein Ausschlag zählt */
  armed: boolean;
  /** Seit wann (ms) das Handy in der Ruhezone ist, null = nicht in der Zone */
  since: number | null;
  /** Ruhelage (Mittel der Ruhezone) – Ausschläge zählen relativ dazu */
  ref: number;
  sum: number;
  n: number;
}

export const stirnTiltInit = (): StirnTilt => ({ armed: false, since: null, ref: 0, sum: 0, n: 0 });

/**
 * Ein Messwert: liefert 'hit' (nach unten gekippt), 'pass' (nach oben) oder null. Nach jedem Ausschlag muss das Handy
 * erst wieder `TILT_ARM_MS` ruhig an der Stirn liegen (±`TILT_ARM_DEG`), bevor der nächste zählt – so löst Hochheben,
 * Ablegen oder ein langer Nicker nicht mehrfach aus. Wer den Kopf leicht in den Nacken legt, verschiebt nur die
 * Ruhelage; gezählt wird der Ausschlag von dort (`TILT_DEG`).
 */
export function stirnTiltStep(t: StirnTilt, pitch: number, now: number): 'hit' | 'pass' | null {
  if (t.armed) {
    if (pitch <= t.ref - STIRN.TILT_DEG) return disarm(t, 'hit');
    if (pitch >= t.ref + STIRN.TILT_DEG) return disarm(t, 'pass');
    // Ruhelage folgt langsam (Kopf sinkt mit der Zeit etwas)
    if (Math.abs(pitch - t.ref) < 12) t.ref = t.ref * 0.97 + pitch * 0.03;
    return null;
  }
  if (Math.abs(pitch) <= STIRN.TILT_ARM_DEG) {
    if (t.since === null) {
      t.since = now;
      t.sum = 0;
      t.n = 0;
    }
    t.sum += pitch;
    t.n += 1;
    if (now - t.since >= STIRN.TILT_ARM_MS) {
      t.armed = true;
      t.ref = t.sum / Math.max(1, t.n);
    }
  } else t.since = null;
  return null;
}

function disarm(t: StirnTilt, r: 'hit' | 'pass') {
  t.armed = false;
  t.since = null;
  return r;
}
