import type { BlitzKind, ItemKind, KurvePower, MiniKind, MiniTeams, Team, TttItemKind, TttRole, TttShopItem } from './types';

export interface MiniInfo {
  title: string;
  tagline: string;
  /** Kleines Erkennungs-Icon (Emoji) für Arcade-Kacheln, Laptop-Auswahl und Ansagen – Pflicht für jedes Spiel */
  icon: string;
  /** Vorbild als kleiner grauer Untertitel („à la …“) – die Spiele selbst heißen bewusst anders */
  inspiredBy?: string;
  minPlayers: number;
  /** Nur setzen, wenn ein Spiel nicht mit bis zu 12 Spielern (Lobby-Maximum) funktioniert */
  maxPlayers?: number;
  /** Wie das Handy gehalten wird – Pflicht (Ansage-Karte, Sperr-Overlay, TV-Banner, Android-Lock) */
  orientation: PhoneOrientation;
}

/** Handy-Haltung pro Spiel: quer = zwei Daumen wie am Gamepad, hochkant = eine Hand/Sensor/Listen/Text */
export type PhoneOrientation = 'portrait' | 'landscape' | 'any';

/** Ansage-Text zur Haltung (Handy-Karte, TV-Banner, Brett-Intro) */
export const ORIENT_TEXT: Record<PhoneOrientation, string> = {
  landscape: '📱↔ Handy QUER halten',
  portrait: '📱 Handy hochkant halten',
  any: '📱 Halte das Handy, wie du magst',
};

export const MINI_INFO: Record<MiniKind, MiniInfo> = {
  flunky: { title: 'Flunkyball', icon: '🍺', tagline: 'Werfen, trinken, laufen!', minPlayers: 2 , orientation: 'portrait' },
  wwe: { title: 'Wer würde eher ...?', icon: '🗳️', tagline: 'Stimmt ab – wer ist gemeint?', minPlayers: 2 , orientation: 'portrait' },
  sprint: { title: 'Liegestuhl-Sprint', icon: '🏖️', tagline: 'Handtuch drauf, sobald die Sonne aufgeht!', minPlayers: 2 , orientation: 'any' },
  murder: { title: 'Mord im Herrenhaus', icon: '🔪', inspiredBy: 'Among Us', tagline: 'Einer von euch ist nicht zum Tee hier ...', minPlayers: 4 , orientation: 'portrait' },
  descent: { title: 'Der Abstieg', icon: '⛰️', tagline: 'Den Abhang runter zum Rhein – springen!', minPlayers: 1 , orientation: 'any' },
  rhythm: { title: 'Das erste Gespräch', icon: '💬', inspiredBy: 'Piano Tiles', tagline: 'Vier Tasten, ein Song – wer bleibt am besten im Takt?', minPlayers: 1, maxPlayers: 8, orientation: 'portrait' },
  wrap: { title: 'Wraps mit Sriracha-Mayo', icon: '🌯', tagline: 'Zutaten in der richtigen Reihenfolge greifen!', minPlayers: 1 , orientation: 'portrait' },
  stars: { title: 'Tanz unter den Sternen', icon: '✨', tagline: 'Verbindet die Sterne zu Sternbildern!', minPlayers: 1, maxPlayers: 2 , orientation: 'any' },
  nhie: { title: 'Ich hab noch nie ...', icon: '🙊', tagline: 'Wer es schon getan hat, trinkt!', minPlayers: 2 , orientation: 'portrait' },
  hilo: { title: 'Busfahrer', icon: '🚌', tagline: 'Vier Karten, dann die Pyramide – wer fährt den Bus?', minPlayers: 2 , orientation: 'portrait' },
  bomb: { title: 'Tick-Tack-Bumm', icon: '⏰', tagline: 'Begriff sagen, Bombe weitergeben!', minPlayers: 2 , orientation: 'portrait' },
  kingscup: { title: 'Kings Cup', icon: '👑', tagline: 'Karte ziehen, Regel befolgen – auf den König!', minPlayers: 2 , orientation: 'portrait' },
  sup: { title: 'SUP-Rennen', icon: '🏄', tagline: 'Zu zweit den Bergfluss runter: einer links, einer rechts!', minPlayers: 1 , orientation: 'portrait' },
  tidy: { title: 'Aufräumen!', icon: '🧺', tagline: 'Fegt das Chaos mit dem Besen in euren Korb!', minPlayers: 1 , orientation: 'landscape' },
  flieger: { title: 'Chaos-Cockpit', icon: '🚀', inspiredBy: 'Spaceteam', tagline: 'Ruft euch die Anweisungen zu – sonst geht der Sprit aus!', minPlayers: 2 , orientation: 'portrait' },
  kurve: { title: 'Kurven-Duell', icon: '🌀', inspiredBy: '„Achtung, die Kurve!“', tagline: 'Links, rechts – und bloß keine Spur rammen!', minPlayers: 2 , orientation: 'landscape' },
  arena: { title: 'Bomben-Arena', icon: '💣', inspiredBy: 'Bomberman', tagline: 'Bomben legen, Kisten sprengen – wer steht als Letzte(r)?', minPlayers: 2 , orientation: 'landscape' },
  bowling: { title: 'Bowling', icon: '🎳', tagline: 'Handy schwingen wie eine Bowlingkugel – Strike!', minPlayers: 2 , orientation: 'portrait' },
  sekt: { title: 'Sektkorken', icon: '🍾', tagline: 'Schütteln, zittern, PLOPP! – wessen Korken fliegt am weitesten?', minPlayers: 2, orientation: 'portrait' },
  enten: { title: 'Ententeich', icon: '🦆', inspiredBy: 'Duck Hunt', tagline: 'Handy auf den TV richten und abdrücken – aber nicht auf die Angler!', minPlayers: 2 , orientation: 'portrait' },
  ttt: { title: 'Verräter in der Villa', icon: '🕯️', inspiredBy: 'Trouble in Terrorist Town', tagline: 'Licht aus – wer spielt falsch?', minPlayers: 4 , orientation: 'landscape' },
  verstecken: { title: 'Versteckspiel mit Möbeln', icon: '🪴', inspiredBy: 'Prop Hunt', tagline: 'Werdet zur Stehlampe – und bloß nicht bewegen!', minPlayers: 3 , orientation: 'landscape' },
  parcours: { title: 'Fallen-Parcours', icon: '🏁', inspiredBy: 'Ultimate Chicken Horse', tagline: 'Baut Fallen – und schafft es selbst ins Ziel!', minPlayers: 2 , orientation: 'landscape' },
  kart: { title: 'Kart-Rennen', icon: '🏎️', inspiredBy: 'Mario Kart', tagline: 'Verfolger-Kamera wie auf dem SNES – Gas, Drift, Items!', minPlayers: 2 , orientation: 'landscape' },
  turm: { title: 'Wackelturm', icon: '🗼', inspiredBy: 'Tricky Towers', tagline: 'Stapelt euer Gepäck bis zum Gipfelkreuz!', minPlayers: 2 , orientation: 'landscape' },
  igel: { title: 'Waschbär-Bande', icon: '🦝', inspiredBy: 'Worms', tagline: 'Raketen, Müllsäcke, Mausefallen – wer behält den Campingplatz?', minPlayers: 2 , orientation: 'landscape' },
  // max. 8: die Hauptplattform ist 280 px breit, bei 12 Kämpfern (16 px) blieben keine 8 px Abstand zum Nachbarn
  smash: { title: 'Smash-Arena', icon: '🥊', inspiredBy: 'Super Smash Bros.', tagline: 'Hau sie von der Bühne – wer zuletzt steht, gewinnt!', minPlayers: 2, maxPlayers: 8, orientation: 'landscape' },
  stillepost: { title: 'Stille Post mit Bildern', icon: '🖍️', inspiredBy: 'Gartic Phone', tagline: 'Schreiben, malen, raten – und dann lachen!', minPlayers: 3 , orientation: 'portrait' },
  fangen: { title: 'Phantom-Jagd', icon: '🕵️', inspiredBy: 'Mario Chase', tagline: 'Das Phantom ist unsichtbar – nur sein Handy kennt die Karte!', minPlayers: 3 , orientation: 'landscape' },
  geist: { title: 'Geisterjagd', icon: '👻', inspiredBy: "Luigi's Ghost Mansion", tagline: 'Stromausfall! Ein unsichtbarer Geist spukt durchs Haus ...', minPlayers: 3 , orientation: 'landscape' },
  grill: { title: 'Grill-Chaos', icon: '🔥', inspiredBy: 'Overcooked', tagline: 'Schnippeln, grillen, servieren – bevor die Gäste meckern!', minPlayers: 2 , orientation: 'landscape' },
  boule: { title: 'Boule', icon: '⚪', tagline: 'Legen oder schießen – wer liegt am Schweinchen?', minPlayers: 2 , orientation: 'portrait' },
  sumo: { title: 'Sumo-Steg', icon: '🤼', tagline: 'Rempeln, schubsen, platsch – wer bleibt auf dem Steg?', minPlayers: 2 , orientation: 'landscape' },
  // max. 8 (4 gegen 4): das Feld wächst mit der Teamgröße (shared/kopfball.ts), bei 6 pro Seite stünden sie sich nur noch auf den Füßen
  kopfball: { title: 'Kopfball-Duell', icon: '🥅', inspiredBy: 'Head Soccer', tagline: 'Riesenköpfe, kleiner Ball – köpfen, kicken, Tor!', minPlayers: 2, maxPlayers: 8, orientation: 'landscape' },
  kopfkorb: { title: 'Kopf-Korb', icon: '🏀', inspiredBy: 'Head Basketball', tagline: 'Köpfen, werfen, dunken – ab in den Korb!', minPlayers: 2, maxPlayers: 8, orientation: 'landscape' },
  tourist: { title: 'Wer ist der Tourist?', icon: '🧳', inspiredBy: 'Spyfall', tagline: 'Alle kennen den Ort – nur einer nicht. Fragt euch durch!', minPlayers: 4 , orientation: 'portrait' },
  sprueche: { title: 'Sprüche-Duell', icon: '🗯️', inspiredBy: 'Quiplash', tagline: 'Schreibt die lustigste Antwort – die anderen stimmen ab!', minPlayers: 3 , orientation: 'portrait' },
  pixel: { title: 'Pixel-Galerie', icon: '🖼️', tagline: 'Malt das Thema in 16 × 16 Pixeln – die Vernissage entscheidet!', minPlayers: 3 , orientation: 'portrait' },
  bogen: { title: 'Bogen-Arena', icon: '🏹', inspiredBy: 'TowerFall', tagline: 'Saugnapfpfeile, ein Treffer – und du bist raus!', minPlayers: 2, maxPlayers: 8 , orientation: 'landscape' },
  darts: { title: 'Darts', icon: '🎯', tagline: '301 Single Out – wer kommt zuerst genau auf 0?', minPlayers: 2 , orientation: 'portrait' },
  golf: { title: 'Minigolf', icon: '⛳', tagline: 'Alle putten gleichzeitig – Leuchtturm, Looping, Loch!', minPlayers: 2 , orientation: 'landscape' },
  autoball: { title: 'Auto-Fußball', icon: '⚽', inspiredBy: 'Rocket League', tagline: 'Stick, Gas, Boost – schiebt den Riesenball ins Tor!', minPlayers: 2 , orientation: 'landscape' },
  wpistole: { title: 'Wasserpistolen-Duell', icon: '🔫', inspiredBy: 'Wild Gunman', tagline: 'Hand ans Holster ... ZIEHT! Wer zuerst spritzt, bleibt trocken.', minPlayers: 2 , orientation: 'portrait' },
  zauber: { title: 'Zauber-Arena', icon: '🧙', inspiredBy: 'Spellsworn', tagline: 'Feuerbälle, Eilzauber, Lava – wer bleibt auf der Plattform?', minPlayers: 2 , orientation: 'landscape' },
  angeln: { title: 'Angeln', icon: '🎣', tagline: 'Auswerfen, anschlagen, drillen – wer zieht den dicksten Hecht?', minPlayers: 2 , orientation: 'portrait' },
  spion: { title: 'Spion unter Gästen', icon: '🎭', inspiredBy: 'Hidden in Plain Sight', tagline: 'Alle tragen Maske – nur dein Handy weiß, wer du bist!', minPlayers: 3 , orientation: 'portrait' },
  wackel: { title: 'Wackel-Prügelei', icon: '🤸', inspiredBy: 'Gang Beasts', tagline: 'Labbrige Puppen, wackliger Boden – greifen, hauen, reinwerfen!', minPlayers: 2, maxPlayers: 8, orientation: 'landscape' },
  koffer: { title: 'Kofferpacken', icon: '🚗', tagline: 'Alles muss mit! Stapelt den Kofferraum voll, bevor Papa hupt.', minPlayers: 2 , orientation: 'landscape' },
  suess: { title: 'Süßigkeiten-Klau', icon: '🍬', inspiredBy: 'Animal Crossing: Sweet Day', tagline: 'Nachts Süßes klauen – aber je voller die Taschen, desto langsamer!', minPlayers: 3 , orientation: 'landscape' },
  umzug: { title: 'Umzugschaos', icon: '📦', inspiredBy: 'Moving Out', tagline: 'Sofa, Kühlschrank, Gartenzwerg – ab in den Laster!', minPlayers: 2, orientation: 'landscape' },
  werwolf: { title: 'Werwölfe im Dorf', icon: '🐺', tagline: 'Vollmond über dem Dorf – wer von euch hat Fell unterm Shirt?', minPlayers: 6 , orientation: 'portrait' },
  // Erzähler + mindestens 4 Karten (WR_MIN_CARDS)
  wolfrunde: { title: 'Werwolf mit Erzähler', icon: '🌕', inspiredBy: 'Die Werwölfe von Düsterwald', tagline: 'Einer erzählt – alle anderen ziehen eine geheime Karte.', minPlayers: 5, orientation: 'portrait' },
  funk: { title: 'Funkfrequenz', icon: '📻', inspiredBy: 'Wavelength', tagline: 'Ein Hinweis, zwei Pole – trefft ihr die geheime Frequenz?', minPlayers: 4, orientation: 'portrait' },
  schaetz: { title: 'Schätzkönig', icon: '🧮', inspiredBy: 'Wits & Wagers', tagline: 'Keine Ahnung? Egal – schätzen, dann auf die beste Zahl wetten!', minPlayers: 3, orientation: 'portrait' },
  lexikon: { title: 'Lügen-Lexikon', icon: '📚', inspiredBy: 'Fibbage', tagline: 'Seltsames Wort? Erfindet Antworten – und findet die Wahrheit!', minPlayers: 3, orientation: 'portrait' },
  lieder: { title: 'Guess the Song', icon: '🎶', inspiredBy: 'SongPop', tagline: 'Der Song läuft – tipp den richtigen Titel, bevor die anderen es tun!', minPlayers: 2, orientation: 'portrait' },
  maexchen: { title: 'Mäxchen', icon: '🎲', tagline: 'Würfeln, ansagen, bluffen – glaubst du das oder deckst du auf?', minPlayers: 2, orientation: 'portrait' },
  werwars: { title: 'Wer war’s?', icon: '🕵️‍♀️', inspiredBy: "Who's Who", tagline: 'Peinliche Geständnisse, anonym auf dem TV – wer hat das geschrieben?', minPlayers: 3, orientation: 'portrait' },
  skisprung: { title: 'Schanzen-Springen', icon: '🎿', inspiredBy: 'Wii Fit', tagline: 'Balance Board: Hocke, Absprung, fliegen!', minPlayers: 1, orientation: 'any' },
  teppich: { title: 'Teppich-Parcours', icon: '🧞', tagline: 'Balance Board: Lehnend durch die Wüstenstadt fliegen!', minPlayers: 1, orientation: 'any' },
  kugel: { title: 'Tempel-Kugel', icon: '🔮', inspiredBy: 'Marble Madness', tagline: 'Balance Board: Kugel über den Abgrund lehnen!', minPlayers: 1, orientation: 'any' },
  band: { title: 'Garagen-Band', icon: '🎸', inspiredBy: 'Rock Band', tagline: 'Jedes Handy ein Instrument – bleibt im Takt, dann bebt die Garage!', minPlayers: 2, orientation: 'portrait' },
  maler: { title: 'Montagsmaler live', icon: '✏️', inspiredBy: 'skribbl.io', tagline: 'Einer malt live auf den TV – wer’s zuerst errät, kassiert!', minPlayers: 3, orientation: 'portrait' },
  // max. 8: die größte Karte (shared/uboot.ts) hat Platz für 8 Startplätze mit genug Abstand
  uboot: { title: 'U-Boot-Jagd', icon: '⚓', inspiredBy: 'Schiffe versenken', tagline: 'Unsichtbar unter Wasser – lauschen, pingen, Torpedo los!', minPlayers: 2, maxPlayers: 8, orientation: 'landscape' },
  // max. 8: Bieterreihe am TV (8 Figuren mit Bieterkarte) und genug Hinweise pro Spieler bei höchstens 10 Fundstücken
  auktion: { title: 'Flohmarkt-Auktion', icon: '🔨', inspiredBy: 'Kuhhandel', tagline: 'Verdeckt bieten auf Trödel – Schatz oder Fälschung?', minPlayers: 3, maxPlayers: 8, orientation: 'portrait' },
  // Team Gelb gegen Team Blau, 1 gegen 1 bis 6 gegen 6 – Kraft pro Kopf normiert, ungleiche Teams sind fair
  drache: { title: 'Drachenboot', icon: '🐉', tagline: 'Die Trommel gibt den Takt – paddelt alle zugleich!', minPlayers: 2, orientation: 'portrait' },
  // ab 4: zwei Teams mit je mindestens einem Erklärer neben dem Rater; nur der Rater hält quer (Screen-Übersteuerung)
  stirn: { title: 'Stirnraten', icon: '🙆', inspiredBy: 'Heads Up', tagline: 'Handy an die Stirn – dein Team erklärt, du rätst!', minPlayers: 4, orientation: 'any' },
  // ab 4: jedes Team braucht einen Funker und mindestens einen Rater
  geheimcode: { title: 'Geheimcode', icon: '🔐', inspiredBy: 'Codenames', tagline: 'Ein Wort, eine Zahl – findet eure Agenten, bevor der ALARM losgeht!', minPlayers: 4, orientation: 'portrait' },
  entschaerfer: { title: 'Bombenentschärfer', icon: '🧨', inspiredBy: 'Keep Talking and Nobody Explodes', tagline: 'Einer hat die Bombe, die anderen das Handbuch – redet miteinander!', minPlayers: 2, orientation: 'portrait' },
  blitz: { title: 'Blitz-Chaos', icon: '⚡', inspiredBy: 'WarioWare', tagline: '5-Sekunden-Spiele am Handy, alle gleichzeitig – 3 Leben!', minPlayers: 2, orientation: 'portrait' },
  // ab 3: zu zweit wäre es nur Hin und Her; ab 7 Lebenden kreisen zwei Kartoffeln
  werbinich: { title: 'Wer bin ich?', icon: '🤔', tagline: 'Alle sehen deine Figur – nur du nicht!', minPlayers: 2, orientation: 'portrait' },
  kletter: { title: 'Gipfelsturm', icon: '🧗', inspiredBy: 'Fall Guys', tagline: 'Alle zugleich den Turm hoch – mit Hechtsprung nach vorn!', minPlayers: 2, orientation: 'landscape' },
  kartoffel: { title: 'Heiße Kartoffel', icon: '🥔', tagline: 'Wisch sie weiter, bevor sie platzt – wer verbrennt sich die Finger?', minPlayers: 3, orientation: 'portrait' },
};

/** „🏎️ Kart-Rennen“ – Titel mit Icon für Listen und Ansagen */
export const miniLabel = (kind: MiniKind) => `${MINI_INFO[kind].icon} ${MINI_INFO[kind].title}`;
/** „à la Mario Kart“ (leer, wenn kein Vorbild eingetragen ist) */
export const miniInspired = (kind: MiniKind) => (MINI_INFO[kind].inspiredBy ? `à la ${MINI_INFO[kind].inspiredBy}` : '');

// ------------------------------------------------------------------ Regelkarte (Phase `intro`)

/**
 * Wie eine Steuer-Zeile auf der Handy-Silhouette der Regelkarte aussieht (`shared/howto.ts` zeichnet sie):
 * `stick` = Stick links, `button`/`hold` = Knopf antippen/halten (Beschriftung aus `keys`), `tap` = auf etwas tippen,
 * `swipe` = wischen/ziehen, `tilt` = Handy schwingen/kippen/richten (Sensor), `shake` = schütteln, `type` = Tastatur,
 * `vote` = aus einer Liste wählen, `draw` = malen, `slider` = Schieber, `secret` = geheime Karte, `tv` = auf den TV
 * schauen, `say` = laut sagen, `lean` = Balance Board lehnen, `info` = nur Regel (Icon groß).
 */
export type HowToKind = 'stick' | 'button' | 'hold' | 'tap' | 'swipe' | 'tilt' | 'shake' | 'type' | 'vote' | 'draw' | 'slider' | 'secret' | 'tv' | 'say' | 'lean' | 'info';

/** Eine Steuer-Zeile der Regelkarte: Emoji + kurzer Text (≤ 32 Zeichen, `npm run check:texte`) */
export interface HowToControl {
  icon: string;
  /** Knöpfe nach dem Muster „KNOPF: was er tut“ bzw. „LINKS / RECHTS: …“ – die GROSSEN Wörter vor dem Doppelpunkt werden zu Knöpfen auf der Silhouette */
  text: string;
  /** Bedienelement auf der Silhouette – nur setzen, wenn die Ableitung aus Icon + Text (`controlKind()` in `shared/howto.ts`) danebenliegt */
  kind?: HowToKind;
  /** Knopf-Beschriftungen – nur setzen, wenn sie nicht vor dem Doppelpunkt stehen */
  keys?: string[];
}

export interface HowTo {
  /** Ein kurzer Satz: Worum geht’s? (≤ 70 Zeichen) */
  goal: string;
  /** 2–3 Steuer-Zeilen – jede wird ein Schritt der Daumen-Animation */
  controls: HowToControl[];
  /** 2–3 Ziel-Piktogramme (Emojis, z. B. Figur → Flagge → Pokal); ohne Angabe: Spiel-Icon → 🏆 */
  picto?: string[];
}

/**
 * Regelkarte vor jedem Minispiel (TV + Handy, Raum-Phase `intro`): Titel, Ziel-Piktogramme + ein Satz, darunter eine
 * Handy-Silhouette mit den echten Bedienelementen und Daumen-Animation (`shared/howto.ts`), daneben die Steuer-Zeilen.
 * Spiele aus `WARMUP_KINDS` zeigen statt der Karte eine Aufwärmrunde mit der echten Steuerung – dort stehen die
 * Piktogramme in der Leiste und die Silhouette kurz in der Bildmitte.
 * Pflicht für jedes neue Minispiel. Texte kurz halten: Ziel ≤ 70 Zeichen, Steuer-Zeile ≤ 32 Zeichen, höchstens 3 Zeilen
 * (`npm run check:texte` prüft das).
 */
export const MINI_HOWTO: Record<MiniKind, HowTo> = {
  flunky: { goal: 'Flasche treffen, dann trinken – wer zuerst leer ist, gewinnt!', picto: ['🎯', '🍺', '🏆'], controls: [{ icon: '🎯', text: '▲ / ▼: zielen, Wind vorhalten' }, { icon: '💪', text: 'Schwung/Wischen: Kraft = Weite' }, { icon: '🍺', text: 'TRINKEN! / LAUFEN!: bei Treffer' }] },
  wwe: { goal: 'Wer würde eher …? Stimmt geheim ab – Punkte gibt’s für die Mehrheit.', picto: ['🗳️', '👥', '⭐'], controls: [{ icon: '🗳️', text: 'Spieler antippen = Stimme' }, { icon: '🤫', text: 'Geheim – niemand sieht es', kind: 'info' }, { icon: '📺', text: 'Auflösung auf dem TV' }] },
  sprint: { goal: 'Sobald die Sonne aufgeht: als Erster das Handtuch auf den Liegestuhl!', picto: ['🌅', '🏖️', '🏆'], controls: [{ icon: '🌙', text: 'Warten, bis die Sonne kommt' }, { icon: '👆', text: 'JETZT!: so schnell wie möglich' }, { icon: '⚠️', text: 'Zu früh = Fehlstart' }] },
  murder: { goal: 'Aufgaben erledigen und den Mörder entlarven, bevor er alle erwischt!', picto: ['🔪', '🔍', '🏆'], controls: [{ icon: '🤫', text: 'Rolle geheim (gedrückt halten)' }, { icon: '🚪', text: 'Raum antippen = hingehen' }, { icon: '🚨', text: 'Leiche melden, dann abstimmen' }] },
  descent: { goal: 'Springt gemeinsam den Abhang zum Rhein hinunter – Steinen ausweichen!', picto: ['⛰️', '🪨', '🌊'], controls: [{ icon: '↔️', text: 'LINKS / RECHTS: laufen' }, { icon: '⤴️', text: 'SPRINGEN!: über Steine' }] },
  rhythm: { goal: 'Tippt jede Kachel im Takt an der Linie – beste Trefferquote gewinnt!', picto: ['🎹', '🎵', '🏆'], controls: [{ icon: '🎧', text: 'Soundcheck: zum TV-Klick tippen' }, { icon: '🎹', text: '4 Tasten: tippen, Balken halten', kind: 'tap' }, { icon: '🔊', text: 'Ton am TV an – nach Gehör!', kind: 'tv' }] },
  wrap: { goal: 'Greift die Zutaten in der richtigen Reihenfolge vom Rad.', picto: ['🥬', '🌯', '😋'], controls: [{ icon: '📺', text: 'Reihenfolge steht auf dem TV' }, { icon: '✋', text: 'GREIFEN!: sobald Zutat oben ist' }] },
  stars: { goal: 'Verbindet die Sterne gemeinsam zu Sternbildern.', picto: ['⭐', '✨', '🌌'], controls: [{ icon: '✨', text: 'Wischen: von Stern zu Stern' }, { icon: '📺', text: 'Vorlage auf dem TV' }] },
  nhie: { goal: 'Ich hab noch nie … – wer es schon getan hat, trinkt!', picto: ['🙊', '🍻'], controls: [{ icon: '👆', text: '„Noch nie!“ / „Hab ich schon!“', kind: 'vote' }, { icon: '🍻', text: 'Als Einziger? Doppelt trinken' }] },
  hilo: { goal: 'Vier Karten raten, dann Pyramide – wer die meisten hat, fährt Bus.', picto: ['🃏', '🔺', '🚌'], controls: [{ icon: '🃏', text: 'Rot? Höher? Dazwischen? Symbol?', kind: 'vote' }, { icon: '🍻', text: 'Falsch: 1, 2, 3, 4 Schlücke' }, { icon: '🔺', text: 'Pyramide: gleiche Karte ablegen', kind: 'tap' }] },
  bomb: { goal: 'Begriff zur Kategorie sagen, Bombe weitergeben – bevor sie knallt!', picto: ['🗣️', '💣', '💥'], controls: [{ icon: '🗣️', text: 'Begriff laut sagen' }, { icon: '💣', text: 'WEITERGEBEN!: Bombe abgeben' }, { icon: '💥', text: 'Knall bei dir = 3 Schlücke' }] },
  kingscup: { goal: 'Reihum Karte ziehen und die Regel befolgen – auf den König!', picto: ['🃏', '📜', '👑'], controls: [{ icon: '🃏', text: 'Du bist dran: Karte ziehen', kind: 'tap' }, { icon: '📺', text: 'Die Regel steht auf dem TV' }, { icon: '⚡', text: 'Knopf-Rennen: schnell sein!', kind: 'tap' }] },
  sup: { goal: 'Zu zweit zum Bootshaus paddeln – gleichmäßig, sonst kippt das Board!', picto: ['🏄', '🪨', '🏠'], controls: [{ icon: '🚣', text: 'LINKS / RECHTS: paddeln' }, { icon: '⚖️', text: 'Gleichmäßig – sonst PLATSCH' }, { icon: '🪨', text: 'Felsen und Treibholz ausweichen' }] },
  tidy: { goal: 'Fegt das Chaos mit dem Besen in den Korb eures Teams!', picto: ['🧹', '🧺', '🏆'], controls: [{ icon: '🕹️', text: 'Stick: laufen, Besen dreht mit' }, { icon: '🧹', text: 'Besen voran: Sachen schieben' }, { icon: '💨', text: 'SPRINT: Sachen wegschießen' }] },
  flieger: { goal: 'Ruft euch die Anweisungen zu – sie betreffen meist ein anderes Handy!', picto: ['📣', '🎛️', '🚀'], controls: [{ icon: '📣', text: 'Anweisung oben laut vorlesen' }, { icon: '🎛️', text: 'Eigene Knöpfe und Schalter', kind: 'tap' }, { icon: '⛽', text: 'Verpasst = weniger Sprit' }] },
  kurve: { goal: 'Spur ziehen, keine Spur rammen – am Rand geht’s drüben weiter.', picto: ['🌀', '⭐', '🏆'], controls: [{ icon: '↩️', text: 'LINKS / RECHTS: halten = lenken' }, { icon: '⭐', text: 'Power-ups einsammeln' }, { icon: '🏆', text: 'Wer überlebt, punktet' }] },
  arena: { goal: 'Sprengt euch durchs Bomben-Werk – wer als Letzte(r) steht, gewinnt.', picto: ['💣', '📦', '🏆'], controls: [{ icon: '🕹️', text: 'Stick: laufen' }, { icon: '💣', text: 'BOMBE: Bombe legen' }, { icon: '🚨', text: 'Nach 60 s rücken die Wände zu' }] },
  sekt: { goal: 'Schütteln, loslassen, bevor sie platzt – der weiteste Korken gewinnt!', picto: ['📳', '🍾', '📏'], controls: [{ icon: '👍', text: 'Daumen auf den Korken halten', kind: 'hold' }, { icon: '📳', text: 'Schütteln = Druck (oder reiben)' }, { icon: '🍾', text: 'Loslassen = PLOPP! Bester von 3' }] },
  bowling: { goal: 'Räumt alle Pins ab – Strike!', picto: ['🎳', '💥', '🏆'], controls: [{ icon: '📱', text: 'Halten, schwingen, loslassen' }, { icon: '🔄', text: 'Handgelenk drehen = Drall', kind: 'tilt' }, { icon: '👆', text: 'Ohne Sensor: nach oben wischen' }] },
  enten: { goal: 'Schießt Enten, Möwen und Reiher – aber keine Angler!', picto: ['🦆', '🎯', '🏆'], controls: [{ icon: '📱', text: 'Handy auf den TV richten' }, { icon: '👆', text: 'Tippen = schießen' }, { icon: '🔄', text: 'Nach unten wischen = laden' }] },
  ttt: { goal: 'Findet die Verräter im Dunkeln – sie knipsen heimlich das Licht aus.', picto: ['💡', '🕵️', '🏆'], controls: [{ icon: '🕹️', text: 'Stick: laufen' }, { icon: '👊', text: 'ANGRIFF: Waffe einsetzen' }, { icon: '💡', text: 'BENUTZEN: Licht an, aufheben' }] },
  verstecken: { goal: 'Verstecker werden zu Möbeln – Sucher prüfen alles Verdächtige.', picto: ['🪴', '🔍', '🏆'], controls: [{ icon: '🕹️', text: 'Stick: laufen' }, { icon: '🪴', text: 'VERWANDELN / EINRASTEN: tarnen' }, { icon: '🔍', text: 'PRÜFEN: Sucher testet Möbel' }] },
  parcours: { goal: 'Baut Fallen in die Strecke – und schafft es selbst ins Ziel.', picto: ['🧱', '🏃', '🏁'], controls: [{ icon: '🕹️', text: 'Stick: Teil setzen, laufen' }, { icon: '🧱', text: 'PLATZIEREN: Teil einbauen' }, { icon: '⤴️', text: 'SPRINGEN: länger = höher' }] },
  kart: { goal: 'Drei Runden mit Items aus den ?-Boxen – wer kommt zuerst ins Ziel?', picto: ['🏎️', '📦', '🏁'], controls: [{ icon: '🏎️', text: 'GAS / BREMSE: Gas an / aus' }, { icon: '🕹️', text: 'Stick: lenken' }, { icon: '✨', text: 'DRIFT: halten, loslassen = Turbo' }] },
  turm: { goal: 'Stapelt euer Gepäck bis zum Gipfelkreuz und haltet den Turm 2 s.', picto: ['🧳', '🗼', '⛰️'], controls: [{ icon: '↔️', text: '◀ / ▶: schieben' }, { icon: '🔄', text: 'DREHEN: Teil drehen' }, { icon: '⬇️', text: 'FALLEN: halten = schneller' }] },
  igel: { goal: 'Raketen, Dosen, Müllsäcke – wer behält den Campingplatz?', picto: ['🦝', '🚀', '🏕️'], controls: [{ icon: '🦝', text: 'Stick: laufen, hoch = Sprung', kind: 'stick' }, { icon: '🎯', text: 'FEUER: erst Ziel-Pad ziehen' }, { icon: '☂️', text: 'Leine, Schirm: Zug geht weiter' }] },
  smash: { goal: 'Haut die anderen von der Bühne – je höher die Prozente, desto weiter!', picto: ['🥊', '💥', '🏆'], controls: [{ icon: '🕹️', text: 'Stick: laufen, hoch = Sprung' }, { icon: '🥊', text: 'SCHLAG / SPEZIAL: + Richtung' }, { icon: '🛡️', text: 'SPRUNG / SCHILD: hoch / blocken' }] },
  stillepost: { goal: 'Schreiben, malen, raten – reihum wandert alles weiter. Dann lachen!', picto: ['✍️', '🖍️', '😂'], controls: [{ icon: '✍️', text: 'Satz schreiben' }, { icon: '🖍️', text: 'Das Bild dazu malen' }, { icon: '🤔', text: 'Bild beschreiben', kind: 'type' }] },
  fangen: { goal: 'Das Phantom ist unsichtbar – fangt es gemeinsam (oder entkommt)!', picto: ['🕵️', '👣', '🏆'], controls: [{ icon: '🕹️', text: 'Stick: laufen' }, { icon: '💨', text: 'SPRINT / ABLENKUNG: Spezialknopf', keys: ['SPRINT'] }, { icon: '👣', text: 'Auf Fußspuren achten, rufen!' }] },
  geist: { goal: 'Unsichtbarer Geist! Leuchtet ihn an, bevor er euch erschreckt.', picto: ['🔦', '👻', '🏆'], controls: [{ icon: '🕹️', text: 'Stick: laufen, Lampe vorn' }, { icon: '🔦', text: 'LICHT AN: Geist anleuchten' }, { icon: '👻', text: 'Als Geist: unsichtbar schweben' }] },
  grill: { goal: 'Arbeitet die Bestellungen ab: schnippeln, grillen, servieren!', picto: ['🥕', '🔥', '🍽️'], controls: [{ icon: '🕹️', text: 'Stick: laufen' }, { icon: '🥕', text: 'NEHMEN: aufheben, ablegen' }, { icon: '🔪', text: 'AKTION: schneiden, löschen', kind: 'hold' }] },
  boule: { goal: 'Bringt eure Kugeln am nächsten ans Schweinchen.', picto: ['⚪', '🐷', '🏆'], controls: [{ icon: '⚪', text: 'Legen oder Schießen wählen' }, { icon: '📱', text: 'Knopf halten, Handy schwingen' }, { icon: '👆', text: 'Ohne Sensor: nach oben wischen' }] },
  sumo: { goal: 'Schubst die anderen vom Steg – wer zuletzt steht, gewinnt.', picto: ['🤼', '🌊', '🏆'], controls: [{ icon: '🕹️', text: 'Stick: laufen' }, { icon: '💥', text: 'REMPELN: kurzer Sprint' }, { icon: '🌊', text: 'Der Steg bricht weg!' }] },
  kopfball: { goal: 'Team Gelb gegen Blau: köpft und kickt den Ball ins gegnerische Tor!', picto: ['⚽', '🥅', '🏆'], controls: [{ icon: '🕹️', text: 'Stick: laufen (hoch = springen)' }, { icon: '⤴️', text: 'SPRUNG: hoch zum Kopfball' }, { icon: '🦶', text: 'SCHUSS: Ball & Gegner treten' }] },
  kopfkorb: { goal: 'Ball in den Korb der anderen – von hinter der Mitte zählt er 3!', picto: ['🏀', '3️⃣', '🏆'], controls: [{ icon: '🕹️', text: 'Stick: laufen (hoch = springen)' }, { icon: '⤴️', text: 'SPRUNG: köpfen und dunken' }, { icon: '🏀', text: 'WURF: im hohen Bogen zum Korb' }] },
  tourist: { goal: 'Alle kennen den Ort – nur der Tourist nicht. Findet ihn durch Fragen!', picto: ['🧳', '❓', '☝️'], controls: [{ icon: '🃏', text: 'Karte zeigt Ort + Rolle (geheim)' }, { icon: '🗣️', text: 'Reihum fragen: Spieler antippen', kind: 'vote' }, { icon: '☝️', text: 'Verdacht? Anklagen!', kind: 'tap' }] },
  sprueche: { goal: 'Schreibt die lustigste Antwort – die anderen stimmen ab.', picto: ['✍️', '😂', '🗳️'], controls: [{ icon: '✍️', text: 'Lücke lustig füllen' }, { icon: '🗳️', text: 'Lieblingsantwort wählen' }, { icon: '🏆', text: 'Stimmen = Punkte', kind: 'info' }] },
  pixel: { goal: 'Malt das Thema in 16 × 16 Pixeln – die Vernissage stimmt ab.', picto: ['🎨', '🖼️', '🗳️'], controls: [{ icon: '🎨', text: 'Farbe wählen, Pixel tippen' }, { icon: '🪣', text: 'Eimer, Radierer, Zurück' }, { icon: '🗳️', text: 'Lieblingsbild wählen' }] },
  bogen: { goal: 'Ein Treffer und du bist raus – verschossene Pfeile wieder einsammeln!', picto: ['🏹', '🎯', '🏆'], controls: [{ icon: '🕹️', text: 'Stick: laufen und zielen' }, { icon: '🏹', text: 'SCHUSS: Pfeil abfeuern' }, { icon: '⤴️', text: 'SPRUNG / DASH: hoch, ausweichen' }] },
  darts: { goal: 'Von 301 genau auf 0 – alle werfen gleichzeitig, unter 0 = überworfen.', picto: ['🎯', '0️⃣', '🏆'], controls: [{ icon: '👆', text: 'Finger halten + ziehen: zielen' }, { icon: '🎯', text: 'Loslassen = Wurf, Atmen abpassen' }, { icon: '📱', text: 'Sensor: Handy bewegen, tippen' }] },
  golf: { goal: 'Alle putten gleichzeitig – wer braucht die wenigsten Schläge?', picto: ['⛳', '🕳️', '🏆'], controls: [{ icon: '⛳', text: 'Zurückziehen wie Schleuder' }, { icon: '📏', text: 'Ziehweg = Kraft', kind: 'info' }, { icon: '📱', text: 'Mit Sensor: Handy pendeln' }] },
  autoball: { goal: 'Team Gelb gegen Team Blau: schiebt den Riesenball ins gegnerische Tor!', picto: ['🏎️', '⚽', '🥅'], controls: [{ icon: '🕹️', text: 'Stick ◀ ▶: lenken wie im Auto' }, { icon: '🏎️', text: 'GAS / BREMSE: fahren' }, { icon: '🚀', text: 'BOOST: Turbo (lädt nach)' }] },
  wpistole: { goal: 'Nach „ZIEHT!“ als Erster treffen – wer zu früh zuckt, wird nass!', picto: ['🤠', '💦', '⭐'], controls: [{ icon: '✋', text: 'Holster: Handy runter, warten', kind: 'tilt' }, { icon: '📣', text: 'Erst bei „ZIEHT!“ hochreißen', kind: 'tv' }, { icon: '💦', text: 'Zielen, tippen = spritzen', kind: 'tap' }] },
  zauber: { goal: 'Schleudert die anderen in die Lava – wer zuletzt steht, gewinnt.', picto: ['🔥', '🌋', '🏆'], controls: [{ icon: '🕹️', text: 'Stick: laufen' }, { icon: '🔥', text: 'ANGRIFF: Feuerball' }, { icon: '💨', text: 'EILE: kurzer Sprint' }] },
  angeln: { goal: 'Wer zieht den dicksten Fisch aus dem See?', picto: ['🎣', '🐟', '🏆'], controls: [{ icon: '🎣', text: 'Auswerfen: halten und schwingen' }, { icon: '❗', text: 'ANSCHLAGEN: beim Biss sofort' }, { icon: '🌀', text: 'HALTEN: kurbeln (Drill)', kind: 'hold' }] },
  spion: { goal: 'Erledige unauffällig vier Aufträge – und enttarne die anderen Spione.', picto: ['🎭', '✅', '🎊'], controls: [{ icon: '🗺️', text: 'Karte antippen = hinschlendern' }, { icon: '✋', text: 'PLAUDERN / ERLEDIGEN: Aufträge' }, { icon: '🎊', text: 'Konfetti-Bombe: Spion enttarnen' }] },
  wackel: { goal: 'Werft die anderen Puppen von der Bühne – ins Wasser oder in die Tiefe!', picto: ['🤸', '⬇️', '🏆'], controls: [{ icon: '🕹️', text: 'Stick: torkeln und lehnen' }, { icon: '👊', text: 'HAUEN / SPRINGEN: mit Richtung' }, { icon: '🤲', text: 'GREIFEN: halten = festkleben' }] },
  koffer: { goal: 'Packt den Kofferraum voll – was über die Kante hängt, fällt raus.', picto: ['🧳', '🚗', '🏆'], controls: [{ icon: '↔️', text: '◀ / ▶: schieben' }, { icon: '🔄', text: 'DREHEN: Teil drehen' }, { icon: '⬇️', text: 'REIN DAMIT: halten', kind: 'hold' }] },
  suess: { goal: 'Klaut nachts Süßes und bringt es ins Versteck – der Wächter jagt euch!', picto: ['🍬', '🏠', '🏆'], controls: [{ icon: '🕹️', text: 'Stick: laufen' }, { icon: '🍬', text: 'ABLEGEN / SPRINT: Beute, Tempo' }, { icon: '🐢', text: 'Volle Taschen = langsam' }] },
  umzug: { goal: 'Alles muss in den Laster, bevor der Vermieter klingelt!', picto: ['📦', '🚚', '🏆'], controls: [{ icon: '🕹️', text: 'Stick: laufen' }, { icon: '📦', text: 'GREIFEN: halten = tragen' }, { icon: '💨', text: 'SPRINT: ohne Teil (sonst werfen)' }] },
  wolfrunde: { goal: 'Ein Erzähler leitet – dein Handy zeigt nur deine eigene Karte.', picto: ['🌕', '🃏', '🐺'], controls: [{ icon: '🎙️', text: 'VIP wählt den Erzähler' }, { icon: '🃏', text: 'Karte ansehen, Handy weglegen' }, { icon: '💀', text: 'Erzähler markiert die Toten' }] },
  werwolf: { goal: 'Dorf gegen Werwölfe: Findet die Wölfe, bevor sie euch fressen.', picto: ['🌙', '🐺', '🗳️'], controls: [{ icon: '🃏', text: 'Rolle geheim (verdeckte Karte)' }, { icon: '🌙', text: 'Nachts: alle tippen jemanden an', kind: 'vote' }, { icon: '🗳️', text: 'Tags: diskutieren, abstimmen' }] },
  funk: { goal: 'Der Funker gibt laut einen Hinweis – sein Team trifft die Frequenz!', picto: ['📻', '🎯', '🏆'], controls: [{ icon: '📻', text: 'Schieber: Frequenz einstellen', kind: 'slider' }, { icon: '🃏', text: 'Funker: Ziel geheim (halten)' }, { icon: '↔️', text: 'Gegner: links/rechts wetten', kind: 'vote' }] },
  schaetz: { goal: 'Zahl schätzen, dann auf die Nächste setzen – ohne drüber!', picto: ['🔢', '🪙', '👑'], controls: [{ icon: '🔢', text: 'Zahl am Handy eintippen' }, { icon: '🪙', text: '2 Chips setzen (außen = ×3/×4)', kind: 'vote' }, { icon: '👑', text: 'Beste Karte: Autor +3' }] },
  lexikon: { goal: 'Erfindet eine glaubhafte Lüge – und findet dann die Wahrheit!', picto: ['✍️', '🤥', '✅'], controls: [{ icon: '✍️', text: 'Glaubwürdige Lüge schreiben' }, { icon: '👆', text: 'Auf die Wahrheit tippen: +100', kind: 'vote' }, { icon: '🤥', text: 'Wer auf deine reinfällt: +50' }] },
  lieder: { goal: 'Ein Song läuft – tippt so schnell wie möglich den richtigen Titel!', picto: ['🎶', '👆', '⚡'], controls: [{ icon: '🎛️', text: 'Vorher: eure Genres wählen' }, { icon: '👆', text: 'Titel antippen – nur ein Versuch', kind: 'vote' }, { icon: '⚡', text: 'Schneller = mehr Punkte (bis 6)' }] },
  maexchen: { goal: 'Würfeln, höher ansagen oder bluffen – wer erwischt wird, verliert!', picto: ['🎲', '🤥', '🔍'], controls: [{ icon: '📳', text: 'Schütteln = würfeln' }, { icon: '🤥', text: 'Wert ansagen (Bluff?)', kind: 'vote' }, { icon: '🔍', text: 'AUFDECKEN!: Lüge entlarven' }] },
  werwars: { goal: 'Fragen beantworten – dann raten, von wem jede Antwort stammt.', picto: ['✍️', '🕵️‍♀️', '🏆'], controls: [{ icon: '✍️', text: 'Fragen ehrlich beantworten' }, { icon: '👆', text: 'Avatar des Autors antippen', kind: 'vote' }, { icon: '🤫', text: 'Keiner errät dich = +3', kind: 'info' }] },
  skisprung: { goal: 'Anlauf ruhig, am Tisch abspringen, im Flug nach vorn lehnen!', picto: ['⚖️', '🎿', '📏'], controls: [{ icon: '⚖️', text: 'Anlauf: ruhig in der Mitte' }, { icon: '⤴️', text: 'Am Tisch: einmal abspringen' }, { icon: '🛫', text: 'Flug: leicht nach vorn lehnen' }] },
  teppich: { goal: 'Durch die Wüstenstadt fliegen: Juwelen holen, Türmen ausweichen!', picto: ['🧞', '💎', '🏆'], controls: [{ icon: '⬆️', text: 'Nach hinten lehnen = steigen' }, { icon: '⬇️', text: 'Nach vorn lehnen = sinken' }, { icon: '➡️', text: 'Rechts schneller, links bremsen' }] },
  kugel: { goal: 'Lehnt die Kugel über den Tempelpfad ins Ziel – nicht in den Abgrund!', picto: ['🔮', '🏛️', '🏁'], controls: [{ icon: '⬆️', text: 'Vorn lehnen = Gas' }, { icon: '↪️', text: 'Seitlich = drehen (Hoverboard)' }, { icon: '🛑', text: 'Hinten lehnen = bremsen' }] },
  band: { goal: 'Jedes Handy ein Instrument: Noten im Takt tippen – die Band groovt!', picto: ['🎸', '🥁', '🎶'], controls: [{ icon: '🎸', text: 'Instrument wählen (★ = leicht)' }, { icon: '👆', text: 'Tippen, wenn die Note ankommt' }, { icon: '✋', text: 'Lange Noten gedrückt halten', kind: 'hold' }] },
  maler: { goal: 'Einer malt ein geheimes Wort live – wer’s zuerst errät, kassiert!', picto: ['✏️', '🤔', '💡'], controls: [{ icon: '✏️', text: 'Dran? Wort wählen und malen' }, { icon: '⌨️', text: 'Sonst: Tipp eintippen, Enter' }, { icon: '💡', text: 'Mit der Zeit kommen Buchstaben' }] },
  uboot: { goal: 'Unsichtbar unter Wasser: lauschen, orten und per Torpedo versenken!', picto: ['⚓', '📡', '💥'], controls: [{ icon: '🕹️', text: 'Stick: Kurs, schnell = laut' }, { icon: '🎯', text: 'TORPEDO: geradeaus (Stick ±35°)' }, { icon: '📡', text: 'PING: ortet alle, verrät dich' }] },
  werbinich: { goal: 'Alle sehen deine Figur, nur du nicht – frag dich mit Ja/Nein ran!', picto: ['🤔', '❓', '🎯'], controls: [{ icon: '❓', text: 'Ja/Nein-Fragen stellen', kind: 'say' }, { icon: '➡️', text: 'WEITER: bei Nein abgeben' }, { icon: '✅', text: 'ERRATEN: alle rufen Ja!' }] },
  kletter: { goal: 'Alle zugleich den Turm hoch – wer zuerst oben ist, gewinnt!', picto: ['🧗', '🚩', '🏆'], controls: [{ icon: '🕹️', text: 'Stick: laufen, Leiter klettern' }, { icon: '⤴️', text: 'SPRUNG: halten = höher' }, { icon: '🤸', text: 'SPRUNG in der Luft: Hechtsprung', kind: 'tap', keys: ['SPRUNG'] }] },
  kartoffel: { goal: 'Kartoffel weiterwischen – wer sie beim Knall hält, verbrennt sich!', picto: ['🥔', '💥', '🏆'], controls: [{ icon: '👆', text: 'Wisch links/rechts: weitergeben', kind: 'swipe' }, { icon: '↗️', text: 'Schräg hoch: Bogen über einen', kind: 'swipe' }, { icon: '💨', text: 'Glüht sie? Erst 3× tippen', kind: 'tap' }] },
  blitz: { goal: 'Befehl lesen, sofort loslegen – wer 3 Leben verliert, ist raus!', picto: ['⚡', '❤️', '🏆'], controls: [{ icon: '👆', text: 'Tippen, wischen, halten …', kind: 'tap' }, { icon: '📳', text: 'Schütteln & kippen (Sensor)', kind: 'shake' }, { icon: '💔', text: 'Daneben = 1 Leben weg', kind: 'info' }] },
  auktion: { goal: 'Trödel verdeckt ersteigern – am Ende zählt der echte Wert!', picto: ['🤫', '🔨', '💰'], controls: [{ icon: '🤫', text: 'Geheimer Hinweis am Handy' }, { icon: '🔢', text: 'Gebot eintippen – Höchster zahlt' }, { icon: '🍽️', text: 'Serie: 3 Teile = +45 €' }] },
  drache: { goal: 'Paddelt im Takt der Trommel – alle zugleich, dann fliegt das Boot!', picto: ['🥁', '🚣', '🏁'], controls: [{ icon: '📱', text: 'Handy wie ein Paddel durchziehen', kind: 'tilt' }, { icon: '👆', text: 'Ohne Sensor: im Takt tippen', kind: 'tap' }, { icon: '🥁', text: 'Spurt = schneller, Ruhe = still!', kind: 'info' }] },
  stirn: { goal: 'Handy an die Stirn, dein Team erklärt – errate so viele wie möglich!', picto: ['🙆', '🗣️', '🏆'], controls: [{ icon: '⬇️', text: 'Nach unten kippen = erraten', kind: 'tilt' }, { icon: '⬆️', text: 'Nach oben kippen = weiter', kind: 'tilt' }, { icon: '🗣️', text: 'Team erklärt, sagt nie das Wort', kind: 'say' }] },
  geheimcode: { goal: 'Nur euer Funker kennt den Plan: Agenten finden, nie den ALARM!', picto: ['📡', '🗂️', '🏆'], controls: [{ icon: '📡', text: 'Funker: EIN Wort + Zahl tippen', kind: 'type' }, { icon: '👆', text: 'Team: Karte antippen = Stimme', kind: 'vote' }, { icon: '✅', text: 'AUFDECKEN!: Mehrheit, bis Zahl+1' }] },
  entschaerfer: { goal: 'Entschärft die Bombe – nur die Experten haben das Handbuch!', picto: ['🧨', '📖', '✂️'], controls: [{ icon: '✂️', text: 'Entschärfer: Module antippen', kind: 'tap' }, { icon: '🗣️', text: 'Experten: Handbuch vorlesen', kind: 'say' }, { icon: '💥', text: '3 Fehler oder 0:00 = BUMM', kind: 'info' }] },
};

/**
 * Aufwärmrunde statt Regelkarte (Raum-Phase `intro`): Für diese Echtzeit-Spiele startet der Raum schon während der
 * Karte eine echte Instanz des Spiels im Übungsmodus (`MiniCtx.practice`) – TV zeigt die echte Szene mit
 * AUFWÄRMEN-Leiste, die Handys den echten Controller mit schmaler BEREIT-Leiste. Nichts zählt; Ausgeschiedene sind
 * gleich wieder dabei (eigenes Respawn oder der Raum startet still eine frische Übungsrunde). Sobald alle bereit sind
 * (oder VIP/Laptop starten), beginnt das echte Spiel frisch mit Countdown.
 * Nicht hier: rundenbasierte, Quiz-, Abstimmungs-, Geheimrollen- und Balance-Board-Spiele.
 */
export const WARMUP_KINDS: MiniKind[] = ['arena', 'sumo', 'kart', 'smash', 'autoball', 'kurve', 'bogen', 'zauber', 'wackel', 'tidy', 'suess', 'umzug', 'grill', 'koffer', 'turm', 'sprint', 'kopfball', 'kopfkorb', 'uboot', 'drache', 'blitz', 'kartoffel', 'kletter'];
export const isWarmupKind = (kind: MiniKind) => WARMUP_KINDS.includes(kind);

/** Minispiele im Trinkspiel-Modus */
export const DRINK_KINDS: MiniKind[] = ['wwe', 'nhie', 'hilo', 'bomb', 'kingscup', 'maexchen'];

/** Passt die Spielerzahl zu einem Minispiel (min. und ggf. max.)? */
export const fitsPlayers = (kind: MiniKind, n: number) => n >= MINI_INFO[kind].minPlayers && n <= (MINI_INFO[kind].maxPlayers ?? Infinity);

/** Minispiele, die im Party-Modus vorkommen */
export const PARTY_KINDS: MiniKind[] = ['flunky', 'sprint', 'descent', 'wrap', 'sup', 'tidy', 'flieger', 'kurve', 'arena', 'bowling', 'sekt', 'enten', 'murder', 'ttt', 'verstecken', 'parcours', 'kart', 'turm', 'igel', 'smash', 'stillepost', 'fangen', 'geist', 'grill', 'boule', 'sumo', 'kopfball', 'kopfkorb', 'tourist', 'sprueche', 'werwolf', 'wolfrunde', 'pixel', 'bogen', 'darts', 'golf', 'autoball', 'wpistole', 'zauber', 'angeln', 'koffer', 'suess', 'spion', 'umzug', 'wackel', 'werwars', 'maexchen', 'schaetz', 'funk', 'lexikon', 'maler', 'band', 'uboot', 'auktion', 'drache', 'stirn', 'geheimcode', 'entschaerfer', 'blitz', 'kartoffel', 'kletter'];
/** Versteckte-Rollen-Spiele: eines davon ist das Finale im Party-Modus */
export const FINALE_KINDS: MiniKind[] = ['murder', 'ttt'];
/**
 * Minispiele, die auf dem Spielbrett zufällig drankommen (Finale: Mord oder Verräter).
 * Ohne Waschbär-Bande (igel)/Turm (zu lang) und ohne Date-Night-Kapitel (Abstieg, Wraps). Lange Spiele (`MINI_LENGTH`)
 * zieht das Brett nur mit der VIP-Option „Lange Spiele“.
 */
export const BOARD_KINDS: MiniKind[] = ['flunky', 'sprint', 'sup', 'tidy', 'flieger', 'kurve', 'arena', 'bowling', 'sekt', 'enten', 'parcours', 'kart', 'smash', 'fangen', 'geist', 'grill', 'boule', 'sumo', 'bogen', 'darts', 'golf', 'autoball', 'kopfball', 'kopfkorb', 'wpistole', 'zauber', 'angeln', 'koffer', 'suess', 'spion', 'umzug', 'wackel', 'schaetz', 'lexikon', 'uboot', 'drache', 'entschaerfer', 'blitz', 'kartoffel', 'kletter'];

export type MiniLength = 'kurz' | 'mittel' | 'lang';
/**
 * Ungefähre Spieldauer bei einer typischen Gruppe (8–12 Spieler), aus den Konstanten geschätzt:
 * kurz ≤ 2 min, mittel ≤ 4 min, lang > 4 min. Das Spielbrett zieht standardmäßig nur kurz + mittel.
 */
export const MINI_LENGTH: Record<MiniKind, MiniLength> = {
  suess: 'mittel',
  spion: 'mittel',
  umzug: 'mittel',
  flunky: 'mittel',
  wwe: 'mittel',
  sprint: 'kurz',
  murder: 'lang',
  descent: 'kurz',
  // Soundcheck ≈ 20 s + Einzähler + Song 58 s + Auswertung ≈ 1,5 min
  rhythm: 'kurz',
  wrap: 'kurz',
  stars: 'kurz',
  nhie: 'mittel',
  // 4 Karten ≈ 1 min + Pyramide (10 Karten) ≈ 1–2 min + Ankunft ≈ 12 s
  hilo: 'mittel',
  bomb: 'kurz',
  kingscup: 'mittel',
  sup: 'kurz',
  tidy: 'kurz',
  flieger: 'mittel',
  kurve: 'mittel',
  arena: 'mittel',
  // reihum: bei 12 Spielern ca. 6 min
  bowling: 'lang',
  // 3 Durchgänge à Countdown 3 s + Schütteln ≤ 8 s + Weiten-Schau 4 s ≈ 50 s
  sekt: 'kurz',
  enten: 'kurz',
  // 2 × 100 s ab 6 Spielern, sonst 3 Runden
  ttt: 'lang',
  verstecken: 'mittel',
  parcours: 'mittel',
  kart: 'mittel',
  turm: 'mittel',
  igel: 'lang',
  smash: 'mittel',
  stillepost: 'lang',
  fangen: 'mittel',
  geist: 'mittel',
  grill: 'mittel',
  boule: 'mittel',
  sumo: 'kurz',
  // 2 min (bzw. 5 Tore / 15 Punkte) + höchstens 1 min Golden Goal + Anstöße
  kopfball: 'mittel',
  kopfkorb: 'mittel',
  tourist: 'lang',
  sprueche: 'lang',
  pixel: 'mittel',
  bogen: 'mittel',
  darts: 'mittel',
  // 6 Bahnen à ca. 75 s (Party-Modus: 5)
  golf: 'lang',
  autoball: 'mittel',
  wpistole: 'kurz',
  zauber: 'mittel',
  angeln: 'mittel',
  koffer: 'mittel',
  // bis 5 Runden à 15–60 s (Flut beendet jede Runde)
  wackel: 'mittel',
  werwolf: 'lang',
  // offen: so lange der Erzähler erzählt – meist 15–30 min
  wolfrunde: 'lang',
  // 8–12 Spieler: ab 9 Spielern 8 Runden (sonst 6) à Intro 5 s + Hinweis ≤ 30 s + Drehen ≤ 45 s + Wette ≤ 15 s + Auflösung 9 s
  // = ≤ 104 s, realistisch ≈ 60 s → 6–8 min (max. 14 min); früher Schluss erst bei 10 Punkten
  funk: 'lang',
  // Brett: 1 Frage ≈ 90 s (Arcade: 4 Fragen ≈ 4–5 min)
  schaetz: 'kurz',
  // Brett: 1 Frage ≈ Schreiben 45 s + Tippen 20 s + Aufdecken ≈ 30 s ≈ 1,5–2 min (Arcade: 5/4/3 Fragen je nach Spielerzahl ≈ 6–9 min)
  lexikon: 'mittel',
  // Genres wählen ≤ 35 s + Übersicht 6 s + 8–12 Runden à Ansage 3 s + Hören ≤ 20 s (meist ≈ 10 s) + Auflösung 7 s ≈ 20 s → 3–5 min
  lieder: 'mittel',
  // reihum, 3 Leben; Runden um den Tisch: 6 (≤ 6 Spieler), 4 (≤ 9), 3 (≥ 10), Trinkspiel 2. Pro Zug Würfeln ≤ 15 s + Ansage ≤ 15 s
  // + Heben 2 s + Auflösung 4,6 s (+ Annahme 3,2 s), realistisch ≈ 15–20 s → 8 Spieler: 32 Züge ≈ 8–10 min, 12 Spieler: 36 Züge ≈ 9–12 min
  maexchen: 'lang',
  // 1 min schreiben + 12 Antworten à ca. 25 s (ab 7 Spielern eine Antwort pro Spieler)
  werwars: 'mittel',
  // reihum auf dem Board: Einmessen ≈ 5 s + Balken 2 s + Anlauf 6 s + Flug 4 s + Auswertung 4 s ≈ 20 s; bis 6 Springer zwei Durchgänge
  skisprung: 'mittel',
  // reihum: Einmessen + ≈ 35 s Flug + Auswertung ≈ 45 s pro Spieler
  teppich: 'lang',
  // reihum: Einmessen + ≈ 30–50 s Rollen (je Absturz +4 s) + Auswertung ≈ 50 s pro Spieler
  kugel: 'lang',
  // Instrument wählen ≤ 25 s + Einzähler + Song ≈ 60 s + Schluss ≈ 1,5 min
  band: 'kurz',
  // ein Bild pro Spieler (höchstens 8): Wortwahl ≤ 12 s + Malen 60–80 s (früher Schluss, wenn alle es haben) + Auflösung 6 s
  // → 6 Spieler ≈ 6–9 min, 12 Spieler (8 Maler, 60 s) ≈ 7–10 min
  maler: 'lang',
  // Countdown 3 s + höchstens 2:30 Tauchfahrt (meist früher vorbei) + 4 s Auftauchen
  uboot: 'mittel',
  // 8–10 Fundstücke à Bieten ≈ 15–25 s + Zuschlag 5–9 s, dazu die Gutachter-Show ≈ 35 s → ≈ 5–6 min
  auktion: 'lang',
  // Countdown 3 s + Rennen meist 60–90 s (spätestens 100 s) + Zieleinlauf und Fotofinish ≈ 10 s
  drache: 'kurz',
  // je Runde LOS + 3 s + 60 s Raten + 7 s Auflösung ≈ 75 s; jeder rät einmal (2–4 Runden je Team) → 4 Spieler ≈ 5 min, 8 ≈ 10 min
  stirn: 'lang',
  // Funker melden ≈ 15 s + 20 Karten (7/6 Agenten): meist 6–10 Züge à Hinweis 30–60 s + Raten 30–90 s → 8–15 min
  geheimcode: 'lang',
  // Spielbrett: eine Bombe mit 4 Modulen ≈ 9 s Rollen + 3 s Countdown + Uhr 3–4 min (meist früher entschärft) + 6 s;
  // Arcade: 2–3 Bomben (3, 4, 5 Module) ≈ 7–11 min
  entschaerfer: 'mittel',
  // Countdown 3 s + Runden à ≈ 5–7 s (Befehl, 3–5 s Spiel, Ergebnis), alle 5 Runden Boss + „Schneller!“ → meist 15–25 Runden ≈ 2–3 min
  blitz: 'mittel',
  // Countdown 3 s + je Runde Wurf aus dem Feuer 1,6 s + Lunte 4,5–14 s + BUMM 2,4 s; 3 Leben bis 5 Spieler, 2 ab 6, ab 7
  // Lebenden zwei Kartoffeln → Bot-Simulation (npm run test:kartoffel): 3 Spieler ≈ 2 min, 5 ≈ 3 min, 8 ≈ 3 min, 12 ≈ 4 min
  kartoffel: 'mittel',
  // Countdown 3 s + höchstens 2:30 (der Erste oben: noch 30 s) + Jubel 4 s ≈ 2–3 min
  kletter: 'mittel',
  // offen: so lange, bis alle sich erraten haben – mit 4–6 Leuten meist 10–20 min
  werbinich: 'lang',
};
/** Minispiele der Date Night */
export const DATE_KINDS: MiniKind[] = ['descent', 'rhythm', 'wrap', 'stars'];

// ------------------------------------------------------------------ Spielbrett

/**
 * Zeiten auf dem Spielbrett. Alle würfeln gleichzeitig im Würfelfenster (wer nicht würfelt, für den würfelt
 * am Ende der Server), danach laufen die Züge nacheinander im Schnelldurchlauf.
 */
export const BOARD_TIMING = {
  /** Ein Feld weiterhüpfen (vorher 280) */
  STEP_MS: 160,
  /** Würfel über der Figur, bevor sie losläuft */
  MOVE_LEAD_MS: 150,
  /** Taxi zur Bar: ein großer Hüpfer */
  TAXI_MS: 700,
  /** Pause nach einem Zug (vorher 1800) – nach Ereignis oder Cocktail etwas länger zum Lesen */
  PAUSE_MS: 700,
  EVENT_PAUSE_MS: 1100,
  /** Ansage des nächsten Minispiels (VIP kann sie überspringen) */
  INTRO_MS: 6000,
  /**
   * Würfeln, Entscheidungen am Handy (Bar, Laden, Gabelung) und die Duell-Wahl haben KEIN Zeitlimit – es wird gewartet,
   * bis der Spieler gewählt hat (nur für Handys, die weg sind, oder per VIP-Überspringen entscheidet der Server).
   * Duell „Teilen oder Klauen“: der TV deckt die Karten nacheinander auf.
   */
  DUEL_FLIP_MS: 1100,
  DUEL_REVEAL_MS: 3600,
  DUEL_DONE_MS: 2600,
  /** Bonus-Cocktails am Ende: Trommelwirbel, dann Auflösung pro Karte */
  BONUS_DRUM_MS: 1600,
  BONUS_SHOW_MS: 3600,
  /**
   * Spiele-Roulette: Die Abstimmung selbst hat KEIN Zeitlimit (fertig, wenn alle Verbundenen gestimmt haben, oder per
   * VIP/Laptop). Danach dreht das Rad am TV kurz bis zum Sieger, die Ansage ist kürzer (das Spiel kennen alle schon).
   */
  ROULETTE_CLOSE_MS: 600,
  ROULETTE_SPIN_MS: 2800,
  ROULETTE_INTRO_MS: 3500,
  /**
   * Blitz-Spiel / Showdown: vor dem Start KEIN Zeitlimit (los, wenn alle bereit sind oder VIP/Laptop), dann Countdown,
   * Spieldauer (`BLITZ_SPIELE`) und die Auflösung am TV
   */
  BLITZ_COUNT_MS: 3000,
  BLITZ_DONE_MS: 4500,
  /** Gartenbahn-Fahrt, Windstoß/Tauschring (Figuren rutschen) */
  BAHN_MS: 1300,
  SHIFT_MS: 800,
  /** Zwischenstand-Zeremonie nach jeder Runde (VIP kann weiter) */
  STANDINGS_MS: 6500,
  /** Großes Finale: erst alle ab Platz 5, dann 4 … 1 einzeln (der Sieger bleibt länger stehen) */
  RANK_FIRST_MS: 2200,
  RANK_STEP_MS: 2100,
  RANK_LAST_MS: 5500,
};
/** Cocktail-Preisstaffel pro Spieler: der erste kostet 10, der zweite 15, ab dem dritten 20 */
export const COCKTAIL_PRICES = [10, 15, 20];
/** Preis des nächsten Cocktails für jemanden, der schon `bought` gekauft hat */
export const cocktailPrice = (bought: number) => COCKTAIL_PRICES[Math.min(Math.max(0, bought), COCKTAIL_PRICES.length - 1)];
/** Grundpreis (für Texte) */
export const COCKTAIL_PRICE = COCKTAIL_PRICES[0];
/** Duell „Teilen oder Klauen“: Pott (aus der Bank), Strafe wenn beide klauen */
export const DUEL_POT = 10;
export const DUEL_PENALTY = 3;
/** Cocktail-Klau ohne Cocktails im Umlauf: Trostpreis aus der Bank */
export const KLAU_COINS = 10;
/** Finale (Mord/Verräter) im Party-Modus: Sieger bekommen so viele Cocktails (zusätzlich zu den Münzen) */
export const FINALE_COCKTAILS = 2;
/** In den letzten Runden zählen blaue/rote Felder doppelt („Endspurt“) */
export const DOUBLE_ROUNDS = 2;
export const PARTY_ROUND_OPTIONS = [3, 5, 8];

// ------------------------------------------------------------------ Brett-Mechaniken (Party 3.0, Stufe 3)

/** Überhol-Bonus: pro Mitspieler, an dem man beim Laufen vorbeizieht, Münzen aus der Bank (höchstens `MAX` pro Zug) */
export const OVERTAKE = { COINS: 1, MAX: 3 };
/** Teleport-Feld (Gartenbahn, Fähre, Seilbahn – Stationen je Brett in `shared/boards.ts`): Fahrpreis */
export const BAHN_PRICE = 3;
/** Showdown: Wer verliert und keinen Cocktail hat, zahlt so viele Münzen (soweit vorhanden) an den Sieger */
export const SHOWDOWN_COINS = 8;
/** Blitz-Spiel: Münzen für Platz 1/2/3 (ohne Eingabe bzw. mit Fehlstart: nichts) */
export const BLITZ_COINS = [5, 3, 1];
/** Höchstens ein Blitz-Spiel pro Runde – wer danach auf Blitz landet, bekommt diese Münzen */
export const BLITZ_SPENT_COINS = 2;

/**
 * Blitz-Spiele (Blitz-Feld für alle, Showdown 1 gegen 1) – kurz und ohne Regelkarte: Ziel-Satz, Knopf, Spieldauer.
 * Tipp-Sturm: so oft tippen wie möglich · Stoppuhr: blind bei 5,00 s stoppen (die Uhr verschwindet nach 2 s) ·
 * Schnellziehen: auf „JETZT!“ warten, dann tippen – zu früh = Fehlstart
 */
export const BLITZ_SPIELE: Record<BlitzKind, { icon: string; title: string; goal: string; button: string; playMs: number }> = {
  tipp: { icon: '👆', title: 'Tipp-Sturm', goal: 'Tippe so schnell du kannst!', button: 'TIPP!', playMs: 5000 },
  stopp: { icon: '⏱️', title: 'Stoppuhr', goal: 'Stoppe blind bei genau 5,00 s!', button: 'STOPP!', playMs: 9000 },
  reflex: { icon: '🤠', title: 'Schnellziehen', goal: 'Warte auf JETZT! – zu früh = raus!', button: 'ZIEH!', playMs: 7000 },
};
export const BLITZ_SPIEL_KINDS = Object.keys(BLITZ_SPIELE) as BlitzKind[];
export const BLITZ_FELD = {
  /** Stoppuhr: Ziel und wie lange die Uhr sichtbar bleibt */
  STOPP_TARGET_MS: 5000,
  STOPP_SHOW_MS: 2000,
  /** Schnellziehen: Signal zufällig nach 1,5–4 s, danach noch 2 s zum Ziehen */
  REFLEX_GO_MIN: 1500,
  REFLEX_GO_MAX: 4000,
  REFLEX_AFTER_MS: 2000,
  /** Schneller als ein Mensch geht nicht (gemeldete Reaktionszeit wird darauf begrenzt) */
  MIN_REACT_MS: 100,
  /** Tipp-Sturm: mehr Tipps pro Sekunde zählen nicht */
  TIPP_MAX_HZ: 16,
};
/** So wird ein Blitz-Wert angezeigt: Tipps, gestoppte Zeit, Reaktionszeit */
export function blitzValue(kind: BlitzKind, v: number | undefined): string {
  if (v === undefined) return '–';
  if (kind === 'tipp') return `${v}×`;
  if (kind === 'reflex') return v < 0 ? 'Fehlstart' : `${v} ms`;
  return `${(v / 1000).toFixed(2).replace('.', ',')} s`;
}

// ------------------------------------------------------------------ Party-Modus 3.0: Kurzparty, Pools, Roulette, Kurzformen

/**
 * Kurzparty (Standard der Party, ≈ 45 min): 3 Runden mit Zeitbudget. Der TV zeigt die Restzeit als Balken; vor jedem
 * Minispiel rechnet das Brett nach (`server/partyplan.ts`), was noch reinpasst – wird es knapp, nur noch kurze Spiele.
 * Die großen Varianten (5/8 Runden) laufen ohne Zeitbudget.
 */
export const KURZPARTY = { ROUNDS: 3, BUDGET_MIN: 45 };

/**
 * Kurzformen fürs Spielbrett (`MiniCtx.kurz`): Das Brett startet diese Spiele in kürzerer Form – außerhalb des Bretts
 * (Arcade, Turnier, Einzelspiel aus der Lobby) ändert sich nichts. Mit der VIP-Option „Lange Spiele“ laufen sie auf dem
 * Brett in voller Länge. `desc` steht am TV/Handy (Roulette, Ansage), `min` = geschätzte Dauer fürs Zeitbudget.
 * Wackelturm und Waschbär-Bande kommen nur als Kurzform aufs Brett (voll sind sie zu lang).
 */
export const KURZFORM: Partial<Record<MiniKind, { desc: string; min: number }>> = {
  // Countdown 3,5 s + 90 s + Auswertung 3 s
  turm: { desc: '90 Sekunden – die Höhe zählt', min: 1.75 },
  // Countdown 6 s + Hochwasser ab 1:30, spätestens nach 4 min Schluss (meist früher) + Zeitlupe
  igel: { desc: 'Kleinere Insel, 1 Waschbär, 60 LP, Hochwasser ab 1:30', min: 3.5 },
  // Countdown 3,5 s + 60 s + Heckklappe 6 s
  koffer: { desc: '60 Sekunden packen', min: 1.25 },
  // Vorstellung 10 s + 3 Bahnen à Abschlag 3 s + ≈ 45 s + Karte 12 s
  golf: { desc: '3 Löcher', min: 3.5 },
  // Einzähler + höchstens 8 s Schütteln + Weite + Siegerehrung ≈ 25 s
  sekt: { desc: 'Blitz-Spiel: 1 Durchgang', min: 0.5 },
  // Countdown 3 s + höchstens 90 s (halbe Strecke ab dem mittleren Fähnchen) + Jubel 4 s
  kletter: { desc: 'Halbe Strecke, 90 Sekunden', min: 1.75 },
};

/** Geschätzte Minuten pro Längen-Kategorie (`MINI_LENGTH`) – fürs Zeitbudget der Kurzparty */
export const LENGTH_MIN: Record<MiniLength, number> = { kurz: 2, mittel: 3.5, lang: 7 };

/** Geschätzte Dauer eines Minispiels auf dem Brett (mit `kurzform` die Kurzform, falls es eine gibt) */
export function boardMinutes(kind: MiniKind, kurzform: boolean): number {
  const k = kurzform ? KURZFORM[kind] : undefined;
  return k ? k.min : LENGTH_MIN[MINI_LENGTH[kind]];
}

/**
 * Schätzwerte für den Zeitplan einer Party (Minuten): Brett-Phase einer Runde (Würfeln, Züge, Bar, Duell) nach
 * Spielerzahl, alles rund ums Minispiel (Roulette, Ansage, Regelkarte/Aufwärmen, Ergebnis), Finale, Bonus-Cocktails.
 * Der Planer skaliert sie mit dem gemessenen Tempo der Gruppe.
 */
export const PARTY_PLAN = {
  // mit Blitz-Spielen, Showdowns und der Zwischenstand-Zeremonie (Party 3.0, Stufe 3/4); `extra` = Zuschlag des Bretts
  // (`BoardDef.planExtraMin`, z. B. wenn die Gabelung früh im Weg liegt)
  boardMin: (n: number, extra = 0) => 2 + 0.25 * n + extra,
  AROUND_MIN: 2.5,
  FINALE_MIN: 9,
  // Bonus-Cocktails + Rangliste von hinten
  BONUS_MIN: 1.75,
};

/** Minispiel-Pool der Party (VIP wählt in der Party-Einstellung) */
export type PartyPool = 'alle' | 'action' | 'kopf' | 'favoriten' | 'getestet';
export const PARTY_POOLS: { id: PartyPool; icon: string; label: string; desc: string }[] = [
  { id: 'alle', icon: '🎲', label: 'Alle', desc: 'Alles, was aufs Brett passt' },
  { id: 'action', icon: '🕹️', label: 'Action', desc: 'Rennen, raufen, zielen, stapeln' },
  { id: 'kopf', icon: '🧠', label: 'Kopf & Bauch', desc: 'Schätzen, bluffen, raten, malen' },
  { id: 'favoriten', icon: '⭐', label: 'Favoriten', desc: 'Deine ⭐ aus der Arcade-Übersicht' },
  { id: 'getestet', icon: '✅', label: 'Getestete', desc: 'Nur Spiele, die schon getestet sind' },
];
export const asPartyPool = (v: unknown): PartyPool => (PARTY_POOLS.some((p) => p.id === v) ? (v as PartyPool) : 'alle');

/**
 * „Kopf & Bauch“ auf dem Brett: Schätzen, Bluffen, Raten, Malen. Lange davon (Mäxchen, Funk, Montagsmaler, Sprüche)
 * zieht das Brett wie immer nur mit „Lange Spiele“.
 */
export const KOPF_KINDS: MiniKind[] = ['schaetz', 'lexikon', 'spion', 'werwars', 'pixel', 'maexchen', 'funk', 'maler', 'sprueche'];

/** Alles, was das Brett überhaupt spielen kann – Favoriten und Getestete werden darauf beschränkt (kein Finale, keine Date-Night-Kapitel) */
export const BOARD_POOL_KINDS: MiniKind[] = PARTY_KINDS.filter((k) => !DATE_KINDS.includes(k) && !FINALE_KINDS.includes(k) && k !== 'wolfrunde');

/**
 * Spiele eines Pools (noch ohne Filter nach Spielerzahl und Länge). „Alle“ = die Brett-Spiele, die Kurzformen
 * (nur mit `kurzform`) und Kopf & Bauch; „Action“ = Alle ohne Kopf & Bauch; Favoriten/Getestete = was davon das Brett kann.
 */
export function partyPoolKinds(pool: PartyPool, o: { kurzform: boolean; reviewed?: readonly MiniKind[]; favorites?: readonly MiniKind[] }): MiniKind[] {
  const kurz = o.kurzform ? (Object.keys(KURZFORM) as MiniKind[]) : [];
  const alle = [...new Set([...BOARD_KINDS, ...kurz, ...KOPF_KINDS])];
  if (pool === 'action') return alle.filter((k) => !KOPF_KINDS.includes(k));
  if (pool === 'kopf') return [...KOPF_KINDS];
  if (pool === 'favoriten') return BOARD_POOL_KINDS.filter((k) => o.favorites?.includes(k));
  if (pool === 'getestet') return BOARD_POOL_KINDS.filter((k) => o.reviewed?.includes(k));
  return alle;
}

/** Spiele-Roulette: so viele Vorschläge vor jedem Minispiel */
export const ROULETTE_OFFERS = 3;

/** Items vom Kiosk (höchstens eins im Inventar), nach Preis sortiert */
export const ITEM_KINDS: ItemKind[] = ['gluck', 'schild', 'dice2', 'wind', 'ring', 'taxi', 'doppel', 'klau'];
export const ITEM_INFO: Record<ItemKind, { icon: string; title: string; desc: string; price: number; /** Vor dem Würfeln einsetzen (sonst passiv) */ active: boolean }> = {
  gluck: { icon: '🍀', title: 'Glückswürfel', desc: 'Würfelt nur 1–3 – zum genauen Zielen', price: 3, active: true },
  schild: { icon: '🛡️', title: 'Schutzschild', desc: 'Hält Rot, Pech oder Windstoß einmal ab', price: 4, active: false },
  dice2: { icon: '🎲', title: 'Doppelwürfel', desc: 'Nächster Wurf mit zwei Würfeln', price: 5, active: true },
  wind: { icon: '💨', title: 'Windstoß', desc: 'Pustet alle anderen 1–3 Felder zurück', price: 6, active: true },
  ring: { icon: '💍', title: 'Tauschring', desc: 'Tausch den Platz mit jemandem – dann würfeln', price: 7, active: true },
  taxi: { icon: '🚕', title: 'Taxi zur Bar', desc: 'Fährt dich statt zu würfeln direkt zur Bar', price: 8, active: true },
  doppel: { icon: '🍸', title: 'Doppelcocktail', desc: 'Dein nächster Cocktail zählt doppelt', price: 10, active: false },
  klau: { icon: '🦜', title: 'Cocktail-Klau', desc: `Klaut dem Führenden einen Cocktail (sonst +${KLAU_COINS})`, price: 12, active: true },
};
export const ITEM_MIN_PRICE = Math.min(...ITEM_KINDS.map((k) => ITEM_INFO[k].price));
/** Der Kiosk hat bei jedem Besuch ein wechselndes Sortiment: so viele bezahlbare Items (zufällig, nach Preis sortiert) */
export const KIOSK_OFFER = 5;

/** Münzen auf blauen/roten Feldern (Felder, Wege und Spezialfelder je Brett: `shared/boards.ts`) */
export const FIELD_COINS = { blue: 3, red: -3 };

/**
 * Team-Minispiele vom Brett (Mario-Party-Prinzip): Steht nach der Würfelrunde mindestens je ein Spieler auf Rot und
 * auf Blau, spielen die Farben gegeneinander – mit dieser Wahrscheinlichkeit (sonst wie immer Jeder gegen jeden).
 */
export const BOARD_TEAM_CHANCE = 0.65;
/** Minispiele, die feste Teams übernehmen können (gleich große Teams, z. B. 2 gegen 2) */
export const TEAM_KINDS: MiniKind[] = ['flunky', 'autoball', 'grill', 'kopfball', 'kopfkorb', 'drache'];
/** … und davon die, die auch mit ungleichen Teams funktionieren (1 gegen 3; Flunky/Grill nicht) */
export const UNEVEN_TEAM_KINDS: MiniKind[] = ['autoball', 'kopfball', 'kopfkorb'];

/** „2 gegen 2“, „1 gegen 3“ – das kleinere Team zuerst */
export const teamLabel = (a: number, b: number) => `${Math.min(a, b)} gegen ${Math.max(a, b)}`;

/**
 * Handicap bei ungleichen Teams: das kleinere startet mit so vielen Punkten (Toren) Vorsprung, wie ihm Spieler
 * fehlen. Dazu bekommt es bei Sieg doppelte Münzen (`Room.finishMini()`); Auto-Fußball lädt dem kleineren Team
 * außerdem wie bisher den Boost schneller.
 */
export function teamHandicap(a: number, b: number): Record<Team, number> {
  const d = a - b;
  return { A: d < 0 ? -d : 0, B: d > 0 ? d : 0 };
}

/** Text für Regelkarte und Handy: „Team Blau startet mit 2 Punkten Vorsprung“ (leer bei gleich großen Teams) */
export function teamHandicapText(teams: MiniTeams, kind: MiniKind): string {
  const hc = teamHandicap(teams.A.length, teams.B.length);
  const t: Team | null = hc.A ? 'A' : hc.B ? 'B' : null;
  if (!t) return '';
  const n = hc[t];
  const unit = kind === 'autoball' || kind === 'kopfball' ? (n === 1 ? 'Tor' : 'Toren') : n === 1 ? 'Punkt' : 'Punkten';
  return `${t === 'A' ? 'Team Gelb' : 'Team Blau'} startet mit ${n} ${unit} Vorsprung`;
}

/**
 * Punkte-Staffel nach Spielerzahl: Platz 1 bekommt 10, der Letzte 1 (Trost), dazwischen linear
 * `round(10 · (n − Platz) / (n − 1))`. Bei 2 Spielern 10/5, allein 10.
 * `place` ist der Wettkampfrang (1 + Spieler in besseren Gruppen), `n` die Zahl der gewerteten Spieler.
 */
function placeScale(place: number, n: number) {
  if (n <= 1) return 10;
  if (n === 2) return place <= 1 ? 10 : 5;
  const p = Math.min(Math.max(1, place), n);
  return Math.max(1, Math.round((10 * (n - p)) / (n - 1)));
}

/** Münzen nach Platzierung im Minispiel (Party-Modus) */
export const placeCoins = (place: number, n: number) => placeScale(place, n);

/** Rang (1-basiert, bei Gleichstand gleicher Rang) jeder Gruppe: [[a, b], [c]] → [1, 3] */
export const groupPlaces = (groups: string[][]) => {
  let seen = 0;
  return groups.map((g) => {
    const place = seen + 1;
    seen += g.length;
    return place;
  });
};

// ------------------------------------------------------------------ Mord im Herrenhaus

export const ROOMS = [
  { name: 'Küche', task: 'Abwaschen' },
  { name: 'Wohnzimmer', task: 'Sofa aufräumen' },
  { name: 'Bad', task: 'Klo putzen' },
  { name: 'Schlafzimmer', task: 'Betten machen' },
  { name: 'Wintergarten', task: 'Pflanzen gießen' },
  { name: 'Garten', task: 'Rosen schneiden' },
];

/**
 * Zeiten im Mörderspiel. Die Aufgaben-Phase ist Spielzeit (bleibt). Diskussion und Abstimmung haben kein
 * Zeitlimit mehr (`null`; vorher 60 s / 30 s) – die Abstimmung endet, wenn alle gestimmt haben, der VIP kann
 * beides im Menü beenden. Rollen-/Rauswurf-Screens sind länger (vorher 8 s / 6 s) und überspringbar.
 */
export const MURDER = {
  ROLES_MS: 12000,
  TASKS_MS: 60000,
  MEETING_MS: null as number | null,
  VOTE_MS: null as number | null,
  EJECT_MS: 10000,
  TASK_TAPS: 15,
  TASKS_PER_PLAYER: 9,
};

// ------------------------------------------------------------------ Wer würde eher …?

/** `null` = kein Zeitlimit – aufgelöst wird, wenn alle abgestimmt haben (oder der VIP überspringt) */
export const WWE = { ROUNDS: 5, QUESTION_MS: null as number | null, REVEAL_MS: 15000 };

export const DEFAULT_QUESTIONS = [
  '... auf der Couch einschlafen, während alle noch reden?',
  '... den Haustürschlüssel verlieren?',
  '... als Erstes den Kühlschrank leer essen?',
  '... sich trotz Navi verfahren?',
  '... um 4 Uhr morgens noch tanzen?',
  '... das Frühstück verschlafen?',
  '... mit der Kassiererin Freundschaft schließen?',
  '... nachts um 3 etwas völlig Unnötiges bestellen?',
  '... den letzten Zug nach Hause verpassen?',
  '... beim Flunkyball schummeln?',
  '... heimlich die letzte Pizza essen?',
  '... am Sonntag trotzdem Arbeitsmails checken?',
  '... die meisten Fotos machen?',
  '... spontan auswandern?',
  '... beim Karaoke das Mikro nicht mehr hergeben?',
  '... am lautesten schnarchen?',
  '... als Erstes ins kalte Wasser springen?',
  '... den Grill anzünden – mit zu viel Spiritus?',
  '... die Gruppen-Kasse vergessen?',
  '... auf einer Hausparty etwas kaputt machen?',
  '... eine Sprachnachricht über fünf Minuten schicken?',
  '... im Kino laut mitreden?',
  '... den Geburtstag der besten Freundin vergessen?',
  '... beim Spieleabend beleidigt den Tisch verlassen?',
  '... aus Versehen „Allen antworten“ klicken?',
  '... die Zimmerpflanze verdursten lassen?',
  '... im Supermarkt immer an der langsamsten Kasse stehen?',
  '... beim Horrorfilm die Augen zuhalten?',
  '... beim Umzug erst kommen, wenn alles oben ist?',
  '... die Bedienungsanleitung wirklich lesen?',
];

// ------------------------------------------------------------------ Liegestuhl-Sprint

export const SPRINT = { ROUNDS: 3, MIN_WAIT_MS: 2000, MAX_WAIT_MS: 6000, GO_MS: 3000, REVEAL_MS: 4000 };
export const SPRINT_POINTS = [3, 2, 1];

// ------------------------------------------------------------------ Trinkspiel

/**
 * Zeiten der Trinkspiele. `null` = kein Zeitlimit: Die Runde wird aufgelöst, sobald alle (verbundenen)
 * geantwortet haben – oder wenn der VIP im Menü überspringt. Auflösungen schalten großzügig von selbst weiter.
 */
export const NHIE = { ROUNDS: 6, QUESTION_MS: null as number | null, REVEAL_MS: 15000 };
/** Tick-Tack-Bumm: die Lunte ist Spielzeit (bleibt), nur die Pause nach dem Knall ist länger */
export const BOMB = { ROUNDS: 3, MIN_FUSE_MS: 15000, MAX_FUSE_MS: 38000, BOOM_MS: 9000, SIPS: 3, MIN_HOLD_MS: 900 };

export const DEFAULT_NHIE = [
  '... einen Flug oder Zug verpasst.',
  '... im Urlaub einen heftigen Sonnenbrand bekommen.',
  '... beim Karaoke gesungen.',
  '... eine Nachricht an die falsche Person geschickt.',
  '... nachts heimlich den Kühlschrank geplündert.',
  '... auf einem Festival gezeltet.',
  '... eine komplette Staffel an einem Tag geschaut.',
  '... beim Flunkyball geschummelt.',
  '... mich selbst ausgesperrt.',
  '... einen Strafzettel bekommen.',
  '... auf einem Tisch getanzt.',
  '... im Kino eingeschlafen.',
  '... so getan, als hätte ich jemanden nicht gesehen.',
  '... ein Geschenk weiterverschenkt.',
  '... den Namen von jemandem mitten im Gespräch vergessen.',
  '... bei einer Hochzeit geweint.',
  '... einen Kater mit Pizza bekämpft.',
  '... mein Handy in die Toilette fallen lassen.',
  '... vergessen, wo ich geparkt habe.',
  '... einen Liebesbrief geschrieben.',
];

export const BOMB_CATEGORIES = [
  'Automarken', 'Biersorten', 'Länder in Europa', 'Pizza-Beläge', 'Fußballvereine', 'Dinge im Kühlschrank',
  'Städte in NRW', 'Tiere mit vier Beinen', 'Cocktails', 'Dinge am Strand', 'Berufe', 'Obst & Gemüse',
  'Marken von Turnschuhen', 'Dinge im Badezimmer', 'Urlaubsziele', 'Brettspiele',
];

export const CARD_LABELS: Record<number, string> = { 11: 'B', 12: 'D', 13: 'K', 14: 'A' };
export const cardLabel = (v: number) => CARD_LABELS[v] ?? String(v);

// ------------------------------------------------------------------ Controller-Spiele

export const SUP = {
  LENGTH: 1700,
  TOP: 46,
  BOTTOM: 252,
  STROKE: 16,
  TURN: 0.16,
  WOBBLE: 0.3,
  DRAG: 0.6,
  FALL_MS: 1800,
  TIME_MS: 80000,
  COUNTDOWN_MS: 3000,
  BOARD_R: 9,
  COLORS: [0xe0503f, 0x3f8fe0, 0x46b04a, 0xf2c33a, 0x9b5fc0, 0x2fb5a5],
};

export const TIDY = {
  /** Physik mit 60 Hz (kurze Wartezeit für Eingaben), Snapshot jeden 2. Takt (≈ 30 Hz, passt zur Bündelung im Raum) */
  TICK_MS: 16,
  SEND_EVERY: 2,
  SPEED: 78,
  DASH_SPEED: 150,
  DASH_MS: 450,
  DASH_COOLDOWN: 1800,
  /** Sprint: Sachen vor dem Besen fliegen mit diesem Tempo geradeaus davon (px/s) */
  DASH_SHOT: 175,
  /** Spieler gegen Spieler (Kreis, Schubsen) */
  PLAYER_R: 7,
  /** Eigener Körper gegen Sachen: kleines Quadrat (halbe Kantenlänge), dreht sich mit – schiebt nur sanft beiseite */
  BODY_H: 4,
  /** Besen: gerade Kante quer vor dem Spieler – Abstand der Kante vor der Körpermitte und halbe Breite (Figur ≈ 16 px) */
  BROOM_D: 9,
  BROOM_HALF: 11,
  /** So schnell dreht der Besen zur Stick-Richtung (rad/s – 180° in ≈ 0,3 s) */
  TURN: 10,
  /** Geschobene Sachen behalten so viel vom Besen-Tempo und gleiten nach dem Stehenbleiben noch ein Stück */
  CARRY_KEEP: 0.4,
  ITEM_R: 5,
  ITEMS: 26,
  TIME_MS: 60000,
  COUNTDOWN_MS: 3000,
  AREA: { x: 22, y: 44, w: 436, h: 210 },
  ITEM_TYPES: ['shirt', 'sock', 'can', 'pizza', 'bottle', 'book', 'towel', 'cap'],
};

/** Art einer herumliegenden Sache – hängt nur an ihrer id (spart den Namen in jedem Snapshot) */
export const tidyItemType = (id: number) => TIDY.ITEM_TYPES[id % TIDY.ITEM_TYPES.length];

// ------------------------------------------------------------------ Chaos-Cockpit

/** Ablauf des Chaos-Cockpits – Route und Knopfnamen stehen in `shared/flieger.ts` */
export const FLIEGER = {
  /** Zeit pro Anweisung je Etappe (wird später knapper) */
  ORDER_MS: [14000, 12500, 11000, 10000],
  /** Erste Etappe: länger zum Reinkommen */
  FIRST_INTRO_MS: 7000,
  INTRO_MS: 4500,
  CLEARED_MS: 4500,
  END_MS: 5500,
  /** Pause, bevor jemand nach einer Anweisung die nächste bekommt */
  NEXT_ORDER_MS: 900,
  /** Wahrscheinlichkeit, dass sich die Anweisung aufs eigene Cockpit bezieht */
  OWN_CHANCE: 0.25,
  REFUEL: 20,
};

/** Benötigte erledigte Anweisungen pro Etappe (mehr Spieler → mehr Anweisungen gleichzeitig) */
export const fliegerTarget = (stage: number, players: number) => Math.round(3 + 2 * stage + players * (1.2 + 0.4 * stage));

/** Treibstoff-Verlust pro verpasster Anweisung */
export const fliegerMissCost = (players: number) => Math.max(6, Math.min(15, Math.round(36 / players)));

/** Bedienelemente pro Handy */
export const fliegerPanelSize = (players: number) => (players <= 3 ? 6 : players <= 6 ? 5 : 4);

// ------------------------------------------------------------------ Kurven-Duell

export const KURVE = {
  /** Spielfläche (darüber: Punktetafel) – offene Ränder: rechts raus = links wieder rein, oben raus = unten rein */
  ARENA: { x: 6, y: 30, w: 468, h: 234 },
  /** Grundtempo in px/s und Drehgeschwindigkeit in rad/s (→ Wenderadius ≈ 16 px) */
  SPEED: 46,
  TURN: 2.9,
  /** Linienstärke (TV, Kollision) */
  LINE: 3,
  /** Lücken: alle 1–2 s, so lang (px), dass man durchpasst */
  GAP_MIN_MS: 1000,
  GAP_MAX_MS: 2000,
  GAP_PX: 12,
  /** Die letzten n px der eigenen Spur zählen nicht als Hindernis */
  SELF_GRACE: 8,
  /** Runden je nach Spielerzahl (viele Spieler = kurze Runden) → Spiel dauert ca. 2–4 Minuten */
  roundsFor: (n: number) => (n <= 3 ? 5 : n <= 6 ? 6 : 7),
  COUNTDOWN_MS: 3000,
  ROUND_END_MS: 3500,
  /** Nach STORM_MS werden alle langsam schneller, nach ROUND_MAX_MS ist die Runde vorbei */
  STORM_MS: 25000,
  STORM_ACCEL: 0.07,
  ROUND_MAX_MS: 55000,
  POWER_MIN_MS: 3500,
  POWER_MAX_MS: 7000,
  POWER_MAX: 3,
  POWER_R: 7,
  POWER_LIFE_MS: 14000,
  TURBO_MS: 4000,
  TURBO_F: 1.6,
  SLOW_MS: 4000,
  SLOW_F: 0.55,
  /** So viele Spurpunkte pro Spieler stehen im Snapshot */
  TAIL: 32,
};

export const KURVE_POWER_INFO: Record<KurvePower, { label: string; desc: string; color: string }> = {
  turbo: { label: 'TURBO!', desc: 'Du bist kurz schneller', color: '#f0973a' },
  slow: { label: 'SCHNECKE!', desc: 'Alle anderen werden langsam', color: '#46b04a' },
};

// ------------------------------------------------------------------ Ententeich

export const ENTEN = {
  /** Spielfeld (rechts davon steht die Rangliste) */
  FIELD_W: 404,
  /** Schilfkante: hier starten die Enten */
  REED_Y: 226,
  /** Wasserbereich, auf dem die Angler im Boot treiben */
  FLOAT_MIN_Y: 168,
  FLOAT_MAX_Y: 212,
  INTRO_MS: 6000,
  BANNER_MS: 2400,
  AMMO: 3,
  RELOAD_MS: 750,
  SHOT_COOLDOWN_MS: 140,
  /** Treffer innerhalb dieser Zeit zählen als Combo */
  COMBO_MS: 2200,
  COMBO_BONUS: 5,
  COMBO_MAX_BONUS: 25,
  /** Wie weit ein Fehlschuss Vögel aufschreckt */
  DODGE_R: 42,
  /** Rückblick für die Treffer-Prüfung (Netz-/Anzeigeverzögerung) */
  LAG_MS: 220,
  POINTS: { duck: 10, gull: 20, flamingo: 30, float: -15 } as Record<string, number>,
  RADIUS: { duck: 9, gull: 8, flamingo: 11, float: 11 } as Record<string, number>,
  WAVES: [
    { name: 'Enten-Aufwärmen', ms: 24000, maxBirds: 3, every: 1100, speed: 1, life: 6500, floats: 1, weights: { duck: 0.82, gull: 0.13, flamingo: 0.05 } },
    { name: 'Möwen-Alarm!', ms: 26000, maxBirds: 4, every: 850, speed: 1.25, life: 5500, floats: 2, weights: { duck: 0.55, gull: 0.35, flamingo: 0.1 } },
    { name: 'Reiher-Rummel', ms: 26000, maxBirds: 6, every: 620, speed: 1.5, life: 4600, floats: 3, weights: { duck: 0.45, gull: 0.37, flamingo: 0.18 } },
  ],
};

// ------------------------------------------------------------------ Verräter in der Villa

export const TTT = {
  ROLES_MS: 7000,
  ROUND_MS: 100000,
  ROUND_END_MS: 9000,
  SPEED: 62,
  PLAYER_R: 5,
  HP: 3,
  NOODLE_RANGE: 20,
  NOODLE_COOLDOWN: 700,
  PISTOL_RANGE: 140,
  PISTOL_AMMO: 4,
  PISTOL_COOLDOWN: 550,
  COCONUT_RANGE: 100,
  COCONUT_DAMAGE: 2,
  USE_RANGE: 16,
  STUN_MS: 1800,
  CLOAK_MS: 9000,
  TRACKER_MS: 5000,
  TRAP_R: 8,
  /** Stromausfall: Abklingzeit pro Verräter für „Licht aus“ */
  BLACKOUT_COOLDOWN: 20000,
  /** So viele Räume sind zu Rundenbeginn schon dunkel */
  DARK_START: 1,
  /** Punkte */
  WIN_POINTS: 3,
  SURVIVE_POINTS: 1,
  GOOD_KO: 1,
  TEAM_KO: -2,
};

export const TTT_SHOP: Record<TttShopItem, { title: string; cost: number; text: string }> = {
  trap: { title: 'Bananenschale', cost: 1, text: 'Unsichtbare Falle in eine Tür legen: −1 Herz und ausgerutscht.' },
  cloak: { title: 'Tarnumhang', cost: 1, text: 'Ein paar Sekunden unsichtbar auf dem Fernseher.' },
  radio: { title: 'Fake-Funkspruch', cost: 1, text: 'Im Namen eines anderen etwas „gesehen“ haben ...' },
  blackout: { title: 'Licht aus', cost: 0, text: 'Sicherung raus: ein Raum wird dunkel. Gratis, aber mit Abklingzeit.' },
};

export const TTT_ITEMS: Record<TttItemKind, string> = {
  pistol: 'Korkenpistole',
  coconut: 'Kerzenleuchter',
  medkit: 'Erste-Hilfe-Kasten',
};

export const TTT_ROLES: Record<TttRole, { name: string; color: string }> = {
  innocent: { name: 'Unschuldig', color: '#2f7d32' },
  traitor: { name: 'Verräter', color: '#a8342a' },
  detective: { name: 'Detektiv', color: '#2d64a8' },
};

/** Farbnamen der Shirts (für den Spurensucher des Detektivs: „ein ___ Shirt“) */
export const SHIRT_NAMES = ['rotes', 'blaues', 'grünes', 'gelbes', 'lila', 'oranges', 'türkises', 'weißes', 'schwarzes', 'rosa'];

// ------------------------------------------------------------------ Wackelturm

/** Alle Längen in Physik-Einheiten (1 Block = BLOCK), Höhen in Blöcken über der Plattform */
export const TURM = {
  BLOCK: 16,
  /** Breite der Plattform in Blöcken */
  PLATFORM_W: 6,
  /** Zielhöhe (Gipfelkreuz) in Blöcken */
  GOAL: 22,
  /** Sichtbarer Bereich der Bahn: oberhalb / unterhalb der Plattform (Blöcke) */
  VIEW_TOP: 25,
  VIEW_BOTTOM: 1.5,
  /** So weit (Blöcke ab Mitte) darf man das fallende Teil seitlich schieben */
  LANE_HALF: 5,
  /** Fallgeschwindigkeit in Blöcken pro Sekunde (normal / mit ▼) */
  FALL: 2,
  FAST: 11,
  /** Seitliches Raster des gesteuerten Teils (Blöcke): Zellkanten liegen immer auf diesem Raster */
  STEP: 0.5,
  /** Lock-Delay: so lange bleibt ein aufgesetztes Teil noch steuerbar (ms) – mit ▼ kürzer */
  LOCK_MS: 450,
  LOCK_FAST_MS: 120,
  /** Höchstens so lange ab dem ersten Aufsetzen (verhindert endloses Hin- und Herschieben) */
  LOCK_MAX_MS: 1600,
  /** Ausweichen beim Verschieben/Drehen, wenn es knapp klemmt (Blöcke, nach oben/unten) */
  KICK: 0.5,
  /** Neue Teile erscheinen zufällig bis zu so viele Blöcke neben der Mitte */
  SPAWN_JITTER: 1.5,
  /** Abstand des neuen Teils über dem höchsten Punkt des Turms (Blöcke) */
  SPAWN_GAP: 5,
  LIVES: 3,
  /** Weitere verlorene Teile innerhalb dieser Zeit kosten kein zusätzliches Leben */
  LOSS_GRACE_MS: 2000,
  /** So lange muss der Turm über dem Ziel stehen bleiben */
  HOLD_MS: 2000,
  TIME_MS: 150000,
  /** Kurzform aufs Spielbrett (`MiniCtx.kurz`): 90 s, dann zählt die Höhe (wer vorher den Gipfel hält, gewinnt trotzdem) */
  KURZ_MS: 90000,
  /** Nach dem ersten Gipfel haben die anderen noch so lange Zeit */
  AFTER_FINISH_MS: 20000,
  COUNTDOWN_MS: 3500,
  GUST_EVERY_MS: 30000,
  GUST_MS: 3500,
};

/** Bau-Teile für die Hütte am Gipfel in Tetromino-Form. Zellen als [Spalte, Zeile], Zeile nach unten. */
export const TURM_SHAPES: { name: string; cells: [number, number][] }[] = [
  { name: 'Holzbalken', cells: [[0, 0], [1, 0], [2, 0], [3, 0]] },
  { name: 'Heuballen', cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
  { name: 'Melkschemel', cells: [[0, 0], [1, 0], [2, 0], [1, 1]] },
  { name: 'Bergstiefel', cells: [[0, 0], [0, 1], [0, 2], [1, 2]] },
  { name: 'Alphorn', cells: [[1, 0], [1, 1], [1, 2], [0, 2]] },
  { name: 'Felsbrocken', cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
  { name: 'Brennholz', cells: [[0, 0], [1, 0], [1, 1], [2, 1]] },
];

/** Schwerpunkt einer Form in Zellen (Mittelwert der Zellmitten) */
export function turmCom(shape: number): { x: number; y: number; cols: number; rows: number } {
  const cells = TURM_SHAPES[shape].cells;
  let x = 0;
  let y = 0;
  let cols = 0;
  let rows = 0;
  for (const [c, r] of cells) {
    x += c + 0.5;
    y += r + 0.5;
    cols = Math.max(cols, c + 1);
    rows = Math.max(rows, r + 1);
  }
  return { x: x / cells.length, y: y / cells.length, cols, rows };
}

/**
 * Zellmitten einer Form relativ zum Schwerpunkt, gedreht um `angle`
 * (Bildschirm-Koordinaten: y nach unten, positive Winkel = im Uhrzeigersinn).
 */
export function turmCellOffsets(shape: number, angle: number): { x: number; y: number }[] {
  const com = turmCom(shape);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return TURM_SHAPES[shape].cells.map(([c, r]) => {
    const dx = (c + 0.5 - com.x) * TURM.BLOCK;
    const dy = (r + 0.5 - com.y) * TURM.BLOCK;
    return { x: dx * cos - dy * sin, y: dx * sin + dy * cos };
  });
}

/**
 * Rastet die x-Position (Schwerpunkt) so ein, dass die Zellkanten auf dem Halbblock-Raster liegen
 * (wie die Plattformkanten). Der Schwerpunkt selbst liegt bei L-, J- und gedrehten T-Teilen ein
 * Viertel daneben – deshalb wird über die Kanten gerastert, nicht über den Schwerpunkt.
 */
export function turmSnapX(shape: number, rot: number, x: number): number {
  const offs = turmCellOffsets(shape, (rot * Math.PI) / 2);
  const h = TURM.STEP * TURM.BLOCK;
  const left = x + Math.min(...offs.map((o) => o.x)) - TURM.BLOCK / 2;
  return Math.round((x + Math.round(left / h) * h - left) * 1000) / 1000;
}

// ------------------------------------------------------------------ Arcade

/**
 * Leaderboard-Punkte nach Platz und Spielerzahl (gleiche Staffel wie `placeCoins`: 1. 10 … Letzter 1).
 * Teamsiege: alle Sieger stehen in Gruppe 1 und bekommen die vollen Punkte.
 */
export const arcadePoints = (place: number, n: number) => placeScale(place, n);
/** Feste Punkte für gemeinsame Spiele ohne Herzen (alle in einer Gruppe) */
export const ARCADE_COOP_POINTS = 7;

/** Wort für ein Spiel einer Serie („Kart-Rennen · Rennen 3“) */
const SERIES_WORD: Partial<Record<MiniKind, string>> = { kart: 'Rennen', sup: 'Rennen', sprint: 'Lauf', parcours: 'Lauf', kletter: 'Lauf', golf: 'Turnier', bowling: 'Spiel', darts: 'Spiel' };
export const seriesLabel = (kind: MiniKind, round: number) => `${SERIES_WORD[kind] ?? 'Runde'} ${round}`;

/** Zufallsauswahl im Arcade-Modus (ohne reine Trinkspiele und ohne Date-Night-Kapitel) */
export const ARCADE_RANDOM: MiniKind[] = ['flunky', 'sprint', 'sup', 'tidy', 'murder', 'wwe', 'flieger', 'kurve', 'arena', 'bowling', 'sekt', 'enten', 'ttt', 'verstecken', 'parcours', 'kart', 'turm', 'igel', 'smash', 'fangen', 'geist', 'grill', 'boule', 'sumo', 'bogen', 'darts', 'golf', 'autoball', 'kopfball', 'kopfkorb', 'pixel', 'wpistole', 'zauber', 'angeln', 'koffer', 'suess', 'spion', 'umzug', 'wackel', 'werwars', 'maexchen', 'schaetz', 'funk', 'lexikon', 'maler', 'band', 'uboot', 'auktion', 'drache', 'stirn', 'geheimcode', 'entschaerfer', 'blitz', 'kartoffel', 'kletter', 'werbinich'];

/** Alle Spiele, nach Kategorie sortiert (für das Arcade-Menü) */
export const ARCADE_GROUPS: { title: string; kinds: MiniKind[] }[] = [
  { title: 'Action', kinds: ['flunky', 'sprint', 'descent', 'wrap', 'sup', 'tidy', 'kurve', 'arena', 'kart', 'smash', 'parcours', 'kletter', 'sumo', 'bogen', 'autoball', 'kopfball', 'kopfkorb', 'zauber', 'suess', 'wackel', 'uboot', 'drache', 'blitz'] },
  { title: 'Zielen & Werfen', kinds: ['bowling', 'sekt', 'boule', 'darts', 'golf', 'enten', 'wpistole', 'angeln', 'igel', 'turm', 'koffer'] },
  { title: 'Gemeinsam', kinds: ['rhythm', 'stars', 'flieger', 'grill', 'umzug', 'band', 'entschaerfer'] },
  { title: 'Geheime Rollen', kinds: ['murder', 'ttt', 'verstecken', 'fangen', 'geist', 'spion', 'tourist', 'werwolf', 'wolfrunde'] },
  { title: 'Balance Board', kinds: ['skisprung', 'teppich', 'kugel'] },
  { title: 'Partyklassiker', kinds: ['wwe', 'nhie', 'hilo', 'bomb', 'kingscup', 'stillepost', 'sprueche', 'pixel', 'maler', 'werwars', 'maexchen', 'schaetz', 'funk', 'lexikon', 'auktion', 'stirn', 'geheimcode', 'kartoffel', 'werbinich'] },
];

/**
 * Feste IDs der Arcade-Kategorien – der Titel darf sich ändern, die ID nicht. Gebraucht für Musik pro Kategorie
 * (Zuordnung `kategorie:<id>`, `shared/music.ts`). Neue Gruppe in `ARCADE_GROUPS` = hier eine ID dazu (prüft test:music).
 */
export const ARCADE_GROUP_IDS: Record<string, string> = { Action: 'action', 'Zielen & Werfen': 'zielen', Gemeinsam: 'gemeinsam', 'Geheime Rollen': 'rollen', 'Balance Board': 'balance', Partyklassiker: 'klassiker' };
/** `ARCADE_GROUPS` mit ID (ohne Eintrag oben: aus dem Titel abgeleitet) */
export const ARCADE_CATEGORIES: { id: string; title: string; kinds: MiniKind[] }[] = ARCADE_GROUPS.map((g) => ({
  id: ARCADE_GROUP_IDS[g.title] ?? g.title.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
  title: g.title,
  kinds: g.kinds,
}));

/**
 * Sortierung der Arcade-Übersicht (Handy-Lobby + Laptop-Auswahl, jedes Gerät merkt sich seine Wahl):
 * `getestet` (Standard) = Spiele mit Feedback von Marlon oben, der Rest darunter (je A–Z); `az` = alle alphabetisch;
 * `kategorie` = klassisch nach `ARCADE_GROUPS`. Welche Spiele getestet sind, schickt der Server (`GameMeta.reviewed`).
 */
export type ArcadeSort = 'getestet' | 'az' | 'kategorie';
export const ARCADE_SORTS: { id: ArcadeSort; label: string }[] = [
  { id: 'getestet', label: 'Getestet zuerst' },
  { id: 'az', label: 'A–Z' },
  { id: 'kategorie', label: 'Kategorien' },
];
/** localStorage-Schlüssel für die gemerkte Sortierung (pro Gerät) */
export const ARCADE_SORT_KEY = 'lanabfahrt.arcadeSort';
export const arcadeSortOf = (v: unknown): ArcadeSort => (v === 'az' || v === 'kategorie' ? v : 'getestet');

/** Jedes Arcade-Spiel genau einmal (in Kategorie-Reihenfolge) */
export const ARCADE_KINDS: MiniKind[] = [...new Set(ARCADE_GROUPS.flatMap((g) => g.kinds))];

const byTitle = (a: MiniKind, b: MiniKind) => MINI_INFO[a].title.localeCompare(MINI_INFO[b].title, 'de');

/**
 * Abschnitte der Arcade-Übersicht für eine Sortierung (leere Abschnitte fallen weg). Favoriten (☆ am Gerät gemerkt,
 * `client/favorites.ts`) stehen in jeder Sortierung ganz oben – und tauchen darunter nicht noch einmal auf.
 */
export function arcadeSections(
  sort: ArcadeSort,
  reviewed: readonly MiniKind[] = [],
  favorites: readonly MiniKind[] = [],
  /** Nur diese Spiele (Handy-Modus: `HANDY_ALL`) */
  only?: readonly MiniKind[],
): { title: string; kinds: MiniKind[] }[] {
  const pool = only ? ARCADE_KINDS.filter((k) => only.includes(k)) : ARCADE_KINDS;
  const favs = [...pool].filter((k) => favorites.includes(k)).sort(byTitle);
  const rest = (kinds: readonly MiniKind[]) => kinds.filter((k) => !favs.includes(k) && pool.includes(k));
  const all = rest(pool).sort(byTitle);
  let sections: { title: string; kinds: MiniKind[] }[];
  if (sort === 'kategorie') sections = ARCADE_GROUPS.map((g) => ({ title: g.title, kinds: rest(g.kinds) }));
  else if (sort === 'az') sections = [{ title: 'A–Z', kinds: all }];
  else {
    const tested = all.filter((k) => reviewed.includes(k));
    const fresh = all.filter((k) => !reviewed.includes(k));
    sections = [
      { title: `✅ Schon getestet (${tested.length})`, kinds: tested },
      { title: `🆕 Noch nicht getestet (${fresh.length})`, kinds: fresh },
    ];
  }
  return [{ title: `⭐ Favoriten (${favs.length})`, kinds: favs }, ...sections].filter((s) => s.kinds.length);
}

/** Turnier: vorgefertigte Playlists (laufen nacheinander, Gesamtwertung mit `arcadePoints`) */
export interface TurnierPlaylist {
  id: string;
  name: string;
  icon: string;
  desc: string;
  kinds: MiniKind[];
}

export const TURNIER_PLAYLISTS: TurnierPlaylist[] = [
  { id: 'sport', name: 'Sportabend', icon: '🏅', desc: 'Zielen, werfen, putten – vier Disziplinen', kinds: ['darts', 'golf', 'bowling', 'boule'] },
  { id: 'arena', name: 'Arena-Cup', icon: '⚔️', desc: 'Vier Arenen, ein Champion', kinds: ['arena', 'sumo', 'bogen', 'smash'] },
  { id: 'kopf', name: 'Kopf & Bauch', icon: '🧠', desc: 'Schätzen, abstimmen, bluffen, funken', kinds: ['schaetz', 'wwe', 'maexchen', 'funk'] },
];

/** Turnier „Eigene“: so viele Spiele darf der VIP wählen */
export const TURNIER_CUSTOM = { MIN: 3, MAX: 6 };

/** Spiele, die in ein eigenes Turnier dürfen (wie die Zufallsauswahl, ohne reine Trinkspiele und Date-Night-Kapitel) */
export const TURNIER_KINDS: MiniKind[] = ARCADE_RANDOM;

/**
 * Handy-Modus (unterwegs ohne TV): Spiele, die ganz auf dem eigenen Handy laufen – Aufgabe, Stand und Auflösung stehen
 * am Handy, niemand muss auf einen Fernseher schauen. Echtzeit-Spiele, deren Welt nur der TV zeigt (Kart, Smash, Arena …),
 * fehlen bewusst. Der Raum schaltet den Modus selbst ein, wenn kein TV verbunden ist (`GameMeta.handy`, `HANDY`).
 * Neues Spiel: hier eintragen, wenn der Handy-Screen ohne TV reicht – mit `handyMode()` (`client/controller/core.ts`)
 * statt „Schau auf den TV“ den Stand am Handy zeigen. `npm run test:handy` prüft Liste und Raum.
 */
export const HANDY_KINDS: MiniKind[] = [
  // Partyklassiker & Trinkspiele
  'wwe', 'nhie', 'bomb', 'hilo', 'kingscup', 'maexchen', 'werbinich', 'stirn', 'sprueche', 'pixel', 'stillepost', 'maler',
  'werwars', 'schaetz', 'funk', 'lexikon', 'auktion', 'geheimcode', 'kartoffel',
  // Geheime Rollen
  'tourist', 'werwolf', 'wolfrunde', 'murder', 'spion',
  // Gemeinsam
  'flieger', 'entschaerfer', 'band', 'rhythm', 'stars',
  // Zielen, Werfen, Reagieren (Sensor oder Wischen, Ziel am Handy)
  'sprint', 'sekt', 'darts', 'bowling', 'boule', 'flunky', 'wpistole', 'angeln', 'drache', 'uboot', 'blitz', 'wrap',
];
/**
 * Handy-Modus, Stufe 2: Spiele, deren Welt sonst nur der TV zeigt. Ohne TV bekommen die Handys dafür den vollen Stand
 * (`PhoneLive.tvMini`) und zeigen die TV-Szene selbst hinter Stick und Knöpfen (`client/controller/miniTv.ts` →
 * `client/host/embed.ts`). Ausnahmen mit eigener Ansicht am Handy stehen in `HANDY_OWN_VIEW`. Nicht dabei: die
 * Balance-Board-Spiele (Messwerte nur vom Laptop) und Guess the Song (Ton kommt vom TV).
 */
export const HANDY_TV_KINDS: MiniKind[] = [
  'kart', 'turm', 'igel', 'smash', 'arena', 'wackel', 'kletter', 'parcours', 'sumo', 'bogen', 'zauber', 'kurve',
  'kopfball', 'kopfkorb', 'autoball', 'golf', 'grill', 'umzug', 'koffer', 'suess', 'tidy', 'fangen', 'geist', 'ttt',
  'verstecken', 'enten', 'sup', 'descent',
];
/** TV-Spiele, die am Handy schon ihre eigene Ansicht zeichnen (Kart: Verfolger-Ansicht) – ohne TV-Bild */
export const HANDY_OWN_VIEW: MiniKind[] = ['kart'];
/**
 * Handy-Spiele (`HANDY_KINDS`, ganz am Handy spielbar), deren TV-Szene trotzdem zeigt, was abgeht – Bahn, Wurf, Rennen,
 * Kartoffel im Kreis …: ohne TV bekommen auch sie das TV-Bild am Handy, hochkant als Band über dem Screen.
 */
export const HANDY_BAND_KINDS: MiniKind[] = ['sprint', 'sekt', 'darts', 'bowling', 'boule', 'flunky', 'wpistole', 'angeln', 'drache', 'kartoffel', 'bomb'];
/** Alles, was im Handy-Modus spielbar ist */
export const HANDY_ALL: MiniKind[] = [...HANDY_KINDS, ...HANDY_TV_KINDS];
export const isHandyKind = (kind: MiniKind) => HANDY_ALL.includes(kind);
/** Braucht dieses Spiel im Handy-Modus das TV-Bild am Handy (voller Stand an die Handys)? */
export const handyTvPicture = (kind: string) =>
  (HANDY_TV_KINDS.includes(kind as MiniKind) && !HANDY_OWN_VIEW.includes(kind as MiniKind)) || HANDY_BAND_KINDS.includes(kind as MiniKind);
/** Im Handy-Modus nur, wenn alle am selben Tisch sitzen (Erzähler, Augen zu) – Kachel mit 🪑 */
export const HANDY_TISCH: MiniKind[] = ['wolfrunde'];
export const HANDY = {
  /** So lange darf der TV weg sein (WLAN-Wackler, Seite neu laden), bevor die Lobby in den Handy-Modus schaltet */
  GRACE_MS: 8000,
};
/** `HANDY_MODUS=1|an` erzwingt den Handy-Modus, `0|aus` schaltet ihn ab, sonst automatisch (null) */
export function handyForced(raw: string | undefined): boolean | null {
  const v = raw?.trim().toLowerCase();
  if (v === '1' || v === 'an' || v === 'on' || v === 'true' || v === 'immer') return true;
  if (v === '0' || v === 'aus' || v === 'off' || v === 'false' || v === 'nie') return false;
  return null;
}
