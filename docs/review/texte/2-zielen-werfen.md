# Zielen, Werfen, Schwingen, Kippen

Geprüft: Handy-Bausteine `client/controller/{throwFeedback,motionFeedback,throwInput,bowlingThrow,flunkyThrow,dartsThrow,golfPutt,twistGauge,aim,tilt,motion,slide}.ts`, Handy-Screens und TV-Szenen von bowling, boule, darts, golf, flunky, angeln, sekt, enten, wpistole, bogen, dazu `MINI_HOWTO`/`tagline` in `shared/games.ts`.
Kurzfazit: Die TV-Seite ist nach PR #132 schon schlank (Fakten-Chips statt Sätze). Der Text steckt fast ganz **am Handy**, und zwar genau dort, wo Marlon ihn nicht will: Anleitungen zum Halten/Schwingen/Wischen (bis zu 3× pro Screen), eine große Auswertungs-Karte nach **jedem** Wurf und lange Erklärtexte im Intro jedes Spiels.

## Muster in diesem Bereich

- **„Halten · schwingen · loslassen“ steht bis zu dreimal auf einem Screen.** Zeile über dem Knopf (`motionHint`), Knopf „HALTEN & SCHWINGEN“, beim Halten „SCHWINGEN … und loslassen!“, dazu nach einem Fehlversuch „Zu kurz – halten, schwingen, dann loslassen!“. So in Bowling, Boule, Flunkyball, Minigolf und Angeln. Genau das hat Marlon gemeint.
- **Auswertungs-Karte nach jedem Wurf** (`motionFeedback.ts` + `throwFeedback.ts`, eigene Fassung in `flunky.ts`): Titel, Quelle „Sensor“, Schwungkurve, Kraftbalken mit „68 % (gut: 55 %–88 %)“, 3–6 Messzeilen („Loslassen: 120 ms nach der Spitze“, „Handgelenk: 45° ↻ im Uhrzeigersinn“) und ein ganzer Satz mit „TIPP:“ davor. Sie steht auch beim **Zuschauen** und bleibt den ganzen Zug über sichtbar. Sie kommt in 4 Spielen vor: Bowling, Boule, Flunkyball, Minigolf.
- **Intro-Screens am Handy wiederholen die Regelkarte als Fließtext.** Das Spiel hat nach der Regelkarte noch eine eigene Phase `intro` (3,5–10 s). Darin zeigt der TV schon Fakten-Chips, das Handy dagegen Absätze: Angeln 344 Zeichen, Minigolf 255, Darts 5 Absätze, Sekt eine Liste mit 3 Schritten.
- **Fünf verschiedene Sensor-Abfragen mit Prosa** statt eines einheitlichen „📱 Sensor?“: `throwInput` (Bowling/Boule/Flunkyball), Angeln, Sekt, Ententeich, Wasserpistole, dazu Minigolf-Intro und Darts-Werkzeugleiste. Jede erklärt in einem Satz, wie man das Handy hält.
- **Korrektur-Sätze statt eines Worts:** „Kein Schwung erkannt – schwing das Handy nach vorn!“, „Zu fest gekurbelt. Wenn der Balken rot wird: loslassen!“, „Ein anderer Ball hat deinen getroffen – kostet dich nichts.“ Fehlgründe stehen oft **doppelt** da, einmal im Hinweis über dem Knopf und noch einmal in der Karte (`throwInput.ts:160–161`, `216–218`, `golf.ts:679–680`).
- **„Schau auf den Fernseher!“** steht nach jedem Wurf und in jedem Warte-Screen (Bowling, Boule, Minigolf, Flunkyball, Angeln, Sekt, Ententeich, Wasserpistole, Bogen). Das betrifft alle Bereiche; Vorschlag ist ein zentrales „📺“ als Standard in `tvHint()`.

## Bausteine (wirken in mehreren Spielen)

### Auswertungs-Karte `motionFeedback.ts` + `throwFeedback.ts` · Textlast heute 5/5 → nachher 1/5
Erscheint in: Bowling (Ziel- **und** Zuschau-Screen, große Fassung), Boule (Ziel kompakt, Zuschauen groß), Minigolf (kompakt), Flunkyball (kompakt, eigene Inhalte, siehe unten).

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `motionFeedback.ts:173–182, 205–206` | Karte mit Titel „Dein Schwung“/„Dein Wischer“/„Dein Putt“, Quelle „Sensor“/„Wischen“, Klapp-Link „Details +“ | ✂ Titel, Quelle und „Details“ weg; übrig bleibt nur der **Kraftbalken** (grüne Zone + Marker), ohne Rahmen | Bild statt Bericht |
| `motionFeedback.ts:176, 235–241, 255–317` | Schwungkurve (Pixel-Säulen, Spitze rot, Auswertungsfenster) | ✂ weg (höchstens hinter `?debug`) | Messgerät, nicht Spiel |
| `motionFeedback.ts:178, 218` + `throwFeedback.ts:87, 139, 177` | „68 % (gut: 55 %–88 %)“ · „62 % (Schweinchen: 54 %)“ · „45 % (nötig ca. 50 %)“ | ✂ Text unter dem Balken; die grüne Zone zeigt das Ziel | Balken sagt es schon |
| `motionFeedback.ts:179, 221–232` + `throwFeedback.ts:16–20, 45–54, 61–66, 109–114, 162–167` | Messzeilen: „Handy: 12° nach rechts gedreht“, „Kugel: leicht nach links“, „Handgelenk: 45° ↻ im Uhrzeigersinn (zu wenig)“, „Drall: ↺ leichter Linksdrall · 30 %“, „Richtung: 3° links vom Schweinchen“, „Länge: eher zu kurz“ | ✂ alle Zeilen. Einzige Ausnahme Bowling: 🔣 „↺ 30 %“ neben dem Balken | Ergebnis zeigt der TV |
| `motionFeedback.ts:335–337` | „Loslassen: 120 ms nach der Spitze – zu spät“ / „mitten im Schwung“ | ✂ weg | Millisekunden liest keiner |
| `motionFeedback.ts:180, 233` + `style.css:1948` | „TIPP: …“-Kasten, z. B. „Guter Wurf! Für Drall das Handgelenk beim Loslassen drehen: ↺ biegt nach links, ↻ nach rechts.“ | ✂ Kasten samt „TIPP:“-Präfix | Tipps = ausprobieren |
| `throwFeedback.ts:69–83` (Bowling-Tipps) | „Zu schwach – schwing den Arm kräftiger durch.“, „Sehr hart – etwas lockerer, dann greift der Drall besser.“, „Kugel ging leicht nach links – Handy beim Schwingen gerader halten oder Startposition anpassen.“, „Fast Drall – dreh das Handgelenk …“, „Guter Wurf – mit Drall in die Lücke neben dem Kopfpin gibt’s die meisten Strikes!“ | ✂ alle; falls doch etwas bleiben soll: 🔣 Marker rot/grün im Balken | Erklärsätze nach Wurf |
| `throwFeedback.ts:115–130` (Boule-Tipps) | „Zu kurz – etwa 12 % mehr Schwung.“, „Handy beim Schwingen etwas mehr nach links drehen.“, „Schöner Wurf – so bleibt die Kugel nah dran!“ | ✂ alle | dito |
| `throwFeedback.ts:169–173` (Golf-Tipps) + `26–27` | „Zu sanft – weiter zurückziehen.“, „Zu fest – ruhiger pendeln.“, „Handy beim Pendeln gerade halten – die Richtung kommt vom Pfeil.“, „Gute Dosierung!“, „Zu langsam – schneller und bis zum Rand wischen.“ | ✂ alle | dito |
| `motionFeedback.ts:343–344` | „Zu spät losgelassen – lass direkt am Ende des Schwungs los.“ / „Zu früh losgelassen – erst loslassen, wenn der Schwung durch ist.“ | ✂ weg | Timing-Lehre |
| `motionFeedback.ts:349–355` (`failFeedback`) | Karte „Kein Wurf erkannt“ + „Spitze: kaum Bewegung“ + „Dauer: 0,3 s“ + Grund als Tipp | ✂ ganze Karte; der Grund steht schon kurz am Knopf (siehe `throwInput`) | doppelt |
| `bowling.ts:266–299`, `boule.ts:344–382`, `flunky.ts:668–704` | Karte des **letzten** Wurfs auch im Zuschau-Screen (während andere werfen) | ⇄ nur auf dem eigenen Ziel-Screen, beim Zuschauen ✂ | Zuschauen = Stand, nicht Analyse |

Bleibt: der Kraftbalken mit grüner Zone als **Bild** (📊), im Bowling plus „↺/↻ %“. Nebeneffekt: Ohne Karte schrumpft der Schwung-Knopf nicht mehr auf 26 vh (`style.css:1957–1958`).

### Wurf-Eingabe `throwInput.ts` · Textlast heute 4/5 → nachher 1/5
Erscheint in: Bowling, Boule, Flunkyball (die Spiel-Texte stehen jeweils unten beim Spiel).

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `throwInput.ts:89` (`texts.ask`) | Satz über den Knöpfen, z. B. „📱 Wie echtes Bowling: Knopf halten, Arm schwingen, loslassen.“ | ✏ „📱 Sensor?“ | Wahl, keine Anleitung |
| `throwInput.ts:90–91` | „Bewegungssensor aktivieren“ · „Lieber wischen“ | ✏ „📱 Mit Sensor“ · „👆 Wischen“ | Knopf = 1–2 Wörter |
| `throwInput.ts:114` (`motionHint`) | Zeile über dem Schwung-Knopf, z. B. „📱 Halten · schwingen · loslassen“ | ✂ weg | Knopf sagt es |
| `throwInput.ts:111, 148` | Knopf „HALTEN & SCHWINGEN“, gehalten „SCHWINGEN … und loslassen!“ | ✏ „✊ HALTEN“ → gehalten „💨 SCHWING!“ | 1 Wort reicht |
| `throwInput.ts:160–161` | Fehlgrund in `.bw-hint` **und** in der Fail-Karte | ✏ nur noch einmal, kurz, im Knopf selbst (1 s), z. B. „Nochmal!“ | doppelt |
| `throwInput.ts:177, 216–218` (`padText`) | Wisch-Feld, z. B. „Kugel nach oben wischen!<br/>Schnell = hart · schräg = Richtung · im Bogen = Drall“; Fehlgrund ersetzt den Text **und** öffnet die Karte | ✏ „⬆ wischen“ (+ wippender Pfeil per CSS) | Pfeil statt Satz |
| `throwInput.ts:116, 180` | „Lieber wischen“ · „Mit Schwung werfen (Sensor)“ | ✏ „👆 Wischen“ · „📱 Sensor“ | kürzer |
| `throwInput.ts:181` | „Schwung-Steuerung geht nur über HTTPS – hier wird gewischt.“ – steht **bei jedem Wurf**, wenn ohne HTTPS gespielt wird (LAN-Standard ohne `PUBLIC_DOMAIN`) | ✂ am Handy; ⇄ höchstens einmal am Laptop/TV | Spieler kann nichts tun |
| `throwInput.ts:97, 136, 225` (Toasts) | „Kein Zugriff auf den Bewegungssensor – dann wischen!“ · „Kein Bewegungssensor gefunden – wisch stattdessen!“ · „Kein Zugriff auf den Bewegungssensor.“ | ✏ alle: „⚠ Kein Sensor → 👆“ | ⚠ bleibt, knapp |

### Fehlgründe in den Umrechnungen · heute 3/5 → nachher 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `bowlingThrow.ts:41,44` + `flunkyThrow.ts:75,77` + `golfPutt.ts:235,238` | „Zu kurz – halten, schwingen, dann loslassen!“ / „… ausholen, werfen, dann loslassen!“ / „… pendeln, dann loslassen!“ | ✏ „Nochmal!“ | Anleitung im Fehler |
| `bowlingThrow.ts:54` + `flunkyThrow.ts:87` + `golfPutt.ts:246` | „Kein Schwung erkannt – schwing das Handy nach vorn!“ / „Kein Wurf erkannt – Arm richtig durchschwingen!“ / „Kein Schwung erkannt – pendel das Handy wie einen Putter!“ | ✏ „Mehr Schwung!“ | 2 Wörter |
| `bowlingThrow.ts:100,105` + `flunkyThrow.ts:99,103` | „Nach OBEN wischen!“ · „Länger nach OBEN wischen!“ | ✏ „⬆ wischen!“ · „⬆ länger!“ | Pfeil statt OBEN |
| `golfPutt.ts:223` | „Weiter zurückziehen – dann loslassen!“ (kommt fast nur bei versehentlichem Antippen) | ✂ (still ignorieren) oder ✏ „↩ ziehen“ | Antippen ≠ Fehler |
| `angeln.ts:260` | `r.reason.replace('nach vorn', 'wie eine Angel nach vorn')` | ✂ den Replace mit entfernen, wenn die Texte oben gekürzt werden | hängt am alten Text |

### Drall-Anzeige `twistGauge.ts` · heute 2/5 → nachher 1/5 (nur Bowling)

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `twistGauge.ts:143` | Ruhe: „**Drall** / Handgelenk drehen“, gehalten: „**gerade** / kein Drall“, sonst „**Linksdrall** / 30 %“ | ✏ Ruhe: „↺ ↻“, gehalten gerade: „–“, sonst „↺ 30 %“ bzw. „↻ 30 %“ | Bogen + Mini-Bahn zeigen es |

Bleibt: Bogen-Pfeil, drehende Kugel und Mini-Bahn mit Kurve. Das ist genau die „kleine Animation“, die die versteckte Drall-Mechanik ohne Text erklärt.

`aim.ts`, `motion.ts`, `slide.ts`, `dartsThrow.ts`: keine sichtbaren Texte. `tilt.ts:101–109` (`tiltLabel` „◀ 12° MAX“, nur Kart) ist schon Symbol + Zahl. Bleibt.

## Spiel für Spiel

### bowling – Bowling · Textlast heute 4/5 → nachher 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `bowling.ts:112` | ask: „📱 Wie echtes Bowling: Knopf halten, Arm schwingen, loslassen.“ | ✏ „📱 Sensor?“ (siehe `throwInput`) | Wahl, keine Anleitung |
| `bowling.ts:113` | motionHint: „📱 Halten · schwingen · loslassen“ | ✂ | Knopf sagt es |
| `bowling.ts:114` | „Kugel nach oben wischen!<br/>Schnell = hart · schräg = Richtung · im Bogen = Drall“ | ✏ „⬆ wischen“ | ausprobieren |
| `bowling.ts:35` | „Startposition“ über dem ◀ ▶-Streifen | ✂ (Streifen mit Kugel erklärt sich) oder ✏ „↔“ | selbsterklärend |
| `bowling.ts:127` | „Wurf!“ + „Schau auf den Fernseher!“ | ✏ „🎳 Wurf! 📺“ | Symbol |
| `bowling.ts:18` | „Bowling!“ + „🎳 10 Frames · reihum · 💥 10 Pins = Strike“ | ✏ „🎳 10 Frames“ (TV zeigt dieselben Chips) | doppelt mit TV |
| `bowling.ts:290–293` | „Gleich bist du dran!“ + „Erst noch Anna.“ + „Zuletzt Ben: STRIKE!“ | ✂ „Erst noch …“; ✏ „Ben: 💥 STRIKE“ | Tafel markiert Zug |
| `shared/games.ts:175` (Regelkarte) | „Halten, schwingen, loslassen“ · „Handgelenk drehen = Drall“ · „Ohne Sensor: nach oben wischen“ | ✏ „Schwingen = Wurf“ · „Drehen = Drall“; ✂ die Zeile „Ohne Sensor“ (das Wischfeld zeigt sich selbst) | Marlons Beispiel |
| `shared/games.ts:45` (tagline) | „Handy schwingen wie eine Bowlingkugel – Strike!“ | ✏ „Alle neune – Strike!“ | Steuerung im Untertitel |

Bleibt: „Du bist dran!“ + „Frame 3/10 · Wurf 2 · 7 Pins“ (👉📊), Drall-Bild, Pin-Anzeige im Handy-Modus, `rollText` („💥 STRIKE ×3!“) und die Frames-Tafel (📊).

### boule – Boule · Textlast heute 4/5 → nachher 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `boule.ts:19–25` | „Du spielst für Gelb. ⚪ 3 pro Aufnahme · 🐷 nah ran · 🔙 hinten wirft · 🏆 13 Punkte (max. 6 Aufnahmen)“ | ✏ „Team 🟡 · ⚪×3“ (Rest zeigt der TV als Chips) | doppelt mit TV |
| `boule.ts:176` | „Schweinchen: **54 %** Kraft, etwas rechts“ | ✂ (Zielhilfe; der Balken danach zeigt die Zone) | Zielen = ausprobieren |
| `boule.ts:175` | „Gelb liegt vorn“ / „Noch keine Kugel im Spiel“ | ✏ „🐷 Gelb“ / ✂ | Symbol |
| `boule.ts:181, 201` | „Hoher Bogen, rollt aus“ / „Flach & hart – Kugeln wegschießen!“ | ✂; 🔣 Knöpfe „🌈 Legen“ · „💥 Schießen“ | Knopf + Icon reicht |
| `boule.ts:211` | „📱 Wie echtes Boule: Knopf halten, von unten schwingen, loslassen.“ | ✏ „📱 Sensor?“ | Wahl |
| `boule.ts:212` | „📱 Halten · schwingen · loslassen · 💪 = Weite · ↔ = Richtung“ | ✂ | Marlons Beispiel |
| `boule.ts:213` | „Kugel nach oben wischen!<br/>Schnell = weit · schräg = Richtung · im Bogen = Effet“ | ✏ „⬆ wischen“ | ausprobieren |
| `boule.ts:224` | „Schuss!/Wurf!“ + „Schau auf den Fernseher!“ | ✏ „⚪ Wurf! 📺“ | Symbol |
| `boule.ts:355` | „Du liegst am Schweinchen.“ / „Gelb liegt am Schweinchen.“ | ✏ „🐷 Du“ / „🐷 Gelb“ | Symbol + Name |
| `boule.ts:377` | „Dein Team ist dran – gebt Tipps!“ | ✂ | Aufforderung zum Reden |
| `boule.ts:364, 373` | „Das Schweinchen fliegt …“ · „Es wird gemessen …“ | ✏ „🐷 …“ · „📏 …“ | kürzer |
| `shared/games.ts:188` (Regelkarte) | „Legen oder Schießen wählen“ · „Knopf halten, Handy schwingen“ · „Ohne Sensor: nach oben wischen“ | ✏ „Legen / Schießen“ · „Schwingen = Wurf“; ✂ „Ohne Sensor …“ | wörtlich Marlons Kritik |

Bleibt: „Du bist dran!“, „Aufnahme 2/6 · noch 2 Kugeln“ (📊), Karte und Lupe im Handy-Modus, Tabelle mit ●-Punkten.

### darts – Darts · Textlast heute 4/5 → nachher 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `darts.ts:91–95` (Intro, 8 s) | 5 Absätze: „Jeder startet bei 301 und muss genau auf 0 …“, „👆 Finger aufs Handy halten, ziehen = zielen, loslassen = werfen. 📱 Oder Sensor-Modus …“, „Das Fadenkreuz atmet – ruhig halten, im richtigen Moment werfen!“, „Unter 0 = überworfen …“ | ✏ nur „🎯 301 → 0“ (TV zeigt 4 Chips) | Regelkarte + TV doppelt |
| `darts.ts:408` | Kurzanleitung bis zum ersten Dart: „Finger halten + ziehen = zielen · loslassen = werfen“ / „Handy bewegen = zielen · tippen = werfen“ | ✂ | ausprobieren |
| `darts.ts:441–444` (Wurffeld klein) | „Dart 1/3 · halten + ziehen = zielen, loslassen = werfen“ · „ziehen = zielen · ruhig halten = ruhiger“ · „Dart 1/3 · Handy wie eine Fernbedienung auf den TV richten“ | ✏ nur „Dart 1/3“ | Anleitung im Feld |
| `darts.ts:441–444` (Wurffeld groß) | „FINGER DRAUF“ · „LOSLASSEN = WERFEN“ · „TIPPEN = WERFEN“ | ✏ „👆 ZIELEN“ · „LOSLASSEN!“ · „TIPPEN!“ | 1 Wort |
| `darts.ts:431–437` | „Warte, ob noch jemand in dieser Runde auscheckt …“ · „Die Runde zählt nicht – nächste Runde wieder ab 40.“ · „Deine restlichen Darts verfallen.“ · „Warte auf die anderen …“ | ✏ „⏳“ · „Rest 40“ · ✂ · „⏳“ | Warten = Symbol |
| `darts.ts:312` | „Gedrückt halten, ziehen – erst Loslassen wirft.“ | ✏ „Halten + ziehen!“ | kürzer |
| `darts.ts:317` | „Moment – der letzte Dart fliegt noch.“ | ✂ (Fadenkreuz bleibt gelb stehen) | sieht man |
| `darts.ts:395` | „Mitte gesetzt: Handy zeigt jetzt aufs Bull.“ | ✏ „✓ Mitte“ | Bestätigung reicht |
| `darts.ts:404` | „Sensor-Modus geht nur über HTTPS.“ | ✂ | Spieler kann nichts tun |
| `darts.ts:376` | Toast „Keine Sensordaten – zurück zum Touch-Zielen.“ | ✏ „⚠ Kein Sensor → 👆“ | ⚠ knapp |
| `darts.ts:553` | „Checkout: T20 · D20“ / „Noch 2 Darts in dieser Runde“ | ✏ „🏁 T20 D20“; ✂ „Noch 2 Darts …“ (Feld zeigt „Dart 2/3“) | doppelt |
| `darts.ts:174` | „Single 20 · -20 → Rest 281 (automatisch)“ | ✏ „S20 −20 → 281“ (🤖 statt „(automatisch)“) | Zahl statt Satz |
| `darts.ts:592–597` (Rundenende) | „Diese Runde: -60 → Rest 241“ + „Platz 2“ + „Checkout: …“ + „Gleich LETZTE Runde – danach gewinnt der niedrigste Rest!“ | ✏ „−60 → 241 · Platz 2“ + „⚠ Letzte Runde!“ | Regel-Erinnerung weg |
| `shared/games.ts:196` (Regelkarte) | Ziel „Von 301 genau auf 0 – alle werfen gleichzeitig, unter 0 = überworfen.“ · „Finger halten + ziehen: zielen“ · „Loslassen = Wurf, Atmen abpassen“ · „Sensor: Handy bewegen, tippen“ | ✏ Ziel „Von 301 genau auf 0!“ · „Ziehen = zielen“ · „Loslassen = Wurf“; ✂ Sensor-Zeile | Zielen ausprobieren |

Bleibt: Scheibe mit atmendem Fadenkreuz, „Runde 3/8 · Rest 241“ (📊), Schnellwahl T20/BULL/T19, Ergebnis je Dart („TRIPLE 20!“, „ÜBERWORFEN!“) und die Tabelle.

### golf – Minigolf · Textlast heute 5/5 → nachher 2/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `golf.ts:100` (Intro, 10 s) | „6 Löcher, alle putten gleichzeitig. Halte das Handy quer: Finger aufs Feld, vom Ziel weg zurückziehen wie eine Schleuder, loslassen – je weiter, desto fester. Bälle stoßen sich an! Schleim kostet einen Schlag, max. 8 Schläge pro Loch.“ | ✂ ganzer Absatz; übrig bleibt „Minigolf!“ + Sensor-Knopf | TV-Chips + Regelkarte |
| `golf.ts:70` | „Bewegungssensor: dein Handy fragt einmal nach der Erlaubnis.“ / „Bewegungssensor (optional): putten mit Schwung.“ | ✂ (Knopf „📱 Sensor“ reicht) | Knopf sagt es |
| `golf.ts:101, 113, 692` | „📱 Bewegungssensor aktivieren“ · „📱 Nochmal fragen“ · „📱 Sensor aktivieren“ · „✋ Lieber ziehen“ | ✏ „📱 Sensor“ · „📱 Nochmal“ · „👆 Ziehen“ | Knopf = 1 Wort |
| `golf.ts:65–68` | „Kein Bewegungssensor – du puttest mit dem Finger.“ · „Sensor geht nur über https:// (QR-Code am TV) – hier wird gezogen.“ · „Verweigert. Tab schließen, Seite neu öffnen, „Erlauben“ tippen.“ · „Keine Sensordaten – du puttest mit dem Finger.“ | ✂ 1. und 4. (Knopf ausblenden); ✏ 2. „⚠ Sensor nur per https“; ✏ 3. „⚠ Verweigert – Tab neu öffnen“ | ⚠ bleibt, knapp |
| `golf.ts:689` | „Sensor aktiv ✓ – Ziel antippen, Knopf halten, pendeln.“ | ✏ „📱 ✓“ | Anleitung weg |
| `golf.ts:86` | „Par 3 · Gleich geht's los – Handy quer halten und auf den Fernseher schauen!“ | ✏ „Par 3“ (Dreh-Overlay erledigt „quer“) | doppelt |
| `golf.ts:437, 663, 670` | Knopf „HALTEN & SCHWINGEN“ → „PENDELN … und loslassen!“ | ✏ „✊ HALTEN“ → „💨 PENDELN!“ | 1 Wort |
| `golf.ts:784` | Hinweis „👆 Vom Ball zurückziehen wie eine Schleuder · weiter = fester“ (steht den ganzen Schlag) | ✂ (Schleuder-Linie + Kraftbalken zeigen es live) | ausprobieren |
| `golf.ts:783` | „🎯 Ziel antippen · 📱 Knopf halten, pendeln, loslassen“ | ✏ „🎯 antippen“ (Zielen per Antippen ist sonst nicht zu erraten) | Rest = Knopf |
| `golf.ts:777–778` | „Dein Schlag!“ + „Alle putten gleichzeitig – Anna, Ben auch.“ / „Nur noch du auf diesem Loch.“ | ✂ Unterzeile | Regel-Erinnerung |
| `golf.ts:770–772` | „Angestoßen!“ + „Ein anderer Ball hat deinen getroffen – kostet dich nichts.“ + „Gleich kannst du von der neuen Stelle aus putten.“ | ✏ „💥 Angestoßen!“; ✂ beide Unterzeilen | Erklärsatz |
| `golf.ts:770–772, 774–775` | „Ball rollt …“ + „Schau auf den Fernseher!“ + „Gleich bist du wieder dran.“ · „Schlag unterwegs …“ + „Schau auf den Fernseher!“ | ✏ „Ball rollt … 📺“; ✂ Rest | Warten = 1 Zeile |
| `golf.ts:762–768` | „Eingelocht!“ + „3 Schläge auf der Karte. Noch dran: Anna, Ben“ + „Du bist fertig mit diesem Loch – schau den anderen zu.“ · „Schluss für dieses Loch“ … „Nächstes Loch geht gleich los.“ | ✏ „Eingelocht! ⛳ 3“ + „⏳ Anna, Ben“; ✂ dritte Zeile | doppelt |
| `golf.ts:756` | „Alle fertig – gleich kommt die Scorekarte.“ | ✏ „⏳“ | Warten |
| `golf.ts:780` | „🏖️ Im Sand: 55 % Kraft – fester schlagen! …“ | ✏ „🏖️ fester!“ | versteckte Regel, kurz |
| `golf.ts:786` | „🤖 Dein Handy war weg – 2× hat der Computer für dich geputtet.“ | ✏ „🤖 2× auto“ | Zahl + Symbol |
| `golf.ts:470` | VIP: „Nochmal tippen! Wer noch spielt: +2, mind. 4“ | ✏ „Sicher? Rest +2“ | Bestätigung bleibt |
| `golf.ts:813, 815` | „Loch vorzeitig beendet: Wer noch spielte, bekommt Schläge + 2, mindestens 4.“ · „Gesamt: 12 Schläge (+2) · Schau auf den Fernseher – gleich geht es weiter!“ | ✏ „⏭ Rest +2“ · „Gesamt 12 (+2)“ | Zahl statt Satz |
| `golf.ts:58, 650` (Toasts) | „Sensor nicht erlaubt – du puttest mit dem Finger.“ · „Kein Bewegungssensor gefunden – zieh stattdessen zurück!“ | ✏ „⚠ Kein Sensor → 👆“ | ⚠ knapp |
| `golf.ts:679–680` | Fehlgrund in `.gf-hint` **und** in der Fail-Karte | ✏ einmal, kurz („Nochmal!“) | doppelt |
| `shared/games.ts:197` (Regelkarte) | „Zurückziehen wie Schleuder“ · „Ziehweg = Kraft“ · „Mit Sensor: Handy pendeln“ | ✏ „Zurückziehen, loslassen“; ✂ die anderen beiden | eine Zeile reicht |

Bleibt: Kopfzeile „Loch 2/6 · Par 3 · Schlag 2 · Ges. 5 (+1) · 1:23“ (📊), Karte mit Schleuder-Linie, Live-Kraftbalken „Kraft ▮▮▮ 45 %“ (Bild/Zahl), „Dein Schlag!“ / „HOLE-IN-ONE!“ (👉), Scorekarte. Im Sensor-Modus bleibt „🎯 antippen“, weil das Zielen dort an einer unsichtbaren Stelle passiert.

### flunky – Flunkyball · Textlast heute 5/5 → nachher 2/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `flunky.ts:106` | „1. Pfeil-Knöpfe: Pfeil am TV auf die Flasche drehen (Wind vorhalten!)<br/>2. Werfen – Schwung = Weite“ | ✂ | Regelkarte sagt es |
| `flunky.ts:224` | ask: „◀ ▶ Pfeil auf die 🍾 drehen, dann 📱 Knopf halten, schwingen, loslassen.“ (**Fehler:** Die Knöpfe sind ▲ ▼, nicht ◀ ▶) | ✏ „📱 Sensor?“ | Wahl + Bug |
| `flunky.ts:225` | „📱 Halten · ausholen · loslassen · 💪 = Weite“ | ✂ | Knopf sagt es |
| `flunky.ts:226` | „Ball nach oben schnippen!<br/>Schnell = weit · gerade wischen“ | ✏ „⬆ wischen“ | ausprobieren |
| `flunky.ts:228–229` | „HALTEN & WERFEN“ → „WERFEN … und loslassen!“ | ✏ „✊ HALTEN“ → „💨 WURF!“ | 1 Wort |
| `flunky.ts:98` | „Abstand zur Flasche: **9,4 m**“ | 🔣 „📏 9,4 m“ | Zahl reicht |
| `flunky.ts:76–78` | „Wind: mittel – treibt den Ball am TV nach OBEN“ | ⇄ am TV schon sichtbar (Text + Pusteblumen); im Handy-Modus 🔣 „💨 ▲ mittel“ | doppelt mit TV |
| `flunky.ts:145` | „1,5° nach oben“ / „geradeaus“ neben dem Pfeil | 🔣 „▲ 1,5°“ / „0°“ | Symbol + Zahl |
| `flunky.ts:249` | „Wurf!“ + „Kraft 64 % – schau auf den Fernseher!“ | ✏ „Wurf! 💪 64 %“ | Zahl bleibt |
| `flunky.ts:485–491, 510` (`flunkyFeedback`) | Messzeilen „Weite: 1,2 m zu kurz“, „Seite: 0,3 m oben vorbei“, „Pfeil: 1,5° zu weit oben“, „Wischer: 4° schräg → Ball 0,8° hoch“, „Schwung: 980 °/s“, „Loslassen: …“; Balken „64 % (Treffer: 58–70 %)“ | ✂ Zeilen und Balkentext; bleibt der Balken mit Trefferzone | Bild statt Bericht |
| `flunky.ts:497–506` | Tipps: „TREFFER! Genau so – nächstes Mal stehst du woanders.“, „Zu kurz – etwa 12 % mehr Schwung.“, „Gerade nach oben wischen – schräg verzieht den Ball.“, „Pfeil etwa 1,5° weiter nach oben drehen (Wind vorhalten).“ | ✂ alle | Zielen = ausprobieren |
| `flunky.ts:544, 568` | „So schnell tippen wie du kannst – höchstens 30 % pro Treffer!“ → „… – noch 12 % in diesem Treffer!“ · „Schluck-Limit erreicht – gleich steht die Flasche wieder.“ | ✏ „🍺 noch 12 %“ · „✋ Limit!“ (Strich im Balken zeigt die Grenze) | Zahl statt Satz |
| `flunky.ts:537` | „… oder Handy schütteln!“ | 🔣 „📳“ unter dem Knopf | Symbol |
| `flunky.ts:575–576` | „LAUF! Stell die Flasche auf!“ + „Tippen = Laufen. Je schneller, desto weniger trinken die anderen!“ | ✏ „LAUF!“; ✂ Satz | Knopf „LAUFEN!“ reicht |
| `flunky.ts:682` | „Dein Team ist dran – gebt Tipps!“ · „Hoffentlich daneben!“ | ✂ beide | Flavor am Handy |
| `flunky.ts:693` | „Anna läuft für Team Blau – anfeuern!“ | ✏ „🏃 Anna“ | Name + Symbol |
| `flunky.ts:701` | „Runde 2/3 · Bier im Schnitt (voll = 100 %)“ | ✏ „Runde 2/3“ | Erklärung des Balkens |
| `flunky.ts:63` | „Beide Teams haben gleich viel getrunken.“ | ✂ (Titel „UNENTSCHIEDEN!“) | doppelt |
| `shared/games.ts:157` (Regelkarte) | „▲ / ▼: zielen, Wind vorhalten“ · „Schwung/Wischen: Kraft = Weite“ · „TRINKEN! / LAUFEN!: bei Treffer“ | ✏ „▲ ▼ = zielen“ · „Schwung = Weite“ · „Treffer = TRINKEN!“ | Stichpunkt |

Bleibt: Team-Abzeichen, „Du wirfst! · Runde 2/3“ (👉📊), Pfeil-Anzeige bzw. Wiese im Handy-Modus, Trefferbalken, „TREFFER! Trinken!“ + Bier-Pegel, Team-Pegel und 🎯-Zähler, „❌ Zu kurz!“ im Handy-Modus (`missHint` ist schon kurz).

### angeln – Angeln · Textlast heute 5/5 → nachher 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `angeln.ts:161–166` (Intro, 7 s) | 3 Absätze, 344 Zeichen: „Auswerfen: Knopf halten, Handy nach vorn schwingen, loslassen – je kräftiger, desto weiter. Weit draußen ist es tief: größere Fische!“ / „Biss: Die Pose taucht ab, das Handy brummt bzw. piept – sofort … ANSCHLAGEN tippen. Zu früh verscheucht ihn!“ / „Drill: Halten = kurbeln. Die Spannung muss im grünen Bereich bleiben …“ | ✂ alles bis auf „🎣 Gleich geht’s los“ + Uhr (TV zeigt 4 Chips) | größter Einzeltext |
| `angeln.ts:136` | „Mit Bewegungssensor wirfst du mit echtem Schwung aus, reißt die Rute beim Biss hoch und kippst das Handy gegen den Zug des Fischs.“ | ✏ „📱 Sensor?“ | Wahl |
| `angeln.ts:137–138` | „Bewegungssensor aktivieren“ · „Lieber wischen & tippen“ | ✏ „📱 Mit Sensor“ · „👆 Ohne“ | 1–2 Wörter |
| `angeln.ts:216` | „Knopf halten, Handy wie eine Rute nach vorn schwingen und loslassen. Schwung = Weite.“ | ✂ | Marlons Beispiel |
| `angeln.ts:217, 250, 257` | „HALTEN & SCHWINGEN“ → „SCHWINGEN … und loslassen!“ | ✏ „✊ HALTEN“ → „💨 SCHWING!“ | 1 Wort |
| `angeln.ts:276` | „Köder nach OBEN wischen!<br/>Schnell = weit = tief“ | ✏ „⬆ wischen“ | ausprobieren |
| `angeln.ts:279–280` | „Mit Schwung (Sensor)“ · „Schwung-Steuerung geht nur über HTTPS – hier wird gewischt.“ | ✏ „📱 Sensor“; ✂ HTTPS-Zeile | s. `throwInput` |
| `angeln.ts:209` | „Wusch!“ + „Weite 72 %“ | ✏ „Wusch! 72 %“ | kürzer |
| `angeln.ts:346` | „Biss? Handy ruckartig hochreißen oder tippen! Zu früh verscheucht den Fisch.“ / „Biss? Sofort tippen! …“ | ✂ (Knopf wird bei Biss zu „JETZT!“, dazu Brummen und Ton) | Knopf zeigt es |
| `angeln.ts:347` | „Einholen & neu auswerfen“ | ✏ „↩ Neu“ | Knopf = 1 Wort |
| `angeln.ts:394` | „Tiefe: Mittelwasser · Weite 72 %“ | ✏ „🌊 Mittelwasser“ | Symbol |
| `angeln.ts:447` | „HALTEN“ + „= kurbeln“ | ✂ „= kurbeln“ | Knopf reicht |
| `angeln.ts:449` | „Zieht der Fisch zur Seite? Handy in die andere Richtung kippen!“ | ✂ (Pfeil unten sagt es im Moment) | doppelt |
| `angeln.ts:529–530` | „◀ zieht nach links – kipp nach RECHTS!“ | 🔣 Sensor: „🐟◀ · kipp ▶“; ohne Sensor: „🐟◀“ | Pfeil statt Satz |
| `angeln.ts:433` | „Fühlt sich leicht an …“ / „Ein kleiner Zappler!“ / „Der zieht ordentlich!“ / „EIN RIESE!“ | 🔣 „🐟“ / „🐟🐟“ / „🐟🐟🐟“ / „🐋!“ | Flavor → Symbol |
| `angeln.ts:536` | „Zu fest! Loslassen!“ · „Zu locker! Kurbeln!“ | ✏ „LOSLASSEN!“ · „KURBELN!“ | Imperativ reicht |
| `angeln.ts:545–549` | Untertitel bei Verlust: „Du hast angeschlagen, bevor er richtig gebissen hat – der Fisch ist weg.“ · „Der Fisch hat den Köder geklaut. Beim nächsten Brummen schneller anschlagen!“ · „Zu fest gekurbelt. Wenn der Balken rot wird: loslassen!“ · „Die Schnur war zu locker – öfter halten!“ · „Die Zeit ist um.“ | ✂ alle Untertitel; die Titel bleiben („Zu früh!“, „Zu spät!“, „Schnur gerissen!“, „Entwischt!“, „Feierabend!“) | Korrektur-Tipps |
| `angeln.ts:47` | „Du hast 120 Punkte geangelt. Schau auf den Fernseher!“ | ✏ „⭐ 120 · 📺“ | Zahl |
| `angeln.ts:55, 46` | „Die letzten Drills laufen noch – schau auf den Fernseher!“ · „Angeln läuft – schau auf den Fernseher!“ | ✏ „⏳ 📺“ | Warten |
| `angeln.ts:146, 233, 323` (Toasts) | „Kein Zugriff auf den Sensor – dann wischen & tippen!“ · „Keine Sensordaten – wisch stattdessen!“ · „Kein Zugriff auf den Bewegungssensor.“ | ✏ „⚠ Kein Sensor → 👆“ | ⚠ knapp |
| `shared/games.ts:201` (Regelkarte) | „Auswerfen: halten und schwingen“ · „ANSCHLAGEN: beim Biss sofort“ · „HALTEN: kurbeln (Drill)“ | ✏ „Schwingen = auswerfen“ · „Biss → ANSCHLAGEN“ · „HALTEN = kurbeln“ | Stichpunkt |

Bleibt: Uhr + „120 P. · 3 Fänge“ (📊), „Auswerfen!“, „Warte auf einen Biss …“ / „Da zupft was …“ / „BISS!“ / „JETZT!“ (👉), Spannungsbalken mit grüner Zone, Fang-Screen mit Bild, Name, kg und Punkten.

### sekt – Sektkorken · Textlast heute 4/5 → nachher 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `sekt.ts:199–203` (Intro, nur 3,5 s) | „Gleich wird geschüttelt!“ + 3-Schritt-Liste („Daumen auf den Korken – halten, solange du willst.“, „Schütteln = Druck. Er sinkt langsam wieder.“, „Loslassen = PLOPP! Mehr Druck = weiter. Zu lange im Roten = PENG, 0 m.“) | ✂ Liste (in 3,5 s ohnehin nicht lesbar, Regelkarte + TV-Chips sagen es) | doppelt |
| `sekt.ts:205` | „Test: schüttel mal!“ + Messbalken | ✏ „📳 Test“ (Balken bleibt – das ist Ausprobieren!) | gut, nur kürzer |
| `sekt.ts:206` | „3 Durchgänge – der beste Wurf zählt.“ / „Blitz-Runde: ein Wurf entscheidet!“ | ✂ (TV-Chip „3× · bester zählt“) | doppelt mit TV |
| `sekt.ts:106` | „Mit Bewegungssensor schüttelst du das Handy wie eine echte Sektflasche – dein Daumen hält dabei den Korken fest.“ | ✏ „📱 Sensor?“ | Wahl |
| `sekt.ts:107–108, 239` | „Bewegungssensor aktivieren“ · „Lieber reiben (ohne Sensor)“ · „Lieber reiben“ / „Mit Bewegungssensor“ | ✏ „📱 Mit Sensor“ · „👆 Reiben“ / „📱 Sensor“ | 1–2 Wörter |
| `sekt.ts:237` | Daumen-Feld: „DAUMEN DRAUF“ + „halten & schütteln<br/>loslassen = PLOPP!“ / „FINGER DRAUF“ + „und schnell hoch & runter reiben<br/>loslassen = PLOPP!“ | ✏ nur „DAUMEN DRAUF“ / „FINGER DRAUF ↕“ | Ansage oben sagt den Rest |
| `sekt.ts:360` | „Daumen drauf – sonst kein Druck!“ · „Finger drauf und reiben!“ | ✏ „👍 DRAUF!“ · „👆 DRAUF!“ | doppelt mit Feld |
| `sekt.ts:340` | „✓ kommt an!“ / „schüttel kräftiger!“ / „reib schneller!“ / „Sensor ✓“ | ✂ (Messbalken daneben zeigt es) oder 🔣 „✓“ / „⬆“ | Balken = Bild |
| `sekt.ts:433` | „Flasche geplatzt – 0 m.“ · „So weit flog dein Korken.“ · „Kein Wurf in diesem Durchgang.“ | ✂ alle (große Zahl bzw. „PENG!“ steht darüber) | doppelt |
| `sekt.ts:436` | „Schau auf den Fernseher – gleich geht’s weiter. Daumen bereit!“ · „Gleich kommt die Siegerehrung – schau auf den Fernseher!“ | ✏ „⏳ 📺“ | Warten |
| `sekt.ts:46` | „Sektkorken läuft – schau auf den Fernseher!“ | ✏ „📺“ | Warten |
| `sekt.ts:117, 149, 300` (Toasts) | „Kein Zugriff auf den Sensor – dann wird gerieben!“ · „Keine Sensordaten – reib stattdessen!“ · … | ✏ „⚠ Kein Sensor → 👆“ | ⚠ knapp |
| `client/host/SektScene.ts:742` (TV, die ganze Schüttelphase) | „📳 Schütteln · 👍 los = PLOPP · 🟥 = PENG“ | ✏ „📳 SCHÜTTELN!“ | Regel-Erinnerung |
| `shared/games.ts:174` (Regelkarte) | „Daumen auf den Korken halten“ · „Schütteln = Druck (oder reiben)“ · „Loslassen = PLOPP! Bester von 3“ | ✏ „Daumen drauf“ · „Schütteln = Druck“ · „Loslassen = PLOPP!“ | Stichpunkt |

Bleibt: Ansagen „SCHÜTTELN!“ / „ROT! LOSLASSEN!“ / „Gleich rot … jetzt?“ / „PLOPP! 12,3 m“ / „PENG! Geplatzt – 0 m“ (👉📊), Druck-Säule, „Best 12,3 m · ⏱8“, „Bestweite · Platz 2 von 5“, Würfe-Liste am Ende.

### enten – Ententeich · Textlast heute 2/5 → nachher 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `enten.ts:45` | „Halte dein Handy wie eine Lichtpistole: Oberkante zeigt auf den Fernseher, Display nach oben.“ | ✏ „📱 Sensor?“ (die Mitte wird beim ersten Messwert gesetzt, „Zentrieren“ gibt es auch) | Wahl |
| `enten.ts:46–47` | „Bewegungssensor aktivieren“ · „Lieber Touchpad“ | ✏ „📱 Mit Sensor“ · „👆 Touchpad“ | 1–2 Wörter |
| `enten.ts:81` | „Auf die TV-Mitte zielen, dann „Zentrieren“ tippen.“ (steht dauerhaft) | ✂; ✏ Knopf „⊕ Mitte“ | Knopf reicht |
| `enten.ts:79, 182–195` | Mini-Feld-Text „Sensor …“ → Winkel „◀ 12° · ▲ 4°“ | ✂ (der Punkt im Mini-Feld zeigt die Lage) | Messwerte |
| `enten.ts:82` | „Touchpad – wischen zum Zielen“ | 🔣 „👆“ | ausprobieren |
| `enten.ts:84` | „SCHUSS“ + „nach unten wischen = nachladen“ | ✂ Unterzeile (Knopf „Nachladen“ + „LEER – wischen!“ reichen) | doppelt |
| `enten.ts:261` | „LEER – wischen!“ | ✏ „LEER! ⬇“ | Symbol |
| `shared/games.ts:47` (tagline) | „Handy auf den TV richten und abdrücken – aber nicht auf die Angler!“ | ✏ „Enten ja, Angler nein!“ | Steuerung im Untertitel |

Bleibt: Welle/Zeit/Punkte (📊), Munition als Kugeln, „Zielt schon mal!“, „Lade …“, „Combo x3“, TV-Chip „🎯 🦆 ja · 🎣 Angler nein!“.

### wpistole – Wasserpistolen-Duell · Textlast heute 3/5 → nachher 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `wpistole.ts:179` | „Mit Bewegungssensor hältst du das Handy wie eine Pistole im Holster (Oberkante nach unten) und reißt es bei „ZIEHT!“ hoch.“ | ✏ „📱 Sensor?“ | Wahl |
| `wpistole.ts:180–181, 225` | „Handy als Wasserpistole“ · „Lieber Touch (halten + tippen)“ · „Lieber Touch“ / „Bewegungssensor“ | ✏ „📱 Mit Sensor“ · „👆 Touch“ | 1–2 Wörter |
| `wpistole.ts:222` | HOLSTER-Feld: „gedrückt halten – bei ZIEHT! loslassen und oben auf den Gegner tippen“ | ✂ Unterzeile (Ansage oben führt Schritt für Schritt) | doppelt |
| `wpistole.ts:223` | SPRITZ-Feld: „Holster = Oberkante nach unten. Bei ZIEHT! hochreißen, auf den TV zielen, hier tippen“ | ✂ Unterzeile | doppelt |
| `wpistole.ts:525` | „Übe schon mal: Knopf halten!“ / „Übe schon mal: Handy nach unten!“ | ✏ „Übung: ✊ halten“ / „Übung: 📱⬇“ | kürzer |
| `wpistole.ts:534` | „HOLSTER drücken + halten!“ · „Handy nach unten halten!“ | ✏ „✊ HOLSTER!“ · „📱 ⬇ runter!“ | Imperativ |
| `wpistole.ts:539` | „Nicht zucken – auch nicht bei ZIEGE!“ | ✏ „Nicht zucken!“ (die ZIEGE-Falle steht im TV-Intro) | Überraschung lassen |
| `wpistole.ts:532` | „Eimer Wasser über den Kopf ...“ | ✂ („FRÜHSTART!“ reicht) | Flavor am Handy |
| `wpistole.ts:536` | „Gegner: Anna“ | ✏ „⚔ Anna“ | Symbol |
| `wpistole.ts:77–78, 147` | „Gleich geht es um den Sheriff-Stern. Hand ans Holster!“ · „Schau auf den Fernseher – gleich kommt das Finale.“ | ✏ „⭐ Finale!“ · „⏳ Finale“ | Warten |
| `wpistole.ts:83, 148` | „Schau auf den Fernseher und feuere an!“ · „Runde 2/3 · Feuer die anderen an!“ | ✏ „📺“ · „Runde 2/3“ | Aufforderung weg |
| `WpistoleScene.ts:341, 344` (TV-Kopfzeile zwischen Duellen) | „wer zuerst 3 Duelle gewinnt“ · „die besten zwei kommen ins Finale“ | ✏ „bis 3 Siege“ · „Top 2 → Finale“ | Stichpunkt |

Bleibt: Ansagen „Bereit ... Hand am Holster“, „Warte auf ZIEHT! ...“, „ZIEHT!“, „Loslassen + tippen!“, „Tipp auf den Gegner!“, „FRÜHSTART!“, „TROCKEN GEBLIEBEN!“, „PLATSCH – nass!“, „Treffer 0,42 s!“ (👉📊). Die Regelkarte (`shared/games.ts:199`) ist schon knapp: nur „Zielen, tippen = spritzen“ ✏ „Tippen = spritzen“.

### bogen – Bogen-Arena (Aufwärmrunde) · Textlast heute 2/5 → nachher 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `bogen.ts:52` | Stick-Feld: „Laufen + Zielen (8 Richtungen) · ▼ = durch Planken fallen“ | ✏ „🕹 laufen · zielen“ | Aufwärmrunde = ausprobieren |
| `bogen.ts:105` | Dauer-Hinweis „🕹 = Schussrichtung · DASH fängt Pfeile“ | ✂ (Richtungspfeil am Stick zeigt die Schussrichtung) | Anleitung |
| `bogen.ts:103` | „🏹 Köcher leer → über steckende Pfeile laufen!“ | ✏ „🏹 leer → einsammeln“ | kürzer |
| `bogen.ts:104` | „💨 Ausweichen – Pfeile jetzt fangen!“ | ✏ „💨 fangen!“ | kürzer |
| `bogen.ts:101` | „Runde 2 … 🎯 1 Treffer = raus (auch 🦘 Kopfsprung)“ | ✏ „Runde 2 · 🎯🦘 = raus“ | Stichpunkt |
| `bogen.ts:102` | „🏆 Rundensieg – du stehst als Letzte(r)!“ | ✏ „🏆 Rundensieg!“ | Begründung weg |
| `bogen.ts:30` | „Puff – du bist für diese Runde raus. Tipp auf den Sieger!“ | ✏ „💀 Raus!“ (Wetten bringt die Zuschauer-Leiste selbst) | doppelt |
| `bogen.ts:22, 26` | „Bogen-Arena läuft – schau auf den Fernseher!“ · „Du hast die Bogen-Arena gewonnen!“ | ✏ „📺“ · ✂ (Titel „Meisterschütze!“ reicht) | doppelt |

Bleibt: Köcher mit Pfeilen („3×“, „leer!“), Rundenpips, Power-up-Titel, Knöpfe DASH/SCHUSS/SPRUNG, Zielrichtungspfeil am Stick. TV (`BogenScene.ts`) ist schon knapp.

### TV-Szenen allgemein
Bowling, Boule, Darts, Minigolf, Angeln, Flunkyball, Ententeich und Bogen haben schon Fakten-Chips (`introFacts`) statt Sätzen. Zum Zielen erklärt keine Szene etwas. Zu ändern sind nur die zwei Zeilen oben: `SektScene.ts:742` und `WpistoleScene.ts:341/344`. Der Rest bleibt.

## Top 10 dieses Bereichs (größte Wirkung für Marlon, absteigend)

1. **Auswertungs-Karte nach jedem Wurf auf den Kraftbalken eindampfen** (`motionFeedback.ts`, `throwFeedback.ts`, `flunky.ts:476–514`). Kurve, Messzeilen, „TIPP:“-Satz und Fail-Karte fallen weg. Beim Zuschauen ganz weg. Betrifft 4 Spiele, und das bei jedem einzelnen Wurf.
2. **„Halten · schwingen · loslassen“ streichen** (`motionHint` in Bowling, Boule und Flunkyball, `angeln.ts:216`, `golf.ts:783–784`). Knopf nur noch „✊ HALTEN“ → „💨 SCHWING!“. Das ist wörtlich Marlons Kritik.
3. **Intro-Absätze am Handy streichen**: Angeln (`angeln.ts:161–166`, 344 Zeichen), Minigolf (`golf.ts:100`), Darts (`darts.ts:91–95`), Sekt-Liste (`sekt.ts:199–206`). TV-Chips und Regelkarte sagen es schon.
4. **Fehlgründe auf ein Wort** („Nochmal!“, „Mehr Schwung!“, „⬆ wischen!“) und nur einmal anzeigen (`bowlingThrow.ts`, `flunkyThrow.ts`, `golfPutt.ts`, `throwInput.ts:160/216`, `golf.ts:679`).
5. **Eine einheitliche Sensor-Frage** „📱 Sensor?“ mit [📱 Mit Sensor] [👆 Ohne] statt 6 Prosa-Varianten (`throwInput`, Angeln, Sekt, Ententeich, Wasserpistole, Minigolf).
6. **Wischfeld-Texte → „⬆ wischen“** (Bowling, Boule, Flunkyball, Angeln). Weg mit „Schnell = hart · schräg = Richtung · im Bogen = Drall“.
7. **Minigolf-Statuszeilen** auf je ein Wort bzw. Symbol + Zahl (`golf.ts:756–786`). Weg mit „Ein anderer Ball hat deinen getroffen – kostet dich nichts.“ und „Vom Ball zurückziehen wie eine Schleuder · weiter = fester“.
8. **Angeln: Verlust-Untertitel und Drill-Sätze** streichen (`angeln.ts:433, 449, 529–530, 545–549`). Die Titel reichen; „🐟◀ · kipp ▶“ statt Satz.
9. **HTTPS-Hinweis bei jedem Wurf** im LAN ohne HTTPS streichen (`throwInput.ts:181`, `angeln.ts:280`, `darts.ts:404`, `golf.ts:66`).
10. **Regelkarten-Zeilen dieser Spiele kürzen** (`shared/games.ts:157,174,175,188,196,197,201`): „Knopf halten, Handy schwingen“ → „Schwingen = Wurf“. Die „Ohne Sensor: nach oben wischen“-Zeilen entfallen.

## Risiken / offene Fragen an Marlon

1. **Halten ist nicht zu erraten.** Wer nur tippt, bekommt gar nichts. Deshalb bleibt am Knopf ein Wort („✊ HALTEN“) und nach einem kurzen Tipp „Nochmal!“. Reicht dir das, oder soll der Knopf ganz ohne Text sein (nur Icon + kurze Wackel-Animation)?
2. **Die Auswertungs-Karte ist auch ein Mess-Werkzeug** (Schwungkurve, Drall-Winkel, ms), mit dem die Sensor-Erkennung abgestimmt wurde (`npm run test:bowling`/`test:flunky`). Vorschlag: nur noch mit `?debug` in der Adresse oder am Laptop. Oder soll sie ganz raus?
3. **Bowling-Drall ist eine versteckte Mechanik.** Ohne die Drall-Anzeige (Bogen + Mini-Bahn) und die Regelkarten-Zeile „Drehen = Drall“ findet man sie kaum. Beides würde ich behalten, nur die Beschriftung kürzen. Einverstanden?
4. **Zielhilfen mit Zahlen** („🐷 54 % Kraft“ bei Boule, „📏 9,4 m“ bei Flunkyball, „🏁 T20 D20“ bei Darts): Boule-Kraft streichen (ausprobieren), Abstand und Checkout als Symbol + Zahl behalten? Oder alles raus?
5. **Sensor-Erlaubnis**: Auf dem iPhone muss sie per Tipp kommen, also bleibt der Knopf. Mit HTTPS könnte man auf Android die Frage ganz überspringen und gleich den Sensor nehmen (keine Text-, sondern eine Code-Änderung). Soll die Sensor-Frage einmal pro Abend kommen (z. B. in der Handy-Übung) statt in jedem Spiel neu?
