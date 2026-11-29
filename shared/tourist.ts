/**
 * „Wer ist der Tourist?“ (Vorbild: Spyfall) – Orte, Rollen und Zeiten.
 * Die Ortsliste ist öffentlich (alle Handys zeigen sie zum Abhaken),
 * welcher Ort gerade gespielt wird, weiß nur der Server.
 */

/**
 * Zeiten. Die Rundenzeit (tourRoundMs) ist Spielzeit – läuft sie ab, hat der Tourist überlebt – und bleibt.
 * Abstimmungen haben kein Limit mehr (`null`, vorher 30 s): Sie enden, wenn alle gestimmt haben, oder per VIP.
 * Info-Screens sind länger (vorher Intro 7 s, Auflösung 12 s) und überspringbar.
 */
export const TOUR = {
  INTRO_MS: 12000,
  VOTE_MS: null as number | null,
  VOTE_RESULT_MS: 6000,
  REVEAL_MS: 20000,
  MAX_ROUNDS: 4,
  /** Ab so vielen Spielern gibt es zwei Touristen (die sich gegenseitig nicht kennen) */
  TWO_TOURISTS_FROM: 9,
  /** Punkte */
  GUESS_POINTS: 4,
  SURVIVE_POINTS: 2,
  CATCH_POINTS: 1,
  ACCUSER_POINTS: 2,
};

/** Rundenzeit: 6 Minuten bei 4 Spielern, +15 s pro weiterem Spieler, höchstens 8 Minuten */
export const tourRoundMs = (players: number) => Math.max(360000, Math.min(480000, 360000 + (players - 4) * 15000));

/**
 * Orte – alphabetisch, damit man sie am Handy schnell findet. Gut gemischt: Alltag (Kino, Zahnarzt, Büro …)
 * und Reise (Flughafen, Hotel, Hütte …); Strand/Meer nur noch vereinzelt.
 */
export const TOUR_LOCATIONS: { name: string; roles: string[] }[] = [
  { name: 'Waschsalon', roles: ['Student mit Wäscheberg', 'Rentnerin, die der Trommel zuschaut', 'Besitzer mit Kleingeld-Schürze', 'Jemand, der eine Socke sucht', 'Pärchen beim ersten Date', 'Wartender mit Kreuzworträtsel', 'Waschmaschine im Schleudergang'] },
  { name: 'Ballermann-Bude', roles: ['Schlagersänger', 'Kellner mit Sangria-Eimer', 'Kegelclub-Präsident', 'Türsteher', 'Junggesellin mit Krone', 'Polizistin', 'Strohhalm-Verkäufer'] },
  { name: 'Baumarkt', roles: ['Fachverkäufer in Latzhose', 'Heimwerker-Papa', 'Paar, das Wandfarben aussucht', 'Kunde mit einer Schraube in der Hand', 'Gabelstaplerfahrerin', 'Opa, der alles besser weiß', 'Grill-Vorführer am Eingang'] },
  { name: 'Bürgeramt', roles: ['Sachbearbeiterin', 'Wartender mit Nummer 437', 'Kunde ohne Termin', 'Wachmann am Eingang', 'Mann mit falschem Formular', 'Student, der sich ummeldet', 'Kaputter Nummern-Automat'] },
  { name: 'Campingplatz', roles: ['Platzwart', 'Camper mit Gartenzwerg', 'Grillmeister', 'Holländer mit Wohnwagen', 'Mücke', 'Pfadfinderin', 'Nachbar mit Kofferradio'] },
  { name: 'Disco', roles: ['DJ', 'Türsteherin', 'Tanzende Tante', 'Barkeeper', 'Schüchterner Typ an der Wand', 'Garderobenfrau', 'Schaumparty-Animateur'] },
  { name: 'Eisdiele', roles: ['Eisverkäufer', 'Kind mit drei Kugeln', 'Wespe', 'Kellnerin', 'Spaghetti-Eis-Fan', 'Rentnerin mit Eiskaffee', 'Hund unter dem Tisch'] },
  { name: 'Festival', roles: ['Headlinerin', 'Ordner', 'Dixi-Klo-Reiniger', 'Crowdsurferin', 'Bierverkäufer', 'Verlorener Kumpel', 'Glitzer-Fee'] },
  { name: 'Fischmarkt', roles: ['Aal-Verkäufer', 'Marktschreierin', 'Möwe', 'Frühaufsteher mit Kater', 'Koch auf Einkaufstour', 'Hafenkatze', 'Fischbrötchen-Fan', 'Hafenarbeiter'] },
  { name: 'Fitnessstudio', roles: ['Trainer mit Proteinshake', 'Muskelprotz vor dem Spiegel', 'Neujahrsvorsatz-Sportlerin', 'Stöhnender Gewichtheber', 'Zumba-Kursleiterin', 'Typ, der alle Geräte blockiert', 'Läuferin, die Serien schaut'] },
  { name: 'Flughafen-Gate', roles: ['Pilotin', 'Vater mit Drillingen', 'Gate-Mitarbeiter', 'Vielflieger mit Nackenkissen', 'Junggeselle im Partyshirt', 'Reinigungskraft', 'Passagierin, die ein Upgrade will'] },
  { name: 'Freizeitpark', roles: ['Achterbahn-Mitarbeiter', 'Maskottchen im Kostüm', 'Kind, das zu klein ist', 'Zuckerwatte-Verkäuferin', 'Gruselhaus-Erschrecker', 'Erschöpfter Vater', 'Fotografin am Looping'] },
  { name: 'Friseursalon', roles: ['Friseurin', 'Azubi am Waschbecken', 'Kunde mit Promi-Foto', 'Frau unter der Trockenhaube', 'Kind auf dem Kissenstapel', 'Mann, der nur „Spitzen“ will', 'Salon-Hund'] },
  { name: 'Fußballstadion', roles: ['Schiedsrichterin', 'Stürmer', 'Vorsänger in der Kurve', 'Bratwurst-Verkäufer', 'Ordnerin', 'Vereins-Maskottchen', 'Fan mit bemaltem Gesicht', 'Trainer am Spielfeldrand'] },
  { name: 'Gipfelkreuz', roles: ['Bergführerin', 'Wanderer in Flip-Flops', 'Gämse', 'Gipfel-Fotograf', 'Schnaufender Onkel', 'Hüttenwirtin', 'Gleitschirmflieger'] },
  { name: 'Großraumbüro', roles: ['Chefin', 'Praktikant', 'IT-Support', 'Kollegin am Kaffeeautomaten', 'Dauertelefonierer', 'Kollege mit Fisch in der Mikrowelle', 'Vertrocknete Büropflanze'] },
  { name: 'Hochzeit', roles: ['Braut', 'Bräutigam', 'Trauzeuge mit zu langer Rede', 'Tante, die die ganze Zeit weint', 'Hochzeitsfotografin', 'Blumenkind', 'Ex des Bräutigams', 'Standesbeamtin'] },
  { name: 'Hostel-Schlafsaal', roles: ['Rezeptionist', 'Schnarcher', 'Backpackerin aus Australien', 'Partygänger um 5 Uhr', 'Gitarrenspieler', 'Langschläferin', 'Sockenwäscher'] },
  { name: 'Hotelbuffet', roles: ['Koch am Omelett-Stand', 'Kind mit fünf Puddings', 'Kellner', 'Rentner mit Tupperdose', 'Hotelmanagerin', 'Wespe', 'Gast im Bademantel'] },
  { name: 'Hotelrezeption', roles: ['Rezeptionist', 'Gast mit Beschwerde', 'Kofferträger', 'Hochzeitspaar', 'Zimmermädchen', 'Gast ohne Buchung', 'Hotelkatze'] },
  { name: 'Karaoke-Bar', roles: ['Mikro-Besetzer', 'Barkeeperin', 'Schiefsänger', 'Fan in der ersten Reihe', 'Technikerin', 'Schüchterne Kollegin', 'Elvis-Imitator'] },
  { name: 'Kindergeburtstag', roles: ['Geburtstagskind', 'Mama mit Torte', 'Zauberer mit missglückten Tricks', 'Kind, das beim Topfschlagen schummelt', 'Onkel mit Kamera', 'Hüpfburg-Aufpasserin', 'Hund, der den Kuchen klaut'] },
  { name: 'Kino', roles: ['Kartenabreißerin', 'Popcorn-Verkäufer', 'Filmvorführer', 'Pärchen in der letzten Reihe', 'Nachzüglerin mit Nachos', 'Zuschauer, der alles kommentiert', 'Kind mit 3D-Brille'] },
  { name: 'Klassenzimmer', roles: ['Lehrerin', 'Klassenclown', 'Streberin in der ersten Reihe', 'Schüler, der abschreibt', 'Hausmeister', 'Direktor', 'Neue Referendarin', 'Klassen-Hamster'] },
  { name: 'Kofferband', roles: ['Gepäckarbeiter', 'Passagier ohne Koffer', 'Spürhund', 'Zollbeamtin', 'Mann mit pinkem Koffer', 'Kind auf dem Band', 'Fundbüro-Mitarbeiterin'] },
  { name: 'Krankenhaus', roles: ['Notärztin', 'Pfleger in der Nachtschicht', 'Patient im hinten offenen Hemd', 'Besuch mit Weintrauben', 'Chefarzt bei der Visite', 'Hypochonder', 'Klinikclown'] },
  { name: 'Kreuzfahrtschiff', roles: ['Kapitän', 'Entertainer im Glitzeranzug', 'Seekranker Passagier', 'Buffet-Stürmerin', 'Zimmermädchen', 'Rentnerpaar beim Tanztee', 'Schiffsärztin', 'Blinder Passagier'] },
  { name: 'Minigolfplatz', roles: ['Platzwart', 'Ehrgeiziger Opa', 'Kind, das schummelt', 'Pärchen beim ersten Date', 'Kiosk-Verkäuferin', 'Ente im Teich', 'Ball, der ins Wasser fiel'] },
  { name: 'Reisebus', roles: ['Busfahrer', 'Reiseleiterin mit Mikrofon', 'Reisekrankes Kind', 'Rentner mit Thermoskanne', 'Schläfer in der letzten Reihe', 'Kegelschwester', 'Mitsing-Animateur'] },
  { name: 'Safari-Jeep', roles: ['Ranger', 'Löwe', 'Fotograf mit Riesenobjektiv', 'Ängstliche Urlauberin', 'Fahrerin', 'Giraffe', 'Affe, der Sonnenbrillen klaut'] },
  { name: 'Skihütte', roles: ['Hüttenwirt', 'Après-Ski-DJ', 'Skilehrerin', 'Gestürzter Anfänger', 'Kellnerin mit Jagertee', 'Snowboarder', 'Bernhardiner'] },
  { name: 'Souvenirladen', roles: ['Ladenbesitzerin', 'Kind, das alles anfasst', 'Postkarten-Sammler', 'Schnapsglas-Fan', 'Taschendieb', 'Ehemann, der draußen wartet', 'Magnet-Sammlerin'] },
  { name: 'Strandbar', roles: ['Barkeeper', 'Betrunkener Animateur', 'Möwe', 'Rentnerin mit Sonnenhut', 'DJ mit Ukulele', 'Cocktail-Kellnerin', 'Influencerin mit Selfie-Stick', 'Rettungsschwimmer in der Pause'] },
  { name: 'Supermarkt', roles: ['Kassiererin', 'Regaleinräumer', 'Filialleiterin', 'Kind in der Quengelzone', 'Rentner mit Pfandflaschen', 'Frau an der Käsetheke', 'Probierhäppchen-Jäger', 'Einkaufswagen mit wackligem Rad'] },
  { name: 'Tierarztpraxis', roles: ['Tierärztin', 'Arzthelfer', 'Dackel mit Bauchweh', 'Katze in der Transportbox', 'Nervöses Herrchen', 'Kind mit Hamster', 'Papagei, der flucht'] },
  { name: 'Weinprobe', roles: ['Winzer', 'Sommelière', 'Gast, der nur Saft trinkt', 'Weinkenner mit Monokel', 'Kellnerin', 'Weinbergschnecke', 'Busfahrer der Gruppe'] },
  { name: 'Wellness-Spa', roles: ['Masseur', 'Gast mit Gurkenmaske', 'Saunameister', 'Bademantel-Dieb', 'Yoga-Lehrerin', 'Gestresste Managerin', 'Rezeptionistin'] },
  { name: 'Zahnarztpraxis', roles: ['Zahnärztin', 'Helfer mit Absauger', 'Patient mit dicker Backe', 'Kind, das den Mund nicht aufmacht', 'Angsthase im Wartezimmer', 'Mann, der nie Zahnseide benutzt', 'Zahnfee'] },
];

/** Überschrift der Auflösung (TV + Handy) */
export function tourOutcomeText(r: import('./types').TourState['reveal'], nameOf: (id: string | null) => string): string {
  if (!r) return '';
  const tw = r.touristen.length > 1 ? 'die Touristen sind' : 'der Tourist ist';
  switch (r.outcome) {
    case 'guess-right':
      return `${nameOf(r.guesser)} hat den Ort erraten!`;
    case 'guess-wrong':
      return `${nameOf(r.guesser)} tippt auf „${r.guess}“ – falsch!`;
    case 'caught':
      return `Erwischt! ${nameOf(r.accused)} ist der Tourist!`;
    case 'wrong-accuse':
      return `Falscher Verdacht! ${nameOf(r.accused)} war einheimisch.`;
    case 'timeout':
      return `Zeit um – ${tw} durchgekommen!`;
  }
}
