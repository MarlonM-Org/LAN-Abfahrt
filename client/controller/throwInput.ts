/**
 * Wurf-Eingabe am Handy (Bowling, Boule …): Schwung mit dem Bewegungssensor (Knopf halten, schwingen, loslassen)
 * oder Wischen als Touch-Alternative. Die Wahl wird gespeichert und gilt für alle Wurfspiele.
 * Text-Diät 2: ausprobieren statt erklären – eine Frage „📱 Sensor?“, Knopf „✊ HALTEN“ → „💨 SCHWING!“,
 * Fehlgrund ein Wort und nur einmal (im Knopf bzw. im Wischfeld).
 */
import { el, q, toast } from './core';
import { type MotionSample, type SwingScale, enableMotion, motionSupport, onMotion } from './motion';
import { BOWL_SCALE, type BowlThrow, type SwipePoint, type ThrowResult, swingToThrow, swipeToThrow } from './bowlingThrow';
import { type ThrowInfo, motionInfo, swipeInfo } from './motionFeedback';

const PREF_KEY = 'lanabfahrt.bowlMode';
type Mode = 'motion' | 'touch' | 'ask';

export interface ThrowInputTexts {
  /** Text im Wisch-Feld (HTML erlaubt), Standard „⬆ wischen“ */
  padText?: string;
  /** zusätzliche CSS-Klasse für das Wisch-Feld */
  padClass?: string;
  /** Beschriftung des Sensor-Knopfs (HTML), Standard „✊ HALTEN“ */
  button?: string;
  /** Beschriftung, solange der Knopf gehalten wird (HTML), Standard „💨 SCHWING!“ */
  holding?: string;
  /** Umrechnung der Sensordaten (Standard: Bowling-Schwung) – z. B. Darts: kurzes Schnippen */
  swing?: (samples: MotionSample[]) => ThrowResult;
  /** Umrechnung der Wischgeste (Standard: Tempo = Stärke) – z. B. Flunkyball: Länge = Kraft */
  swipe?: (pts: SwipePoint[], padH: number) => ThrowResult;
  /** Skala von `swing` fürs Feedback (Standard: Bowling) */
  scale?: SwingScale;
  /** Zusatz-Anzeige über dem Schwung-Knopf (nur mit Sensor), z. B. Bowling: Live-Anzeige des Dralls */
  motionWidget?: HTMLElement;
}

/** Gemeinsame Sensor-Frage aller Wurf-/Schwung-Spiele (auch Angeln, Sekt, Ententeich, Wasserpistole, Minigolf) */
export const SENSOR_ASK = '📱 Sensor?';
export const SENSOR_ON = '📱 Mit Sensor';
export const SENSOR_TOAST = '⚠ Kein Sensor → 👆';
/** wie lange der Fehlgrund („Nochmal!“) im Knopf steht */
export const FAIL_SHOW_MS = 1200;

/** Rückmeldungen für die Feedback-Karte (siehe motionFeedback.ts) */
export interface ThrowInputHooks {
  /** Ein neuer Versuch beginnt (Knopf gedrückt / Finger aufs Wischfeld) */
  onStart?: () => void;
  /** Versuch zählte nicht als Wurf */
  onFail?: (reason: string, info: ThrowInfo) => void;
  /** Sensor: neuer Messwert, solange der Knopf gehalten wird (alle Werte seit dem Drücken) – z. B. für eine Live-Anzeige */
  onSample?: (samples: MotionSample[]) => void;
}

function initialMode(): Mode {
  const pref = localStorage.getItem(PREF_KEY);
  const sup = motionSupport();
  if (sup === 'insecure' || sup === 'unsupported' || pref === 'touch') return 'touch';
  if (pref === 'motion' && sup === 'ok') return 'motion';
  return 'ask';
}

/**
 * Baut die Wurf-Steuerung in `area` ein. `onThrow` wird genau einmal aufgerufen.
 * Rückgabe: stop() meldet den Bewegungssensor ab.
 */
export function mountThrowInput(
  area: HTMLElement,
  root: HTMLElement,
  texts: ThrowInputTexts,
  onThrow: (t: BowlThrow, info: ThrowInfo) => void,
  hooks: ThrowInputHooks = {},
) {
  let thrown = false;
  const doThrow = (t: BowlThrow, info: ThrowInfo) => {
    if (thrown) return;
    thrown = true;
    stopMotion();
    onThrow(t, info);
  };

  let unsub: (() => void) | null = null;
  const stopMotion = () => {
    unsub?.();
    unsub = null;
  };
  const show = (mode: Mode) => {
    stopMotion();
    area.innerHTML = '';
    if (mode === 'ask') showAsk();
    else if (mode === 'motion') showMotion();
    else showTouch();
  };

  const showAsk = () => {
    const box = el(`
      <div class="bw-ask">
        <p>${SENSOR_ASK}</p>
        <button class="bw-enable">${SENSOR_ON}</button>
        <button class="secondary small bw-touch">👆 Wischen</button>
      </div>
    `);
    q(box, '.bw-enable').addEventListener('click', async () => {
      const ok = await enableMotion();
      if (!ok) {
        toast(SENSOR_TOAST);
        localStorage.setItem(PREF_KEY, 'touch');
        return show('touch');
      }
      localStorage.setItem(PREF_KEY, 'motion');
      show('motion');
    });
    q(box, '.bw-touch').addEventListener('click', () => {
      localStorage.setItem(PREF_KEY, 'touch');
      show('touch');
    });
    area.append(box);
  };

  const btnText = texts.button ?? '✊ HALTEN';
  const showMotion = () => {
    const box = el(`
      <button class="big-btn bw-swing">${btnText}</button>
      <button class="secondary small bw-switch">👆 Wischen</button>
    `);
    area.append(box);
    const btn = q<HTMLButtonElement>(box, '.bw-swing');
    if (texts.motionWidget) btn.before(texts.motionWidget);
    let failTimer: number | undefined;
    let samples: MotionSample[] = [];
    let recording = false;
    let gotSample = false;
    unsub = onMotion((m) => {
      if (!root.isConnected) return stopMotion();
      if (m.t > 0 && (m.ax || m.ay || m.az || m.rotAlpha || m.rotBeta || m.rotGamma)) gotSample = true;
      if (recording) {
        samples.push({ ...m });
        hooks.onSample?.(samples);
      }
    });
    // Kommen gar keine Sensordaten (z. B. Laptop), auf Wischen umschalten
    window.setTimeout(() => {
      if (root.isConnected && !gotSample && !thrown && area.contains(btn)) {
        toast(SENSOR_TOAST);
        show('touch');
      }
    }, 1500);
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (thrown) return;
      btn.setPointerCapture(e.pointerId);
      clearTimeout(failTimer);
      samples = [];
      recording = true;
      btn.classList.add('holding');
      hooks.onStart?.();
      btn.innerHTML = texts.holding ?? '💨 SCHWING!';
      navigator.vibrate?.(15);
    });
    const release = () => {
      if (!recording) return;
      recording = false;
      btn.classList.remove('holding');
      btn.innerHTML = btnText;
      const r = (texts.swing ?? swingToThrow)(samples);
      const info = motionInfo(samples, texts.scale ?? BOWL_SCALE);
      if (r.ok) doThrow(r.t, { ...info, ...r.info });
      else {
        // Fehlgrund kurz im Knopf selbst („Nochmal!“), dann wieder „✊ HALTEN“
        btn.textContent = r.reason;
        failTimer = window.setTimeout(() => {
          if (!recording && btn.isConnected) btn.innerHTML = btnText;
        }, FAIL_SHOW_MS);
        hooks.onFail?.(r.reason, info);
      }
    };
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
    q(box, '.bw-switch').addEventListener('click', () => {
      localStorage.setItem(PREF_KEY, 'touch');
      show('touch');
    });
  };

  const showTouch = () => {
    const sup = motionSupport();
    const box = el(`
      <div class="swipe-pad bw-pad ${texts.padClass ?? ''}">
        <p class="pad-text">${texts.padText ?? '⬆ wischen'}</p>
        <div class="bw-ball"></div>
      </div>
      ${sup === 'ok' || sup === 'needs-permission' ? '<button class="secondary small bw-switch">📱 Sensor</button>' : ''}
    `);
    area.append(box);
    const pad = q(box, '.bw-pad');
    const ball = q(box, '.bw-ball');
    const text = q(box, '.pad-text');
    let pts: SwipePoint[] = [];
    let pid: number | null = null;
    let origin = { x: 0, y: 0 };
    pad.addEventListener('pointerdown', (e) => {
      if (thrown) return;
      e.preventDefault();
      pad.setPointerCapture(e.pointerId);
      pid = e.pointerId;
      pts = [{ x: e.clientX, y: e.clientY, t: e.timeStamp }];
      const r = pad.getBoundingClientRect();
      origin = { x: r.left, y: r.top };
      hooks.onStart?.();
    });
    pad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pid) return;
      pts.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
      ball.style.left = `${e.clientX - origin.x}px`;
      ball.style.top = `${e.clientY - origin.y}px`;
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pid) return;
      pid = null;
      pts.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
      ball.style.left = '';
      ball.style.top = '';
      const r = (texts.swipe ?? swipeToThrow)(pts, pad.clientHeight);
      const info = swipeInfo(pts);
      if (r.ok) doThrow(r.t, { ...info, ...r.info });
      else {
        text.textContent = r.reason;
        // bloßes Antippen braucht keine Auswertung
        if (pts.length > 2) hooks.onFail?.(r.reason, info);
      }
    };
    pad.addEventListener('pointerup', up);
    pad.addEventListener('pointercancel', up);
    box.querySelector('.bw-switch')?.addEventListener('click', async () => {
      const ok = motionSupport() === 'ok' ? true : await enableMotion();
      if (!ok) return toast(SENSOR_TOAST);
      localStorage.setItem(PREF_KEY, 'motion');
      show('motion');
    });
  };

  show(initialMode());
  return { stop: stopMotion, get thrown() { return thrown; } };
}
