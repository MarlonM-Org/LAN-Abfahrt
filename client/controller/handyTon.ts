import { Synth } from '../music/player';
import { TonUhr } from '../host/rhythmusTon';
import { audio, unlockAudio } from './audio';
import { handyMode } from './core';

/**
 * Ton am Handy im Handy-Modus (unterwegs ohne TV, `handyMode()`): Garagen-Band und Gespräch spielen ihren Song dann
 * auf jedem Handy selbst – derselbe 8-Bit-Synth wie am TV (`client/music/player.ts`), geplant auf dieselbe Serverzeit
 * wie die fallenden Noten (`client/timesync.ts`). Mit TV bleibt das Handy stumm wie bisher.
 *
 * Zeit: `HandyUhr` ist die Ton-Uhr des TVs (`TonUhr`: stabile Zuordnung performance.now() → AudioContext-Zeit) minus
 * der Ausgabe-Verzögerung, die der Browser kennt (`outputLatency` + `baseLatency`). Der Ton kommt so zur Serverzeit
 * aus dem Lautsprecher – Handys am selben Tisch spielen zusammen, statt zu flattern. Was der Browser nicht kennt
 * (Bluetooth-Kopfhörer, Touch-Verzögerung), gleicht das Spiel selbst aus: die Band mit ihrer Selbst-Kalibrierung, das
 * Gespräch mit dem Soundcheck je Handy (Klick aus dem Handy, `RhythmPlayer.ton`).
 *
 * Freischalten: Browser spielen erst nach einer Berührung Ton – `tonAn()` in Klick-/pointerup-Handlern aufrufen
 * (`pointerdown` zählt bei Touch nicht als Freigabe). Lautsprecher-Knopf: `tonKnopf()`.
 */

const LS_STUMM = 'lanabfahrt.handyTon';

/** Ton-Uhr minus bekannte Ausgabe-Verzögerung: AudioContext-Zeit, zu der ein Ton zur Zeit `perf` hörbar wird */
export class HandyUhr extends TonUhr {
  constructor(private readonly ac: AudioContext) {
    super(ac);
  }

  /** Ausgabe-Verzögerung, die der Browser meldet (s, höchstens 0,3) */
  latenz(): number {
    const lat = (this.ac.outputLatency || 0) + (this.ac.baseLatency || 0);
    return Number.isFinite(lat) ? Math.min(0.3, Math.max(0, lat)) : 0;
  }

  override perfToAudio(perf: number): number {
    return super.perfToAudio(perf) - this.latenz();
  }
}

let strecke: { synth: Synth; uhr: HandyUhr } | null = null;
let stumm = (() => {
  try {
    return localStorage.getItem(LS_STUMM) === 'aus';
  } catch {
    return false;
  }
})();

/** Synth + Uhr am (freigeschalteten) AudioContext des Handys – null, solange noch keiner existiert */
export function handyTon(): { synth: Synth; uhr: HandyUhr } | null {
  const ctx = audio();
  if (!ctx) return null;
  if (strecke?.synth.ctx !== ctx) {
    const synth = new Synth(ctx);
    synth.setMuted(stumm);
    const uhr = new HandyUhr(ctx);
    strecke = { synth, uhr };
    // Die Uhr wird genauer, je öfter sie abgetastet wird (Sprünge von currentTime je Audio-Puffer)
    window.setInterval(() => uhr.sample(), 20);
  }
  return strecke;
}

/** Ton freischalten (aus einem Klick-/pointerup-Handler, sonst blockiert der Browser) */
export function tonAn() {
  unlockAudio();
  handyTon();
}

/** Läuft der Ton (freigeschaltet und nicht pausiert)? */
export const tonBereit = () => audio()?.state === 'running';

export const tonStumm = () => stumm;

export function setTonStumm(on: boolean) {
  stumm = on;
  strecke?.synth.setMuted(on);
  try {
    localStorage.setItem(LS_STUMM, on ? 'aus' : 'an');
  } catch {
    /* privater Modus – egal */
  }
}

/**
 * Lautsprecher-Knopf: Ton noch gesperrt → „🔊 TON AN“ (schaltet frei), sonst 🔊/🔇 (stumm schalten, z. B. wenn alle
 * am selben Tisch sitzen und ein Handy reicht). `big`: großer Knopf, der verschwindet, sobald der Ton läuft.
 */
export function tonKnopf(big = false) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = big ? 'secondary ht-big' : 'secondary ht-btn';
  el.addEventListener('click', (e) => {
    e.preventDefault();
    if (!tonBereit()) {
      tonAn();
      if (stumm) setTonStumm(false);
    } else setTonStumm(!stumm);
    update();
    // Freischalten (resume) dauert einen Moment
    window.setTimeout(update, 150);
    window.setTimeout(update, 600);
  });
  const update = () => {
    const on = tonBereit();
    const text = !on ? '🔊 TON AN' : stumm ? '🔇' : '🔊';
    if (el.textContent !== text) el.textContent = text;
    el.classList.toggle('off', !on || stumm);
    if (big) el.style.display = on ? 'none' : '';
  };
  update();
  return { el, update };
}

/** Etwas, das man stoppen kann (Song-Player, Soundcheck-Klick) */
export interface Stoppbar {
  stop(): void;
}

/**
 * Ton eines Screens: startet, sobald der Ton läuft (auch erst mitten im Song – `start` steigt dann selbst passend ein),
 * hört auf, wenn der Screen weg ist (`alive`) oder doch ein TV da ist. `start` plant auf `out` (Gain → Musik-Bus) und
 * liefert, was zu stoppen ist; null = nichts (mehr) zu spielen.
 */
export class HandyKlang {
  private laeuft: Stoppbar | null = null;
  private out: GainNode | null = null;
  private timer: number | undefined;
  private fertig = false;

  constructor(
    private alive: () => boolean,
    private start: (t: { synth: Synth; uhr: HandyUhr; out: GainNode }) => Stoppbar | null,
    private volume = 1.2,
  ) {
    this.timer = window.setInterval(() => this.check(), 100);
    // Erst nach dem Aufbau prüfen (der Screen hängt seine Elemente evtl. erst nach dem Konstruktor ein)
    queueMicrotask(() => this.check());
  }

  /** Ausgang des laufenden Tons (für Lautstärke/Filter je Spur), sonst null */
  get bus() {
    return this.laeuft ? this.out : null;
  }

  get spielt() {
    return !!this.laeuft;
  }

  private check() {
    if (!this.alive() || !handyMode()) return this.stop();
    if (this.laeuft || this.fertig || !tonBereit()) return;
    const t = handyTon();
    if (!t) return;
    const out = t.synth.ctx.createGain();
    out.gain.value = this.volume;
    out.connect(t.synth.musicBus);
    const s = this.start({ ...t, out });
    if (!s) {
      out.disconnect();
      this.fertig = true;
      return;
    }
    this.laeuft = s;
    this.out = out;
  }

  /** Ausblenden und aufräumen (endgültig) */
  stop() {
    this.fertig = true;
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
    const s = this.laeuft;
    const out = this.out;
    this.laeuft = null;
    this.out = null;
    s?.stop();
    if (out) {
      out.gain.setTargetAtTime(0, out.context.currentTime, 0.08);
      window.setTimeout(() => out.disconnect(), 600);
    }
  }
}
