# Echtzeit-/Stick-Spiele, Teil 1 (arena, sup, tidy, kart, autoball, kurve, igel, smash, sumo, kopfball/kopfkorb, wackel, parcours, kletter, zauber, uboot)

## Muster in diesem Bereich
- **Dauer-Tipps im Spiel:** Die Mittelspalte bzw. Info-Box am Handy zeigt während des ganzen Spiels einen Erklärsatz, manche wechseln alle 5–6 s zwischen zwei Tipps. Beispiele: Kopfball „Hohe Bälle köpfen, flache Bälle schießen!“, Zauber „ANGRIFF wirft einen Feuerball, der Gegner verfolgt. EILE = …“, Aufräumen „Besen voran schieben · im Bogen mitnehmen · SPRINT = Schuss“, Gipfelsturm „Länger halten = höher“. Bis auf Kopfball-Korb, Igel und Parcours sind alle Spiele hier Aufwärm-Spiele (`WARMUP_KINDS`), und der TV zeigt beim Aufwärmen schon die Steuer-Zeilen mit animierter Handy-Silhouette. **Vorschlag: alle weg.** Das Feld bleibt leer und meldet sich nur bei Ereignissen (Tor, Treffer, Gefahr).
- **Mechanik-Erklärungen bei jedem Zustand:** Für jeden Zustand gibt es einen Titel plus einen erklärenden Satz. Beispiele: Wackel „Gepackt!“ + „Zur Kante schleppen, Stick nach außen und GREIFEN loslassen = Wurf!“, Smash beim Ausführen eines Moves „Fußdüsen heben ihn langsam, aber weit nach oben – mit dem Stick lenken. Einmal pro Sprung.“. **Vorschlag:** Titel/Symbol bleibt, der Satz fällt weg. Höchstens 2 Wörter bleiben, und nur bei versteckten Mechaniken.
- **Stick-Beschriftungen** in 7-px-Schrift unter jedem Stick: „LAUFEN · Daumen irgendwo aufsetzen“, „Laufen · Laufrichtung = Zielrichtung“, „Bewegen · ▲ = springen · ▼ = ducken / durchfallen“. Die gestrichelte Zone zeigt schon, wo der Stick ist, und die Handy-Übung bringt den schwebenden Stick bei. **Vorschlag:** weg, optional ein 👍-Geist wie in `onboarding.ts` (`.ob-ghost.still`), bis der Daumen das erste Mal aufsetzt.
- **Countdown-Absätze:** Kurz vor dem Start kommt nochmal die Regel („Gleich geht’s los … Böen kommen – dagegenhalten oder ducken (Stick nach unten)!“, SUP „🛶 links paddeln → Kurve nach rechts · ⚖️ gleichmäßig, sonst 💦“, Igel ~110 Zeichen). **Vorschlag:** nur Zahl bzw. eigene Rolle in ≤ 3 Wörtern.
- **Ende-/Raus-/Zuschauer-Screens mit Satz + „Schau auf den Fernseher!“** – 25 Stellen in 15 Spielen. Dazu kommen Begründungen wie „Du dümpelst im Schwimmring – feuer die anderen an!“ oder „Rundensieg! Du bist trocken geblieben!“. **Vorschlag:** „🏆 Rundensieg“, „💀 Raus“, „📺“ bzw. nichts. Die Zuschauer-Leiste bringt ihren Inhalt selbst mit.
- **Knöpfe mit Unterzeile:** „GAS antippen“, „DRIFT halten + lenken“, „BREMSE Gas aus“, „BREMSE im Stand rückwärts“, „◀ LINKS paddeln“, „GREIFEN halten“, „TORPEDO geradeaus“, „PING macht laut“. **Vorschlag:** Ein Wort reicht, die Unterzeile bleibt nur für Abklingzeit/Munition als Zahl.

## Spiel für Spiel

### arena – Bomben-Arena · Textlast heute 2/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/controller.ts:171` | „LAUFEN · Daumen irgendwo aufsetzen“ | ✂ weg (opt. 🔣 👍-Geist) | Stick erklärt sich |
| `controller.ts:189` | „Bomben 2 · Feuer 3 · Tempo 2“ | 🔣 „💣2 🔥3 👟2“ | Symbol + Zahl |
| `controller.ts:188` | „Runde 2 · Siege 1/3“ | ✏ „R2 · 🏆 1/3“ | kürzer |
| `controller.ts:191` | „Gleich geht’s los … 3“ | ✏ „3“ | Zahl reicht |
| `controller.ts:192` | „🏆 Rundensieg – du stehst als Letzte(r)!“ | ✏ „🏆 Rundensieg!“ | Begründung unnötig |
| `controller.ts:195` | „Bomben legen, ausprobieren – nichts zählt!“ (Aufwärmen) | ✂ weg | Leiste sagt AUFWÄRMEN |
| `controller.ts:195` | „Wände rücken in 45s zu“ | 🔣 „🧱 45s“ | Symbol + Zahl |
| `controller.ts:193` | „🚨 Wände rücken zu → ab in die Mitte!“ | ✏ „🚨 Ab in die Mitte!“ | TV-Pfeile + Sprecher |
| `controller.ts:158` | „Du bist für diese Runde raus. Tipp unten auf den Sieger!“ | ✏ „💀 Raus“ | Wett-Leiste erklärt sich |
| `controller.ts:152` | „Arena vorbei!“ + „Schau auf den Fernseher!“ | ✂ Unterzeile | Ergebnis kommt eh |

Bleibt: 👉 BOMBE-Knopf, 📊 Runde/Siege, ⚠ „ALARM!“/Pfeile am TV (`ArenaScene.ts:311`, schon diät).

### sup – SUP-Rennen · Textlast heute 3/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `controller.ts:69-70` | „Gleich geht’s los!“ + „Du paddelst LINKS, Anna rechts. 🛶 links paddeln → Kurve nach rechts · ⚖️ gleichmäßig, sonst 💦“ | ✏ „Du: ◀ LINKS · Anna: ▶“ (allein: „Du: ◀ ▶ beide“) | Rolle reicht, Rest Regelkarte |
| `controller.ts:83` | „◀ LINKS<br><small>paddeln</small>“ | ✏ „◀ LINKS“ | ein Wort |
| `controller.ts:97` | „PLATSCH! Wieder aufs Board ...“ / „Team mit Anna“ / „Abwechselnd paddeln!“ | ✏ „💦 PLATSCH!“ / „🤝 Anna“ / „◀ ▶ abwechselnd“ | Stichwort |
| `controller.ts:72` | „Im Ziel!“/„Zeit ist um!“ + „Schau auf den Fernseher!“ | ✂ Unterzeile | doppelt |
| `shared/games.ts:169` (Regelkarte) | Steuer-Zeile „Felsen und Treibholz ausweichen“ | ✂ weg | selbstverständlich |

Bleibt: 👉 eigene Seite (LINKS/RECHTS) + Partner, 📊 Zeit/%, Balance-Nadel (Bild).

### tidy – Aufräumen! · Textlast heute 3/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `controller.ts:136` | Dauer-Hinweis „🧹 Besen voran schieben · im Bogen mitnehmen · SPRINT = Schuss“ | ✂ weg | Aufwärmrunde, Regelkarte |
| `controller.ts:136` | Countdown „🧹 Gleich geht’s los → alles in euren Korb!“ | ✂ weg | Kopfzeile zeigt Korb |
| `controller.ts:116` | „Gelb · Korb links“ | 🔣 „Gelb · 🧺 ←“ | Pfeil statt Wort |
| `controller.ts:117` | „LAUFEN · Daumen irgendwo aufsetzen“ | ✂ weg | Stick erklärt sich |
| `controller.ts:109` | „Aufgeräumt!“ + „Schau auf den Fernseher!“ | ✂ Unterzeile | doppelt |
| `shared/games.ts:170` | Steuer-Zeile „Besen voran: Sachen schieben“ | ✂ weg | Ausprobieren |

Bleibt: 👉 welcher Korb (als Pfeil), 📊 Spielstand, Zeit.

### kart – Kart-Rennen · Textlast heute 4/5 → nachher 2/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/kart.ts:127-136,342-357` | Overlay „So fährst du“ über den ganzen Screen: 4 Erklärblöcke (Stick/Kippen, GAS rastet ein, DRIFT-Funken blau→orange, ITEM), 3,2 s vor **jedem** Rennen | ✂ ganz weg | Aufwärmrunde + Regelkarte zeigen es |
| `kart.ts:122-124` | Unterzeilen „DRIFT halten + lenken“, „BREMSE Gas aus“, „GAS antippen/läuft“ | ✏ nur „DRIFT“, „BREMSE“, „GAS“ (an = „GAS ●“, gibt’s schon) | ein Wort |
| `kart.ts:117-118` | „Handy kippen = lenken / Tippen = Mitte setzen“ · „◀ Daumen schieben ▶“ | ✏ Kippen: „👆 = Mitte“ · Stick: ✂ | Lenkrad-Bild zeigt es |
| `kart.ts:232` | Toast „Handy wie ein Lenkrad drehen!“ | ✂ weg | Lenkrad-Grafik da |
| `kart.ts:568-571` | Countdown „Handy gerade halten – links tippen setzt die Mitte“ / „Gleich geht’s los – GAS antippen!“ / „Gas ist drin – gleich geht’s los!“ | ✏ „Gerade halten“ / „GAS!“ / ✂ | 👉 in 1–2 Wörtern |
| `kart.ts:573-577` | „Uiii – du drehst dich!“ · „Turbo bereit – DRIFT loslassen!“ · „Drift …“ | ✏ „💫“ · „🔥 LOSLASSEN!“ · ✂ | Rückmeldung als Symbol |
| `kart.ts:24` | „Gehweg bremst!“ / „Pflaster bremst!“ / „Schotter bremst!“ | 🔣 „🐌“ | Symbol reicht |
| `kart.ts:105` | „Dein Kart läuft auf dem TV“ (Split-Ansicht, dauerhaft) | 🔣 „📺“ | Pille zeigt Ansicht |
| `kart.ts:83` | „Im Ziel – Platz 2!“ + „Ehrenrunde fährt von allein. Schau auf den Fernseher!“ | ✏ „🏁 Platz 2!“ | Unterzeile unnötig |
| `client/host/KartScene.ts:499-501` | „3 Runden – Splitscreen auf dem TV“ + „Am Handy oben: TV / HANDY wählen“ | ✏ „🏁 3 Runden · 📺/📱“ | Pille am Handy erklärt sich |
| `shared/games.ts:51` (tagline) | „Verfolger-Kamera wie auf dem SNES – Gas, Drift, Items!“ | ✏ „Gas, Drift, Items – 3 Runden!“ | Technik-Flavor raus |

Bleibt: 📊 Platz/Runde/Item-Name, Countdown-Zahl, „LOS!“/„TURBO!“/„AUA!“/„KRAH!“, ⚠ Sensor-Toasts („Bewegungssensor nicht erlaubt …“).

### autoball – Auto-Fußball · Textlast heute 3/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/autoball.ts:212-214` | Countdown „Lenken wie im Auto: ◀ ▶ aus Fahrersicht. GAS halten = fahren!“ / „GAS gedrückt halten – gleich geht’s los!“ | ✂ / ✏ „GAS!“ | Aufwärmrunde |
| `autoball.ts:44` | „◀ ▶ lenken wie im Auto“ | ✂ weg | Ausprobieren |
| `autoball.ts:51` | „BREMSE<small>im Stand rückwärts</small>“ | ✏ „BREMSE“ | ein Wort |
| `autoball.ts:222,226` | „Turbo bereit – BREMSE loslassen!“ · „Boost leer – lädt sich auf“ | ✏ „🔥 LOSLASSEN!“ · ✂ (Balken zeigt’s) | Symbol/Balken |
| `autoball.ts:36,41` | „spielt nach rechts →“ | 🔣 „Tor →“ | Pfeil reicht |
| `autoball.ts:201` | „Gleich ist Anstoß“ | ✏ „⏳ Anstoß“ | kürzer |
| `autoball.ts:25,28` | „Du schaust zu“ + „Schau auf den Fernseher!“ · „Abpfiff – Gewonnen!“ + „2:1 · Schau auf den Fernseher!“ | ✏ „🏆 Gewonnen!“ + „2:1“ | doppelt |

Bleibt: 📊 Stand/Uhr/Boost-Balken, „TOR!/GEGENTOR“, „X trifft!“ (kurz), TV-Intro (`AutoballScene.ts:357`, schon Chips).

### kurve – Kurven-Duell · Textlast heute 3/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/kurve.ts:112` | Dauer-Status „Noch 3 im Rennen – +1 für jeden Crash der anderen“ | ✏ „🐍 3“ | Punkte-Regel = Regelkarte |
| `kurve.ts:108` | „Gleich geht’s los! Dein Kopf blinkt Orange auf dem TV.“ | ✏ „👀 Orange blinkt“ | Kopfzeile zeigt Farbe |
| `kurve.ts:110` | „Crash! Du bist raus – warte auf die nächste Runde.“ | ✏ „💥 Crash!“ | Zuschauer-Leiste da |
| `kurve.ts:111-112` | „Du wirst ausgebremst!“ · „Sturm! Alle werden schneller ...“ | 🔣 „🐌“ · „🌪 STURM!“ | Symbol |
| `kurve.ts:109` | „Du gewinnst die Runde!“ / „Anna gewinnt die Runde.“ | ✏ „🏆 Rundensieg!“ / „🏆 Anna“ | kürzer |
| `kurve.ts:105` | „3 Punkte“ | 🔣 „⭐ 3“ | Symbol + Zahl |
| `client/host/KurveScene.ts:213` | „STURM! Alle werden schneller ...“ | ✏ „🌪 STURM!“ | Satz unnötig |
| `shared/games.ts:172` | Steuer-Zeilen „Power-ups einsammeln“ / „Wer überlebt, punktet“ | ✂ eine davon | selbstverständlich |

Bleibt: 👉 eigene Farbe in der Kopfzeile, 📊 Runde/Punkte, Power-up-Labels „TURBO!/SCHNECKE!“.

### igel – Waschbär-Bande · Textlast heute 5/5 → nachher 3/5
(Rundenbasiert, keine Aufwärmrunde → Waffen-Kurzinfo bleibt. Die Ziel-Anleitungen fallen weg.)
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/igel.ts:39,56-58` | Countdown-Karte: „Themenkarte: Vollmond“ + Regelsatz + „🦝 ×2 · Team Mond mit Anna · 🕹 laufen · 🎯 Zielfeld ziehen → FEUER · ☂️ Leine/Schirm/Schaufel: Zug geht weiter · 🌊 See = raus!“ (~110 Zeichen) | ✏ „🦝×2 · Team Mond“ + Themen-Icon + Name | TV-Karte + Sprecher sagen Regel |
| `igel.ts:445` + `shared/igel.ts:77-91` (`hint`) | Im Ziel-Pad je Waffe Satz + „Ziehen = zielen, dann FEUER“ (z. B. „Hüpft – knallt nach dem Zünder (1–5 s, kein Wind)“) | ✂ `hint` im Pad; nur `ig-winfo` „🚀 Silvesterrakete · 45 · Wind“ bleibt | Zielen = ausprobieren |
| `igel.ts:444` | „Kraft 80% – FEUER drücken! Neu ziehen = neu zielen“ | ✏ „💪 80%“ | Zahl reicht, FEUER leuchtet |
| `igel.ts:434` | „Zweiter Schuss! Ziehen = zielen, FEUER“ | ✏ „2. Schuss!“ | kürzer |
| `igel.ts:437-438` | „Tippe auf der Karte das Ziel an!“ · „Ziel gesetzt – TAUBEN LOS! Karte antippen = neues Ziel“ | ✏ „👆 Karte“ · ✂ | andere Eingabe: 1 Wort |
| `igel.ts:440,442` | „…SCHIRM AUF – dann mit dem Stick steuern“ · „…ABLEGEN drücken, dann weglaufen“ | ✂ weg | Knopf heißt schon so |
| `igel.ts:429` | „An der Leine: Stick ▲ ▼ = klettern, ◀ ▶ = schwingen · LOSLASSEN = abspringen“ | ✂ weg (Stick-Label `:453` bleibt) | doppelt mit Stick-Label |
| `igel.ts:447-448` | „Rückzug: lauf oder spring in Deckung!“ · „Schau auf den Fernseher!“ | ✏ „🏃 Rückzug!“ · ✂ | kürzer |
| `igel.ts:543-544` | „Dein Waschbär ist raus – Team Mond kämpft weiter, du steuerst bald einen Mitspieler!“ · „Deine Waschbären sind raus – feuer die anderen an!“ | ✏ „💀 Raus – gleich steuerst du mit“ · „💀 Raus“ | Stichwort |
| `igel.ts:478` | „Nächster Spruch in 5 s“ / „Ruf was rüber!“ | ✏ „⏳ 5 s“ / „📣“ | Symbol |
| `igel.ts:519,524,531` | „Gleich geht’s weiter ...“, „Achtung, Einschläge!“ | ✏ „⏳“, „💥“ | Symbol |
| `igel.ts:51,60,63` | „Nächstes Spiel bist du dabei!“ · „Die Wiederholung läuft am Fernseher.“ · „Schau auf den Fernseher!“ | ✂ Unterzeilen | doppelt |
| `igel.ts:27` | „SUDDEN DEATH – der See steigt!“ / „Hochwasser in 30s“ | ✏ „🌊 STEIGT!“ / „🌊 30s“ | Icon ist schon da |
| `shared/games.ts:53` (tagline) | „Raketen, Müllsäcke, Mausefallen – wer behält den Campingplatz?“ (62) | ✏ „Raketen, Müll, Fallen – Campingplatz!“ | kürzer |

Bleibt: 🔒/👉 „Du bist dran! (60 HP)“, „Du steuerst Anna“, „Gleich bist du dran!“, 📊 Wind/Zeit/HP-Balken/Munition, Waffenname + `info`-Kurzwert, Zünder 1–5 s, Knopf-Labels (LEINE!/SCHIRM AUF/TAUBEN LOS/ABLEGEN), TV-Themenkarte (`IgelScene.ts:1126`).

### smash – Smash-Arena · Textlast heute 4/5 → nachher 2/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/smash.ts:221` + `shared/smash.ts:259-263` | Dauer-Hinweis = Gadget-Beschreibung, z. B. „Schießt dich nach oben, danach gleitest du langsam runter – perfekt zum Zurückkommen!“ | ✂ weg (Titel „Du: Raketenrucksack“ bleibt) | Ausprobieren |
| `smash.ts:221` | Figuren: „SPEZIAL + Richtung: ▶ Stern · ▲ Teleport · ▼ Wirbel · ● …“ | ✂ weg (Alternative s. Risiken) | Aufwärmrunde |
| `smash.ts:225` + `shared/smashChars.ts:59-77` (`text`) | Während des Moves: „Fußdüsen heben ihn langsam, aber weit nach oben – mit dem Stick lenken. Einmal pro Sprung.“ | ✂ weg | liest keiner mitten im Move |
| `smash.ts:112` + `smashChars.ts:107-125` (`tagline`) | Figurenwahl: Kleintext je Figur „Schwer, packt zu, Rüstungsfaust“, „Trickser: Konter und Springfalle“ | ✂ weg (Porträt + 💨👊⚖️-Balken reichen; „Du“: 🎲) | Balken zeigen’s |
| `smash.ts:223-224` | „Aufladen ▮▮▮▯▯ – loslassen = zuschlagen!“ · „Sternkugel ▮▮▮▯▯ – loslassen = Schuss!“ | ✂ (Knopf glüht schon, `--load`) | Knopf zeigt Ladung |
| `smash.ts:51-57` | „Blaster: 8 Schuss – SCHLAG = schießen“ · „Granate – SCHLAG = werfen, sie zündet gleich!“ · „Blaster leer – SCHLAG = wegwerfen“ | 🔣 „🔫 8“ · „💣 werfen!“ · „🔫 leer“ | Symbol + Zahl |
| `smash.ts:222,226,228` | „Gepackt! Gleich fliegst du …“ · „Autsch! Gleich bist du wieder da ...“ · „Schild kaputt – du bist benommen!“ | ✏ „Gepackt!“ · ✂ · „💫 Schild kaputt!“ | kürzer |
| `smash.ts:160` | „Bewegen · ▲ = springen · ▼ = ducken / durchfallen“ | ✂ weg | Regelkarte |
| `smash.ts:138` | „K.O. – du bist raus!“ + „2 K.O.s verteilt. Feuer die anderen an!“ | ✏ „💀 Raus“ + „💥 2“ | Symbol + Zahl |
| `smash.ts:133,136` | „Smash-Arena läuft – schau auf den Fernseher!“ · „Champion der Arena!“ | ✂ Unterzeilen | doppelt |

Bleibt: 📊 % (farbig), Leben ●●●, Timer, Abklingzeit-Füllung; 🔒/👉 Titel mit eigener Figur/Gadget („Du: Bumerang“ – zufällig, nur hier sichtbar), Figurenwahl-Leiste (Bilder + Balken).

### sumo – Sumo-Steg · Textlast heute 3/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/sumo.ts:50` | Dauer-Hinweis „Schubs sie vom Steg!“ | ✂ weg | Ziel bekannt |
| `sumo.ts:44,93` | „3× ins Wasser geschubst“ | 🔣 „🌊 3“ | Symbol + Zahl |
| `sumo.ts:47` | „Rundensieg! Du bist trocken geblieben!“ / „Alle im Wasser – Unentschieden!“ | ✏ „🏆 Rundensieg!“ / „🤝 Unentschieden“ | kürzer |
| `sumo.ts:48-49` | „Der Steg bricht! Halt dich fest!“ · „Uff! Getroffen …“ | ✏ „⚠ Steg bricht!“ · „💫“ | Stichwort |
| `sumo.ts:46` | „Gleich geht’s los … 3“ | ✏ „3“ | Zahl reicht |
| `sumo.ts:23` | „LAUFEN · Daumen irgendwo aufsetzen“ | ✂ weg | Stick erklärt sich |
| `sumo.ts:72,97` | Geist: „PLATSCH! Schick eine Welle vom Rand über den Steg – sie schubst alle, die sie erwischt.“ | ✏ „💦 PLATSCH! 🌊 schicken!“ | neue Fähigkeit: 2 Wörter |
| `sumo.ts:97` | „Die nächste Welle baut sich auf … 3s“ | 🔣 „🌊 3s“ | Knopf-Füllung da |
| `sumo.ts:73` | „🌊 WELLE<small>alle 5 s</small>“ | ✏ „🌊 WELLE“ | Füllung zeigt Takt |
| `sumo.ts:13-14` | „Sumo-Steg läuft – schau auf den Fernseher!“ / „Schau auf den Fernseher!“ | ✂ Unterzeilen | doppelt |
| `client/host/SumoScene.ts:374` | „DER STEG BRICHT!“ + „Jetzt zählt jede Planke …“ | ✂ Unterzeile | Flavor |

Bleibt: 👉 REMPELN + Abklingzeit, 📊 Runde/Siege, Geist-Knopf WELLE.

### kopfball + kopfkorb – Kopfball-Duell / Kopf-Korb · Textlast heute 4/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/kopfball.ts:192` | Wechsel-Tipp alle 6 s: „🦶 SCHUSS tritt auch Gegner – 3× = 💫 K.O.“ / „Hohe Bälle köpfen, flache Bälle schießen!“ | ✂ weg | Dauer-Tipps |
| `kopfball.ts:187` | Korb, dauerhaft: „WURF, wenn der Ball bei dir ist – aus der eigenen Hälfte zählt er 3!“ | ✂ weg | TV-Countdown „🏀 aus eigener Hälfte = 3“ |
| `kopfball.ts:191` | „In der Luft: SCHUSS = Direktabnahme!“ | ✂ weg | Ausprobieren |
| `kopfball.ts:184-185` | „Anstoß: Team Blau – bleibt in eurer Hälfte, bis er berührt wird.“ / Korb „– schnell hin und verteidigen!“ | ✏ „⚽ Anstoß: IHR!“ bzw. „⚽ Blau“ | Server sperrt die Hälfte selbst (`server/kopfball.ts:372`) |
| `kopfball.ts:184` | „(per Los)“ | ✂ weg | TV zeigt es |
| `kopfball.ts:182` | „Du warst zu lange weg – gleich bist du wieder im Feld.“ | ✏ „⏳ gleich wieder drin“ | kürzer |
| `kopfball.ts:189-190` | „🛡 Kurz unverwundbar“ · „💦 Noch 1 Tritt = K.O.!“ | ✏ „🛡“ · „⚠ 1 bis 💫“ | Symbol |
| `kopfball.ts:42,48` | „spielt nach rechts →“ | 🔣 „Tor →“ | Pfeil |
| `kopfball.ts:51` | „LAUFEN · Stick hoch = springen“ | ✂ weg | Regelkarte |
| `kopfball.ts:31,34` | „Kopf-Korb läuft – schau auf den Fernseher!“ · „2:1 · Schau auf den Fernseher!“ | ✏ nur „2:1“ | doppelt |
| `client/host/KopfballScene.ts:418` | Anstoß-Unterzeile „Aufwärmen – nichts zählt“ | ✂ weg | Aufwärm-Leiste + HUD sagen’s |

Bleibt: 📊 Stand/Uhr, „💫 K.O. 2,1 s“, „TOR!/DREIER!/DUNK!“, Torschütze kurz, ⚡ Golden Goal.

### wackel – Wackel-Prügelei · Textlast heute 5/5 → nachher 2/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/wackel.ts:173` | Dauer-Hinweis „🕹 torkeln · ▼ ducken · 👊 HAUEN · 🤲 GREIFEN halten“ | ✂ weg | Knöpfe heißen so |
| `wackel.ts:140-144` | Countdown je Bühne, 68–88 Zeichen: „Gleich geht’s los … HAUEN betäubt, GREIFEN halten packt – an der Kante loslassen = Wurf!“ | ✂ weg; Zug-Bühne höchstens „🚇 ▼ = ducken“ | TV-Countdown zeigt dasselbe (`WackelScene.ts:531-533`) |
| `wackel.ts:150` | „Stick nach unten halten – sonst räumt sie dich ab!“ / „Stick unten halten, bis die Brücke durch ist.“ | ✏ „▼ halten!“ / ✂ | Titel „BRÜCKE! DUCKEN!“ reicht fast |
| `wackel.ts:153` | „Dagegenlaufen (Stick nach links) oder ducken (Stick runter)!“ / „Geduckt schiebt sie dich kaum – oder lauf dagegen.“ | ✏ „◀ dagegen · ▼ ducken“ / ✂ | Stichwort |
| `wackel.ts:156` | „Autsch – deine Puppe sackt zusammen. Gleich stehst du wieder …“ | ✂ (Titel „💫 Benommen!“) | Flavor |
| `wackel.ts:159` | „Zappeln und HAUEN – wer zuschlägt, kommt frei!“ | ✏ „HAUEN = frei!“ | versteckte Mechanik, kurz |
| `wackel.ts:162` | „SPRINGEN zieht dich hoch – GREIFEN loslassen = fallen.“ | ✏ „SPRINGEN ⬆“ | kurz |
| `wackel.ts:165` | „Zur Kante schleppen, Stick nach außen und GREIFEN loslassen = Wurf!“ | ✏ „Loslassen = Wurf!“ | Kernmechanik, kurz |
| `wackel.ts:171` | „Unten bist du sicher vor Brücken und Böen – aber langsam.“ | ✂ weg | Erklärung |
| `wackel.ts:10-13` (`SUDDEN.hint`) | „Hoch hinaus – wer zuletzt trocken ist, gewinnt.“ · „Böen ohne Pause, Bretter brechen weg – ducken und festhalten!“ · „Hinten lösen sich die Waggons – ab nach vorn!“ | ✂ Hints (Titel „DAS WASSER STEIGT!“ usw. bleibt) | TV-Banner + Sprecher |
| `wackel.ts:172` | VIP: „Oben die Bühne wählen – die Übung startet dann dort.“ · andere: „Der VIP wählt oben die Bühne · Joystick torkeln · HAUEN · GREIFEN“ | ✏ VIP „⬆ Bühne wählen“ · andere ✂ | Karten-Kopf sagt „wählt der VIP“ |
| `wackel.ts:75,120` | „Torkeln · ▼ = ducken · Richtung = Schlag / Wurf“ | ✂ weg (Zug/Gerüst höchstens „▼ ducken“) | Regelkarte |
| `wackel.ts:79` | „GREIFEN<small>halten</small>“ | ✏ „GREIFEN“ | Regelkarte |
| `wackel.ts:147` | „Rundensieg! Du hast dich als Letzte(r) oben gehalten!“ / „Alle baden gegangen – Unentschieden!“ | ✏ „🏆 Rundensieg!“ / „🤝 Unentschieden“ | kürzer |
| `wackel.ts:51-54` | „Du dümpelst im Schwimmring – feuer die anderen an!“ · „Die Brücke hat dich erwischt – nächstes Mal ducken (Stick nach unten)!“ · „Ab in die Tiefe – feuer die anderen an!“ | ✏ Unterzeile ✂; bei Brücke „▼ = ducken“ | Titel reicht |
| `wackel.ts:42,46` | „Wackel-Prügelei läuft – schau auf den Fernseher!“ · „Du hast dich als Einzige(r) oben gehalten!“ | ✂ Unterzeilen | doppelt |
| `shared/games.ts:76` (tagline) | „Labbrige Puppen, wackliger Boden – greifen, hauen, reinwerfen!“ (62) | ✏ „Greifen, hauen, reinwerfen!“ | kürzer |

Bleibt: ⚠ Gefahr-Titel („BRÜCKE! DUCKEN!“, „BÖE VON LINKS!“, „DAS WASSER STEIGT!“) + Vibration, 👉 Zustands-Titel („Gepackt!“, „Du hängst!“, „Festgehalten!“), 📊 Runde/Pips/„2× raus“, Bühnenwahl-Karten.

### parcours – Fallen-Parcours · Textlast heute 4/5 → nachher 2/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/parcours.ts:93` | Intro: „Karte: Strand / 🧱 1. bauen → 🏃 2. laufen vom Handtuch zur Cocktailbar / ⭐ nur, wenn manche ankommen – nicht alle! 📱 quer halten“ | ✏ „🗺 Strand“ + „🧱 → 🏃 → 🏁“ | TV-Intro zeigt Punkte-Regel (`ParcoursScene.ts:501`) |
| `parcours.ts:151` + `shared/parcours.ts:287-295` (`desc`) | Teil-Karten mit Satz: „Fester Block zum Draufstellen“, „Rutschig wie ein Eis am Stiel“, „Schießt regelmäßig Kanonenkugeln“ … | ✂ bei allen mit klarem Bild; nur „Planke ⬆ durch“, „Bombe 💥 Teil weg“, „Seeigel ☠“ | Bild zeigt’s |
| `parcours.ts:166` | „Tippe auf ein Teil – dann platzierst du es mit dem Joystick.“ | ✏ „👆 Teil wählen“ | kürzer |
| `parcours.ts:219` | „Schieb den Geist auf dem Fernseher an die richtige Stelle.“ | ✂ weg | Regelkarte „Stick: Teil setzen“ |
| `parcours.ts:216` | „Passt hier!“ / „Hier nicht möglich“ | 🔣 „✓“ / „✗“ | Knopf grau/aktiv |
| `parcours.ts:176,250` | „SCHIEBEN · Daumen irgendwo aufsetzen“ · „LAUFEN ◀ ▶ · Daumen irgendwo aufsetzen“ | ✂ weg | Stick erklärt sich |
| `parcours.ts:183,251` | „Passt nirgends? Aussetzen“ · „Festgesteckt? Aufgeben“ | ✏ „Aussetzen“ · „Aufgeben“ | ein Wort |
| `parcours.ts:288` | „Ab zur Cocktailbar! Länger drücken = höher springen“ · „Gleich geht’s los! 3“ | ✂ · ✏ „3“ | Regelkarte |
| `parcours.ts:142` | „Noch 5s, dann wirst du übersprungen!“ · „Beweg dich! In 5s schläfst du ein.“ | ✏ „⏰ 5s!“ · „💤 5s!“ | ⚠ bleibt, kürzer |
| `parcours.ts:99,104,106,113` | „Nächste Runde bist du wieder dabei.“ · „Du warst zu lange untätig – diese Runde ohne dein Teil.“ · „Warte auf die anderen ...“ | ✏ „⏳“ / „⏰ ohne Teil“ | Stichwort |
| `parcours.ts:116,124` | „Eingeschlafen – du warst zu lange untätig.“ + „Warte, bis alle fertig sind.“ | ✏ „💤 Eingeschlafen“ | kürzer |
| `parcours.ts:128` | „Prost! Schau, wer es noch schafft.“ | ✏ „🏁 Prost!“ | kürzer |
| `parcours.ts:323-324,320` | „Alle sind angekommen – niemand bekommt Punkte.“ · „Keiner hat es geschafft – …“ · „Schau auf den Fernseher!“ | ✏ „Alle im Ziel = 0 ⭐“ · „Keiner = 0 ⭐“ · ✂ | TV-Tafel sagt’s groß |

Bleibt: 📊 Runde/Punkte/Balken + Legende (Z/1./F), Teil-Bilder + Namen, 👉 PLATZIEREN/Drehen/Zurück, ⚠ AFK-Warnungen (kurz).

### kletter – Gipfelsturm · Textlast heute 2/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/kletter.ts:154` | Wechsel-Tipp alle 5 s: „Länger halten = höher“ / „In der Luft nochmal = 🤸 Hecht“ | ✂ weg | Knopf-Unterzeile sagt es |
| `kletter.ts:153` | „Nochmal SPRUNG = 🤸 Hechtsprung!“ | ✂ (Knopf leuchtet, Klasse `dive`) | doppelt |
| `kletter.ts:47` | „LAUFEN · ▲▼ = Leiter“ | ✏ „▲▼ Leiter“ | kürzer |
| `kletter.ts:150` | „Gleich geht’s los …“ | ✏ „⏳“ | Uhr zeigt Start |
| `kletter.ts:22,26` | „Gipfelsturm läuft – schau auf den Fernseher!“ · „⏱ 1:23 · Schau auf den Fernseher!“ | ✏ nur „⏱ 1:23“ / „⬆ 42 m“ | doppelt |

Bleibt: Knopf „SPRUNG / 2× = 🤸 HECHT“, 📊 ⬆ m, 🚩 x/y, Platz, Turm-Balken, „🚩 Weiter am Fähnchen!“, „🏁 Endspurt!“.

### zauber – Zauber-Arena · Textlast heute 4/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/zauber.ts:114` | Dauer-Hinweis „ANGRIFF wirft einen Feuerball, der Gegner verfolgt. EILE = kurz rennen und ausweichen.“ | ✂ weg | Aufwärmrunde |
| `zauber.ts:102` | „Gleich geht’s los … 3 · Feuerbälle schleudern weg – ab in die Lava mit ihnen!“ | ✏ „3“ | TV-Countdown: „🔥 → 🌋“ |
| `zauber.ts:108` | „Lava frisst deine Lebenspunkte – zurück auf den Stein, EILE hilft!“ | ✂ (Titel „LAVA! Raus da!“ bleibt) | Titel reicht |
| `zauber.ts:111,113,112` | „Die letzte Insel zerfällt – halte durch!“ · „Eilzauber! Schnell weg – oder ran an den Gegner.“ · „Getroffen! Du fliegst …“ | ✂ · ✂ · 🔣 „💥“ | Flavor |
| `zauber.ts:46` | „Laufen · Laufrichtung = Zielrichtung“ | ✂ weg | ➤-Pfeil im Stick zeigt es |
| `zauber.ts:105` | „Rundensieg! Du hast als Letzte(r) durchgehalten!“ | ✏ „🏆 Rundensieg!“ | kürzer |
| `zauber.ts:24` | „Puff – du bist für diese Runde raus. Feuer die anderen an!“ | ✏ „💀 Raus“ | kürzer |
| `zauber.ts:17,21` | „Zauber-Arena läuft – schau auf den Fernseher!“ · „Du hast die Zauber-Arena gewonnen!“ | ✂ Unterzeilen | doppelt |
| `client/host/ZauberScene.ts:333` | „EINSTURZ!“ + „Die letzte Insel zerfällt …“ | ✂ Unterzeile | Flavor |

Bleibt: ⚠ „LAVA! Raus da!“, „EINSTURZ!“, 📊 HP-Balken/Runde-Pips, ➤-Zielpfeil, Abklingzeit-Füllung.

### uboot – U-Boot-Jagd · Textlast heute 2/5 → nachher 1/5
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/uboot.ts:85` | „KURS · Daumen aufsetzen / weit = schnell = laut“ | ✂ weg | LÄRM-Anzeige zeigt es live |
| `uboot.ts:403-404` | Unterzeilen „geradeaus“ / „macht laut“ · „lädt 3s“ / „in 3s“ | ✂ / ✏ „3s“ | Regelkarte, Füllung da |
| `uboot.ts:84,392` | „LÄRM“ · „RUMPF ■■□“ | 🔣 „🔊“ · „❤ ■■□“ | Symbol |
| `uboot.ts:398-399` | „3 Boote tauchen“ · „Gleich geht’s los … 3“ | 🔣 „⚓ 3“ · ✏ „3“ | Symbol + Zahl |
| `uboot.ts:76` | „GEORTET! Jemand pingt“ | ✏ „📡 GEORTET!“ | kürzer |
| `uboot.ts:64-65` | „Torpedo von Anna. Dein Wrack treibt jetzt oben auf dem Fernseher.“ | ✏ „💥 von Anna“ | Satz unnötig |
| `uboot.ts:17,20` | „U-Boot-Jagd läuft – schau auf den Fernseher!“ · „Du hast als Letzte(r) getaucht – Sieg!“ · „Die Jagd ist vorbei – …“ | ✏ „🏆 Sieg!“ / ✂ | doppelt |
| `client/host/UbootScene.ts:247` | „ABTAUCHEN!“ + „💨 = Wellen · 📡 PING verrät dich“ | ✂ Unterzeile | Regelkarte |

Bleibt: 🔒 Sonar-Schirm (eigene Sicht), ⚠ „Verbindung weg – Boot eingefroren“, „SUCHSCHIFF ORTET!“, TREFFER/VERSENKT-Blitze, TV-Countdown „📡 Sonar am Handy“ (`UbootScene.ts:245` – ungewöhnlich, darf bleiben).

### Regelkarte / Tagline (gilt für alle oben, `shared/games.ts:40-222`)
| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `shared/games.ts:169-222` `goal` | Ziel-Sätze 53–70 Zeichen mit Nebensatz („Haut die anderen von der Bühne – je höher die Prozente, desto weiter!“) | ✏ ≤ 40 Zeichen, z. B. arena „Letzte(r) im Bomben-Werk gewinnt“, smash „Von der Bühne hauen – hohe % fliegen weit“, wackel „Puppen von der Bühne werfen“, kletter „Wer zuerst oben ist, gewinnt“, zauber „Alle in die Lava schleudern“, kopfball „Ball ins gegnerische Tor!“ | Stichpunkt statt Satz |
| `shared/games.ts:40-108` `tagline` | 40–62 Zeichen, doppelt zum Ziel (Roulette/Brett) | ✏ ≤ 35 Zeichen, nur Spielidee | Roulette liest keiner lang |

## Top 10 dieses Bereichs
1. **Kart: Overlay „So fährst du“** streichen (`kart.ts:127-136,342-357`). Ein ganzseitiger Erklärblock vor jedem Rennen, obwohl es eine Aufwärmrunde gibt.
2. **Dauer-Tipps im Spiel** streichen: Kopfball/Korb `kopfball.ts:187-192`, Zauber `zauber.ts:114`, Aufräumen `controller.ts:136`, Wackel `wackel.ts:173`, Gipfelsturm `kletter.ts:154`, Kurve `kurve.ts:112`, Sumo `sumo.ts:50`, Smash `smash.ts:221`. Das Feld bleibt leer und zeigt nur Ereignisse.
3. **Wackel: Satz je Zustand** (`wackel.ts:140-172`, `SUDDEN.hint`) auf Titel + ≤ 3 Wörter kürzen („Loslassen = Wurf!“, „HAUEN = frei!“, „▼ halten!“).
4. **Smash: Move-, Gadget- und Figurentexte** streichen (`smash.ts:221-228`, `smashChars.ts:59-77,107-125`, `smash.ts:259-263`). Waffen als „🔫 8“.
5. **„Schau auf den Fernseher!“ / „… läuft – schau auf den Fernseher!“** in allen Ende- und Zuschauer-Screens streichen: `controller.ts:72,109,152`, `kart.ts:81,83`, `autoball.ts:25,28`, `kurve.ts:50`, `igel.ts:63,448`, `smash.ts:133,136`, `sumo.ts:13,14`, `kopfball.ts:31,34`, `wackel.ts:42,46`, `parcours.ts:320`, `kletter.ts:22,26`, `zauber.ts:17,21`, `uboot.ts:17,20`.
6. **Waschbär-Bande: Ziel-Anleitungen im Pad und Countdown-Absatz** streichen (`igel.ts:39,56-58,429-448`, `shared/igel.ts:77-91` `hint`). Waffenname + Kurzwert bleiben.
7. **Stick-Beschriftungen** streichen, optional 👍-Geist: `controller.ts:117,171`, `sumo.ts:23`, `parcours.ts:176,250`, `kopfball.ts:51`, `kletter.ts:47`, `uboot.ts:85`, `autoball.ts:44`, `smash.ts:160`, `wackel.ts:75,120`, `zauber.ts:46`, `kart.ts:118`.
8. **Countdown-Erklärungen** auf Zahl/Rolle kürzen: SUP `controller.ts:69-70`, Kurve `kurve.ts:108`, Zauber `zauber.ts:102`, Wackel `wackel.ts:140-144`, Autoball `autoball.ts:212-214`, Kart `kart.ts:568-571`, Kopfball `kopfball.ts:184-185`.
9. **Raus- und Rundenende-Sätze** auf „🏆 Rundensieg!“ / „💀 Raus“ / „🤝 Unentschieden“ kürzen: Arena, Sumo, Zauber, Wackel, Kurve, Smash, Igel, Uboot. Dazu kommt die Sumo-Geist-Erklärung (`sumo.ts:72`, wird zu „🌊 schicken!“).
10. **Parcours: Intro-Absatz, Bau-/Lauf-Hinweise, Teil-Beschreibungen** kürzen (`parcours.ts:93,166,219,288`, `shared/parcours.ts:287-295`). Nur Planke, Bombe und Seeigel behalten 1–2 Wörter.

## Risiken / offene Fragen an Marlon
1. **Smash-Figuren:** Bei Flitz, Mira usw. hängt SPEZIAL von der Stick-Richtung ab (je Richtung ein anderer Move). Ohne die Liste „▶ Stern · ▲ Teleport …“ findet man das nur durch Ausprobieren. Ausweg: die vier Pfeil-Glyphen + Kurzname klein auf den SPEZIAL-Knopf, nur in der Aufwärmrunde. Ganz streichen oder so?
2. **Wackel-Kernmechanik:** Greifen → an der Kante loslassen = Wurf, und Festgehalten → HAUEN befreit. Das kommt sonst kaum jemand von selbst drauf. Ich würde je 2–3 Wörter behalten („Loslassen = Wurf!“, „HAUEN = frei!“). Reicht das?
3. **Waschbär-Bande** hat keine Aufwärmrunde und 15 Waffen. Wer ausprobiert, verbraucht einen Zug. Mein Vorschlag lässt nur „Name · 45 · Wind“ stehen. Soll bei Werkzeugen (Leine, Schirm, Schaufel) noch ein Wort Wirkung bleiben?
4. **Kart-GAS rastet ein** (einmal antippen = fährt von allein). Ohne „antippen“ hält man GAS halt fest. Das ist harmlos, nur weniger bequem. Ok?
5. **Regelkarten-Zeilen „Stick: laufen“** streichen? Aus den Zeilen zeichnet `shared/howto.ts` die Handy-Silhouette. Fällt die Zeile weg, fehlt der Stick im Bild, außer man setzt `kind`/`keys` an einer anderen Zeile. Deshalb schlage ich dort nur kürzere Ziel-Sätze vor.
