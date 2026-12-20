# Geheimrollen-, Koop- und Story-Spiele

Geprüft: murder, spion, tourist, werwars, werwolf, wolfrunde, funk, geheimcode, entschaerfer (inkl. Handbuch), werbinich, Date Night (Story-Karten, descent, wrap, stars). Handy-Screens + TV-Szenen + `MINI_HOWTO`. Alle außer `descent` stehen in `HANDY_KINDS` – was am Handy „nur weil der TV es zeigt“ gestrichen wird, muss im Handy-Modus über `tvHint()`/`handyMode()` bleiben.

## Muster in diesem Bereich

- **Verdeckte Karte mit Gebrauchsanweisung, 5× verschieden:** „Antippen zum Aufdecken – niemand darf mitlesen!“ + „Antippen zum Verdecken“ (tourist, werwolf, wolfrunde), „Rolle ansehen (gedrückt halten)“ + „Halte den Knopf gedrückt, damit niemand mitliest.“ (murder), „Gedrückt halten zum Ansehen – niemand darf mitgucken!“ + „Loslassen zum Verdecken“ (funk). Ein gemeinsamer Baustein „🃏 + 👆🤫“ ersetzt alle Sätze.
- **Rollen-/Phasen-Erklärsätze, die die Regelkarte schon hatte:** murder-Rollenscreen (239 Zeichen), werwars-Intro („Antworte ehrlich (oder schön gemein) – danach zeigt der TV …“, 114), geheimcode-Melden („Der Funker sieht den geheimen Lageplan …“, 145), funk-Wette („Liegt das Ziel links oder rechts vom Zeiger? Die Mehrheit zählt …“, 151), werbinich „Stell Ja/Nein-Fragen … Bei „Nein“ gibst du ab.“
- **Eine Statuszeile pro Zustand, jede als ganzer Satz:** spion-Hinweis unter der Karte (6 Varianten, 38–71 Zeichen), geheimcode `.gc-status` (10 Varianten, bis 90), funk `.fk-tip`/`.fk-note` (bis 101). Fast immer reicht Symbol + Name/Zahl oder gar nichts, weil Knopf/Kopfzeile dasselbe sagen.
- **Warte-Untertitel ohne Inhalt:** „Gleich gibt’s das Ergebnis …“, „Gleich kommt das Ergebnis.“, „Hör gut zu …“, „Gleich wird es wieder Nacht …“, „Warte auf die anderen …“, „Schau auf den Fernseher!“ – in jedem Spiel 2–4 Stück.
- **Rückmeldung als Satz:** „Daneben – ein echter Gast! Du bist kurz aufgeflogen …“, „Drei Fehler – das war einer zu viel.“, „Noch 1:23 auf der Uhr – gut geredet!“, „Daneben – du hast Anna getippt“, „Deine Wette: weiter links · 2× links, 1× rechts (3/4)“.
- **TV doppelt Handy (und umgekehrt):** Story-Karte der Date Night steht wortgleich auf TV und Handy; Tourist-Auflösung (Ort + Tourist) steht auf beiden; „Wer von euch ist ein Werwolf?“ auf beiden.

## Spiel für Spiel

### murder – Mord im Herrenhaus · Textlast heute 3/5 → nachher 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/murder.ts:43,52` | „Rolle ansehen (gedrückt halten)“ | ✏ „🤫 Rolle ✋“ (oder Antippen wie überall, s. Risiken) | Halten ist hier nicht erratbar, darum Symbol behalten |
| `murder.ts:66` | „Halte den Knopf gedrückt, damit niemand mitliest.“ | ✂ weg | steht schon auf dem Knopf |
| `murder.ts:69–71` | „Gäste: Erledigt Aufgaben in den Räumen. Findet ihr eine Leiche, meldet sie! / Mörder: Bist du mit genau einer Person allein im Raum, kannst du zuschlagen. / Tote reden nicht!“ | ✏ eine Zeile: „👥 Zu zweit allein = 🔪 · 💀 schweigen“ | Rest steht auf der Regelkarte; die Zu-zweit-Regel ist versteckt, darum bleibt sie |
| `murder.ts:82` | „Du bist tot! Psst – nicht verraten. Als Geist kannst du weiter Aufgaben machen.“ | ✏ „👻 Tot – Aufgaben zählen weiter 🤫“ | ein Satz statt drei |
| `murder.ts:164` | „Küche: erledigt! Geh in einen anderen Raum.“ | ✏ „✅ Küche → nächster Raum“ | Stichpunkt |
| `murder.ts:187` | „Diskutiert am Tisch: Wer war wo? Wer lügt?“ | ✂ weg | TV zeigt „🗣️ Wer war wo?“ |
| `murder.ts:27` | „Abstimmung läuft“ / „Tote stimmen nicht ab. Psst!“ | ✏ „👻 Abstimmung läuft“, ohne Untertitel | man ist ja tot |
| `murder.ts:28,256` | „Abgestimmt!“ / „Warte auf die anderen ...“ | ✏ „✅ Abgestimmt“ + „⏳“ | Warte-Satz |
| `murder.ts:229` | „Das bist du! Ab jetzt bist du ein Geist.“ | ✏ „👻 Du bist jetzt Geist“ | kürzer |
| `client/host/MurderScene.ts:157` | „🗣️ Wer war wo?\n(VIP: weiter zur Abstimmung)“ | ✏ „🗣️ Wer war wo?“ | VIP hat ja den Knopf am Handy |
| `MurderScene.ts:182` | „Gleichstand oder übersprungen ...“ | ✂ weg | Titel „Niemand fliegt raus.“ reicht |

Bleibt (nötig): 🔒 Rolle/Komplize beim Halten · 👉 „Wähle einen Raum!“, Aufgabe „Küche: Abwaschen“ + „TIPPEN 3/10“, „AUSSCHALTEN: Name“, „LEICHE MELDEN!“ · 📊 „Aufgaben 60%“, 👤-Zähler im Handy-Modus · TV-Rollenkarte „🤫 Rolle heimlich am 📱 / 💀 Tote reden nicht · 🔪 Mörder lügen“ (schon knapp).

### spion – Spion unter Gästen · Textlast heute 4/5 → nachher 2/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/spion.ts:394` | „Tippe auf die Karte zum Hinschlendern. Gäste stehen nie lange still!“ (Normalzustand, fast immer zu sehen) | ✂ weg | Regelkarte: „Karte antippen = hinschlendern“ |
| `spion.ts:393` | „Hier ist Buffet – erledigen!“ | ✂ weg | Knopf zeigt schon „✋ Häppchen probieren“ |
| `spion.ts:389` | „Nicht weglaufen, sonst zählt es nicht!“ | ✂ weg | Knopf zählt „⏳ 3s …“ |
| `spion.ts:391` | „Unauffällig bleiben – der nächste Auftrag zählt erst in 12s.“ | ✏ „⏳ Nächster Auftrag in 12s“ | Sperre ist versteckt, darum bleibt sie |
| `spion.ts:387` | „Wer benimmt sich verdächtig? Tippe auf den Gast – Fehlwurf verrät dich!“ | ✏ „⚠ Daneben = du fliegst auf“ | „Tippe …“ steht schon auf dem Wurfknopf |
| `spion.ts:385` | „Merk dir deinen Gast (gelber Ring)! Auf dem TV sieht dich niemand.“ | ✏ „🟡 = du“ | TV-Intro sagt „🎭 nur dein 📱“ |
| `spion.ts:354` | „Gleich geht's los: 5s“ | ✏ „⏳ 5s“ | Countdown reicht |
| `spion.ts:25` | „Enttarnt! 🎭“ / „Anna hat dir mit einer Konfetti-Bombe die Maske vom Gesicht geholt. Schau auf den TV, wer gewinnt!“ | ✏ „🎭 Enttarnt!“ / „🎊 von Anna“ | 102 Zeichen Flavor |
| `spion.ts:21` | Untertitel „{Laufschrift} Du hast 7 Punkte.“ | ✏ „⭐ 7“ | Laufschrift steht am TV |
| `server/spion.ts:116` (Toast) | „Du bist Gast Nr. 4 – unauffällig bleiben!“ | ✂ weg | steht dauerhaft oben „🎭 Du bist Gast Nr. 4“ |
| `server/spion.ts:323,324,339,335` (Toasts) | „Buffet hattest du schon – gut getarnt!“, „Zählt nicht – erst in 8 s wieder!“, „Buffet erledigt! (2/4)“, „Alle Aufträge erledigt!“ | ✏ „✅ schon erledigt“, „⏳ 8s“, „✅ 2/4“, „✅ 4/4!“ | Zahl statt Satz |
| `server/spion.ts:361,378` (Toasts) | „Da kommst du nicht hin.“, „Hier gibt es nichts zu tun.“ | 🔣 „🚫“ | ein Symbol reicht |
| `server/spion.ts:432` (Toast) | „Daneben – ein echter Gast! Du bist kurz aufgeflogen ...“ | ✏ „❌ Daneben – aufgeflogen!“ | kürzer |
| `server/spion.ts:95,121,433,159` (TV-Laufschrift, wird bei 45 Zeichen abgeschnitten, `SpionScene.ts:258`) | „Runde 2: Maske auf, mischt euch unters Volk!“, „Der Ball ist eröffnet – Spione, ans Werk!“, „Daneben! Anna hat einen echten Gast erwischt – und fliegt auf!“, „Die Uhr schlägt! Wer noch unerkannt ist, bekommt Punkte.“ | ✏ „🎭 Runde 2“, „🎻 Der Ball beginnt!“, „❌ Anna daneben – aufgeflogen!“, „🕛 Zeit! Unerkannte +⭐“ | werden sonst mit „…“ abgeschnitten |
| `client/host/SpionScene.ts:341` | „KONFETTI! NUR EIN GAST“ | ✏ „❌ NUR EIN GAST“ | Konfetti sieht man ja |

Bleibt (nötig): 🔒 „🎭 Du bist Gast Nr. X“ + gelber Ring · 👉 Knöpfe „🚶 GEHEN / 🎊 ZIELEN (2) / 💬 PLAUDERN / ✋ <verb>“, „🎯 Tippe auf einen Gast“ auf dem Wurfknopf · 📊 Auftrags-Leiste ✅, „Runde 2/3 · 5 P.“ · TV-Intro mit `introFacts` (schon Text-Diät).

### tourist – Wer ist der Tourist? · Textlast heute 4/5 → nachher 2/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/tourist.ts:47` | „DEINE KARTE“ / „Antippen zum Aufdecken – niemand darf mitlesen!“ | ✏ „🃏 DEINE KARTE“ / „👆 🤫“ | gemeinsamer Karten-Baustein |
| `tourist.ts:75–78` | „DU BIST DER TOURIST!“ / „Finde heraus, wo ihr seid – und lass dir nichts anmerken.“ / „Antippen zum Verdecken“ | ✏ „🧳 DU BIST DER TOURIST!“ / „🎯 Ort erraten · 🤫“; Verdecken-Zeile ✂ | Ziel in 3 Wörtern |
| `tourist.ts:79–82` | „Ihr seid hier: … / Deine Rolle: … / Antippen zum Verdecken“ | ✏ „📍 …“ / „🎭 …“; Verdecken-Zeile ✂ | Geheiminfo bleibt, Rahmen weg |
| `tourist.ts:129` | „Mögliche Orte – antippen zum Abhaken“ / „Wo seid ihr? Tippe den Ort!“ | ✏ „📋 Orte abhaken“ / „🎯 Welcher Ort?“ | Stichpunkt |
| `tourist.ts:102` (Bestätigung) | „Seid ihr hier: Zoo?\nFalsch geraten = die Einheimischen gewinnen!“ | ✏ „Zoo? Falsch = verloren!“ | Risiko bleibt kurz drin |
| `tourist.ts:139` (Bestätigung) | „Anna anklagen?\nDas geht nur einmal pro Runde.“ | ✏ „Anna anklagen? (1× pro Runde)“ | kürzer |
| `tourist.ts:157` | „Runde 2 beginnt!“ / „Deck heimlich deine Karte auf. Anna stellt die erste Frage.“ | ✏ „Runde 2“ / „❓ Anna fängt an“ | Karte liegt direkt darunter |
| `tourist.ts:161–162` | „Anna fragt dich!“ / „Antworte laut – dann bist du dran:“ / „Wen fragst du?“ | ✏ „❓ Anna fragt dich“ / „🗣️ Antworten → wen fragst du?“ | 3 Zeilen → 2 |
| `tourist.ts:183,185` | „… / Hör gut zu ...“ | ✂ „Hör gut zu ...“ | Warte-Satz |
| `tourist.ts:237` | „Anna hält dich für den Touristen!“ / „Verteidige dich – laut!“ | ✏ „☝️ Anna klagt dich an!“ / „🗣️ Verteidige dich!“ | kürzer |
| `tourist.ts:239` | „Du klagst Ben an.“ / „Überzeug die anderen!“ | ✂ zweite Zeile | selbstverständlich |
| `tourist.ts:243` | „Ist Ben der Tourist? Nur einstimmig fliegt der Verdacht auf!“ | ✏ „Ben der Tourist? · nur einstimmig“ | Einstimmigkeit ist versteckt, darum bleibt sie |
| `tourist.ts:228` | „NICHT EINSTIMMIG“ / „2 ja · 1 nein“ / „Die Runde geht weiter!“ | ✂ letzte Zeile | Warte-Satz |
| `tourist.ts:263` | „3/5 haben abgestimmt“ | 🔣 „🗳 3/5“ | Zahl |
| `tourist.ts:281–288` | Auflösung: Ort, Tourist(en), „Du warst der Tourist!“/„Deine Rolle: …“, „+2 Punkte!“/„Keine Punkte diesmal“, „Deine Punkte: 5 · gleich kommt die nächste Runde“ | ⇄ Ort + Tourist nur am TV (im Handy-Modus behalten); Handy: Schlagzeile + „+2 ⭐ (5)“ | TV zeigt dasselbe groß |
| `tourist.ts:22,24` | „Hört gut zu – wer ist der Tourist?“, „Gleich gibt’s die Punkte ...“ | ✂ Untertitel | Warte-Satz |
| `client/host/TouristScene.ts:157` | „Fragt euch reihum aus!“ (steht immer oben) / „Uhr angehalten“ | ✂ bzw. 🔣 „⏸“ | Dauertext |
| `TouristScene.ts:174–176` | „Schaut heimlich auf eure Handys!“ / „Nur der Tourist kennt den Ort nicht.“ / „Anna stellt die erste Frage“ | ✏ „🤫 Karte am 📱“ / „❓ Anna fängt an“ | Mittelzeile steht auf der Regelkarte |
| `TouristScene.ts:208` | „Wen fragst du? Tippe es am Handy an.“ | ✏ „📱 Wen fragst du?“ | kürzer |
| `TouristScene.ts:226,228` | „Alle\nanderen\nstimmen\nab“, „Nur einstimmig fliegt der Verdacht auf!“ | ✏ „🗳“ + „Nur einstimmig!“ | kürzer |
| `TouristScene.ts:233` | „Weiter geht’s – die Uhr läuft wieder!“ | ✏ „▶ Weiter“ | kürzer |

Bleibt (nötig): 🔒 Ort + Rolle bzw. „Tourist“ auf der Karte · 👉 Spielerknöpfe „Wen fragst du?“, „ICH WEISS ES!“, „ANKLAGEN“, JA/NEIN · 📊 Uhr, Runde, Punkte, „EINSTIMMIG!“/„2 ja · 1 nein“ · ⚠ „nur einstimmig“ (versteckte Regel).

### werwars – Wer war’s? · Textlast heute 3/5 → nachher 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/werwars.ts:65` | „Antworte ehrlich (oder schön gemein) – danach zeigt der TV jede Antwort anonym und alle raten, von wem sie stammt.“ | ✂ weg | genau der Ziel-Satz der Regelkarte |
| `werwars.ts:66` | „Richtig geraten +2 · keiner errät dich +3“ | 🔣 „🎯 +2 · 🤫 +3“ | Zahlen bleiben |
| `werwars.ts:84` | „Nur du siehst die Frage:“ | 🔣 „🤫“ | ein Symbol reicht |
| `werwars.ts:117` (Toast) | „Schreib etwas – oder nimm eine Zufallsantwort.“ | ✏ „✍️ oder 🎲“ | kürzer |
| `werwars.ts:152,160` | „Alles beantwortet!“ / „Warte noch auf 2 ...“ / „Gleich wird geraten – schau dann auf den Fernseher.“ | ✏ „✅ Fertig“ / „⏳ 2“; letzte Zeile ✂ | Warte-Screen |
| `werwars.ts:206` | „Psst, das ist deine! Tipp zum Schein jemanden an.“ | ✏ „🤫 Deine! Zum Schein tippen“ | Hinweis zum Bluffen bleibt |
| `werwars.ts:205,208` | „Pokerface halten ...“, „Getippt: Anna – warte auf die anderen ...“ | ✏ „🤫“, „✅ Anna“ | Warte-Satz |
| `werwars.ts:245` | „Daneben – du hast Anna getippt“ | ✏ „❌ (Anna)“ | Symbol |
| `werwars.ts:256,273` | „Deine Punkte: 5“, „5 Punkte“ | 🔣 „⭐ 5“ | Zahl |
| `werwars.ts:41` | „Gleich gibt’s die Auswertung ...“ | ✂ weg | Warte-Satz |
| `client/host/WerwarsScene.ts:243–247` | Intro-Tafel: „Geständnisse am Lagerfeuer / WER WAR’S? / Jeder beantwortet 2 persönliche Fragen am Handy. / Dann zeigt der TV jede Antwort anonym – wer hat das geschrieben? / Richtig +2 · Keiner errät dich +3 Kaum einer +1“ | ✏ „WER WAR’S?“ / „✍️ 2 Fragen → 🕵️ raten“ / „🎯 +2 · 🤫 +3 · 🤏 +1“ | 5 Zeilen → 3, Regelkarte lief direkt davor |
| `WerwarsScene.ts:268–269` | „Wer war’s? · Fragen nur fürs eigene Handy“ / „Ehrlich antworten!“ | ✏ „✍️ Am Handy antworten“ | kürzer |
| `WerwarsScene.ts:289` | „3/5 fertig · Kein Einfall? Zufallsantwort!“ | ✏ „✅ 3/5“ | 🎲-Knopf ist am Handy |
| `WerwarsScene.ts:190,399` | „3/5 getippt · Avatar am Handy antippen“ | ✏ „🗳 3/5“ | Regelkarte sagt es |
| `WerwarsScene.ts:413–417` | „Keiner kam drauf – Pokerface! +3“, „Nur 1 von 5 kamen drauf · Autor +1“, „Durchschaut! 3 von 5 lagen richtig“ | ✏ „🤫 Keiner! +3“, „🎯 1/5 · ✍️ +1“, „🎯 3/5“ | Zahl statt Satz |
| `WerwarsScene.ts:206` | „Gleich gibt’s die Auswertung ...“ | ✂ weg | Warte-Satz |

Bleibt (nötig): 🔒 Frage (nur eigenes Handy), „Psst, deine!“ (verkürzt) · 👉 „Fertig!“, „🎲 Zufallsantwort“, Avatar-Raster · 📊 „Frage 1/2“, „3/5 fertig“, „Das war … ANNA“ + Punkte · Sprecher liest die Antwort vor (nur Ton).

### werwolf – Werwölfe im Dorf · Textlast heute 4/5 → nachher 2/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `shared/werwolf.ts:52,59,66,73,80` (Rollentext auf der Karte, bei jedem Aufdecken) | Wolf „Nachts sucht ihr euch gemeinsam ein Opfer aus. Tagsüber: unschuldig gucken!“ · Seherin „Jede Nacht schaust du in eine Person hinein: Werwolf oder nicht?“ · Hexe „Ein Heiltrank und ein Gifttrank – jeder einmal pro Spiel. Nachts nach den Wölfen.“ · Jäger „Stirbst du, nimmst du mit deinem letzten Schuss jemanden mit.“ · Dorf „Du willst nur in Ruhe schlafen. Finde die Werwölfe und wählt sie tagsüber raus!“ | ✏ Wolf „🌙 Opfer wählen · ☀️ unschuldig gucken“ · Seherin „🌙 1 Blick: 🐺 oder nicht?“ · Hexe „🧪 1× heilen · ☠️ 1× vergiften“ · Jäger „💀 → 🎯 einen mitnehmen“ · Dorf „🔍 Wölfe finden, rauswählen“ | Name + 1 Stichpunkt Ziel reicht; Wolfrunde hat schon solche Kurztexte (`shared/wolfrunde.ts:14–21`) |
| `client/controller/screens/werwolf.ts:58` | „DEINE ROLLE“ / „Antippen zum Aufdecken – niemand darf mitlesen!“ | ✏ „🃏 DEINE ROLLE“ / „👆 🤫“ | Karten-Baustein |
| `werwolf.ts:78` | „Antippen zum Verdecken“ | ✂ weg | klappt nach 8 s selbst zu |
| `werwolf.ts:72,76` | „Du bist der einzige Werwolf.“, „Heiltrank: da · Gifttrank: weg“ | ✏ „🐺 allein“, „🧪 ✓ · ☠️ ✗“ | Symbol |
| `werwolf.ts:129–131` | „Deine geheime Rolle“ / „Merk sie dir gut. Die Karte kannst du jederzeit wieder aufdecken – aber nur heimlich!“ | ✂ den Absatz | 85 Zeichen Erklärung |
| `werwolf.ts:242,249` | „Tippe dein Opfer an.“ / „Tippe jemanden an.“ (Untertitel, bevor man tippt) | ✂ weg – **bei allen Rollen gleich** | das Raster ist selbsterklärend |
| `werwolf.ts:252` | „Dein Verdacht: Anna. Zähl Schäfchen!“ | ✏ „✓ Anna“ | kürzer |
| `werwolf.ts:268–269` | „Die Hexe ist wach ...“ / „Augen zu und weiter Schäfchen zählen!“ | ✏ „🧪 Hexe ist wach“ / „🐑“ | kürzer |
| `werwolf.ts:181,192` (Toasts) | „Psst – die Hexe ist dran. Zähl Schäfchen!“, „Heute Nacht wurde niemand gebissen.“ | ✏ „🧪 Hexe ist dran“, „Niemand gebissen“ | kürzer |
| `werwolf.ts:302` | „Nachts am meisten verdächtigt: Anna“ | ✏ „🤔 Verdacht: Anna“ | kürzer |
| `werwolf.ts:304` | „Schaut auf den Fernseher!“ | ✂ weg | Tote + Rollen stehen schon da |
| `werwolf.ts:331` | „Wer von euch ist ein Werwolf? Gleich wird abgestimmt.“ | ✂ weg | „Diskutiert!“ + TV |
| `werwolf.ts:355,379` | „Wer muss das Dorf verlassen?“, „3/7 haben abgestimmt“ | ✏ „🗳 Wer muss raus?“, „🗳 3/7“ | kürzer |
| `werwolf.ts:392,394` | „Bei Gleichstand fliegt niemand raus.“, „Gleich wird es wieder Nacht ...“ | ✂ beide | Titel „Gleichstand!“ reicht |
| `werwolf.ts:418–419` | „Letzter Schuss!“ / „Du bist raus – aber als Jäger nimmst du jemanden mit. Wen?“ | ✏ „🎯 Letzter Schuss – wen?“ | 1 Zeile |
| `werwolf.ts:449–453` | „Du bist tot“ / „Nicht mehr mitreden 🤫“ / „ALLE ROLLEN“ / „Antippen – aber nichts verraten!“ | ✏ „💀 Tot – 🤫“ / „🃏 ALLE ROLLEN“ | kürzer |
| `werwolf.ts:474–480` | „Nacht 2 – die anderen tippen heimlich.“ … „Auflösung der Abstimmung.“ | ✏ „🌙 Nacht 2“, „🧪 Hexe“, „☀️ Tag 2“, „🗳“, „🎯 Jäger“ | Phase als Symbol |
| `werwolf.ts:21` | „Pssst – die Werwölfe sind unterwegs ...“ | ✂ Untertitel | Flavor |
| `client/host/WerwolfScene.ts:190–191` | „Schaut heimlich auf eure Rolle!“ / „Karte am Handy antippen –\nniemand darf mitlesen.“ | ✏ „🤫 Rolle am 📱“ | „Im Dorf: …“ darunter bleibt |
| `WerwolfScene.ts:198–199` | „Alle Augen zu – Handys umdrehen!“ / „Jeder tippt heimlich am eigenen Handy.“ | ✏ „🙈 Heimlich tippen!“ | **widersprüchlich:** umdrehen, aber tippen |
| `WerwolfScene.ts:205` | „Alle anderen zählen Schäfchen.“ | 🔣 „🐑“ | Symbol |
| `WerwolfScene.ts:239–244` | „Wer von euch ist ein Werwolf?“ / „Tote reden nicht mehr mit!“ / „Danach wird am Handy abgestimmt.“ | ✏ nur „💀 Tote schweigen“ unter „TAG 2: DISKUTIERT!“ | Rest ist selbstverständlich |
| `WerwolfScene.ts:250–251` | „Wer muss das Dorf verlassen?“ / „Am Handy wählen – Gleichstand: niemand.“ | ✏ „📱 Wer muss raus?“ / „Gleichstand = niemand“ | kürzer |
| `WerwolfScene.ts:272` | „Bei Gleichstand fliegt niemand raus.“ | ✂ weg | stand schon bei der Abstimmung |

Bleibt (nötig): 🔒 Rollenname, Rudel, Seherin-Ergebnis „Anna ist EIN WERWOLF!“, Hexe „Anna wurde gebissen!“, Tränke · 👉 „Wen holt ihr euch?/Wen durchschaust du?/Wen verdächtigst du?“ (gleich lange Tarnzeilen), HEILEN/FERTIG, Schäfchen/Gähnen · 📊 Tote mit Rolle + Ursache, „Noch im Dorf (5)“, Stimmen (Handy-Modus), Ende mit allen Rollen.

### wolfrunde – Werwolf mit Erzähler · Textlast heute 2/5 → nachher 1/5

Ist schon nah an Marlons „wenig Text“. Nur Reste:

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/wolfrunde.ts:274` | „DEINE KARTE“ / „Antippen zum Aufdecken – niemand darf mitlesen!“ | ✏ „🃏 DEINE KARTE“ / „👆 🤫“ | Karten-Baustein |
| `wolfrunde.ts:311` | „Antippen zum Verdecken“ | ✂ weg | schließt nach 8 s selbst |
| `wolfrunde.ts:277` | „Rolle merken – dann Handy weglegen.“ | ✂ weg | Regelkarte („Karte ansehen, Handy weglegen“) + TV („Heimlich – dann Handy weg.“) |
| `wolfrunde.ts:30` | „Diese Runde leitet der Erzähler – beim nächsten Spiel bist du dabei.“ | ✂ Untertitel (Titel „Du schaust zu“ reicht) | Warte-Satz |
| `wolfrunde.ts:159` | „(2 bleiben für den Dieb übrig)“ | ✏ „(+2 für 🦹)“ | Symbol |
| `wolfrunde.ts:341` | „Gleich kommt das Ergebnis.“ | ✂ weg | Warte-Satz |

Bleibt (nötig): 🔒 eigene Karte mit Icon + Kurztext (schon ≤ 35 Zeichen), Dieb-Tausch · 👉 Erzähler-Buch (Weck-Reihenfolge, 💀/↺, Tag/Nacht, Sieger wählen), VIP-Dropdown „Wer erzählt?“ · TV schon knapp („KARTEN ANSEHEN / Heimlich – dann Handy weg.“, „Augen zu.“).

### funk – Funkfrequenz · Textlast heute 4/5 → nachher 2/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/funk.ts:117` | „📻 GEHEIMES ZIEL“ / „Gedrückt halten zum Ansehen – niemand darf mitgucken!“ | ✏ „📻 GEHEIMES ZIEL“ / „✋ 🤫“ | Halten ist hier nicht erratbar, darum Symbol behalten |
| `funk.ts:131` | „Loslassen zum Verdecken“ | ✂ weg | passiert von selbst |
| `funk.ts:187` | „Halte die Karte, merk dir das Ziel – dann sag laut einen Begriff, der genau dort auf der Skala liegt!“ | ✏ „🗣️ Begriff fürs Ziel – laut!“ | Regelkarte sagt es |
| `funk.ts:190` | „Sag deinen Hinweis LAUT! Mehr verraten ist verboten – kein Zeigen, keine Zahlen.“ | ✏ „🤐 Nicht zeigen, keine Zahlen“ | Regel bleibt, kurz |
| `funk.ts:193` | „Tipp steht! Blau wettet: weiter links oder rechts?“ | ✂ weg | Kopfzeile zeigt „Gegner wetten“ |
| `funk.ts:207–209` | „Euer Team funkt!“ / „Anna ist Funker und denkt sich einen Hinweis aus.“ / „Hör gut zu – gleich dreht ihr gemeinsam an der Frequenz.“ | ✏ „📻 Anna funkt“ / „👂“ | 128 Zeichen Warte-Text |
| `funk.ts:330` | „Hör auf Annas Hinweis!“ | ✏ „👂 Anna“ | kürzer |
| `funk.ts:331` | „Team-Zeiger: 47 (aus 3 Reglern)“ | ✏ „Team: 47“ | kürzer |
| `funk.ts:338–341` | „Tipp steht! Blau wettet jetzt.“ / „Du bist Kapitän: Seid ihr euch einig? Dann mach den Tipp fest.“ / „Diskutiert! Ben ist Kapitän und macht den Tipp fest.“ | ✏ „🔒 Blau wettet“ / „👑 Du machst fest“ / „👑 Ben macht fest“ | wer drückt, reicht |
| `funk.ts:314` (Bestätigung) | „Tipp festmachen? Danach wettet das andere Team.“ | ✏ „Tipp festmachen?“ | kürzer |
| `funk.ts:355` | „Hört mit! Gleich wettet ihr, ob das Ziel weiter links oder weiter rechts liegt.“ | ✏ „👂 Gleich: ◀ oder ▶?“ | 95 Zeichen |
| `funk.ts:384` | „Liegt das Ziel links oder rechts vom Zeiger? Die Mehrheit zählt – richtig = 1 Punkt für euch.“ | ✏ „Ziel ◀ oder ▶ vom Zeiger? · +1“ | Knöpfe sagen den Rest |
| `funk.ts:421` | „Deine Wette: weiter links · 2× links, 1× rechts (3/4)“ | ✏ „◀ 2 · ▶ 1 (3/4)“ | eigene Wahl ist am Knopf markiert |
| `funk.ts:441–452` | Auflösung: „Blau wettete weiter links – richtig, +1!“, „Euer Team: diesmal nichts“, „Stand: … · Danke, Funker!“ | ✏ „Blau ◀ ✓ +1“; „Euer Team: +3“ nur, wenn > 0; „Danke, Funker!“ ✂ | Zahl statt Satz |
| `funk.ts:24,25` | „Wo liegt die geheime Frequenz?“, „Gleich gibt’s das Ergebnis ...“ | ✂ Untertitel | Warte-Satz |

Bleibt (nötig): 🔒 Ziel-Zonen beim Halten · 👉 „Du bist der FUNKER!“, Hinweis-Feld + „FUNKSPRUCH LOS!“, Schieber, „TIPP FESTMACHEN!“ (nur Kapitän), Wett-Knöpfe ◀ ▶ · 📊 Stand, Runde, „Ziel 47 · Zeiger 52“ · TV (`FunkScene.ts`) ist schon knapp.

### geheimcode – Geheimcode · Textlast heute 4/5 → nachher 2/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/geheimcode.ts:146` | „Der Funker sieht den geheimen Lageplan und gibt Hinweise: EIN Wort + eine Zahl. Selbst raten darf er nicht.“ | ✏ „📡 sieht den Plan · rät nicht“ | 145 Zeichen, Regelkarte lief gerade |
| `geheimcode.ts:171` | „Du funkst! Gleich siehst du den Lageplan.“ / „Anna funkt für euch – du rätst mit.“ / „Noch niemand – wer traut sich?“ | ✏ „✅ Du funkst“ / „📡 Anna“ / „📡 ?“ | Stichpunkt |
| `geheimcode.ts:174` | „Blau: sucht noch einen Funker“ | ✏ „Blau: 📡 …“ | kürzer |
| `geheimcode.ts:206` | „Gelb · Ex-Funker (du kennst den Plan)“ | ✏ „Gelb · Ex-Funker 👁“ | kürzer |
| `geheimcode.ts:73` | „Anna überlegt sich EIN Wort + eine Zahl“ | ✏ „Anna überlegt …“ | kürzer |
| `geheimcode.ts:80` | „Anna funkt · Gelb deckt Karte 2 von 3 auf“ | ✏ „Karte 2/3“ | Zahl |
| `geheimcode.ts:321` | „EIN Wort, das zu möglichst vielen gelben Karten passt – plus die Anzahl. Bloß weg vom ALARM!“ | ✏ „🟡 möglichst viele · 💀 meiden“ | Kernaufgabe als Stichpunkt |
| `geheimcode.ts:322` | „Blau überlegt – schau dir schon mal den Plan an.“ | ✏ „⏳ Blau“ | Warte-Satz |
| `geheimcode.ts:323` | „Dein Team rät – Pokerface! Punkte = ihre Stimmen.“ | ✏ „🤐 Pokerface“ | „Punkte“ meint Farbpunkte – missverständlich |
| `geheimcode.ts:326` | „Du hast den Plan gesehen und rätst nicht mehr mit – nichts verraten!“ | ✏ „🤐 Nichts verraten“ | kürzer |
| `geheimcode.ts:328,330` | „Anna überlegt – gleich geht's los!“, „Blau ist dran – ihr seid gleich wieder dran.“, „Blau rät – zuschauen und Daumen drücken.“ | ✂ alle drei | Hinweisbox oben sagt dasselbe |
| `geheimcode.ts:331` | „Tippt eine Karte an! Bei 2 Stimmen kann aufgedeckt werden.“ | ✏ „👆 Karte · 🗳 2 nötig“ | Mehrheit bleibt, kurz |
| `geheimcode.ts:332` | „Deine Stimme steht. Noch keine Mehrheit (2 nötig) – besprecht euch!“ | ✏ „🗳 2 nötig – einigt euch“ | kürzer |
| `geheimcode.ts:364` | „✋ Fertig gewählt (1/2) – nochmal = zurück“ | ✏ „✋ Fertig ✓ 1/2“ | Knopf = 2 Wörter |
| `geheimcode.ts:388` | „Durchsichtig = nicht aufgedeckt“ | ✂ weg | man sieht es |
| `shared/geheimcode.ts:209,214` (Ablehnung) | „Keine Ziffern – die Zahl kommt extra.“, „Zu nah an „BALL“ – das liegt auf dem Tisch!“ | ✏ „Keine Ziffern!“, „Zu nah an „BALL“!“ | Grund ist klar |
| `client/host/GeheimcodeScene.ts:469` | „EIN Wort + eine Zahl – gleich kommt der Funkspruch“ | ✂ weg | Cursor + „überlegt“ reicht |

Bleibt (nötig): 🔒 Lageplan (Farben) für Funker/Ex · 👉 „📡 ICH FUNKE!“, Wort-Feld + Zahl + „📡 FUNKEN!“, „„PFERD“ AUFDECKEN!“, Legende Gelb/Blau/Passant/💀 · 📊 „🟡 5 offen“, „„PFERD“ · 2“, Funkprotokoll am Ende · ⚠ Ablehnungs-Gründe (kurz).

### entschaerfer – Bombenentschärfer · Textlast heute 3/5 → nachher 2/5 (ohne Handbuch-Inhalt)

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/entschaerfer.ts:203` | „DU ENTSCHÄRFST! Sag den Experten, was du siehst – die Regeln haben nur sie.“ | ✏ „✂️ DU ENTSCHÄRFST! 🗣️ Beschreib alles“ | Regelkarte sagt den Rest |
| `entschaerfer.ts:249` | „Antippen = Draht schneiden. Von oben gezählt.“ | ✂ weg | Drähte sind nummeriert und haben ✂ |
| `entschaerfer.ts:265` | „Kurz tippen oder gedrückt halten?“ | ✂ weg | das sagt der Experte |
| `entschaerfer.ts:323` | „Vier Tasten in der richtigen Reihenfolge.“ | ✂ weg | das sagt der Experte |
| `entschaerfer.ts:347` | „Folge anschauen, Experten fragen, drücken.“ | ✂ weg | das sagt der Experte |
| `entschaerfer.ts:381` | „EMPFANGEN: Lämpchen morst das Wort einmal. Kanal einstellen, funken.“ | ✂ weg | Knopf „▶ EMPFANGEN“ + Handbuch |
| `entschaerfer.ts:424` | „Weißer Punkt → rotes Dreieck. Wände sieht nur der Experte!“ | 🔣 „⚪ → 🔺“ | Ziel als Symbol |
| `entschaerfer.ts:56` + `client/host/EntschaerferScene.ts:470` | „Die Zeit ist abgelaufen.“ / „Drei Fehler – das war einer zu viel.“ | 🔣 „⏱ 0:00“ / „❌❌❌“ | Symbol |
| `entschaerfer.ts:57` + `EntschaerferScene.ts:476` | „Noch 1:23 auf der Uhr – gut geredet!“ | ✏ „⏱ 1:23 übrig“ | Zahl |
| `entschaerfer.ts:50,54` | „Diese Runde läuft ohne dich – schau auf den Fernseher!“, „Gleich kommt das Ergebnis.“ | ✂ Untertitel | Warte-Satz |
| `EntschaerferScene.ts:447` | „Anna entschärft – Experten: Handbuch auf!“ | ✏ „✂️ Anna · 📖 auf!“ | kürzer |
| `EntschaerferScene.ts:462` | „Annas Handy ist weg – der VIP kann neu bestimmen“ | ✏ „📵 Anna weg – VIP wählt neu“ | kürzer |
| `EntschaerferScene.ts:486` + `server/entschaerfer.ts:349–356` (Ergebnis-Untertitel, laut `check:texte` zweizeilig) | „Alle 3 Bomben entschärft – das Labor steht noch!“, „Keine Bombe entschärft – vom Labor ist nicht viel übrig.“ | ✏ „🧨 3/3 entschärft!“, „💥 0/3 – Labor weg“ | Zahl statt Satz |
| **Handbuch** `server/entschaerferRegeln.ts:346` | „Genau EINEN Draht schneiden, von OBEN zählen. Erst Drähte zählen, dann gilt die erste passende Regel.“ | ✏ „EINEN Draht, von OBEN gezählt. Erste passende Regel gilt.“ | Inhalt bleibt, Satz kürzer |
| `entschaerferRegeln.ts:357` | „Beim HALTEN leuchtet ein Ring und ein Zähler zählt 1, 2, 3 … – bei der Zahl loslassen.“ | ✏ „HALTEN: Ring-Farbe → bei dieser Zahl loslassen.“ | kürzer |
| `entschaerferRegeln.ts:363` | „Spalte nach der LETZTEN ZIFFER der Seriennr. Die vier Tasten von der kleinsten zur größten Zahl drücken.“ | ✏ „Spalte = LETZTE ZIFFER der Seriennr. Tasten von KLEIN nach GROSS.“ | kürzer |
| `entschaerferRegeln.ts:372` | „Für JEDE blinkende Farbe die Farbe aus der Tabelle drücken – die ganze Folge. Jede Stufe blinkt eine Farbe mehr.“ | ✏ „Ganze Folge übersetzen. Jede Stufe +1 Farbe.“ | kürzer |
| `entschaerferRegeln.ts:382` | „Auf EMPFANGEN morst das Lämpchen ein Wort (kurz ·, lang –), einmal. Wort finden, Kanal einstellen, FUNKEN.“ | ✏ „Lämpchen morst 1 Wort (· kurz, – lang). Kanal → FUNKEN.“ | kürzer |
| `entschaerferRegeln.ts:389,391` | „Die zwei grünen Ringe verraten den Plan. Weißen Punkt zum roten Dreieck lotsen – Wand = Strike.“ / Fuß „Die Wände sieht nur, wer diese Seite hat.“ | ✏ „2 grüne Ringe = Plan. ⚪ → 🔺, Wand = ❌“; Fuß ✂ | kürzer |

Bleibt (nötig): 🔒 Handbuch-Regeln + Tabellen vollständig (sind das Spiel, `test:bombe` prüft sie) · 👉 Modul-Reiter, Bedienelemente, „▶ EMPFANGEN/NOCHMAL“, „📡 FUNKEN“ · 📊 Uhr, ❌-Strikes, SN, 🔋, Stufen-Punkte · ⚠ „Uhr steht – Verbindung weg?“ · Bot-Zurufe (sind Spielinhalt).

### werbinich – Wer bin ich? · Textlast heute 2/5 → nachher 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/werbinich.ts:215` | „Stell Ja/Nein-Fragen zu deiner Figur.<br>Bei „Nein“ gibst du ab.“ | ✂ weg | Regelkarte, Wort für Wort |
| `werbinich.ts:183` (Bestätigung) | „Deine Figur aufdecken? Dann zählst du nicht mehr als erraten.“ | ✏ „Aufgeben & aufdecken?“ | kürzer |
| `werbinich.ts:191` (Bestätigung) | „Anna bekommt eine andere Figur – „kennen wir nicht“?“ | ✏ „Neue Figur für Anna?“ | kürzer |
| `werbinich.ts:120–123` | „Jede Runde eine andere Gemeinsamkeit (8 passen für 5 Spieler).“ / „Tippe eine oder mehrere Kategorien an.“ | ✏ „🎲 8 passen“ / „👆 Kategorien wählen“ | VIP-Setup kürzer |
| `werbinich.ts:135` | „· keine Kategorie passt – dann bunt gemischt“ | ✏ „· 🎲 bunt gemischt“ | kürzer |
| `werbinich.ts:236` | „Du schaust zu – du siehst alle Figuren.“ | ✏ „👀 Zuschauer“ | kürzer |
| `werbinich.ts:282` | „Gleich kommt das Ergebnis.“ | ✂ weg | Warte-Satz |
| `client/host/WerbinichScene.ts:115–116` | „Alle sehen deine Figur – nur du nicht.“ / „Der VIP wählt am Handy Welten & Tipp.“ | ✏ nur „📱 VIP wählt …“ | erste Zeile = Untertitel + Regelkarte |

Bleibt (nötig): 🔒 Figuren der anderen + Notiz (hilft beim Antworten) · 👉 „DU BIST DRAN“, „➡️ Weiter“, „✅ Erraten!“, „🏳️ Auflösen“, „🤷“ · 📊 Tipp-Zeile („Alle sind Könige.“), Züge pro Spieler · TV schon knapp („ANNA FRAGT – JA ODER NEIN?“).

### Date Night (Story-Rahmen, descent, wrap, stars) · Textlast heute 3/5 → nachher 1/5

Wichtig: Date Night zeigt **keine Regelkarte** (`Room.startMini()` springt bei `dateRun` direkt ins Spiel) – die Kapitel-Karte ist die einzige Erklärung. Darum dort eine Anweisung behalten, aber kurz.

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/date.ts:21–23` (Story-Karte am Handy) | Kicker + Titel + ganzer Story-Text (wortgleich zum TV, `DateScenes.ts:103–105`) | ⇄ Handy: nur Titel + ♥ + Knopf; Text nur am TV | doppelt |
| `shared/dates.ts:35,40,45,50` (Kapitel-Text, TV) | z. B. „Unter der Brücke geht es einen steinigen Abhang hinunter zum Wasser.\nSpringt über Steine, Flaschen und Tauben – und kommt heil unten an!“ | ✏ Stimmungszeile behalten, Anweisung als Stichpunkt: „⤴️ Über Steine springen!“, „🎵 Im Takt tippen!“, „🌯 Zutaten der Reihe nach greifen!“, „✨ Sterne verbinden!“ | einzige Erklärung, aber knapp |
| `client/host/DateScenes.ts:124` | „Am Handy auf „Weiter“ tippen“ | ✏ „📱 ▶ Weiter“ | kürzer |
| `date.ts:42` | „Tippe SPRINGEN, um über Steine, Flaschen und Tauben zu hüpfen.“ | ✂ weg | Knopf heißt SPRINGEN, Karte sagte es |
| `date.ts:53` | „Steine rollen von hinten heran – schau auf den Fernseher!“ | 🔣 „📺 👀“ oder ✂ | Dauertext unter dem Knopf |
| `date.ts:44` | „Warte auf Anna ... feuer an!“ | ✏ „📣 Anna anfeuern!“ | kürzer |
| `date.ts:43,66` | „3x gestolpert“ | 🔣 „💥 3“ | Zahl |
| `date.ts:92` | „Wrap ist fertig!“ / „Anna wird begeistert sein.“ | ✏ „🌯 Fertig!“, Untertitel ✂ | Flavor |
| `date.ts:187` | „Nächste Zutat: Salat“ | ✏ „👉 Salat“ | kürzer |
| `date.ts:245` | „Wische von Stern zu Stern, um eine Linie zu ziehen.“ | ✂ weg | Kapitel-Karte sagt es; ausprobieren |
| `date.ts:91,235` | „Schau auf den Fernseher!“ (TV-Modus) | ✂ weg | Warte-Satz |
| `DateScenes.ts:322` | „3x daneben gegriffen“ | ✏ „❌ 3“ | Zahl |
| `shared/games.ts:161` (Regelkarte descent) | Steuer-Zeile „LINKS / RECHTS: laufen“ | ✂ weg – **falsch**: Der Abstieg hat nur SPRINGEN (`server/descent.ts:114` nimmt nur `jump`) | Regelkarte zeigt einen Knopf, den es nicht gibt (greift bei Einzelstart über die Arcade) |
| `shared/games.ts:163` (Regelkarte wrap) | „📺 Reihenfolge steht auf dem TV“ | ✏ „📋 Rezept oben“ | das Handy zeigt das Rezept selbst |

Bleibt (nötig): 👉 SPRINGEN!/GREIFEN!, „Nächste Zutat“ (verkürzt), Stern-Hinweis („Ein großes W“) · 📊 Herzen ♥, Timer, „3/5 Linien“ · Stimmungstext von Intro/Outro am TV (Story-Kern, siehe Risiken).

## Top 10 dieses Bereichs (größte Wirkung für Marlon, absteigend)

1. **Gemeinsamer „Verdeckte Karte“-Baustein** für tourist, werwolf, wolfrunde, murder, funk: Rückseite „🃏 DEINE KARTE · 👆🤫“, alle „Antippen zum Auf-/Verdecken – niemand darf mitlesen“-Sätze und „Loslassen zum Verdecken“ weg (≈ 10 Stellen, kommt in jedem Geheimrollen-Spiel ständig).
2. **Werwolf-Rollentexte** (`shared/werwolf.ts:52–80`) auf Name + 1 Stichpunkt (≤ 30 Zeichen) wie bei Wolfrunde; dazu Absatz „Merk sie dir gut …“ und die Tag-/Urteils-/Jäger-Sätze am Handy streichen.
3. **Funk: alle Erklär-Absätze** (Funker 101, Team-Warten 128, Gegner 95, Wette 151 Zeichen) → je 2–4 Wörter mit 👂/◀▶/👑.
4. **Geheimcode-Statuszeile + Melden-Screen** (145 / 90 / 70 / 58 Zeichen, „nochmal = zurück“-Knopf) → Stichpunkte; drei Warte-Varianten ganz weg.
5. **Spion: Dauer-Hinweis unter der Karte** (6 Satz-Varianten, ständig im Blick) fast komplett weg; Server-Toasts als ✅ 2/4 / ⏳ 8s / 🚫; TV-Laufschrift ≤ 45 Zeichen, damit nichts abgeschnitten wird.
6. **Murder-Rollenscreen** (239 Zeichen) → eine Zeile „👥 Zu zweit allein = 🔪 · 💀 schweigen“; Geister-Banner und Besprechungs-Satz kürzen.
7. **Tourist: Fragerunde + Anklage** (Zugpanel, Ja/Nein-Erklärung, Bestätigungs-Dialoge, Auflösung doppelt zum TV) auf Name + Symbol.
8. **Werwars-TV-Intro** (5 Zeilen) und Handy-Intro (114 Zeichen) → „✍️ 2 Fragen → 🕵️ raten · 🎯 +2 · 🤫 +3“; „Avatar am Handy antippen“ am TV weg.
9. **Entschärfer: fünf Modul-Hinweiszeilen am Entschärfer-Handy weg** (die Experten sagen es – das ist das Spiel), Brief-Banner + BUMM/ENTSCHÄRFT-Untertitel als Symbol/Zahl, Handbuch-Einleitungen um ⅓ kürzer.
10. **Date Night:** Story-Text nicht doppelt am Handy, Kapitel-Anweisung als 1 Stichpunkt, „Wische von Stern zu Stern …“/„Tippe SPRINGEN …“ weg – plus **falsche Regelkarte beim Abstieg** („LINKS / RECHTS: laufen“) korrigieren.

## Risiken / offene Fragen an Marlon

1. **Tarnung bei Werwolf nachts:** Alle Handys sollen gleich aussehen (Schäfchen-Knöpfe, „Wen …?“-Zeile). Kürzungen müssen für alle Rollen gleich ausfallen (gleiche Zeilenzahl/-länge), sonst erkennt man den Wolf am Bildschirm des Nachbarn. Dasselbe gilt für die Ortsliste bei Tourist.
2. **Halten oder Antippen?** Murder und Funk zeigen die Geheiminfo nur beim **Halten**, Tourist/Werwolf/Wolfrunde beim **Antippen** (schließt nach 8 s). Wenn alle eins machen, kann jeder Hinweis zur Geste wegfallen. Welche Geste soll es sein? (Halten ist sicherer gegen Mitlesen, Antippen leichter zu entdecken.)
3. **Versteckte Regeln, die sonst niemand ahnt** – soll je eine Symbol-Zeile bleiben? Tourist „nur einstimmig“, Spion „Fehlwurf = aufgeflogen“ + Auftrags-Sperre, Murder „zu zweit allein = Gefahr“, Geheimcode „Mehrheit nötig“, Funk „keine Zahlen, nicht zeigen“. Vorschlag: ja, als Symbol-Zeile, weil man sie durch Ausprobieren nur durch Verlieren lernt.
4. **Date Night ist eure eigene Geschichte** (Rhein, Brücke, Sriracha-Mayo): Die Stimmungstexte von Intro/Outro/Kapiteln würde ich am TV lassen und nur die Anleitungen kürzen bzw. am Handy streichen – oder soll auch die Story kürzer werden?
5. **Handbuch beim Bombenentschärfer:** Lesen ist hier das Spiel. Vorschlag: nur Einleitungen/Fußnoten kürzen, Regeln und Tabellen unverändert lassen (`test:bombe` prüft jede Regel). Reicht das, oder soll das Handbuch insgesamt dünner werden (z. B. weniger Regeln pro Modul)?
