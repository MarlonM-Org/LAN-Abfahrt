/**
 * Wer bin ich? – Figuren, Welten und Tipp-Kategorien (gemeinsam für Server, TV und Handy).
 *
 * Jeder Mitspieler bekommt eine Figur, die alle anderen sehen – nur er selbst nicht. Wer dran ist, stellt Ja/Nein-Fragen,
 * bis er seine Figur errät. Alle Figuren einer Runde haben eine Gemeinsamkeit (die Tipp-Kategorie, z. B. „Alle sind
 * Omas.“) und dürfen aus verschiedenen Welten kommen.
 *
 * Daten: `WB_UNIVERSES` (Welten mit Gruppe und Standard an/aus), `WB_CATS` (Tipp-Kategorien mit Satz „Beide …“ –
 * ab drei Spielern wird daraus „Alle …“), `WB_CHARS` aus der Rohliste `Welt|Name|Notiz|Kategorien`. Neue Figur = eine
 * Zeile; neue Kategorie = Eintrag in `WB_CATS` (der Test prüft, dass jede Kategorie einer Figur bekannt ist).
 * Die Figuren-IDs (`welt:Name`) gehen über das Netz – Namen also nicht nachträglich umbenennen, nur neue anlegen.
 *
 * Geheim ist nur, wer welche Figur hat: der öffentliche Stand (`WbState`, auch am TV) enthält nur aufgedeckte Figuren
 * (erraten, aufgelöst bzw. am Ende alle); jeder Spieler bekommt per `privateFor()` die Figuren der ANDEREN (`WbPrivate`).
 */

export interface WbGroup {
  id: string;
  name: string;
}

export interface WbUniverse {
  id: string;
  name: string;
  /** Gruppe für die Auswahl (Filme, Serien, …) */
  group: string;
  /** In der Standardauswahl an */
  on: boolean;
}

export interface WbCat {
  id: string;
  /** Tipp-Satz für zwei Spieler („Beide …“) */
  text: string;
  /** Kurzname für Auswahl-Chips */
  short: string;
  group: string;
}

export interface WbChar {
  /** `welt:Name` */
  id: string;
  u: string;
  name: string;
  note: string;
  tags: string[];
}

export const WB_UNI_GROUPS: WbGroup[] = [
  { id: 'film', name: 'Filme' },
  { id: 'anim', name: 'Animationsfilme' },
  { id: 'serie', name: 'Serien' },
  { id: 'cartoon', name: 'Cartoons & Games' },
  { id: 'kindheit', name: 'Kindheit' },
  { id: 'netz', name: 'Internet' },
];

/** Welten – `on`: Standardauswahl (die großen Filmwelten und ein bisschen Cartoon) */
export const WB_UNIVERSES: WbUniverse[] = [
  { id: 'hdr', name: 'Herr der Ringe', group: 'film', on: true },
  { id: 'hp', name: 'Harry Potter', group: 'film', on: true },
  { id: 'sw', name: 'Star Wars', group: 'film', on: true },
  { id: 'mv', name: 'Marvel', group: 'film', on: true },
  { id: 'fk', name: 'Fluch der Karibik', group: 'film', on: true },
  { id: 'pa', name: 'Panem', group: 'film', on: true },
  { id: 'di', name: 'Disney & Pixar', group: 'anim', on: true },
  { id: 'sh', name: 'Shrek', group: 'anim', on: true },
  { id: 'mi', name: 'Ich – Einfach unverbesserlich', group: 'anim', on: true },
  { id: 'ia', name: 'Ice Age', group: 'anim', on: true },
  { id: 'kp', name: 'Kung Fu Panda', group: 'anim', on: false },
  { id: 'ma', name: 'Madagascar', group: 'anim', on: false },
  { id: 'fr', name: 'Friends', group: 'serie', on: false },
  { id: 'got', name: 'Game of Thrones', group: 'serie', on: false },
  { id: 'st', name: 'Stranger Things', group: 'serie', on: false },
  { id: 'bbt', name: 'The Big Bang Theory', group: 'serie', on: false },
  { id: 'sb', name: 'SpongeBob', group: 'cartoon', on: true },
  { id: 'si', name: 'Die Simpsons', group: 'cartoon', on: true },
  { id: 'lt', name: 'Looney Tunes', group: 'cartoon', on: false },
  { id: 'sd', name: 'Scooby-Doo', group: 'cartoon', on: false },
  { id: 'po', name: 'Pokémon', group: 'cartoon', on: false },
  { id: 'nt', name: 'Super Mario & Co.', group: 'cartoon', on: false },
  { id: 'sm', name: 'Sandmännchen', group: 'kindheit', on: false },
  { id: 'pi', name: 'Pippi Langstrumpf', group: 'kindheit', on: false },
  { id: 'ss', name: 'Sesamstraße', group: 'kindheit', on: false },
  { id: 'bm', name: 'Biene Maja', group: 'kindheit', on: false },
  { id: 'as', name: 'Asterix & Obelix', group: 'kindheit', on: false },
  { id: 'bb', name: 'Bibi & Benjamin', group: 'kindheit', on: false },
  { id: 'mg', name: 'Märchen', group: 'kindheit', on: false },
  { id: 'vi', name: 'Vines', group: 'netz', on: false },
  { id: 'me', name: 'Memes', group: 'netz', on: false },
];

export const WB_CAT_GROUPS: WbGroup[] = [
  { id: 'leute', name: 'Leute & Berufe' },
  { id: 'aussehen', name: 'Aussehen' },
  { id: 'typ', name: 'Eigenarten' },
  { id: 'tiere', name: 'Tiere' },
  { id: 'fantasy', name: 'Fantastisch' },
  { id: 'kram', name: 'Kram' },
];

/** Tipp-Kategorien, nach Gruppen sortiert */
export const WB_CATS: WbCat[] = [
  { id: 'oma', text: 'Beide sind Omas.', short: 'Omas', group: 'leute' },
  { id: 'opa', text: 'Beide sind alte Männer.', short: 'Alte Männer', group: 'leute' },
  { id: 'kind', text: 'Beide sind Kinder.', short: 'Kinder', group: 'leute' },
  { id: 'waise', text: 'Beide wachsen ohne ihre Eltern auf.', short: 'Ohne Eltern', group: 'leute' },
  { id: 'zwilling', text: 'Beide haben einen Zwilling.', short: 'Zwillinge', group: 'leute' },
  { id: 'koenig', text: 'Beide sind Könige.', short: 'Könige', group: 'leute' },
  { id: 'koenigin', text: 'Beide sind Königinnen.', short: 'Königinnen', group: 'leute' },
  { id: 'prinzessin', text: 'Beide sind Prinzessinnen.', short: 'Prinzessinnen', group: 'leute' },
  { id: 'lehrer', text: 'Beide bringen anderen etwas bei.', short: 'Lehrer', group: 'leute' },
  { id: 'arzt', text: 'Beide kümmern sich um Kranke.', short: 'Heiler', group: 'leute' },
  { id: 'polizei', text: 'Beide sorgen für Recht und Ordnung.', short: 'Recht & Ordnung', group: 'leute' },
  { id: 'buero', text: 'Beide haben einen Bürojob.', short: 'Bürojob', group: 'leute' },
  { id: 'gastro', text: 'Beide arbeiten mit Essen – Restaurant, Café oder Bäckerei.', short: 'Gastro', group: 'leute' },
  { id: 'tv', text: 'Beide sind Fernsehstars.', short: 'Fernsehstars', group: 'leute' },
  { id: 'mode', text: 'Beide haben was mit Mode zu tun.', short: 'Mode', group: 'leute' },
  { id: 'diener', text: 'Beide stehen im Dienst von jemandem.', short: 'Diener', group: 'leute' },
  { id: 'pirat', text: 'Beide sind Piraten oder Seebären.', short: 'Piraten', group: 'leute' },
  { id: 'kriegerin', text: 'Beide sind Kämpferinnen.', short: 'Kämpferinnen', group: 'leute' },
  { id: 'pilot', text: 'Beide fliegen Flugzeuge oder Raumschiffe.', short: 'Piloten', group: 'leute' },
  { id: 'erfinder', text: 'Beide tüfteln und erfinden.', short: 'Erfinder', group: 'leute' },
  { id: 'genie', text: 'Beide sind echte Genies.', short: 'Genies', group: 'leute' },
  { id: 'reich', text: 'Beide sind steinreich.', short: 'Steinreich', group: 'leute' },
  { id: 'bart', text: 'Beide sind Männer mit Bart.', short: 'Bart', group: 'aussehen' },
  { id: 'glatze', text: 'Beide haben eine Glatze.', short: 'Glatze', group: 'aussehen' },
  { id: 'haarig', text: 'Beide sind ziemlich haarig.', short: 'Haarig', group: 'aussehen' },
  { id: 'rot', text: 'Beide haben rote Haare.', short: 'Rote Haare', group: 'aussehen' },
  { id: 'blond', text: 'Beide sind blond.', short: 'Blond', group: 'aussehen' },
  { id: 'bunthaar', text: 'Beide haben knallbunte Haare.', short: 'Bunte Haare', group: 'aussehen' },
  { id: 'brille', text: 'Beide tragen Brille.', short: 'Brille', group: 'aussehen' },
  { id: 'hut', text: 'Beide tragen einen auffälligen Hut.', short: 'Hut', group: 'aussehen' },
  { id: 'maske', text: 'Beide tragen eine Maske oder einen Helm.', short: 'Maske & Helm', group: 'aussehen' },
  { id: 'einauge', text: 'Beide haben nur ein Auge – oder eine Augenklappe.', short: 'Ein Auge', group: 'aussehen' },
  { id: 'klein', text: 'Beide sind ziemlich klein.', short: 'Klein', group: 'aussehen' },
  { id: 'nackt', text: 'Beide laufen (fast) nackt herum.', short: '(Fast) nackt', group: 'aussehen' },
  { id: 'gruen', text: 'Beide sind grün – oder tragen Grün.', short: 'Grün', group: 'aussehen' },
  { id: 'blau', text: 'Beide sind blau – zumindest teilweise.', short: 'Blau', group: 'aussehen' },
  { id: 'rosa', text: 'Beide sind rosa oder lieben Rosa.', short: 'Rosa', group: 'aussehen' },
  { id: 'gelb', text: 'Beide sind gelb oder tragen Gelb.', short: 'Gelb', group: 'aussehen' },
  { id: 'boese', text: 'Beide sind Bösewichte.', short: 'Bösewichte', group: 'typ' },
  { id: 'dieb', text: 'Beide klauen gern.', short: 'Diebe', group: 'typ' },
  { id: 'witz', text: 'Beide sind die Witzbolde ihrer Truppe.', short: 'Witzbolde', group: 'typ' },
  { id: 'lachen', text: 'Beide haben ein unverwechselbares Lachen.', short: 'Lachen', group: 'typ' },
  { id: 'eitel', text: 'Beide sind ziemlich eitel.', short: 'Eitel', group: 'typ' },
  { id: 'verliebt', text: 'Beide sind unglücklich verliebt.', short: 'Unglücklich verliebt', group: 'typ' },
  { id: 'essen', text: 'Beide essen für ihr Leben gern.', short: 'Verfressen', group: 'typ' },
  { id: 'lesen', text: 'Beide haben die Nase ständig im Buch.', short: 'Leseratten', group: 'typ' },
  { id: 'stark', text: 'Beide sind bärenstark.', short: 'Bärenstark', group: 'typ' },
  { id: 'affe', text: 'Beide sind Affen.', short: 'Affen', group: 'tiere' },
  { id: 'hund', text: 'Beide sind Hunde.', short: 'Hunde', group: 'tiere' },
  { id: 'katze', text: 'Beide sind Katzen.', short: 'Katzen', group: 'tiere' },
  { id: 'loewe', text: 'Beide sind Löwen.', short: 'Löwen', group: 'tiere' },
  { id: 'vogel', text: 'Beide sind Vögel.', short: 'Vögel', group: 'tiere' },
  { id: 'pferd', text: 'Beide sind Pferde.', short: 'Pferde', group: 'tiere' },
  { id: 'fuchs', text: 'Beide sind Füchse – oder heißen zumindest so.', short: 'Füchse', group: 'tiere' },
  { id: 'hase', text: 'Beide sind Hasen oder Kaninchen.', short: 'Hasen', group: 'tiere' },
  { id: 'maus', text: 'Beide sind Mäuse oder Ratten.', short: 'Mäuse & Ratten', group: 'tiere' },
  { id: 'schwein', text: 'Beide sind Schweine.', short: 'Schweine', group: 'tiere' },
  { id: 'baer', text: 'Beide sind Bären.', short: 'Bären', group: 'tiere' },
  { id: 'elefant', text: 'Beide sind Elefanten oder Mammuts.', short: 'Elefanten', group: 'tiere' },
  { id: 'hoernchen', text: 'Beide sind Hörnchen.', short: 'Hörnchen', group: 'tiere' },
  { id: 'schlange', text: 'Beide sind Schlangen.', short: 'Schlangen', group: 'tiere' },
  { id: 'drache', text: 'Beide sind Drachen.', short: 'Drachen', group: 'tiere' },
  { id: 'spinne', text: 'Beide sind Spinnen.', short: 'Spinnen', group: 'tiere' },
  { id: 'haustier', text: 'Beide sind Haustiere.', short: 'Haustiere', group: 'tiere' },
  { id: 'wasser', text: 'Beide leben unter Wasser.', short: 'Unter Wasser', group: 'tiere' },
  { id: 'zauber', text: 'Beide können zaubern.', short: 'Zaubern', group: 'fantasy' },
  { id: 'superkraft', text: 'Beide haben Superkräfte.', short: 'Superkräfte', group: 'fantasy' },
  { id: 'fliegen', text: 'Beide können fliegen.', short: 'Fliegen', group: 'fantasy' },
  { id: 'verwandeln', text: 'Beide verwandeln sich – in ein Tier oder etwas ganz anderes.', short: 'Verwandlung', group: 'fantasy' },
  { id: 'geist', text: 'Beide sind Geister.', short: 'Geister', group: 'fantasy' },
  { id: 'elf', text: 'Beide sind Elben oder Elfen.', short: 'Elben & Elfen', group: 'fantasy' },
  { id: 'fabel', text: 'Beide sind kleine Fabelwesen.', short: 'Fabelwesen', group: 'fantasy' },
  { id: 'alien', text: 'Beide sind Außerirdische.', short: 'Aliens', group: 'fantasy' },
  { id: 'roboter', text: 'Beide sind Roboter oder Computer.', short: 'Roboter', group: 'fantasy' },
  { id: 'baum', text: 'Beide sind Bäume.', short: 'Bäume', group: 'fantasy' },
  { id: 'spielzeug', text: 'Beide sind Spielzeuge oder Kuscheltiere.', short: 'Spielzeug', group: 'fantasy' },
  { id: 'gegenstand', text: 'Beide sind eigentlich Gegenstände.', short: 'Gegenstände', group: 'fantasy' },
  { id: 'schwert', text: 'Beide kämpfen mit dem Schwert – oder dem Lichtschwert.', short: 'Schwert', group: 'kram' },
  { id: 'bogen', text: 'Beide schießen mit Pfeil und Bogen.', short: 'Pfeil & Bogen', group: 'kram' },
  { id: 'dreizack', text: 'Beide haben einen Dreizack.', short: 'Dreizack', group: 'kram' },
  { id: 'musik', text: 'Beide machen Musik.', short: 'Musik', group: 'kram' },
  { id: 'schuhe', text: 'Beide sind für Schuhe oder Socken bekannt.', short: 'Schuhe & Socken', group: 'kram' },
  { id: 'auto', text: 'Beide haben was mit Autofahren zu tun.', short: 'Autofahren', group: 'kram' },
  { id: 'rose', text: 'Beide haben was mit einer Rose zu tun.', short: 'Rose', group: 'kram' },
];

/** Figuren: `Welt|Name|Notiz|Kategorien` (eine pro Zeile) */
const WB_RAW = `
hdr|Frodo|Der Hobbit, der den Ring trägt|klein waise
hdr|Samweis Gamdschie|Frodos treuer Gärtner|klein diener
hdr|Merry|Hobbit, Pippins bester Kumpel|klein witz
hdr|Pippin|Der verfressene Hobbit, singt für Denethor|klein witz essen musik
hdr|Bilbo Beutlin|Frodos Onkel, der Meisterdieb|klein dieb opa
hdr|Gandalf|Der Zauberer mit Hut und Stab|bart zauber hut opa
hdr|Saruman|Der weiße Zauberer, der zum Verräter wird|bart zauber boese opa
hdr|Aragorn|Waldläufer, später König von Gondor|koenig bart schwert
hdr|Legolas|Der Elb mit Pfeil und Bogen|elf bogen blond
hdr|Gimli|Der Zwerg mit der Axt|bart klein
hdr|Gollum|„Mein Schatz!“|nackt klein
hdr|Galadriel|Die Herrin von Lothlórien|elf zauber blond
hdr|Arwen|Elronds Tochter, heiratet Aragorn|elf koenigin
hdr|Elrond|Der Herr von Bruchtal|elf
hdr|Boromir|Der Mensch aus Gondor, der den Ring will|bart schwert
hdr|Éowyn|„Ich bin kein Mann!“ – Schildmaid aus Rohan|blond verliebt kriegerin schwert
hdr|Théoden|Der König von Rohan|koenig bart opa
hdr|Baumbart|Der uralte Ent|baum bart stark
hdr|Sauron|Das große, flammende Auge|boese
hdr|Hexenkönig von Angmar|Der Anführer der Nazgûl|koenig boese
hdr|König der Toten|Herrscher der Geisterarmee|koenig geist
hdr|Kankra|Die Riesenspinne in der Höhle|spinne
hdr|Schattenfell|Gandalfs weißes Pferd|pferd
hdr|Der Riesenadler|Rettet Frodo und Sam vom Schicksalsberg|vogel
hp|Harry Potter|Der Junge, der überlebte|brille waise zauber fliegen
hp|Hermine Granger|Die Klügste in Gryffindor|zauber lesen genie
hp|Ron Weasley|Harrys bester Freund|rot essen auto
hp|Ginny Weasley|Rons kleine Schwester|rot
hp|Fred Weasley|Einer der Weasley-Zwillinge|rot zwilling witz
hp|George Weasley|Der andere Weasley-Zwilling|rot zwilling witz
hp|Molly Weasley|Die Mutter der Weasleys|rot
hp|Arthur Weasley|Weasley-Vater, liebt Muggel-Kram|rot buero
hp|Albus Dumbledore|Der Schulleiter von Hogwarts|bart zauber brille opa lehrer
hp|Severus Snape|Lehrer für Zaubertränke|lehrer verliebt zauber
hp|Minerva McGonagall|Verwandlungslehrerin, wird zur Katze|lehrer verwandeln hut zauber
hp|Rubeus Hagrid|Der Wildhüter von Hogwarts|bart stark lehrer haarig
hp|Lord Voldemort|Der, dessen Name nicht genannt werden darf|boese waise zauber
hp|Draco Malfoy|Harrys Erzfeind aus Slytherin|blond
hp|Lucius Malfoy|Dracos Vater, Todesser|blond boese reich
hp|Luna Lovegood|Die verträumte Ravenclaw|blond
hp|Dobby|Der freie Hauself – dank einer Socke|elf diener schuhe klein fabel
hp|Kreacher|Der griesgrämige Hauself der Blacks|elf diener
hp|Hedwig|Harrys Schneeeule|vogel haustier
hp|Fawkes|Dumbledores Phönix|vogel
hp|Sirius Black|Harrys Pate, wird zum Hund|verwandeln bart
hp|Remus Lupin|Lehrer und Werwolf|lehrer verwandeln bart
hp|Peter Pettigrew|Wurmschwanz – lebt jahrelang als Ratte|verwandeln boese
hp|Dolores Umbridge|Die Lehrerin in Rosa – „Hem, hem.“|boese rosa lehrer
hp|Bellatrix Lestrange|Voldemorts irre Anhängerin|boese lachen
hp|Gilderoy Lockhart|Der eitle Bestseller-Autor und Lehrer|eitel lehrer blond
hp|Sybill Trelawney|Lehrerin für Wahrsagen|brille lehrer
hp|Augusta Longbottom|Nevilles Oma mit dem Geier-Hut|oma hut
hp|Fast Kopfloser Nick|Der Hausgeist von Gryffindor|geist
hp|Maulende Myrte|Das Geistermädchen im Mädchenklo|geist brille
hp|Peeves|Der Poltergeist von Hogwarts|geist
hp|Mrs. Norris|Filchs Katze|katze haustier
hp|Krummbein|Hermines Kater|katze haustier
hp|Fluffy|Der dreiköpfige Hund|hund
hp|Fang|Hagrids Saurüde|hund haustier
hp|Aragog|Hagrids Riesenspinne|spinne
hp|Nagini|Voldemorts Schlange|schlange
hp|Basilisk|Die Riesenschlange in der Kammer des Schreckens|schlange
hp|Norbert|Hagrids Baby-Drache|drache
hp|Madam Pomfrey|Die Heilerin im Krankenflügel|arzt
hp|Madam Rosmerta|Die Wirtin der Drei Besen|gastro
hp|Dudley Dursley|Harrys verfressener Cousin|essen
hp|Vernon Dursley|Harrys Onkel mit dem Schnauzer|buero bart
hp|Alastor Moody|Mad-Eye, der Auror mit dem magischen Auge|polizei einauge
hp|Nymphadora Tonks|Aurorin mit wechselnder Haarfarbe|polizei bunthaar
hp|Die Peitschende Weide|Der Baum, der zurückschlägt|baum
hp|Der Sprechende Hut|Teilt die Schüler in Häuser ein|gegenstand
hp|Garrick Ollivander|Der Zauberstabmacher|opa
hp|Argus Filch|Der Hausmeister von Hogwarts|diener
hp|Horace Slughorn|Zaubertränke-Lehrer mit Walross-Schnauzer|bart lehrer
sb|SpongeBob Schwammkopf|Burgerbrater in der Krossen Krabbe|wasser gastro gelb lachen auto
sb|Patrick Star|SpongeBobs bester Freund, ein Seestern|wasser rosa essen nackt
sb|Thaddäus Tentakel|Der genervte Kassierer mit der Klarinette|wasser musik gastro
sb|Mr. Krabs|Der geizige Chef der Krossen Krabbe|wasser gastro pirat reich
sb|Sandy|Das Eichhörnchen aus Texas in der Luftkuppel|wasser stark hoernchen erfinder genie
sb|Plankton|Will die Krabbenburger-Formel klauen|wasser boese gruen klein dieb erfinder
sb|Karen|Planktons Computer-Frau|gegenstand roboter
sb|Gary|SpongeBobs Schnecke – „Miau!“|haustier
sb|Mrs. Puff|Die Fahrlehrerin, ein Kugelfisch|wasser lehrer auto
sb|Oma Schwammkopf|SpongeBobs Oma, backt Kekse|oma wasser
sb|König Neptun|Der Herrscher der Meere|koenig bart wasser dreizack
sb|Meerjungfraumann|Der alte Superheld|opa wasser tv
sb|Blaubarschbube|Meerjungfraumanns Partner|wasser tv
sb|Der Fliegende Holländer|Der grüne Geisterpirat|geist pirat gruen bart hut
sb|Patchy der Pirat|Moderator des Fanclubs, mit Papagei Potty|pirat bart hut tv
sb|Larry der Hummer|Der Muskelprotz-Rettungsschwimmer|stark wasser
sb|Squilliam Fancyson|Thaddäus' reicher Erzrivale|eitel wasser reich
fr|Rachel Green|Kellnerin im Central Perk, später Modebranche|gastro mode
fr|Monica Geller|Die ordnungsliebende Köchin|gastro
fr|Phoebe Buffay|Singt „Smelly Cat“|blond musik zwilling
fr|Ursula Buffay|Phoebes Zwillingsschwester|zwilling
fr|Joey Tribbiani|„How you doin'?“ – Schauspieler|essen tv
fr|Chandler Bing|Der Sarkastische mit dem Bürojob|buero witz
fr|Ross Geller|Paläontologe, später Professor|lehrer
fr|Gunther|Der Kellner im Central Perk, heimlich in Rachel verliebt|gastro verliebt blond
fr|Janice|„Oh. My. God.“|lachen
fr|Richard Burke|Monicas Freund, Augenarzt mit Schnauzer|bart arzt
fr|Marcel|Ross' Kapuzineraffe|affe haustier
fr|Der hässliche nackte Typ|Wohnt gegenüber – meistens ohne alles|nackt
fr|Hugsy|Joeys Kuschel-Pinguin|spielzeug
fr|Die Ente|Haustier von Joey und Chandler|vogel haustier
fr|Das Küken|Haustier von Joey und Chandler|vogel haustier
fr|Phoebes Oma|Die Großmutter von Phoebe Buffay|oma
fr|Mike Hannigan|Phoebes Mann, spielt Klavier|musik
fr|Mr. Heckles|Der grantige Nachbar von unten|opa
pa|Katniss Everdeen|Das Mädchen, das in Flammen stand|bogen musik kriegerin
pa|Peeta Mellark|Der Bäckerssohn aus Distrikt 12|blond gastro verliebt
pa|Gale Hawthorne|Katniss' Jagdpartner|bogen
pa|Haymitch Abernathy|Der versoffene Mentor|bart lehrer
pa|Effie Trinket|„Möge das Glück stets mit euch sein!“|rosa eitel bunthaar
pa|Cinna|Katniss' Stylist|mode
pa|Präsident Snow|Der Herrscher von Panem mit der weißen Rose|boese opa bart rose
pa|Primrose Everdeen|Katniss' kleine Schwester|kind blond
pa|Rue|Das Mädchen aus Distrikt 11|kind musik
pa|Finnick Odair|Der Sieger mit dem Dreizack|dreizack
pa|Caesar Flickerman|Der Showmaster mit den bunten Haaren|blau tv bunthaar
pa|Seneca Crane|Der Spielmacher mit dem kunstvollen Bart|bart
pa|Präsidentin Coin|Die Anführerin von Distrikt 13|boese
pa|Mags|Die alte Siegerin aus Distrikt 4|oma
pa|Butterblume|Prims Kater|katze haustier
pa|Fuchsgesicht|Die schlaue Tributin aus Distrikt 5|fuchs
pa|Cato|Der Karriero aus Distrikt 2|blond
pa|Beetee|Der Tüftler aus Distrikt 3|brille erfinder genie
sm|Das Sandmännchen|Mit Spitzbart und Zipfelmütze, streut Schlafsand|bart klein hut zauber
sm|Pittiplatsch|Der kleine Kobold – „Ach du meine Nase!“|klein fabel
sm|Schnatterinchen|Die Ente, Pittis beste Freundin|vogel
sm|Moppi|Der Hund aus Pittis Freundeskreis|hund
sm|Herr Fuchs|Der schlaue Fuchs, immer mit Frau Elster|fuchs
sm|Frau Elster|Die Elster, immer mit Herrn Fuchs|vogel
sm|Kater Mauz|Aus „Mauz und Hoppel“|katze
sm|Hase Hoppel|Aus „Mauz und Hoppel“|hase
sm|Piggeldy|Das kleine Schwein, das alles wissen will|schwein kind
sm|Frederick|Piggeldys großer Bruder – „Nichts leichter als das!“|schwein lehrer
sm|Frau Puppendoktor Pille|Die Ärztin für kranke Puppen|arzt
vi|„Look at all those chickens!“|Das Kind im Auto, das Gänse für Hühner hält|kind
vi|„Road work ahead?“|„Uh, yeah, I sure hope it does.“ – der Typ am Steuer|auto
vi|„I'm in me mum's car“|Das Kind auf dem Rücksitz – „Broom broom!“|kind auto
vi|„This b*tch empty – YEET!“|Das Kind, das die leere Flasche wegschleudert|kind
vi|„Hi, welcome to Chili's!“|Die berühmte Kellnerinnen-Begrüßung|gastro
vi|„Stop! I could have dropped my croissant!“|Der Typ, der beinahe sein Croissant verliert|essen
vi|„Damn, Daniel!“|„Back at it again with the white Vans!“|schuhe
vi|„What are those?!“|Der Typ, der über die Stiefel eines Polizisten lacht|schuhe
pi|Pippi Langstrumpf|Das stärkste Mädchen der Welt|rot stark kind waise schuhe prinzessin
pi|Tommy|Pippis Nachbarsjunge|kind
pi|Annika|Tommys Schwester|kind
pi|Herr Nilsson|Pippis Affe|affe haustier
pi|Kleiner Onkel|Pippis gepunktetes Pferd|pferd haustier
pi|Efraim Langstrumpf|Pippis Papa, König von Taka-Tuka-Land|koenig bart pirat
pi|Kling|Einer der beiden Polizisten|polizei
pi|Klang|Der andere Polizist|polizei
pi|Donner-Karlsson|Einer der beiden Einbrecher|dieb
pi|Blom|Der andere Einbrecher|dieb
di|Simba|Der Löwe, der König wird|koenig loewe
di|Mufasa|Simbas Vater, erscheint in den Wolken|koenig geist loewe
di|Scar|Simbas böser Onkel|boese loewe
di|Timon|Das Erdmännchen – „Hakuna Matata!“|witz
di|Pumbaa|Das verfressene Warzenschwein|essen schwein
di|Rafiki|Der weise Mandrill mit dem Stock|affe opa
di|Zazu|Mufasas Nashornvogel und Berater|vogel diener
di|Ed|Die Hyäne, die nur lacht|lachen
di|Arielle|Die Meerjungfrau, die an Land will|rot prinzessin wasser musik
di|König Triton|Arielles Vater, Herrscher der Meere|koenig bart wasser dreizack
di|Ursula|Die Meerhexe|boese zauber wasser
di|Sebastian|Die Krabbe – „Unter dem Meer“|wasser musik diener
di|Fabius|Arielles Fischfreund|wasser
di|Scuttle|Die Möwe, die eine Gabel für einen Kamm hält|vogel
di|Belle|Die Bücherwurm-Heldin im gelben Kleid|gelb lesen
di|Das Biest|Verflucht – mit der verzauberten Rose|verwandeln stark rose haarig
di|Gaston|Der eitle Muskelprotz|eitel stark verliebt boese
di|Lumière|Der Kerzenleuchter|gegenstand diener
di|Von Unruh|Die Kaminuhr|gegenstand diener
di|Madame Pottine|Die Teekanne|gegenstand diener
di|Maurice|Belles Erfinder-Vater|opa erfinder
di|Aladdin|Der Straßenjunge mit der Wunderlampe|dieb
di|Jasmin|Die Prinzessin von Agrabah|prinzessin
di|Dschinni|Der Geist aus der Lampe|blau zauber bart witz
di|Jafar|Der böse Großwesir|boese bart zauber
di|Iago|Jafars Papagei|vogel
di|Abu|Aladdins Äffchen|affe dieb haustier
di|Der Sultan|Jasmins kleiner, rundlicher Vater|koenig bart opa
di|Der fliegende Teppich|Aladdins Teppich|gegenstand fliegen
di|Mulan|Kämpft verkleidet in der Armee|kriegerin schwert
di|Mushu|Der kleine Drache|drache klein fabel
di|Großmutter Fa|Mulans Oma mit der Glücksgrille|oma
di|Elsa|Die Eiskönigin – „Lass jetzt los!“|koenigin zauber blond waise
di|Anna|Elsas Schwester|prinzessin rot waise
di|Olaf|Der Schneemann, der den Sommer liebt|witz
di|Kristoff|Der Eislieferant mit Rentier Sven|blond waise
di|Hans|Der falsche Prinz|boese
di|Rapunzel|Die mit den langen goldenen Haaren|prinzessin blond waise
di|Flynn Rider|Der Dieb, der in Rapunzels Turm klettert|dieb
di|Pascal|Rapunzels Chamäleon|gruen haustier
di|Maximus|Das Palastpferd|pferd
di|Mutter Gothel|Hält Rapunzel im Turm fest|boese eitel
di|Maui|Der Halbgott – „Gern geschehn!“|stark verwandeln
di|Großmutter Tala|Vaianas Oma|oma
di|Heihei|Das dumme Huhn auf dem Boot|vogel
di|Abuela Alma|Die Oma der Familie Madrigal|oma
di|Mirabel|Die Madrigal ohne Gabe – mit Brille|brille
di|Großmutter Weide|Der sprechende Baum bei Pocahontas|oma baum
di|Schneewittchen|Wohnt bei den sieben Zwergen|prinzessin gelb
di|Die böse Königin|„Spieglein, Spieglein an der Wand …“|koenigin boese eitel zauber
di|Brummbär|Der grummelige der sieben Zwerge|bart klein
di|Cinderella|Verliert ihren Glasschuh|blond schuhe waise diener
di|Die gute Fee|Cinderellas Fee mit dem Zauberstab|zauber
di|Peter Pan|Der Junge, der nie erwachsen wird|fliegen kind
di|Tinker Bell|Die kleine Fee|fliegen klein fabel blond
di|Käpt'n Hook|Der Pirat mit dem Haken|pirat boese hut bart schwert
di|Smee|Hooks Gehilfe|pirat brille klein
di|Dornröschen|Prinzessin Aurora, sticht sich an der Spindel|prinzessin blond
di|Malefiz|Die böse Fee mit den Hörnern|boese zauber gruen
di|Merlin|Der Zauberer aus „Die Hexe und der Zauberer“|zauber bart opa brille verwandeln hut
di|Robin Hood|Der Fuchs, der die Reichen bestiehlt|fuchs dieb bogen
di|Prinz John|Der Daumenlutscher-Löwe|boese
di|Sir Hiss|Prinz Johns Schlange|schlange
di|Dumbo|Der Elefant mit den Riesenohren|fliegen elefant
di|Klopfer|Bambis Hasenfreund|hase
di|Pinocchio|Die Holzpuppe, deren Nase wächst|spielzeug kind hut
di|Geppetto|Pinocchios Schnitzer-Papa|bart opa brille
di|Jiminy Grille|Pinocchios Gewissen|hut klein
di|Figaro|Geppettos Kätzchen|katze haustier
di|Lucifer|Die fiese Katze der Stiefmutter in „Cinderella“|katze haustier
di|Duchess|Die feine Katzenmama aus „Aristocats“|katze
di|Mogli|Das Dschungelkind|kind nackt waise
di|Balu|Der Bär – „Probier's mal mit Gemütlichkeit“|baer essen
di|King Louie|Der Affenkönig|affe koenig
di|Kaa|Die hypnotisierende Schlange|schlange
di|Lilo|Mädchen auf Hawaii mit Alien-Haustier|kind waise
di|Stitch|Experiment 626|blau alien
di|Hercules|Der Halbgott mit Superkraft|stark superkraft
di|Hades|Herr der Unterwelt mit Flammenhaaren|boese blau bunthaar
di|Zeus|Hercules' Vater, König der Götter|koenig bart
di|Pegasus|Hercules' geflügeltes Pferd|pferd fliegen
di|Phil|Der Satyr, der Hercules trainiert|lehrer bart klein
di|Quasimodo|Der Glöckner von Notre Dame|waise verliebt
di|Frollo|Der Richter von Notre Dame|boese
di|Tarzan|Von Gorillas großgezogen|nackt waise stark
di|Terk|Tarzans Gorilla-Kumpel|affe
di|Kala|Tarzans Gorilla-Mutter|affe
di|Pongo|Der Dalmatiner-Papa der 101|hund
di|Cruella de Vil|Will einen Mantel aus Dalmatinern|boese mode
di|Susi|Die Cockerspaniel-Dame|hund
di|Strolch|Der Straßenhund|hund
di|Pluto|Mickys Hund|hund haustier
di|Goofy|Mickys tollpatschiger Kumpel|lachen
di|Donald Duck|Die Ente ohne Hose|vogel nackt
di|Die Herzkönigin|„Kopf ab!“|koenigin boese
di|Grinsekatze|Die Katze aus dem Wunderland|katze
di|Der verrückte Hutmacher|Feiert Nicht-Geburtstage|hut
di|Das weiße Kaninchen|„Ich komme zu spät!“|hase
di|Diedeldum|Einer der Zwillinge aus dem Wunderland|zwilling
di|Diedeldei|Der andere Wunderland-Zwilling|zwilling
di|Winnie Puuh|Der Bär, der Honig liebt|baer essen gelb nackt spielzeug
di|Ferkel|Puuhs ängstlicher Freund|schwein rosa spielzeug klein
di|I-Aah|Der traurige Esel|spielzeug
di|Tigger|Der hüpfende Tiger|spielzeug
di|Chip|Eines der beiden Streifenhörnchen|hoernchen
di|Chap|Das andere Streifenhörnchen|hoernchen
di|Tiana|Träumt vom eigenen Restaurant|gastro
di|Merida|Die Bogenschützin aus Schottland|rot bogen prinzessin kriegerin
di|Woody|Der Cowboy-Sheriff|spielzeug hut
di|Buzz Lightyear|„Bis zur Unendlichkeit und noch viel weiter!“|spielzeug
di|Rex|Der ängstliche Dino|spielzeug gruen
di|Specki|Das Sparschwein aus „Toy Story“|spielzeug schwein rosa
di|Lotso|Der Bär, der nach Erdbeeren riecht|spielzeug baer rosa boese
di|Bullseye|Woodys Pferd|pferd spielzeug
di|Jessie|Das Cowgirl|spielzeug rot hut
di|Remy|Die Ratte, die kocht|gastro maus
di|Carl Fredricksen|Der Opa mit dem Ballonhaus|opa brille
di|Dug|Der sprechende Hund aus „Oben“|hund
di|Kevin|Der bunte Riesenvogel aus „Oben“|vogel
di|Nemo|Der kleine Clownfisch|wasser kind
di|Dorie|Die vergessliche Doktorfisch-Dame|wasser blau
di|Mike Glotzkowski|Das einäugige Monster|gruen einauge
di|Sulley|Das große blaue Monster|blau haarig
di|Baymax|Der aufblasbare Pflege-Roboter|arzt roboter
di|Lightning McQueen|„Kachow!“|auto
di|Edna Mode|Designt Superhelden-Anzüge – „Keine Capes!“|mode brille klein
di|Judy Hopps|Die Häsin bei der Polizei|hase polizei
di|Nick Wilde|Der Gauner-Fuchs|fuchs dieb
di|Kuzco|Der eitle Kaiser, der zum Lama wird|eitel verwandeln
di|Kenai|Wird in einen Bären verwandelt|baer verwandeln
di|Sisu|Der Wasserdrache aus „Raya“|drache
di|Miguel|Der Junge mit der Gitarre aus „Coco“|musik kind
di|Micky Maus|Die berühmteste Maus der Welt|maus
di|Minnie Maus|Mickys Freundin mit der Schleife|maus rosa
di|Dagobert Duck|Der reichste Erpel der Welt|vogel reich
di|Nala|Simbas Freundin aus Kindertagen|loewe
di|WALL·E|Der kleine Müllroboter|roboter
sw|Luke Skywalker|Der Bauernjunge, der zum Jedi wird|blond waise pilot schwert zwilling
sw|Prinzessin Leia|Die Rebellin mit den Haarschnecken|prinzessin zwilling kriegerin
sw|Han Solo|Schmuggler mit dem Millennium Falken|pilot
sw|Chewbacca|Der riesige Wookiee, Hans Co-Pilot|haarig stark pilot alien
sw|Darth Vader|„Ich bin dein Vater.“|boese maske schwert pilot
sw|Yoda|Der kleine grüne Jedi-Meister|gruen klein lehrer opa schwert alien
sw|Obi-Wan Kenobi|Lukes erster Jedi-Lehrer|bart lehrer schwert
sw|R2-D2|Der piepsende Droide|roboter klein blau
sw|C-3PO|Der goldene Protokoll-Droide|roboter diener gelb
sw|Imperator Palpatine|Der Herrscher des Imperiums|boese opa koenig
sw|Jabba the Hutt|Der fette Gangsterboss auf Tatooine|boese essen alien
sw|Boba Fett|Der Kopfgeldjäger mit dem Helm|maske
sw|Lando Calrissian|Der Charmeur aus der Wolkenstadt|bart pilot
sw|Rey|Die Schrottsammlerin von Jakku|waise kriegerin schwert pilot
sw|Kylo Ren|Der Sohn von Han und Leia, mit Maske|boese maske schwert
sw|Grogu|Wird „Baby Yoda“ genannt|gruen klein kind alien
sw|Der Mandalorianer|„Das ist der Weg.“|maske
sw|Padmé Amidala|Königin von Naboo, Mutter von Luke und Leia|koenigin
sw|Anakin Skywalker|Der Junge, der zu Darth Vader wird|pilot schwert
sw|Qui-Gon Jinn|Obi-Wans Meister|bart lehrer schwert
sw|Darth Maul|Der Sith mit dem Doppel-Lichtschwert|boese schwert
sw|Jar Jar Binks|Der tollpatschige Gungan|witz wasser alien
sw|Wicket|Der kleine Ewok vom Waldmond Endor|klein haarig alien
sw|Ein Sturmtruppler|Trifft fast nie|maske diener
sw|BB-8|Der kugelrunde Droide|roboter
sw|Mace Windu|Der Jedi mit dem lila Lichtschwert|glatze schwert
sw|Poe Dameron|Der beste Pilot des Widerstands|pilot
sw|Admiral Ackbar|„Es ist eine Falle!“|alien
mv|Iron Man|Tony Stark im Hightech-Anzug|erfinder genie reich fliegen bart
mv|Captain America|Der Supersoldat mit dem Schild|superkraft blond blau
mv|Thor|Der Donnergott mit dem Hammer|superkraft blond bart fliegen stark
mv|Loki|Thors hinterlistiger Bruder|boese verwandeln zauber
mv|Hulk|Groß, grün und wütend|gruen stark verwandeln superkraft
mv|Black Widow|Die Spionin Natasha Romanoff|kriegerin rot
mv|Hawkeye|Der Bogenschütze der Avengers|bogen
mv|Spider-Man|Die freundliche Spinne aus der Nachbarschaft|superkraft maske waise
mv|Doctor Strange|Der Ex-Chirurg, der zaubern lernt|zauber arzt bart
mv|Black Panther|Der König von Wakanda|koenig maske superkraft
mv|Groot|„Ich bin Groot.“|baum alien
mv|Rocket|Der Waschbär mit der großen Knarre|erfinder pilot klein alien
mv|Star-Lord|Peter Quill mit dem Walkman|musik pilot
mv|Gamora|Die grüne Kriegerin|gruen kriegerin alien
mv|Drax|Versteht nichts im übertragenen Sinn|stark glatze alien witz
mv|Thanos|Der Titan mit dem Handschuh|boese stark glatze alien
mv|Nick Fury|Der Chef von S.H.I.E.L.D., mit Augenklappe|einauge glatze polizei
mv|Captain Marvel|Carol Danvers, Ex-Pilotin mit Superkräften|pilot fliegen blond superkraft kriegerin
mv|Ant-Man|Kann sich winzig klein machen|klein dieb superkraft
mv|Wanda Maximoff|Die Scarlet Witch|zauber zwilling superkraft
mv|Vision|Der Android mit dem Stein in der Stirn|roboter fliegen
mv|Deadpool|Der Söldner mit der großen Klappe|maske witz superkraft
mv|Wolverine|Krallen aus Metall|haarig superkraft
mv|Shuri|Die Erfinderin aus Wakanda|erfinder genie prinzessin
mv|Ultron|Der böse Roboter|roboter boese
mv|Odin|Thors Vater, der Allvater|koenig bart opa einauge
mv|Okoye|Anführerin der Leibgarde von Wakanda|kriegerin glatze
fk|Jack Sparrow|„Captain Jack Sparrow!“|pirat hut bart schwert
fk|Will Turner|Der Schmied, der zum Piraten wird|pirat schwert
fk|Elizabeth Swann|Die Gouverneurstochter, später Piratenkönigin|pirat kriegerin koenigin
fk|Hector Barbossa|Der Kapitän der Black Pearl|pirat bart hut boese
fk|Davy Jones|Der Kapitän mit dem Tintenfischbart|pirat boese wasser bart musik
fk|Jack der Affe|Barbossas untoter Kapuzineraffe|affe haustier pirat
fk|Joshamee Gibbs|Jacks treuer Erster Maat|pirat bart
fk|Tia Dalma|Die Wahrsagerin im Sumpf|zauber
fk|Blackbeard|Der gefürchtete Pirat mit dem Zauberschwert|pirat bart boese zauber schwert
fk|Ragetti|Der Pirat mit dem Holzauge|pirat einauge witz
fk|James Norrington|Der Marineoffizier, der Elizabeth nicht bekommt|polizei verliebt schwert
fk|Stiefelriemen-Bill|Wills Vater, wächst mit dem Schiff zusammen|pirat wasser
fk|Lord Cutler Beckett|Chef der Ostindien-Handelskompanie|boese buero reich
sh|Shrek|Der grüne Oger aus dem Sumpf|gruen stark
sh|Esel|Redet ohne Punkt und Komma|witz
sh|Prinzessin Fiona|Tagsüber Prinzessin, nachts Ogerin|prinzessin verwandeln rot kriegerin
sh|Der gestiefelte Kater|Der Kater mit Hut, Stiefeln und Degen|katze hut schuhe schwert
sh|Lord Farquaad|Der winzige Herrscher von Duloc|klein boese
sh|Lebkuchenmann|„Nicht meine Gummiknöpfe!“|essen klein
sh|Drachendame|Bewacht Fiona und verliebt sich in Esel|drache rosa
sh|Fionas gute Fee|Die Patentante – gar nicht so gut|zauber boese
sh|Prinz Charming|Der eitle Sohn der guten Fee|eitel blond boese
sh|König Harold|Fionas Vater, eigentlich ein Frosch|koenig verwandeln
sh|Königin Lillian|Fionas Mutter|koenigin
sh|Rumpelstilzchen|Der Bösewicht aus „Für immer Shrek“|boese klein zauber
sh|Die drei kleinen Schweinchen|Shreks Nachbarn aus dem Märchenwald|schwein rosa
mi|Gru|Der Superschurke mit Glatze und Schal|glatze boese zwilling
mi|Minion Kevin|Der große Minion|gelb klein diener
mi|Minion Stuart|Der Minion mit nur einem Auge|gelb klein diener einauge musik
mi|Minion Bob|Der kleinste Minion mit dem Teddy|gelb klein diener
mi|Margo|Die Älteste der drei Mädchen|brille kind waise
mi|Edith|Die Mittlere mit der Mütze|kind waise hut
mi|Agnes|Die Kleinste, liebt Einhörner|kind waise
mi|Dr. Nefario|Grus alter Erfinder|erfinder opa
mi|Lucy Wilde|Agentin der Anti-Verbrecher-Liga|polizei rot
mi|Vector|Der Nerd-Bösewicht im Trainingsanzug|boese brille
mi|Scarlet Overkill|Die Superschurkin aus „Minions“|boese
mi|Balthazar Bratt|Ex-Kinderstar aus den 80ern|boese tv
mi|Dru|Grus Zwillingsbruder mit blonder Mähne|zwilling blond reich
ia|Manni|Das grummelige Mammut|elefant haarig stark
ia|Sid|Das tollpatschige Faultier|witz
ia|Diego|Der Säbelzahntiger|katze
ia|Scrat|Jagt immer seiner Eichel hinterher|hoernchen
ia|Ellie|Das Mammut, das sich für ein Opossum hielt|elefant
ia|Peaches|Manni und Ellies Tochter|elefant kind
ia|Crash|Einer der zwei Opossum-Brüder|witz
ia|Eddie|Der andere Opossum-Bruder|witz
ia|Buck|Das einäugige Wiesel|einauge
ia|Sids Oma|Die zahnlose Oma von Sid|oma
ia|Käpt'n Gutt|Der Affen-Pirat aus Teil 4|affe pirat boese
ia|Shira|Die Säbelzahn-Piratin|katze pirat kriegerin
kp|Po|Der Panda, der Drachenkrieger wird|baer essen gastro
kp|Meister Shifu|Der kleine Kung-Fu-Lehrer|lehrer klein
kp|Meister Oogway|Die uralte Schildkröte|opa lehrer
kp|Tigress|Die Tigerin der Furiosen Fünf|katze kriegerin
kp|Monkey|Der Affe der Furiosen Fünf|affe witz
kp|Mantis|Die Gottesanbeterin der Furiosen Fünf|klein
kp|Viper|Die Schlange der Furiosen Fünf|schlange
kp|Crane|Der Kranich der Furiosen Fünf|vogel fliegen
kp|Mr. Ping|Pos Gänse-Papa mit dem Nudelladen|vogel gastro
kp|Tai Lung|Der Schneeleopard|katze boese
kp|Lord Shen|Der Pfau mit den Kanonen|vogel boese erfinder
ma|Alex|Der Löwe, Star im New Yorker Zoo|loewe eitel tv
ma|Marty|Das Zebra, das in die Wildnis will|witz
ma|Melman|Die Giraffe, die sich ständig krank fühlt|arzt
ma|Gloria|Das Nilpferd mit dem großen Herzen|stark
ma|King Julien|Der tanzende Lemurenkönig|koenig affe musik eitel
ma|Skipper|Der Anführer der Pinguine|vogel
ma|Kowalski|Der Pinguin mit den Plänen|vogel erfinder genie
ma|Private|Der jüngste Pinguin|vogel kind
ma|Rico|Der Pinguin, der alles hochwürgt|vogel
ma|Mort|Der kleine Mausmaki mit den Riesenaugen|affe klein
ma|Maurice|King Juliens Berater|affe diener
si|Homer Simpson|Arbeitet im Atomkraftwerk, liebt Donuts|gelb glatze essen buero
si|Marge Simpson|Mit dem blauen Haarturm|gelb blau bunthaar
si|Bart Simpson|„Ay, caramba!“|gelb kind witz
si|Lisa Simpson|Die Kluge mit dem Saxofon|gelb kind musik genie lesen
si|Maggie Simpson|Das Baby mit dem Schnuller|gelb kind klein
si|Grampa Simpson|Homers Vater aus dem Altersheim|gelb opa glatze
si|Mr. Burns|„Ausgezeichnet!“ – der Kraftwerksbesitzer|boese opa glatze reich
si|Waylon Smithers|Mr. Burns' treuer Assistent|diener verliebt brille buero
si|Ned Flanders|„Hallo-hallöchen, Nachbar!“|bart brille
si|Moe Szyslak|Der Wirt von Moe's Taverne|gastro
si|Krusty der Clown|Der Fernsehclown|tv bunthaar lachen witz
si|Tingeltangel-Bob|Der Bösewicht mit der Palmenfrisur|boese rot bunthaar
si|Chief Wiggum|Der faule Polizeichef|polizei essen
si|Milhouse|Barts bester Freund mit dicker Brille|kind brille blau bunthaar
si|Ralph Wiggum|Der Sohn des Polizeichefs|kind
si|Nelson Muntz|„Ha-ha!“|kind lachen
si|Patty Bouvier|Marges Zwillingsschwester|zwilling
si|Selma Bouvier|Marges andere Zwillingsschwester|zwilling
si|Knecht Ruprecht|Der Windhund der Simpsons|hund haustier
si|Schneeball II|Die Katze der Simpsons|katze haustier
si|Edna Krabappel|Barts Lehrerin|lehrer
si|Rektor Skinner|Der Schulleiter von Springfield|lehrer
si|Hausmeister Willie|Der Hausmeister aus Schottland|rot bart diener
si|Professor Frink|Der verrückte Wissenschaftler|erfinder genie brille
si|Itchy|Die Maus aus „Itchy & Scratchy“|maus tv boese
si|Scratchy|Die Katze aus „Itchy & Scratchy“|katze tv
si|Kang|Einer der zwei sabbernden Aliens|alien gruen
si|Kodos|Der andere sabbernde Alien|alien gruen
got|Jon Schnee|„Du weißt nichts, Jon Schnee.“|bart schwert koenig
got|Daenerys Targaryen|Die Mutter der Drachen|blond koenigin waise
got|Tyrion Lannister|„Ich trinke und ich weiß Dinge.“|klein genie lesen
got|Cersei Lannister|Die Königin mit dem Weinglas|koenigin boese blond zwilling
got|Jaime Lannister|Der Königsmörder, Cerseis Zwilling|blond zwilling schwert
got|Arya Stark|„Ein Mädchen hat keinen Namen.“|kind kriegerin schwert
got|Sansa Stark|Wird Königin des Nordens|rot koenigin
got|Ned Stark|„Der Winter naht.“|bart schwert
got|Bran Stark|Der dreiäugige Rabe|kind koenig
got|Hodor|„Hodor.“|stark diener
got|Joffrey Baratheon|Der grausame Kindkönig|koenig boese blond
got|Brienne von Tarth|Die Ritterin|kriegerin blond stark schwert
got|Der Nachtkönig|Anführer der Weißen Wanderer|koenig boese
got|Melisandre|Die Rote Priesterin|zauber rot
got|Drogon|Daenerys' größter Drache|drache fliegen
got|Robert Baratheon|Der König, der lieber trinkt und jagt|koenig bart essen
got|Khal Drogo|Der Anführer der Dothraki|bart stark
got|Geist|Jon Schnees weißer Schattenwolf|haustier
st|Elfi|Das Mädchen mit den Superkräften|kind glatze superkraft waise
st|Mike Wheeler|Elfis Freund|kind
st|Dustin Henderson|Der Lockenkopf mit der Zahnlücke|kind witz hut
st|Lucas Sinclair|Der Skeptiker mit dem Stirnband|kind
st|Will Byers|Verschwindet in der Schattenwelt|kind
st|Jim Hopper|Der Polizeichef von Hawkins|polizei bart
st|Steve Harrington|Der Babysitter mit der Föhnfrisur|eitel gastro
st|Max Mayfield|Das Skater-Mädchen|rot kind
st|Eddie Munson|Der Anführer des Hellfire Clubs|musik
st|Robin Buckley|Steves Kollegin in der Eisdiele|gastro
st|Der Demogorgon|Das Monster aus der Schattenwelt|boese
st|Vecna|Der Bösewicht aus Staffel 4|boese
bbt|Sheldon Cooper|„Bazinga!“|genie
bbt|Leonard Hofstadter|Physiker mit Brille, verliebt in Penny|genie brille
bbt|Penny|Die Kellnerin von gegenüber|blond gastro
bbt|Howard Wolowitz|Der Ingenieur, der im Weltall war|erfinder
bbt|Raj Koothrappali|Bekommt bei Frauen kein Wort raus|genie
bbt|Amy Farrah Fowler|Die Neurobiologin|genie brille
bbt|Bernadette|Die Mikrobiologin mit der Piepsstimme|blond brille klein
lt|Bugs Bunny|„Was geht ab, Doc?“|hase witz
lt|Daffy Duck|Die lispelnde Ente|vogel
lt|Schweinchen Dick|„Das war's, Leute!“|schwein
lt|Tweety|Der kleine gelbe Kanarienvogel|vogel gelb klein
lt|Sylvester|Der Kater, der Tweety jagt|katze
lt|Speedy Gonzales|Die schnellste Maus von Mexiko|maus hut
lt|Road Runner|„Miep miep!“|vogel
lt|Wile E. Coyote|Bestellt alles bei Acme|erfinder
lt|Taz|Der Tasmanische Teufel|essen
lt|Elmer Fudd|Der Jäger mit der Glatze|glatze hut
lt|Yosemite Sam|Der Cowboy mit dem roten Riesenbart|bart rot hut
lt|Marvin der Marsmensch|Will die Erde sprengen|alien boese
lt|Pepe Le Pew|Das verliebte Stinktier|verliebt
sd|Scooby-Doo|Die Dogge, die für Scooby-Snacks alles tut|hund essen
sd|Shaggy|Scoobys bester Freund, immer hungrig|essen
sd|Velma|„Meine Brille!“|brille genie
sd|Daphne|Die Modebewusste der Bande|rot mode
sd|Fred|Der Anführer, fährt die Mystery Machine|blond auto
sd|Scrappy-Doo|Scoobys kleiner Neffe|hund klein
po|Pikachu|Ashs gelbe Elektro-Maus|maus gelb haustier
po|Ash|„Ich will der Allerbeste sein!“|kind hut
po|Misty|Die Arenaleiterin mit den Wasser-Pokémon|rot kind
po|Rocko|Ashs Freund, der gern kocht|kind gastro
po|Jessie von Team Rocket|Die Gaunerin mit den langen roten Haaren|boese rot dieb
po|James von Team Rocket|Der Gauner mit den blauen Haaren|boese blau dieb bunthaar
po|Mauzi|Das sprechende Pokémon von Team Rocket|katze boese dieb
po|Glurak|Das feuerspeiende Drachen-Pokémon|drache fliegen
po|Bisasam|Trägt eine Knolle auf dem Rücken|gruen
po|Schiggy|Die kleine Wasser-Schildkröte|wasser blau
po|Relaxo|Schläft und frisst|essen
po|Pummeluff|Singt alle in den Schlaf|rosa musik
po|Mewtu|Das künstlich erschaffene Psycho-Pokémon|boese
po|Evoli|Kann sich in viele Formen entwickeln|verwandeln
po|Enton|Hat ständig Kopfschmerzen|vogel gelb
po|Professor Eich|Der Pokémon-Professor|lehrer opa
nt|Mario|Der Klempner mit Mütze und Schnauzer|bart hut
nt|Luigi|Marios Bruder in Grün|bart hut gruen
nt|Prinzessin Peach|Wird ständig entführt|prinzessin blond rosa
nt|Bowser|Der König der Koopas|koenig boese
nt|Yoshi|Der grüne Dino mit der langen Zunge|gruen essen
nt|Toad|Der Pilz-Diener der Prinzessin|diener klein hut
nt|Donkey Kong|Der Gorilla mit der Krawatte|affe stark
nt|Diddy Kong|DKs kleiner Kumpel mit Kappe|affe klein hut
nt|Wario|Marios fieser Rivale in Gelb|gelb bart boese
nt|Waluigi|Luigis fieser Rivale|boese
nt|Link|Der Held von Hyrule mit Schwert und Bogen|blond schwert gruen bogen
nt|Zelda|Die Prinzessin von Hyrule|prinzessin blond zauber
nt|Ganondorf|Der König des Bösen|boese koenig rot
nt|Kirby|Die rosa Kugel, die alles einsaugt|rosa essen klein
nt|Buu Huu|Der schüchterne Geist|geist
nt|Prinzessin Daisy|Die Prinzessin von Sarasaland|prinzessin gelb
ss|Ernie|Berts Mitbewohner mit dem Quietscheentchen|witz lachen
ss|Bert|Ernies Mitbewohner, sammelt Büroklammern|gelb
ss|Krümelmonster|„Keeekse!“|blau essen haarig
ss|Grobi|Das blaue, pelzige Monster|blau haarig
ss|Graf Zahl|Der Vampir, der alles zählt|lachen lehrer
ss|Bibo|Der große gelbe Vogel|vogel gelb
ss|Elmo|Das kleine rote Monster|klein haarig kind
ss|Oscar|Der Griesgram aus der Mülltonne|gruen
ss|Samson|Der große, zottelige Bär|baer haarig
ss|Tiffy|Die mit den pinken Haaren|rosa bunthaar
ss|Finchen|Die langsame Schnecke|klein
ss|Herr von Bödefeld|Der vornehme Hund|hund eitel
bm|Biene Maja|Die neugierige kleine Biene|gelb klein fliegen
bm|Willi|Majas fauler, verfressener Freund|gelb fliegen essen
bm|Flip|Der Grashüpfer mit dem Zylinder|gruen musik hut
bm|Thekla|Die Spinne|spinne
bm|Kassandra|Die strenge Lehrerin der Bienen|lehrer
bm|Puck|Die Fliege|fliegen
bm|Die Bienenkönigin|Herrscherin über den Bienenstock|koenigin
as|Asterix|Der kleine, schlaue Gallier|klein blond bart
as|Obelix|Als Kind in den Zaubertrank gefallen|stark essen rot verliebt
as|Idefix|Obelix' kleiner Hund|hund klein haustier
as|Miraculix|Der Druide mit dem Zaubertrank|bart opa zauber
as|Majestix|Der Häuptling auf dem Schild|bart koenig
as|Troubadix|Der Barde, den keiner singen lassen will|musik blond
as|Methusalix|Der Dorfälteste|opa bart
as|Verleihnix|Der Fischhändler|gastro
as|Automatix|Der Schmied|stark bart
as|Julius Cäsar|Der römische Feldherr|eitel
as|Kleopatra|Die Königin von Ägypten|koenigin eitel
as|Falbala|Die Schöne, in die Obelix verliebt ist|blond
bb|Benjamin Blümchen|Der sprechende Elefant – „Törööö!“|elefant
bb|Otto|Benjamins bester Freund|kind
bb|Bibi Blocksberg|Die kleine Hexe – „Hex-hex!“|zauber blond kind fliegen
bb|Kartoffelbrei|Bibis Hexenbesen|gegenstand fliegen
bb|Barbara Blocksberg|Bibis Mutter, auch eine Hexe|zauber
bb|Bernhard Blocksberg|Bibis Vater, gar kein Hexer|buero
bb|Amadeus|Tinas Pferd vom Martinshof|pferd
bb|Sabrina|Bibis Pferd|pferd
mg|Rotkäppchen|Bringt der Großmutter Kuchen und Wein|kind hut
mg|Der böse Wolf|Frisst die Großmutter|boese essen
mg|Rotkäppchens Großmutter|Wird vom Wolf verschluckt|oma
mg|Hänsel|Knabbert am Lebkuchenhaus|kind essen
mg|Gretel|Schubst die Hexe in den Ofen|kind
mg|Die Hexe im Lebkuchenhaus|Will Hänsel mästen|boese zauber oma
mg|Frau Holle|Schüttelt die Betten, dann schneit es|oma zauber
mg|Der Froschkönig|Holt die goldene Kugel aus dem Brunnen|verwandeln gruen
mg|Rumpelstilzchen|„Ach, wie gut, dass niemand weiß …“|klein boese zauber
mg|Das tapfere Schneiderlein|„Sieben auf einen Streich!“|mode
mg|Der Rattenfänger von Hameln|Lockt alle mit seiner Flöte|musik
mg|König Drosselbart|Der König, den die Prinzessin verspottet|koenig
mg|Der Esel der Bremer Stadtmusikanten|Steht ganz unten|musik
mg|Der Hund der Bremer Stadtmusikanten|Steht auf dem Esel|hund musik
mg|Die Katze der Bremer Stadtmusikanten|Steht auf dem Hund|katze musik
mg|Der Hahn der Bremer Stadtmusikanten|Steht ganz oben|vogel musik
mg|Die Prinzessin auf der Erbse|Spürt sogar eine Erbse|prinzessin
mg|Der Hase|Verliert das Wettrennen gegen den Igel|hase
me|Doge|Der Shiba Inu – „Such wow. Very amaze.“|hund
me|Grumpy Cat|Die Katze mit dem ewig mürrischen Blick|katze
me|Nyan Cat|Die Pixel-Katze mit dem Regenbogen|katze fliegen
me|Pepe der Frosch|„Feels good, man.“|gruen
me|Trollface|Das fiese Grinsegesicht|lachen boese
me|Keyboard Cat|Die Katze am Keyboard|katze musik
me|„This is fine“-Hund|Sitzt gemütlich im brennenden Zimmer|hund
me|Smudge|Die Katze am Esstisch, die angeschrien wird|katze essen
`;

export const WB_UNI: Record<string, WbUniverse> = Object.fromEntries(WB_UNIVERSES.map((u) => [u.id, u]));
export const WB_CAT: Record<string, WbCat> = Object.fromEntries(WB_CATS.map((c) => [c.id, c]));

export const WB_CHARS: WbChar[] = WB_RAW.trim()
  .split('\n')
  .map((line) => line.split('|'))
  .filter((p) => p.length === 4)
  .map(([u, name, note, tags]) => ({ id: `${u}:${name}`, u, name, note, tags: tags.trim().split(/\s+/) }));
export const WB_CHAR: Record<string, WbChar> = Object.fromEntries(WB_CHARS.map((c) => [c.id, c]));

export const WB = {
  MIN_PLAYERS: 2,
  /** Ende: alle Figuren am TV, dann Ergebnis */
  OVER_MS: 9000,
};

// ---------------------------------------------------------------- Auswahl (Welten + Tipp)

/** Welten an/aus und Tipp: `zufall` = jede passende Kategorie, `wahl` = nur die gewählten (mischbar) */
export interface WbConfig {
  unis: string[];
  mode: 'zufall' | 'wahl';
  cats: string[];
}

export const wbDefaultConfig = (): WbConfig => ({ unis: WB_UNIVERSES.filter((u) => u.on).map((u) => u.id), mode: 'zufall', cats: [] });

/** Gültig machen (unbekannte IDs raus, feste Reihenfolge) – auch für Unsinn von außen */
export function wbFixConfig(raw: unknown): WbConfig {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : null);
  const unis = list(r.unis);
  const cats = list(r.cats) ?? [];
  return {
    unis: unis ? WB_UNIVERSES.filter((u) => unis.includes(u.id)).map((u) => u.id) : wbDefaultConfig().unis,
    mode: r.mode === 'wahl' ? 'wahl' : 'zufall',
    cats: WB_CATS.filter((c) => cats.includes(c.id)).map((c) => c.id),
  };
}

/** Welt an/aus */
export function wbToggleUni(c: WbConfig, id: string): WbConfig {
  if (!WB_UNI[id]) return c;
  return wbFixConfig({ ...c, unis: c.unis.includes(id) ? c.unis.filter((u) => u !== id) : [...c.unis, id] });
}

/** Ganze Gruppe: sind alle an → alle aus, sonst alle an */
export function wbToggleGroup(c: WbConfig, group: string): WbConfig {
  const ids = WB_UNIVERSES.filter((u) => u.group === group).map((u) => u.id);
  if (!ids.length) return c;
  const all = ids.every((id) => c.unis.includes(id));
  return wbFixConfig({ ...c, unis: all ? c.unis.filter((u) => !ids.includes(u)) : [...c.unis, ...ids] });
}

/** Kategorie an/aus – schaltet den Tipp auf „selbst wählen“ */
export function wbToggleCat(c: WbConfig, id: string): WbConfig {
  if (!WB_CAT[id]) return c;
  const on = c.mode === 'wahl' && c.cats.includes(id);
  return wbFixConfig({ ...c, mode: 'wahl', cats: on ? c.cats.filter((x) => x !== id) : [...c.cats, id] });
}

/** Alle Figuren der eingeschalteten Welten */
export function wbPool(unis: readonly string[]): WbChar[] {
  const on = new Set(unis);
  return WB_CHARS.filter((c) => on.has(c.u));
}

/** Wie viele Figuren der eingeschalteten Welten pro Kategorie */
export function wbCatCounts(unis: readonly string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const ch of wbPool(unis)) for (const t of ch.tags) out[t] = (out[t] ?? 0) + 1;
  return out;
}

/** Kategorien, aus denen für n Spieler gezogen werden kann (genug Figuren in den eingeschalteten Welten) */
export function wbCandidates(c: WbConfig, n: number): string[] {
  const counts = wbCatCounts(c.unis);
  const ids = c.mode === 'wahl' ? c.cats : WB_CATS.map((x) => x.id);
  return ids.filter((id) => (counts[id] ?? 0) >= n);
}

/** Tipp-Satz: „Beide …“ bei zwei Spielern, „Alle …“ ab drei; ohne Kategorie bunt gemischt */
export function wbHint(cat: string | null, n: number): string {
  const c = cat ? WB_CAT[cat] : null;
  if (!c) return 'Bunt gemischt – diesmal ohne Gemeinsamkeit.';
  return n > 2 ? c.text.replace(/^Beide /, 'Alle ') : c.text;
}

/** Kurzfassung der Auswahl („9 Welten · Tipp: Zufall“) */
export function wbSummary(c: WbConfig): string {
  const tipp = c.mode === 'zufall' ? 'Zufall' : c.cats.length === 1 ? WB_CAT[c.cats[0]].short : `${c.cats.length} Kategorien`;
  return `${c.unis.length} ${c.unis.length === 1 ? 'Welt' : 'Welten'} · Tipp: ${tipp}`;
}

// ---------------------------------------------------------------- Austeilen

const pick = <T>(arr: T[], rnd: () => number): T => arr[Math.floor(rnd() * arr.length)];
function shuffled<T>(arr: T[], rnd: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Kategorie + n Figuren ziehen. Bevorzugt Kategorien, die heute noch nicht dran waren und Reserve für „Kennen wir
 * nicht“ haben, und Figuren, die noch nicht dran waren. Passt keine Kategorie (zu viele Spieler, zu wenige Welten),
 * gibt es bunt gemischte Figuren ohne Tipp (`cat: null`). `null` = nicht einmal genug Figuren.
 */
export function wbDeal(
  c: WbConfig,
  n: number,
  avoid: { cats?: Iterable<string>; chars?: Iterable<string> } = {},
  rnd: () => number = Math.random,
): { cat: string | null; chars: string[] } | null {
  const pool = wbPool(c.unis);
  if (n < 1 || pool.length < n) return null;
  const usedCats = new Set(avoid.cats ?? []);
  const usedChars = new Set(avoid.chars ?? []);
  const counts = wbCatCounts(c.unis);
  const cands = wbCandidates(c, n);
  const fresh = cands.filter((id) => !usedCats.has(id));
  let list = fresh.length ? fresh : cands;
  const roomy = list.filter((id) => counts[id] > n);
  if (roomy.length) list = roomy;
  const cat = list.length ? pick(list, rnd) : null;
  const members = shuffled(cat ? pool.filter((ch) => ch.tags.includes(cat)) : pool, rnd);
  const order = [...members.filter((ch) => !usedChars.has(ch.id)), ...members.filter((ch) => usedChars.has(ch.id))];
  return { cat, chars: order.slice(0, n).map((ch) => ch.id) };
}

/** „Kennen wir nicht“: andere Figur derselben Kategorie, die gerade niemand hat (abgelehnte zuletzt) – sonst null */
export function wbSwapPick(c: WbConfig, cat: string | null, taken: Iterable<string>, banned: Iterable<string>, rnd: () => number = Math.random): string | null {
  const t = new Set(taken);
  const b = new Set(banned);
  const free = wbPool(c.unis).filter((ch) => !t.has(ch.id) && !b.has(ch.id) && (!cat || ch.tags.includes(cat)));
  return free.length ? pick(free, rnd).id : null;
}

// ---------------------------------------------------------------- Spielstand

export type WbSub = 'setup' | 'play' | 'over';
/** offen · erraten · aufgelöst (selbst aufgegeben) */
export type WbStatus = 'open' | 'solved' | 'given';

export interface WbState {
  sub: WbSub;
  config: WbConfig;
  /** Mitspieler in Zug-Reihenfolge (in `setup`: alle, die mitspielen werden) */
  players: string[];
  /** Tipp-Kategorie der Runde (null = bunt gemischt) und der fertige Satz */
  cat: string | null;
  hint: string;
  /** Wer gerade fragt */
  turn: string | null;
  /** Laufende Zug-Nummer (TV: Ansage beim Wechsel) */
  turnNo: number;
  status: Record<string, WbStatus>;
  /** Eigene Züge pro Spieler (der laufende zählt mit) – wenig Züge = gut */
  turns: Record<string, number>;
  /** Aufgedeckte Figuren (erraten/aufgelöst, am Ende alle): Spieler → Figuren-ID */
  shown: Record<string, string>;
  /** Letztes Ereignis fürs TV – mit laufender Nummer, damit es einen ausgefallenen Stand übersteht */
  fx: { n: number; type: 'solved' | 'given' | 'swap'; id: string } | null;
  /** Gibt es für „Kennen wir nicht“ noch eine freie Figur derselben Kategorie? */
  spare: boolean;
  /** Austeil-Zähler (Handy: passt die private Sicht zum Stand?) */
  deal: number;
  endsIn: number;
}

export interface WbPrivate {
  deal: number;
  /** Figuren der anderen (Spieler → Figuren-ID); die eigene nur, wenn sie aufgedeckt ist */
  others: Record<string, string>;
}
