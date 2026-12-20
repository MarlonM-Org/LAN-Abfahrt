# Quiz-, Kreativ- und Trinkspiele

Geprüft: Handy-Screens `client/controller/screens/{auktion,busfahrer,kingscup,drink,maexchen,wwe,lexikon,lieder,maler,pixel,schaetz,sprueche,stillepost,stirn}.ts`, TV-Szenen dazu, `MINI_HOWTO`/`tagline` in `shared/games.ts`, Ergebnis-Untertitel in `server/`.
Wichtig für alle Vorschläge: Bis auf `lieder` stehen alle diese Spiele in `HANDY_KINDS` (Handy-Modus ohne TV). „⇄ nur TV“ heißt deshalb immer: am Handy über `tvHint(tv, handy)` – im Handy-Modus bleibt die Info am Handy (das prüft `npm run test:handy`).

## Muster in diesem Bereich

- **Abspann-Doppelzeile in 10 Spielen:** „Das war X!“ + „Gleich gibt’s die Auswertung ...“ (Handy und TV), steht meist nur 0,6–0,8 s da → nur der Titel bleibt. Genauso bei den Zuschauern: „Du schaust zu“ + „Schau auf den Fernseher!“ + „Beim nächsten Spiel bist du dabei!“ → nur „👀 Du schaust zu“.
- **Warte-Sätze in ~15 Varianten:** „Warte noch auf 2 ...“, „Danke! Warte auf die anderen ...“, „Eingeloggt! Warte noch auf …“, „Alle haben geboten – Hammer!“, „Fertig! Warte auf die anderen ...“ → einheitlich „✓“ + „⏳ 2“ (Vorschlag: ein Helfer `waitLine(missing)` in `core.ts`).
- **Phasen-Erklärungen, die die Regelkarte wiederholen:** Pixel-Intro („Male es auf 16 × 16 Pixeln – Stift, Eimer, Radierer …“), Sprüche-Intro („Du bekommst zwei Fragen … genau einen Gegner“), Lügen-Lexikon („Erfindet am Handy eine glaubwürdige Antwort!“ am TV **und** „Erfinde eine glaubwürdige Antwort:“ am Handy), „(nicht dein eigenes)“ bei Abstimmungen, obwohl das eigene Bild ohnehin gesperrt ist.
- **TV-Fußzeilen als Satz + VIP-Anleitungen am TV:** „Stimmt am Handy für euer Lieblingsbild! (3/5)“, „3/5 fertig · Fertig am Handy tippen“, „Schritt 2/4 · VIP tippt am Handy auf Weiter“, „Die Künstler! VIP: Weiter am Handy“ → Symbol + Zahl („🗳 3/5“, „✓ 3/5“); der VIP sieht seinen Weiter-Knopf ohnehin.
- **Wertung als Satz:** „+1 Punkt – mit der Mehrheit!“, „Diese Frage gab’s keine Punkte.“, „2 sind auf deine Lüge reingefallen!“, „Deine Punkte: 30“, „Gesamt: 90 Punkte · Platz 2“ → „+1 ⭐“, „+0“, „🎣 2“, „⭐ 90 · #2“.
- **Trinkspiele:** Kartenregeln (Kings Cup) und Frage-Screens (Busfahrer) erklären doppelt – Regel steht gleichzeitig groß am TV und voll am Handy; Warte-Screens mit Witz-Unterzeilen („Bitte nicht ich, bitte nicht ich ...“, „Das kann nichts Gutes bedeuten.“). Werkzeug-Knöpfe als Wörter (Stift/Eimer/Radierer/Zurück/Leeren) statt Symbolen.

## Spiel für Spiel

### hilo – Busfahrer · Textlast heute 4/5 → nachher 2/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/busfahrer.ts:136` | `<h2>` „Höher oder tiefer als eine Sieben – oder gleich?“ | ✏ Kurzform wie am TV: „Höher, tiefer, gleich?“ (bzw. „Rot oder Schwarz?“) | Knöpfe sagen es schon |
| `busfahrer.ts:137` | „Falsch = 2 Schlücke“ | ✂ weg | 2🍺 steht unter der Karte |
| `busfahrer.ts:38,139` | „Ass ist hoch: 2 … 10 · B 11 · D 12 · K 13 · A 14“ | ✏ „A = höchste“ | Nur die strittige Regel |
| `busfahrer.ts:131` | Knopf-Unterzeile „über 7“, „7 bis 9“, „♥ ♦“ | bleibt (ist schon Stichwort) | nötig, kurz |
| `busfahrer.ts:165,174` | „Dein Tipp: HÖHER“ + „Warte auf die anderen … (3/5)“ | ✏ „✓ HÖHER“ + „⏳ 3/5“ | Warte-Satz |
| `busfahrer.ts:184–193` | „Trink 2!“ + „9 ist höher als 7 → HÖHER“ + „Dein Tipp: TIEFER“ + „Bisher: 3 Schlücke“ | ✏ „Trink 2!“ + Karte + „HÖHER · du: TIEFER ✗“ + „🍺 3“ | Begründungssatz unnötig |
| `busfahrer.ts:185` | „Dein Handy war weg – diese Karte zählt nicht.“ | ✏ „📵 zählt nicht“ | ⚠ bleibt, kurz |
| `busfahrer.ts:116` | „Der Bus ist schon voll – beim nächsten Spiel fährst du mit.“ | ✂ weg | Zuschauer-Muster |
| `busfahrer.ts:212–213` | „Gleicher Wert aufgedeckt? Ablegen & Schlücke verteilen!“ + „Meiste Karten am Ende = Busfahrer 🚌“ | ✏ „🃏 = 🔺 → ablegen“ + „🚌 = meiste Karten“ | Stichpunkt; Ablegen kommt eh als Knopf |
| `busfahrer.ts:80` | „Pyramide · Karte 3/10 · Reihe 1 = 1🍺“ | ✏ „🔺 3/10 · 1🍺“ | Kopfzeile |
| `busfahrer.ts:250` | „Gleich die nächste Karte …“ / „2 überlegen noch …“ | ✏ „⏳“ / „⏳ 2“ | Warte-Satz |
| `busfahrer.ts:275–276` | „ABLEGEN · 2🍺 verteilen“ / „PASSEN · behalten“ | ✏ „ABLEGEN 2🍺“ / „PASSEN“ | Knopf ein Wort |
| `busfahrer.ts:315` | „Abgelegt! Ben trinkt 2 Schlücke.“ | ✏ „✓ Ben 🍺2“ | Symbol + Zahl |
| `client/host/BusfahrerScene.ts:919–924` | Deal-Tafel mit 6 Zeilen: „PYRAMIDE!“, „Jeder hat 4 Karten – nur am Handy“, „Gleicher Wert aufgedeckt?“, „Ablegen und Schlücke verteilen“, „unten 1 … Spitze 4“, „Meiste Karten am Ende = BUSFAHRER“ (4,5 s sichtbar) | ✏ 3 Zeilen: „PYRAMIDE!“ · „🃏×4 am Handy“ · „Gleiche Karte → 🍺 verteilen“ · „🚌 = meiste Karten“ | 6 Zeilen in 4,5 s liest keiner |
| `BusfahrerScene.ts:1314` | Banner „PYRAMIDE!“ / „Jeder bekommt 4 Karten“ (+ Sprecher sagt dasselbe) | ✏ nur „PYRAMIDE!“ | Sprecher doppelt |
| `BusfahrerScene.ts:1056,1063` | „als eine Sieben · Ass ist hoch“ / „Grenzen 4 und 9 · gleich = 4 oder 9“ | ✏ „vs. 7 · A hoch“ / „4 ↔ 9“ | Karten liegen daneben |
| `BusfahrerScene.ts:959` | „Falsch = 2 Schlücke“ | ✏ „✗ = 🍺2“ | Symbol |
| `BusfahrerScene.ts:960` | „Warte auf Anna, Ben“ / „Getippt: 3/5“ | ✏ „⏳ Anna, Ben“ / „✓ 3/5“ | Symbol |
| `BusfahrerScene.ts:967` | Begründung „9 ist höher als 7“ unter „HÖHER!“ | ✂ weg | Karte + Antwort reichen; Sprecher |
| `BusfahrerScene.ts:975–985` | „Alle sicher – keiner trinkt!“ / „Trinken je 2 Schlücke:“ / „Sicher: …“ | ✏ „✓ Alle sicher“ / „🍺2: Namen“ / „✓ Namen“ | Stichpunkt |
| `BusfahrerScene.ts:932–934` | „Reihe 2 · Karte 5 von 10“ / „Ablegen = 2 Schlücke verteilen“ | ✏ „5/10“ / „= 🍺2“ | Pyramide zeigt Reihe |
| `BusfahrerScene.ts:945–946` | „Gleich die nächste Karte …“ / „Einer überlegt noch …“ | ✏ „⏳“ / „⏳ 1“ | Warte-Satz |
| `server/busfahrer.ts:246–257` | Untertitel „Keiner musste trinken – der Bus fährt nüchtern weiter!“, „X fährt den Bus (2 Karten übrig, +2 Schlücke).“ | ✏ „🚌 X · 🍺 5“ / „✓ Keiner fährt“ | Ergebnis-Muster |

Bleibt (nötig): 🔒 eigene Handkarten; 👉 Tipp-Knöpfe mit Stichwort-Unterzeile, „Du hast eine Sieben!“, „An wen? 2 Schlücke“, Toast „Anton: Trink 2! 🍺“; 📊 „Trink 2!“/„Sicher!“, Endstation „Du fährst den Bus!“.

### kingscup – Kings Cup · Textlast heute 4/5 → nachher 2/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `shared/kingscup.ts:41–53` (`KINGS_RULES.text`, TV-Aufdecken + Handy) | lange Regelsätze, z. B. „Alle trinken gleichzeitig. Aufhören darf nur, wer vor dir (im Uhrzeigersinn) aufgehört hat.“ | ✏ Kurzformen: 2 „Du wählst, wer trinkt.“ · 3 „Du trinkst.“ · 4 „Hand auf den Boden + tippen! Letzter trinkt.“ · 7 „Hände hoch + tippen! Letzter trinkt.“ · 8 „Kumpel wählen – trinkt einer, trinkt ihr beide.“ · 9 „Reihum reimen. Wer hängt, trinkt.“ · 10 „Reihum was nennen. Wer hängt, trinkt.“ · B „Neue Regel – gilt bis zum Schluss.“ · D „Beantwortest du seine Frage: trinken.“ · K „König: Geweih! Alle rudern + tippen. Letzter trinkt.“ · A „Alle trinken. Stopp erst nach deinem Vordermann.“ | Regel bleibt, halbe Länge |
| `client/controller/screens/kingscup.ts:18,64` | Handy zeigt beim Aufdecken Karte + Titel + vollen Regeltext (TV zeigt ihn groß) | ⇄ Handy nur Karte + Titel; Text per `tvHint('', r.text)` nur im Handy-Modus | TV zeigt es |
| `kingscup.ts:164` | „Karte 3 von 52 – tippen oder nach oben wischen“ | ✏ „Karte 3/52“ | Stapel ist Riesenknopf |
| `kingscup.ts:67` | „X sucht aus, wer trinkt ...“ + „Bitte nicht ich, bitte nicht ich ...“ | ✂ Unterzeile | Flavor am Handy |
| `kingscup.ts:71` | „Du bist der Wikingerkönig!“ + „Mach ein Geweih mit den Händen – und schau, wer zuletzt rudert!“ | ✏ „👑 Du bist König!“ + „🦌 Geweih zeigen!“ | 👉 bleibt, kurz |
| `kingscup.ts:77,84` | „Gleich kommt ein Reimwort – überleg schon mal!“ / „Das kann nichts Gutes bedeuten.“ | ✂ Unterzeilen | Flavor |
| `kingscup.ts:90` | „Der Becher ist leer!“ + „Gleich gibt’s die Auswertung ...“ | ✂ Unterzeile | Abspann-Muster |
| `kingscup.ts:198` | „Du bist der Fragenmeister!“ + „Stell Fragen – wer antwortet, trinkt.“ | ✏ „👑 Du bist Fragenmeister“ | Regel kam beim Aufdecken |
| `kingscup.ts:199` | „Dein Kumpel: X“ | ✏ „💕 X“ | Symbol |
| `kingscup.ts:203,207` | Knopf „Bin auf den Fragenmeister reingefallen“ + Toast „Prost! Strichliste ist aktualisiert.“ | ✏ Knopf „👑 Reingefallen 🍺“ + Toast „🍺 +1“ | Knopf ein Wort |
| `kingscup.ts:212–213` | „Kings Cup beenden“ + Rückfrage „Kings Cup jetzt beenden und Strichliste zeigen?“ | ✏ „Beenden“ + „Beenden?“ | ⚠ Rückfrage bleibt, kurz |
| `kingscup.ts:247–248` | „Hand auf den Boden – und tippen!“ / „Hände hoch – und tippen!“ / Knopf „Gleich ...“ | ✏ „✋ Boden!“ / „🙌 Himmel!“ / „🚣 Rudern!“ + Knopf „⏳“ | Knopf zeigt BODEN etc. |
| `kingscup.ts:288–291` | „Deine Kategorie – alle nennen reihum etwas:“ + Platzhalter „z. B. Tiere“ + „Los geht’s!“ + „Oder nimm einen Vorschlag:“ | ✏ „Kategorie:“ / „Reimwort:“ / „Neue Regel:“ + Knopf „OK“; Vorschlag-Zeile ✂ (Knöpfe sprechen für sich) | Stichpunkt |
| `kingscup.ts:299` | Toast „Schreib etwas – oder tipp einen Vorschlag an.“ | ✏ „Leer? 💡 antippen“ | kurz |
| `kingscup.ts:327–329,353` | „Du bist Schiri: Hat die Person etwas Passendes gesagt?“ + „WEITER ✓“ / „ANNA HAT VERLOREN ✗“ | ✏ „⚖ Passt?“ + „✓ PASST“ / „✗ ANNA TRINKT“ | Kurz |
| `kingscup.ts:354` | „Sag laut ein Reimwort!“ / „Sag laut etwas Passendes!“ / „Hör gut zu ...“ | ✏ „🗣️ Jetzt du!“ / ✂ „Hör gut zu“ | „DU!“ steht schon groß |
| `kingscup.ts:370–371` | „Alle trinken – jetzt!“ + „Du darfst erst aufhören, wenn Anna aufgehört hat.“ / „Du fängst an und darfst aufhören, wann du willst.“ | ✏ „🍺 Trinken!“ + „Stopp nach: Anna“ / „Du startest“ | 👉 bleibt, kurz |
| `kingscup.ts:387,394` | „Dein Kumpel X trinkt – du auch.“ / „Du: 3× getrunken“ | ✏ „💕 wegen X“ / „🍺 3“ | Symbol + Zahl |
| `server/kingscup.ts:163,167,202,246,330` (Ansage-Notizen) | „Ehrensache – ihr wisst selbst, wer gemeint ist.“, „Wer eine Frage von ihm beantwortet, trinkt.“, „Alle haben getrunken.“, „Trinkt einer, trinkt der andere mit.“, „8× gereimt – keiner muss trinken.“ | ✂ die ersten vier; ✏ „✓ 8×“ | Regel stand beim Aufdecken |
| `client/host/KingsCupScene.ts:380` | „Noch keine – zieht einen Buben!“ | ✏ „– (🃏 B)“ | Seitenleiste |
| `KingsCupScene.ts:497` | „Gleich am Handy: BODEN“ | ✂ weg | Countdown groß da |
| `KingsCupScene.ts:515` | „BODEN! 3/5 gedrückt“ | ✏ „3/5“ | Zahl reicht |
| `KingsCupScene.ts:527` | „3/8 · Schiri: Anna“ | ✏ „3/8 · ⚖ Anna“ | Symbol |
| `KingsCupScene.ts:546` | „Alle trinken! Aufhören erst, wenn der Vordermann aufhört.“ (zweizeilig) | ✏ „Stopp nach Vordermann“ | Zeile „X darf aufhören“ + STOP zeigen es |
| `KingsCupScene.ts:458` | „Gleich kommt die Strichliste ...“ | ✂ weg | Abspann-Muster |
| `KingsCupScene.ts:603–604` | „X ist auf den Fragenmeister reingefallen – trink!“ | ✏ „👑 X reingefallen! 🍺“ | Kurz |
| `server/kingscup.ts:228` | Untertitel „52 Karten gezogen – auf den König!“ | ✏ „🍺 X · 7× (meiste)“ | Ergebnis-Muster |

Bleibt (nötig): 👉 „Du bist dran!“ + Stapel, Wahl-Knöpfe, Eingabefeld mit Vorschlags-Knöpfen, BODEN/HIMMEL/RUDERN-Knopf mit Zeit; 📊 „Trink!“/„Glück gehabt!“, Strichliste/Regeln (Handy-Modus); Regel-Titel („Neun ist Reim“).

### nhie – Ich hab noch nie … · Textlast heute 1/5 → nachher 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/drink.ts:12` | „Antwort gespeichert“ + „Warte auf die anderen ...“ | ✏ „✓“ + „⏳“ | Warte-Satz |
| `drink.ts:36` | „Glück gehabt!“ + „3 haben es schon getan.“ | ✏ „Glück gehabt!“ + „🍻 3“ | Zahl reicht |

Bleibt (nötig): 👉 Aussage + zwei Knöpfe; 📊 „Trink 2 Schlücke!“, „Nur Anna – erzähl!“ (TV und Handy; ok, ist der Witz des Spiels).

### bomb – Tick-Tack-Bumm · Textlast heute 2/5 → nachher 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `drink.ts:53` | „Sag laut einen Begriff – dann schnell weitergeben!“ | ✂ weg | Regelkarte + Knopf WEITERGEBEN! |
| `client/host/DrinkScenes.ts:180` | „Begriff sagen – weitergeben!“ | 🔣 „🗣️ → 💣“ | Symbol reicht |
| `drink.ts:69` | „Anna hat die Bombe!“ + „Kategorie: Tiere“ | ✏ „💣 Anna“ + „Tiere“ | Symbol |
| `server/drinkgames.ts:43,129` | Untertitel „Jetzt wisst ihr mehr übereinander ...“ / „BUMM! Wer zögert, trinkt.“ | ✏ „🍺 Anna · 6“ (meiste Schlücke) | Ergebnis-Muster |

Bleibt (nötig): 👉 Kategorie groß + WEITERGEBEN!; 📊 „BUMM!“ + „trink 3 Schlücke!“.

### maexchen – Mäxchen · Textlast heute 3/5 → nachher 2/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/maexchen.ts:174–175` | „Glaubst du das Mäxchen, verlierst du −1 Leben – ohne aufzudecken. Deckst du auf und es stimmt: doppelt!“ | ✏ Knöpfe tragen es: „GLAUBEN −1 ❤“ und „AUFDECKEN! (wahr: −2 ❤)“, Satz ✂ | versteckte Regel → Knopf |
| `maexchen.ts:177` | „Handy schütteln = glauben & würfeln“ / „Becher antippen = würfeln“ | 🔣 „📳 / 👆“ klein am Becher | Regelkarte; ausprobieren |
| `maexchen.ts:172` | „Du beginnst!“ + „Jeder Wert ist erlaubt.“ | ✂ Unterzeile | selbsterklärend |
| `maexchen.ts:248` | „Becher gedrückt halten = heimlich drunter schauen“ | 🔣 wippende Hand „👆👀“ am Becher (siehe Risiken) | Halte-Satz, aber nötig |
| `maexchen.ts:249` | „Muss 53 schlagen:“ / „Sag einen Wert an:“ | ✏ „> 53“ / „Ansagen:“ | Stichpunkt |
| `maexchen.ts:321` | „X muss das Mäxchen glauben – oder aufdecken!“ / „glaubt – oder deckt auf?“ / „beginnt und würfelt …“ | ✏ „X: glauben?“ / „X würfelt …“ | Status knapp |
| `maexchen.ts:329` | „Du bist als Nächstes dran – schau ihm gut ins Gesicht!“ | ✏ „👉 Gleich du!“ | Flavor weg |
| `maexchen.ts:348` | „Y sagte 53 … Trommelwirbel!“ | ✏ „💬 53 🥁“ | Symbol |
| `maexchen.ts:354` | „Wurf 42 · Ansage 53 / Y verliert 1 Leben. Raus!“ | ✏ „🎲 42 · 💬 53“ + „Y −1 ❤ 💀“ | Symbol + Zahl |
| `maexchen.ts:29,30,32` | „Mäxchen läuft – schau auf den Fernseher!“, „Schau auf den Fernseher. / Gleich kommt das Ergebnis.“, „Keine Leben mehr – tipp unten, wer am Ende übrig bleibt.“ | ✂ alle Unterzeilen | Zuschauer-Leiste zeigt Wetten |
| `client/host/MaexScene.ts:394` | „Schütteln = würfeln“ (Tischzeile) | ✂ weg | Regelkarte |
| `MaexScene.ts:452` | Banner „MÄXCHEN?!“ / „Anna behauptet es …“ (+ Sprecher) | ✏ nur „MÄXCHEN?!“ | Sprecher doppelt |
| `server/maexchen.ts:229,255` + Details | „Anna sitzt als Letzte(r) am Tisch! Ben hat 3× erfolgreich geblufft!“; Details „2 Schlücke · 3× geblufft“ (> 16 Z.) | ✏ „🏆 Anna · 🤥 Ben 3×“; Details „🍺2 · 🤥3“ / „❤2 · 🤥3“ | Ergebnis-Muster |

Bleibt (nötig): 🔒 eigene Würfel unter dem Becher; 👉 Wert-Raster + „ANSAGEN: 53“, AUFDECKEN!; 📊 Herzen/Schlücke oben, „Gelogen!/Stimmt!“; TV-Spickzettel „31-65 < Pasch < Mäxchen“ (Rangfolge ist echt unintuitiv).

### wwe – Wer würde eher …? · Textlast heute 1/5 → nachher 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/wwe.ts:112,119` | „Abgestimmt!“ + „Warte noch auf 3 ...“ / „Alle haben abgestimmt!“ | ✏ „✓“ + „⏳ 3“ | Warte-Satz |
| `wwe.ts:140` | „+1 Punkt – mit der Mehrheit!“ / „Kein Punkt diesmal“ / „Deine Punkte: 4“ | ✏ „+1 ⭐“ / „+0“ / „⭐ 4“ | Symbol + Zahl |
| `client/host/WweScene.ts:370` | „Gleich gibt’s die Punkte ...“ | ✂ weg | Abspann-Muster |

Bleibt (nötig): 👉 Frage + Spieler-Knöpfe; 📊 Gewinner, „Das bist DU!“, „Trink 2 Schlücke!“.

### auktion – Flohmarkt-Auktion · Textlast heute 4/5 → nachher 2/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/auktion.ts:146` | „Verdeckt – alle sehen nur, DASS du geboten hast.“ | ✂ weg | Regelkarte („verdeckt“) |
| `auktion.ts:40` | „🍽️ Serie: Teil 2/3 · du hast 1 · 2 = +20 €, 3 = +45 €“ | ✏ „🍽️ 2/3 · du: 1 · +20/+45 €“ | Stichpunkt |
| `auktion.ts:32` | „🤷 Kein Hinweis – Bauchgefühl!“ | ✏ „🤷 kein Hinweis“ | Flavor |
| `shared/auktion.ts:217–231` (`hintText`) | „Zwischen 20 und 40 € wert“, „Mindestens 30 € wert“, „Fälschung – fast nichts wert!“, „Echt – mindestens 30 € wert“ | ✏ „20–40 €“, „≥ 30 €“, „≤ 40 €“, „= 35 €“, „Fälschung!“, „Echt · ≥ 30 €“ (Icons 📏⬆️⬇️ gibt es schon) | Symbol + Zahl |
| `auktion.ts:210,227` | „Gebot ändern“ + „Warte noch auf 2 ...“ / „Alle haben geboten – Hammer!“ | ✏ „Ändern“ + „⏳ 2“ / ✂ | Warte-Satz |
| `auktion.ts:252,260,265` | „Ladenhüter – keiner wollte es.“, „Zuschlag! Du hast es!“, „für 45 € (Los bei Gleichstand)“, „Deine Kasse: 120 €“ | ✏ „Ladenhüter“, „Zuschlag! 🎉“, „45 € · 🎲“, „💰 120 €“ | Kurz |
| `auktion.ts:282` | „Schau auf den Fernseher – die Werte kommen!“ / Endstand „Kasse + Wert deiner Fundstücke + Serien-Bonus“ | ✂ beide | Liste darunter zeigt es |
| `auktion.ts:49,63` | Zuschauer-/Abspann-Unterzeilen | ✂ | Muster |
| `client/host/AuktionScene.ts:201` | „FUNDSTÜCK 2/8 · SERIE TELLER 2/3 · 2 = +20 €, 3 = +45 €“ | ✏ „2/8 · 🍽️ 2/3 · +20/+45 €“ | Stichpunkt |
| `AuktionScene.ts:377,392` + Sprecher | Blase „Verkauft an Anna für 45 €!“ + Banner „VERKAUFT! an Anna für 45 €“ + Sprecher „Zum Ersten …“ | ✂ Blase (Banner bleibt) | dreifach |
| `AuktionScene.ts:350` | Banner „GLEICHSTAND!“ / „Das Los entscheidet ...“ (+ Sprecher) | ✏ Unterzeile „🎲“ | Sprecher |
| `AuktionScene.ts:364` | „Keiner? Na gut – Ladenhüter!“ | ✏ „Ladenhüter!“ | kurz |
| `AuktionScene.ts:506` | Schild „keiner wollte es“ unter „Ladenhüter“ | ✂ weg | doppelt |
| `AuktionScene.ts:548` (+ Handy `auktion.ts:366`) | „Keiner hat zwei Teile – kein Bonus!“ | ✏ „Kein Bonus“ | kurz |
| `AuktionScene.ts:575` | „Endstand: Kasse + Ware + Serie“ | ✏ „ENDSTAND“ | Spaltenköpfe sagen es |
| `AuktionScene.ts:161–162` | Abspann-Doppelzeile | ✂ Unterzeile | Muster |

Bleibt (nötig): 🔒 geheimer Hinweis + Notizbuch („📒 Notizen (3)“); 👉 Zahlenfeld, „45 € bieten!“, „Zu wenig Geld“ (⚠); 📊 Kasse, Urteil der Gutachterin, Endstand-Tabelle.

### lexikon – Lügen-Lexikon · Textlast heute 4/5 → nachher 2/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/lexikon.ts:69` | Kopf-Unterzeile „Erfinde eine glaubwürdige Antwort:“ | ✂ weg | Regelkarte + Platzhalter „Deine Lüge …“ |
| `lexikon.ts:73–74` | „🎲 Lüge vorschlagen“ / „Lüge abgeben“ | ✏ „🎲 Vorschlag“ / „Abgeben“ | Knopf ein Wort |
| `lexikon.ts:111` | Toast „Schreib etwas – oder lass dir eine Lüge vorschlagen.“ | ✏ „Leer? 🎲“ | kurz |
| `shared/lexikon.ts:42` | „Zu nah an der Wahrheit – denk dir was anderes aus!“ | ✏ „Zu nah an der Wahrheit!“ | ⚠ bleibt, kurz |
| `lexikon.ts:152,174` | „3/5 Lügen abgegeben“ / „Warte noch auf 2 ...“ | ✏ „✍ 3/5“ / „⏳ 2“ | Symbol |
| `lexikon.ts:164` | „Gleich stehen alle Antworten auf dem Fernseher – such die Wahrheit!“ | ✂ weg | Ankündigung |
| `lexikon.ts:202` | „Tippe auf die Wahrheit! (3/5)“ / „Getippt – umentscheiden geht noch. (3/5)“ | ✏ „Wahrheit? 3/5“ / „✓ 3/5“ | Umentscheiden probiert man |
| `lexikon.ts:243,268,280` | „Schau auf den Fernseher!“, „Die Wahrheit: „…““, „Gerade aufgedeckt: „…““ | ✂ (bleibt im Handy-Modus) | TV zeigt es |
| `lexikon.ts:269–271` | „Leider daneben!“ + „Diese Frage: +150 · Gesamt: 300 Punkte“ | ✏ „✗ Daneben“ + „+150 · ⭐ 300“ | Symbol + Zahl |
| `lexikon.ts:274` | „2 sind auf deine Lüge reingefallen!“ | ✏ „🎣 2 reingefallen“ | kurz |
| `lexikon.ts:278` | „Reingefallen!“ + „„…“ war gelogen – von Anna.“ | ✏ „🪤 Reingefallen! (Anna)“ | kurz |
| `lexikon.ts:295–298` | „Zwischenstand nach Frage 2/3“ + „+150 in dieser Frage“ / „Diese Frage gab’s keine Punkte.“ | ✏ „Frage 2/3“ + „+150“ / „+0“ | Symbol + Zahl |
| `client/host/LexikonScene.ts:164–165` | Kasten „Erfindet am Handy eine glaubwürdige Antwort!“ + „Zu nah an der Wahrheit? Dann neu lügen!“ | ✏ eine Zeile „✍️ Lüge am Handy!“ | Regelkarte |
| `LexikonScene.ts:198` | „3/5 Lügen abgegeben“ | ✏ „✍ 3/5“ | Symbol |
| `LexikonScene.ts:257` | „Welche ist die Wahrheit? Tippt am Handy! (3/5)“ (+ Sprecher) | ✏ „Wahrheit? 🗳 3/5“ | Sprecher sagt es |
| `LexikonScene.ts:284` | „LÜGE 2/5 – WER IST REINGEFALLEN?“ | ✏ „LÜGE 2/5“ | Namen stehen darunter |
| `LexikonScene.ts:316–317` | „Gelogen von Anna +50“ / „Haus-Lüge – das Lexikon war’s!“ | ✏ „✍ Anna +50“ / „🏠 Haus-Lüge“ | wie Handy-Modus |
| `LexikonScene.ts:114` | Banner „LETZTE FRAGE“ / „Alle Punkte ×2!“ (+ Sprecher) | ✏ Unterzeile „×2“ | Sprecher |
| `LexikonScene.ts:103–104,392` | Abspann-Doppelzeile | ✂ Unterzeile | Muster |

Bleibt (nötig): 👉 Frage mit Lücke, Eingabefeld, Antwort-Knöpfe mit „deine“ an der eigenen; 🔒 Lüge-zu-nah-Meldung; 📊 „Richtig! +100“, Platz/Punkte.

### lieder – Guess the Song · Textlast heute 3/5 → nachher 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/lieder.ts:60` | „Reihum kommt je ein Lied aus deinen Genres dran – raten müssen aber alle!“ | ✂ weg | Regelkarte |
| `lieder.ts:117` | „Warte noch auf 2 ...“ / „Alle sind bereit!“ | ✏ „⏳ 2“ / ✂ | Warte-Satz |
| `lieder.ts:129–131` | „Deine Genres kommen in“ + „Erst 4 Antworten, später 6, am Ende 8. Schnell sein lohnt sich!“ | ✏ „Deine Runden:“; Satz ✂ | Regelkarte („Schneller = mehr“) |
| `lieder.ts:168,191` | „Welcher Song läuft?“ / „Eingeloggt! Warte noch auf 2 ...“ | ✂ / ✏ „✓ ⏳ 2“ | Knöpfe selbsterklärend |
| `lieder.ts:229–231` | „Leider falsch“, „2,3 s – Schnellste:r! ⚡“, „Du hattest: …“, „Platz 2 · 14 Punkte“ | ✏ „✗“, „⚡ 2,3 s 🥇“, „✗ …“, „#2 · ⭐ 14“ | Symbol + Zahl |
| `lieder.ts:29,42` | „Du hörst zu“ + „Schau auf den Fernseher!“; Abspann | ✂ Unterzeilen | Muster |
| `client/host/LiederScene.ts:389` | „Wählt am Handy je 2 Genres – reihum kommt eins von jedem dran!“ | ✏ „🎛️ Genres am Handy wählen“ | Regelkarte |
| `LiederScene.ts:449` | „Los geht’s mit einem Genre von Anna: Rock!“ | ✂ weg | nächster Screen + Sprecher |
| `LiederScene.ts:473` | „4 Antworten am Handy – schnell sein lohnt sich!“ | ✏ „👆 4 · ⚡“ | Regelkarte |
| `LiederScene.ts:470,481` | „Ton aus? Einmal ins TV-Fenster klicken!“ | ✏ „🔇 Ins TV-Bild klicken!“ | ⚠ bleibt, kurz |
| `LiederScene.ts:165` + `server/lieder.ts:90` | „MP3s nach data/lieder/ legen“, „Mehr Genres: eigene MP3s nach data/lieder/<Genre>/ legen“ | ⇄ nur TV/Laptop, nicht im Handy-Abspann (`lieder.ts:42` zeigt `s.note`) | Einrichtungs-Hinweis |
| `shared/games.ts:86` (`tagline`) | „Der Song läuft – tipp den richtigen Titel, bevor die anderen es tun!“ | ✏ „Song erkennen – schneller tippen!“ | kürzer |

Bleibt (nötig): 👉 Genre-Kacheln, Titel-Knöpfe, „🎧 Ohren auf …“; 📊 „Richtig! +5“, Titel/Interpret.

### maler – Montagsmaler live · Textlast heute 3/5 → nachher 2/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/maler.ts:77–81` | „Du bist dran! Was willst du malen?“ + „Die anderen sehen dein Bild live auf dem TV und raten auf ihren Handys. Nicht schreiben – nur malen!“ | ✏ „Wort wählen:“ + „🚫 Keine Buchstaben!“ | Regel bleibt, Rest weg |
| `maler.ts:115–119` | „Gleich wird gemalt – schau auf den TV und tipp los, sobald du’s erkennst!“ | ✂ weg | Regelkarte |
| `maler.ts:130` | „Deine Punkte: 30“ | ✏ „⭐ 30“ | Symbol |
| `maler.ts:414` | „Anna malt – schau auf den TV!“ | ✏ „✏️ Anna“ | kurz |
| `maler.ts:488,492` | „„Haus“ – knapp daneben!“ / „„Haus“ – leider nein“ | ✏ „≈ knapp!“ / ✂ (Liste zeigt ✗ Haus) | doppelt |
| `maler.ts:544` | „2/4 haben’s – schick dem TV ein Emoji!“ | ✏ „✓ 2/4“ | Tipp weg |
| `maler.ts:591–606` | „+30 Punkte als Maler!“, „Keiner hat’s erraten ...“, „Gesamt: 90 Punkte · Platz 2“, „Als Nächstes malt: Anna“, „Das war das letzte Bild!“ | ✏ „+30 ⭐“, „✗ Keiner“, „⭐ 90 · #2“, „Nächster ✏️ Anna“, ✂ letzte | Symbol + Zahl |
| `maler.ts:223–248` (+ `stillepost.ts:217–226`) | Knöpfe „Zurück“ / „Leeren“ → „Sicher?“ | 🔣 „↶“ / „🗑“ → „🗑?“ | Werkzeug als Symbol |
| `maler.ts:298` | Toast „Das Bild ist voll – nimm „Zurück“, um Platz zu machen.“ | ✏ „⚠ Bild voll – ↶“ | ⚠ kurz |
| `maler.ts:53,69` | Zuschauer/Abspann-Unterzeilen | ✂ | Muster |
| `client/host/MalerScene.ts:314` | „Tippt eure Tipps am Handy!“ / „Gleich geht’s los ...“ | ✏ „⌨️ am Handy“ / ✂ | kurz |
| `MalerScene.ts:357–359` | „Anna ist dran!“ + „sucht sich am Handy ein Wort aus –“ + „alle anderen raten gleich mit!“ | ✏ „Anna ist dran!“ + „🤔 wählt ein Wort“ | Regelkarte |
| `MalerScene.ts:376` | „2/4 haben’s erraten“ | ✏ „✓ 2/4“ | Symbol |
| `MalerScene.ts:380` | „Gleich gibt’s die Auswertung ...“ | ✂ | Muster |

Bleibt (nötig): 🔒 „Du malst: WORT“, Wort-Auswahl; 👉 Muster mit Buchstaben-Lücken, Eingabefeld + „Raten“; 📊 „✓ Richtig!“ + Punkte, aufgelöstes Wort.

### pixel – Pixel-Galerie · Textlast heute 3/5 → nachher 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/pixel.ts:67` | „Male es auf 16 × 16 Pixeln – Stift, Eimer, Radierer. Danach stimmen alle ab!“ / „Gleich geht’s los ...“ | ✂ beide | Regelkarte wortgleich |
| `pixel.ts:85–90` | Knöpfe „Stift“, „Eimer“, „Radierer“, „Zurück“, „Leeren“ | 🔣 „✏️ 🪣 🧽 ↶ 🗑“ | Werkzeug als Symbol |
| `pixel.ts:158` | „Doch noch ändern“ | ✏ „Ändern“ | ein Wort |
| `pixel.ts:167` | Toast „Noch ist die Leinwand leer – male etwas!“ | ✏ „Leer!“ | kurz |
| `pixel.ts:303` | „3/5 fertig · 120/256 Pixel“ / „Warte noch auf 2 ...“ | ✏ „✓ 3/5“ / „⏳ 2“ | Pixelzahl unnötig |
| `pixel.ts:320` | „Tippe auf dein Lieblingsbild (nicht dein eigenes).“ | ✏ „❤ Favorit?“ | eigenes ist gesperrt |
| `pixel.ts:356` | „Danke! Warte auf die anderen ...“ | ✏ „✓ ⏳“ | Warte-Satz |
| `pixel.ts:388–390` | „+2 Stimmen!“ / „Keine Stimme diesmal“ / „Publikumsliebling der Runde!“ / „Schau auf den Fernseher!“ | ✏ „+2 ❤“ / „0 ❤“ / „👑 Liebling!“ / ✂ | Symbol + Zahl |
| `pixel.ts:405–407` | „Nach Runde 2/3“ + „5 Stimmen“ + „Platz 2 von 5“ | ✏ „Runde 2/3 · ❤ 5 · #2“ | eine Zeile |
| `pixel.ts:26,43` | Zuschauer/Abspann-Unterzeilen | ✂ | Muster |
| `client/host/PixelScene.ts:120–121` | „Malt am Handy auf 16 × 16 Pixeln. Danach stimmt ihr in der Vernissage für euer Lieblingsbild!“ / „Neues Thema, neues Glück – Pinsel bereit!“ | ✂ (Thema steht groß) | Regelkarte; > 60 Z. |
| `PixelScene.ts:195` | „Stimmt am Handy für euer Lieblingsbild! (3/5)“ / „Die Künstler! VIP: Weiter am Handy“ | ✏ „❤ am Handy · 3/5“ / „Die Künstler!“ | VIP sieht Knopf |
| `PixelScene.ts:100` | Abspann-Unterzeile | ✂ | Muster |

Bleibt (nötig): 👉 Thema groß, Leinwand, Palette, „Fertig!“; 📊 eigene Stimmen, Galerie.

### schaetz – Schätzkönig · Textlast heute 4/5 → nachher 2/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/schaetz.ts:184` | „Tipp auf die Karte, die am nächsten dran ist – **ohne drüber**. Eigene Karte geht auch!“ | ✏ „🪙 Nächste – nicht drüber!“ | Regel bleibt (unintuitiv), kurz |
| `schaetz.ts:177` | „Alle zu hoch“ + „kleiner als jede Karte“ | ✏ nur „Alle zu hoch“ | doppelt |
| `schaetz.ts:188,189,213` | „Chips zurücknehmen“, „Deine Schätzung: 1.200“, „Chips übrig: ● ●“ / „Fertig! Warte auf die anderen ...“ | ✏ „↶ Chips“, „Du: 1.200“, „🪙 ● ●“ / „✓ ⏳“ | Symbol |
| `schaetz.ts:37` | „Die Karten werden sortiert ...“ + „Gleich setzt du deine Chips.“ | ✏ „⏳“ (Unterzeile ✂) | Ankündigung |
| `schaetz.ts:42` | Befragter: „Jetzt du: Sag dem VIP die Wahrheit!“ + „Wie viel ist es wirklich?“; andere: „Der VIP tippt die richtige Zahl ein ...“ + „Frag Anna!“ | ✏ Befragter „🗣️ Sag dem VIP die echte Zahl!“; andere „⏳ VIP tippt“ | 👉 bleibt, kurz |
| `schaetz.ts:77` | „Es geht um dich: Tipp ehrlich die echte Zahl ein.“ / „VIP: Frag Anna und tipp die richtige Zahl ein.“ | ✏ „Echte Zahl (frag Anna)“ | kurz |
| `schaetz.ts:45` | „Trommelwirbel ...“ + „Schau auf den Fernseher!“ | ✏ „🥁“ | Muster |
| `schaetz.ts:82` | „Schätzung abgeben“ | ✏ „Abgeben“ | ein Wort |
| `schaetz.ts:152` | „Warte noch auf 2 ...“ / „Alle haben geschätzt!“ | ✏ „⏳ 2“ / ✂ | Warte-Satz |
| `schaetz.ts:252–258` | „Die richtige Antwort“, „Du hast 1.200 geschätzt.“, „+3 Punkte!“ / „Diesmal keine Punkte“, „Deine Karte gewinnt (+3) · 2 Chips richtig gesetzt“, „Deine Punkte: 8“ | ✏ ✂ / „Du: 1.200“ / „+3 ⭐“ / „+0“ / „👑 +3 · 🪙×2 ✓“ / „⭐ 8“ | Symbol + Zahl |
| `schaetz.ts:252` | „Keine Auflösung – der Median zählt“ | ✏ „≈ Median“ | ⚠ bleibt, kurz |
| `schaetz.ts:271` | „Zwischenstand nach Frage 2/5“ | ✏ „Frage 2/5“ | kurz |
| `client/host/SchaetzScene.ts:388–389` | „Zahl am Handy eintippen!“ + „Antwort in Metern“ | ✏ nur „in Metern“ / „Jahreszahl“ | Einheit ist die Info |
| `SchaetzScene.ts:420` | „Anna darf mitschätzen – und bluffen!“ | ✏ „🤥 Anna schätzt mit“ | kurz |
| `SchaetzScene.ts:578–579` | „Die Schätzungen – von klein nach groß“ / „2 Chips setzen: nächste Karte ohne drüber! (3/5)“ | ✂ / ✏ „🪙🪙 nicht drüber! · 3/5“ | Symbol |
| `SchaetzScene.ts:584` | „VIP: frag Anna und tipp die Zahl ein!“ | ✏ „⏳ VIP: Zahl von Anna“ | kurz |
| `SchaetzScene.ts:337` | Banner „VOLLTREFFER!“ / „genau richtig geschätzt“ | ✏ nur „VOLLTREFFER!“ | doppelt |
| `SchaetzScene.ts:600` | „Keine Chips auf der richtigen Karte!“ | ✏ „🪙 ✗ Keiner“ | kurz |
| `schaetz.ts:29,51` + `SchaetzScene.ts:297` | Zuschauer/Abspann-Unterzeilen | ✂ | Muster |

Bleibt (nötig): 👉 Frage, Zahlenfeld mit Einheit, Karten mit ×-Quote; 📊 richtige Zahl groß, Gewinne; ⚠ Median-Hinweis.

### sprueche – Sprüche-Duell · Textlast heute 4/5 → nachher 2/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/sprueche.ts:76` | „Du bekommst zwei Fragen. Schreib die lustigste Antwort – jede Frage hat genau einen Gegner.“ | ✂ weg | Regelkarte |
| `sprueche.ts:75` | Finale: „Alle beantworten dieselbe Frage. Danach hat jeder 3 Stimmen!“ | ✏ „Alle: eine Frage · 3 ❤“ | Finale weicht ab, kurz |
| `sprueche.ts:93` | „Vervollständige:“ + „Sicherheits-Spruch“ | ✂ / ✏ „🎲 Vorschlag“ | Lücke ist sichtbar |
| `sprueche.ts:129` | Toast „Schreib etwas – oder nimm einen Sicherheits-Spruch.“ | ✏ „Leer? 🎲“ | kurz |
| `sprueche.ts:162–172` | „Alles beantwortet!“ + „Warte noch auf 2 ...“ + „Gleich wird abgestimmt – schau dann auf den Fernseher.“ | ✏ „✓“ + „⏳ 2“; Satz ✂ | Warte-Satz |
| `sprueche.ts:212–217` | „Das ist dein Duell – Daumen drücken!“, „Du schaust bei diesem Duell zu.“, „Danke! Warte auf die anderen ...“, „Welche Antwort ist lustiger?“ | ✏ „🤞 Dein Duell“, „👀“, „✓“, „Lustiger?“ | kurz |
| `sprueche.ts:259,271,289` | „Höchstens 3 Stimmen – tipp eine an, um sie zurückzunehmen.“, „Tippe mindestens eine Antwort an.“, „Deine Favoriten: 1/3 Stimmen“ | ✏ „Max. 3 ❤“, „Mind. 1 ❤“, „❤ 1/3“ | Symbol + Zahl |
| `sprueche.ts:312–326` | „2 Stimmen für deinen Spruch“, „Schau auf den Fernseher!“, „Deine Punkte: 500“ | ✏ „🗳 2“, ✂, „⭐ 500“ | Symbol + Zahl |
| `sprueche.ts:340–345` | „Zwischenstand nach Runde 1“ + „+200 in dieser Runde“ / „Diese Runde gab’s keine Punkte.“ | ✏ „Runde 1“ + „+200“ / „+0“ | kurz |
| `sprueche.ts:25,43` | Zuschauer/Abspann-Unterzeilen | ✂ | Muster |
| `client/host/SpruecheScene.ts:239` | „Jeder bekommt 2 Fragen, jede Frage hat 2 Autoren.“ / Finale „Alle beantworten dieselbe Frage – jeder hat 3 Stimmen!“ | ✂ / ✏ „Eine Frage für alle · 3 ❤“ | Regelkarte |
| `SpruecheScene.ts:281` | „3/5 fertig · Antworten am Handy tippen“ | ✏ „✍ 3/5“ | Symbol |
| `SpruecheScene.ts:380,384` | „Stimmt am Handy ab! (3/5)“ + „Wer was geschrieben hat, bleibt bis zur Auflösung geheim.“ | ✏ „🗳 3/5“; Satz ✂ | selbstverständlich |
| `SpruecheScene.ts:462` | „Bis zu 3 Stimmen am Handy verteilen! (3/5 fertig)“ | ✏ „❤×3 · 3/5“ | Symbol |
| `server/sprueche.ts:285–287` | „Bester Spruch: „…“ von Anna“ / „Punkte gab’s für jede Stimme.“ | ✏ „😂 Anna · „…““ / „🗳 Keine Stimmen“ | Ergebnis-Muster |

Bleibt (nötig): 👉 Frage mit Lücke, Eingabefeld, Antwort-Knöpfe; 📊 „+300“, „ABRÄUMER!“, „Duell gewonnen!“, Punkte ×N.

### stillepost – Stille Post mit Bildern · Textlast heute 3/5 → nachher 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/stillepost.ts:100` | „Schreib einen Satz, den jemand malen soll!“ / „Was ist auf dem Bild zu sehen?“ | ✏ „✍️ Satz zum Malen“ / „Was ist das?“ | Stichpunkt |
| `stillepost.ts:102–103` | Platzhalter „z. B. Ein Ritter hat Angst vor einer Maus“ / Knopf „Zufällig“ | ✏ Platzhalter „…“; Knopf „🎲“ | 🎲 reicht als Hilfe |
| `stillepost.ts:122` | Toast „Schreib etwas – oder tippe auf „Zufällig“.“ / „Schreib, was du siehst!“ | ✏ „Leer? 🎲“ / „Leer!“ | kurz |
| `stillepost.ts:67,88` | „Doch noch ändern“ / „Warte noch auf 2 ...“ | ✏ „Ändern“ / „⏳ 2“ | Warte-Satz |
| `stillepost.ts:287` | Toast „Das Bild ist voll – nimm „Zurück“, um Platz zu machen.“ | ✏ „⚠ Bild voll – ↶“ | ⚠ kurz |
| `stillepost.ts:404` | „Schau auf den Fernseher!“ (Vorführung) | ✂ | TV zeigt es |
| `stillepost.ts:420,457` | „Tippe auf deinen Favoriten (nicht deinen eigenen).“ / „Danke! Warte auf die anderen ...“ | ✂ / „✓ ⏳“ | eigener gesperrt |
| `stillepost.ts:472–475` | „+2 Likes für dich!“ / „Keine Likes diesmal“ / „Insgesamt: 5 Likes“ | ✏ „+2 ❤“ / „0 ❤“ / „❤ 5“ | Symbol + Zahl |
| `stillepost.ts:28,43` | Zuschauer/Abspann-Unterzeilen | ✂ | Muster |
| `client/host/StillepostScene.ts:209` | „3/5 fertig · Fertig am Handy tippen“ | ✏ „✓ 3/5“ | Symbol |
| `StillepostScene.ts:222` | „Schritt 2/4 · VIP tippt am Handy auf Weiter“ | ✏ „Schritt 2/4“ | VIP sieht Knopf |
| `StillepostScene.ts:292` | „Stimmt am Handy ab: Was war am besten? (3/5)“ / „Die Likes! VIP: weiter zur nächsten Kette“ | ✏ „❤ Favorit? 3/5“ / „Die Likes!“ | kurz |
| `StillepostScene.ts:143` | „Gleich gibt’s die Likes ...“ | ✂ | Muster |

Bleibt (nötig): 👉 Text/Bild der Vorgänger, Leinwand, „Fertig!“; 📊 Likes. TV-Aufgaben „Schreibt einen Satz!/Malt, was ihr lest!/Beschreibt das Bild!“ sind schon kurz.

### stirn – Stirnraten · Textlast heute 4/5 → nachher 2/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/stirn.ts:224` | „Handy **quer an die Stirn**, Display zu den anderen. Dein Team erklärt – du rätst laut.“ | ✏ „📱 Quer an die Stirn!“ (Bild 🙆 ist schon da) | Kipp-/Halte-Anleitung |
| `stirn.ts:221,233` | Modus-Knöpfe „📱 Kippen · ⬇ richtig · ⬆ weiter“, „👆 Tippen · rechte Hand ✓ · linke ↷“ | bleibt (Symbole), ggf. „rechts ✓ · links ↷“ | einzige Stelle neben Karte |
| `stirn.ts:381` | Countdown-Unterzeile „An die Stirn – Display nach außen!“ | ✂ weg | zeigt nach außen, Rater sieht es nicht |
| `stirn.ts:406` | unter dem Begriff „⬇ richtig · ⬆ weiter“ | ✂ weg | lesen nur die Erklärer |
| `stirn.ts:410` | „Gerade an die Stirn halten …“ / „Sensor startet …“ | ✏ „📱 gerade halten“ / „⏳“ | kurz |
| `stirn.ts:260` | Toast „Kein Sensor-Zugriff – du tippst an der Stirn.“ | ✏ „⚠ Kein Sensor → 👆 Tippen“ | ⚠ kurz |
| `stirn.ts:450` | „Nicht das Wort sagen – keine Teilwörter!“ / „Psst – nicht verraten!“ | ✏ „🤐 Kein Teilwort!“ / „🤫“ | Regel bleibt kurz |
| `stirn.ts:482` (+ `577`) | „✓ 3 erraten · ↷ 1 weiter“ | ✏ „✓ 3 · ↷ 1“ | Symbole reichen |
| `stirn.ts:493,497` | „Anna hält gleich das Handy an die Stirn“ / „Gleich geht’s los!“ | ✏ „⏳ Anna“ / ✂ (große Zahl) | kurz |
| `stirn.ts:117` | „Welche Begriffe? (Tippen = an/aus)“ | ✏ „Begriffe:“ | ausprobieren |
| `stirn.ts:184` | „Jeder rät mindestens einmal · ≈ 8 min (empfohlen: 3)“ | ✏ „≈ 8 min“ (+ „★“ am empfohlenen Wert) | kürzer |
| `stirn.ts:149` | Toast „Mindestens eine Kategorie bleibt an.“ | ✏ „Mind. 1“ | ⚠ kurz |
| `stirn.ts:200` | „Der VIP wählt gleich die Begriffe – dann geht’s los.“ | ✏ „⏳ VIP wählt“ | Warte-Satz |
| `stirn.ts:529,544` | „Gleich ist das andere Team dran.“ / „Gleich kommt das Ergebnis …“ / „Schau auf den Fernseher …“ | ✂ | Muster |
| `stirn.ts:64` | „Stirnraten läuft – schau auf den Fernseher!“ | ✂ | Muster |
| `client/host/StirnScene.ts:336–337` | „Handy quer an die Stirn, / dann LOS am Handy!“ | ✂ weg | steht am Handy des Raters |
| `StirnScene.ts:320` | „VIP wählt am Handy ...“ | ✏ „⏳ VIP“ | kurz |
| `StirnScene.ts:340` | „Gleich geht’s los!“ | ✂ | Countdown |
| `StirnScene.ts:360` | „Noch nichts erraten ...“ / „Kein Begriff gewertet“ | ✏ „–“ | kurz |
| `server/stirn.ts:252` (Details) | „Gelb: 5 · selbst 3 erraten“ (> 16 Z.) | ✏ „🟡 5 · ✓ 3“ | TV schneidet ab |

Bleibt (nötig): 🔒 Begriff (Erklärer/Gegner), Team-Zugehörigkeit; 👉 „Du rätst!“, LOS!, RICHTIG/WEITER-Knöpfe der Erklärer; 📊 Stand, Liste der Begriffe; Regelkarte mit Kipp-Richtung bleibt die Hauptquelle.

### Regelkarten & Untertitel (kleiner Nachtrag)
- `shared/games.ts:210` `schaetz`-Zeile „2 Chips setzen (außen = ×3/×4)“ → ✏ „🪙🪙 auf die Nächste“ – „außen“ versteht vorher keiner.
- Taglines `shared/games.ts:84,85,87`: ✏ `schaetz` „Schätzen, dann auf die beste Zahl wetten“, `lexikon` „Lügen erfinden, Wahrheit finden“, `maexchen` „Würfeln, ansagen, bluffen!“.

## Top 10 dieses Bereichs

1. **Kings Cup Kartenregeln halbieren + Handy nur Titel** (`shared/kingscup.ts:41–53`, `kingscup.ts:18,64`) – kommt bei jeder der ~52 Karten, steht heute doppelt lang am TV und am Handy.
2. **Ein Warte-Baustein für alle** („✓“ + „⏳ 2“ statt ~15 Sätze wie „Danke! Warte auf die anderen ...“) – trifft alle 15 Spiele.
3. **Abspann- und Zuschauer-Unterzeilen streichen** („Gleich gibt’s die Auswertung ...“, „Schau auf den Fernseher!“, „Beim nächsten Spiel bist du dabei!“) – 10 Spiele, Handy und TV.
4. **Busfahrer Frage-Screen** (`busfahrer.ts:136–139`): Frage-Satz kürzen, „Falsch = …“ und Ass-Tabelle raus – jede Karte, jeder Spieler.
5. **Busfahrer Pyramiden-Start** (`BusfahrerScene.ts:919–924`, `:1314`, `busfahrer.ts:212–213`): 6 TV-Zeilen + Banner + Handy-Sätze → 3 Symbol-Zeilen.
6. **Lügen-Lexikon** Schreib- und Tipp-Phase: TV-Kasten (`LexikonScene.ts:164–165`), Handy-Unterzeile (`lexikon.ts:69`), Tipp-Zeilen (`lexikon.ts:202`, `LexikonScene.ts:257`) und Wertungssätze (`lexikon.ts:269–278`).
7. **Stirnraten Startbildschirm** (`stirn.ts:224`, `StirnScene.ts:336–337`, `stirn.ts:381,406`): eine Zeile „📱 Quer an die Stirn!“, Rest weg.
8. **Pixel/Sprüche/Stille Post: Intro- und Abstimm-Erklärungen** (`pixel.ts:67`, `PixelScene.ts:120`, `sprueche.ts:76`, `SpruecheScene.ts:239,384`, „(nicht dein eigenes)“) + **Werkzeuge als Symbole** (`pixel.ts:85–90`, `maler.ts:223–224`, `stillepost.ts:217–218`).
9. **Auktion**: Verdeckt-Satz (`auktion.ts:146`), Hinweis-Texte als „20–40 €“ (`shared/auktion.ts:217`), dreifacher Zuschlag (Blase/Banner/Sprecher, `AuktionScene.ts:377`).
10. **Schätzkönig Chip-Phase** (`schaetz.ts:177,184,213`, `SchaetzScene.ts:578–579`) und Auflösung (`schaetz.ts:252–258`) auf Symbol + Zahl.

## Risiken / offene Fragen an Marlon

1. **Mäxchen „Becher gedrückt halten“** (`maexchen.ts:248`) ist der einzige Weg, die eigenen Würfel zu sehen, und steht nicht auf der Regelkarte. Ohne Text sieht ein neuer Spieler seine Würfel nie. Vorschlag: Satz weg, dafür eine wippende Hand „👆👀“ am Becher (oder auf die Regelkarte statt „Wert ansagen“). Ok so?
2. **Handy-Modus:** 14 der 15 Spiele laufen auch ohne TV. Alles, was am Handy „weil der TV es zeigt“ wegfällt (Kings-Cup-Regeltext, Wahrheit im Lexikon …), muss über `tvHint()` im Handy-Modus bleiben – sonst fehlt es unterwegs ganz.
3. **Kings Cup „Wasser zählt auch!“** (`KingsCupScene.ts:393`): ist das ein gewollter Hinweis zum Maßhalten? Dann als „💧 zählt auch“ lassen, sonst weg.
4. **Busfahrer „Ass ist hoch“** und **Schätzkönig „ohne drüber“** sind echte Hausregeln, die viele anders kennen – ich würde sie als Kurzform („A = höchste“, „nicht drüber!“) behalten. Einverstanden?
5. **Stirnraten-Kippen:** Nach dem Kürzen steht die Kipp-Richtung nur noch auf der Regelkarte und als Symbol „⬇ ✓ · ⬆ ↷“ am Modus-Knopf. Reicht das, oder soll die erste Runde einmal „⬇ = ✓“ groß zeigen?
