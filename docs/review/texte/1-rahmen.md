# Rahmen um die Spiele (Lobby, Übung, Regelkarte, Aufwärmen, Ergebnis, Zuschauer, VIP, Meldungen)

## Muster in diesem Bereich

- **Derselbe Zuschauer-Satz 113× in 53 Screens:** „Du schaust zu“ + „<Spiel> läuft – schau auf den Fernseher!“ bzw. „<Spiel> vorbei! / Schau auf den Fernseher!“ hat jeder Spiel-Screen selbst (`message()` aus `client/controller/core.ts:150`). Die Zuschauer-Leiste mit Stand/Wetten kommt sowieso automatisch dazu (`spectator.ts`). Ein zentraler Baustein mit 👀 + 📺 ersetzt alle auf einen Schlag.
- **Jede Lobby-Ansicht hat einen Erklärsatz zum Modus:** „Jedes Spiel einzeln – die Punkte landen im Leaderboard.“, „3–6 Spiele am Stück, Punkte wie in der Arcade – am Ende Siegerehrung.“, „Spielbrett + nach jeder Runde ein Minispiel, Finale: Mord oder Verräter“, „Ohne „Lange Spiele“ laufen Wackelturm, Waschbär-Bande, …“. Das liest niemand zweimal, und die Knöpfe sagen es schon.
- **Was die Regelkarte zeigt, steht noch einmal daneben:** Handy und TV zeigen beide Ziel-Satz + 3 Steuer-Zeilen + Haltungs-Satz. Dazu kommen Status-Sätze („Am Handy BEREIT drücken · Warte auf …“), obwohl die Figuren am TV schon „…“ bzw. ✓ zeigen. Bei der Aufwärmrunde gibt es Ziel-Satz und Steuer-Zeilen ein drittes Mal (TV-Tafel), obwohl man die Steuerung ja gerade ausprobiert.
- **Fußzeilen und Warte-Sätze als ganzer Satz:** „VIP am Handy: Nochmal (Strecke 2) oder anderes Spiel“, „Der Spielleiter entscheidet ... / Nochmal oder ein anderes Spiel“, „Warte, bis der VIP ein Spiel startet ...“, „Du bist bereit ✓ Warte auf Anna, Ben und Clara …“. Das geht jeweils auch mit 👑/⏳ + Name.
- **Lobby für Nicht-VIPs zu voll:** Unter den Spielern stehen sieben Kästen untereinander: Modus-Satz, Leaderboard heute, Ewige Tabelle + „Deine Punkte pro Spiel“, „Eigener Startsatz / Spruch“ mit drei Reitern und Zählzeile, Farbmodus mit zwei Erklärzeilen und **12 Farb-Chips**, Charakter, Übung. Alles ist dauernd offen.
- **Bewegungs-Anleitungen im Rahmen:** Im Rahmen sind es wenige, nämlich die Stick-Beschriftung „◀ ▶ laufen · ▲▼ Leiter“ am Turm, „Zwei Finger zusammenziehen“ beim Zoom-Overlay und Taglines wie „Handy schwingen wie eine Bowlingkugel“ / „Handy auf den TV richten und abdrücken“. Im System Regelkarte stecken aber noch 40 Zusatz-Zeilen (`info`/`tv`) und die „Ohne Sensor: …“-Zeilen.

## Screen für Screen

### Verbinden · Fehler · Warten (Handy, `main.ts`, `players.ts`) · Textlast heute 3/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/main.ts:307` | „Verbinde ... / Kurz kein Netz? Es geht gleich weiter.“ | ✏ „📶 Verbinde …“ ohne Unterzeile | Spinner reicht |
| `main.ts:307` | „Bist du im selben WLAN wie der PC?“ | ✏ „📶 Selbes WLAN wie der PC?“ | ⚠ bleibt, nur kürzer |
| `main.ts:309` | „Gerade läuft ein Spiel / Du steigst automatisch ein, sobald die Runde vorbei ist.“ | ✏ „⏳ Spiel läuft – gleich bist du dabei“ (eine Zeile) | Nebensatz weg |
| `main.ts:310` | „Trete bei ...“ | ✏ „⏳ Beitreten …“ | falsches Deutsch |
| `main.ts:322–341` | „Warte ...“ (6 Stellen) | 🔣 „⏳“ | ein Symbol reicht |
| `main.ts:345` | „Du schaust zu / Diese Runde läuft ohne dich – beim nächsten Spiel bist du dabei!“ | ✏ „👀 Zuschauen“ + „Nächstes Spiel: du“ | halbe Länge |
| `main.ts:268,283` | „Hoppla! / Anzeigefehler – lade die Seite neu.“ | ✏ „Hoppla! ↻ Seite neu laden“ | ⚠ bleibt, Imperativ |
| `main.ts:299` | „Handy-Code veraltet / Seite neu laden. Hilft das nicht: am Laptop „npm run build“ ausführen und den Server neu starten.“ | ✏ „↻ Seite neu laden“ + klein „Laptop: npm run build“ | Gäste brauchen nur ↻ |
| `main.ts:142` (Toast) | „Handy-Code ist älter als der Server – am Laptop „npm run build“ ausführen.“ | ✏ „↻ Neu laden (Code veraltet)“ | Toast kurz |
| `main.ts:532` | „Spiel wirklich abbrechen und zurück in die Lobby?“ | ✏ „Spiel abbrechen?“ | Bestätigung reicht |
| `players.ts:99` | „Tschüss! / Du wurdest aus der Runde entfernt / Der VIP oder der Laptop hat dich rausgenommen. Du kannst jederzeit wieder einsteigen. / Neu beitreten“ | ✏ „👋 Entfernt“ + [Neu beitreten] | Erklärung weg, Knopf bleibt |

Bleibt (nötig): ⚠ WLAN-Frage, ⚠ Neu-laden-Hinweise, ⚠ Abbruch-Bestätigung, 👉 „Neu beitreten“.

### Namens-/Figur-Editor (Handy, `lobby.ts` `buildEdit`) · Textlast heute 1/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/lobby.ts:286` | Toast „Bitte gib einen Namen ein.“ | ✏ „Name fehlt!“ | kürzer |
| `lobby.ts:324` | Knopf „Charakter ändern“ | ✏ „🧍 Figur“ | ein Wort |

Bleibt: Reiter „🧍 Figur / 🎩 Style“, Feldnamen (Haut, Frisur …), „🎲 Zufall“, „Los geht's!“. Ist schon knapp.

### Handy-Übung neuer Gäste (`onboarding.ts`, `shared/onboarding.ts`) · Textlast heute 2/5 → nachher 1/5
Die Übung arbeitet schon fast nur mit Bildern (Stationstitel, Piktos, Häkchen). Nur die Sonderfälle sind gesprächig.
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/onboarding.ts:356` | „Für Spiele mit Kippen & Schütteln“ unter „📳 Sensor erlauben“ | ✂ weg | Knopf + wackelndes Handy reicht |
| `onboarding.ts:381` | „Kein Problem: Jedes Sensor-Spiel geht auch mit Tippen 👆“ | ✏ „👆 geht auch per Tippen“ | 4 Wörter |
| `onboarding.ts:458` | „Dreht sich nicht? Ausrichtungssperre im Kontrollzentrum aus 🔒 – oder:“ | ✏ „🔒 Drehsperre aus – oder:“ | ⚠ bleibt, kürzer |
| `onboarding.ts:459` + `orientation.ts:209` | „Trotzdem spielen 🔄 <small>Anzeige wird gedreht – Sperre kann anbleiben</small>“ | ✏ „🔄 Trotzdem spielen“ ohne Unterzeile | Knopf erklärt sich |
| `onboarding.ts:477` | „💻 Großer Bildschirm: jede Haltung passt“ | ✏ „💻 passt so“ | kürzer |
| `onboarding.ts:400` | „📵 Kein Signal vom Sensor – einfach weiter ▸“ | ✏ „📵 Kein Sensor · Weiter ▸“ | kürzer |
| `onboarding.ts:129, 209` (Toasts) | „🎓 Spiel startet – Übung später in der Lobby“ / „🎓 Übung später: unten in der Lobby“ | ✏ beide „🎓 Übung später in der Lobby“ | einheitlich, kurz |
| `onboarding.ts:251` | Stick-Zone „↻ kreisen“ | bleibt | 2 Wörter, Aufgabe der Station |

Bleibt: 🔒/⚠ Sensor-Fehlerzeilen („Sensor geht nur über https://“ usw.), ⚠ Zoom-Anleitung bei echtem Zoom (Weg zu 100 % ist nicht zu erraten), Stationstitel.

### Lobby am Handy – alle Spieler (`lobby.ts`, `players.ts`, `leaderboard.ts`, `farbsicht.ts`, `lobbyWalk.ts`) · Textlast heute 4/5 → nachher 2/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `lobby.ts:574` | „5 Spieler in der Lobby (davon 2 Bots) · 1 offline“ | ✂ weg (oder 🔣 „👥 5 · 🤖 2 · 📵 1“) | Spielerliste steht direkt darunter |
| `lobby.ts:572` | „Hi Marlon! Du bist [ORANGE]“ | ✏ nur Farb-Chip „[● ORANGE]“ neben dem Avatar | Gruß ist Füllung |
| `lobby.ts:395, 455` | „Arcade / Warte, bis der VIP ein Spiel startet ...“, „Warte, bis der VIP eine Playlist startet ...“ | ✏ „⏳ 👑 VIP wählt …“ | 👉 Status, kurz |
| `lobby.ts:393` | „Tippe auf dein Wunschspiel – der VIP sieht alle Stimmen und startet.“ | ✏ „👆 Wunschspiel antippen“ | Nebensatz weg |
| `lobby.ts:345` | „📱 Handy-Modus / Kein TV verbunden – hier stehen nur Spiele, die ganz auf dein Handy passen. Bei vielen redet ihr miteinander: zusammen oder per Anruf.“ | ✏ „📱 Handy-Modus · kein TV“ | Erklärung weg |
| `lobby.ts:132` | „Online mitspielen / Freunde woanders spielen über diesen Link mit – den Fernseher öffnen sie unter …/tv.html.“ | ✏ „🌍 Online-Link“ + URL + [Teilen] | Satz weg, die geteilte Nachricht (`:141`) erklärt tv.html schon |
| `lobby.ts:152,156` (Toasts) | „Link kopiert – jetzt in den Gruppenchat einfügen.“ / „Link markiert – kopieren und schicken.“ | ✏ „✓ Kopiert“ / „Markiert – kopieren“ | kurz |
| `lobby.ts:316–322, 578–581` | Kasten „Eigener Startsatz / Spruch“ mit 3 Reitern, Eingabe, Zeile „3 eigene Startsätze · 2 eigene Sprüche-Fragen · 1 eigene Wer-war’s-Fragen“, dauernd offen | 🔣 zuklappen: „✍️ Eigene Fragen ▸“. Zählzeile nur „✍️ 3“ am Reiter | Kasten nur für die, die es wollen |
| `lobby.ts:542` (Toast) | „Gespeichert: Stille Post: <Text>“ | ✏ „✓ Gespeichert“ | Text steht noch im Feld |
| `lobby.ts:813` | „Ewige Tabelle (alle Abende · wer da ist · Punkte · Siege)“ | ✏ „🏛️ Ewige Tabelle“ + Kopfzeile „Pkt · 🏆“, standardmäßig zu | Klammer erklärt Spalten |
| `lobby.ts:835` | Tabelle „Deine Punkte pro Spiel“ in der Lobby | ⇄ nur im Profil (dort gibt es „Meistgespielt“) | doppelt |
| `lobby.ts:834` | „Noch keine Punkte – spielt los!“ | ✏ „–“ | leer = leer |
| `farbsicht.ts:99–108` | Kasten „Farbmodus“ mit „Fernseher (gilt für alle): andere Spielerfarben + Symbole“, „Nur dein Handy:“, 4–5 Reiter und **12 Farb-Chips mit Namen**, dauernd offen | 🔣 zuklappen: „🎨 Farbmodus ▸“; innen nur „📺 TV“ (VIP) / „📱 Handy“ + Reiter; Chips erst nach Wahl | Barrierefrei bleibt erreichbar |
| `lobbyWalk.ts:88` | Stick-Beschriftung „◀ ▶ laufen · ▲▼ Leiter“ | ✂ weg | ausprobieren |
| `leaderboard.ts:23` | „Noch niemand da.“ | bleibt | 3 Wörter |

Bleibt: 📊 „Leaderboard heute · N Spiele“ (zuklappbar), Spielerliste mit online/offline/„🎓 übt noch“, 📊 Rekord am Turm, „🗼 Rauf zum Pokal!“ (Ziel, 3 Wörter), „🎓 Handy-Übung“.

### Lobby am Handy – VIP (Modus-Wahl, Arcade, Turnier, Story, Trinken, Party) · Textlast heute 4/5 → nachher 2/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `lobby.ts:348` | „Du bist der VIP – du wählst, was gespielt wird.“ | ✏ „👑 Du wählst“ (oder ✂, Krone in der Liste) | Satz weg |
| `lobby.ts:384` | „Arcade / Jedes Spiel einzeln – die Punkte landen im Leaderboard.“ | ✂ Unterzeile weg | Reiter sagt „Spiel für Spiel“ |
| `lobby.ts:408` | „Turnier / 3–6 Spiele am Stück, Punkte wie in der Arcade – am Ende Siegerehrung.“ | ✂ Unterzeile weg | Playlist-Knöpfe zeigen es |
| `lobby.ts:755` | „Eigene Playlist / Tippe 3–6 Spiele in der Reihenfolge an, in der sie laufen sollen.“ | ✏ „Eigene Playlist · 3–6 antippen“ | Startknopf zählt schon „(2/3 gewählt)“ |
| `lobby.ts:422` | „Story / Eine Geschichte für genau 2 – sammelt zusammen Herzen.“ | ✏ „Story · 👥 2 · ♥“ | Stichpunkt |
| `lobby.ts:432` | „Trinkspiel / Partyklassiker reihum – Wasser zählt auch!“ | ✏ „Trinkspiel · 💧 zählt auch“ (oder ✂) | Witz bleibt als Symbol |
| `lobby.ts:439` | „Party / Spielbrett + nach jeder Runde ein Minispiel, Finale: Mord oder Verräter“ | ✂ Unterzeile weg | Reiter „Brett + Minispiele“ |
| `lobby.ts:49` | Kurzparty-Knopf, Unterzeile „3 Runden · kurze Spiele · Zeitbudget am TV“ | ✏ Unterzeile „3 Runden“ | „ca. 45 min“ steht im Titel |
| `lobby.ts:67–68` | „Alles, was aufs Brett passt: 23 Spiele – zu wenige, es wird mit anderen Spielen aufgefüllt.“ (Pool-Beschreibungen `shared/games.ts:549–553`) | ✏ „🎲 23 Spiele“ bzw. „⭐ 2 Spiele · ⚠ wird aufgefüllt“ | Beschreibung = Chip-Name |
| `lobby.ts:120` + `shared/boards.ts:153,192,257` | Brett-Beschreibung unter den Karten („Landhaus-Garten mit Gartenbahn“) | ✂ weg | Vorschaubild zeigt es |
| `lobby.ts:97` | „Große Party (ohne Zeitbudget)“ | ✏ „Große Party“ | Klammer weg |
| `lobby.ts:106` | „Lange Spiele (Bowling, Mäxchen …): AN“ | ✏ „⏳ Lange Spiele: AN“ | Beispiele weg |
| `lobby.ts:114` | „Ohne „Lange Spiele“ laufen Wackelturm, Waschbär-Bande, Kofferpacken, Minigolf und Sektkorken auf dem Brett als Kurzform.“ | ✂ weg | 120 Zeichen Regel-Erklärung |
| `lobby.ts:82` | „🎡 Spiele-Roulette: AUS (Zufall)“ | ✏ „🎡 Roulette: AUS“ | kürzer |
| `lobby.ts:625, 742–745` | „Meiste Stimmen starten“, „Zufall aus Stimmen“, „Meiste Stimmen (2× 3) – Zufall“ | ✏ „▶ Top-Wahl“, „🎲 aus Stimmen“, „▶ 🎲 Gleichstand“ | Knöpfe ein Wort |
| `lobby.ts:586` | „TV: Lobby zeigen“ / „Auf dem TV zeigen“ | ✏ „📺 Lobby“ / „📺 Tabelle“ | kürzer |
| `lobby.ts:404, 478` | Bestätigungen „Ewige Arcade-Tabelle (alle Abende) löschen?“, „Leaderboard des Abends löschen? Alle Punkte von heute gehen verloren.“ | ✏ „Ewige Tabelle löschen?“, „Punkte von heute löschen?“ | ⚠ bleibt, kürzer |
| `stageCards.ts:53` | „Tippen = wählen“ / „wählt der VIP“ | 🔣 „👆“ / „👑 VIP“ | Symbol |
| `lobby.ts:376…` | „max. 8 Spieler“ an ausgegrauten Kacheln | bleibt | 👉 warum grau |

Bleibt: Modus-Reiter mit Unterzeile („Spiel für Spiel“, „Brett + Minispiele“, „📺 braucht TV“), Sortier-Reiter, „Alle dürfen wählen: AN/AUS“, „Party fortsetzen? 🌳 Gartenfest · Runde 2/3“ + „Mit …“, Bot-Knöpfe (VIP-Testwerkzeug).

### Profil (`profile.ts`, nur auf Wunsch geöffnet) · Textlast heute 2/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/profile.ts:137` | „Noch keine Statistik. Spiel ein Spiel aus der Lobby (Arcade, Turnier, Party) – dann füllt sich dein Profil über alle Abende.“ | ✏ „📊 Noch leer – erst spielen!“ | 124 → 26 Zeichen |
| `profile.ts:135` | „Bots haben kein Profil – sie zählen für keine Statistik.“ | ✏ „🤖 Bot – kein Profil“ | kurz |
| `profile.ts:77` | „Noch kein „Titel des Abends“ – die gibt es für Serien, K.O.s, Tore …“ | ✏ „🎖️ noch keiner“ | Erklärung weg |
| `profile.ts:53` | „ab 3 Spielen mit Sieg“ | ✏ „ab 3 Spielen“ | kürzer |
| `profile.ts:146` | „Profil von X wirklich löschen? Spiele, Siege und Titel aller Abende sind dann weg (Bestleistungen und ewige Tabelle bleiben).“ | ✏ „Profil von X löschen? (Rekorde bleiben)“ | ⚠ bleibt, kürzer |
| `profile.ts:132` | „Server antwortet nicht – nochmal versuchen.“ | ✏ „⚠ Keine Antwort – nochmal“ | kurz |

Bleibt: 📊 Kacheln (Abende, Spiele, Siege, Quote, Serie, Titel), Lieblings-/Paradespiel, Titel-Sammlung.

### Regelkarte am Handy (`screens/intro.ts`, `howto.ts`) · Textlast heute 3/5 → nachher 1/5
Was die Karte heute zeigt: Titel · à la · Piktos **+ Ziel-Satz** · ggf. Team-Satz · Silhouette **+ 3 Steuer-Zeilen** · **Haltungs-Satz** · BEREIT · **Status-Satz** · VIP-Knopf **+ Erklärung**. Am TV steht gleichzeitig dieselbe Karte.
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/intro.ts:52` | Ziel-Satz neben den Piktos | ⇄ nur am TV (Handy: nur Piktos); im Handy-Modus bleibt er | TV zeigt ihn groß |
| `intro.ts:54` (`controlsHtml`) | 3 Steuer-Zeilen neben der Silhouette | ⇄ nur am TV; Handy zeigt nur die animierte Silhouette (Knöpfe sind beschriftet); im Handy-Modus bleiben sie | doppelt |
| `intro.ts:55` | Haltungs-Zeile „📱 Handy hochkant halten“ | ✂ weg | Ausrichtungs-Karte/Overlay greifen auf diesem Screen schon (3. Tupel-Element) |
| `intro.ts:62` | „Du bist VIP: startet sofort, ohne zu warten“ unter „▶ JETZT STARTEN“ | ✂ weg | Knopf sagt es |
| `intro.ts:106` | Status „2/5 bereit“ | ✂ weg | steht oben schon als „2/5 ✓“ |
| `intro.ts:108` | „Du bist bereit ✓ Warte auf Anna, Ben und Clara …“ | ✏ „⏳ Anna, Ben, Clara“ | BEREIT-Knopf zeigt schon ✓ |
| `intro.ts:109` | „Alle bereit – los geht’s!“ | ✏ „✓ Los!“ | kurz |
| `intro.ts:19` | „Gleich geht’s los / Diese Runde schaust du zu – beim nächsten Spiel bist du dabei!“ | ✏ „👀 Zuschauen“ (wie zentraler Zuschauer-Screen) | einheitlich |
| `intro.ts:33–35` | „⚔️ 2 gegen 2 nach Feldfarbe · Du: [Team Blau] mit Ben – gegen Anna, Clara · Handicap: …“ | ✏ „⚔️ [🔵] + Ben vs. Anna, Clara“ (+ „⏱ +3 s“) | „nach Feldfarbe“, „Du:“ weg |

Bleibt: 👉 Titel + Icon, Ziel-Piktos, animierte Silhouette, BEREIT!, „x/y ✓“, ▶ JETZT STARTEN (VIP).

### Regelkarte am TV (`client/host/IntroScene.ts`, `howto.ts`) · Textlast heute 3/5 → nachher 2/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/host/IntroScene.ts:108` | „~ Regelkarte ~“ bzw. „~ Regelkarte · 2 GEGEN 2 ~“ | ✂ weg bzw. nur „⚔️ 2 GEGEN 2“ | Etikett ohne Inhalt |
| `IntroScene.ts:121` | Ziel-Satz (bis 2 Zeilen) | ✏ bleibt, aber max. 1 Zeile (≤ 50 Zeichen, siehe System) | einzige Stelle für den Satz |
| `IntroScene.ts:151` | Haltung unten links „📱 Halte das Handy, wie du magst“ / „📱 Handy hochkant halten“ | ✏ nur bei quer: „📱↔ QUER“; sonst ✂ | 'any' sagt nichts |
| `IntroScene.ts:245–247` | „Am Handy BEREIT drücken · Warte auf Anna, Ben, Clara“ | ✏ „⏳ Anna, Ben, Clara“ (oder ✂ ganz) | Figuren zeigen „…“ / ✓ schon |
| `IntroScene.ts:241` | „Alle bereit – los geht’s!“ | ✏ „✓ Los!“ | kurz |
| `IntroScene.ts:250` | „Sofort los: VIP-Handy / Enter“ | ✏ „⏩ VIP · Enter“ | Symbol |

Bleibt: 📊 „BEREIT 3/5“, Titel + à la, Piktos, Silhouette, Team-Gruppen mit „+3 Vorsprung“, Sprecher-Ansage (Ton).

### Regelkarte als System (`MINI_HOWTO`, `shared/games.ts:156ff`, `npm run check:texte`) · Textlast heute 3/5 → nachher 1–2/5
Heute: **69 von 73 Karten haben 3 Steuer-Zeilen**. 36 Karten haben zusammen **40 Zeilen der Art `info`/`tv`**, also gar keine Steuerung, sondern Regel-Erinnerungen und Tipps („Auflösung auf dem TV“, „Gleichmäßig – sonst PLATSCH“, „Stimmen = Punkte“, „Der Steg bricht weg!“). Dazu kommen Bewegungs-Anleitungen („Halten, schwingen, loslassen“, „Knopf halten, Handy schwingen“, „Mit Sensor: Handy pendeln“, „Sensor: Handy bewegen, tippen“, „Handy wie ein Paddel durchziehen“) und Ersatz-Zeilen („Ohne Sensor: nach oben wischen“). Den Ersatz zeigt das Spiel ohnehin selbst (`throwInput.ts`: „Lieber wischen“).
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| Ziel-Satz (`goal`, ≤ 70) | ein Satz, oft mit Gedankenstrich-Nachsatz | ✏ Regel ≤ 50 Zeichen, nur am TV (Handy: Piktos) | ein Blick reicht |
| Steuer-Zeilen (1–3, ≤ 32) | meist 3 | ✏ Regel **max. 2**, nur echte Eingaben (Knopf/Stick/Wisch/Sensor); `info`/`tv`-Zeilen nur bei 🔒 Geheimem | 40 Tipp-Zeilen weg |
| Sensor-Zeilen | „Halten, schwingen, loslassen“, „Knopf halten, Handy schwingen“ | ✏ höchstens „📱 Schwung = Wurf“ (2–3 Wörter); die Silhouette zeigt die Bewegung | Marlon: ausprobieren |
| „Ohne Sensor: …“-Zeilen (bowling, boule u. a.) | eigene Zeile | ✂ weg | Spiel bietet Wischen selbst an |
| Simple Spiele (nur tippen/abstimmen/1–2 Knöpfe: `wwe, nhie, hilo, bomb, kingscup, descent, wrap, sup, lieder, werbinich`) | volle Karte mit Silhouette + 3 Zeilen | 🔣 **Schnellkarte**: Icon, Titel, Piktos, BEREIT – keine Silhouette, keine Zeilen | „gerade bei simplen Spielen“ |
| Schon gespieltes Spiel (`IntroState.short` = lief heute schon) | volle Karte, nur kürzere Ansage | 🔣 auch Schnellkarte | kennt man schon |
| `scripts/check-texte.ts` | prüft Ziel ≤ 70, 1–3 Zeilen ≤ 32, Tagline ≤ 70 (nur Hinweis) | ✏ Ziel ≤ 50, max. 2 Zeilen, Fehler bei `info`/`tv` ohne 🔒, Fehler bei „Ohne Sensor“, Tagline ≤ 30 | sonst wächst es wieder |

Bleibt: Ziel-Piktos (2–3), Silhouette mit Daumen-Animation, die BEREIT-Schranke ohne Timer (Marlons Regel). Die Karte selbst bleibt für alles mit Stick/Sensor/Geheimrolle, die Aufwärmrunde für Echtzeit-Spiele.

### Aufwärmrunde (Handy `warmup.ts`, TV `WarmupScene.ts`) · Textlast heute 2/5 (Handy 1, TV 3) → nachher 1/5
Am Handy ist die Leiste schon knapp (Titel, Piktos, x/y ✓, BEREIT). Am TV erklärt die Start-Tafel die Steuerung ein drittes Mal, während man sie gerade ausprobiert.
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/host/WarmupScene.ts:116,144` | Start-Tafel mit Ziel-Satz | ✂ weg | Leiste zeigt Piktos |
| `WarmupScene.ts:147–152` | Start-Tafel mit Steuer-Zeilen neben der Silhouette | ✂ Zeilen weg, nur große Silhouette | ausprobieren statt lesen |
| `WarmupScene.ts:154` | „📱↔ Handy QUER halten · fertig? Am Handy BEREIT“ | ✂ weg | Handy erzwingt Haltung; BEREIT-Knopf am Handy |
| `WarmupScene.ts:138` | „AUFWÄRMEN! · nichts zählt“ | bleibt | 👉 kurz und wichtig |
| `WarmupScene.ts:185–193` | Leiste Zeile 2: „BEREIT 2/4 · Warte auf Anna, Ben · Sofort: VIP / Enter“ | ✏ „✓ 2/4 · ⏳ Anna, Ben · ⏩ VIP“ | Symbole |
| `WarmupScene.ts:190` / `warmup.ts:118` | „· Alle bereit – los geht’s!“ | ✏ „✓ Los!“ | kurz |
| `client/controller/warmup.ts:118` | „· Warte auf Anna, Ben …“ | ✏ „⏳ Anna, Ben“ | kurz |
| `WarmupScene.ts:125` (Sprecher) | „<Titel>. Aufwärmrunde – probiert die Steuerung aus!“ | bleibt (Ton) | ist kein Text |

Bleibt: AUFWÄRMEN-Etikett, Titel + Piktos, kleine Silhouette rechts, x/y ✓, BEREIT!, ▶ JETZT STARTEN (VIP).

### Ausrichtung (`orientation.ts`, `ORIENT_TEXT` in `shared/games.ts:21–25`, TV-Banner `client/host/main.ts:306`) · Textlast heute 2/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `shared/games.ts:24` | `any`: „📱 Halte das Handy, wie du magst“ (TV-Banner: „Haltet die Handys, wie ihr mögt“) | ✂ gar nicht anzeigen (Karte, Banner, Intro-Zeile) | Nicht-Info |
| `shared/games.ts:22–23` | „📱↔ Handy QUER halten“ / „📱 Handy hochkant halten“ | ✏ „📱↔ QUER“ / „📱 hochkant“ | Handy-Bild zeigt den Rest |
| `client/controller/orientation.ts:207` | „Dreht sich nicht? Ausrichtungssperre im Kontrollzentrum ausschalten 🔒“ (kommt nach 3 s) | ✏ „🔒 Drehsperre aus?“ | ⚠ bleibt, kürzer |
| `orientation.ts:209` | „Trotzdem spielen 🔄 / Anzeige wird gedreht – Sperre kann anbleiben“ | ✏ „🔄 Trotzdem spielen“ | Unterzeile weg |
| `orientation.ts:185` | „Anzeige gedreht · nicht mehr drehen ✕“ | ✏ „🔄 aus ✕“ | kurz |
| `orientation.ts:208` | „Trotzdem so“ | bleibt | 2 Wörter |

Bleibt: Dreh-Animation im Overlay, Ansage-Karte mit Icon + Titel.

### Zuschauer / Warten / Spiel vorbei am Handy (`spectator.ts` + `message()` in 53 Spiel-Screens) · Textlast heute 3/5 → nachher 1/5
Der wichtigste Punkt im Rahmen. Die Zuschauer-Leiste kommt bei Keys mit `spectate/watch/dead/out/over` automatisch dazu. Trotzdem schreibt jeder Screen seinen eigenen Satz: 77× „Du schaust zu“, 113× „(…) schau auf den Fernseher!“, 23× „<Spiel> vorbei!“.
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/core.ts:150` (`message`) + alle `screens/*.ts` mit `message('Du schaust zu', '<Spiel> läuft – schau auf den Fernseher!')` | zwei Zeilen Text | 🔣 neuer gemeinsamer Baustein `watchScreen()`: großes 👀 + 📺, kein Satz (Handy-Modus: 👀 + Stand) | 113 Sätze → 1 Bild |
| dieselben Screens, `message('<Spiel> vorbei!', 'Schau auf den Fernseher!')` / „Gleich gibt’s die Punkte …“ | zwei Zeilen | 🔣 `overScreen()`: „🏁“ + 📺 | Ergebnis kommt sowieso |
| `client/controller/spectator.ts:189` | „3 von 8 noch dabei“ | 🔣 „👥 3/8“ | Zahl reicht |
| `spectator.ts:195` | „🎲 Wer gewinnt die Runde? Tippe!“ | ✏ „🎲 Wer gewinnt? Tipp!“ | kurz |
| `spectator.ts:193` | „Richtig getippt! +1 🎲“ / „Daneben – Anna gewinnt“ | ✏ „✓ +1 🎲“ / „✗ 🏆 Anna“ | Symbol |
| `spectator.ts:194` | „Dein Tipp: Anna 🎲“ | ✏ „🎲 Anna“ | kurz |
| `spectator.ts:148` | „Vorn liegen“ / „Spielstand“ | 🔣 „🏆“ / „📊“ | Symbol |

Bleibt: 📊 Live-Stand, Emote-Leiste, Wett-Avatare.

### VIP im Spiel (`vipMenu.ts`, `players.ts` Offline-Knopf) · Textlast heute 2/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/players.ts:122` | Blatt „Spieler / Offline-Spieler kannst du hier entfernen – das Spiel läuft ohne sie weiter.“ | ✂ Satz weg | Knopf „✕ entfernen“ sagt es |
| `players.ts:30` | „Wirklich alle anderen Spieler entfernen? Du bleibst als VIP in der Lobby.“ | ✏ „Alle anderen entfernen?“ | ⚠ bleibt, kürzer |
| `players.ts:25` | „Anna wirklich aus der Runde entfernen?“ | ✏ „Anna entfernen?“ | kürzer |
| `client/controller/vipMenu.ts:40` | „Spiel wirklich abbrechen und zurück in die Lobby?“ | ✏ „Spiel abbrechen?“ | wie `main.ts:532` |

Bleibt: „⋯“-Reiter, „VIP-Menü“, Überspringen-Knopf (Text vom Server), „n offline“.

### Ergebnis am Handy (`screens/results.ts`, `leaderboard.ts`) · Textlast heute 2/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/results.ts:185` | „Der Spielleiter entscheidet ... / Nochmal oder ein anderes Spiel“ | ✏ „⏳ 👑 VIP wählt“ | 1 Zeile |
| `results.ts:31` | „🏆 Du stehst auf der Siegerbühne!“ über dem HOCKE-Knopf | ✏ „🏆 Bühne!“ | Knopf ist die Info |
| `results.ts:63–64` | „🏆 Anna posiert auf der Siegerbühne“ / „… & … posieren auf der Siegerbühne“ | ✏ „🏆 Anna“ (oder ✂, TV zeigt die Bühne) | doppelt mit TV |
| `results.ts:126, 246` | „Gleich geht’s weiter ...“ | ✏ „⏳“ | Symbol |
| `results.ts:139` | „🏁 Name · nach 2 von 4 Spielen“ | ✏ „🏁 Name · 2/4“ | Zahl |
| `results.ts:138` | „Turnier: 2. Platz · 14 Pkt“ | ✏ „🏆 2. · 14 Pkt“ | kurz |
| `results.ts:225` | „♥ 5 / 10“ + „gemeinsam verdient“ | ✏ „♥ 5/10“ | Zusatz weg |
| `results.ts:121` | VIP-Knopf „Weiter: 🎳 Bowling / Spiel 3 von 4“ | ✏ „▶ 🎳 Bowling · 3/4“ | Zahl |

Bleibt: 📊 „2. Platz“, „+12 Punkte“, Schlücke, Münzen, „Gesamt: 3. Platz · 42 Pkt ▲1“, „Dein Titel des Abends“, Knöpfe Nochmal/Anderes Spiel/Zufall/Weiter, HOCKE.

### Ergebnis am TV (`client/host/ResultsScene.ts`) · Textlast heute 3/5 → nachher 2/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `ResultsScene.ts:211` | Fuß „VIP am Handy: Nochmal (Strecke 2) oder anderes Spiel“ | ✏ „👑📱 Nochmal · Anderes“ | Symbol + 2 Wörter |
| `ResultsScene.ts:175, 208, 275` | „VIP: Am Handy zurück zur Lobby“ / „VIP: Am Handy weiter zum Spielbrett“ / „VIP: Nächste Runde oder Beenden am Handy“ / „Am Handy auf „Weiter“ tippen“ | ✏ „👑📱 → Lobby“ / „👑📱 → Brett“ / „👑📱 Weiter · Ende“ / „📱 Weiter“ | Muster einheitlich |
| `ResultsScene.ts:233` | „VIP am Handy: Weiter – als Nächstes 🎳 Bowling“ / „VIP am Handy: Weiter zur Siegerehrung“ | ✏ „👑📱 → 🎳 Bowling“ / „👑📱 → 🏆“ | kurz |
| `ResultsScene.ts:292` | Untertitel „Anna führt mit 42 Punkten“ / „Punkte aus allen Einzelspielen des Abends“ | ✏ „🏆 Anna · 42“ / ✂ | CLAUDE.md-Muster „🏆 Name · Zahl“ |
| `ResultsScene.ts:290` | „Kart-Rennen: 3 Spiele in Folge – Anna führt die Serie (12 Pkt)“ | ✏ „🏎️ Serie 3 · 🏆 Anna · 12“ | Zahl + Symbol |
| `ResultsScene.ts:226` | „Anna führt das Turnier mit 30 Punkten“ / „Punkte aus allen Spielen des Turniers“ | ✏ „🏆 Anna · 30“ / ✂ | wie oben |
| `ResultsScene.ts:242` | „12 Spiele heute – und das bleibt hängen:“ | ✏ „🎮 12 Spiele“ | Nachsatz weg |
| `ResultsScene.ts:167, 190` | Etikett „~ Ergebnis ~“ über dem Titel | ✂ weg („~ Endstand ~“/„~ Gesamtstand ~“ bleiben) | Etikett ohne Inhalt |
| `ResultsScene.ts:210` | „Nochmal geht nicht: <Grund>“ | bleibt | ⚠ |

Bleibt: Titel, 📊 Liste/Podium/Tabelle, „○●“-Wechselanzeige, Titel des Abends (Kacheln + Sprecher), Siegerbühne.

### TV-Lobby (`LobbyScene.ts`, `welcome.ts`, `onboardingBadge.ts`, `stagePicker.ts`) · Textlast heute 1/5 → nachher 1/5
Am TV ist es schon knapp. Nur Feinschliff:
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/host/LobbyScene.ts:393` | „Scannt den QR-Code – mind. 2 Spieler!“ | ✏ „📱 QR scannen · ab 2“ | kurz |
| `LobbyScene.ts:395–396` | „Der VIP wählt am Handy ein Spiel!“ / „… eine Playlist!“ | ✏ „👑 VIP wählt“ | kurz |
| `LobbyScene.ts:391` | „Leaderboard des Abends (L / VIP-Handy)“ | ✏ „📊 Heute“ | Tasten-Hilfe gehört an den Laptop |
| `client/host/welcome.ts:59` | „Lieblingsspiel: 🎳 Bowling“ im Willkommens-Kärtchen | ✂ (optional) | Flavor; „Willkommen zurück, Anna! · 3. Abend“ reicht |
| `client/host/stagePicker.ts:125` | „wählt: VIP / Laptop 1–4“ / „wählt: VIP / am Handy“ | ✏ „👑 VIP · 1–4“ / „👑 VIP“ | Symbol |

Bleibt: „~ ARCADE ~“ usw., Adresse, „offline 3m“, Punkte unter den Namen, „übt noch“-Blase, „👑 Anna wählt“, Stimmen-Icons.

### Laptop-Steuerung (`hostControls.ts`, `arcadePicker.ts`, `playersPanel.ts`, `profilesPanel.ts`; sieht nur der Gastgeber) · Textlast heute 3/5 → nachher 2/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/host/hostControls.ts:89` | Tasten-Zeile „Leertaste = Steuerung auf/zu · P = Spieler · M = Musik · Esc 2× = abbrechen · Enter = weiter / jetzt starten / nochmal / Wiederholung überspringen · …“ (≈ 230 Zeichen) | ✂ weg (Tasten stehen in den Knöpfen; nur „␣ auf/zu · M Musik“ bleibt) | doppelt |
| `client/host/arcadePicker.ts:66` | „Pfeile + Enter = starten · F = Favorit ☆ · A/Esc = schließen“ | ✏ „↵ starten · F ☆ · Esc“ | kurz |
| `arcadePicker.ts:80, 209` | „Turnier (Playlist, Gesamtwertung, Siegerehrung)“, „Arcade (Punkte zählen fürs Leaderboard)“ | ✏ „Turnier“, „Arcade“ | Klammern weg |
| `client/host/playersPanel.ts:57` | „Entfernte können per QR-Code neu beitreten.“ | ✂ weg | Gastgeber weiß das |

Bleibt: Knopf-Beschriftungen mit Taste in Klammern, ⚠ Rückmeldungen („Server antwortet nicht.“, „Nochmal klicken: Punkte des Abends löschen“).

### Kleinkram (`zoom.ts`, `handyTon.ts`)
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/zoom.ts:48` | „Zoom zurücksetzen / Zwei Finger zusammenziehen“ + Finger-Animation | ✏ „🔍 Zoom raus“, Unterzeile ✂ | Animation zeigt die Geste |

Bleibt: „🔊 TON AN“ (`handyTon.ts:106`).

### Taglines (`MINI_INFO.tagline`, `shared/games.ts:28–103`)
**Wo sie überhaupt erscheinen:** nur auf dem Spielbrett, nämlich im Spiele-Roulette (`client/controller/screens/board.ts:83`, `client/host/BoardScene.ts:1209`), auf der Minispiel-Ansage-Karte am TV (`BoardScene.ts:1097`) und am Handy („Gleich geht's los:“, `board.ts:45`), außerdem in der Smash-Figurenwahl (`smash.ts:112`). Arcade-Kacheln zeigen sie nicht. In Regelkarte und Aufwärmrunde stehen sie nur als Ersatz, falls `MINI_HOWTO` fehlt (heute nie).
**Problem:** Auf dem Brett kommt erst die Ansage-Karte mit Tagline und direkt danach die Regelkarte mit dem Ziel-Satz. Die beiden sind oft fast wortgleich (`pixel`, `sprueche`, `tourist`, `igel`, `fangen`, `stirn`, `kletter`). 55 von 74 Taglines sind länger als 40 Zeichen, manche erklären die Bedienung („Handy schwingen wie eine Bowlingkugel“, „Handy auf den TV richten und abdrücken“, „Stick, Gas, Boost“, „Verfolger-Kamera wie auf dem SNES“).
**System-Vorschlag:** Tagline = Aufhänger mit ≤ 30 Zeichen (2–5 Wörter, keine Bedienung, kein Regel-Nachsatz). Nur im Roulette zeigen; auf der Ansage-Karte (TV + Handy „Gleich geht's los:“) ✂ weg, weil die Regelkarte sofort folgt. `check:texte`: Tagline > 30 = Fehler.

| Spiel | Jetzt (Zeichen) | Vorschlag |
|---|---|---|
| werwars | Peinliche Geständnisse, anonym auf dem TV – wer hat das geschrieben? (68) | Wer hat das geschrieben? |
| lieder | Der Song läuft – tipp den richtigen Titel, bevor die anderen es tun! (68) | Erkennst du den Song? |
| kartoffel | Wisch sie weiter, bevor sie platzt – wer verbrennt sich die Finger? (67) | Weiter, bevor’s knallt! |
| geheimcode | Ein Wort, eine Zahl – findet eure Agenten, bevor der ALARM losgeht! (67) | Ein Wort, eine Zahl! |
| enten | Handy auf den TV richten und abdrücken – aber nicht auf die Angler! (67) | Enten ja, Angler nein! |
| suess | Nachts Süßes klauen – aber je voller die Taschen, desto langsamer! (66) | Nachts Süßes klauen! |
| entschaerfer | Einer hat die Bombe, die anderen das Handbuch – redet miteinander! (66) | Redet – sonst BUMM! |
| band | Jedes Handy ein Instrument – bleibt im Takt, dann bebt die Garage! (66) | Jedes Handy ein Instrument! |
| wpistole | Hand ans Holster ... ZIEHT! Wer zuerst spritzt, bleibt trocken. (63) | Wer zieht am schnellsten? |
| sekt | Schütteln, zittern, PLOPP! – wessen Korken fliegt am weitesten? (63) | Schütteln … PLOPP! |
| wackel | Labbrige Puppen, wackliger Boden – greifen, hauen, reinwerfen! (62) | Labbrige Puppen-Keilerei! |
| schaetz | Keine Ahnung? Egal – schätzen, dann auf die beste Zahl wetten! (62) | Schätzen und wetten! |
| pixel | Malt das Thema in 16 × 16 Pixeln – die Vernissage entscheidet! (62) | Kunst in 16 × 16 Pixeln |
| maexchen | Würfeln, ansagen, bluffen – glaubst du das oder deckst du auf? (62) | Würfeln und bluffen! |
| igel | Raketen, Müllsäcke, Mausefallen – wer behält den Campingplatz? (62) | Wer behält den Campingplatz? |
| angeln | Auswerfen, anschlagen, drillen – wer zieht den dicksten Hecht? (62) | Wer fängt den dicksten Hecht? |
| lexikon | Seltsames Wort? Erfindet Antworten – und findet die Wahrheit! (61) | Lüge oder Wahrheit? |
| koffer | Alles muss mit! Stapelt den Kofferraum voll, bevor Papa hupt. (61) | Alles muss mit! |
| werwolf | Vollmond über dem Dorf – wer von euch hat Fell unterm Shirt? (60) | Wer hat Fell unterm Shirt? |
| fangen | Das Phantom ist unsichtbar – nur sein Handy kennt die Karte! (60) | Fangt das Phantom! |
| zauber | Feuerbälle, Eilzauber, Lava – wer bleibt auf der Plattform? (59) | Ab in die Lava! |
| maler | Einer malt live auf den TV – wer’s zuerst errät, kassiert! (58) | Einer malt, alle raten! |
| geist | Stromausfall! Ein unsichtbarer Geist spukt durchs Haus ... (58) | Stromausfall – ein Geist! |
| sup | Zu zweit den Bergfluss runter: einer links, einer rechts! (57) | Zu zweit paddeln! |
| grill | Schnippeln, grillen, servieren – bevor die Gäste meckern! (57) | Schnippeln, grillen, servieren! |
| funk | Ein Hinweis, zwei Pole – trefft ihr die geheime Frequenz? (57) | Trefft die Frequenz! |
| uboot | Unsichtbar unter Wasser – lauschen, pingen, Torpedo los! (56) | Lauschen, pingen, Torpedo! |
| tourist | Alle kennen den Ort – nur einer nicht. Fragt euch durch! (56) | Einer kennt den Ort nicht! |
| sprueche | Schreibt die lustigste Antwort – die anderen stimmen ab! (56) | Die lustigste Antwort gewinnt! |
| kletter | Alle zugleich den Turm hoch – mit Hechtsprung nach vorn! (56) | Wer ist zuerst oben? |
| flieger | Ruft euch die Anweisungen zu – sonst geht der Sprit aus! (56) | Ruft euch alles zu! |
| blitz | 5-Sekunden-Spiele am Handy, alle gleichzeitig – 3 Leben! (56) | 5 Sekunden pro Spiel! |
| arena | Bomben legen, Kisten sprengen – wer steht als Letzte(r)? (56) | Bomben legen, Kisten sprengen! |
| wolfrunde | Einer erzählt – alle anderen ziehen eine geheime Karte. (55) | Werwolf am echten Tisch |
| kart | Verfolger-Kamera wie auf dem SNES – Gas, Drift, Items! (54) | Gas, Drift, Items! |
| teppich | Balance Board: Lehnend durch die Wüstenstadt fliegen! (53) | Fliegender Teppich! |
| sumo | Rempeln, schubsen, platsch – wer bleibt auf dem Steg? (53) | Wer bleibt auf dem Steg? |
| spion | Alle tragen Maske – nur dein Handy weiß, wer du bist! (53) | Wer ist der Spion? |
| rhythm | Vier Tasten, ein Song – wer bleibt am besten im Takt? (53) | Bleib im Takt! |
| golf | Alle putten gleichzeitig – Leuchtturm, Looping, Loch! (53) | Leuchtturm, Looping, Loch! |
| smash | Hau sie von der Bühne – wer zuletzt steht, gewinnt! (51) | Hau sie von der Bühne! |
| hilo | Vier Karten, dann die Pyramide – wer fährt den Bus? (51) | Wer fährt den Bus? |
| autoball | Stick, Gas, Boost – schiebt den Riesenball ins Tor! (51) | Fußball mit Autos! |
| auktion | Verdeckt bieten auf Trödel – Schatz oder Fälschung? (51) | Schatz oder Fälschung? |
| umzug | Sofa, Kühlschrank, Gartenzwerg – ab in den Laster! (50) | Ab in den Laster! |
| drache | Die Trommel gibt den Takt – paddelt alle zugleich! (50) | Paddelt im Takt! |
| stirn | Handy an die Stirn – dein Team erklärt, du rätst! (49) | Handy an die Stirn! |
| kopfball | Riesenköpfe, kleiner Ball – köpfen, kicken, Tor! (48) | Riesenköpfe, kleiner Ball! |
| bowling | Handy schwingen wie eine Bowlingkugel – Strike! (47) | Alle Pins abräumen! |
| boule | Legen oder schießen – wer liegt am Schweinchen? (47) | Wer liegt am Schweinchen? |
| bogen | Saugnapfpfeile, ein Treffer – und du bist raus! (47) | Ein Treffer – raus! |
| verstecken | Werdet zur Stehlampe – und bloß nicht bewegen! (46) | Werdet zur Stehlampe! |
| darts | 301 Single Out – wer kommt zuerst genau auf 0? (46) | Genau auf null! |
| wrap | Zutaten in der richtigen Reihenfolge greifen! (45) | Zutaten der Reihe nach! |
| parcours | Baut Fallen – und schafft es selbst ins Ziel! (45) | Fallen bauen, selbst durch! |
| kugel | Balance Board: Kugel über den Abgrund lehnen! (45) | Kugel über den Abgrund! |
| kingscup | Karte ziehen, Regel befolgen – auf den König! (45) | Auf den König! |
| tidy | Fegt das Chaos mit dem Besen in euren Korb! (43) | Fegt alles in den Korb! |
| kurve | Links, rechts – und bloß keine Spur rammen! (43) | Bloß keine Spur rammen! |
| stillepost | Schreiben, malen, raten – und dann lachen! (42) | Schreiben, malen, lachen! |
| sprint | Handtuch drauf, sobald die Sonne aufgeht! (41) | Handtuch drauf! |
| murder | Einer von euch ist nicht zum Tee hier ... (41) | Wer ist der Mörder? |
| turm | Stapelt euer Gepäck bis zum Gipfelkreuz! (40) | Stapeln bis zum Gipfel! |
| skisprung | Balance Board: Hocke, Absprung, fliegen! (40) | Hocke, Absprung, fliegen! |
| kopfkorb | Köpfen, werfen, dunken – ab in den Korb! (40) | Ab in den Korb! |
| descent | Den Abhang runter zum Rhein – springen! (39) | Runter zum Rhein! |
| werbinich | Alle sehen deine Figur – nur du nicht! (38) | Alle wissen’s – nur du nicht! |
| stars | Verbindet die Sterne zu Sternbildern! (37) | Sterne verbinden! |
| bomb | Begriff sagen, Bombe weitergeben! (33) | Sagen, weitergeben! |

Bleiben (≤ 31, schon Aufhänger): nhie „Wer es schon getan hat, trinkt!“, ttt „Licht aus – wer spielt falsch?“, wwe „Stimmt ab – wer ist gemeint?“, flunky „Werfen, trinken, laufen!“.

## Top 10 dieses Bereichs (größte Wirkung für Marlon, absteigend)

1. **Ein Zuschauer- und ein Ende-Screen für alle Spiele** (`core.ts` + 53 Screens): 👀 + 📺 bzw. 🏁 + 📺 statt 113× „… läuft – schau auf den Fernseher!“ / „… vorbei!“. Das ist der meiste Text im Rahmen, und jeder sieht ihn bei jedem Rauswurf.
2. **Regelkarte als System verschlanken:** max. 2 Steuer-Zeilen, keine `info`/`tv`-Tipp-Zeilen (40 Stück), keine „Ohne Sensor“-Zeilen, Sensor-Zeile höchstens „📱 Schwung = Wurf“, Ziel ≤ 50 Zeichen. `check:texte` passend verschärfen.
3. **Schnellkarte** (Icon, Titel, Piktos, BEREIT) für simple Spiele (wwe, nhie, hilo, bomb, kingscup, descent, wrap, sup, lieder, werbinich) und für alles, was heute schon lief (`intro.short`).
4. **Regelkarte am Handy ohne Doppelungen:** Ziel-Satz und Steuer-Zeilen nur am TV (Handy: Piktos + Silhouette). Haltungs-Zeile, „2/5 bereit“, „Du bist VIP: startet sofort …“ ✂. „Warte auf …“ → „⏳ Namen“.
5. **Lobby der Gäste aufräumen:** Modus-Erklärsätze weg; „Eigene Fragen“, „Farbmodus“ (12 Chips!) und „Ewige Tabelle“ zuklappen; Zählzeile „5 Spieler in der Lobby (davon …)“ weg; „Deine Punkte pro Spiel“ nur im Profil.
6. **VIP-Party-Einstellungen:** Kurzparty-Unterzeile, Pool-Satz, Brett-Beschreibung, 120-Zeichen-Absatz zu „Lange Spiele“, „Große Party (ohne Zeitbudget)“ kürzen bzw. streichen.
7. **Aufwärmrunde am TV:** Start-Tafel nur „AUFWÄRMEN! · nichts zählt“ + große Silhouette, ohne Ziel-Satz, Steuer-Zeilen und „Handy QUER halten · fertig? Am Handy BEREIT“; Leiste „✓ 2/4 · ⏳ Anna · ⏩ VIP“.
8. **Ergebnis-Fußzeilen und Untertitel als Symbole:** „👑📱 Nochmal · Anderes“, „👑📱 → Lobby/Brett“, Untertitel „🏆 Anna · 42“; am Handy „⏳ 👑 VIP wählt“ statt „Der Spielleiter entscheidet ... Nochmal oder ein anderes Spiel“.
9. **Taglines ≤ 30 Zeichen als reiner Aufhänger**, auf der Brett-Ansage-Karte ganz weg (die Regelkarte folgt sofort): 70 von 74 betroffen, Tabelle oben.
10. **Haltung nur, wenn sie zählt:** `ORIENT_TEXT.any` gar nicht zeigen, sonst „📱↔ QUER“ / „📱 hochkant“. Die Haltungs-Zeile in der Regelkarte fällt weg (Overlay/Karte erledigen das), ebenso die Unterzeilen „Anzeige wird gedreht – Sperre kann anbleiben“.

## Risiken / offene Fragen an Marlon

1. **Schnellkarte ohne Silhouette:** Wer ein simples Spiel zum ersten Mal spielt, sieht nur Titel + Piktos. Reicht das, oder soll die Silhouette beim *ersten* Mal des Abends immer kommen und erst ab `short` wegfallen?
2. **Steuer-Zeilen nur am TV:** Am Handy bliebe nur die beschriftete Silhouette. Wer beim Intro aufs Handy statt auf den TV schaut, sieht keinen Satz mehr. Im Handy-Modus (ohne TV) bleiben die Zeilen; ist das für den TV-Fall ok?
3. **Taglines:** auf ≤ 30 Zeichen kürzen (Vorschläge oben) oder ganz abschaffen und im Roulette nur Icon + Titel + Kurzform zeigen? Die Ziel-Sätze der Regelkarte decken den Inhalt ab.
4. **Zugeklappte Lobby-Kästen** (Farbmodus, Eigene Fragen, Ewige Tabelle): Wer farbenblind ist, muss den Farbmodus finden. Sichtbarer Knopf „🎨“ genug, oder bleibt der Farbmodus offen?
5. **„Am Handy BEREIT drücken“ am TV streichen:** Neue Gäste lernen das heute über diesen Satz. Der BEREIT-Knopf am Handy ist groß und pulsiert. Reicht das, oder bleibt am TV ein „📱 BEREIT“-Symbol?
