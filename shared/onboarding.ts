/**
 * Handy-Übung für neue Gäste (Onboarding, `client/controller/onboarding.ts`): Stationen und die reinen Rechenregeln
 * dahinter – ohne DOM, damit `npm run test:onboarding` sie ohne Browser prüfen kann.
 *
 * Ablauf am Handy: Stick kreisen → Knopf tippen/halten → kippen + schütteln (holt dabei die Sensor-Erlaubnis) →
 * quer halten mit zwei Daumen → Fertig (mit Zoom-Check). Jede Station hakt sich selbst ab, sobald die Geste klappt.
 */

export type OnbStation = 'stick' | 'knopf' | 'sensor' | 'quer' | 'fertig';

export interface OnbStationInfo {
  id: OnbStation;
  /** Piktogramm in der Fortschrittsleiste */
  icon: string;
  /** Kurzer Titel (Großbuchstaben, Pixel-Schrift) */
  title: string;
}

export const ONB_STATIONS: OnbStationInfo[] = [
  { id: 'stick', icon: '🕹️', title: 'STICK KREISEN' },
  { id: 'knopf', icon: '🔘', title: 'KNOPF DRÜCKEN' },
  { id: 'sensor', icon: '📳', title: 'KIPPEN + SCHÜTTELN' },
  { id: 'quer', icon: '↔️', title: 'QUER HALTEN' },
  { id: 'fertig', icon: '🏁', title: 'FERTIG!' },
];

/** Ergebnis einer Station: geschafft oder übersprungen (z. B. kein Sensor, Handy dreht nicht) */
export type OnbResult = 'ok' | 'skip';

/**
 * localStorage-Schlüssel des Handys: `new` (neues Gerät, Übung steht noch aus), `done` (durchgespielt) bzw. `later`
 * (übersprungen oder vom Spielstart unterbrochen)
 */
export const ONB_KEY = 'lanabfahrt.onboarding';
export const ONB_NEW = 'new';

/**
 * Neues Gerät? Beim Laden der Seite noch gar nichts gespeichert (kein Name, keine Spieler-ID, kein Übungs-Eintrag) –
 * dann merkt sich das Handy sofort `new`, damit die Übung auch nach einem Neuladen vor dem ersten Beitritt noch kommt.
 * Handys, die schon vor der Übung mitgespielt haben, bekommen sie nicht ungefragt (Knopf in der Lobby reicht).
 */
export function onbNewDevice(o: { flag: string | null; name: string | null; playerId: string | null }): boolean {
  return !o.flag && !o.name && !o.playerId;
}

/**
 * Startet die Übung beim Betreten der Lobby von selbst? Nur auf einem neuen Gerät (Schlüssel `new`, lesbar).
 * Automatisierte Browser (Playwright, `navigator.webdriver`) bekommen sie nur mit `?onboarding` in der Adresse –
 * sonst landen Test-Skripte nach „Los geht's!“ nicht mehr in der Lobby.
 */
export function onbAutoStart(o: { flag: string | null; storageOk: boolean; webdriver: boolean; forced: boolean }): boolean {
  if (o.forced) return true;
  if (!o.storageOk || o.webdriver) return false;
  return o.flag === ONB_NEW;
}

// ------------------------------------------------------------------ Stick: einmal rundherum

/** So viele Richtungen muss der Stick einmal erreichen (8 = alle 45°) */
export const STICK_SECTORS = 8;
/** Mindest-Ausschlag, damit eine Richtung zählt */
export const STICK_MIN = 0.55;

/** Richtung des Sticks als Sektor 0…7 (0 = rechts, 2 = unten, 4 = links, 6 = oben – y zeigt wie am Bildschirm nach unten); zu wenig Ausschlag → null */
export function stickSector(x: number, y: number, min = STICK_MIN): number | null {
  if (!(Math.hypot(x, y) >= min)) return null;
  const step = (Math.PI * 2) / STICK_SECTORS;
  return (((Math.round(Math.atan2(y, x) / step) % STICK_SECTORS) + STICK_SECTORS) % STICK_SECTORS);
}

/** Sammelt erreichte Richtungen; fertig, wenn alle 8 einmal dran waren (Reihenfolge egal – Kreisen geht am schnellsten) */
export class StickCircle {
  readonly seen = new Set<number>();
  /** Liefert den Sektor, falls er neu ist (für Haptik/Aufleuchten), sonst null */
  add(x: number, y: number): number | null {
    const s = stickSector(x, y);
    if (s === null || this.seen.has(s)) return null;
    this.seen.add(s);
    return s;
  }
  get done() {
    return this.seen.size >= STICK_SECTORS;
  }
}

// ------------------------------------------------------------------ Knopf: tippen, tippen, halten

/** Wie lange der dritte Druck gehalten werden muss */
export const HOLD_MS = 900;

/** Schritte der Knopf-Station: 0, 1 = tippen, 2 = halten; 3 = fertig */
export class ButtonDrill {
  step = 0;
  private downAt = -1;
  /** Daumen drauf */
  down(t: number) {
    if (this.step >= 3) return;
    // Die ersten beiden Drücke sind Tipper; erst der dritte zählt als Halten
    if (this.step < 2) {
      this.step++;
      this.downAt = -1;
    } else this.downAt = t;
  }
  /** Daumen weg: Halten zu früh losgelassen → nochmal halten */
  up(t: number) {
    if (this.step === 2 && this.downAt >= 0 && t - this.downAt >= HOLD_MS) this.step = 3;
    this.downAt = -1;
  }
  /** Laufend aufrufen, solange gehalten wird: Füllstand 0…1 des Halte-Balkens; ab 1 ist der Schritt geschafft */
  hold(t: number): number {
    if (this.step !== 2 || this.downAt < 0) return this.step >= 3 ? 1 : 0;
    const f = Math.min(1, (t - this.downAt) / HOLD_MS);
    if (f >= 1) this.step = 3;
    return f;
  }
  get done() {
    return this.step >= 3;
  }
}

// ------------------------------------------------------------------ Sensor: kippen + schütteln

/** Ab so viel Grad Rollwinkel (wie ein Lenkrad) zählt „nach links/rechts gekippt“ */
export const TILT_DEG = 18;
/** Ab so viel Beschleunigung (ohne Schwerkraft, m/s²) zählt ein Ausschlag als Schütteln – wie im Mäxchen */
export const SHAKE_ACC = 9;
/** Mindestabstand zwischen zwei gezählten Ausschlägen */
export const SHAKE_GAP_MS = 120;
/** So viele Ausschläge braucht die Station */
export const SHAKE_NEED = 4;

/** −1 = links gekippt, 1 = rechts, 0 = dazwischen */
export function tiltSide(rollDeg: number, deg = TILT_DEG): -1 | 0 | 1 {
  return rollDeg <= -deg ? -1 : rollDeg >= deg ? 1 : 0;
}

/** Kipp-Aufgabe: einmal links und einmal rechts anstoßen */
export class TiltTask {
  left = false;
  right = false;
  /** Liefert die Seite, falls sie gerade neu erreicht wurde */
  add(rollDeg: number): -1 | 1 | null {
    const s = tiltSide(rollDeg);
    if (s === -1 && !this.left) return (this.left = true), -1;
    if (s === 1 && !this.right) return (this.right = true), 1;
    return null;
  }
  get done() {
    return this.left && this.right;
  }
}

/** Zählt kräftige Ausschläge (Schütteln) */
export class ShakeCounter {
  count = 0;
  private last = -Infinity;
  /** `acc` = Beschleunigung ohne Schwerkraft (m/s²), `t` in ms; true = als neuer Ausschlag gezählt */
  add(acc: number, t: number): boolean {
    if (!(acc >= SHAKE_ACC) || t - this.last < SHAKE_GAP_MS) return false;
    this.last = t;
    this.count++;
    return true;
  }
  get done() {
    return this.count >= SHAKE_NEED;
  }
}

// ------------------------------------------------------------------ Quer: zwei Daumen gleichzeitig

/** So lange müssen beide Daumen gleichzeitig liegen (Stick links + Knopf rechts) */
export const BOTH_MS = 400;

// ------------------------------------------------------------------ Zoom-Check

export interface ZoomInfo {
  /** Seitenzoom des Browsers (Safari „aA“, Chrome „Zoom“ in den Bedienungshilfen): 1 = normal, 1,25 = 125 % */
  page: number;
  /** Finger-Zoom (visualViewport.scale) */
  pinch: number;
  /** Etwas davon weicht spürbar ab → Hinweis anzeigen */
  off: boolean;
}

/**
 * Zoom aus den Maßen des Handys: Hochkant ist die Layout-Breite (`innerWidth`) bei 100 % genau die kurze
 * Bildschirmseite (`screen.width`/`height`, in CSS-Pixeln). Ist die Seite größer gezoomt, wird das Layout schmaler.
 * Quer oder auf Laptop/Tablet (`portrait` false) lässt sich das nicht sicher sagen → nur der Finger-Zoom zählt.
 */
export function zoomInfo(o: { screenW: number; screenH: number; innerW: number; vvScale: number; portrait: boolean }): ZoomInfo {
  const short = Math.min(o.screenW, o.screenH);
  const page = o.portrait && short > 0 && o.innerW > 0 ? Math.round((short / o.innerW) * 100) / 100 : 1;
  const pinch = o.vvScale > 0 ? Math.round(o.vvScale * 100) / 100 : 1;
  return { page, pinch, off: page > 1.1 || page < 0.9 || pinch > 1.05 };
}
