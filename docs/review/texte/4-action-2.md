# Echtzeit-/Geschick-Spiele, Teil 2

Geprüft: fangen, geist, ttt, verstecken, grill, suess, umzug, koffer, turm, flieger, sprint, drache, kugel/skisprung/teppich (Balance Board), blitz, kartoffel, band, rhythm. Gelesen wurde jeweils der Handy-Screen, die TV-Szene, `MINI_HOWTO`/`tagline` und die Server-Texte, die am Handy landen (`hint`, `note`, `tell`, `feedback`, `reason`).
Vorbemerkung: Die TV-Szenen sind nach PR #132 meist schon schlank (Chips, Symbole). **Der Großteil der Textlast steckt am Handy**, und zwar als *Dauertext*: Zeilen, die die ganze Runde über stehen bleiben (Erklär-Absätze unter dem Stick, Standard-Hinweise, wenn gerade nichts los ist, Untertitel unter Knöpfen).

## Muster in diesem Bereich

- **Dauer-Hinweis als Standardfall:** Wenn nichts passiert, zeigt das Handy einen Erklärsatz statt nichts: „Leichtes allein tragen, Schweres zu zweit an den Enden anpacken.“ (umzug), „Du bist im Wohnzimmer. Minibar (Wohnzimmer) und Kühlschrank (Küche) haben die dicksten Sachen!“ (suess), „Bleib in Bewegung – deine Spuren sind kurz zu sehen!“ (fangen), „Lauf durchs Haus …“ (ttt). → Standardfall = **leer**. Text nur bei einem Ereignis (Gefahr, Feuer, Teil verloren), dann als Symbol und höchstens 2 Wörter.
- **Steuer-Anleitungen am Knopf/Stick**, obwohl Aufwärmrunde bzw. Regelkarte sie schon zeigen: „LAUFEN · Daumen irgendwo aufsetzen“, „AKTION halten: schneiden/löschen“, „GREIFEN halten = tragen“, „loslassen = absetzen“, „LAUFEN · Lampe leuchtet in Laufrichtung“, „ABLEGEN alles fallen lassen“, „im Takt der Trommel tippen“. → Knopf = ein Wort, Stick-Label = „LAUFEN“.
- **Intro-/Rollen-Absätze am Handy** (nicht-Warmup-Spiele): Geisterjagd 4 Sätze je Rolle, Verräter in der Villa 482 Zeichen, Versteckspiel „AUGEN ZU! Nicht auf den Fernseher schauen – die anderen verstecken sich. Handy vibriert, wenn’s losgeht.“ → nur Rolle (🔒), Mitspieler-Namen und Countdown.
- **Weiter-Schritt-Sätze in Koop-Spielen** (grill `grillHint`, umzug, suess): Sie sagen jedes Mal den nächsten Arbeitsschritt als ganzen Satz. → Pfeil-Kette mit Symbolen („→ 🔪“, „→ 🔥“, „→ 🍽️“, „→ 🛎️“).
- **„Schau auf den Fernseher!“ + Satz** auf fast jedem End-, Zuschauer- und Ausgeschieden-Screen (alle 17 Spiele, über 30 Stellen). Dazu oft „Gleich: nächste Runde.“ bzw. „Gleich geht’s weiter – mit neuen Rollen!“. → Titel + eine Zahl (📊), den Rest weglassen. Wo die Zuschauer-Leiste darunter hängt, sagt sie „Wer gewinnt? Tippe!“ schon selbst.
- **Server-Begründungen doppeln die Überschrift:** TV „Die Jäger gewinnen!“ und darunter „Der Geist ist erschöpft – die Jäger gewinnen!“; TTT „Die Unschuldigen gewinnen!“ und darunter „Zeit um – die Unschuldigen haben durchgehalten!“. → Grund als Symbol + 2 Wörter („👻 gebannt“, „⏱ Zeit um“).

## Spiel für Spiel

### fangen – Phantom-Jagd · Textlast heute 3/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/fangen.ts:187` | „Das Phantom ist auf dem TV unsichtbar! Achtet auf Fußspuren – und ruft euch zu, bei wem es warm wird.“ (steht die ganze Runde) | ✂ weg | steht auf der Regelkarte |
| `fangen.ts:11` (`HEAT_TEXT`) | „Kalt ... hier ist niemand.“ / „Lau – irgendwo in der Nähe?“ / „Warm! Es ist ganz nah!“ / „HEISS! Direkt neben dir!“ (klein unter KALT/LAU/WARM/HEISS) | ✂ weg | Farbe + Wort reichen |
| `fangen.ts:108` | „Lauf los! Die Fänger warten noch. Nur DU siehst die Karte.“ · „Achtung – ein Fänger ist ganz nah!“ · „Ein Fänger wird warm ...“ · „Bleib in Bewegung – deine Spuren sind kurz zu sehen!“ | ✏ „🏃 Lauf los!“ · „🔥 NAH!“ · „🌡 warm“ · Standard leer | Ereignis statt Dauertext |
| `fangen.ts:81,114` | „ABLENKUNG / falsche Spur“ | 🔣 „ABLENKUNG“ + 👣 (Abklingzeit als Zahl lassen) | Knopf = ein Wort |
| `fangen.ts:24` | „X hat dich nach 23s erwischt. Dein Kollege läuft noch – Daumen drücken!“ | ✏ „🫳 X · ⏱ 23 s“ | Zahl statt Satz |
| `fangen.ts:33,37` | „X fängt Y · Z entkommt. Gleich: nächste Runde.“ / „X hat Y nach 23s gefangen. Gleich: nächste Runde.“ | ✏ nur Titel + „⏱ 23 s“; „Gleich: nächste Runde“ ✂ | steht am TV |
| `fangen.ts:21` | „Fangen vorbei! / Schau auf den Fernseher!“ | ✏ „🏁 Vorbei“ | Muster TV-Hinweis |

Bleibt (nötig): Rolle PHANTOM/FÄNGER 🔒, Karte nur am Phantom-Handy 🔒, KALT/LAU/WARM/HEISS als Wort + Farbe 👉, Timer/Runde 📊, „Augen zu! 3“ für die Fänger 👉.

### geist – Geisterjagd · Textlast heute 4/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/geist.ts:40-45` (Geist-Intro) | 3–4 Sätze: „Auf dem Fernseher bist du unsichtbar – nur dein Handy zeigt dir, wo du bist.“, „Schleich dich an … BUH! Aber nicht im Lichtkegel …“, „Bei Blitzen sieht dich kurz jeder!“, „Mitgeist: X – ihr spukt zu zweit (grauer Kreis auf der Karte).“ | ✏ „👻 DU BIST DER GEIST!“ + Bild + „👻 + X“ (nur bei Mitgeist) + Countdown | Regelkarte + TV-Chips sagen es |
| `geist.ts:50-55` (Jäger-Intro) | 4 Sätze: Joystick/Lampe, Akku, Brummen, Retten | ✏ „🔦 JÄGER“ + „👻 = X“ + Countdown | dito; TV zeigt „brummt = Geist nah“ |
| `geist.ts:77` | „LAUFEN · Lampe leuchtet in Laufrichtung“ | ✏ „LAUFEN“ | ausprobieren |
| `geist.ts:83` | „BUH! Du liegst vor Schreck am Boden. Ein Mitspieler muss 2 s neben dir stehen!“ | ✏ „😱 BUH! Hilfe rufen!“ | Rettung = Zuruf am Tisch |
| `geist.ts:107` | „GANZ NAH!“ / „kalt ...“ / „hm?“ / „ruhig“ über dem Gänsehaut-Balken | ✏ nur „GANZ NAH!“, sonst leer | Balken + Brummen reichen |
| `geist.ts:137` | „Du = weißer Kreis / Gelb = Jäger / Kegel = Licht“ (Legende neben der Karte) | ✂ weg | Karte erklärt sich |
| `geist.ts:162` | „GEBANNT! Dein Mitgeist spukt weiter.“ · „IM LICHT! WEG HIER!“ · „Blitz! Alle sehen dich!“ · „Buh ... gleich wieder bereit“ · „Unsichtbar – schleich dich an!“ | ✏ „💀 GEBANNT“ · „💡 WEG!“ · „⚡ SICHTBAR!“ · „⏳“ · Standard leer | Ereignis statt Dauertext |
| `server/geist.ts:310-313` (`roundReason`, Handy + TV `GeistScene.ts:426`) | „Der Geist ist erschöpft – die Jäger gewinnen!“ / „Alle Jäger liegen vor Schreck am Boden!“ / „Zeit um – der Geist hat durchgehalten!“ | ✏ „👻 gebannt“ · „😱 alle am Boden“ · „⏱ Zeit um“ | doppelt mit dem Titel |
| `geist.ts:31` | „Geisterjagd vorbei! / Schau auf den Fernseher!“ | ✏ „🏁 Vorbei“ | Muster |

Bleibt (nötig): Rolle Geist/Jäger 🔒, Name des Geists für die Jäger 👉, Akku-/Leben-/Gänsehaut-Balken 📊, „LICHT AN/AUS“, „AKKU LÄDT“ als Knopfzustand 👉.

### ttt – Verräter in der Villa · Textlast heute 5/5 → nachher 2/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/ttt.ts:63-71` (Rollen-Screen) | „Halte den Knopf gedrückt, damit niemand mitliest.“ + Panel mit 4–5 Sätzen (Unschuldige/Verräter-Ziel, Detektiv, Waffen, „💡 Stromausfall: Im Dunkeln zeigt der Fernseher nur Umrisse … Lichtschalter oben links im Raum …“) – insgesamt 482 Zeichen | ✏ Titel + „Runde 2/3“ + Rollen-Knopf + 2 Chips: „🔪 2× Verräter“ · „🎩 X“ (Detektiv); alles andere ✂ | TV zeigt dieselben Chips; Regelkarte vorher |
| `ttt.ts:35` | „Rolle ansehen (gedrückt halten)“ | ✏ „👁 Rolle (halten)“ – wie im Spiel (`ttt.ts:112`) | einheitlich, kürzer |
| `ttt.ts:29,31` (Rolle im Knopf) | „VERRÄTER – mit X“ · „DETEKTIV (alle wissen es)“ · „UNSCHULDIG“ | ✏ „🔪 VERRÄTER + X“ · „🎩 DETEKTIV“ · „😇 UNSCHULDIG“; für Verräter optional „· alle ausknocken“ | Ziel nur dort, wo es geheim ist |
| `ttt.ts:182` | „Stockdunkel! Lichtschalter: oben links im Raum.“ · „Lauf durchs Haus ...“ (Standard) | ✏ „🌑 Schalter ↖“ · Standard leer | Symbol + Pfeil |
| `ttt.ts:159` (Geheimfach Unschuldige) | „Leer. Du bist unschuldig – trau niemandem! Bleib in Gruppen, mach überall Licht und untersuche Ausgeknockte.“ | ✏ nur „Leer.“ | Fach soll nur gleich aussehen |
| `ttt.ts:157` (Geheimfach Detektiv) | „Spurensucher: Untersuche Ausgeknockte mit BENUTZEN. Nach 8 s zeigt der Fernseher die Shirt-Farbe des Täters.“ | ✏ „🔍 Ausgeknockte → 👕 Täter-Farbe 📺“ | Stichpunkt |
| `shared/games.ts:954-957` (`TTT_SHOP.text`) | „Unsichtbare Falle in eine Tür legen: −1 Herz und ausgerutscht.“ · „Ein paar Sekunden unsichtbar auf dem Fernseher.“ · „Im Namen eines anderen etwas „gesehen“ haben ...“ · „Sicherung raus: ein Raum wird dunkel. Gratis, aber mit Abklingzeit.“ | ✏ „🚪 Falle, −1 ♥“ · „👻 kurz unsichtbar“ · „📻 falscher Funkspruch“ · „🌑 Raum dunkel“ | Shop ≠ Lesestoff |
| `ttt.ts:190,133` | „1 Credit – +1 pro Ausgeknocktem“ · „Wo willst du was „gesehen“ haben?“ / „Wo soll das Licht ausgehen?“ | ✏ „🪙 1“ · „Welcher Raum?“ | Zahl statt Satz |
| `server/ttt.ts:443,499,513,535` (`tell`) | „Erwischt! +1 Credit für den Shop.“ · „Kerzenleuchter! Einmal werfen, 2 Schaden.“ · „Spurensucher läuft ... gleich auf dem Fernseher!“ · „Stell dich dafür in eine Tür!“ | ✏ „+1 🪙“ · „🕯 1 Wurf“ · „🔍 läuft … 📺“ · „🚪 In eine Tür!“ | Rückmeldung = Symbol |
| `server/ttt.ts:245,256,260` (`reason`, Handy + TV) | „Zeit um – die Unschuldigen haben durchgehalten!“ / „Alle Unschuldigen ausgeknockt – die Verräter gewinnen!“ | ✏ „⏱ Zeit um“ · „🔪 alle K.O.“ · „😇 Verräter K.O.“ | doppelt mit Titel |
| `ttt.ts:19` | „Ausgeknockt – zuschauen / Psst! Nichts verraten. Schau auf den Fernseher, wer gewinnt.“ | ✏ „💤 K.O. · 🤫“ | ein Wort + Symbol |
| `ttt.ts:216,23` | „Gleich geht’s weiter – mit neuen Rollen!“ · „Du hast 7 Punkte. Schau auf den Fernseher!“ | ✂ · ✏ „⭐ 7“ | Muster |

Bleibt (nötig): Rolle nur beim Halten 🔒, Verräter-Partner 🔒, Herzen/Waffe/Timer 📊, Kontext-Aktion am BENUTZEN (`near`-Label, z. B. „💡 Licht anmachen“) 👉, Shop-Titel + Preis 🔒, „Du warst: X · Verräter: Y“ im Rundenende 📊.

### verstecken – Versteckspiel mit Möbeln · Textlast heute 3/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/verstecken.ts:32-33` | „Du bist SUCHER! / 🙈 Gleich: Augen zu, nicht auf den TV schauen! Dann 🔍 Möbel finden, die keine sind.“ · „Du versteckst dich! / 🪴 Zum passenden Möbel · VERWANDELN · 🔒 EINRASTEN“ | ✏ „🔍 SUCHER“ + „🙈 gleich“ · „🪴 VERSTECKER“ | Regelkarte + TV-Chips |
| `verstecken.ts:53-56` | „AUGEN ZU! Nicht auf den Fernseher schauen – die anderen verstecken sich. [3] Handy vibriert, wenn’s losgeht.“ | ✏ „🙈 AUGEN ZU!“ + große Zahl + „📳“ | Countdown spricht |
| `verstecken.ts:154` | „Falsch geprüft = kurz schwindelig. Achte auf Pfiffe und wackelnde Möbel!“ (dauerhaft) | ✂ weg | Tipp, ausprobieren |
| `server/verstecken.ts:482-489` (`hint`) | „Augen zu! Nicht auf den Fernseher schauen.“ · „Schwindelig ... gleich geht’s weiter.“ · „Lauf zu verdächtigen Möbeln und PRÜFE sie!“ · „Lauf zu einem Möbelstück und drück VERWANDELN!“ | ✏ ✂ · „😵“ · ✂ (Standard) · „🪴 → VERWANDELN“ | Standard leer |
| `shared/verstecken.ts:255-267` (`judgeSpot`) | „Laufende Möbel? Sehr verdächtig!“ · „Du stehst halb in einer Kiste!“ · „Zwei Lampen nebeneinander ist verdächtig!“ · „Lampe im Garten? Eher ungewöhnlich ...“ · „Gut! Jetzt EINRASTEN – sonst wackelst du.“ · „Perfekt getarnt! Nicht bewegen.“ | ✏ „⚠ läuft!“ · „⚠ steckt in Kiste“ · „⚠ 2× Lampe“ · „⚠ Lampe hier?“ · „🔒 EINRASTEN!“ · „✅ getarnt“ | echte Rückmeldung, aber knapp |
| `server/verstecken.ts:184,368,407` (`note`-Toasts) | „Zu langsam! Du bist jetzt eine Kiste.“ · „Die Zeit drängt – du pfeifst automatisch!“ · „Nur eine Lampe. Schwindelig ...“ | ✏ „⏱ jetzt: Kiste“ · „😗 Auto-Pfiff!“ · „✗ Lampe 😵“ | Symbol + Wort |
| `verstecken.ts:131` | „Du bist: Stehlampe (eingerastet)“ / „Noch kein Möbel“ | ✏ „Stehlampe 🔒“ / „?“ | Bild steht daneben |
| `verstecken.ts:39,42,46` | „X hat dich entdeckt. Schau auf den Fernseher!“ · „Du hast insgesamt 3 gefunden · 12 Punkte“ · „Spiel vorbei! / Schau auf den Fernseher!“ | ✏ „🔍 von X“ · „🔍 3 · ⭐ 12“ · „🏁“ | Zahl statt Satz |
| `client/host/VersteckScene.ts:419` | „Gleich kommt die Wertung ...“ · „Die Pfeile zeigen, wer wo war.“ | ✂ weg | Bild erklärt sich |

Bleibt (nötig): Rolle 🔒, Möbel-Bild + Name 🔒, Pfeifen-Abklingzeit + „+2“ 📊, „Noch 3 versteckt · 12 Pkt“ 📊, Tarn-Rückmeldung als Symbol 👉.

### grill – Grill-Chaos · Textlast heute 3/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/grill.ts:44` | „LAUFEN · Daumen irgendwo aufsetzen“ | ✏ „LAUFEN“ | ausprobieren |
| `grill.ts:54-55,114` | NEHMEN „aufheben“ / ABLEGEN „ablegen · kombinieren · servieren“ / AKTION „halten: schneiden/löschen“ | ✂ Unterzeilen; AKTION 🔣 „🔪🧯“ | Knopf = ein Wort |
| `shared/grill.ts:164-176` (`grillHint`, dauerhaft) | „Hol Zutaten aus den Kisten – oder Teller/Gläser vom Stapel!“ · „Zum Schneidebrett – ablegen und AKTION halten!“ · „Ab auf den Grill! (Paprika + Zucchini = Spieß)“ · „Fertig! Auf einen Teller oder ins Glas damit.“ · „Würstchen fertig – ab zur Ausgabe!“ · „Verbrannt! Ab in den Mülleimer.“ … | 🔣 Pfeil-Kette: Standard leer · „→ 🔪“ · „→ 🔥 (🫑+🥒)“ · „→ 🍽️“ · „→ 🛎️“ · „→ 🗑️“ | Weg zeigen, nicht erklären |
| `grill.ts:117-119` | „Gleich geht’s los! Schau auf die Bestellzettel am Fernseher.“ · „Schnippel, schnippel ...“ / „Löschen ...“ · „FEUER! Feuerlöscher holen und AKTION halten!“ | ✂ · ✂ (Fortschritt sieht man) · ✏ „🔥 FEUER! → 🧯“ | Bestellungen stehen auch am Handy |
| `shared/grill.ts:179-189` (`itemLabel`) | „Teller: Würstchen (gegrillt) + Paprika (geschnitten)“ unter dem Bild | ✏ nur Gerichtname, sonst ✂ (Bild reicht) | Bild doppelt Text |
| `grill.ts:39` | „Gemeinsam kochen!“ | 🔣 „👥“ | Badge |
| `grill.ts:24-31` | „Euer Team hat gewonnen! Schau auf den Fernseher.“ · „Knapp verloren – …“ · „2 von 3 Sternen – …“ + „4× serviert · 6× geschnippelt“ | ✏ „🏆“ / „Verloren“ / „★★☆“ + „🍽️ 4 · 🔪 6“ | Muster |

Bleibt (nötig): Bestellungen mit Bild + Zeitbalken 👉, getragenes Teil als Bild 👉, Punkte/Timer/Team-Stand 📊, Feuer-Alarm 👉.

### suess – Süßigkeiten-Klau · Textlast heute 4/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/suess.ts:100` (Standard, fast immer zu sehen) | „Du bist im Wohnzimmer. Minibar (Wohnzimmer) und Kühlschrank (Küche) haben die dicksten Sachen!“ | ✂ weg (höchstens „📍 Wohnzimmer“) | Tipp, ausprobieren |
| `suess.ts:95` | „Wächter: X. Sammelt Süßes und bringt es ins Versteck (Kissenburg oder Zelt)!“ | ✏ „👮 X“ | Regelkarte + TV |
| `suess.ts:96-99` | „Geschnappt! Gleich bist du wieder im Versteck ... 3“ · „Im Versteck – abgeliefert!“ · „Im Versteck bist du sicher. Raus und naschen!“ · „ACHTUNG, Wächter! Ablegen = schneller weg!“ · „Schwer beladen – ab ins Versteck!“ | ✏ „🚨 3“ · „✅ +5“ · „🏠“ · „⚠ WÄCHTER!“ · „🎒 → 🏠“ | Symbol + Wort |
| `suess.ts:150-151` (Wächter, dauerhaft) | „Fang die Naschkatzen, bevor sie genug ins Versteck bringen! Ins Versteck selbst kommst du nicht.“ · „Noch 12 bis die Naschkatzen gewinnen – halte durch! Wer geschnappt wird, verliert seine ganze Beute.“ | ✏ „🍬 noch 12“ (Intro: leer) | 102 Zeichen Dauertext |
| `suess.ts:145-146` | „X: 5 / trägt am meisten (Küche)“ · „Gerade trägt niemand Beute herum.“ | ✏ „🎯 X 🍬5 · Küche“ · „–“ | Stichpunkt |
| `suess.ts:54,119` | „Du bist NASCHKATZE“ · „Du bist WÄCHTER“ | ✏ „🐱 NASCHKATZE“ · „👮 WÄCHTER“ | kürzer |
| `suess.ts:64,89` | ABLEGEN „alles fallen lassen“ · „Taschen leer – volles Tempo“ / „Tempo 70 %“ | ✂ Unterzeile · ✏ „🐢 70 %“ bzw. leer | Balken zeigt Tempo |
| `suess.ts:24-27` | 4 Sieg/Niederlage-Sätze + „Du hast insgesamt 5 Süßes abgeliefert.“ + „Gleich: neue Wächter!“ | ✏ „🏆 Gewonnen!“/„Verloren“ + „🍬 22/30 · du 5“ | Muster |
| `suess.ts:19-20` | „Süßigkeiten-Klau läuft – schau auf den Fernseher!“ u. ä. | ✂ Untertitel | Muster |
| `client/host/SuessScene.ts:218-226` (TV-Intro) | „Der Wächter: X“ · „Alle anderen sind Naschkatzen!“ · „Bringt 30 Süßes ins Versteck.“ · „Volle Taschen machen langsam!“ · „Los in 3 ...“ | 🔣 `factChips`: „👮 X“ · „🍬 30 → 🏠“ · „🎒 = 🐢“ + Countdown-Zahl | wie Geist/Grill-Intro |

Bleibt (nötig): Rolle 🔒, Beute-Zähler + Tempo-Balken 📊, Fortschritt „🍬 12/30“ 📊, Gefahr-Alarm 👉, dickste Beute für Wächter 👉.

### umzug – Umzugschaos · Textlast heute 4/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/umzug.ts:49` | „LAUFEN · Daumen irgendwo aufsetzen“ | ✏ „LAUFEN“ | ausprobieren |
| `umzug.ts:59-60,126,128` | GREIFEN „halten = tragen“ / HALTEN „loslassen = absetzen“ / SPRINT „kurzer Spurt“ / WERFEN „auch durchs Fenster“ / „lieber nicht …“ / „nicht mit Schwerem“ | ✂ alle Unterzeilen (zerbrechlich = rote Färbung lassen) | Knopf = ein Wort |
| `umzug.ts:139` (Standard, fast immer zu sehen) | „Leichtes allein tragen, Schweres zu zweit an den Enden anpacken.“ | ✂ weg | Dauertext |
| `umzug.ts:133-138` | „Gleich geht’s los! Alles muss in den Laster rechts am Haus.“ · „Zieht beide in dieselbe Richtung – längs durch die Tür!“ · „Jemand muss das andere Ende anpacken!“ · „Vorsichtig zum Laster tragen – nicht werfen!“ · „Zum Laster tragen oder in Richtung Laster werfen.“ | ✏ „🚚 →“ · „↔ gleiche Richtung“ · „🏋️ Hilfe!“ · „🥂 nicht werfen“ · ✂ | Symbol + 2 Wörter |
| `umzug.ts:123-124` | „DU TRÄGST/DU HÄLTST · Sofa (zu zweit!)“ / „(zerbrechlich!)“ / „nichts – schnapp dir was!“ | ✏ Name + 🏋️/🥂 · leer bei nichts | Bild steht daneben |
| `umzug.ts:45` | „Gemeinsam ausräumen!“ | 🔣 „👥“ | Badge |
| `umzug.ts:27-37` | „Euer Team war schneller! Schau auf den Fernseher.“ u. ä. + „5× getragen · 2× Schweres geschleppt · 1× zerbrochen“ | ✏ „🏆“/„Verloren“/„★★☆“ + „📦 5 · 🏋️ 2 · 💔 1“ | Muster |
| `client/host/UmzugScene.ts:182` (Countdown-Hilfe) | „📦 → 🚚 · 🏋️ Schweres zu zweit / 🥂 Zerbrechliches nicht werfen!“ | ✏ „📦 → 🚚 · 🏋️ = 👥 · 🥂 ≠ 🤾“ | fast gut; Satzreste raus |

Bleibt (nötig): getragenes Teil 👉, Sterne-Ziele/Punkte/„noch 7“ 📊, Timer 📊.

### koffer – Kofferpacken · Textlast heute 2/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/koffer.ts:69` | „Team mit X – ihr packt abwechselnd“ | ✏ „👥 X“ | kürzer |
| `koffer.ts:76` | „Nächstes:“ + Bild + Name | ✏ nur Bild (Label ✂) | Bild reicht |
| `koffer.ts:155-164` | „Gleich geht’s los! (3)“ · „Rums! Da ist was rausgefallen!“ · „X packt gerade ...“ · „Koffer – wohin damit?“ · „Packt den Kofferraum voll!“ (Standard) | ✏ „3“ · „RUMS! 💥“ · „⏳ X“ · ✂ · ✂ | Standard leer |
| `koffer.ts:58` | „Schau auf den Fernseher!“ | ✂ weg | Muster |
| `client/host/KofferScene.ts:283` | „1:20  Packt den Kofferraum voll!“ (ganze Runde) | ✏ nur Zeit | Dauertext am TV |

Bleibt (nötig): Liter/% 📊, „Bis unters Dach voll!“ als „VOLL!“ 👉, Wer-ist-dran-Abdunkeln 👉.

### turm – Wackelturm · Textlast heute 2/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/turm.ts:66` | „Nächstes:“ + Bild + Name | ✏ nur Bild | Bild reicht |
| `turm.ts:141-152` | „Gleich geht’s los! (3)“ · „Platsch! Teil verloren!“ · „Windböe! Festhalten!“ · „Über dem Ziel – halten!“ · „Stapel bis zum Gipfelkreuz!“ / „Stapel hoch – die Höhe zählt!“ (Standard) | ✏ „3“ · „PLATSCH! −♥“ · „💨 BÖE!“ · „⛰ HALTEN!“ · ✂ | Standard leer |
| `turm.ts:51-53` | „Dein Turm: 14 m / Schau auf den Fernseher!“ · „Schau zu, wie die anderen wackeln ...“ · „Dein Turm ist eingefroren bei 9 m.“ | ✏ „🗼 14 m“ · ✂ · „💀 9 m“ | Zahl statt Satz |

Bleibt (nötig): Höhe „9 / 20 m“, Herzen 📊, Böen-Warnung 👉.

### flieger – Chaos-Cockpit · Textlast heute 2/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/flieger.ts:149` | „Anschnallen! Lies dir dein Cockpit durch – gleich kommen die Anweisungen.“ · „Neues Cockpit! Schnell alles durchlesen ...“ | ✏ „🧑‍✈️ Cockpit ansehen …“ · „🆕 Neues Cockpit!“ | Stichpunkt |
| `flieger.ts:166` | „Warte auf die nächste Anweisung ...“ | ✏ „⏳“ | Wartezustand |
| `server/flieger.ts:197,243-244` (`feedback`) | „Zu spät! Treibstoff verloren“ · „Treffer! Höhenruder war gefragt“ · „X hat's erledigt!“ | ✏ „⛽ −“ · „✅ Treffer!“ · „✅ X“ | Rückmeldung = Symbol |
| `flieger.ts:20,24,27` | „Angedockt: Mond. Gleich gibt’s ein neues Cockpit!“ · „Der Treibstoff ist alle ... Schau auf den Fernseher!“ | ✏ „🛬 Mond“ · „⛽ leer“ | Muster |
| `flieger.ts:171,173` | „Etappe 1/3 · 4/8“ · „Sprit 70%“ | ✏ „🛰 1/3 · ✅ 4/8“ · „⛽ 70 %“ | Symbol |

Bleibt (nötig): die Anweisung selbst (Spielkern) 👉, Zeitbalken, Knopf-/Schalter-Namen 👉. TV-Intro (`FliegerScene.ts:601`) ist schon Symbolform – lassen.

### sprint – Liegestuhl-Sprint · Textlast heute 2/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/sprint.ts:18-20` | „Psst ... es ist 6 Uhr morgens. / Tippe erst, wenn die Sonne aufgeht! / [... warten ...]“ | ✏ Knopf „🌙 NOCH NICHT“, Sätze ✂ | TV sagt „NOCH NICHT tippen“ |
| `sprint.ts:41` | „JETZT! TIPPEN!“ | ✏ „☀️ JETZT!“ | ein Wort |
| `sprint.ts:76-77` | „Keine Liege für dich ...“ · „Deine Punkte: 5“ | ✏ „–“ · „⭐ 5“ | Zahl |
| `client/host/SprintScene.ts:114` | „Liegestuhl-Sprint · Runde 2/3“ | ✏ „Runde 2/3“ | Titel kennt man |

Bleibt (nötig): Fehlstart, eigene ms, Platz 📊.

### drache – Drachenboot · Textlast heute 3/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/drache.ts:134-136` (Auswahl Sensor/Tippen) | „Dein Handy ist das Paddel: fest in die Hand nehmen und im Takt der Trommel kräftig nach hinten durchziehen – alle im Boot gleichzeitig!“ + „Mit Bewegungssensor paddeln“ / „Lieber tippen (ohne Sensor)“ | ✏ Absatz ✂; Knöpfe „📱 Paddeln“ (primär) / „👆 Tippen“ | Marlon: kein „Handy bewegen“-Text |
| `drache.ts:177-178` (dauerhaft) | „📱 Handy wie ein Paddel durchziehen / im Takt der Trommel – alle zugleich!“ + „Lieber tippen“ | ✏ nur Ausschlag-Balken + kleiner Knopf „👆“ | Dauertext |
| `drache.ts:179-180` | „PADDELN! / im Takt der Trommel tippen“ + „Mit Bewegungssensor“ | ✏ „PADDELN!“ + kleiner Knopf „📱“ | Knopf = ein Wort |
| `drache.ts:405` | „RUHE! ✋ Nicht paddeln“ · „SPURT! Schneller!“ · „ENDSPURT! Alles geben!“ | ✏ „✋ RUHE!“ · „SPURT!“ · „ENDSPURT!“ | Kommando = ein Wort |
| `drache.ts:145,244,268` | „Kein Zugriff auf den Sensor – dann wird getippt!“ · „Keine Sensordaten – dann wird getippt!“ | ✏ „📱✗ → 👆“ | ⚠ bleibt, kürzer |
| `drache.ts:428-430` | „🎉 Gewonnen!“ (unter „Gelb gewinnt!“) + „Du warst 82 % im Takt.“ + „Schau auf den Fernseher – dort gibt’s das Zielfoto!“ | ✏ eine Zeile „🎉“/„🌊“ + „🥁 82 %“; TV-Hinweis ✂ | doppelt + Muster |
| `drache.ts:50` | „Das Drachenboot-Rennen läuft – schau auf den Fernseher!“ | ✂ Untertitel | Muster |
| `shared/games.ts:226` (`MINI_HOWTO.drache`) | „Handy wie ein Paddel durchziehen“ · „Ohne Sensor: im Takt tippen“ · „Spurt = schneller, Ruhe = still!“ | ✏ „📱 Paddeln“ · „🥁 SPURT / RUHE hören“ (Zeile 2 ✂) | Silhouette zeigt die Bewegung |

Bleibt (nötig): Sensor-Erlaubnis-Knopf ⚠ (iPhone braucht einen Tipp), Trommel + Bewertung „PERFEKT!/GUT!“ 👉, „Gleich: SPURT!“ 👉, VORN/HINTEN, SYNC 📊.

### kugel / skisprung / teppich – Balance-Board-Spiele · Textlast heute 2/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/balance.ts:25` | „Du bist dran! / Geh zum Balance Board – alles Weitere siehst du am großen Bildschirm.“ | ✏ „⚖️ Du bist dran!“ | Satz ✂ |
| `balance.ts:43-44,65,87` | „Deine Sprünge: 98.5 m · – <br> 120 Punkte“ · „Du kommst noch dran.“ · „Mach dich bereit – du kommst bald!“ · „Deine Zeit: 31.2 s (4 💎)“ · „Deine Wertung: 40.1 s (2× abgestürzt)“ · „Du bist nicht geflogen.“ | ✏ „🎿 98,5 · ⭐ 120“ · „⏳“ · „⚖️ Gleich du!“ · „⏱ 31,2 · 💎 4“ · „⏱ 40,1 · 💀 2“ · „–“ | Zahl statt Satz |
| `balance.ts:33,36,55,58,77,80` | „Schanzen-Springen läuft – schau auf den Fernseher!“ · „120 Punkte – schau auf den Fernseher!“ u. ä. | ✏ nur Zahl bzw. ✂ | Muster |
| `client/host/SkisprungScene.ts:67-70` + `:333-339` | Schritt-Leiste „1 ANLAUF: ruhig mittig · 2 TISCH: abspringen · 3 FLUG: leicht vorn“ **und** gleichzeitig Hinweis „Hocke – ruhig mittig!“ / „Mittig – noch nicht!“ / „Leicht nach vorn!“ | ✏ Leiste nur „1 ⚖️ · 2 ⤴️ · 3 🛫“ (aktiver leuchtet); Hinweis nur „JETZT ABSPRINGEN!“ und „Nicht kippen!“ | sagt dasselbe zweimal |
| `client/host/balanceHud.ts:80-83` | „Kein Balance Board verbunden – am Laptop B drücken.\nErsatz: Pfeiltasten + J“ · „Erkannt! Kurz ruhig stehen bleiben …“ · „Stell dich aufs Balance Board! (8 s)“ | ✏ „⚠ Kein Board: B · Ersatz ←→ J“ · „✓ Ruhig stehen …“ · „⚖️ Aufs Board! 8“ | ⚠ bleibt, kürzer |
| `client/host/balanceBoard.ts:210,297-298` (nur Laptop-Leiste) | „Dieser Browser kann kein WebHID – bitte Chrome oder Edge am Laptop nehmen.“ · „⚠️ Wenige Messwerte – Funk wackelt: Board näher an den Laptop, frische Batterien“ | ✏ „⚠ Nur Chrome/Edge“ · „⚠ Funk schwach: näher/🔋“ | Bediener-Text, niedrige Priorität |

Bleibt (nötig): „JETZT ABSPRINGEN!“ (Timing) 👉, Lehn-Ziel im Board-Kasten 👉, „⬆️ Gas · ↪️ drehen · 🛑 bremsen“ in den ersten 9 s (Kugel, Symbolform – ungewohnte Eingabe), Rekord-Tafel 📊.

### blitz – Blitz-Chaos · Textlast heute 2/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/blitz.ts:515` | „GLEICH … / Befehl lesen, sofort loslegen!“ | ✏ nur „GLEICH …“ | Regelkarte |
| `blitz.ts:512` + `:141` | „Für SCHÜTTELN/KIPPEN den Sensor erlauben“ + Knopf „📳 Sensor erlauben“ | ✏ nur der Knopf | ⚠ Knopf reicht |
| `blitz.ts:519` | „SCHNELLER! / Tempo 3 – alles wird kürzer“ | ✏ „SCHNELLER! ⚡⚡⚡“ | Symbol |
| `blitz.ts:522` | „👆 ohne Sensor: Finger benutzen“ · „📳 Sensor an“ | 🔣 „👆“ · „📳“ | Symbol |
| `blitz.ts:531` | „Gnade – alle daneben!“ · „Übung – zählt nicht“ | ✏ „Gnade!“ · „Übung“ | Stempel kurz |
| `blitz.ts:94` | „💔 RAUS! / Runde 7 · 12 Punkte / Tipp unten, wer übrig bleibt!“ | ✏ „💔 RAUS · R7 · ★ 12“; letzte Zeile ✂ | Zuschauer-Leiste sagt es |
| `blitz.ts:79,109` | „Blitz-Chaos läuft – schau auf den Fernseher!“ · „Du hast das Blitz-Chaos überstanden!“ | ✂ | Muster / doppelt |
| `shared/blitz.ts:79,81,91` (Befehl-Unterzeile) | „Wisch die Fliegen weg“ · „Wisch das Fenster sauber“ · „Im Kreis wischen, Pfeil folgen“ | ✏ „Wegwischen“ · „Sauber wischen“ · „Im Kreis wischen“ | Befehle nötig, aber kürzer |
| `client/host/BlitzScene.ts:408` | „GNADE! / Alle daneben – niemand fliegt raus“ | ✏ „GNADE! · keiner raus“ | kürzer |

Bleibt (nötig): Befehl groß (Spielkern) 👉, die übrigen Unterzeilen aus `BLITZ_MICROS` (alle ≤ 27 Zeichen, „Welche FARBE hat das Wort?“ ist die Falle des Spiels), Herzen/Punkte/Tempo 📊, ✓/✗-Stempel.

### kartoffel – Heiße Kartoffel · Textlast heute 2/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/kartoffel.ts:365-366` | „GLEICH HEISS! / Wisch sie zur Seite weiter“ | ✏ „GLEICH HEISS!“ + „◀ 🥔 ▶“ | Symbol |
| `kartoffel.ts:370,374,377,380,384` | „Autsch – verbrannt!“ · „aus dem Feuer“ · „auf die Kartoffel tippen“ · „LAUWARM – weg damit!“ · „frisch aus dem Feuer“ | ✂ · ✂ · 🔣 „👆“ · ✏ nur „LAUWARM“ · ✂ | große Zeile reicht |
| `kartoffel.ts:174,217` (Toasts) | „Erst pusten! Tippen!“ · „Zur Seite wischen!“ | ✏ „👆 Pusten!“ · „◀ ▶“ | kürzer |
| `kartoffel.ts:104` | „↖ Bogen: Name“ / „Bogen: Name ↗“ | ✏ „⤴ Name“ | Symbol |
| `kartoffel.ts:41` | „Raus in Runde 4 · 12 Würfe / Tipp unten, wer am Ende noch kühle Finger hat!“ | ✏ „R4 · 🥔 12“; letzte Zeile ✂ | Zuschauer-Leiste sagt es |
| `kartoffel.ts:27,80` | „Die Kartoffel kreist – schau auf den Fernseher!“ · „Nur du hast noch kühle Finger!“ · „Gleich kommt das Ergebnis.“ | ✂ | Muster / doppelt |
| `client/host/KartoffelScene.ts:158,374` | „frisch aus dem Feuer“ · „X – in der Übung zählt’s nicht“ | ✂ · ✏ „X · Übung“ | kürzer |

Bleibt (nötig): Nachbar-Chips mit Namen 👉, „SIE KOMMT!“/„PUSTEN! 3×“/„WISCH!“/„GLEICH BEI DIR!“ 👉, „🥔 bei X · 2 ◀“ 👉, Herzen/Würfe 📊. Die Regelkarte (Bogen, 3× pusten) erklärt versteckte Mechaniken – bleibt.

### band – Garagen-Band · Textlast heute 3/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/band.ts:46` | „Heute auf der Bühne: „Titel“ · 120 BPM“ | ✏ „🎵 Titel“ | BPM sagt keinem was |
| `band.ts:52` + `shared/band.ts:40-44` (`desc`) | „Bumm und Tschak – 2 Bahnen, flott“ · „3 Bahnen nach Tonhöhe + Halten“ · „Akkorde schrammeln – 2 Bahnen“ … | 🔣 Bahnen als Striche „▮▮▮“ (+ „✋“ bei Halten), Satz ✂ | Sterne + Bonus stehen schon |
| `band.ts:56` | „★ leicht · ★★★ schwer (Bonus in der Wertung). Ton am TV aufdrehen!“ | ✂ (Handy-Modus: „🔊 laut!“) | Regelkarte „★ = leicht“ + „+15%“ am Knopf |
| `band.ts:96` | „Bereit! Gleich zählt die Band ein – Noten fallen von oben, tippe sie an der Linie.“ | ✏ „✓ Bereit“ | Liste der Band reicht |
| `band.ts:409` (Canvas) | „Die Band zählt ein …“ / „Gleich geht’s los!“ | ✂ (große Zahl reicht) | Countdown spricht |
| `band.ts:34,37` | „Die Band spielt – schau auf den Fernseher!“ · „Die Band hat ausgespielt – schau auf den Fernseher!“ | ✂ Untertitel | Muster |
| `client/host/BandScene.ts:338-339` | „Instrument am Handy wählen! · 2/4 bereit“ · „„Titel“ · 120 BPM · 12 s“ | ✏ „🎸 📱 wählen · ✓ 2/4“ · „🎵 Titel · 12 s“ | Stichpunkt |
| `BandScene.ts:348` | „Kein Ton? Einmal ins TV-Bild klicken oder eine Taste drücken!“ | ✏ „🔇 Klick/Taste = Ton“ | ⚠ bleibt, kürzer |
| `shared/games.ts:218` (`MINI_HOWTO.band`) | „Tippen, wenn die Note ankommt“ · „Lange Noten gedrückt halten“ | ✏ eine Zeile „👆 an der Linie · ✋ lang“ | Notenbahn kennt jeder |

Bleibt (nötig): Instrument-Wahl mit Icon/Name/Sternen/Platz „2/3“ 👉, Bereit-Liste 👉, „PERFEKT!/ZU FRÜH/GEHALTEN!“ (ein Wort) 👉.

### rhythm – Das erste Gespräch · Textlast heute 4/5 → nachher 2/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/rhythmus.ts:75` (Soundcheck, TV) | „Hör auf den Klick vom Fernseher (oder schau auf den Blitz dort) und tippe im Takt mit – mindestens 8-mal. So weiß das Spiel, wie spät der Ton am TV ankommt.“ | ✏ „👂 Klick am TV → mittippen“ | Begründung ✂ |
| `rhythmus.ts:74` (Soundcheck, Handy-Modus) | „🔊 Handy laut! Tippe im Takt zum Klick aus deinem Handy – mind. 8-mal. So passt das Spiel zu deinem Ton (auch mit Kopfhörern).“ | ✏ „🔊 Laut! Zum Klick tippen“ | dito |
| `rhythmus.ts:135-138` | „Dein Takt: 112 ms ✓“ · „Noch ungleichmäßig (±40 ms) – weiter im Takt tippen“ · „3 / 8 Tipps …“ · „Bitte neu einmessen: im Takt tippen.“ · „Noch keine Tipps.“ · „Tippen misst neu – oder gleich „Bereit!““ | ✏ „✓“ · „± 40 – weiter“ · „3/8“ · „↻ neu tippen“ · „0/8“ · leer | Zahl statt Satz |
| `rhythmus.ts:65-68` | „TV-Versatz 140 ms (gespeichert)“ / „TV noch nicht eingemessen“ / „🔊 Dein Ton +80 ms“ | ⇄ nur TV (Handy ✂) | Technikwert |
| `rhythmus.ts:82-83,153` | „Ohne Einmessen weiter“ · „Für alle neu einmessen“ | ✏ „Überspringen“ · „↻ Alle neu“ | Knopf kurz |
| `rhythmus.ts:166` | „Warte auf Anna, Ben …“ / „Gleich geht’s los!“ | ✏ „⏳ Anna, Ben“ | Muster Warten |
| `rhythmus.ts:580,597` (Canvas/Kopf) | „Im Takt bleiben …“ / „Gleich geht’s los …“ | ✂ (große Zahl reicht) | Countdown spricht |
| `rhythmus.ts:598` | „Du redest: „Urlaub““ · „Ben redet – nick mit!“ | ✏ „💬 Du: Urlaub“ · „👂 Ben“ | Story ok, kürzer |
| `rhythmus.ts:52,57` | „Schau auf den Fernseher!“ | ✂ | Muster |
| `client/host/RhythmusScene.ts:285-286` | „Tippt am Handy im Takt zum Klick (oder zum Blitz hier).“ · „Ton-Versatz: 140 ms (gespeichert)“ | ✏ „📱👆 im Takt zum Klick“ · „🔊 140 ms“ | Stichpunkt |
| `RhythmusScene.ts:305` | „Neu einmessen: alle tippen 8x im Takt“ · „Fertig? Am Handy „Bereit!““ · „Ton am TV aus – einmal klicken oder Taste drücken!“ | ✏ „↻ 8× tippen“ · „📱 Bereit?“ · „🔇 Klick/Taste = Ton“ | ⚠ bleibt, kürzer |
| `RhythmusScene.ts:315` | „Vorbei! Beste Trefferquote: 87 %“ | ✏ „🎯 87 %“ | Zahl |

Bleibt (nötig): TIPP-Fläche + Zähler 3/8 👉 (Einmessen ist echt nötig: ohne Satz tippt man sonst ins Leere – die eine Zeile „Klick am TV → mittippen“ muss bleiben), „Bereit!“ 👉, Name/Stand je Spieler am TV 📊, „HALTEN“ auf langen Noten (versteckte Mechanik, alternativ ✋), „LOS!“ am Ende des Balkens 👉.

### Spielübergreifend in diesem Bereich: Untertitel & Ergebnis
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `server/blitz.ts:303-307`, `server/kartoffel.ts:348-352` | „X übersteht das Blitz-Chaos!“ · „Rundenlimit – Leben und Punkte entscheiden.“ · „X hat als Einzige(r) noch kühle Finger!“ | ✏ „🏆 X · ❤ 2“ · „⏱ Limit · ❤ + ★“ · „🏆 X · 🥔 18“ | Ergebnis-Regel |
| `server/band.ts:243`, `server/rhythm.ts:399,407` | „Solider Auftritt – die Nachbarn wippen mit.“ · „Ihr redet, als würdet ihr euch ewig kennen.“ · „Ein bisschen holprig – aber charmant.“ | ✏ „🎯 78 % · 🔥 12“ (Flavor nur, wenn kein Platz für Zahl) | Ergebnis-Regel |
| `server/sprint.ts:124`, `server/skisprung.ts:288` | „🏆 X kriegt die beste Liege!“ · „Schanzenrekord: X mit 112.5 m“ | ✏ „🏆 X · 182 ms“ · „🏆 X · 112,5 m“ | Muster „🏆 Name · Zahl“ |
| `shared/games.ts:57,78,92,109` (`tagline`) | „Nachts Süßes klauen – aber je voller die Taschen, desto langsamer!“ (66) · „Jedes Handy ein Instrument – bleibt im Takt, dann bebt die Garage!“ (66) · „Wisch sie weiter, bevor sie platzt – wer verbrennt sich die Finger?“ (66) · „Das Phantom ist unsichtbar – nur sein Handy kennt die Karte!“ (60) | ✏ „Süßes klauen – volle Taschen = langsam“ · „Jedes Handy ein Instrument“ · „Weiterwischen, bevor sie platzt!“ · „Das Phantom ist unsichtbar!“ | Roulette/Brett-Karte, ≤ 40 |
| `shared/games.ts:177-206` (`MINI_HOWTO` ttt/verstecken/fangen/geist/grill/suess/umzug) | erste Steuer-Zeile jeweils „Stick: laufen“ | ✂, wo eine 3. Zeile Wichtigeres sagt (Silhouette zeigt den Stick ohnehin) | selbsterklärend |

## Top 10 dieses Bereichs (größte Wirkung für Marlon, absteigend)

1. **Verräter in der Villa – Rollen-Screen** (`ttt.ts:63-71`, 482 Zeichen) → Rollen-Knopf + „🔪 2× Verräter“ + „🎩 X“. Dazu Shop-Texte (`games.ts:954-957`) und Geheimfach-Tipps (`ttt.ts:157,159`) auf Stichpunkte.
2. **Geisterjagd – Intro am Handy** (`geist.ts:40-55`, je Rolle 4 Sätze) → Rolle + Name + Countdown; im Spiel Legende ✂, „BUH! Du liegst …“ → „😱 BUH! Hilfe rufen!“.
3. **Dauer-Hinweise standardmäßig leer**: suess (`suess.ts:100,150-151` – 88 bzw. 102 Zeichen, fast immer zu sehen), umzug (`umzug.ts:139`), fangen (`fangen.ts:108,187`), ttt (`ttt.ts:182`), verstecken (`verstecken.ts:154`), koffer/turm (Standard-Meldung).
4. **Grill/Umzug: Knopf-Unterzeilen + Stick-Label weg** (`grill.ts:44,54-55,114`, `umzug.ts:49,59-60,126,128`) und `grillHint` als Pfeil-Kette (`shared/grill.ts:164-176`).
5. **„Schau auf den Fernseher!“ auf End-/Zuschauer-/Raus-Screens** aller 17 Spiele → Titel + eine Zahl; „Tipp unten, wer …“ ✂ (die Zuschauer-Leiste sagt es selbst).
6. **Rhythmus-Soundcheck** (`rhythmus.ts:74-75,135-138`, TV `RhythmusScene.ts:285-305`) → „👂 Klick am TV → mittippen“ + „3/8“ + „✓“; Versatz-Werte nur am TV.
7. **Drachenboot – Sensor-Auswahl + Dauer-Anleitung** (`drache.ts:134-136,177-180`) → zwei Knöpfe „📱 Paddeln“ / „👆 Tippen“, kein Erklärtext; Kommandos ein Wort.
8. **Versteckspiel** – Augen-zu-Screen, Rollen-Intro und Tarn-Rückmeldung als Symbol + 2 Wörter (`verstecken.ts:32-33,53-56`, `shared/verstecken.ts:255-267`).
9. **Band – Instrument-Wahl** (`band.ts:46,52,56,96`): `desc`-Sätze → Bahnen-Symbol, Hinweis- und Bereit-Satz ✂.
10. **TV-Intro Süßigkeiten-Klau** (`SuessScene.ts:218-226`, 5 Zeilen) auf `factChips` wie bei Geist/Grill; dazu Server-Begründungen (Geist/TTT) als „Symbol + 2 Wörter“, damit TV-Titel und Untertitel nicht dasselbe sagen.

## Risiken / offene Fragen an Marlon (max. 5)

1. **Villa ohne Erklärsätze:** Wer das Spiel zum ersten Mal spielt, weiß dann nicht mehr, wo der Lichtschalter ist (↖) und was das Geheimfach kann. Vorschlag: nur „💡 Schalter ↖“ im Dunkeln und die Shop-Stichpunkte – reicht das, oder soll die Rolle beim Halten zusätzlich ein Ziel-Wort zeigen („🔪 alle K.O.“)?
2. **Grill-Arbeitsschritte als Symbole:** Overcooked-Abläufe (schneiden → grillen → Teller, Spieß aus 🫑+🥒) sind nicht ganz offensichtlich. Ist die Pfeil-Kette („→ 🔪“, „→ 🔥“) genug, oder soll in der Aufwärmrunde der Satz noch einmal stehen bleiben?
3. **Soundcheck:** Ohne die eine Zeile „Klick am TV → mittippen“ tippen Leute ins Leere, und der Versatz wird falsch (dann ist das ganze Rhythmus-Spiel daneben). Diese Zeile bleibt deshalb. Ist „Überspringen“ statt „Ohne Einmessen weiter“ klar genug?
4. **Versteckspiel-Rückmeldung** („halb in einer Kiste“, „2× Lampe“, „Lampe im Garten?“) ist echtes Spiel-Feedback, keine Anleitung. Sie wird nur gekürzt, nicht gestrichen. Passt das so, oder lieber ganz weg und nur 🟢/🟡/🔴?
5. **Drachenboot-Sensor:** Die Auswahl „Sensor oder Tippen“ muss bleiben, weil das iPhone für die Bewegungsdaten einen Tipp braucht. Ohne den Satz „nach hinten durchziehen“ probieren Leute anfangs vielleicht die falsche Richtung. Laut `test:drache` zählt aber auch der erste Schwung, wenn er das Zurückholen war, und die Silhouette der Regelkarte zeigt die Bewegung. Reicht das?
