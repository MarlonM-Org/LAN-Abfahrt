/**
 * Flohmarkt-Auktion (à la Kuhhandel) – Konstanten, Fundstück-Katalog, Hinweise und Zustands-Typen.
 *
 * Jedes Fundstück hat einen echten Wert, den niemand genau kennt. Jeder Spieler bekommt zu manchen Stücken einen
 * geheimen Hinweis (nur über `privateFor()`), alle bieten verdeckt, das höchste Gebot zahlt. Werte gibt es erst in
 * der Gutachter-Show am Ende – Kasse + Wert der Fundstücke + Serien-Bonus = Ergebnis.
 * Die Werte selbst würfelt nur der Server (`server/auktion.ts`); hier steht nur, was Handy und TV zum Anzeigen brauchen.
 */

export const AUKTION = {
  /** Spielgeld pro Spieler zu Beginn */
  START_MONEY: 100,
  /** Bieten ohne Zeitlimit – weiter, wenn alle Verbundenen geboten haben (VIP/Laptop können überspringen) */
  BID_MS: null as number | null,
  /** Alle haben geboten → kurz durchatmen, dann Zuschlag */
  ALL_IN_MS: 900,
  /** Zuschlag: Bieterkarten drehen sich um, Hammer fällt */
  SOLD_MS: 5200,
  /** … Gleichstand: Los wird gezogen */
  TIE_MS: 1600,
  /** … Gutachterin schaut genauer hin */
  VERDICT_MS: 2600,
  /** Keiner hat geboten */
  UNSOLD_MS: 3600,
  /** Gutachter-Show: pro Fundstück */
  SHOW_MS: 2300,
  /** … Serien-Bonus */
  SET_MS: 3200,
  /** Endstand, dann Auswertung */
  FINAL_MS: 9000,
  /**
   * Anteil der verkauften Einzelstücke, bei denen die Gutachterin gleich nach dem Zuschlag ein Urteil fällt
   * (Schatz / Fälschung / solide) – den Wert verrät sie erst am Ende. Etwa jedes dritte: genug Gesprächsstoff,
   * aber die Gutachter-Show bleibt spannend (siehe Simulation in `scripts/test-auktion.ts`).
   */
  VERDICT_SHARE: 1 / 3,
  /** Serien-Bonus nach Anzahl der Teile einer Serie bei einem Spieler (Index = Teile) */
  SET_BONUS: [0, 0, 15, 45],
  /** Teile pro Serie */
  SET_SIZE: 3,
  /** Größtes erlaubtes Gebot (mehr Geld hat ohnehin niemand) */
  MAX_BID: 9999,
};

/** Fundstücke pro Spiel nach Spielerzahl – mehr Bieter, mehr Ware */
export const auktionRounds = (players: number) => (players <= 4 ? 8 : players <= 6 ? 9 : 10);

/** Bildchen eines Fundstücks (Pixel-Sprite in `client/art/auktion.ts`) */
export type AuktionArt =
  | 'gemaelde' | 'lampe' | 'platten' | 'spieluhr' | 'vase' | 'kuckuck' | 'teddy' | 'schreibm' | 'kamera'
  | 'radio' | 'telefon' | 'globus' | 'zwerg' | 'leuchter' | 'taschenuhr' | 'trompete' | 'album'
  | 'teller' | 'zinn' | 'tasse';

/** Wertklasse – nur auf dem Server bis zum Urteil der Gutachterin bzw. zur Gutachter-Show */
export type AuktionTier = 'fake' | 'normal' | 'wert' | 'schatz' | 'set';

/** Wertbereiche je Klasse (in €, inklusive) */
export const AUKTION_TIERS: Record<AuktionTier, [number, number]> = {
  fake: [0, 4],
  normal: [12, 34],
  wert: [36, 55],
  schatz: [60, 95],
  set: [6, 14],
};

/** Einzelstücke: Bild, Namen (einer wird gelost) und ob eine Niete „Fälschung“ oder „Plunder“ heißt */
export interface AuktionKatalog {
  art: AuktionArt;
  names: string[];
  /** Nieten dieser Sorte sind Fälschungen (Kunst, Edelmetall) – sonst kaputter Plunder */
  fake: boolean;
}

export const AUKTION_KATALOG: AuktionKatalog[] = [
  { art: 'gemaelde', names: ['Ölbild „Hirsch im Abendrot“', 'Stillleben mit Birnen', 'Ölbild „Mühle am Bach“', 'Porträt einer strengen Dame'], fake: true },
  { art: 'lampe', names: ['Tischlampe mit Fransenschirm', 'Nachttischlampe in Rosé'], fake: false },
  { art: 'platten', names: ['Plattenspieler im Koffer', 'Plattenspieler mit Holzdeckel'], fake: false },
  { art: 'spieluhr', names: ['Spieluhr mit Ballerina', 'Spieluhr „Für Elise“'], fake: false },
  { art: 'vase', names: ['Blaue Vase (angeblich Ming)', 'Bodenvase mit Drachen'], fake: true },
  { art: 'kuckuck', names: ['Kuckucksuhr', 'Kuckucksuhr mit Hirschkopf'], fake: false },
  { art: 'teddy', names: ['Teddy mit Knopfaugen', 'Alter Mohair-Teddy'], fake: true },
  { art: 'schreibm', names: ['Reiseschreibmaschine', 'Schreibmaschine mit Farbband'], fake: false },
  { art: 'kamera', names: ['Kamera von Opa', 'Messsucher-Kamera'], fake: false },
  { art: 'radio', names: ['Röhrenradio', 'Röhrenradio mit grünem Auge'], fake: false },
  { art: 'telefon', names: ['Wählscheiben-Telefon', 'Grünes Telefon (60er)'], fake: false },
  { art: 'globus', names: ['Leuchtglobus', 'Globus mit alten Grenzen'], fake: false },
  { art: 'zwerg', names: ['Gartenzwerg mit Laterne', 'Handbemalter Gartenzwerg'], fake: false },
  { art: 'leuchter', names: ['Silberner Kerzenleuchter', 'Dreiarmiger Leuchter'], fake: true },
  { art: 'taschenuhr', names: ['Goldene Taschenuhr', 'Taschenuhr mit Gravur'], fake: true },
  { art: 'trompete', names: ['Alte Trompete', 'Trompete mit Delle'], fake: false },
  { art: 'album', names: ['Briefmarkenalbum', 'Album mit Sammelbildern'], fake: false },
];

/** Sammel-Serien: drei gleichartige Teile, wer mehrere ersteigert, bekommt einen Bonus (`AUKTION.SET_BONUS`) */
export interface AuktionSerie {
  id: string;
  art: AuktionArt;
  /** Name eines Teils („Zwiebelmuster-Teller“) */
  name: string;
  /** Kurzname für enge Stellen */
  short: string;
  icon: string;
}

export const AUKTION_SERIEN: AuktionSerie[] = [
  { id: 'teller', art: 'teller', name: 'Zwiebelmuster-Teller', short: 'Teller', icon: '🍽️' },
  { id: 'zinn', art: 'zinn', name: 'Zinnsoldat', short: 'Zinnsoldaten', icon: '💂' },
  { id: 'tasse', art: 'tasse', name: 'Sammeltasse mit Goldrand', short: 'Sammeltassen', icon: '☕' },
];

export const serieById = (id: string | null | undefined) => AUKTION_SERIEN.find((s) => s.id === id) ?? null;

/** Urteil der Gutachterin (gleich nach dem Zuschlag bei einem Teil der Stücke, am Ende bei allen) */
export type AuktionVerdict = 'schatz' | 'fake' | 'plunder' | 'solide' | 'serie';

export const VERDICT_TEXT: Record<AuktionVerdict, string> = {
  schatz: 'ECHTER SCHATZ!',
  fake: 'FÄLSCHUNG!',
  plunder: 'PLUNDER!',
  solide: 'SOLIDE WARE',
  serie: 'SERIENTEIL',
};

/** Ein Fundstück im öffentlichen Zustand – Wert und Klasse erst in der Gutachter-Show */
export interface AuktionItem {
  idx: number;
  art: AuktionArt;
  name: string;
  /** Serie (`AUKTION_SERIEN`) oder null */
  set: string | null;
  /** Teil-Nummer in der Serie (1–3), sonst 0 */
  piece: number;
  status: 'wait' | 'now' | 'sold' | 'unsold';
  owner: string | null;
  price: number | null;
  /** Urteil der Gutachterin – gleich nach dem Zuschlag nur bei einem Teil der Stücke, in der Show bei allen */
  verdict: AuktionVerdict | null;
  /** Echter Wert – null, bis die Gutachter-Show das Stück aufdeckt */
  value: number | null;
}

/** Ergebnis einer Versteigerung (Phase `sold`) */
export interface AuktionResult {
  /** Höchstbietender (null = keiner hat geboten → Ladenhüter) */
  winner: string | null;
  price: number;
  /** Alle Gebote (Spieler ohne Gebot: 0) */
  bids: Record<string, number>;
  /** Gleichstand: unter diesen wurde gelost (sonst leer) */
  tie: string[];
}

/** Stand pro Spieler am Ende */
export interface AuktionTotal {
  cash: number;
  goods: number;
  bonus: number;
  total: number;
}

/**
 * bid = alle bieten verdeckt · sold = Gebote aufdecken, Zuschlag (ggf. Los, Urteil) ·
 * appraise = Gutachter-Show (Stück für Stück, dann Serien) · final = Endstand · over = Ende
 */
export type AuktionSub = 'bid' | 'sold' | 'appraise' | 'final' | 'over';

export interface AuktionState {
  sub: AuktionSub;
  /** Aktuelles Fundstück (1-basiert) */
  round: number;
  rounds: number;
  endsIn: number;
  players: string[];
  /** Kasse – öffentlich (Gebote und Zuschläge sieht ja jeder) */
  money: Record<string, number>;
  items: AuktionItem[];
  /** Serie dieses Spiels */
  set: string;
  /** Wer im aktuellen Fundstück schon geboten hat (ohne Beträge) */
  bidDone: string[];
  result: AuktionResult | null;
  /** Gutachter-Show: so viele Stücke sind aufgedeckt; `rounds + 1` = auch der Serien-Bonus */
  shown: number;
  /** Serien-Bonus pro Spieler – erst ab dem Serien-Schritt der Show */
  bonus: Record<string, number> | null;
  /** Endstand – erst in `final` */
  totals: Record<string, AuktionTotal> | null;
}

/** Art eines Hinweises: genauer Wert, Spanne, Mindest-/Höchstwert, „Fälschung/Plunder“, „echt“ */
export type AuktionHintKind = 'exact' | 'range' | 'min' | 'max' | 'fake' | 'echt';

/** Geheimer Hinweis zu einem Fundstück: der Wert liegt sicher in [lo, hi] (null = offen) */
export interface AuktionHint {
  /** Index in `items` */
  item: number;
  kind: AuktionHintKind;
  lo: number | null;
  hi: number | null;
}

export interface AuktionPrivate {
  round: number;
  sub: AuktionSub;
  /** Eigenes Gebot für das aktuelle Stück (null = noch nicht geboten) */
  bid: number | null;
  /** Eigene Hinweise zu allen Stücken des Spiels (stehen von Anfang an fest) */
  hints: AuktionHint[];
}

/** Hinweis passt zum Wert? (Tests, Bots) */
export const hintFits = (h: AuktionHint, value: number) => (h.lo === null || value >= h.lo) && (h.hi === null || value <= h.hi);

export const HINT_ICON: Record<AuktionHintKind, string> = { exact: '🔍', range: '📏', min: '⬆️', max: '⬇️', fake: '❌', echt: '✅' };

/** Hinweis als kurzer Text („zwischen 20 und 40 €“) – `fake` = Niete heißt bei dieser Sorte „Fälschung“ */
export function hintText(h: AuktionHint, fake = true): string {
  switch (h.kind) {
    case 'exact':
      return `Genau ${h.lo} € wert`;
    case 'range':
      return `Zwischen ${h.lo} und ${h.hi} € wert`;
    case 'min':
      return `Mindestens ${h.lo} € wert`;
    case 'max':
      return `Höchstens ${h.hi} € wert`;
    case 'fake':
      return fake ? 'Fälschung – fast nichts wert!' : 'Plunder – fast nichts wert!';
    case 'echt':
      return `Echt – mindestens ${h.lo} € wert`;
  }
}

/** Ist eine Niete dieser Sorte eine „Fälschung“ (sonst „Plunder“)? */
export const fakeWord = (art: AuktionArt) => AUKTION_KATALOG.find((k) => k.art === art)?.fake ?? false;

/** Serien-Bonus für eine Anzahl Teile */
export const setBonus = (pieces: number) => AUKTION.SET_BONUS[Math.max(0, Math.min(AUKTION.SET_BONUS.length - 1, pieces))];

/** Teile der Serie bei einem Spieler (aus dem öffentlichen Zustand) */
export const piecesOf = (items: AuktionItem[], id: string) => items.filter((it) => it.set && it.owner === id).length;

/** Betrag mit Euro-Zeichen („35 €“) */
export const euro = (n: number) => `${Math.round(n).toLocaleString('de-DE')} €`;
