# Lasttest: 12 Handys + Netz-Robustheit

**Stand: 30.11.2026** · automatisierter, lokaler Teil (Bots, Mess-Client und Server auf einem Rechner, über localhost).
Der Teil mit echten Handys im WLAN steht noch aus – Anleitung ganz unten, die Skripte sind dafür vorbereitet.

> **Update 30.11. nachmittags:** Netz-Tickets 2–5 sind umgesetzt ([Umsetzung der Netz-Tickets](#umsetzung-der-netz-tickets)).
> Bomben-Arena mit 12 Handys jetzt **25 statt 134 kB/s pro Handy, gesamt ≈ 3,5 statt 14,2 Mbit/s**; Smash 19 statt 151 kB/s,
> Süßigkeiten-Klau 24 statt 108, Wackel 27 statt 92, Waschbär-Bande 53 statt 142 (TV 82 statt 142). Die Werte unten bis
> „Tickets“ beschreiben den Stand **vor** der Umsetzung.
>
> **Update 30.11. abends:** Tickets 1 und 6 sind umgesetzt ([Ticket 1](#ticket-1--brett-nur-auf-dem-brett-), [Ticket 6](#ticket-6--flusskontrolle-nach-funklöchern-)).
> Party-Minispiele ohne Brett im Stand: Drachenboot mit 12 Handys **49 statt 199 kB/s pro Gerät** (Stand 2,1 statt 8,6 KB).
> Nach einem 10-s-WLAN-Loch kommen **27 statt 233 Stände (93 statt 524 KB)** in der ersten Sekunde, Bomben-Arena mit 12
> Spielern **35 statt 314 (23 statt 263 KB)** – das ist fast nur der normale Fluss. Offen ist nur noch Ticket 7.

## Kurzfazit

- **Der Server ist kein Engpass.** 12 Spieler in Bomben-Arena, Kart, Waschbär-Bande, Blitz-Chaos und Party, 8 in Smash und
  Wackel-Prügelei: **2–4 % eines CPU-Kerns** (Spitzen 7 %), 115–148 MB RAM, Event-Loop-Verzögerung p99 **1 ms** auf dem freien
  Rechner (≤ 15 ms, während der Rechner nebenbei zu über 90 % ausgelastet war).
- **Engpass ist das WLAN.** Jedes Handy bekommt den kompletten Zustand, den eigentlich nur der TV braucht:
  Bomben-Arena mit 12 Spielern = 31 Stände/s à Ø 4,6 KB = **139 kB/s pro Gerät, ≈ 14 Mbit/s für alle 13 Geräte**;
  Waschbär-Bande 17/s à 12,5 KB = **207 kB/s pro Gerät, ≈ 22 Mbit/s** – und dort wächst der Stand im Lauf des Spiels weiter.
  Handys senden dagegen nur 0,1–0,4 kB/s.
- **Vergleich mit dem Review** („Arena ≈ 6 KB/Snapshot bei 20 Hz“ = 120 kB/s pro Gerät): Der Snapshot ist kleiner geworden
  (Ø 4,6 KB, max 5,9 KB – `meta` geht seit dem Umbau nur noch bei Änderung raus, im ganzen Arena-Spiel 2-mal),
  dafür tickt die Arena jetzt mit 30 statt 20 Hz → pro Gerät **≈ 15 % mehr** als damals geschätzt.
- **Reconnect klappt in allen 8 Szenarien** (WLAN-Loch 2/10/60 s, WLAN am Handy aus, App-Wechsel, Bildschirm aus 30/90 s,
  Tab neu geladen): gleiche ID, Name, Farbe, Rolle, VIP, kein Doppel-Spieler, wieder im laufenden Spiel **≤ 3,4 s** nach
  Rückkehr des Netzes, der Stick steuert danach wieder die Figur. Einzige Beobachtung: Nach Lücken kommen alle aufgestauten
  Stände auf einmal (185 in der ersten Sekunde nach einem 10-s-Loch) – seit Ticket 6 nur noch ≤ 4 alte + der neueste.
- **25-min-Dauerlauf** (Arcade-Zufall, 8 Bots, 11 Spiele): kein Hänger, keine Fehler, kein Speicherleck erkennbar
  (RSS nach dem Anlauf flach bei ≈ 128 MB, Heap 44–52 MB ohne Trend).
- **Auffällig:** In der Party steckt das ganze Brett (≈ 5,5 KB) in jedem Minispiel-Stand – in Drachenboot 69 % der Bytes;
  die Waschbär-Bande schickt während der Wiederholung 41 KB Aufzeichnung in jedem Stand an jedes Handy. (Beides behoben:
  Tickets 1 und 2.)
- Größte Hebel (Tickets unten): Brett aus den Minispiel-Ständen, Waschbär-Bande entschlacken, Handys einen schlanken Stand
  schicken (−80…90 % Funkzeit) – 1–6 inzwischen umgesetzt, siehe Updates oben.

## Aufbau und Rechner-Last

| | |
|---|---|
| Rechner | 4 Kerne, 16 GB RAM, **geteilt** mit anderen Sessions: vor dem Start 95–97 % CPU belegt, Load 6–11 – alle Latenzwerte (Event-Loop, Ping) sind deshalb Obergrenzen; die CPU-Prozente des Servers sind davon unabhängig |
| Server | eigener Prozess (`npm run lasttest -- … --server --port=3560`): Prod-Build (`--prod`), `LAG_PROBE=2000` |
| Spieler | Bots aus `server/botclient.ts` (Stärke „normal“), WebSocket wie die Handys, alle im Messprozess; Smash und Wackel-Prügelei sind auf 8 Spieler begrenzt → mit 8 gemessen |
| TV | Mess-Client mit `host:hello` (bekam bis Ticket 3 dasselbe `state`/`meta` wie die Handys; seitdem misst ein Mess-Handy die Handy-Fassung) |
| Bytes | WebSocket-Nutzlast + Rahmenkopf, gemessen an den Engine.IO-Paketen jedes Geräts; ohne TCP/IP (im WLAN kommen ≈ 3–4 % dazu) |
| Ping | `time:ping` alle 250 ms vom TV-Client – der Server antwortet sofort, die Zeit ist also Event-Loop + Netz (+ Last des Messprozesses) |

## Ergebnisse pro Spiel

Nur die Spielphase (`mini`), ohne Lobby/Regelkarte/Ergebnis. „gesamt“ = 13 Geräte (12 Handys + TV) bzw. 9 bei 8 Spielern.

| Spiel | Sp. | Mess-zeit | Stände/s | `state` Ø / 95 % / max | `meta` im Spiel | ↓ pro Gerät | ↓ gesamt | ↑ pro Handy | Server-CPU (1 Kern) | RAM (RSS) | Event-Loop p99 / max | Ping p50 / p95 / max | Rechner belegt |
|---|---:|---:|---:|---|---|---:|---:|---:|---:|---:|---|---|---:|
| 💣 Bomben-Arena | 12 | 120 s | 30,9 | 4,6 / 5,3 / 5,9 KB | 2× à 5,5 KB | 139 kB/s | 14,8 Mbit/s | 0,2 kB/s | 3,3 % | 136 MB | 7 / 46 ms | 0,4 / 2,0 / 24 ms | 92 % |
| 💣 Bomben-Arena, Rechner frei | 12 | 90 s | 31,4 | 4,4 / 5,0 / 5,6 KB | – | 135 kB/s | 14,4 Mbit/s | 0,3 kB/s | 4,1 % | 115 MB | **1** / 12 ms | 0,6 / 1,0 / 3,5 ms | 5 % |
| 🥊 Smash-Arena | 8 | 112 s | 25,9 | 5,1 / 5,4 / 6,2 KB | 7× à 4,1 KB | 129 kB/s | 9,5 Mbit/s | 0,3 kB/s | 3,2 % | 114 MB | 3 / 33 ms | 0,4 / 2,3 / 30 ms | 92 % |
| 🏎️ Kart-Rennen | 12 | 116 s | 17,2 | 5,5 / 5,8 / 6,0 KB | 2× à 5,8 KB | 92 kB/s | 9,8 Mbit/s | 0,4 kB/s | 2,8 % | 120 MB | 3 / 18 ms | 0,4 / 1,6 / 6 ms | 85 % |
| 🦝 Waschbär-Bande | 12 | 120 s | 16,9 | 12,5 / 13,4 / 13,9 KB | 11× à 6,3 KB | 207 kB/s | 22,1 Mbit/s | 0,0 kB/s | 2,2 % | 123 MB | 10 / 57 ms | 0,4 / 2,7 / 13 ms | 97 % |
| 🦝 Waschbär-Bande, 3 Partien | 12 | 352 s | 13,9 | 12,9 / 14,0 / **55,5** KB | 28× à 6,2 KB | 176 kB/s | 18,7 Mbit/s | 0,0 kB/s | 2,0 % | 132 MB | 3 / 49 ms | 0,6 / 2,1 / 30 ms | 62 % |
| 🤸 Wackel-Prügelei | 8 | 120 s | 25,1 | 3,7 / 4,1 / 4,2 KB | – | 91 kB/s | 6,7 Mbit/s | 0,2 kB/s | 3,4 % | 133 MB | 14 / 76 ms | 0,4 / 3,4 / 25 ms | 97 % |
| ⚡ Blitz-Chaos | 12 | 120 s | 1,8 | 3,2 / 3,9 / 4,1 KB | – | 6 kB/s | 0,6 Mbit/s | 0,1 kB/s | 0,6 % | 135 MB | 6 / 30 ms | 0,5 / 2,5 / 8 ms | 92 % |
| 🎲 Party: Brett | 12 | 178 s | 1,2 | 5,1 / 5,7 / 7,8 KB | 2× à 5,6 KB | 6 kB/s | 0,6 Mbit/s | 0,0 kB/s | 0,5 % | 135 MB | 6 / 46 ms | 0,5 / 2,5 / 22 ms | 91 % |
| 🎲 Party: Flunkyball | 12 | 84 s | 5,2 | 8,2 / 8,3 / 8,3 KB | 1× | 42 kB/s | 4,5 Mbit/s | 0,0 kB/s | 1,0 % | 135 MB | 15 / 81 ms | 0,4 / 2,6 / 40 ms | 98 % |
| 🎲 Party (Action): Süßigkeiten-Klau | 12 | 180 s | 19,6 | 10,8 / 11,3 / 11,8 KB | – | 206 kB/s | 22,0 Mbit/s | 0,3 kB/s | 3,1 % | 138 MB | **1** / 22 ms | 0,5 / 1,0 / 22 ms | 17 % |
| 🎲 Party (Action): Drachenboot | 12 | 72 s | 23,3 | 8,2 / 8,3 / 8,3 KB | 1× | 187 kB/s | 19,9 Mbit/s | 0,1 kB/s | 2,7 % | 138 MB | **1** / 12 ms | 0,6 / 0,8 / 3 ms | 5 % |

- `private` kam in keinem dieser Spiele vor (nur auf dem Brett: 46 Byte bei Änderung). In Verräter in der Villa (Reconnect-Test)
  geht `private` mit jeder Bewegung raus – dort ist es mit ≈ 0,3 KB aber klein.
- Kart: zweiter Mess-Lauf. Im ersten (86 s, gleiche Werte) hing die Lobby 20 s, weil im Lasttest ein beliebiger Bot VIP wurde
  und „Nochmal“ ausblieb – im Skript behoben (Leader tritt zuerst bei), kein Fehler im Spiel.
- Event-Loop/Ping auf dem **ruhigen** Rechner (Party-Action, 5–17 % belegt): p99 **1 ms** bei 12 Spielern und 20–23 Ständen/s.
  Die höheren Werte der anderen Zeilen kommen von der Fremdlast (85–98 %), nicht vom Spiel.
- `/proc` und `LAG_PROBE` zeigen dieselbe Server-CPU (± 0,3 Prozentpunkte). „gesamt“ = Bytes × 8 für alle Geräte (kB = 1024 B).

Volle Tabelle mit allen Phasen (Lobby, Ergebnis, Brett …), Client-Event-Loop und Rechner-Auslastung: siehe
[Rohdaten](#rohdaten).

### Auffälligkeiten

1. **Party: das Brett steckt in jedem Minispiel-Stand.** `live()` schickt `board` (≈ 5,2–5,6 KB bei 12 Spielern) auch in der
   Phase `mini` mit – in Drachenboot sind das **69 % jedes Stands**, in Süßigkeiten-Klau 48 %. Bei 23 Ständen/s macht allein das
   Brett ≈ 130 kB/s pro Gerät bzw. ≈ 14 Mbit/s für 13 Geräte aus. Gelesen wird `board` nur auf dem Brett, im Ergebnis und von den
   Bots (siehe Ticket 1).
2. **Waschbär-Bande: Wiederholung im Stand.** Während „Schuss des Abends“ (`sub: 'replay'`, bis ≈ 10 s) steckt die komplette
   Aufzeichnung `best` (**41 KB**) in jedem Stand – bis 55 KB pro Stand an jedes Handy, obwohl nur der TV sie einmal braucht.
   Außerdem sind `ammo` (alle Waffen aller Spieler, 2,6 KB), `fx` (letzte 40 Effekte, 2,3 KB) und `ops` (alle Krater seit
   Spielbeginn, wächst mit jeder Explosion – 2,3 KB nach 2 min, bis 3 KB in unseren 2–3-min-Partien; in langen Partien mehr)
   dauernd dabei.
3. **Smash und Wackel-Prügelei** bleiben trotz 30-Hz-Takt unter 6,2 KB; `fighters`/`players` sind der Hauptteil, danach `fx`.
4. **Blitz-Chaos und Brett** sind praktisch kostenlos (≤ 6 kB/s pro Gerät).
5. **`meta`** kommt während der Spiele 0–28-mal (Ergebnis-Tabellen, Profile, Titel des Abends) mit je 4–6 KB – vernachlässigbar
   (< 1 kB/s). Der Großteil sind `session` (Leaderboard des Abends, 2,1–3,2 KB) und `players` (2,1 KB).
6. **Server-RAM** blieb über alle Läufe bei 115–148 MB, keine Fehler im Server-Log, keine Hänger in den Spielen.

## Was macht die Stände so groß?

Aufschlüsselung des jeweils größten `state` (Bytes je Feld, JSON):

| Spiel | größter Stand | davon (Bytes) |
|---|---:|---|
| Bomben-Arena (12) | 5 925 B | `players` 1 734 · `emotes` 1 038 · `spectator` 1 036 · `inGame` 469 · `flames` 354 · `grid` 327 · `bombs` 277 |
| Smash-Arena (8) | 6 164 B | `fighters` 2 259 · `fx` 1 481 · `emotes` 662 · `spectator` 568 · `projectiles` 320 · `inGame` 313 |
| Kart-Rennen (12) | 5 961 B | `karts` 3 352 · `events` 624 · `finishOrder` 469 · `inGame` 469 · `boxes` 342 · `panes` 157 |
| Waschbär-Bande (12), Wiederholung | 55 450 B | **`best` 41 344** · `ops` 2 959 · `ammo` 2 569 · `fx` 2 302 · `hogs` 1 764 · `squads` 653 · `weapons` 589 |
| Waschbär-Bande (12), normal | 13 861 B | `ammo` 2 569 · `fx` 2 318 · `ops` 2 278 · `hogs` 1 743 · `squads` 653 · `weapons` 593 · `damage` 505 · `fuse` 493 |
| Wackel-Prügelei (8) | 4 176 B | `players` 2 072 · `fx` 1 200 · `inGame` 313 |
| Blitz-Chaos (12) | 4 092 B | `players` 1 381 · `spectator` 802 · `emotes` 748 · `inGame` 469 |
| Party: Drachenboot (12) | 8 330 B | **`board` 5 627** · `players` 1 185 · `inGame` 469 · `beats` 289 |
| Party: Süßigkeiten-Klau (12) | 11 832 B | **`board` 5 214** · `thieves` 1 510 · `candy` 1 299 · `events` 1 128 · `stats` 943 · `points` 499 · `inGame` 469 |

(Spiel-Felder liegen unter `mini.state`, `board`/`inGame`/`emotes` direkt im Stand.) Beispiel Bomben-Arena: Der Handy-Screen liest
davon nur `sub`, `round`, `winRounds`, `floodActive`, `roundWinner` und den eigenen Spieler – keine 300 Byte von 4,6 KB.

**Muster über alle Spiele:**

1. **Handys bekommen die TV-Welt.** Positionen, Effekte, Karte, Projektile – das rendert nur der TV. Die Handy-Screens der
   Echtzeit-Spiele lesen daraus nur wenige Felder (Timer, eigene Lebenspunkte, Phase). Das ist mit Abstand der größte Posten.
2. **Effekt-Listen (`fx`) als Ringpuffer:** Smash (16 Einträge, 1,5 KB), Wackel (14, 1,2 KB), Igel (40, 2,3 KB) schicken die
   letzten N Effekte in *jedem* Stand mit, auch wenn sie längst vorbei sind. Die Szenen erkennen neue Effekte ohnehin an `seq`.
3. **Spieler-IDs sind UUIDs (36 Zeichen).** Jede Map pro Spieler und jede ID-Liste kostet bei 12 Spielern ≈ 470 Byte nur für
   die Schlüssel – `inGame` allein ist 469 Byte und ändert sich während eines Spiels nie.
4. **Wetten/Emotes:** `spectator` (Wettbuch, bis 1 KB) und `emotes` (bis 1 KB) stecken in jedem Stand, ändern sich aber selten.

## Reconnect-Szenarien

`npm run lasttest:reconnect` – ein „Handy“ (Chromium in iPhone-13-Größe, quer gehalten, Playwright) spielt
**Verräter in der Villa** mit 5 Bots (Rolle + Punkte + Echtzeit-Stick). Zwischen Handy und Server sitzt ein kleiner TCP-Proxy
im Skript; `page.context().setOffline()` trennt WebSockets nicht zuverlässig, der Proxy schon.

- **WLAN-Loch:** Proxy hält beide Richtungen an, neue Verbindungen hängen – danach geht es weiter wie TCP nach einem Funkloch.
- **WLAN am Handy aus/an:** Handy-Seite sofort hart getrennt (RST), die Server-Seite bleibt stumm offen (der Server merkt
  nichts), neue Verbindungen werden 10 s abgewiesen.
- **App-Wechsel / Bildschirm aus:** Seite unsichtbar (`visibilitychange`) und eingefroren (angehaltener JavaScript-Debugger
  wie iOS/Android im Hintergrund – `Page.setWebLifecycleState` wirkt headless nicht), bei „Bildschirm aus“ zusätzlich WLAN-Loch.
- **Tab neu:** Seite verlassen, 10 s später neu geöffnet (Safari verwirft Tabs) – Wiedererkennung über `localStorage`.

Pro Szenario startet ein frisches Spiel; danach wird geprüft (Server-Sicht über einen TV-Client, Handy-Sicht über den
mitgeschnittenen WebSocket): gleiche Spieler-ID, Name/Farbe, kein Doppel-Spieler, wieder in `inGame`, Rolle (gleiche Runde),
Punkte (Runde/Abend, nichts verloren), VIP, bekommt das Handy wieder jeden Stand wie der TV, und bewegt der Stick die Figur.

Letzter Lauf (14:18, Rechner frei, alle 8 ✅; zwei frühere Läufe ebenso, bis auf zu streng formulierte Prüfungen im Skript):

| Szenario | Server merkt Trennung | wieder im Spiel nach | Stände in der 1. s danach (Handy/TV) | neue Verbindung | ID | Name/Farbe | kein Doppel | im Spiel | Rolle | Punkte | VIP | Stand fließt (Handy/TV in 2 s) | Stick | |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| WLAN-Loch 2 s | nein | 0,1 s | 52/22 | nein | ok | ok | ok | ok | ok | ok | ok | 42/42 | ok | ✅ |
| WLAN-Loch 10 s | nein | 0,0 s | **185/22** | nein | ok | ok | ok | ok | ok | ok | ok | 40/40 | ok | ✅ |
| WLAN-Loch 60 s | nach 16,8 s | 3,3 s | 0/0 | ja | ok | ok | ok | Spiel inzwischen vorbei | – | ok (+6 im Abend) | ok | 17/17 | – | ✅ |
| WLAN am Handy aus/an 10 s | nein | 2,6 s | 0/22 | ja | ok | ok | ok | ok | ok | ok (Runde vorbei, 0→3) | ok | 0/0 | – | ✅ |
| App-Wechsel 15 s (versteckt + eingefroren, Netz bleibt) | nein | 0,0 s | **166/0** | nein | ok | ok | ok | ok | ok | ok (Runde vorbei, 0→3) | ok | 0/0 | – | ✅ |
| Bildschirm aus 30 s (+ Netz weg) | nach 19,3 s | 1,3 s | 0/20 | ja | ok | ok | ok | ok | ok | ok | ok | 40/40 | ok | ✅ |
| Bildschirm aus 90 s (> VIP-Frist 60 s) | nach 16,8 s | 1,3 s | 0/20 | ja | ok | ok | ok | ok | neue Runde | ok | ok | 40/40 | ok | ✅ |
| Tab verworfen, 10 s später neu geöffnet | nach 0,1 s | 0,0 s | 2/1 | ja | ok | ok | ok | ok | ok | ok (Runde vorbei, 0→4) | ok | 0/0 | – | ✅ |

„–“ beim Stick: Runde inzwischen vorbei (nichts zu steuern). „0/0“: ruhige Phase (Rundenende), der Server sendet nur bei Änderung.

- **Server merkt Trennung:** bei stummen Löchern nach 16–20 s (Heartbeat `pingInterval` 10 s + `pingTimeout` 12 s);
  kürzere Löcher überbrückt TCP, der Server merkt gar nichts. Ab der Trennung greift die Gnadenfrist (3 s) – erst dann
  erfährt das Spiel davon.
- **Zurück:** 0,1–3,4 s nach Rückkehr des Netzes; danach steuert der Stick wieder (wo die Runde noch lief).
- **VIP:** Auch nach 90 s Bildschirm aus (länger als die VIP-Frist von 60 s) ist das Handy danach wieder VIP – der Gastgeber
  bekommt die Krone zurück.
- „Runde vorbei“: Mit Bots enden Verräter-Runden oft schon nach 15–60 s; dann gibt es neue Punkte und eine neue Rolle,
  der Stick-Test entfällt. Kein Fall hat Punkte verloren.
- **Stau nach Lücken:** Nach einem 10-s-Loch liefert TCP alle aufgestauten Stände auf einmal – **185 Stände in der ersten
  Sekunde** statt 22 (Verräter in der Villa, ≈ 20/s). Nach einem App-Wechsel arbeitet die aufgetaute Seite 166 liegengebliebene
  Stände ab. Am Laptop-Chromium dauert das Sekundenbruchteile; auf schwachen Handys kann es kurz ruckeln (Ticket 6).
  Sonst wurde **kein Fehler** gefunden. **Seit Ticket 6** (Flusskontrolle): 27 statt 233 Stände nach 10 s Loch, nach dem
  App-Wechsel 20 statt 117 (nur die ≤ 4, die vor dem Einfrieren unterwegs waren, + der normale Fluss) – Tabelle in
  [Ticket 6](#ticket-6--flusskontrolle-nach-funklöchern-).

## Dauerlauf (25 min, Arcade-Zufall, 8 Bots)

`npm run lasttest -- 8 --dauerlauf=25 --server --port=3560` – Rechner diesmal fast frei (vorher 4 % belegt, im Lauf 2–90 %).
11 Spiele nacheinander: Smash 50 s, Spion unter Gästen 276 s, Minigolf 144 s, Versteckspiel 357 s, Kopfball-Duell 79 s,
U-Boot-Jagd 50 s, Spion 255 s, Wackelturm 45 s, SUP-Rennen 34 s, Blitz-Chaos 134 s, Lügen-Lexikon (lief bei Ende noch).

| Minute | 0 | 1 | 5 | 10 | 15 | 19 | 21 | 25 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| RSS (MB) | 139 | 114 | 122 | 124 | 126 | 128 | 128 | 129 |
| Heap (MB) | 52 | 45 | 45 | 49 | 52 | 47 | 49 | 50 |
| Spiel | Lobby | Spion | Spion | Verstecken | Kopfball | Spion | Wackelturm | Lexikon |

- **Kein Leck erkennbar:** RSS +14 MB in den ersten 19 Minuten, während immer neue Spiele zum ersten Mal liefen (neuer Code wird
  übersetzt, Puffer wachsen einmal), danach flach. Der Heap schwankt mit der Müllabfuhr zwischen 44 und 52 MB ohne Trend
  (Minimum pro Minute: 45,5 → 49,2 MB). Die Trend-Rechnung (23,7 MB/h RSS) überschätzt bei 25 min wegen des Anlaufs – der
  2-Stunden-Lauf (`--dauerlauf=120`) sollte flach bleiben, sonst ist das ein Ticket.
- **Server-CPU** Ø 2,2 % eines Kerns, höchstens 7,2 % (10-s-Fenster); **Event-Loop** p99 ≤ 5 ms in jedem 2-s-Fenster.
- **Keine Hänger** (Wächter: Spiel > 15 min, Regelkarte/Ergebnis > 30 s, Lobby > 20 s ohne Start), keine Fehler im Server-Log,
  keine Eingriffe nötig. Private Infos laufen mit: Spion 4,8/s à 0,2 KB, Versteckspiel 7/s à 0,3 KB, U-Boot 11,5/s à 0,5 KB
  (bis 1,2 KB Sonar-Kontakte) pro Handy.
- Kurve als CSV: `data/lasttest/dauerlauf-*.csv` (alle 10 s: RSS, CPU, Heap, Event-Loop, Phase, Spiel, Verbundene, Rechner-Last).

## Tickets

Vorschläge mit Messwerten, sortiert nach Nutzen pro Aufwand. Umgesetzt (✅) siehe [Umsetzung der Netz-Tickets](#umsetzung-der-netz-tickets).

| # | Ticket | Aufwand | Effekt (12 Spieler) |
|---|---|---|---|
| 1 ✅ | **Party: `board` nicht in Minispiel-Ständen.** `live()` schickt `board` nur in den Phasen `board`/`results` (bzw. separat bei Änderung). Vorher prüfen: `BoardScene` liest `getState()?.board` auch in verzögerten Callbacks (≈ Zeilen 671/779) – dort mit `null` rechnen; mit dem Spielbrett-Helfer abstimmen. | S | −5,2…5,6 KB pro Stand in jedem Party-Minispiel; Drachenboot −69 % (≈ −130 kB/s pro Gerät) |
| 2 ✅ | **Waschbär-Bande schlanker:** `best` (41 KB) nur im ersten Stand der Phase `replay` bzw. als eigenes Ereignis an `hosts`; `ops` nur neue Einträge + Zähler (Neuabgleich wie bei Montagsmaler mit `need`); `ammo`/`weapons`/`fuse` nur bei Änderung oder nur für den aktiven Spieler; `fx` nur die der letzten ≈ 1 s. | S–M | Stand 12,5 → ≈ 5 KB, Spitzen 55 → ≈ 6 KB |
| 3 ✅ | **Handys bekommen einen schlanken Stand.** Der Raum schickt `state` an die TV-Räume (`hosts`) komplett, an `players` eine Handy-Fassung: optional `MiniGame.phoneSnapshot()` (Standard = wie bisher), z. B. Arena nur `sub/round/winRounds/floodActive/roundWinner/endsIn` + den eigenen Spieler. Zwei Broadcasts pro Flush statt einer – kostet kaum CPU. Spiel für Spiel umstellbar, Echtzeit-Spiele zuerst (Arena, Igel, Süßigkeiten-Klau, Smash, Kart, Wackel). Zuschauer-Leiste (`spectator`) mitdenken. | M (pro Spiel S) | Funkzeit der Handys −80…90 %: Arena 139 → ≈ 15 kB/s pro Handy, gesamt 14,8 → ≈ 2,6 Mbit/s |
| 4 ✅ | **Effekt-Ringpuffer kürzen:** Smash/Wackel/Igel schicken die letzten 14–40 `fx` immer mit; nur Effekte der letzten ≈ 1 s senden (die Szenen erkennen neue an `seq`). | S je Spiel | −1,2…2,3 KB pro Stand |
| 5 ✅ | **`inGame` in `meta`** (ändert sich nur beim Spielstart) – die Clients setzen `meta` + `state` ohnehin zusammen. Achtung: `scripts/test-onboarding.ts` und `lasttest-reconnect.ts` lesen `live.inGame`. Dasselbe für `spectator.bets/bonus` prüfen. | S | −0,3…0,5 KB pro Stand (Arena −14 kB/s pro Gerät) |
| 6 ✅ | **Veraltete Stände nach einem WLAN-Loch verwerfen:** Stände sind Vollbilder – ein Handy, das 10 s hing, braucht nur den letzten (gemessen: 185 Stände in der ersten Sekunde danach). Z. B. pro Socket „erst senden, wenn der vorige raus ist“ (oder `volatile`), mit Nachschub-Timer, damit der letzte Stand einer ruhigen Phase nie verloren geht. Am Handy zusätzlich `render()` pro Animationsframe bündeln. | M | kein Schwall (Arena: ≈ 1,4 MB nach 10 s Loch) nach Funklöchern |
| 7 | **Kurze Spieler-IDs im Netzformat** (Index statt UUID in Maps/Listen) | L | −10…20 % in spielerlastigen Ständen |

**Kein Hänger, kein Absturz, kein Speicherleck gefunden** – deshalb keine Fehler-Tickets und keine Änderung am Spiel-Code.
Am Lasttest selbst behoben: Bots treten gestaffelt bei (Leader zuerst), sonst wird ein beliebiger Bot VIP und „Nochmal“ bleibt aus.

## Umsetzung der Netz-Tickets

30.11. nachmittags, Tickets 2 → 4 → 5 → 3; abends 1 und 6 (eigene Abschnitte unten, eigene Messläufe auf Port 3564). Gemessen wie oben mit `npm run lasttest`,
12 Bots (Smash/Wackel 8), je 90 s, eigener Server (`--server --port=3562`, Prod-Server), Rechner geteilt (3–90 % belegt –
betrifft Latenz und CPU-Werte, nicht die Bytes; Server-CPU blieb bei 2,5–4,5 % eines Kerns, RSS 112–152 MB).
„vorher“ = frischer Lauf um 14:33 mit dem Stand vor den Tickets (gleiche Dauer; weicht leicht von der Tabelle oben ab,
weil jede Partie anders läuft). Bytes sind vom Rechner unabhängig.

| Spiel | Ticket | `state` Ø / 95 % / max vorher | nachher | ↓ pro Gerät vorher | nachher |
|---|---|---|---|---:|---:|
| 🦝 Waschbär-Bande (12) | 2 | 11 574 / 12 310 / 43 965 B | 5 838 / 7 061 / 34 439 B | 141,8 kB/s | 83,7 kB/s |
| 🥊 Smash-Arena (8) | 4 | 5 228 / 5 598 / 6 151 B | 4 046 / 4 688 / 5 142 B | 150,8 kB/s | 106,6 kB/s |
| 🤸 Wackel-Prügelei (8) | 4 | 3 666 / 4 092 / 4 142 B | 2 935 / 3 465 / 3 957 B | 91,6 kB/s | 74,0 kB/s |
| 💣 Bomben-Arena (12) | 5 | 4 370 / 4 913 / 5 267 B | 4 078 / 4 695 / 5 256 B | 133,7 kB/s | 125,0 kB/s |
| 🏎️ Kart-Rennen (12) | 5 | 5 483 / 5 863 / 5 911 B | 4 899 / 5 211 / 5 461 B | 94,5 kB/s | 76,8 kB/s |

**Nach Ticket 3 (alle Tickets zusammen)** – „Handy-state“ misst ein Mess-Handy (verbunden, nicht beigetreten), „↓ pro Handy“
= Mess-Handy + was ein Spieler nur für sich bekommt (`private`); der TV bekommt weiter den vollen Stand:

| Spiel | ↓ pro Handy vorher | **Handy-state Ø / 95 % nachher** | **↓ pro Handy nachher** | `private` je Handy | TV-state Ø nachher | ↓ TV nachher | alle Geräte vorher → nachher |
|---|---:|---|---:|---|---|---:|---|
| 💣 Bomben-Arena (12) | 133,6 kB/s | 838 / 1 107 B | **25,3 kB/s (−81 %)** | 0,1/s à 134 B | 4 110 B | 123,8 kB/s | 14,2 → 3,5 Mbit/s |
| 🥊 Smash-Arena (8) | 150,6 kB/s | 611 / 751 B | **18,7 kB/s (−88 %)** | 6,9/s à 208 B | 3 769 B | 105,2 kB/s | 11,1 → 2,1 Mbit/s |
| 🍬 Süßigkeiten-Klau (12) | 108,3 kB/s | 1 137 / 1 158 B | **23,9 kB/s (−78 %)** | 15,3/s à 183 B | 4 874 B | 90,9 kB/s | 11,5 → 3,1 Mbit/s |
| 🤸 Wackel-Prügelei (8) | 91,4 kB/s | 1 025 / 1 059 B | **26,9 kB/s (−71 %)** | 7,3/s à 162 B | 2 596 B | 65,3 kB/s | 6,7 → 2,3 Mbit/s |
| 🦝 Waschbär-Bande (12) | 141,7 kB/s | 3 325 / 3 866 B | **53,2 kB/s (−62 %)** | 0,1/s à 253 B | 5 100 B | 81,5 kB/s | 15,1 → 5,9 Mbit/s |
| 🏎️ Kart-Rennen (12) | 94,4 kB/s | 4 667 / 4 906 B | **72,8 kB/s (−23 %)** | – | 4 918 B | 76,9 kB/s | 10,1 → 7,8 Mbit/s |

### Ticket 2 – Waschbär-Bande schlanker ✅

- **Krater (`ops`)**: im Stand nur die der letzten 1,5 s plus `opsFrom` (Index der ersten). Wer verbindet (Handy, TV, Bot,
  auch nach einem Funkloch), bekommt beim Verbinden einen Stand mit allen (`snapshot({ full: true })`, neu in
  `MiniGame`). Die Empfänger setzen die Liste in `restoreLive()` (`shared/netdelta.ts`) wieder zusammen – TV-Szene,
  Handy-Minikarte und Bots lesen `st.ops` unverändert als ganze Liste. Fehlt doch etwas (Lücke, z. B. künftig mit Ticket 6),
  fordert der Empfänger ein Schlüsselbild an (TV `host:mini` „sync“, Handy/Bot Eingabe `sync`), wie beim Montagsmaler.
- **„Schuss des Abends“ (`best`, 17–41 KB)**: nur in den Ständen der ersten 0,6 s der Phase `replay` (bzw. im Schlüsselbild);
  `restoreLive()` hält die Aufnahme am TV für die ganze Phase fest. Die Spitze bleibt deshalb einmal pro Partie
  (1–2 Stände mit ≈ 30–45 KB statt ≈ 10 s lang jeder Stand).
- **Munition, Zünder, eigene Waffe** (`ammo`/`fuse`/`weapons`, zusammen 3,7 KB bei 12 Spielern): nur noch fürs eigene
  Handy über `privateFor()` (`IgelPrivate`, geht nur bei Änderung raus, ≈ 250 B). Im Stand bleibt `weapons` nur für die
  Ziellinien am TV im Modus „Alle zielen“. Die Bots lesen ihre Munition jetzt ebenfalls aus `private`.
- **Effekte (`fx`)**: nur die der letzten Sekunde, mindestens der jüngste (`FxWindow`, `server/fxwindow.ts`, siehe Ticket 4).
- Ergebnis: Ø **−50 %**, 95 % −43 %; pro Gerät 142 → 84 kB/s. Der Rest ist vor allem `hogs` (1,8 KB), Teams/Squads/`out`/`damage`
  (UUID-Listen, zusammen ≈ 2 KB, siehe Ticket 7) – Ticket 3 nimmt den Handys davon noch einen Teil ab.
- Geprüft: `npm run test:netz` (Krater-Abgleich über 20 s mit Lücke und Neuabgleich, Aufnahme nur am Anfang, Munition nur
  privat), Bot-Partie mit 12 Bots bis zum Ergebnis, Playwright: TV zeigt die Wiederholung (Terrain vor dem Schuss, Kamera,
  Titel), Handy zeigt Munition aus `private`.

### Ticket 4 – Effekt-Listen kürzen ✅

- `FxWindow` (`server/fxwindow.ts`): Spiele stempeln jeden neuen Effekt, der Stand trägt nur die der letzten Sekunde –
  **mindestens aber den jüngsten**. So bleibt die größte `seq` in jedem Stand der Zähler „bis hier gesehen“; darauf setzen
  die Wiederholungen aus dem SnapBuffer auf (`SmashScene.onReplay`: alles bis zum Stand vor der Wiederholung gilt als
  gesehen, dann spielt `replayFx` die Effekte der durchlaufenen Stände – jeder Effekt steht ja ≈ 30 Stände lang drin, ab
  seinem Entstehen). Ein TV, der < 1 s hängt, verpasst nichts; ein später gestarteter TV spielt keine alten Effekte nach.
- Umgestellt: **Smash** (16er-Ring, 1,5 KB), **Wackel** (14er-Ring, 1,2 KB), **Waschbär-Bande** (40er-Ring, 2,3 KB, mit
  Ticket 2), **Minigolf** (16er-Ring). U-Boot hatte schon ein Zeitfenster; Parcours (8), Sumo-Wellen (8) und Kart-Ereignisse
  (5) sind klein, Sektkorken/Wasserpistole/Bogen führen ihre Listen als bleibende Spuren (nicht nur Effekte) – unverändert.
- Geprüft, wer `fx` liest: Szenen (nur neue `seq`), Smash-Wiederholung (s. o.), Wackel-Handy (`swept` beim Ausscheiden –
  steht im selben Stand), Bots (lesen keine `fx`). `npm run test:netz` simuliert 20 s Smash mit Salven: jeder Stand nur
  Effekte der letzten Sekunde, live jeder Effekt genau einmal, drei Wiederholungen spielen genau die Effekte ihres
  Zeitraums. `test:wackel` sammelt die Effekte jetzt wie ein TV über alle Stände (vorher las es nur den letzten Stand).
- Ergebnis: Smash Ø −23 % (5,2 → 4,0 KB), Wackel −20 % (3,7 → 2,9 KB). In Salven (viele Treffer in einer Sekunde)
  stehen weiter bis 16 Effekte im Stand – das sind die echten.

### Ticket 5 – `inGame` in `meta` ✅

- `inGame` steht jetzt in `GameMeta` (`Room.meta()`), nicht mehr in jedem Stand: −470 B pro Stand bei 12 Spielern (UUID-Liste),
  in jedem Spiel. Dafür geht `meta` beim Spielstart und -ende einmal mehr raus (≈ 6 KB, 1–3-mal pro Partie). Die Clients
  setzen `meta` + `state` ohnehin zu `GameState` zusammen – Handy (Zuschauer, Aufwärmrunde, Wetten), Bots
  (`spectatorbot.ts`) lesen unverändert `s.inGame`; nur `test-onboarding.ts` und `lasttest-reconnect.ts` lasen den reinen
  Stand und lesen jetzt `meta.inGame`.
- `meta` vor `state` im selben Takt, Handy rendert pro Animationsframe – kein Zwischenzustand sichtbar.
- **`spectator.bets/bonus` geprüft, nicht umgezogen:** beide gehören zur Spiel-Instanz (`BetBook`), sind meist leer bzw.
  0,1–0,5 KB und ändern sich in Schüben (jede Wette, jedes Rundenende). In `meta` würde jede Wette das ganze `meta` (≈ 6 KB)
  an alle schicken. Der eigentliche Posten darin sind die UUID-Schlüssel (`alive`, `bets`) – das löst Ticket 7.
- Ergebnis: Arena Ø −7 % (4,4 → 4,1 KB), Kart −11 % (5,5 → 4,9 KB; Kart schwankt je nach Strecke und Ereignissen etwas).

### Ticket 3 – Handys bekommen einen schlanken Stand ✅

- **Raum** (`Room.flush()`): zwei Sendungen pro Takt – voller Stand an `hosts` (TV) und `bots` (Bots rechnen mit Positionen,
  treten mit `bot: true` bei und landen dort), die Handy-Fassung an alle anderen Verbindungen, also auch an Handys, die noch
  beim Namen-Eingeben sind. Die Handy-Fassung lässt die Emotes weg (zeigt nur der TV) und nimmt fürs Minispiel
  `MiniGame.phoneSnapshot()` – Spiele ohne die Methode schicken wie bisher den vollen Stand. `private` geht jetzt **vor** dem
  Stand raus, damit ein Handy-Screen beides zusammen vorfindet. Beim Verbinden bekommt jede Verbindung erst die
  Handy-Fassung, TV-Seiten nach `host:hello` und Bots nach dem Beitritt sofort den vollen Stand.
- **Typen statt Hoffnung:** `PhoneMiniSnapshot` (shared/types.ts) beschreibt pro Spiel, was ans Handy geht; der Handy-Store
  ist `PhoneGameState`, die Screens sind auf diese Typen umgestellt. Liest ein Screen ein Feld, das nicht mitkommt, meckert
  `npm run typecheck` – so wurden alle Stellen gefunden (z. B. Wackel: `parts[0]` für die Brücken-Warnung, `fx` fürs
  „ABGERÄUMT!“; Süßigkeiten-Klau: alle Naschkatzen für „trägt am meisten“). Ungetypte Leser (Zuschauer-Leiste
  `readStand`, Countdown-Schlüssel `timerKey`) sind von Hand geprüft und in `npm run test:netz` abgedeckt.
- **Eigene Werte per `privateFor()`** (nur bei Änderung): Arena Leben/Siege/Power-ups, Smash der eigene Kämpfer (Prozente,
  Leben, Schild, Abklingzeit, Aufladen, Waffe …), Süßigkeiten-Klau Rolle + Beute/Sprint + Statistik, Wackel die eigene Puppe
  (Abklingzeit, Greifen, benommen, geduckt, `x` für die Brücken-Warnung, `swept`), Waschbär-Bande Waffe/Munition/Zünder.
  Dazu bei Arena und Smash die **eigene Wette und der eigene Wett-Bonus** (`SpectatorOwn`) – die Handy-Fassung der
  Zuschauer-Leiste kommt ohne die Wetten/Boni aller (`BetBook.phoneInfo()`, UUID-Paare, bis ≈ 1 KB am Rundenende);
  die Leiste liest die eigenen aus `private`, wenn sie im Stand fehlen (andere Spiele unverändert).
- **Pro Spiel:**
  - 💣 **Arena:** Phase, Uhr, Runde, Siege-Ziel, Endspurt, Rundensieger, Zuschauer-Leiste – kein Feld, keine Figuren, Bomben.
  - 🥊 **Smash:** Phase, Figurenwahl offen, Uhr, Sieger, Zuschauer-Leiste – keine Bühne, Kämpfer, Geschosse, Effekte.
  - 🍬 **Süßigkeiten-Klau:** Phase, Uhr, Runde, Fortschritt, Ergebnis, Punkte (Zuschauer-Leiste), Wächter-Positionen
    („Wächter in der Nähe!“) und die dickste Beute (`fat`, rechnet jetzt der Server – vorher das Handy aus allen Naschkatzen).
  - 🤸 **Wackel:** Phase, Uhr, Bühne, Böe/Brücke, Bühnenwahl (VIP), pro Spieler nur lebt/Siege (Zuschauer-Leiste,
    Endstand) – keine Puppen, Plattformen, Effekte.
  - 🦝 **Waschbär-Bande:** Die Handy-Minikarte zeigt Terrain, Waschbären, Kisten und Geschosse – das bleibt (gerundet, ohne
    IDs/Besitzer bei Geschossen); weg sind Effekte, Ziellinien, Schaden, Ausgeschiedene, Aufnahme, Schwerkraft/Wind-Faktor.
    Deshalb „nur“ −35 % beim Stand (Ticket 2 hatte schon −50 %).
  - 🏎️ **Kart (vorsichtig):** Die eigene Verfolger-Ansicht (Pseudo-3D) zeichnet alle Karts, Kisten, Bananen und Möwen, die
    Vorhersage rechnet mit dem eigenen Kart – das bleibt alles drin. Weg sind nur die TV-Splitscreen-Aufteilung (`panes`,
    `view`) und der Zieleinlauf (`finishOrder`), dazu die Emotes und `inGame` (Ticket 5): −23 % pro Handy.
- **Messung:** `scripts/lasttest.ts` hat dafür ein **Mess-Handy** (verbindet, tritt nicht bei, bekommt genau die Sendung an
  alle Handys) und eine Spalte „Handy-state“; „Handy ↓“ = Mess-Handy + `private`/Toasts eines Bots. Bots bekommen ja
  jetzt den vollen Stand wie der TV. Zwei Sendungen pro Takt + `privateFor` kosten keine messbare Server-CPU (Arena
  4,5 → 4,2 %, Smash 3,8 → 4,1 %, Wackel 4,2 → 4,5 % eines Kerns – im Rauschen des geteilten Rechners).
- **Geprüft:** `npm run test:netz` (je Spiel: Handy-Fassung hat alle Felder, die Screen und Zuschauer-Leiste lesen,
  `privateFor` die eigenen; im echten Raum über Socket.IO: TV/Bot voll, Handy und nicht beigetretene Verbindung schlank,
  ohne Emotes, gleich viele Stände pro Sekunde, `inGame` in `meta`, nach Neuverbinden wieder eigene Werte).
  Playwright mit echtem Handy-Fenster (iPhone 13 quer) + TV-Seite + Bots für Arena, Smash, Waschbär-Bande, Süßigkeiten-Klau
  und Wackel: Controller bedienbar mit eigenen Werten (Arena „Bomben 1 · Feuer 2“, Smash Prozente/Leben, Igel Munition),
  Aufwärmrunde mit Figuren-/Bühnenwahl, Zuschauer-Leiste nach dem Ausscheiden mit Live-Stand und Wette
  („Dein Tipp: Bot Tobi 🎲“, eigene Wette aus `private`), TV unverändert inkl. „Schuss des Abends“ und Smash-K.O.-Effekten,
  keine Konsolenfehler. Bot-Partien bis zum Ergebnis: Wackel, Süßigkeiten-Klau, Arena, Smash, Kart, Waschbär-Bande.
  `npm run lasttest:reconnect` (Prod-Build, alle 8 Szenarien) danach wieder ✅ – Handy und TV bekommen gleich viele Stände,
  gleiche ID/Rolle/Punkte/VIP, Stick steuert. Der Schwall nach einem 10-s-Loch bleibt (232 Stände in der 1. s, jetzt aber
  kleinere) – das ist Ticket 6.

### Ticket 1 – Brett nur auf dem Brett ✅

- `Room.live()` schickt `board` nur noch in Phase `board`; in Regelkarte/Aufwärmrunde, Minispiel und Ergebnis einer Party ist
  es `null` (`partyActive` bleibt `true`). Dass gerade eine Party läuft, lesen TV (Ergebnis-Szene: Münzen statt Punkte,
  „Weiter zum Spielbrett“, Best of), Handy (Ergebnis „+N Münzen“) und Bots weiter aus `partyActive`, die Münzen des
  Minispiels stehen in `results.rows[].coins`.
- **Alle Leser geprüft** (drei Bretter, `shared/boards.ts`): Brett-Szene (`BoardScene` läuft nur in Phase `board`, `create()`
  liest das Brett aus dem ersten Stand der Phase; die verzögerten Aufrufe – Team-Karten, Roulette nach 1,7 s – lesen
  `getState()?.board` schon mit `?.`, und Phaser räumt sie beim Szenenwechsel ab), `boardShow.ts`/Moderator (nur aus der
  Brett-Szene), Handy-Screens `screens/board.ts` (nur über `pickScreen()` in Phase `board`, Taps/Blitz-Schleife mit `?.`),
  Lobby-Brettwahl (`partyBoard`/`partyResume`, nicht `board`), Bots (`botclient.ts` liest `s.board` nur bei
  `phase === 'board'`; die Log-Zeile „Ergebnis … +Münzen“ nimmt jetzt `partyActive`), `brettbot.ts` (rechnet am Server),
  `test-brett`/`test-party` (lesen in Phase `board` bzw. das Brett direkt). Im Minispiel zeigt niemand Brett-Infos – Münzen,
  Cocktails, Zwischenstand, Roulette, Blitz/Showdown sind Brett-Phasen (`sub`).
- **Messung** (`BRETT_SPIELE=drache,suess npm run lasttest -- 12 --spiele=party:300 --server --port=3564`, je 2 Runden
  Drachenboot; vorher = derselbe Lauf auf dem Stand vor dem Ticket):

| Abschnitt (12 Spieler) | `state` Ø / 95 % / max vorher | nachher | ↓ pro Gerät vorher | nachher |
|---|---|---|---:|---:|
| 🎲 Brett | 6 244 / 7 432 / 9 283 B | 5 938 / 6 742 / 6 824 B | 6,8 kB/s | 6,9 kB/s (unverändert) |
| 🐉 Party: Drachenboot | 8 624 / 8 986 / 9 026 B (Brett 6 825) | **2 112 / 2 185 / 2 239 B** | 199,6 kB/s | **49,7 kB/s (−75 %)** |
| 🏆 Party: Ergebnis | 8 307 B Ø | **2 190 B Ø** | 75,2 kB/s | **18,9 kB/s** |

  Für alle 13 Geräte im Drachenboot: 21,3 → 5,3 Mbit/s. Süßigkeiten-Klau (vorher 10,8 KB, davon Brett 5,2 KB) verliert
  ebenso das ganze Brett (in diesen Läufen nicht ausgelost, nicht neu gemessen). Der genaue Lauf `npm run lasttest -- 12 --spiele=party,arena --dauer=60` erreicht in 60 s nur
  das Brett (vorher 5 377 / nachher 5 593 B Ø – je nach Feldern) und Arena (unverändert 3,9–4,0 KB TV, 0,7 KB Handy).
- **Geprüft:** `npm run test:netz` (Party im echten Raum: Brett-Phase mit Brett an TV/Handy/Bot/Zuschauer, Regelkarte,
  Minispiel und Ergebnis ohne, zurück auf dem Brett mit den neuen Münzen), `test:brett`, `test:party`; Bot-Partys bis zum
  Ende auf Gartenfest und Hafenstadt; Playwright mit TV + Handy + 2 Bots durch Brett → Roulette → Regelkarte → Minispiel →
  Ergebnis → Brett (Screenshots, keine Konsolenfehler).

### Ticket 6 – Flusskontrolle nach Funklöchern ✅

- **Warum nicht über den Engine.IO-Puffer (`drain`/`writeBuffer`):** Ein hängendes Handy fällt dort erst auf, wenn die
  TCP-Puffer im Kernel voll sind – Server-Sendepuffer plus, was unterwegs ist. Das sind Sekunden an Ständen (im Test über
  localhost: alle 233). Nur der Empfänger weiß, was wirklich angekommen ist.
- **Bestätigung pro Stand:** Jeder Stand trägt `stateSeq` (`GameLive`); TV und Handy bestätigen ihn sofort im
  `state`-Handler (`ackState()` in `shared/netdelta.ts` → `state:ack`). `server/netflow.ts` (`StateFlow`) zählt pro
  Verbindung die unbestätigten Stände. Sind **4** unterwegs (`FLOW_WINDOW`, mit `NET_WINDOW=<n>` änderbar – bei 30 Hz
  ≈ 130 ms, das Zehnfache einer normalen WLAN-Antwortzeit), ist die Verbindung **angehalten**: `Room.flush()` schickt ihr
  keinen Stand und kein `private` (`except()` mit ihrer Socket-ID, beide Sendungen bleiben Broadcasts). `meta` geht immer.
- **Nachschub:** Kommt die Bestätigung, ist sie sofort wieder frei und bekommt **direkt den neuesten Stand** (`catchUp`,
  vorher `private`, falls geändert) – auch in einer ruhigen Phase, in der sonst nichts mehr gesendet würde; andere Geräte
  bekommen dafür keinen zusätzlichen Stand. War sie länger als 1 s angehalten, als Schlüsselbild (`snapshot({ full })`):
  Waschbär-Krater und Montagsmaler-Striche (die Maler-Szene nimmt `full` jetzt auch an, wie die Waschbär-Bande) stehen nur
  ≈ 1,5 s als Änderung im Stand – so entsteht keine Lücke, die erst per `sync` nachgefordert werden müsste. Kürzere
  Aussetzer lösen über die vorhandenen Zähler (`restoreLive()`, Maler `ink.from`) wie bisher einen Neuabgleich aus;
  Effekt-Fenster (`FxWindow`) zeigen nach einem Stau nur die Effekte der letzten Sekunde – wie bei einem TV, der hing.
- **Wer nie bestätigt, wird nicht gebremst:** Bots, Mess- und Test-Clients, alter Handy-Code bekommen jeden Stand wie
  bisher. Ohne Stau ändert sich nichts: Im Test bekommen Handy, TV, Bot und ein Client ohne Bestätigung gleich viele Stände
  (30/s). Am Handy wird ohnehin schon pro Animationsframe gerendert (`render()` mit `requestAnimationFrame`).
- **Kosten:** eine Bestätigung ≈ 26 B hoch pro Stand – Arena-Handy 0,2 → 1,0 kB/s hoch (12 Handys zusammen ≈ 0,1 Mbit/s);
  im WLAN hängt sie sich an die TCP-Bestätigung, die das Handy sowieso schickt. Server-CPU im Rauschen (Arena 3,9 → 4,3 %).
- **Messung** `npm run lasttest:reconnect` (Prod-Build, Port 3564, Handy hinter dem TCP-Proxy, Stände in der ersten Sekunde
  nach dem Störungsende, Handy/TV; der TV-Mess-Client bestätigt dort nicht und zeigt den normalen Fluss):

| Szenario | vorher | nachher |
|---|---|---|
| WLAN-Loch 2 s (Verräter in der Villa, 6 Spieler) | 38/20 Stände (84 KB) | 26/22 (69 KB) |
| **WLAN-Loch 10 s** (Verräter in der Villa) | **233/22 (524 KB)** | **27/22 (93 KB)** |
| **WLAN-Loch 10 s, Bomben-Arena mit 12 Spielern** | **314/32 (263 KB)** | **35/31 (23 KB)** |
| App-Wechsel 15 s (Seite eingefroren, Netz bleibt) | 117/20 (398 KB) | 20/20 (68 KB) |

  „Nachher“ ist also der normale Fluss plus höchstens 4 alte Stände und der Nachschub (ein früherer Lauf: 27/23, 29/24 –
  die Werte schwanken mit der Runde). Alle 8 Szenarien ✅ (letzter Lauf 17:29: gleiche ID/Name/Farbe/Rolle/Punkte/VIP, kein
  Doppel-Spieler, wieder im Spiel nach 0,0–1,0 s, Stick steuert; die Server-Seite merkt stumme Löcher wie bisher nach
  17–19 s).
- **Geprüft:** `npm run test:netz` – `StateFlow` ohne Netz (Fenster, Anhalten, Freigabe mit Stau-Dauer, Unsinn, Trennen);
  im echten Raum: ohne Stau keine Bremse, 2 s gestaut in der Bomben-Arena (30 Hz) → 4 Stände unterwegs statt 61, danach
  sofort der neueste (Handy-Fassung) und wieder 30/s; gestauter TV bekommt den neuesten **vollen** Stand; `meta` kommt auch
  gestaut an; ruhige Lobby: 7 Änderungen im Stau, die letzte kommt nach der Bestätigung nach – nur an den Gestauten;
  Montagsmaler: 3 s Stau mit 30 Strich-Ops und 5 Tipps → 4 Stände und 1 `private` unterwegs, danach Striche lückenlos ohne
  `sync` und genau ein `private` (der neueste, 5 Tipps). Dazu alle `test:*`/`check:*`, `npm run lasttest:reconnect`
  (alle 8 Szenarien ✅), Bot-Partien und Playwright wie bei Ticket 1.
- `lasttest-reconnect.ts` erkennt „wieder im Spiel“ jetzt auch an `stateSeq`: In einer ruhigen Phase hat das Handy nach dem
  Auftauen den neuesten Stand schon (die ≤ 4 gestauten), es kommt aber kein *neuer* – vorher wartete das Skript dann bis zur
  nächsten Änderung (gemessen 8,9 s, obwohl alles da war). `lasttest.ts`: Mess-Client und Mess-Handy bestätigen wie TV und
  Handy, „Handy ↑“ enthält die Bestätigungen.

## Entscheidungen für Marlon

1. **WLAN:** Vor den Tickets gingen mit 12 Handys in Arena/Igel/Party-Action 15–22 Mbit/s an die Handys, jetzt
   2–6 Mbit/s in Arena/Smash/Süßigkeiten-Klau/Wackel/Igel und in Party-Minispielen ohne Brett (Drachenboot 21 → 5 Mbit/s,
   Ticket 1); Kart bleibt bei ≈ 8 Mbit/s (Verfolger-Ansicht am Handy). 5 GHz für die Handys bleibt die einfachste
   Absicherung.
2. **Reihenfolge der Tickets** – umgesetzt 2 → 4 → 5 → 3 → 1 → 6; offen nur noch 7. **Meine Empfehlung:** Ticket 7 (kurze
   Spieler-IDs) ist der nächste Hebel für die Handys – in der Handy-Fassung sind die UUID-Listen (`spectator.alive`, Teams,
   Punkte pro Spieler) inzwischen der größte Posten (Arena-Handy: ≈ 0,5 von 0,8 KB); im Drachenboot (noch ohne
   Handy-Fassung) sind `players` 1,2 von 2,1 KB.
2b. **Flusskontrolle (Ticket 6) – zum Entscheiden:**
   - **Fenster 4 Stände** statt „höchstens einer ausstehend“: Mit nur einem bremst schon eine normale WLAN-Spitze
     (> 33 ms Antwortzeit bei 30 Hz) den Fluss und der TV müsste mit Lücken interpolieren. 4 ≈ 130 ms bei 30 Hz; nach einem
     Loch kommen höchstens 4 alte Stände + der neueste (gemessen: 27 statt 233 in der ersten Sekunde, fast nur der normale
     Fluss). Mit `NET_WINDOW=1` … `8` am Server ausprobierbar – beim echten WLAN-Test lohnt ein Blick, ob Handys mit
     schwachem Empfang sichtbar weniger Stände bekommen (dann größer).
   - **Bestätigung pro Stand** kostet je Handy ≈ 1 kB/s hoch (bei 30 Hz). Sparvariante, falls das echte WLAN es zeigt: nur
     jeden 2. Stand bestätigen und das Fenster auf 6 stellen.
   - **Der TV bestätigt auch** – hängt ein WLAN-TV, bekommt er danach den neuesten vollen Stand statt einer Wiederholung im
     Zeitraffer. Bots bestätigen nicht (sie hängen nie im WLAN) und bekommen weiter jeden Stand.
   - Neue Regel für Spiele (steht in CLAUDE.md): Ein Stand kann bei einem gestauten Empfänger ausfallen – Ereignisse also
     nie nur in einem einzigen Stand, sondern mit Zähler/Zeitfenster und `full`-Pfad (wie Krater, Striche, Effekte).
3. **Handy-Fassung weiterer Spiele:** Umgestellt sind die sechs Echtzeit-Spiele mit dem größten Effekt. Andere Spiele schicken
   weiter den vollen Stand (nur ohne Emotes/`inGame`) – umstellen geht Spiel für Spiel (`phoneSnapshot()` + Typ in
   `PhoneMiniSnapshot` + Screen auf den Typ, der Compiler zeigt, was fehlt). Kandidaten nach Bytes: Drachenboot,
   Verstecken, Kopfball, Sumo, U-Boot (dort ist das meiste schon privat).
4. **`private` für eigene Werte:** bisher nur für Geheimes genutzt, jetzt auch für „was nur dieser Spieler braucht“ (geht nur
   bei Änderung raus). Geheimes bleibt natürlich ausschließlich dort.
5. **Echter WLAN-Test:** Anleitung unten – besonders interessant: Ping p95/max mit 12 echten Handys (hier ≤ 3,4 ms p95 über
   localhost) und ob iPhones nach „Bildschirm aus“ wirklich in ≤ 4 s zurück sind.
6. **2-Stunden-Lauf:** Skript ist fertig (`--dauerlauf=120`), Ergebnis des 25-min-Laufs siehe oben.

## Mit echten Handys / zweitem Rechner / 2-Stunden-Lauf

1. **Server am Laptop mit Messpunkt:** `LAG_PROBE=1 npm start | tee server.log` (oder `npm run dev`; `LAG_PROBE=1` loggt alle
   5 s Event-Loop, CPU und Speicher, sonst ändert die Variable nichts).
2. **Echte Handys** verbinden (gern alle 12), ein Spiel starten. Der Lasttest füllt mit Bots bis N auf:
   - auf dem Laptop selbst: `npm run lasttest -- 12 --spiele=arena,kart,igel` – findet den Server-Prozess über den Port,
     misst CPU/RAM direkt und startet die Spiele über die Laptop-Steuerung, wenn ein Mensch VIP ist;
   - vom **zweiten Rechner** übers WLAN (realistischer, weil die Bots dann auch funken):
     `URL=http://<laptop-ip>:3000 npm run lasttest -- 12 --spiele=arena,kart` – Bytes, Raten und Ping misst er dann über
     das echte WLAN; CPU/RAM/Event-Loop des Servers stehen in den `[lag]`-Zeilen von `server.log` am Laptop (Zeitstempel `t`
     in ms). Liegt das Log für den zweiten Rechner erreichbar (z. B. Netzlaufwerk), liest `--laglog=<pfad>` es am Ende automatisch
     ein. Spiele startet dann das VIP-Handy (die Laptop-Steuerung geht nur vom Laptop selbst).
3. **Reconnect mit echten Handys** (von Hand, Checkliste wie oben): Bildschirm sperren 30 s / 90 s, App wechseln, WLAN aus/an,
   Router-Funkloch (WLAN am Router kurz aus). Erwartung laut Automatik: zurück nach ≤ 4 s, gleiche Figur/Rolle/Punkte.
4. **2-Stunden-Dauerlauf:** `npm run lasttest -- 8 --dauerlauf=120 --server --port=3560` (oder ohne `--server` gegen den
   laufenden Server). Schreibt alle 10 s eine Zeile nach `data/lasttest/dauerlauf-*.csv` (RSS, CPU, Heap, Event-Loop, Phase, Spiel)
   und am Ende den Trend (MB pro Stunde); ein Spiel, das länger als `--haenger=15` min läuft, wird als Hänger notiert und abgebrochen.

## Messmethode und Skripte

- `scripts/lasttest.ts` (`npm run lasttest`): Bots wie `npm run bots` (der erste ist Leader/VIP und startet die Spiele,
  „Nochmal“ hält das Spiel am Laufen), ein TV-Client, ein Mess-Handy (verbunden, nicht beigetreten – bekommt die
  Handy-Fassung; seit Ticket 3 bekommen Bots den vollen Stand wie der TV; TV-Client und Mess-Handy bestätigen jeden Stand
  wie die echten Geräte, Ticket 6), Zähler an jedem Engine.IO-Paket (rein/raus, je Ereignis), `/proc` des
  Server-Prozesses (CPU, RSS) jede Sekunde, `time:ping` alle 250 ms. Messung pro Abschnitt (Spielphase); Ausgabe als
  Markdown-Tabelle, JSON (mit Aufschlüsselung der größten Pakete) und – im Dauerlauf – CSV unter `data/lasttest/`.
- `server/lagprobe.ts`: abschaltbarer Messpunkt (`LAG_PROBE=1` bzw. `=<ms>`), nur Logzeilen `[lag] {…}` mit Event-Loop-Verzögerung
  (`monitorEventLoopDelay`, über dem 10-ms-Takt), CPU, RSS, Heap.
- `scripts/lasttest-reconnect.ts` (`npm run lasttest:reconnect`): Playwright + TCP-Proxy, siehe oben. Braucht den Prod-Build
  (`npm run build && npm start`): Im Dev-Modus lädt Vites HMR-Client die Seite nach jedem Verbindungsabbruch neu.
  „Stände 1. s danach“ zählt Stände und Bytes am Handy; „wieder im Spiel“ heißt: verbunden und ein Stand nach dem
  Störungsende – oder schon der neueste (`stateSeq` wie beim TV-Mess-Client, ruhige Phase mit Flusskontrolle).

## Rohdaten

Ausgabe von `npm run lasttest` (Bytes je Paket; kB/s mit kB = 1024 B; „Rechner %“ = Auslastung aller 4 Kerne, „Client-CPU“ =
Bots + Mess-Client in % eines Kerns). Lauf 1 um 13:03 (Rechner stark belegt), Lauf 2 um 13:37, Dauerlauf um 13:53 (Rechner frei).

| Lauf | Abschnitt | Sp. | s | state/s | state Ø / 95 % / max (B) | meta (Anz., Ø B) | private/s je Handy, Ø / max (B) | TV ↓ kB/s | Handy ↓ kB/s Ø (max) | Handy ↑ kB/s | Server-CPU % | RSS MB Ø/max | Loop p99 / max ms | Ping p50 / p95 / max ms | Rechner % | Client-CPU % |
|---|---|---:|---:|---:|---|---|---|---:|---|---:|---:|---|---|---|---:|---:|
| arena | mini:arena | 12 | 120 | 30.9 | 4595 / 5301 / 5925 | 2, 5483 | 0, 0 / 0 | 138.8 | 138.7 (138.7) | 0.2 | 3.3 | 136/145 | 7.1 / 45.7 | 0.4 / 2 / 24.2 | 92.1 | 4.7 |
| smash | mini:smash | 8 | 112 | 25.9 | 5105 / 5408 / 6164 | 7, 4057 | 0, 0 / 0 | 129.4 | 129.2 (129.2) | 0.3 | 3.2 | 114/116 | 3.4 / 32.7 | 0.4 / 2.3 / 30 | 91.7 | 3 |
| smash | results | 8 | 8 | 2.5 | 1920 / 3438 / 3438 | 0, 0 | 0, 0 / 0 | 4.9 | 5.3 (5.3) | 0 | 0.6 | 114/115 | 5 / 25.7 | 0.5 / 3.6 / 5.1 | 95.3 | 0.7 |
| kart | mini:kart | 12 | 86 | 16 | 5502 / 5822 / 5955 | 3, 5996 | 0, 0 / 0 | 86.3 | 86.1 (86.1) | 0.4 | 2.7 | 118/120 | 2.6 / 37.5 | 0.5 / 1.1 / 13.5 | 53.8 | 3.3 |
| kart | lobby | 12 | 20 | 16.4 | 1205 / 1200 / 5305 | 0, 0 | 0, 0 / 0 | 19.5 | 19 (19) | 0.1 | 2.1 | 120/120 | 2.5 / 32.1 | 0.6 / 1 / 1.5 | 49.2 | 1.8 |
| kart | results | 12 | 13 | 1.5 | 2178 / 2292 / 2292 | 0, 0 | 0, 0 / 0 | 3.4 | 3.7 (3.8) | 0 | 0.7 | 119/119 | 2 / 4.3 | 0.6 / 1 / 4.3 | 44.7 | 0.7 |
| igel | mini:igel | 12 | 120 | 16.9 | 12493 / 13445 / 13861 | 11, 6316 | 0, 0 / 0 | 207.4 | 207.2 (207.2) | 0 | 2.2 | 123/126 | 9.5 / 56.8 | 0.4 / 2.7 / 12.8 | 97.1 | 4.4 |
| wackel | mini:wackel | 8 | 120 | 25.1 | 3690 / 4099 / 4176 | 0, 0 | 0, 0 / 0 | 90.6 | 90.4 (90.4) | 0.2 | 3.4 | 133/135 | 13.7 / 75.5 | 0.4 / 3.4 / 24.6 | 96.9 | 2.1 |
| blitz | mini:blitz | 12 | 120 | 1.8 | 3221 / 3864 / 4092 | 0, 0 | 0, 0 / 0 | 5.9 | 5.7 (5.7) | 0.1 | 0.6 | 135/135 | 6 / 30 | 0.5 / 2.5 / 8 | 92.1 | 0.7 |
| party | board | 12 | 178 | 1.2 | 5086 / 5747 / 7811 | 2, 5636 | 0, 46 / 61 | 6 | 5.8 (5.8) | 0 | 0.5 | 135/135 | 6.2 / 45.6 | 0.5 / 2.5 / 22.2 | 91.1 | 0.6 |
| party | mini:flunky | 12 | 84 | 5.2 | 8222 / 8298 / 8299 | 1, 5634 | 0, 0 / 0 | 42.1 | 41.9 (41.9) | 0 | 1 | 135/135 | 15.3 / 81.1 | 0.4 / 2.6 / 40.1 | 97.7 | 1.5 |
| party | mini:sprint | 12 | 29 | 1.4 | 7256 / 7269 / 7272 | 1, 5636 | 0, 0 / 0 | 10.5 | 10.5 (10.5) | 0 | 0.6 | 135/135 | 3.7 / 34.6 | 0.5 / 2.5 / 5.2 | 90.7 | 0.9 |
| party | results | 12 | 8 | 5.1 | 7526 / 7964 / 8003 | 2, 5636 | 0, 0 / 0 | 39.2 | 38.2 (38.2) | 0 | 0.9 | 135/135 | 8.1 / 20.3 | 0.4 / 1.6 / 2.9 | 92.4 | 1.2 |
| kart (2) | mini:kart | 12 | 116 | 17.2 | 5479 / 5795 / 5961 | 2, 5837 | 0, 0 / 0 | 92.3 | 92.1 (92.1) | 0.4 | 2.8 | 120/148 | 2.5 / 18.2 | 0.4 / 1.6 / 5.5 | 84.6 | 3.2 |
| kart (2) | results | 12 | 4 | 3.2 | 2468 / 4760 / 4760 | 0, 0 | 0, 0 / 0 | 8 | 8.7 (8.7) | 0 | 1 | 119/119 | 3.3 / 3.8 | 0.6 / 5.4 / 5.4 | 90.6 | 0.9 |
| igel (2) | mini:igel | 12 | 352 | 13.9 | 12858 / 14044 / 55450 | 28, 6249 | 0, 0 / 0 | 175.6 | 175.4 (175.4) | 0 | 2 | 132/138 | 2.8 / 49.3 | 0.6 / 2.1 / 29.6 | 62 | 4.4 |
| igel (2) | results | 12 | 8 | 2.5 | 3237 / 9017 / 9017 | 0, 0 | 0, 0 / 0 | 8.1 | 7 (7.1) | 0 | 0.6 | 135/137 | 3.4 / 15 | 0.5 / 0.7 / 1.2 | 81.1 | 0.8 |
| party-action | mini:suess | 12 | 180 | 19.6 | 10755 / 11311 / 11832 | 0, 0 | 0, 0 / 0 | 206.3 | 206.2 (206.2) | 0.3 | 3.1 | 138/138 | 1 / 21.6 | 0.5 / 1 / 21.6 | 17.4 | 5.5 |
| party-action | board | 12 | 164 | 1.1 | 5120 / 5835 / 10656 | 5, 5737 | 0, 46 / 61 | 5.7 | 5.4 (5.4) | 0 | 0.8 | 138/138 | 0.8 / 46.9 | 0.6 / 0.9 / 3.6 | 16.5 | 1 |
| party-action | mini:drache | 12 | 72 | 23.3 | 8204 / 8301 / 8330 | 1, 5737 | 0, 0 / 0 | 186.8 | 186.7 (186.7) | 0.1 | 2.7 | 138/138 | 1 / 11.5 | 0.6 / 0.8 / 2.8 | 5.3 | 4.1 |
| party-action | results | 12 | 4 | 7 | 7492 / 7685 / 7685 | 1, 5739 | 0, 0 / 0 | 52.7 | 53.1 (54.3) | 0 | 1 | 138/138 | 4 / 5.7 | 0.5 / 4.7 / 4.7 | 53.5 | 1.5 |
| random | mini:spion | 8 | 531 | 18.4 | 3288 / 4086 / 4227 | 4, 4613 | 4.8, 218 / 251 | 59.2 | 60 (60.2) | 0 | 2 | 123/128 | 1.5 / 32 | 0.6 / 1.1 / 6.8 | 45.9 | 2.1 |
| random | mini:verstecken | 8 | 357 | 20.4 | 4752 / 5201 / 5285 | 4, 4471 | 7, 337 / 376 | 94.7 | 96.8 (97.7) | 0.2 | 2.5 | 124/125 | 1 / 23.1 | 0.6 / 1.1 / 7.9 | 19.4 | 2.7 |
| random | mini:golf | 8 | 144 | 15.8 | 3800 / 4268 / 4346 | 1, 4327 | 0, 0 / 0 | 58.9 | 58.7 (58.7) | 0.1 | 2.3 | 122/124 | 0.9 / 9.7 | 0.6 / 0.8 / 6.3 | 3.4 | 2.9 |
| random | mini:blitz | 8 | 134 | 1.5 | 2435 / 2838 / 3532 | 1, 4917 | 0, 0 / 0 | 3.8 | 3.6 (3.6) | 0 | 0.9 | 128/128 | 0.8 / 6.8 | 0.6 / 1 / 3.5 | 14.1 | 1.1 |
| random | mini:kopfball | 8 | 79 | 28.9 | 2153 / 2197 / 2212 | 4, 4743 | 0, 0 / 0 | 61.1 | 60.9 (60.9) | 0.4 | 2.7 | 126/126 | 3.1 / 21.7 | 0.3 / 3 / 6.4 | 86 | 2.7 |
| random | mini:smash | 8 | 50 | 26.5 | 5076 / 5349 / 5787 | 6, 4045 | 0, 0 / 0 | 132.2 | 131.9 (132) | 0.3 | 4.8 | 117/144 | 1.1 / 18.2 | 0.7 / 1.1 / 3 | 5.9 | 5.1 |
| random | mini:uboot | 8 | 50 | 18.1 | 2688 / 3382 / 3878 | 1, 4878 | 11.5, 479 / 1246 | 47.8 | 52.9 (55.8) | 0.1 | 2.1 | 126/127 | 2.8 / 6.8 | 0.4 / 2.6 / 4.9 | 87.3 | 2.1 |
| random | mini:turm | 8 | 45 | 21.6 | 3780 / 4447 / 4527 | 1, 4906 | 0, 0 / 0 | 79.9 | 79.7 (79.8) | 0.1 | 5.3 | 129/129 | 1.3 / 9.4 | 0.5 / 0.9 / 3.5 | 34.8 | 3 |
| random | results | 8 | 40 | 3.3 | 1797 / 1987 / 2152 | 0, 0 | 0.1, 20 / 20 | 6 | 6.7 (7.2) | 0 | 1 | 125/129 | 0.8 / 11 | 0.6 / 1 / 8.8 | 32 | 1 |
| random | mini:sup | 8 | 34 | 23 | 3400 / 3438 / 3445 | 1, 4908 | 0, 0 / 0 | 76.8 | 76.6 (76.7) | 0.1 | 2.2 | 128/128 | 1 / 4.7 | 0.5 / 0.9 / 1.4 | 23.5 | 2.6 |
| random | mini:lexikon | 8 | 17 | 1.1 | 2379 / 2954 / 2954 | 0, 0 | 0.3, 142 / 156 | 2.8 | 2.7 (2.7) | 0 | 0.9 | 129/129 | 0.7 / 6.7 | 0.6 / 2.5 / 12.1 | 11 | 3.5 |
| random | lobby | 8 | 15 | 1.3 | 1257 / 2607 / 2607 | 0, 0 | 0, 0 / 0 | 1.8 | 1.1 (1.1) | 0 | 1 | 125/129 | 0.7 / 14.6 | 0.6 / 1.1 / 3.7 | 33.8 | 0.8 |
