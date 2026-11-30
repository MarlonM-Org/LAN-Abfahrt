import type { BoardId } from './boards';

/**
 * Moderator-Sprüche fürs Spielbrett (TV-Sprecher über `say()`): kurz und abwechslungsreich. Je Brett ersetzt
 * `MOD_BOARD` einzelne Anlässe (Fähre statt Gartenbahn, „Wer gewinnt die Hafennacht?“ …).
 * Der TV zieht ohne direkte Wiederholung und spricht Plauder-Sprüche nur, wenn gerade Ruhe ist
 * (`client/host/moderator.ts`) – wichtige Ansagen (Entscheidungen, Ergebnisse) kommen immer.
 * `n` = Name, `m` = zweiter Name oder Wert.
 */
export type ModKey =
  | 'roundStart' | 'bigRoll' | 'smallRoll' | 'bar' | 'red' | 'overtake' | 'shop' | 'blitz' | 'blitzWin' | 'showdown'
  | 'showdownWin' | 'tie' | 'bahn' | 'wind' | 'swap' | 'lead' | 'climb' | 'finale' | 'champion' | 'doppel' | 'shield'
  | 'horn' | 'gull' | 'rock' | 'fog';

type Line = (n: string, m: string) => string;

export const MOD_LINES: Record<ModKey, Line[]> = {
  roundStart: [() => 'Würfel raus!', () => 'Neue Runde, neues Glück!', () => 'Auf geht’s – alle würfeln!', () => 'Die Würfel warten schon!', () => 'Wer traut sich?'],
  bigRoll: [(n) => `${n} gibt Vollgas!`, (n, m) => `${m} Felder – ${n} hat es eilig!`, (_, m) => `Wow, eine ${m}!`, (n) => `${n} rennt los!`],
  smallRoll: [(n) => `${n} lässt es ruhig angehen.`, (n, m) => `Nur ${m}. Gemütlich, ${n}!`, (n) => `Ein Schrittchen für ${n}.`],
  bar: [(n) => `Prost, ${n}!`, (n) => `${n} gönnt sich was!`, () => 'Zum Wohl!', (n) => `Ein Cocktail für ${n}!`],
  red: [(n) => `Autsch, ${n}!`, () => 'Rot gesehen!', (n) => `Pech gehabt, ${n}!`, (n) => `Das tut weh, ${n}.`],
  overtake: [(n) => `${n} zieht vorbei!`, () => 'Überholt!', (n) => `${n} macht Tempo!`, () => 'Und vorbei!'],
  shop: [(n) => `${n} geht shoppen.`, (n) => `Kiosk-Zeit für ${n}!`, () => 'Was darf’s sein?'],
  blitz: [() => 'Blitz-Spiel! Alle ans Handy!', () => 'Achtung, Blitz! Alle machen mit!', () => 'Blitz! Schnell ans Handy!'],
  blitzWin: [(n) => `${n} ist blitzschnell!`, (n) => `${n} gewinnt den Blitz!`, (n) => `Stark, ${n}!`],
  showdown: [(n, m) => `Showdown! ${n} gegen ${m}!`, (n, m) => `${n} fordert ${m} heraus!`, (n, m) => `Duell im Garten: ${n} gegen ${m}!`],
  showdownWin: [(n) => `${n} gewinnt den Showdown!`, (n) => `Sieg für ${n}!`, (n) => `${n} holt sich den Preis!`],
  tie: [() => 'Unentschieden!', () => 'Gleichstand – keiner gewinnt.'],
  bahn: [(n) => `${n} nimmt die Gartenbahn!`, (n) => `Einsteigen bitte, ${n}!`, (n) => `Tschu tschu, ${n}!`],
  wind: [(n) => `${n} lässt es stürmen!`, () => 'Windstoß! Festhalten!', () => 'Alle fliegen zurück!'],
  swap: [(n, m) => `${n} tauscht mit ${m}!`, (n, m) => `Platzwechsel: ${n} und ${m}!`],
  lead: [(n) => `${n} führt!`, (n) => `${n} ganz vorne!`, (n) => `An der Spitze: ${n}!`],
  climb: [(n) => `${n} klettert nach oben!`, (n) => `${n} holt auf!`, (n) => `Aufsteiger: ${n}!`],
  finale: [() => 'Und jetzt: die Rangliste!', () => 'Der Moment der Wahrheit!', () => 'Wer gewinnt das Gartenfest?'],
  champion: [(n) => `${n} gewinnt das Gartenfest!`, (n) => `${n} ist Party-Champion!`, (n) => `Applaus für ${n}!`],
  doppel: [(n) => `Doppelt hält besser, ${n}!`, (n) => `Zwei Cocktails für ${n}!`],
  shield: [() => 'Abgeprallt!', (n) => `${n} ist geschützt!`],
  // Ereignisse der Bretter Hafenstadt und Berghütte
  horn: [() => 'Tuuut! Alle zurück!', () => 'Das Nebelhorn!', (n) => `${n} lässt es tuten!`],
  gull: [() => 'Diebische Möwe!', (n) => `Pass auf deine Münzen auf, ${n}!`, () => 'Die Möwe war schneller!'],
  rock: [(n) => `Vorsicht, ${n}!`, () => 'Steinschlag!', (n) => `Kopf runter, ${n}!`],
  fog: [() => 'Nebel zieht auf!', (n) => `${n} sieht nichts mehr!`, () => 'Alles grau hier oben!'],
};

/** Sprüche je Brett, die die allgemeinen ersetzen (Gartenfest: alles wie bisher) */
export const MOD_BOARD: Record<BoardId, Partial<Record<ModKey, Line[]>>> = {
  garten: {},
  hafen: {
    bahn: [(n) => `${n} nimmt die Fähre!`, (n) => `Leinen los, ${n}!`, (n) => `Ahoi, ${n}!`],
    showdown: [(n, m) => `Showdown! ${n} gegen ${m}!`, (n, m) => `${n} fordert ${m} heraus!`, (n, m) => `Duell am Kai: ${n} gegen ${m}!`],
    finale: [() => 'Und jetzt: die Rangliste!', () => 'Der Moment der Wahrheit!', () => 'Wer gewinnt die Hafennacht?'],
    champion: [(n) => `${n} gewinnt die Hafennacht!`, (n) => `${n} ist Party-Champion!`, (n) => `Applaus für ${n}!`],
    roundStart: [() => 'Würfel raus!', () => 'Neue Runde im Hafen!', () => 'Auf geht’s – alle würfeln!', () => 'Volle Kraft voraus!', () => 'Wer traut sich?'],
  },
  berg: {
    bahn: [(n) => `${n} nimmt die Seilbahn!`, (n) => `Einsteigen bitte, ${n}!`, (n) => `Gute Fahrt, ${n}!`],
    showdown: [(n, m) => `Showdown! ${n} gegen ${m}!`, (n, m) => `${n} fordert ${m} heraus!`, (n, m) => `Duell am Gipfel: ${n} gegen ${m}!`],
    finale: [() => 'Und jetzt: die Rangliste!', () => 'Der Moment der Wahrheit!', () => 'Wer gewinnt den Hüttenabend?'],
    champion: [(n) => `${n} gewinnt den Hüttenabend!`, (n) => `${n} ist Party-Champion!`, (n) => `Applaus für ${n}!`],
    roundStart: [() => 'Würfel raus!', () => 'Berg heil – neue Runde!', () => 'Auf geht’s – alle würfeln!', () => 'Die Würfel warten schon!', () => 'Wer traut sich?'],
  },
};

/**
 * Einen Spruch ziehen – nicht denselben wie beim letzten Mal für diesen Anlass (`last` merkt sich den Index pro Anlass).
 * `rnd` ist für Tests austauschbar.
 */
export function modLine(key: ModKey, n = '', m = '', last: Partial<Record<ModKey, number>> = {}, rnd = Math.random, board?: BoardId): string {
  const lines = (board && MOD_BOARD[board]?.[key]) || MOD_LINES[key];
  let i = Math.floor(rnd() * lines.length);
  if (lines.length > 1 && i === last[key]) i = (i + 1) % lines.length;
  last[key] = i;
  return lines[i](n, m);
}
