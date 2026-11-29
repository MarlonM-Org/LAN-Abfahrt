/**
 * Chaos-Cockpit (`flieger`, à la Spaceteam): Inhalte des klapprigen Raumfrachters – Etappen der Route und
 * die Beschriftungen der Knöpfe und Schalter. Zeiten, Ziele und Treibstoff stehen in `FLIEGER` (`shared/games.ts`).
 *
 * Namen werden quer durch den Raum gerufen: kurz, mit eindeutigem ersten Wort (keine zwei fangen gleich an)
 * und ohne großes Ä/Ö/Ü am Anfang (die Pixel-Schrift am TV hat keine großen Umlaute).
 */

/** Zwischenstopps: Etappe i fliegt von COCKPIT_ROUTE[i] nach COCKPIT_ROUTE[i + 1] (Texte nennen sie ohne Artikel) */
export const COCKPIT_ROUTE = ['Erde', 'Mondbasis', 'Marsstation', 'Saturnringe', 'Pluto'];

/** Namen der Bedienelemente – 12 Spieler × 6 Elemente dürfen sich nie wiederholen */
export const COCKPIT_NAMES = [
  'Quanten-Quirl', 'Antimaterie-Abfluss', 'Warp-Kurbel', 'Plasma-Pümpel', 'Wurmloch-Wischer', 'Schwarzloch-Stöpsel',
  'Hyperraum-Hupe', 'Kometen-Kehrer', 'Meteoriten-Mixer', 'Sternenstaub-Sauger', 'Raumzeit-Bügeleisen', 'Tachyonen-Toaster',
  'Laser-Löffel', 'Kernfusions-Fritteuse', 'Pulsar-Pinsel', 'Galaxien-Gabel', 'Deflektor-Dimmer', 'Teleporter-Trichter',
  'Alien-Abwehr', 'Ufo-Klingel', 'Marsmännchen-Melder', 'Milchstraßen-Kompass', 'Raketen-Rührstab', 'Düsen-Dübel',
  'Lichtjahr-Lineal', 'Parsec-Pedal', 'Nachbrenner-Schnuller', 'Bordcomputer-Beruhiger', 'Funkfeuer-Flöte', 'Sauerstoff-Sprudler',
  'Kraftfeld-Klemme', 'Zeitreise-Zünder', 'Roboterarm-Rüttler', 'Neutrino-Sieb', 'Magnet-Mopp', 'Dilithium-Dose',
  'Hologramm-Hobel', 'Notfall-Konfetti', 'Positronen-Popcorn', 'Atom-Akkordeon', 'Satelliten-Rassel', 'Gamma-Gong',
  'Weltall-Wecker', 'Orbit-Lift', 'Glitzer-Generator', 'Spiralnebel-Spritze', 'Elektronen-Eierkocher', 'Supernova-Sicherung',
  'Urknall-Unterdrücker', 'Zentrifugen-Zahnbürste', 'Asteroiden-Rasierer', 'Turbinen-Tröte', 'Bremsklotz-Beamer', 'Schrott-Schaufel',
  'Klapper-Dämpfer', 'Rost-Radar', 'Klebeband-Spender', 'Universal-Hammer', 'Flux-Kompensator', 'Ionen-Wedel',
  'Gurken-Gravitator', 'Socken-Sortierer', 'Kaffee-Kondensator', 'Zwiebel-Zyklotron', 'Wackelkontakt', 'Vakuum-Klo',
  'Schnecken-Antrieb', 'Reserve-Reaktor', 'Gummiband-Getriebe', 'Autopilot-Pinguin', 'Schleudersitz', 'Hamsterrad-Turbo',
  'Kryo-Kammer', 'Navi-Nörgler', 'Joghurt-Jet', 'Einhorn-Antenne',
];

/** Beschriftungen für Mehrfach-Schalter (höchstens 10 Zeichen, sonst wird die Reihe am Handy zu eng) */
export const COCKPIT_SWITCHES = [
  ['Aus', 'Mild', 'Galaktisch'],
  ['0', '1', '2', '3'],
  ['Lau', 'Warm', 'Glühend'],
  ['Plus', 'Minus'],
  ['Piano', 'Forte', 'Kawumm'],
  ['S', 'M', 'L', 'XL'],
  ['Nord', 'Ost', 'Süd', 'West'],
  ['Bier', 'Wein', 'Sekt'],
  ['Nebel', 'Staub', 'Funken'],
  ['Mach 1', 'Mach 5', 'Mach 9'],
  ['Chillig', 'Party', 'Eskalation'],
  ['Mo', 'Mi', 'Fr', 'So'],
  ['Pommes', 'Pizza', 'Döner'],
  ['Leise', 'Laut', 'Nachbarn'],
];
