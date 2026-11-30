/**
 * Geheimcode (à la Codenames) – Konstanten, Zustands-Typen, Hinweis-Prüfung, Wortliste und Wortgruppen für Bots.
 *
 * Team Gelb gegen Team Blau. Auf dem Kartentisch liegen 20 Codewörter (5 × 4). Hinter jedem steckt ein gelber
 * Agent, ein blauer Agent, ein harmloser Passant oder der ALARM. Den Lageplan (wer wohinter steckt) kennt nur der
 * Funker jedes Teams – er bekommt ihn über `privateFor()`, im Snapshot stehen nur die schon aufgedeckten Karten.
 * Der Funker funkt EIN Wort + eine Zahl, sein Team stimmt am Handy über Karten ab, die Mehrheit deckt auf
 * (höchstens Zahl + 1 Karten pro Zug). Wer zuerst alle eigenen Agenten gefunden hat, gewinnt – der ALARM verliert sofort.
 */
import type { Team } from './types';

export const GEHEIM = {
  /** Karten auf dem Tisch (Raster 5 × 4) */
  CARDS: 20,
  COLS: 5,
  /** Startteam hat einen Agenten mehr (dafür fängt es an) */
  START_AGENTS: 7,
  OTHER_AGENTS: 6,
  ALARM: 1,
  /** Aufdecken (Karte dreht sich, Sprecher sagt an) – reiner Info-Moment, danach geht es von selbst weiter */
  FLIP_MS: 2600,
  /** Alarm: etwas länger, damit die Sirene wirkt */
  ALARM_MS: 3600,
  /** Ende: ganzer Lageplan auf dem TV, dann Ergebnis */
  OVER_MS: 7000,
  /** Höchstlänge des Hinweisworts */
  MAX_CLUE: 20,
  /** Zahl zum Hinweis: 1 … 9 */
  MAX_NUM: 9,
} as const;

export const GEHEIM_NEUTRAL = GEHEIM.CARDS - GEHEIM.START_AGENTS - GEHEIM.OTHER_AGENTS - GEHEIM.ALARM;

/** Was hinter einer Karte steckt: Agent von Gelb (A) oder Blau (B), Passant (n) oder ALARM (x) */
export type GcColor = Team | 'n' | 'x';

/**
 * pick = Funker wählen (Freiwillige vor) · clue = Funker überlegt · guess = Team stimmt ab ·
 * flip = Karte wird aufgedeckt (Info) · over = Ende, ganzer Lageplan offen
 */
export type GcSub = 'pick' | 'clue' | 'guess' | 'flip' | 'over';

export interface GcClue {
  word: string;
  n: number;
  team: Team;
  /** Wer gefunkt hat */
  by: string;
  /** Eigene Agenten, die das Team zu diesem Hinweis gefunden hat */
  hits: number;
}

/** Zuletzt aufgedeckte Karte */
export interface GcReveal {
  idx: number;
  c: GcColor;
  /** Team, das aufgedeckt hat */
  team: Team;
  /** Wer dafür gestimmt hatte */
  by: string[];
  /** Zählt hoch – TV/Handy erkennen daran eine neue Aufdeckung */
  seq: number;
}

export interface GcState {
  sub: GcSub;
  phaseNo: number;
  /** Immer 0 – Geheimcode hat keine Zeitlimits (nur das Aufdecken läuft von selbst weiter) */
  endsIn: number;
  words: string[];
  /** Aufgedeckte Karten (Farbe), null = noch verdeckt. Erst bei `over` steht in `key` der ganze Lageplan. */
  open: (GcColor | null)[];
  /** Ganzer Lageplan – NUR bei `over`, vorher null */
  key: GcColor[] | null;
  teams: Record<Team, string[]>;
  funker: Record<Team, string | null>;
  /** Haben den Lageplan schon gesehen (Ex-Funker), dürfen nicht mehr mitraten */
  ex: string[];
  start: Team;
  total: Record<Team, number>;
  found: Record<Team, number>;
  /** Team am Zug */
  turn: Team;
  turnNo: number;
  /** Hinweis dieses Zugs (null = Funker überlegt noch) */
  clue: GcClue | null;
  /** Schon aufgedeckte Karten in diesem Zug */
  guesses: number;
  /** Stimmen des ratenden Teams: Spieler → Kartenindex, −1 = „Fertig“ */
  votes: Record<string, number>;
  /** Karte (bzw. −1 = Fertig) mit Mehrheit der verbundenen Rater – wer dafür gestimmt hat, kann bestätigen */
  ready: number | null;
  last: GcReveal | null;
  /** Funkprotokoll: alle Hinweise des Spiels */
  log: GcClue[];
  winner: Team | null;
  why: 'cards' | 'alarm' | null;
}

export interface GcPrivate {
  /** funker = funkt gerade für sein Team · ex = hat den Plan gesehen, rät nicht mehr mit · team = rät mit */
  role: 'funker' | 'ex' | 'team';
  team: Team;
  /** Lageplan – nur für Funker und Ex-Funker */
  key: GcColor[] | null;
  /** Hinweis abgewiesen – `seq` zählt hoch */
  reject: { seq: number; text: string } | null;
}

export const gcOther = (t: Team): Team => (t === 'A' ? 'B' : 'A');

/** Versuche pro Zug: Zahl + 1 */
export const gcMaxGuesses = (n: number) => n + 1;

/** Mehrheit: mehr als die Hälfte der verbundenen Rater */
export const gcMajority = (voters: number) => Math.floor(voters / 2) + 1;

/** Name der Kartenart für Ansagen und Handy */
export const GC_COLOR_NAME: Record<GcColor, string> = { A: 'gelber Agent', B: 'blauer Agent', n: 'Passant', x: 'ALARM' };

// ------------------------------------------------------------------ Hinweis prüfen

/** Klein, ä/ö/ü/ß nach `fold`, andere Akzente weg (é → e), nur Buchstaben a–z */
function fold(s: string, map: Record<string, string>): string {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[äöüß]/g, (c) => map[c])
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z]/g, '');
}
const FOLD_E: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };
const FOLD_V: Record<string, string> = { ä: 'a', ö: 'o', ü: 'u', ß: 'ss' };

/** Für Enthält-Vergleiche: klein, Umlaute ausgeschrieben (ä → ae), nur Buchstaben – „Hütte“ beginnt so nicht mit „Hut“ */
export const gcNorm = (s: string) => fold(s, FOLD_E);

const CONS = /[^aeiouy]$/;

/**
 * Grober Wortstamm für Gleich-Vergleiche: Umlaute auf den Grundvokal (Mäuse → mause), dann EINE typische Endung weg
 * (Hunde → hund, Bücher → buch, Häuschen → haus, Königin → konig, Rosen → ros). Beide Seiten werden gleich behandelt.
 */
export function gcStem(s: string): string {
  const t = fold(s, FOLD_V);
  const cut = (end: string, ok = true) => (ok && t.endsWith(end) && t.length - end.length >= 3 ? t.slice(0, -end.length) : null);
  return (
    cut('innen', CONS.test(t.slice(0, -5))) ??
    cut('erin') ??
    cut('chen') ??
    cut('lein') ??
    cut('in', CONS.test(t.slice(0, -2))) ??
    cut('en') ??
    cut('er') ??
    cut('e') ??
    cut('n', t.endsWith('en')) ??
    t
  );
}

/**
 * Steckt `part` als Anfang oder Ende eines zusammengesetzten Worts in `whole` (Torwart, Eisbär, Seilbahn, Rathaus)?
 * Der Rest muss selbst nach einem Wortteil aussehen (≥ 3 Buchstaben, bei 3-Buchstaben-Teilen ≥ 4 und nur vorn) –
 * sonst wären Ballon, Drache oder Motor „zu nah“ an Ball, Rache und Tor.
 */
function compound(whole: string, part: string): boolean {
  if (part.length < 3 || whole.length < part.length + 3) return false;
  if (part.length === 3) return whole.startsWith(part) && whole.length - 3 >= 4;
  return whole.startsWith(part) || whole.endsWith(part);
}

/** Ist der Hinweis zu nah an diesem Kartenwort (gleich, Mehrzahl/Verkleinerung, Teil eines zusammengesetzten Worts)? */
export function gcTooClose(clue: string, word: string): boolean {
  const a = gcNorm(clue);
  const b = gcNorm(word);
  if (!a || !b) return false;
  if (a === b || a === `${b}s` || b === `${a}s`) return true;
  const sa = gcStem(clue);
  const sb = gcStem(word);
  if (sa === sb) return true;
  if (compound(a, b) || compound(b, a)) return true;
  // Stamm vorn im zusammengesetzten Wort: „Schneckenhaus“ ⊃ „schneck“, „Hundehütte“ ⊃ „hund“ (Stamm ab 4 Buchstaben)
  if (sb.length >= 4 && sb !== b && a.startsWith(sb) && a.length >= sb.length + 4) return true;
  if (sa.length >= 4 && sa !== a && b.startsWith(sa) && b.length >= sa.length + 4) return true;
  return false;
}

export type GcCheck = { ok: true; word: string } | { ok: false; text: string };

/** Hinweis säubern: ein Wort, Buchstaben und Bindestrich, erster Buchstabe groß */
export function gcCleanClue(raw: unknown): string {
  const t = String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'„“”‚‘’»«]+|["'„“”‚‘’»«.!?,;:]+$/g, '')
    .trim();
  return t ? t[0].toLocaleUpperCase('de-DE') + t.slice(1) : '';
}

/**
 * Darf der Funker diesen Hinweis geben? Ein einziges Wort (Buchstaben, Bindestrich), 2–20 Zeichen, keine Ziffern,
 * und es darf keinem noch verdeckten Kartenwort zu nah sein (gleich, Mehrzahl, Tippfehler, steckt drin oder umgekehrt).
 */
export function gcCheckClue(raw: unknown, covered: readonly string[]): GcCheck {
  const word = gcCleanClue(raw);
  if (!word) return { ok: false, text: 'Erst ein Wort eintippen!' };
  if (/\s/.test(word)) return { ok: false, text: 'Nur EIN Wort – ohne Leerzeichen!' };
  if (/\d/.test(word)) return { ok: false, text: 'Keine Ziffern – die Zahl kommt extra.' };
  if (!/^\p{L}[\p{L}'-]*$/u.test(word)) return { ok: false, text: 'Nur Buchstaben (und Bindestrich).' };
  if (word.length < 2) return { ok: false, text: 'Zu kurz!' };
  if (word.length > GEHEIM.MAX_CLUE) return { ok: false, text: `Höchstens ${GEHEIM.MAX_CLUE} Buchstaben.` };
  const hit = covered.find((w) => gcTooClose(word, w));
  if (hit) return { ok: false, text: `Zu nah an „${hit.toLocaleUpperCase('de-DE')}“ – das liegt auf dem Tisch!` };
  return { ok: true, word };
}

/** Lageplan auslosen: Startteam 7, anderes Team 6, 6 Passanten, 1 Alarm – gemischt */
export function gcDealKey(start: Team, rnd: () => number = Math.random): GcColor[] {
  const other = gcOther(start);
  const key: GcColor[] = [
    ...Array<GcColor>(GEHEIM.START_AGENTS).fill(start),
    ...Array<GcColor>(GEHEIM.OTHER_AGENTS).fill(other),
    ...Array<GcColor>(GEHEIM_NEUTRAL).fill('n'),
    'x',
  ];
  for (let i = key.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [key[i], key[j]] = [key[j], key[i]];
  }
  return key;
}

// ------------------------------------------------------------------ Wortliste

/**
 * Codewörter: alltagstaugliche Substantive, viele mit zwei Bedeutungen (Bank, Schloss, Läufer, Becken …), höchstens
 * 11 Zeichen (TV-Karte 80 px, Handy 4 Spalten). Keine Markennamen, keine Dubletten – auch nicht als Mehrzahl oder mit
 * anderem Umlaut – und kein Wort steckt in einem anderen (`npm run test:geheimcode` prüft das).
 */
export const GEHEIM_WORDS: string[] = [
  // Zwei Bedeutungen
  'Bank', 'Schloss', 'Birne', 'Maus', 'Leiter', 'Kiefer', 'Strauß', 'Ball', 'Hahn', 'Krone', 'Feder', 'Flügel',
  'Absatz', 'Bremse', 'Erde', 'Golf', 'Mutter', 'Note', 'Schimmel', 'Stift', 'Tau', 'Ton', 'Zug', 'Pflaster',
  'Raupe', 'Läufer', 'Blatt', 'Decke', 'Gericht', 'Kette', 'Kater', 'Pony', 'Laster', 'Messe', 'Nagel', 'Pass',
  'Puppe', 'Rock', 'Schalter', 'Scheibe', 'Schlange', 'Stamm', 'Steuer', 'Zelle', 'Bauer', 'Bogen', 'Bund', 'Dame',
  'Drache', 'Fliege', 'Gang', 'Iris', 'Karte', 'Kasse', 'Kern', 'Kiwi', 'Korn', 'Kran', 'Kreuz', 'Kugel',
  'Lager', 'Mark', 'Mast', 'Mine', 'Netz', 'Niete', 'Orange', 'Platte', 'Post', 'Quelle', 'Ring', 'Rolle',
  'Rost', 'Satz', 'Schale', 'Schein', 'Schild', 'Schirm', 'Schnecke', 'Seite', 'Spiegel', 'Spitze', 'Stab', 'Star',
  'Stern', 'Stock', 'Stoff', 'Strom', 'Tafel', 'Taste', 'Tor', 'Turm', 'Welle', 'Zylinder', 'Linse', 'Hering',
  'Waage', 'Widder', 'Skorpion', 'Krebs', 'Stier', 'Schütze', 'Zwilling', 'Steinbock', 'Becken', 'Takt', 'Venus',
  'Virus', 'Botschaft', 'Sirene', 'Springer', 'Bischof', 'Kegel', 'Bulle', 'Abzug', 'Anhänger', 'Auflauf', 'Boxer',
  'Brücke', 'Futter', 'Kapelle', 'Kreis', 'Linie', 'Matte', 'Riegel', 'Schuppe', 'Siegel',
  'Sohle', 'Spur', 'Strich', 'Tank', 'Tonne', 'Weiche', 'Zapfen', 'Wanze', 'Fessel', 'Hammer', 'Gabel', 'Muschel',
  'Pfeife', 'Pickel', 'Rampe', 'Schnitt', 'Schwamm', 'Bart', 'Bein', 'Glas',
  // Tiere
  'Hund', 'Katze', 'Pferd', 'Esel', 'Kuh', 'Schwein', 'Schaf', 'Ziege', 'Hase', 'Fuchs', 'Wolf', 'Bär', 'Tiger',
  'Löwe', 'Elefant', 'Affe', 'Zebra', 'Kamel', 'Pinguin', 'Adler', 'Eule', 'Taube', 'Ente', 'Gans',
  'Huhn', 'Papagei', 'Frosch', 'Biene', 'Ameise', 'Käfer', 'Wurm', 'Hai', 'Wal', 'Delfin', 'Krake', 'Igel',
  'Maulwurf', 'Biber', 'Robbe', 'Einhorn', 'Krokodil', 'Hamster', 'Wespe', 'Hirsch', 'Storch',
  'Möwe', 'Qualle', 'Floh', 'Faultier', 'Panda', 'Koala', 'Nashorn', 'Lama', 'Dackel', 'Pudel', 'Specht', 'Rabe',
  'Spatz', 'Schwan', 'Gorilla', 'Saurier', 'Mammut', 'Ochse', 'Lamm', 'Ferkel', 'Küken', 'Libelle', 'Luchs',
  'Elch', 'Rentier', 'Tukan', 'Flamingo', 'Spinne', 'Mücke', 'Fisch',
  // Essen & Trinken
  'Apfel', 'Banane', 'Kirsche', 'Erdbeere', 'Zitrone', 'Nuss', 'Tomate', 'Gurke', 'Möhre', 'Zwiebel',
  'Knoblauch', 'Brot', 'Brezel', 'Kuchen', 'Torte', 'Keks', 'Waffel', 'Pizza', 'Nudel', 'Suppe', 'Wurst', 'Käse',
  'Butter', 'Honig', 'Zucker', 'Salz', 'Pfeffer', 'Senf', 'Milch', 'Kaffee', 'Tee', 'Saft', 'Bier',
  'Sekt', 'Popcorn', 'Bonbon', 'Eis', 'Schokolade', 'Kakao', 'Marmelade', 'Pudding', 'Müsli', 'Salat',
  'Pommes', 'Kohl', 'Paprika', 'Melone', 'Ananas', 'Erbse', 'Bohne', 'Kürbis', 'Spargel', 'Toast', 'Lakritz',
  'Knödel', 'Schnitzel', 'Gulasch', 'Sushi', 'Kaugummi', 'Lolli', 'Muffin', 'Joghurt',
  'Quark', 'Sahne', 'Mehl', 'Reis', 'Essig', 'Krapfen', 'Zimt', 'Vanille', 'Pflaume', 'Traube', 'Rosine',
  'Mais', 'Brokkoli', 'Olive', 'Pilz',
  // Zuhause & Dinge
  'Tisch', 'Stuhl', 'Sofa', 'Bett', 'Lampe', 'Teppich', 'Vorhang', 'Fenster', 'Tür', 'Schlüssel', 'Kerze', 'Uhr',
  'Wecker', 'Kissen', 'Tasse', 'Teller', 'Löffel', 'Topf', 'Pfanne', 'Kanne', 'Flasche', 'Schüssel',
  'Herd', 'Ofen', 'Besen', 'Eimer', 'Seife', 'Kamm', 'Föhn', 'Schere',
  'Kleber', 'Faden', 'Knopf', 'Korb', 'Tüte', 'Koffer', 'Rucksack', 'Brille', 'Münze', 'Brief', 'Paket', 'Stempel',
  'Buch', 'Heft', 'Pinsel', 'Papier', 'Zettel', 'Kalender', 'Foto', 'Bild', 'Rahmen', 'Vase', 'Kaktus', 'Schraube',
  'Zange', 'Säge', 'Bohrer', 'Seil', 'Kabel', 'Stecker', 'Batterie', 'Magnet', 'Lupe',
  'Kamera', 'Radio', 'Telefon', 'Handy', 'Computer', 'Drucker', 'Roboter', 'Wanne',
  'Dusche', 'Toilette', 'Bügeleisen', 'Staubsauger', 'Sessel', 'Regal', 'Schrank', 'Kommode', 'Hocker',
  'Thermometer', 'Schaufel', 'Harke', 'Zaun', 'Klingel', 'Antenne', 'Laterne',
  'Fackel', 'Streichholz', 'Wolle', 'Nadel', 'Teddy', 'Kreisel', 'Würfel', 'Puzzle',
  // Kleidung & Schmuck
  'Hut', 'Mütze', 'Mantel', 'Jacke', 'Hose', 'Kleid', 'Hemd', 'Socke', 'Schuh', 'Stiefel', 'Gürtel',
  'Krawatte', 'Pullover', 'Anzug', 'Pyjama', 'Maske', 'Perücke', 'Kittel', 'Schürze', 'Uniform',
  'Helm', 'Kappe', 'Pantoffel', 'Weste', 'Brosche', 'Diadem', 'Schleier', 'Umhang', 'Perle',
  // Körper
  'Kopf', 'Hand', 'Fuß', 'Arm', 'Auge', 'Ohr', 'Nase', 'Mund', 'Zahn', 'Zunge', 'Herz', 'Knie', 'Finger', 'Daumen',
  'Bauch', 'Haar', 'Hals', 'Muskel', 'Knochen', 'Skelett', 'Gehirn', 'Lippe', 'Wange', 'Stirn', 'Nabel',
  'Schulter', 'Ferse', 'Zeh', 'Träne',
  // Natur, Wetter & Weltall
  'Sonne', 'Mond', 'Planet', 'Komet', 'Himmel', 'Wolke', 'Regen', 'Schnee', 'Blitz', 'Donner', 'Nebel', 'Wind',
  'Sturm', 'Feuer', 'Wasser', 'Luft', 'Berg', 'Tal', 'Hügel', 'Vulkan', 'Höhle', 'Wald', 'Baum', 'Wurzel',
  'Gras', 'Rose', 'Tulpe', 'Moos', 'Fluss', 'See', 'Meer', 'Insel', 'Wüste', 'Sand', 'Fels', 'Kristall',
  'Gold', 'Silber', 'Diamant', 'Gletscher', 'Sumpf', 'Blume', 'Gewitter', 'Hagel', 'Frost', 'Lawine',
  'Galaxie', 'Rakete', 'Satellit', 'Meteor', 'Ufo', 'Alien', 'Mars', 'Jupiter', 'Eichel', 'Kastanie', 'Tanne',
  'Palme', 'Eiche', 'Klee', 'Brennnessel', 'Oase', 'Dschungel',
  // Orte & Gebäude
  'Haus', 'Hütte', 'Burg', 'Kirche', 'Schule', 'Kino', 'Theater', 'Museum', 'Zoo', 'Zirkus', 'Bahnhof', 'Hafen',
  'Tunnel', 'Straße', 'Markt', 'Laden', 'Bäckerei', 'Apotheke', 'Gefängnis',
  'Bibliothek', 'Stadion', 'Garten', 'Park', 'Spielplatz', 'Keller', 'Dach', 'Garage', 'Bad',
  'Treppe', 'Aufzug', 'Balkon', 'Zelt', 'Mühle', 'Fabrik', 'Labor', 'Büro', 'Palast', 'Tempel',
  'Pyramide', 'Ruine', 'Kloster', 'Iglu', 'Hotel', 'Kiosk', 'Kneipe', 'Sauna', 'Arena', 'Grenze', 'Dorf', 'Stadt',
  'Zentrale', 'Bunker', 'Tresor',
  // Verkehr & Technik
  'Auto', 'Bus', 'Fahrrad', 'Traktor', 'Taxi', 'Schiff', 'Boot', 'Kanu', 'Floß',
  'Flugzeug', 'Ballon', 'Kutsche', 'Schlitten', 'Ampel', 'Reifen', 'Lenkrad', 'Anker', 'Segel', 'Gleis',
  'Motor', 'Propeller', 'Bagger', 'Karussell', 'Achterbahn', 'Laser', 'Radar', 'Akku',
  'Chip', 'Code', 'Pixel',
  // Menschen & Gestalten
  'Arzt', 'Koch', 'Bäcker', 'Lehrer', 'Pilot', 'Kapitän', 'Pirat', 'Ritter', 'König', 'Prinz', 'Hexe',
  'Zauberer', 'Riese', 'Zwerg', 'Geist', 'Vampir', 'Engel', 'Teufel', 'Detektiv', 'Spion', 'Agent', 'Dieb',
  'Polizist', 'Richter', 'Clown', 'Fee', 'Nixe', 'Cowboy', 'Astronaut', 'Jäger', 'Maler',
  'Sänger', 'Gärtner', 'Schmied', 'Mönch', 'Nonne', 'Hirte', 'Ninja', 'Monster', 'Mumie',
  'Zombie', 'Superheld', 'Wikinger', 'Sheriff', 'Butler', 'Kellner', 'Kaiser', 'Graf', 'Papst',
  'Kobold', 'Troll', 'Elfe', 'Yeti', 'Sphinx', 'Baby', 'Oma',
  // Freizeit, Sport & Musik
  'Tennis', 'Ski', 'Schach', 'Gitarre', 'Geige', 'Flöte', 'Klavier', 'Harfe', 'Trompete', 'Glocke', 'Trommel',
  'Lied', 'Bühne', 'Konzert', 'Party', 'Medaille', 'Pokal', 'Rekord', 'Rätsel', 'Witz', 'Märchen', 'Film', 'Comic',
  'Oper', 'Karaoke', 'Pfeil', 'Bumerang', 'Schaukel', 'Rutsche', 'Trampolin', 'Joker', 'Trumpf', 'Lotto',
  'Hantel', 'Sattel', 'Tanz', 'Walzer', 'Mikrofon', 'Chor', 'Orgel', 'Tuba', 'Schläger', 'Trikot',
  'Murmel', 'Wippe',
  // Geheimes & Abstraktes
  'Geld', 'Geschenk', 'Geheimnis', 'Plan', 'Schatz', 'Bombe', 'Signal', 'Rauch', 'Schatten', 'Licht', 'Echo',
  'Traum', 'Wunsch', 'Glück', 'Pech', 'Zufall', 'Fluch', 'Liebe', 'Angst', 'Mut', 'Zeit', 'Beweis',
  'Alibi', 'Tarnung', 'Versteck', 'Falle', 'Köder', 'Lösung', 'Ausweis', 'Akte', 'Mission', 'Auftrag',
  'Funkspruch', 'Fernrohr', 'Frieden', 'Rache', 'Lüge',
];

// ------------------------------------------------------------------ Wortgruppen (Bots)

/**
 * Kleine Begriffswelt für Testspieler: Ein Funker-Bot sucht eine Gruppe mit möglichst vielen eigenen Agenten (ohne
 * ALARM) und funkt eines ihrer Stichwörter; Rater-Bots schlagen das Stichwort hier nach und tippen auf passende Karten.
 * Ein Wort darf in mehreren Gruppen stehen (genau das macht das Spiel aus). Darf schwach sein – Bots sind zum Testen.
 */
export const GEHEIM_GROUPS: { hints: string[]; words: string[] }[] = [
  { hints: ['Tier', 'Säugetier', 'Fell'], words: ['Zoo', 'Hund', 'Katze', 'Pferd', 'Esel', 'Kuh', 'Schwein', 'Schaf', 'Ziege', 'Hase', 'Fuchs', 'Wolf', 'Bär', 'Tiger', 'Löwe', 'Elefant', 'Affe', 'Zebra', 'Kamel', 'Panda', 'Koala', 'Nashorn', 'Lama', 'Biber', 'Igel', 'Maulwurf', 'Hirsch', 'Elch', 'Luchs', 'Gorilla', 'Rentier', 'Hamster', 'Maus', 'Kater', 'Pony', 'Dackel', 'Pudel', 'Ochse', 'Lamm', 'Ferkel', 'Bulle', 'Faultier'] },
  { hints: ['Vogel', 'Federn', 'Nest'], words: ['Adler', 'Eule', 'Taube', 'Ente', 'Gans', 'Huhn', 'Hahn', 'Papagei', 'Storch', 'Möwe', 'Specht', 'Rabe', 'Spatz', 'Schwan', 'Pinguin', 'Strauß', 'Star', 'Küken', 'Flamingo', 'Tukan', 'Feder', 'Flügel'] },
  { hints: ['Insekt', 'Krabbeltier'], words: ['Biene', 'Ameise', 'Fliege', 'Mücke', 'Käfer', 'Wespe', 'Floh', 'Raupe', 'Libelle', 'Wanze', 'Spinne'] },
  { hints: ['Ozean', 'Unterwasser', 'Tauchen'], words: ['Hafen', 'Hai', 'Wal', 'Delfin', 'Krake', 'Qualle', 'Robbe', 'Fisch', 'Krebs', 'Muschel', 'Hering', 'Welle', 'Anker', 'Schiff', 'Insel', 'Meer', 'Möwe', 'Perle'] },
  { hints: ['Obst', 'Frucht'], words: ['Apfel', 'Birne', 'Banane', 'Kirsche', 'Erdbeere', 'Zitrone', 'Orange', 'Kiwi', 'Melone', 'Ananas', 'Pflaume', 'Traube', 'Rosine', 'Olive', 'Nuss'] },
  { hints: ['Gemüse', 'Beet'], words: ['Tomate', 'Gurke', 'Möhre', 'Zwiebel', 'Knoblauch', 'Kohl', 'Paprika', 'Erbse', 'Bohne', 'Kürbis', 'Spargel', 'Brokkoli', 'Mais', 'Pilz', 'Salat'] },
  { hints: ['Süßigkeit', 'Nachtisch', 'Naschen'], words: ['Kuchen', 'Torte', 'Keks', 'Waffel', 'Bonbon', 'Eis', 'Schokolade', 'Pudding', 'Lakritz', 'Kaugummi', 'Lolli', 'Muffin', 'Honig', 'Zucker', 'Krapfen', 'Marmelade', 'Popcorn', 'Sahne', 'Vanille', 'Zimt'] },
  { hints: ['Frühstück', 'Morgen'], words: ['Brot', 'Brezel', 'Butter', 'Honig', 'Marmelade', 'Kaffee', 'Tee', 'Milch', 'Müsli', 'Toast', 'Joghurt', 'Quark', 'Saft', 'Käse', 'Wurst', 'Wecker', 'Sonne'] },
  { hints: ['Getränk', 'Durst', 'Prost'], words: ['Kaffee', 'Tee', 'Saft', 'Bier', 'Sekt', 'Milch', 'Kakao', 'Wasser', 'Flasche', 'Glas', 'Tasse', 'Kanne'] },
  { hints: ['Kochen', 'Rezept', 'Herdplatte'], words: ['Topf', 'Pfanne', 'Kanne', 'Herd', 'Ofen', 'Gabel', 'Löffel', 'Teller', 'Tasse', 'Schüssel', 'Koch', 'Schale', 'Mehl', 'Salz', 'Pfeffer', 'Essig', 'Waage', 'Suppe', 'Nudel', 'Reis', 'Gulasch', 'Knödel', 'Schnitzel', 'Auflauf'] },
  { hints: ['Brettspiel', 'Spielfigur'], words: ['König', 'Dame', 'Turm', 'Läufer', 'Springer', 'Bauer', 'Schach', 'Würfel', 'Karte', 'Puzzle', 'Joker', 'Trumpf', 'Kegel', 'Murmel'] },
  { hints: ['Fantasy', 'Sage', 'Fabelwesen'], words: ['Hexe', 'Zauberer', 'Riese', 'Zwerg', 'Fee', 'Nixe', 'Drache', 'Einhorn', 'Prinz', 'Schloss', 'König', 'Krone', 'Kobold', 'Troll', 'Elfe', 'Fluch', 'Märchen', 'Frosch', 'Ritter', 'Burg', 'Turm', 'Spiegel', 'Yeti', 'Sphinx'] },
  { hints: ['Grusel', 'Halloween', 'Spuk'], words: ['Geist', 'Vampir', 'Monster', 'Mumie', 'Zombie', 'Skelett', 'Kürbis', 'Hexe', 'Spinne', 'Fluch', 'Schatten', 'Nebel', 'Knochen', 'Kerze', 'Teufel', 'Maske', 'Keller', 'Ruine'] },
  { hints: ['Weltraum', 'All', 'Kosmos'], words: ['Sonne', 'Mond', 'Stern', 'Planet', 'Komet', 'Rakete', 'Satellit', 'Astronaut', 'Alien', 'Ufo', 'Galaxie', 'Meteor', 'Mars', 'Venus', 'Jupiter', 'Himmel', 'Laser', 'Erde', 'Antenne'] },
  { hints: ['Wetter', 'Unwetter', 'Vorhersage'], words: ['Sonne', 'Regen', 'Schnee', 'Blitz', 'Donner', 'Nebel', 'Wind', 'Sturm', 'Wolke', 'Gewitter', 'Hagel', 'Frost', 'Lawine', 'Schirm', 'Himmel', 'Thermometer'] },
  { hints: ['Wald', 'Förster', 'Unterholz'], words: ['Baum', 'Wurzel', 'Blatt', 'Moos', 'Pilz', 'Tanne', 'Eiche', 'Eichel', 'Kastanie', 'Fuchs', 'Hirsch', 'Specht', 'Igel', 'Luchs', 'Stamm', 'Zapfen', 'Jäger', 'Hütte', 'Wolf', 'Eule'] },
  { hints: ['Garten', 'Blumenbeet', 'Gießen'], words: ['Garten', 'Rose', 'Tulpe', 'Blume', 'Klee', 'Gras', 'Gärtner', 'Vase', 'Strauß', 'Harke', 'Schaufel', 'Zaun', 'Biene', 'Brennnessel', 'Kaktus', 'Palme', 'Schaukel', 'Wippe', 'Schnecke', 'Maulwurf'] },
  { hints: ['Landschaft', 'Gebirge', 'Wandern'], words: ['Berg', 'Tal', 'Hügel', 'Vulkan', 'Höhle', 'Gletscher', 'Fels', 'Lawine', 'Fluss', 'See', 'Wüste', 'Oase', 'Sumpf', 'Insel', 'Dschungel', 'Quelle', 'Wald', 'Rucksack', 'Zelt'] },
  { hints: ['Schmuck', 'Juwelier', 'Glitzer'], words: ['Gold', 'Silber', 'Diamant', 'Kristall', 'Ring', 'Kette', 'Krone', 'Schatz', 'Münze', 'Perle', 'Brosche', 'Diadem', 'Tresor', 'Spiegel'] },
  { hints: ['Kleidung', 'Kleiderschrank', 'Mode'], words: ['Hut', 'Mütze', 'Mantel', 'Jacke', 'Hose', 'Rock', 'Kleid', 'Hemd', 'Socke', 'Schuh', 'Stiefel', 'Gürtel', 'Krawatte', 'Pullover', 'Anzug', 'Pyjama', 'Weste', 'Kittel', 'Schürze', 'Uniform', 'Kappe', 'Pantoffel', 'Umhang', 'Schrank', 'Knopf', 'Absatz', 'Sohle'] },
  { hints: ['Körper', 'Anatomie', 'Skelett'], words: ['Kopf', 'Hand', 'Fuß', 'Arm', 'Bein', 'Auge', 'Ohr', 'Nase', 'Mund', 'Zahn', 'Zunge', 'Herz', 'Knie', 'Finger', 'Daumen', 'Bauch', 'Haar', 'Bart', 'Hals', 'Muskel', 'Knochen', 'Gehirn', 'Lippe', 'Wange', 'Stirn', 'Nabel', 'Schulter', 'Ferse', 'Zeh', 'Kiefer', 'Nagel', 'Iris', 'Becken'] },
  { hints: ['Werkzeug', 'Werkstatt', 'Heimwerker'], words: ['Hammer', 'Nagel', 'Schraube', 'Zange', 'Säge', 'Bohrer', 'Schere', 'Kleber', 'Seil', 'Leiter', 'Schaufel', 'Harke', 'Pinsel', 'Lupe', 'Magnet', 'Kabel'] },
  { hints: ['Technik', 'Elektronik', 'Strom'], words: ['Computer', 'Maus', 'Drucker', 'Handy', 'Telefon', 'Kamera', 'Radio', 'Kabel', 'Stecker', 'Batterie', 'Akku', 'Chip', 'Code', 'Pixel', 'Virus', 'Netz', 'Roboter', 'Antenne', 'Laser', 'Radar', 'Taste', 'Schalter', 'Fenster', 'Mikrofon', 'Birne', 'Lampe'] },
  { hints: ['Musik', 'Band', 'Orchester'], words: ['Gitarre', 'Geige', 'Flöte', 'Klavier', 'Harfe', 'Trompete', 'Glocke', 'Trommel', 'Note', 'Ton', 'Lied', 'Bühne', 'Konzert', 'Oper', 'Chor', 'Orgel', 'Tuba', 'Becken', 'Takt', 'Mikrofon', 'Sänger', 'Walzer', 'Tanz', 'Karaoke', 'Bogen', 'Sirene'] },
  { hints: ['Sport', 'Turnier', 'Olympia'], words: ['Ball', 'Tor', 'Netz', 'Schläger', 'Golf', 'Tennis', 'Ski', 'Medaille', 'Pokal', 'Rekord', 'Stadion', 'Arena', 'Läufer', 'Pfeil', 'Bogen', 'Hantel', 'Sattel', 'Kegel', 'Trampolin', 'Boxer', 'Helm', 'Trikot', 'Matte', 'Springer', 'Schütze', 'Schlitten'] },
  { hints: ['Verkehr', 'Fahrzeug', 'Unterwegs'], words: ['Auto', 'Bus', 'Zug', 'Fahrrad', 'Laster', 'Traktor', 'Taxi', 'Flugzeug', 'Ballon', 'Kutsche', 'Schlitten', 'Ampel', 'Reifen', 'Lenkrad', 'Gleis', 'Bremse', 'Motor', 'Bagger', 'Tank', 'Garage', 'Straße', 'Tunnel', 'Brücke', 'Bahnhof', 'Pilot', 'Kran', 'Weiche', 'Anhänger', 'Boot', 'Schiff'] },
  { hints: ['Möbel', 'Wohnung', 'Zuhause'], words: ['Tisch', 'Stuhl', 'Sofa', 'Bett', 'Lampe', 'Spiegel', 'Teppich', 'Vorhang', 'Fenster', 'Tür', 'Schlüssel', 'Schloss', 'Kissen', 'Decke', 'Sessel', 'Regal', 'Schrank', 'Kommode', 'Hocker', 'Keller', 'Dach', 'Treppe', 'Balkon', 'Bad', 'Wanne', 'Dusche', 'Toilette', 'Klingel', 'Haus'] },
  { hints: ['Putzen', 'Badezimmer', 'Sauber'], words: ['Seife', 'Kamm', 'Föhn', 'Schwamm', 'Dusche', 'Wanne', 'Toilette', 'Besen', 'Eimer', 'Staubsauger', 'Bügeleisen', 'Sauna', 'Becken', 'Spiegel'] },
  { hints: ['Schule', 'Unterricht', 'Klasse'], words: ['Schule', 'Buch', 'Heft', 'Stift', 'Papier', 'Zettel', 'Kalender', 'Tafel', 'Lehrer', 'Pinsel', 'Kleber', 'Schere', 'Note', 'Bibliothek', 'Rätsel', 'Lupe', 'Rucksack', 'Linie', 'Strich', 'Kreis'] },
  { hints: ['Büro', 'Verwaltung', 'Papierkram'], words: ['Büro', 'Akte', 'Drucker', 'Brief', 'Post', 'Stempel', 'Zettel', 'Papier', 'Kalender', 'Computer', 'Telefon', 'Stift', 'Kleber', 'Ausweis', 'Pass', 'Steuer', 'Siegel', 'Paket'] },
  { hints: ['Adel', 'Herrscher', 'Thron'], words: ['König', 'Prinz', 'Kaiser', 'Graf', 'Krone', 'Schloss', 'Burg', 'Palast', 'Ritter', 'Butler', 'Diadem', 'Dame', 'Umhang', 'Siegel'] },
  { hints: ['Religion', 'Gottesdienst', 'Glaube'], words: ['Kirche', 'Kloster', 'Mönch', 'Nonne', 'Papst', 'Bischof', 'Engel', 'Teufel', 'Kapelle', 'Kreuz', 'Glocke', 'Orgel', 'Kerze', 'Chor', 'Tempel', 'Himmel', 'Messe'] },
  { hints: ['Verbrechen', 'Krimi', 'Polizei'], words: ['Polizist', 'Detektiv', 'Dieb', 'Richter', 'Gericht', 'Gefängnis', 'Zelle', 'Spur', 'Beweis', 'Alibi', 'Tresor', 'Bank', 'Sheriff', 'Lupe', 'Akte', 'Falle', 'Maske', 'Fessel', 'Sirene', 'Lüge', 'Rache'] },
  { hints: ['Spionage', 'Geheimdienst', 'Undercover'], words: ['Agent', 'Spion', 'Geheimnis', 'Code', 'Tarnung', 'Versteck', 'Wanze', 'Mission', 'Auftrag', 'Funkspruch', 'Ausweis', 'Akte', 'Zentrale', 'Botschaft', 'Signal', 'Bunker', 'Tresor', 'Schatten', 'Pass', 'Kamera', 'Ninja'] },
  { hints: ['Abenteuer', 'Seeräuber', 'Expedition'], words: ['Pirat', 'Schatz', 'Anker', 'Schiff', 'Insel', 'Kapitän', 'Fernrohr', 'Papagei', 'Karte', 'Segel', 'Floß', 'Höhle', 'Dschungel', 'Kanu', 'Fackel', 'Seil'] },
  { hints: ['Jahrmarkt', 'Kirmes', 'Spaß'], words: ['Zirkus', 'Clown', 'Ballon', 'Karussell', 'Achterbahn', 'Party', 'Konzert', 'Karaoke', 'Popcorn', 'Zauberer', 'Kreisel', 'Schaukel', 'Rutsche', 'Trampolin', 'Witz', 'Geschenk', 'Torte', 'Maske', 'Lotto', 'Spielplatz', 'Wippe'] },
  { hints: ['Licht', 'Feuer', 'Flamme'], words: ['Licht', 'Feuer', 'Kerze', 'Lampe', 'Laterne', 'Fackel', 'Streichholz', 'Sonne', 'Blitz', 'Rauch', 'Vulkan', 'Stern', 'Birne', 'Schatten', 'Laser', 'Ofen', 'Herd', 'Drache'] },
  { hints: ['Geld', 'Einkaufen', 'Bezahlen'], words: ['Geld', 'Münze', 'Schein', 'Bank', 'Kasse', 'Markt', 'Laden', 'Kiosk', 'Tüte', 'Korb', 'Tresor', 'Gold', 'Lotto', 'Mark', 'Steuer', 'Schatz', 'Bäckerei', 'Apotheke'] },
  { hints: ['Zeit', 'Pünktlich', 'Termin'], words: ['Zeit', 'Uhr', 'Wecker', 'Kalender', 'Takt', 'Kerze', 'Glocke', 'Sand', 'Sonne', 'Mond'] },
  { hints: ['Sternzeichen', 'Horoskop'], words: ['Widder', 'Stier', 'Zwilling', 'Krebs', 'Löwe', 'Waage', 'Skorpion', 'Schütze', 'Steinbock', 'Fisch', 'Stern', 'Mond'] },
  { hints: ['Schlafen', 'Nacht', 'Müde'], words: ['Bett', 'Kissen', 'Decke', 'Pyjama', 'Traum', 'Mond', 'Stern', 'Eule', 'Wecker', 'Teddy', 'Schaf', 'Pantoffel', 'Laterne', 'Kerze', 'Faultier', 'Sofa'] },
  { hints: ['Spielzeug', 'Kinderzimmer'], words: ['Puppe', 'Teddy', 'Kreisel', 'Ball', 'Würfel', 'Puzzle', 'Schaukel', 'Rutsche', 'Spielplatz', 'Murmel', 'Kugel', 'Lolli', 'Baby', 'Wippe', 'Comic', 'Roboter'] },
  { hints: ['Wissenschaft', 'Forschung', 'Experiment'], words: ['Labor', 'Lupe', 'Magnet', 'Kristall', 'Thermometer', 'Linse', 'Batterie', 'Roboter', 'Rakete', 'Virus', 'Skelett', 'Gehirn', 'Saurier', 'Mammut', 'Satellit', 'Strom'] },
  { hints: ['Reise', 'Gepäck', 'Ausflug'], words: ['Koffer', 'Rucksack', 'Zelt', 'Hotel', 'Flugzeug', 'Pass', 'Ausweis', 'Karte', 'Kamera', 'Bahnhof', 'Zug', 'Insel', 'Taxi', 'Foto'] },
  { hints: ['Form', 'Geometrie', 'Mathe'], words: ['Kugel', 'Kreis', 'Kreuz', 'Stern', 'Herz', 'Pyramide', 'Würfel', 'Zylinder', 'Kegel', 'Linie', 'Strich', 'Spitze', 'Platte', 'Scheibe', 'Ring', 'Welle', 'Bogen'] },
  { hints: ['Ägypten', 'Pharao'], words: ['Pyramide', 'Mumie', 'Kamel', 'Wüste', 'Oase', 'Sand', 'Sphinx', 'Skorpion', 'Tempel', 'Palme', 'Schatz', 'Ruine'] },
  { hints: ['Bauernhof', 'Landwirtschaft', 'Stall'], words: ['Bauer', 'Traktor', 'Kuh', 'Schwein', 'Schaf', 'Ziege', 'Huhn', 'Hahn', 'Pferd', 'Esel', 'Ferkel', 'Küken', 'Mühle', 'Korn', 'Mais', 'Ochse', 'Lamm', 'Gans', 'Ente', 'Zaun', 'Milch', 'Bulle', 'Stier', 'Futter'] },
  { hints: ['Winter', 'Kälte', 'Frieren'], words: ['Schnee', 'Eis', 'Ski', 'Schlitten', 'Mütze', 'Frost', 'Gletscher', 'Lawine', 'Iglu', 'Pinguin', 'Rentier', 'Elch', 'Yeti', 'Kakao', 'Mantel', 'Stiefel', 'Tanne'] },
  { hints: ['Innenstadt', 'Großstadt', 'Viertel'], words: ['Straße', 'Ampel', 'Markt', 'Kirche', 'Bahnhof', 'Kino', 'Theater', 'Museum', 'Hotel', 'Kiosk', 'Kneipe', 'Park', 'Bus', 'Taxi', 'Laterne', 'Brücke', 'Tunnel', 'Turm', 'Bank', 'Apotheke', 'Bäckerei', 'Stadt', 'Dorf'] },
  { hints: ['Mittelalter', 'Geschichte', 'Burgfräulein'], words: ['Ritter', 'Burg', 'Schild', 'Helm', 'Wikinger', 'Ruine', 'Kaiser', 'Turm', 'Pferd', 'Bogen', 'Pfeil', 'Fackel', 'Kutsche', 'Mühle', 'Schmied', 'Kloster', 'Mönch', 'Drache', 'König', 'Graf'] },
  { hints: ['Beruf', 'Arbeit', 'Job'], words: ['Arzt', 'Koch', 'Bäcker', 'Lehrer', 'Pilot', 'Kapitän', 'Polizist', 'Richter', 'Jäger', 'Maler', 'Sänger', 'Gärtner', 'Schmied', 'Kellner', 'Butler', 'Astronaut', 'Bauer', 'Detektiv', 'Clown'] },
  { hints: ['Krankheit', 'Doktor', 'Gesundheit'], words: ['Arzt', 'Pflaster', 'Virus', 'Apotheke', 'Thermometer', 'Pickel', 'Träne', 'Kittel', 'Knochen', 'Herz', 'Zahn', 'Maske', 'Nadel'] },
  { hints: ['Gefühl', 'Emotion', 'Herzschmerz'], words: ['Liebe', 'Angst', 'Mut', 'Glück', 'Pech', 'Träne', 'Herz', 'Wunsch', 'Traum', 'Rache', 'Lüge', 'Witz', 'Geschenk'] },
  { hints: ['Western', 'Wildwest', 'Saloon'], words: ['Cowboy', 'Sheriff', 'Pferd', 'Sattel', 'Hut', 'Stiefel', 'Kaktus', 'Wüste', 'Kutsche', 'Stern', 'Bulle', 'Gold', 'Kneipe', 'Bank'] },
  { hints: ['Imbiss', 'Fastfood', 'Lieferdienst'], words: ['Pizza', 'Pommes', 'Sushi', 'Senf', 'Wurst', 'Toast', 'Nudel', 'Salat', 'Kiosk', 'Schnitzel', 'Gulasch', 'Tüte', 'Pilz'] },
  { hints: ['Filmabend', 'Blockbuster', 'Leinwand'], words: ['Film', 'Kino', 'Comic', 'Popcorn', 'Superheld', 'Monster', 'Alien', 'Zombie', 'Vampir', 'Kamera', 'Theater', 'Bühne', 'Ninja', 'Cowboy', 'Pirat', 'Detektiv'] },
  { hints: ['Nähen', 'Schneiderei', 'Handarbeit'], words: ['Faden', 'Nadel', 'Wolle', 'Knopf', 'Schere', 'Stoff', 'Schnitt', 'Kleid', 'Hemd', 'Perücke', 'Schleier', 'Puppe', 'Rahmen'] },
  { hints: ['Hochzeit', 'Heiraten', 'Trauung'], words: ['Schleier', 'Ring', 'Kleid', 'Torte', 'Kirche', 'Kapelle', 'Anzug', 'Liebe', 'Strauß', 'Sekt', 'Rose', 'Kutsche', 'Foto', 'Geschenk', 'Glocke'] },
  { hints: ['Explosion', 'Sprengung', 'Knall'], words: ['Bombe', 'Mine', 'Rakete', 'Feuer', 'Vulkan', 'Rauch', 'Blitz', 'Donner', 'Bunker', 'Echo', 'Ballon', 'Popcorn', 'Fackel'] },
  { hints: ['Bergbau', 'Gestein'], words: ['Mine', 'Kristall', 'Diamant', 'Gold', 'Silber', 'Höhle', 'Fels', 'Tunnel', 'Lager', 'Zwerg', 'Bohrer', 'Lampe'] },
  { hints: ['Familie', 'Verwandtschaft'], words: ['Oma', 'Mutter', 'Baby', 'Haus', 'Geschenk', 'Liebe', 'Foto', 'Kuchen', 'Teddy', 'Zwilling'] },
];

/** Gruppen, deren Stichwort zum Hinweis passt (gleich oder gleicher Stamm) – für Rater-Bots */
export function gcGroupsFor(clue: string): { hints: string[]; words: string[] }[] {
  const n = gcNorm(clue);
  const s = gcStem(clue);
  if (!n) return [];
  return GEHEIM_GROUPS.filter((g) => g.hints.some((h) => gcNorm(h) === n || gcStem(h) === s));
}
