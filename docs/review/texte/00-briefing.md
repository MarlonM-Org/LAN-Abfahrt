# Auftrag: Text-Audit LAN-Abfahrt („Texte liest keiner“, Teil 2)

Du bist Gutachter für die Texte eines Party-Spiels. Schreib auf Deutsch. **Du änderst keine Datei im Repo** – du liest nur und schreibst deinen Bericht in die Datei, die dir im Auftrag genannt wird.

## Was Marlon (Besitzer) gesagt hat – Maßstab für alles

> „Überall in der App sehr, sehr viel Text, den man eigentlich nicht lesen möchte. Gerade bei simplen Spielen. Prüft, welche Texte wirklich grundlegend nötig sind. Alles so zum Zielen und so, das kann man auch gerne einfach ausprobieren. Da braucht man nicht immer ‚gedrückt halten und dann Handy bewegen‘ und so, das braucht man halt nicht. Und alle Texte gerne kurz und knackig, gerne stichpunktartig, damit man schnell Dinge begreifen kann. Das sind sehr, sehr viele lange Texte, die einfach nicht nötig sind.“

Früheres Feedback in die gleiche Richtung: „Texte liest keiner“, „KI-Texte aufräumen, visuelle Erklärungen statt Text“.

## Projekt in Kürze

- Repo `/home/user/LAN-Abfahrt` (TypeScript). Party-Spiel: **TV** = Phaser-Szene (`client/host/*Scene.ts`, Pixel-Welt 480 × 270, Font „Press Start 2P“), **Handys** = Browser-Controller (`client/controller/screens/<kind>.ts`, plain DOM), Server autoritativ (`server/`). Spieleliste `MINI_INFO` in `shared/games.ts` (mit `tagline` = Untertitel), Regelkarte `MINI_HOWTO` (ebenda).
- **Schon passiert (Text-Diät, PR #132):** Vor jedem Spiel kommt eine Regelkarte mit Handy-Silhouette (`MINI_HOWTO`: Ziel-Satz ≤ 70 Zeichen, 1–3 Steuer-Zeilen „KNOPF: was er tut“ ≤ 32 Zeichen, 2–3 Ziel-Piktogramme; gezeichnet von `shared/howto.ts`, Handy-Seite `client/controller/howto.ts`, TV `client/host/howto.ts`). Echtzeit-Spiele haben statt Karte eine **Aufwärmrunde** (`WARMUP_KINDS`, Leiste `client/controller/warmup.ts` / `client/host/WarmupScene.ts`). TV-Hinweise sollen Symbol + Zahl sein (`client/host/hinweis.ts`), Ansagen über den Sprecher `say()` (`client/host/speech.ts`, Ton). Prüfskript `npm run check:texte` (misst nur Regelkarte, Banner, Ergebnis-Untertitel – NICHT die vielen Texte in den Handy-Screens während des Spiels).
- Trotzdem ist es Marlon noch viel zu viel Text. Die Reste stecken vor allem in: Handy-Screens während des Spiels (Hinweise, „So geht’s“-Zeilen, Tipps, Rückmeldung nach jedem Wurf, Warte-Screens, Rollen-Erklärungen, Knopf-Beschriftungen), Sensor-/Wurf-Bausteinen (`throwFeedback.ts`, `motionFeedback.ts`, `throwInput.ts`, `*Throw.ts`, `golfPutt.ts`, `twistGauge.ts`), TV-Intro-/HUD-Texten, Lobby/Übung/Ergebnis.

## Hilfsdateien (schon erzeugt)

- `/tmp/claude-0/s/812583756562/scratchpad/texte/handy.txt`, `tv.txt`, `shared.txt`: alle Text-Kandidaten je Datei als `Zeile<TAB>Länge<TAB>Text` (`${…}` = eingesetzter Wert). Enthält etwas Code-Rauschen (CSS-Klassen, Schlüssel) – ignorieren. **Lies für jeden Fund den Code drumherum**: Wann erscheint der Text, wie lange, unter welcher Bedingung, ist er groß oder klein, doppelt er etwas?
- `/tmp/claude-0/s/812583756562/scratchpad/texte/regelkarten-plan.txt`: Ausgabe von `npm run check:texte -- --plan` – was die Regelkarte je Spiel zeigt (Ziel, Steuer-Zeilen, Silhouette). Was dort steht, muss am Handy/TV im Spiel **nicht nochmal** als Satz stehen.

## Prüfregeln (für jeden sichtbaren Text)

1. **Ausprobieren statt erklären.** Anleitungen, *wie* man zielt, wirft, schwingt, kippt, hält, wischt, pendelt, lenkt („halten, schwingen, dann loslassen“, „Handy wie einen Putter pendeln“, „gedrückt halten und Handy bewegen“, „je weiter du ziehst, desto fester“) → **weg**. Höchstens ein Symbol/eine kleine Animation, wenn man sonst gar nicht drauf käme, dass das Handy bewegt wird (und das zeigt meist schon die Regelkarte).
2. **Nur was man wissen MUSS bleibt** – und zwar knapp. Gültige Gründe: 🔒 Geheiminfo (Rolle, Wort, Karte, Hinweis), 👉 was ich *jetzt* tun soll / ob ich dran bin, 📊 Stand/Ergebnis in Zahlen, ⚠ Fehler/Verbindung/Sensor-Erlaubnis. Alles andere (Begründungen, Regel-Erinnerungen, Tipps, Witze in Anleitungen, Erklärungen von Mechaniken, „Tipp:“, „Hinweis:“, „So geht’s“) ist ein Streichkandidat.
3. **Stichpunkt statt Satz.** Neuer Text höchstens ~3–4 Wörter oder Symbol + Zahl; Imperativ („Wirf!“, „Karte wählen“); keine Füllwörter, keine Nebensätze; Knöpfe ein Wort (+ Emoji). Wo eine Liste nötig ist: Stichpunkte, max. 3.
4. **Nicht doppelt.** Was Regelkarte, Sprecher oder TV schon sagen, steht nicht nochmal am Handy (und umgekehrt). Wenn TV und Handy denselben Satz zeigen: einer reicht.
5. **Rückmeldung nach Aktionen** (Würfe, Schläge, Fehlversuche): Ergebnis als Zahl/Symbol/Bild statt Satz; Korrektur-Tipps („Zu kurz – …“, „Kein Schwung erkannt – …“) auf ein Wort oder Symbol kürzen („Zu kurz!“, „Nochmal!“) oder streichen. Diagramme/Kurven ohne Erklärtext.
6. **Warte-/Zuschauer-Screens:** ein Wort + Animation/Symbol („⏳ Gleich geht’s weiter“ reicht, besser „⏳“ + Name, wer dran ist), keine Erklärungen.
7. **Flavor-Text** (Stimmungssätze, Untertitel, Moderations-Sprüche als Text) bewerten: am TV in Maßen ok, wenn er nicht im Weg ist; am Handy während des Spiels nein.
8. Sprecher-Ansagen (`say()`) sind Ton, nicht Text – nur erwähnen, wenn derselbe Satz zusätzlich als Text dasteht.

Sei mutig beim Streichen, aber ehrlich bei Risiken: Wenn ein Text nötig aussieht, weil ein Spiel sonst wirklich nicht verständlich ist (versteckte Mechanik, geheime Rolle, ungewöhnliche Eingabe ohne Regelkarte), sag das und schlag die kürzeste Form vor.

## Form deines Berichts (Markdown, in die genannte Datei)

```
# <Bereich>
## Muster in diesem Bereich (3–6 Stichpunkte, mit Beispielen)
## Spiel für Spiel   (bzw. Screen für Screen)
### <kind> – <Titel> · Textlast heute N/5 → nachher M/5
| Wo | Jetzt | Vorschlag | Warum |
| `datei.ts:123` | „…“ (wörtlich, ggf. auf ~70 Zeichen gekürzt) | ✂ weg · ✏ „neuer Text“ · 🔣 Symbol/Bild statt Text · ⇄ nur auf TV/nur am Handy | 2–6 Wörter |
Bleibt (nötig): kurze Aufzählung, was du bewusst lässt (mit Grund-Symbol 🔒👉📊⚠).
## Top 10 dieses Bereichs (größte Wirkung für Marlon, absteigend)
## Risiken / offene Fragen an Marlon (max. 5)
```

- **Nur auflisten, was sich ändern soll** (plus eine Zeile „Bleibt“). Konkrete neue Formulierung angeben, nicht nur „kürzen“.
- Gleichartige Funde in einer Zeile zusammenfassen (z. B. „`flunkyThrow.ts:75,77,87` – alle Wurf-Korrekturen“).
- Dateipfade relativ zum Repo mit Zeilennummer.
- Am Ende deiner Antwort (nicht in der Datei) eine Zusammenfassung in ≤ 12 Zeilen: Anzahl Funde je Art (✂/✏/🔣/⇄), die 5 wichtigsten, größtes Risiko.
