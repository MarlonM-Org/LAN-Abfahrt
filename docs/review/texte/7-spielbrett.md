# Party-Modus mit Spielbrett

Geprüft: Handy `client/controller/screens/board.ts`, TV `client/host/BoardScene.ts` + `boardShow.ts` + `moderator.ts`, Kulisse `client/art/boards.ts`, geteilt `shared/boards.ts`, `shared/games.ts` (`ITEM_INFO`, `BLITZ_SPIELE`, `KURZFORM`, `ORIENT_TEXT`), `shared/moderator.ts`, Server `server/board.ts` (alle `say()`-Meldungen, Duell-/Blitz-Ergebnisse, Bonus-Preise), `server/brettEvents.ts`; dazu die Party-Einstellung in `client/controller/screens/lobby.ts` (Überschneidung mit dem Lobby-Bericht).

## Muster in diesem Bereich

- **Ein Satz läuft drei- bis viermal gleichzeitig.** Jede Server-Meldung (`server/board.ts` `say()` → `BoardState.message`) steht in der TV-Kopfzeile (`BoardScene.ts:457`, 42 Zeichen pro Zeile, Platz für 3 Zeilen) **und** am Zuschauer-Handy (`board.ts:384`). Dazu kommen Sprecher, schwebende Zahl über der Figur und oft noch eine Karte mit demselben Inhalt. Beispiel Bar: Kopfzeile „Anna steht an der Bar – Cocktail für 10 Münzen?“, Sprechblase „🍹 ?“, Sprecher „Anna: Cocktail für 10 Münzen?“. Beispiel Duell-Ergebnis „Beide klauen – der Pott ist weg, und beide zahlen 3 Münzen Strafe!“: TV-Karte, Kopfzeile, Handy der beiden, Handy der Zuschauer und Sprecher.
- **Meldungen werden aneinandergehängt.** Landen (`server/board.ts:1035–1108`) und Rundenstart (`:691`, `:694` hängen an die *vorige* Meldung an) ergeben Sätze wie „Runde 2 von 3! Endspurt: Blaue und rote Felder zählen doppelt! Ben steigt mit 12 Münzen ein!“ oder „Anna kommt an der Bar vorbei, hat aber keine 15 Münzen. Überholt: Ben, Clara (+2) Anna: +3 Münzen“. Die Begrüßung mit Pool hat ~120 Zeichen und füllt die Kopfzeile.
- **Warte- und Beruhigungssätze am Handy.** „Alle warten auf dich – würfle, wenn du so weit bist.“, „Lass dir Zeit – alle warten auf dich.“, „Wähle in Ruhe.“, „Tipp dein Lieblingsspiel an – alle warten auf deine Stimme.“, „(umentscheiden geht noch)“. Der Knopf ist die Aufforderung. Dass es keine Frist gibt, merkt man daran, dass keine Uhr läuft.
- **Regel-Erinnerungen als Satz an der Stelle der Entscheidung.** „Jeder weitere kostet mehr.“, „höchstens ein Item im Rucksack“ (dabei kommt der Kiosk nur mit leerem Rucksack, `server/board.ts:868`), „Für 3 Münzen zur anderen Station – eine halbe Runde weiter.“, Gabelung „3 Felder kürzer · ein rotes Feld · keine Bar“. Was wirklich zählt (Preis, Abstand zur Bar, rote Felder), geht als Zahl oder Symbol. Die Feldsteine am TV haben schon Symbole (❓ ⚔️ ⚡ 🤠 🛒 🚂).
- **Ansage vor dem Minispiel ist eine zweite Regelkarte.** Am Handy steht „Gleich geht's los:“ + Icon + Titel + „à la …“ + Tagline + „⚡ Kurzform: …“ + Haltung (`board.ts:45`), am TV dasselbe plus „Schaut auf eure Handys!“. 3,5–6 s später kommt die echte Regelkarte mit Titel, à la, Ziel und Haltung. Nach dem Roulette sieht man den Spieltitel so zum vierten Mal.
- **„Münzen“ und „Cocktails“ als Wort.** Überall „10 Münzen“, „Cocktails 2“, „+1 Cocktail“. Vorschlag: **🪙** und **🍹** wie auf der TV-Tafel (dort sind es Bilder). Fallback für alte Androids ohne 🪙: „$“ wie heute im Handy-Kopf.

## Screen für Screen

### Handy · Würfeln (`buildRoll`, Kopfzeile `stats`) · Textlast heute 3/5 → nachher 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/controller/screens/board.ts:14` | „$ 12 🍀 Cocktails 2“ (Kopf auf jedem Brett-Screen) | ✏ „🪙 12 · 🍀 · 🍹 2“ | Symbol statt Wort |
| `board.ts:149,173` | Titel „Alle würfeln!“ + Unterzeile „Runde 2/3 · Endspurt: doppelte Münzen!“ | ✏ eine Zeile: „🎲 Runde 2/3 · 🪙×2“ | Knopf sagt WÜRFELN schon |
| `board.ts:64` | „🍹 Bar: 4 Felder vor dir“ / „🍹 Du stehst an der Bar“ | ✏ „🍹 in 4“ / „🍹 hier!“ | Zahl reicht |
| `board.ts:175` | „🌫️ Nebel: nur 1–3 · 🍹 Bar: …“ | ✏ „🌫️ 1–3 · 🍹 in 4“ | Knopf zeigt 🌫️ auch |
| `board.ts:254` | „Alle warten auf dich – würfle, wenn du so weit bist.“ | ✂ weg | Knopf ist die Aufforderung |
| `board.ts:252` | „Warte auf Anna, Ben ...“ / „Warte auf 5 Spieler ...“ | ✏ „⏳ Anna, Ben“ / „⏳ 5“ | Stichpunkt |
| `board.ts:253` | „Alle haben gewürfelt – gleich geht es los!“ | ✏ „✓ Alle“ | Füllsatz |

Bleibt (nötig): 👉 WÜRFELN-Knopf mit Modifikator („🍀 1–3 WÜRFELN!“, „2× WÜRFELN!“), 📊 eigene Augenzahl „4!“.

### Handy · Item-Karte im Würfel-Screen · 3/5 → 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `board.ts:220` | Item-Karte mit Beschreibung, z. B. „Fährt dich statt zu würfeln direkt zur Bar“ | ✂ Beschreibung: nur „🚕 Taxi zur Bar“ + Knopf | stand schon beim Kauf am Kiosk |
| `board.ts:219` | Knöpfe „Taxi rufen (statt würfeln)“ / „Mit wem tauschen?“ / „Jetzt einsetzen“ | ✏ „🚕 LOS!“ / „💍 Tauschen“ / „Einsetzen“ | Knopf = 1 Wort |
| `board.ts:220` | „Nächste Runde einsetzbar“ / „Wirkt von allein“ | ✏ „⏳ nächste Runde“ / „🔄 automatisch“ | kürzer |
| `board.ts:197` | „Taxi gerufen – du fährst direkt zur Bar!“ / „Du tauschst mit Ben.“ / „Eingesetzt für diesen Zug“ | ✏ „🚕 → 🍹“ / „💍 ⇄ Ben“ / „✓ aktiv“ | Symbol statt Satz |
| `board.ts:201,209` | „💍 Mit wem tauschen?“ + Knopf „Doch nicht“ | ✏ „💍 Mit wem?“ + „Zurück“ | kürzer |

Bleibt (nötig): 👉 Item-Icon + Titel und der Einsetzen-Knopf, 👉 Spielerliste beim Tauschring.

### Handy · Ansage vor dem Minispiel (`sub: 'intro'`, `board.ts:39–47`) · 4/5 → 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `board.ts:45` | „Gleich geht's los:“ | ✂ weg | Icon + Titel genügen |
| `board.ts:45` | „FINALE – die Sieger bekommen 2 Cocktails!“ | ✏ „🏆 FINALE · +2 🍹“ | Symbol + Zahl |
| `board.ts:45` | „à la …“ + Tagline (z. B. „Handtuch drauf, sobald die Sonne aufgeht!“) | ✂ beides | Regelkarte folgt sofort |
| `board.ts:45` | „⚡ Kurzform: Kleinere Insel, 1 Waschbär, 60 LP, Hochwasser ab 1:30“ | ✏ „⚡ Kleine Insel · 1 🦝“ (neue `KURZFORM`-Texte, siehe unten) | Stichpunkt |
| `board.ts:45` | Haltung `ORIENT_TEXT` („📱 Halte das Handy, wie du magst“, „📱↔ Handy QUER halten“) | ✂ weg | Regelkarte + Dreh-Overlay zeigen sie |

Bleibt (nötig): 👉 großes Icon + Titel, d. h. was als Nächstes kommt.

### Handy · Spiele-Roulette (`buildRoulette`) · 4/5 → 2/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `board.ts:83` | 5 Zeilen pro Vorschlag: Titel, „à la …“, Tagline, „⚡ Kurzform“, „≈ 2 min · quer halten“ | ✏ 2 Zeilen: „🍺 Flunkyball“ + „à la … · ≈ 2′ · ⚡“ (Tagline nur, wenn es kein „à la“ gibt) | Wählen braucht Titel, keinen Absatz |
| `board.ts:83` | „· quer halten“ / „· hochkant“ | ✂ weg | Haltung zählt erst im Spiel |
| `board.ts:92` | „Welches Minispiel kommt dran?“ / „2 gegen 2 nach Feldfarbe – welches Team-Spiel?“ | ✂ bzw. ✏ „⚔️ 2 gegen 2“ | Überschrift 🎡 sagt es |
| `board.ts:92` | „⏱ Zeit wird knapp – nur kurze Spiele“ | ⇄ nur TV (Uhr-Karte zeigt „knapp!“) | doppelt |
| `board.ts:131` | „Tipp dein Lieblingsspiel an – alle warten auf deine Stimme.“ | ✏ „👆 Abstimmen!“ | Imperativ |
| `board.ts:133` | „Warte auf Anna, Ben … (umentscheiden geht noch)“ | ✏ „⏳ Anna, Ben“ | Umentscheiden probiert man aus |
| `board.ts:134` | „Alle haben gestimmt!“ | ✏ „✓ Alle“ | Füllsatz |
| `board.ts:129` | „Das Rad dreht sich – schau auf den TV!“ | ✏ „🎡 → 📺“ | Symbol |

Bleibt (nötig): 👉 drei Knöpfe mit Icon + Titel, 📊 Stimmenzahl je Karte.

### Handy · Entscheidungen: Bar, Kiosk, Bahn/Fähre/Seilbahn, Showdown, Gabelung (`buildAsk`) · 4/5 → 2/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `board.ts:269` | „🍹 Cocktail für 10 Münzen?“ | ✏ „🍹 für 10 🪙?“ | Symbol |
| `board.ts:270` | „Du hast 14 Münzen. Jeder weitere kostet mehr.“ | ✂ weg (Münzen stehen im Kopf); bei Doppelcocktail ✏ „🍸 ×2“ | Regel-Erinnerung |
| `board.ts:271–272` | „JA, HER DAMIT!“ / „Nein, sparen“ | ✏ „🍹 JA!“ / „Sparen“ | Knopf = 1 Wort |
| `board.ts:278` | „Du hast 14 Münzen – höchstens ein Item im Rucksack.“ | ✂ weg | Kiosk kommt nur mit leerem Rucksack |
| `board.ts:279` | Item-Zeile mit `ITEM_INFO.desc` | ✏ neue Kurz-Texte (siehe Geteilt) | Kiosk = einziger Lese-Ort |
| `board.ts:280` | „Nichts kaufen“ | ✏ „Nichts“ | kürzer |
| `board.ts:287–288` | Titel „🚂 Gartenbahn“ + „Für 3 Münzen zur anderen Station – eine halbe Runde weiter.“ | ✏ Titel „🚂 Gartenbahn · 3 🪙“, Satz ✂ | Erklärung unnötig |
| `board.ts:289` | „🍹 Bar von hier: 6 Felder · von dort: 2 Felder“ | ✏ „🍹 hier 6 · dort 2“ | Entscheidungs-Info, kürzer |
| `board.ts:291` | „Hierbleiben“ | ✏ „Bleiben“ | 1 Wort |
| `board.ts:295–296` | „🤠 Showdown!“ + „Wen forderst du heraus? Gewinner nimmt dem anderen 1 🍹 ab – ohne Cocktail zahlt er 8 Münzen.“ | ✏ „🤠 Wen forderst du?“ + „🏆 = 1 🍹 (sonst 8 🪙)“ | Einsatz bleibt als Formel |
| `board.ts:304` | „Welchen Weg nimmst du?“ | ✂ weg | zwei Knöpfe sind die Frage |
| `board.ts:305` (+ `shared/boards.ts:366–384`) | „3 Felder kürzer · ein rotes Feld · keine Bar“ | 🔣 „−3 Felder · 🟥 · ✗🍹“ | Symbole wie Feldsteine |
| `board.ts:306` (+ `forkInfo`) | „Die Bar steht hier!“ / „Bar (wenn sie dort steht)“ + „ · Ereignis · Duell · Blitz · zwei rote Felder“ | 🔣 „🍹 hier! · ❓ ⚔️ ⚡ · 🟥🟥“; „Bar (wenn sie dort steht)“ ✂ | Symbole, kein Konjunktiv |
| `board.ts:344` | „Lass dir Zeit – alle warten auf dich.“ | ✂ weg | keine Uhr = keine Eile |
| `board.ts:317` | „Gewählt!“ | ✏ „✓“ | Symbol |

Bleibt (nötig): 👉 Knöpfe mit Icon + Name (Abkürzung/Langer Weg, Items mit Preis), 📊 Abstand zur Bar, 🍹/🪙 der Gegner beim Showdown.

### Handy · Zuschauen (`buildWatch`) + Nachzügler (`buildLate`) · 3/5 → 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `board.ts:384` | `.msg` = Server-Meldung (derselbe Satz wie in der TV-Kopfzeile) | ⇄ nur TV (✂ am Handy) | doppelt |
| `board.ts:374–383` | „Duell: Anna gegen Ben“, „Anna überlegt ...“, „Dein Taxi fährt zur Bar!“, „Du fährst mit der Gartenbahn!“, „Du läufst 4!“, „Anna nimmt das Taxi zur Bar ...“, „Anna fährt mit der Gartenbahn ...“, „Anna läuft 4 ...“ | ✏ „⚔️ Anna – Ben“, „⏳ Anna 🍹?“ (Icon der Frage wie die TV-Sprechblase), „🚕 → 🍹“, „🚂!“, „🏃 4“, „🚕 Anna“, „🚂 Anna“, „🏃 Anna · 4“ | Symbol + Name + Zahl |
| `board.ts:386` | „Beide wählen geheim – Pott: 10 Münzen“ / „Schaut auf den TV!“ | ✂ / ✏ „📺“ | TV zeigt die Karte |
| `board.ts:388` | „⏱️ Stoppuhr – schau auf den TV!“ | ✏ „⏱️ Stoppuhr 📺“ | kürzer |
| `board.ts:749–751,756` | „Gleich bist du dabei!“ + „Du steigst zur nächsten Brett-Runde ein – mit so vielen Münzen wie der Durchschnitt.“ + Server-Meldung | ✏ „⏳ Nächste Runde bist du dabei“; Rest ✂ | Begründung unnötig |

Bleibt (nötig): 👉 eine Zeile, wer gerade dran ist und was passiert.

### Handy · Duell „Teilen oder Klauen“ (`buildDuelChoose`, `buildDuelReveal`) · 4/5 → 2/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `board.ts:400–401` | „⚔️ Duell um 10 Münzen“ + „Gegen Ben. Beide teilen: je 5. Einer klaut: er bekommt alle 10. Beide klauen: nichts – und je −3.“ | ✏ Kopf „⚔️ vs Ben · 10 🪙“ + 🔣 Mini-Tabelle in 3 Zeilen: „🤝🤝 je +5“ · „😈🤝 Dieb +10“ · „😈😈 je −3“ | Auszahlung ist die Entscheidung, also als Tabelle |
| `board.ts:427` | „Wähle in Ruhe – Ben hat schon gewählt.“ | ✏ nur „Ben ✓“ (sonst leer) | Füllsatz |
| `board.ts:426` | „Du hast TEILEN gewählt. Warte auf Ben ...“ / „Du hast KLAUEN gewählt. Beide haben gewählt – schaut auf den TV!“ | ✏ „⏳ Ben“ / „📺“ | gedrückter Knopf zeigt die Wahl |
| `board.ts:448–449` | „Die Karten werden aufgedeckt ...“ + „Schau auf den TV!“ | ✏ „🃏 📺“ | Symbol |
| `board.ts:464–466` | „Du: TEILEN · Ben: KLAUEN“ + Ergebnis-Satz („Ben klaut – und kassiert alle 10 Münzen!“) | ✏ „🤝 vs 😈“ + eigene Zahl „+0 🪙“; Satz ✂ | Ergebnis als Zahl |

Bleibt (nötig): 🔒 geheime Wahl über zwei Knöpfe 🤝 TEILEN / 😈 KLAUEN, 📊 die Auszahlungs-Tabelle.

### Handy · Blitz-Spiel & Showdown (`blitzHead`, `buildBlitzReady/Play/Done`) · 3/5 → 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `board.ts:477` | „⚡ BLITZ-SPIEL · Platz 1–3: +5/+3/+1“ | ✏ „⚡ BLITZ · +5/+3/+1 🪙“ | kürzer |
| `board.ts:479` | „🤠 SHOWDOWN gegen Ben · um 1 🍹“ | ✏ „🤠 vs Ben · 1 🍹“ | kürzer |
| `board.ts:520` | „Alle warten auf dich.“ / „Warte auf Anna, Ben …“ / „Gleich geht’s los!“ | ✂ / ✏ „⏳ Anna, Ben“ / „✓“ | Knopf ist die Aufforderung |
| `board.ts:534` | Ziel-Satz zum zweiten Mal, im Spiel-Screen („👆 Tippe so schnell du kannst!“) | ✂ weg | stand auf dem BEREIT-Screen |
| `board.ts:612` | „Gleich …“ unter der Countdown-Zahl | ✂ weg | Zahl reicht |
| `board.ts:629` | „Erst bei JETZT! tippen“ unter „WARTEN …“ | ✂ weg | rot/grün + WARTEN sagen es |
| `board.ts:626` | „STOPP! bei 5,00 s“ | ✏ „🎯 5,00 s“ | Symbol + Zahl |
| `board.ts:643` | „noch 4 s“ / „Zeit!“ | ✏ „⏱ 4“ / „⏱ 0“ | Symbol + Zahl |
| `board.ts:662` | „Platz 2 · +3 Münzen“ / „Diesmal nichts“ | ✏ „2. · +3 🪙“ / „–“ | Zahl |
| `board.ts:671` | Ergebnis-Satz `z.result` (Blitz: „Anna & Ben gewinnen den Blitz (+5)!“) | ⇄ beim Blitz nur TV; beim Showdown nur „+1 🍹“ / „−1 🍹“ / „−8 🪙“ | eigener Platz steht schon da |

Bleibt (nötig): 👉 Ziel-Satz **einmal** auf dem BEREIT-Screen (Blitz-Spiele haben keine Regelkarte), BEREIT-Knopf, großer Spielknopf, 📊 „Du: 42×“ und „🏆 Gewonnen!“/„Verloren …“.

### Handy · Zwischenstand, Rangliste, Bonus-Cocktails · 3/5 → 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `board.ts:712` | „▲ 1 Platz hoch!“ / „▼ 2 runter“ / „= gehalten“ | ✏ „▲ 1“ / „▼ 2“ / „=“ | Pfeil + Zahl |
| `board.ts:714` | „Vorne: Anna“ / „Du führst!“ | ✏ „👑 Anna“ / „👑 Du!“ | Symbol |
| `board.ts:725–726` | „Trommelwirbel …“ + „Schau auf den TV!“ | ✏ „🥁 📺“ | Symbol |
| `board.ts:741` | „2 🍹 · 14 Münzen“ | ✏ „2 🍹 · 14 🪙“ | einheitlich |
| `board.ts:765–788` | Bonus-Liste: pro Preis Titel, Beschreibung, Gewinner, Wert, „Gleichstand mit Ben – der Rückstand bekommt ihn“ | ⇄ Liste nur TV; Handy zeigt nur den eigenen Preis oder „🥁“ | TV zeigt die Karten |
| `board.ts:791` | „Du bist Minispiel-Star und Wanderer! +2 Cocktails“ | ✏ „⭐ Minispiel-Star · 👣 Wanderer · +2 🍹“ | Stichpunkt |

Bleibt (nötig): 📊 „Platz 2 von 5“, Avatar, „🏆 PARTY-CHAMPION!“ / „Platz 3“.

### TV-Kopfzeile + Zuschauer-Handy · Server-Meldungen (`server/board.ts` `say()`) · 4/5 → 2/5

Neue Regel für jede Meldung: **≤ 30 Zeichen, Symbol + Name + Zahl**, nichts an die vorige Meldung anhängen. Was eine schwebende Zahl oder Karte schon zeigt, kommt nicht als Satz dazu.

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `server/board.ts:1614–1618` | „Willkommen zum Gartenfest! Kurzparty: 3 Runden in ca. 45 Minuten. Minispiele: Action. Alle starten mit 10 Münzen.“ | ✏ „🎉 Gartenfest · 🍹 Meiste Cocktails gewinnt!“ | Runden, Zeit und Münzen stehen in Kopfzeile, Uhr und Tafel. Das Ziel fehlt bisher ganz |
| `server/board.ts:341` | „Weiter geht's – Runde 2 von 3!“ | ✏ „▶ Weiter!“ | Runde steht links |
| `server/board.ts:691,694` | „{vorige Meldung} Endspurt: Blaue und rote Felder zählen doppelt! Ben steigt mit 12 Münzen ein!“ | ✏ „🎲 Würfeln! · 🪙×2“ (+ „👋 Ben“), nicht anhängen | Banner + Sprecher + „x2“ |
| `server/board.ts:896–912` | Fragen: „Anna steht an der Bar – Cocktail für 10 Münzen?“, „Anna stöbert am Kiosk …“, „Anna an der Gartenbahn: für 3 Münzen zur anderen Station?“, „Showdown! Anna wählt einen Gegner – es geht um einen Cocktail.“, „Anna an der Gabelung: Abkürzung oder langer Weg?“ | ✏ „🍹 Anna: 10 🪙?“, „🛒 Anna“, „🚂 Anna: 3 🪙?“, „🤠 Anna wählt …“, „⇄ Anna“ | Sprechblase + Sprecher |
| `server/board.ts:971–985,998,1005` | Antworten: „Anna kauft einen Cocktail für 10 Münzen!“, „Anna spart lieber – kein Cocktail.“, „Anna kauft: 🍀 Glückswürfel!“, „Anna bleibt lieber zu Fuß.“, „🚂 Anna fährt mit der Gartenbahn!“ | ✏ „🍹 Anna +1“, „Anna: ✗🍹“, „🛒 Anna: 🍀“, „Anna: ✗🚂“, „🚂 Anna!“ | Symbol + Zahl |
| `server/board.ts:1035–1108` | Landen, aneinandergehängt: „Anna kommt an der Bar vorbei, hat aber keine 15 Münzen. Überholt: Ben, Clara (+2) Anna: +3 Münzen“, „Anna ist geschützt – das rote Feld prallt ab!“, „Pech-Ereignis – aber Anna ist geschützt. Nichts passiert!“, „Anna: Der Blitz hat diese Runde schon eingeschlagen – +2 Münzen“, „Anna landet auf dem Showdown-Feld!“, „Anna hat keine 3 Münzen für die Gartenbahn.“, „Anna fordert Ben zum Duell: Teilen oder Klauen?“ | ✏ „🍹✗ zu teuer · ⏩ +2 · Anna +3“, „🛡️ Anna“, „🛡️ Anna: abgewehrt“, „⚡ Anna +2“, „🤠 Anna!“, „🚂 Anna: zu wenig 🪙“, „⚔️ Anna – Ben“ | schwebende Zahlen zeigen die Münzen |
| `server/board.ts:778,784,808,814,817` | Items: „Anna schickt den Papagei los – aber niemand hat einen Cocktail. Trostpreis: +10 Münzen!“, „Annas Papagei klaut Ben einen Cocktail!“, „💨 Windstoß von Anna: alle anderen 2 Felder zurück! Ben hält sich am Schild fest.“, „💍 Anna tauscht den Platz mit Ben!“ | ✏ „🦜 Anna +10 🪙“, „🦜 Anna klaut Ben 🍹“, „💨 Anna: alle −2“ (+ „🛡️ Ben“), „💍 Anna ⇄ Ben“ | Symbol + Zahl |
| `server/board.ts:1130,1145` | „Duell um 10 Münzen: Anna gegen Ben – beide wählen geheim!“ / „Die Karten werden aufgedeckt …“ | ✏ „⚔️ Anna – Ben · 10 🪙“ / „🃏 …“ | Karte am TV zeigt es |
| `server/board.ts:1160,1165,1171` (`d.result`) | „Beide teilen: je 5 Münzen!“, „Beide klauen – der Pott ist weg, und beide zahlen 3 Münzen Strafe!“, „Anna klaut – und kassiert alle 10 Münzen!“ | ✏ „🤝🤝 je +5“, „😈😈 je −3“, „😈 Anna +10“ | steht vier- bis fünfmal da |
| `server/board.ts:1194–1198` | „Showdown: Anna gegen Ben – ⏱️ Stoppuhr! Es geht um einen Cocktail.“ / „⚡ Blitz-Spiel für alle: 👆 Tipp-Sturm!“ | ✏ „🤠 Anna – Ben“ / „⚡ 👆 Tipp-Sturm“ | Karte zeigt es |
| `server/board.ts:1286–1305,599` (`z.result`) | „Anna & Ben gewinnen den Blitz (+5)!“, „Niemand hat getroffen – keine Münzen.“, „Unentschieden – keiner gewinnt etwas.“, „Anna gewinnt und nimmt Ben einen Cocktail ab!“, „Anna gewinnt – Ben hat keinen Cocktail und zahlt 8 Münzen!“, „Anna gewinnt – aber bei Ben ist nichts zu holen.“, „Anna ist weg – der Showdown fällt aus.“ | ✏ „🏆 Anna +5“, „–“, „🤝 Unentschieden“, „🏆 Anna: 🍹 von Ben“, „🏆 Anna: +8 🪙 von Ben“, „🏆 Anna (Ben pleite)“, „📵 Showdown fällt aus“ | Symbol + Zahl |
| `server/board.ts:1392,1420` | „Spiele-Roulette: Welches Minispiel? Stimmt am Handy ab!“ / „2 gegen 2 nach Feldfarbe – welches Team-Spiel? Stimmt am Handy ab!“ / „Gleichstand – das Los entscheidet …“ | ✏ „🎡 Abstimmen!“ / „🎡 2 gegen 2“ / „🎲 Los …“ | Karte + Fuß + Sprecher |
| `server/board.ts:1439–1446` | „FINALE: Mord im Herrenhaus! Die Sieger bekommen 2 Cocktails.“, „2 gegen 2 nach Feldfarbe – rote Felder als Team Gelb, blaue als Team Blau: Flunkyball!“, „Minispiel: Minigolf (Kurzform: 3 Löcher)!“ | ✏ „🏆 FINALE · +2 🍹“, „🍺 Flunkyball · 2 gegen 2“, „⛳ Minigolf ⚡“ | Ansage-Karte zeigt alles |
| `server/board.ts:640,1498,1559,1565` | „Finale gewonnen: Anna – je 2 Cocktails!“, „Zwischenstand nach Runde 1: Anna führt!“, „Minispiel-Star: Anna – +1 Cocktail!“, „Bonus-Cocktail: Minispiel-Star …“ | ✏ „🏆 Anna +2 🍹“, „📊 👑 Anna“, „⭐ Anna +1 🍹“, „🥁 ⭐ …“ | Symbol + Zahl |

Bleibt (nötig): 📊 „Runde 2 von 3!“, „Das Rad dreht sich …“, Ranglisten-Meldungen „Platz 3: Anna“ / „Party-Champion: Anna!“ (kurz).

### Ereignisfelder (`server/brettEvents.ts`, stehen in Kopfzeile + Handy) · 3/5 → 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `server/brettEvents.ts:35–41` (Gartenfest) | „Ben wird von einer Wespe gestochen und kauft teure Salbe: −4“, „Ben schmeißt eine Runde – alle anderen bekommen 1 Münze von Ben!“, „Stühlerücken! Ben tauscht den Platz mit jemand anderem.“, „Spülmaschinen-Dienst! Ben kassiert von allen 1 Münze.“, „Tombola-Gewinn! Ben bekommt 5 Münzen.“, „Der Nachbar beschwert sich über Ben: −3“, „Ben bringt das Pfand weg: +4“ | ✏ „🐝 Wespe! Ben −4“, „🍻 Ben gibt Runde: −1 an alle“, „🪑 Stühlerücken! Ben ⇄“, „🍽️ Spüldienst! Ben +1 von allen“, „🎟️ Tombola! Ben +5“, „😠 Nachbar! Ben −3“, „♻️ Pfand! Ben +4“ | Bild + Stichwort + Zahl, der Witz bleibt |
| `server/brettEvents.ts:44–66` (Hafen/Berg) | schon kurz, aber ohne Bild: „Eine Möwe klaut Ben 3 Münzen!“, „Nebel! Ben: nächster Wurf nur 1–3.“, „Steinschlag! Ben 2 Felder zurück.“, „Nebelhorn! Alle anderen 1 Feld zurück.“ … | ✏ einheitlich Emoji vorn: „🐦 Möwe! Ben −3“, „🌫️ Nebel! Ben: 1–3“, „🪨 Steinschlag! Ben −2 Felder“, „📯 Nebelhorn! Alle anderen −1“ … | gleiche Form wie oben |

Bleibt (nötig): 📊 Wirkung als Zahl (+5/−4/−1 Feld), weil man sie nur hier sieht.

### TV · Karten, Banner, Roulette, Blitz, Bonus (`BoardScene.ts`, `boardShow.ts`) · 3/5 → 2/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `client/host/BoardScene.ts:1104` | „Schaut auf eure Handys!“ (Ansage-Karte) | ✂ weg | Regelkarte folgt |
| `BoardScene.ts:1104` | „Handicap: Team Gelb startet mit 2 Toren Vorsprung“ | ✏ „⚖️ 🟡 +2“ | Symbol + Zahl |
| `BoardScene.ts:1086` | „~ FINALE · Sieger +2 Cocktails ~“ | ✏ „~ FINALE · 🏆 +2 🍹 ~“ | Symbol |
| `BoardScene.ts:1094,1097` | „à la …“ + Tagline auf der Ansage-Karte | ✂ nach dem Roulette (dann zum 3. Mal); sonst ok | doppelt |
| `BoardScene.ts:1102` | „⚡ Kurzform: Kleinere Insel, 1 Waschbär, 60 LP, Hochwasser ab 1:30“ | ✏ „⚡ Kleine Insel · 1 🦝“ | neue `KURZFORM`-Texte |
| `BoardScene.ts:921` | Banner „ENDSPURT!“/„LETZTE RUNDE!“ + Unterzeile „Alle Felder zählen doppelt“ | ✏ Unterzeile „🪙 ×2“ | Sprecher sagt es |
| `BoardScene.ts:1064` | Banner „2 GEGEN 2!“ + „Rot gegen Blau – nach Feldfarbe“ | ✏ „🟡 vs 🔵“ | Teams heißen Gelb/Blau |
| `BoardScene.ts:1228` | „Rote Felder = Team Gelb · blaue Felder = Team Blau“ | ✂ weg | Ringe + GELB/BLAU über den Köpfen |
| `BoardScene.ts:1228` | „⏱ Zeit wird knapp – nur noch kurze Spiele“ | ✏ „⏱ knapp → nur kurze“ | Stichpunkt |
| `BoardScene.ts:1212–1213` | Roulette-Karte „≈ 2 min · quer“ / „· hochkant“ | ✏ „≈ 2′“ | Haltung erst beim Spiel |
| `BoardScene.ts:1263` | „Stimmt am Handy ab!  ·  3/5  ·  ⏳ Anna  ·  📵 Ben (zählt nicht)“ | ✏ „📱 3/5 · ⏳ Anna · 📵 Ben“ | Symbol + Zahl |
| `BoardScene.ts:1277` | „Gleichstand – das Los entscheidet …“ / „Keine Stimmen – das Los entscheidet …“ | ✏ „🎲 Los entscheidet …“ | kürzer |
| `BoardScene.ts:710` | „🛒 KIOSK · Anna wählt am Handy“ | ✏ „🛒 KIOSK · Anna“ | klar ohne Zusatz |
| `BoardScene.ts:885` | „~ Duell um 10 Münzen ~“ | ✏ „~ Duell · 10 🪙 ~“ | Symbol |
| `BoardScene.ts:907` | „Beide wählen geheim am Handy“ | ✂ weg | ✓ auf den Karten zeigen den Stand |
| `BoardScene.ts:1334` | Bonus-Banner-Unterzeile „Wer bekommt die Extra-Cocktails?“ | ✏ „+1 🍹 je Preis“ | Zahl |
| `BoardScene.ts:1370` | Bonus-Beschreibung („Meiste Münzen aus Minispielen“, „Am öftesten auf Rot gelandet“, „Die meisten Felder gelaufen“) | ✂ weg: Titel mit Symbol + Wert erklären sich („⭐ Minispiel-Star · 34 🪙“, „🟥 Pechvogel · 5 rote Felder“, „👣 Wanderer · 41 Felder“) | doppelt zum Wert |
| `BoardScene.ts:1391` | „7 Felder – Gleichstand mit Ben, der Rückstand bekommt ihn“ | ✏ „7 Felder · = Ben → Hinterer gewinnt“ | Stichpunkt |
| `client/host/boardShow.ts:109` | „Stoppe blind bei genau 5,00 s!  ·  um 1 🍹 (sonst 8 Münzen)“ | ✏ „… · 🏆 1 🍹 / 8 🪙“ | Symbol |
| `boardShow.ts:239` | „BEREIT am Handy! 3/5  ·  ⏳ Anna“ | ✏ „📱 ✓ 3/5 · ⏳ Anna“ | Symbol + Zahl |
| `boardShow.ts:348,351` | „Niemand hat getroffen.“ / „Ohne Wertung: Anna, Ben“ | ✏ „–“ / „✗ Anna, Ben“ | Symbol |
| `boardShow.ts:376` | „~ Zwischenstand nach Runde 1/3 ~“ | ✏ „~ 📊 Runde 1/3 ~“ | kürzer |
| `BoardScene.ts:257` | „Würfeln 3/5 · ⏳Anna“ | ✏ „🎲 3/5 · ⏳Anna“ | Symbol |

Bleibt (nötig): Spieltitel groß auf Roulette- und Ansage-Karte, 📊 Tafel/Podest/Rangliste mit Zahlen, Duell-Karte „TEILEN oder KLAUEN?“, schwebende Zahlen und Items („ÜBERHOLT +2“, „🛡️ ABGEPRALLT!“, „🚕 TAXI!“), Uhr-Karte „⏱ 12′ · von 45′/knapp!“, Wegweiser „Abkürzung“ (`client/art/boards.ts:118`, gehört zur Kulisse).

### Geteilte Texte (`shared/games.ts`, `shared/boards.ts`, Bonus-Preise) · 3/5 → 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `shared/games.ts:586–593` `ITEM_INFO.desc` | „Würfelt nur 1–3 – zum genauen Zielen“, „Hält Rot, Pech oder Windstoß einmal ab“, „Nächster Wurf mit zwei Würfeln“, „Pustet alle anderen 1–3 Felder zurück“, „Tausch den Platz mit jemandem – dann würfeln“, „Fährt dich statt zu würfeln direkt zur Bar“, „Dein nächster Cocktail zählt doppelt“, „Klaut dem Führenden einen Cocktail (sonst +10)“ | ✏ „🎲 nur 1–3“, „Blockt 1× 🟥/Pech/💨“, „🎲🎲 2 Würfel“, „Alle anderen −1–3“, „Platz tauschen“, „Direkt zur 🍹“, „Nächster 🍹 ×2“, „1 🍹 vom Ersten“ | Stichpunkt, ≤ 4 Wörter |
| `shared/games.ts:509–520` `KURZFORM.desc` | „90 Sekunden – die Höhe zählt“, „Kleinere Insel, 1 Waschbär, 60 LP, Hochwasser ab 1:30“, „60 Sekunden packen“, „3 Löcher“, „Blitz-Spiel: 1 Durchgang“, „Halbe Strecke, 90 Sekunden“ | ✏ „90 s“, „Kleine Insel · 1 🦝“, „60 s“, „3 Löcher“, „1 Durchgang“, „½ Strecke · 90 s“ | erscheint an 5 Stellen |
| `shared/games.ts:466–468` `BLITZ_SPIELE.goal` | „Tippe so schnell du kannst!“, „Stoppe blind bei genau 5,00 s!“, „Warte auf JETZT! – zu früh = raus!“ | ✏ „Schnell tippen!“, „Blind bei 5,00 s stoppen!“, „Erst bei JETZT! tippen“ | einzige Regel, aber kürzer |
| `shared/boards.ts:366–384` `forkInfo` | „3 Felder kürzer · ein rotes Feld · keine Bar“ / „Ereignis · Duell · Blitz · zwei rote Felder“ | 🔣 „−3 · 🟥 · ✗🍹“ / „❓ ⚔️ ⚡ · 🟥🟥“ | Symbole wie die Feldsteine (`client/art/boards.ts:71–81`) |
| `shared/boards.ts:169,239,303` `teleport.desc` | „zur anderen Station – eine halbe Runde weiter“, „quer übers Hafenbecken zum anderen Anleger“, „zur anderen Station – Tal ↔ Gipfel“ | ✂ weg (nur noch „🍹 hier 6 · dort 2“) | Abstand zur Bar zählt |
| `shared/boards.ts:153,192,257,319` `desc` (Brett-Wahl) | „Landhaus-Garten mit Gartenbahn“, „Kaimauern, Kräne, Fähre übers Becken“, „Serpentinen, Klettersteig, Seilbahn“, „Jedes Mal ein anderes Brett“ | ✂ weg (Hinweis `lobby.ts:120`) | Vorschaubild + Name reichen |
| `server/board.ts:1529–1531` Bonus-Preise | Titel + Beschreibung | ✏ Titel „⭐ Minispiel-Star“, „🟥 Pechvogel“, „👣 Wanderer“; Beschreibung ✂ | Wert + Einheit erklären es |
| `shared/games.ts:24` `ORIENT_TEXT.any` | „📱 Halte das Handy, wie du magst“ | ✂ im Brett (fällt mit der Ansage weg) | sagt nichts |

### Moderator (`shared/moderator.ts`, `client/host/moderator.ts`) · 0/5 → 0/5

Bleibt (nötig): Die Sprüche sind **nur Ton** (`talk()` → `say()` → `speechSynthesis`, `client/host/speech.ts`). Kein Text am TV, nichts zu kürzen. Doppelt ist nur, dass die Server-Meldung in der Kopfzeile oft dasselbe sagt (siehe oben). Auch die übrigen `say()`-Zeilen in `BoardScene.ts` (840, 845, 859, 923, 932, 1065, 1176, 1316, 1336, 1353) sind nur Ton.

### Party-Einstellung in der Lobby (`client/controller/screens/lobby.ts`, Überschneidung mit dem Lobby-Bericht) · 3/5 → 1/5

| Wo | Jetzt | Vorschlag | Warum |
|---|---|---|---|
| `lobby.ts:49` | „🎉 Kurzparty · ca. 45 min“ + „3 Runden · kurze Spiele · Zeitbudget am TV“ | ✏ Unterzeile „3 Runden“ | Rest ist Erklärung |
| `lobby.ts:67–68` | „Rennen, raufen, zielen, stapeln: 23 Spiele – zu wenige, es wird mit anderen Spielen aufgefüllt.“ | ✏ „23 Spiele“ (bei zu wenigen: „⚠ 2 Spiele → aufgefüllt“) | Zahl reicht |
| `lobby.ts:106,114` | „Lange Spiele (Bowling, Mäxchen …): AUS“ + „Ohne „Lange Spiele“ laufen Wackelturm, Waschbär-Bande, Kofferpacken, Minigolf und Sektkorken auf dem Brett als Kurzform.“ | ✏ „Lange Spiele: AUS“; Hinweis ✂ (oder „AUS = ⚡ Kurzformen“) | 110 Zeichen Erklärung |
| `lobby.ts:120` | Brett-Beschreibung unter den Brett-Karten | ✂ weg | Vorschaubild |

## Top 10 dieses Bereichs (größte Wirkung für Marlon, absteigend)

1. **Server-Meldungen auf „Symbol Name Zahl“, ≤ 30 Zeichen, nichts anhängen** (`server/board.ts` `say()`, ~40 Texte). Sie laufen pausenlos in der TV-Kopfzeile und am Zuschauer-Handy, sind bis zu ~125 Zeichen lang und doppeln Sprecher, Sprechblase und schwebende Zahlen.
2. **Zuschauer-Handy ohne Server-Meldung**, nur eine Zeile „🏃 Anna · 4“ / „⏳ Anna 🍹?“ (`board.ts:373–389`).
3. **Ansage vor dem Minispiel am Handy auf Icon + Titel kürzen** (`board.ts:45`): Tagline, „à la“, Haltung und „Gleich geht's los:“ fallen weg, die Regelkarte kommt Sekunden später. Am TV „Schaut auf eure Handys!“ streichen.
4. **Duell: Auszahlungs-Absatz → 3-Zeilen-Symboltabelle** (🤝🤝 +5 · 😈🤝 +10 · 😈😈 −3), Warte-Sätze weg, Ergebnis „😈 Anna +10“ statt Satz (Handy, TV-Karte, Kopfzeile).
5. **Würfel-Screen und Item-Karte**: „Alle warten auf dich – würfle, wenn du so weit bist.“ weg, Item ohne Beschreibung, Knöpfe mit einem Wort („🚕 LOS!“, „💍 Tauschen“).
6. **Roulette am Handy: 2 statt 5 Zeilen je Vorschlag**, Fuß „👆 Abstimmen!“ / „⏳ Anna, Ben“, keine Haltung, keine Unterzeile.
7. **Entscheidungen (Bar/Kiosk/Bahn/Gabelung)**: Erklärsätze und „Lass dir Zeit – alle warten auf dich.“ weg; Gabelung mit Feld-Symbolen „−3 · 🟥 · ✗🍹“ / „🍹 hier! · ❓ ⚔️ ⚡ · 🟥🟥“.
8. **Begrüßung → Ziel statt Zeitplan**: „🎉 Gartenfest · 🍹 Meiste Cocktails gewinnt!“. Heute steht nirgends, wie man gewinnt.
9. **`KURZFORM`- und `ITEM_INFO`-Texte auf 2–4 Wörter**: jeder davon erscheint an mehreren Stellen (Roulette TV + Handy, Ansage TV + Handy, Kopfzeile, Kiosk, Würfel-Screen).
10. **Ereignis-Texte auf „Emoji Stichwort! Name ±Zahl“** (`server/brettEvents.ts`), dazu Bonus am Handy nur mit eigenem Preis und Bonus-Beschreibungen am TV weg.

## Risiken / offene Fragen an Marlon (max. 5)

1. **Tests prüfen die Texte wörtlich.** `scripts/test-brett.ts` hält fest: Gartenfest-Ereignisse (Z. 202), „Willkommen…“ in der Begrüßung (Z. 189, 208), `forkInfo`-Texte (Z. 200), Gabelungsfrage und Teleport-Name in der Meldung (Z. 314, 329) und Item-Texte ≤ 50 Zeichen (Z. 351). „Gartenfest unverändert“ war Absicht. Frage an Marlon: Darf das Gartenfest neue Texte bekommen? Wenn ja, die Tests mit ändern.
2. **Das Brett erklärt sein Ziel nirgends**, und Marlon hat den Modus laut `docs/status.json` noch nicht gespielt (Stufe 0, Testabend offen). Beim Kürzen braucht es eine Ziel-Zeile (🍹 = Sieg, 🪙 → Bar), sonst wissen Neue nicht, wozu Bar und Cocktails gut sind.
3. **Der Sprecher ist abschaltbar** (Musikmenü). Dann ist die Kopfzeile die einzige Info am TV, deshalb die Meldungen kürzen statt streichen.
4. **Duell und Showdown brauchen ihre Einsätze** (Gefangenendilemma bzw. „Wen fordere ich?“). Nicht ersatzlos streichen, nur als Symboltabelle oder Formel zeigen.
5. **„Rot gegen Blau“ (Feldfarbe) gegen Teams Gelb/Blau verwirrt** (Banner, Roulette-Fuß, Kopfzeile). Vorschlag: nur 🟡/🔵 zeigen. Außerdem fehlt das 🪙-Emoji auf alten Androids; Fallback wäre „$“ wie heute im Handy-Kopf.
