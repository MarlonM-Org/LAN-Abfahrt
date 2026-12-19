import type { BowlingRoll, BowlingState } from '../../../shared/types';
import { BOWL, PIN_POS, scoreFrames } from '../../../shared/bowling';
import { type Screen, app, el, escapeHtml, handyMode, message, myColor, nameOf, q, send, store, tvHint } from '../core';
import { Pix } from '../../art/pix';
import { type BowlThrow, bowlSwingToThrow, bowlSwipeToThrow, wristTwist } from '../bowlingThrow';
import { mountThrowInput } from '../throwInput';
import { twistGauge } from '../twistGauge';
import { failFeedback, feedbackCard, forgetFeedback, lastFeedback, rememberFeedback } from '../motionFeedback';
import { bowlingFeedback } from '../throwFeedback';

const bowling = () => (store.state?.mini?.kind === 'bowling' ? store.state.mini.state : null);

export function pickBowling(s: BowlingState): Screen {
  const id = store.playerId!;
  if (!s.order.includes(id)) return ['spectate', message('Du schaust zu', 'Nächstes Spiel bist du dabei!')];
  if (s.sub === 'intro') {
    forgetFeedback('bowling');
    return ['bw-intro', message('Bowling!', `🎳 ${s.frames} Frames · reihum · 💥 10 Pins = Strike`)];
  }
  if (s.sub === 'over') return ['bw-over', () => buildWatch(true)];
  if (s.sub === 'aim' && s.turn === id) return [`bw-aim-${s.aimSeq}`, () => buildAim(s)];
  return ['bw-watch', () => buildWatch(false)];
}

// ------------------------------------------------------------------ Werfen

function buildAim(s: BowlingState) {
  const seq = s.aimSeq;
  const pinsLeft = s.rack.filter(Boolean).length;
  const root = el(`
    <h2>Du bist dran!</h2>
    <div class="top-row"><span>Frame ${s.frame + 1}/${s.frames} · Wurf ${s.ball + 1}</span><span class="bw-pins">${pinsLeft} Pins</span></div>
    ${handyMode() ? '<div class="bw-hrack"></div>' : ''}
    <div class="bw-startbox">
      <p class="label-left">Startposition</p>
      <div class="bw-start">
        <button class="small secondary bw-left">◀</button>
        <div class="bw-strip"><div class="bw-gutter l"></div><div class="bw-gutter r"></div><div class="bw-marker"></div></div>
        <button class="small secondary bw-right">▶</button>
      </div>
    </div>
    <div class="bw-area"></div>
  `);
  app.append(root);
  // Handy-Modus (kein TV): welche Pins noch stehen – fürs Zielen auf den Spare
  const rackSlot = root.querySelector('.bw-hrack');
  if (rackSlot) {
    const rp = pinRack();
    paintRack(rp, s.rack.map((up) => (up ? 'up' : 'none')));
    rackSlot.append(rp.canvas);
  }
  const area = q(root, '.bw-area');
  const strip = q(root, '.bw-strip');
  const marker = q(root, '.bw-marker');
  // Feedback zum letzten Wurf bleibt stehen, bis der nächste beginnt
  const card = feedbackCard();
  area.before(card.root);
  card.set(lastFeedback('bowling'));

  // Live-Anzeige der Handgelenk-Drehung (nur mit Sensor, sitzt über dem Schwung-Knopf)
  const col = myColor()?.hex;
  const gauge = twistGauge(col);

  // --- Startposition
  let start = 0;
  let lastSent = 0;
  let sendTimer: number | undefined;
  const setStart = (v: number) => {
    start = Math.max(-1, Math.min(1, Math.round(v * 20) / 20));
    marker.style.left = `${50 + start * 38}%`;
    gauge.setStart(start);
    const now = performance.now();
    clearTimeout(sendTimer);
    if (now - lastSent > 90) {
      lastSent = now;
      send('aim', { start });
    } else sendTimer = window.setTimeout(() => send('aim', { start }), 100);
  };
  marker.style.left = '50%';
  // Kugel in der eigenen Spielerfarbe – wie am Fernseher
  if (col) marker.style.background = `radial-gradient(circle at 35% 35%, rgba(255, 255, 255, 0.75) 0 3px, ${col} 4px)`;
  q(root, '.bw-left').addEventListener('click', () => setStart(start - 0.1));
  q(root, '.bw-right').addEventListener('click', () => setStart(start + 0.1));
  const fromPointer = (e: PointerEvent) => {
    const r = strip.getBoundingClientRect();
    setStart(((e.clientX - r.left) / r.width - 0.5) / 0.38);
  };
  strip.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    strip.setPointerCapture(e.pointerId);
    fromPointer(e);
  });
  strip.addEventListener('pointermove', (e) => strip.hasPointerCapture(e.pointerId) && fromPointer(e));

  // Live: Drehung der letzten Messwerte, höchstens einmal pro Bild
  let pending: Parameters<typeof wristTwist>[0] | null = null;
  const onSample = (samples: Parameters<typeof wristTwist>[0]) => {
    if (pending) return void (pending = samples);
    pending = samples;
    requestAnimationFrame(() => {
      const tw = wristTwist(pending ?? samples);
      pending = null;
      if (!input.thrown) gauge.set(tw.deg, tw.spin, true);
    });
  };

  // --- Wurf abschicken (genau einmal) – Schwung oder Wischen, siehe throwInput.ts
  const input = mountThrowInput(
    area,
    root,
    {
      ask: '📱 Wie echtes Bowling: Knopf halten, Arm schwingen, loslassen.',
      motionHint: '📱 Halten · schwingen · loslassen',
      padText: 'Kugel nach oben wischen!<br/>Schnell = hart · schräg = Richtung · im Bogen = Drall',
      swing: bowlSwingToThrow,
      swipe: bowlSwipeToThrow,
      motionWidget: gauge.root,
    },
    (t: BowlThrow, info) => {
      navigator.vibrate?.(40);
      send('throw', { seq, start, ...t });
      const fb = bowlingFeedback(t, info);
      rememberFeedback('bowling', fb);
      card.set(fb);
      q(root, '.bw-startbox').classList.add('hidden');
      area.innerHTML = '';
      area.append(el(`<div class="center"><h2>Wurf!</h2><p>${tvHint('Schau auf den Fernseher!')}</p></div>`));
    },
    {
      onStart: () => {
        card.dim();
        gauge.set(0, 0, true);
      },
      onFail: (reason, info) => {
        card.set(failFeedback(reason, info));
        gauge.set(0, 0, false);
      },
      onSample,
    },
  );
  const stopMotion = input.stop;

  return () => {
    const st = bowling();
    if (!st) return;
    if (st.sub !== 'aim' || st.aimSeq !== seq) stopMotion();
  };
}

// ------------------------------------------------------------------ Handy-Modus: Pin-Anzeige

type PinLook = 'up' | 'down' | 'none';

/**
 * Pin-Anzeige wie am TV über der Bahn (BowlingScene `drawRack`): dunkles Glas im Bernsteinrahmen, stehende Pins
 * leuchten, gerade gefallene pink, weggeräumte als Umriss. Kopfpin unten (Sicht des Werfers).
 */
function pinRack(): Pix {
  const p = new Pix(56, 40);
  p.canvas.className = 'bw-rack';
  return p;
}

function paintRack(p: Pix, pins: PinLook[]) {
  p.g.clearRect(0, 0, p.w, p.h);
  p.rect(0, 0, 56, 40, '#1a0e0a').rect(1, 1, 54, 38, '#e8742a').rect(2, 2, 52, 36, '#0f0806');
  for (let i = 0; i < 10; i++) {
    const x = 28 + (PIN_POS[i].x / BOWL.PIN_GAP) * 10;
    const y = 32 - ((PIN_POS[i].y - BOWL.PIN_Y) / 26.4) * 8;
    if (pins[i] === 'up') p.disc(x, y, 4.5, 'rgba(255, 226, 168, 0.25)').disc(x, y, 3, '#fff4dc');
    else if (pins[i] === 'down') p.disc(x, y, 4.5, 'rgba(255, 79, 163, 0.25)').disc(x, y, 3, '#ff4fa3');
    else p.disc(x, y, 2.5, '#5a3a2a').disc(x, y, 1.5, '#0f0806');
  }
}

/** Ergebnis eines Wurfs kurz (wie das Banner am TV) */
function rollText(r: BowlingRoll): string {
  if (r.mark === 'strike') return r.streak >= 3 ? `💥 STRIKE ×${r.streak}!` : r.streak === 2 ? '💥 DOPPEL-STRIKE!' : '💥 STRIKE!';
  if (r.mark === 'spare') return '✨ SPARE!';
  if (r.mark === 'gutter') return '🕳 Rinne …';
  if (r.mark === 'miss') return '😬 Daneben!';
  return `🎳 ${r.knocked} ${r.knocked === 1 ? 'Pin' : 'Pins'}`;
}

/**
 * Pin-Anzeige fürs Zuschauen ohne TV: steht still mit den stehenden Pins, spielt einen Wurf aus der Aufzeichnung ab
 * (Pins fallen zum Keyframe `downAt`). `onDone` = Wurf fertig abgespielt.
 */
function watchRack(slot: HTMLElement, onDone: () => void) {
  const rp = pinRack();
  const canvas = rp.canvas;
  slot.append(canvas);
  let seq = -1;
  let t0 = 0;
  let raf = 0;
  let rolling = false;
  let key = '';
  const still = (s: BowlingState) => {
    const pins: PinLook[] = s.rack.map((up) => (up ? 'up' : 'none'));
    const k = pins.join();
    if (k === key) return;
    key = k;
    paintRack(rp, pins);
  };
  const loop = () => {
    raf = 0;
    const s = bowling();
    if (!s || !canvas.isConnected) return;
    const tr = s.sub === 'roll' && s.last?.seq === seq ? s.last.track : null;
    const f = (performance.now() - t0) / 1000 / (tr?.dt ?? 1);
    if (tr) paintRack(rp, PIN_POS.map((_, i) => (!tr.pins[i] ? 'none' : tr.downAt[i] >= 0 && f >= tr.downAt[i] ? 'down' : 'up')));
    if (!tr || f >= tr.frames) {
      rolling = false;
      key = '';
      if (!tr) still(s);
      onDone();
      return;
    }
    raf = requestAnimationFrame(loop);
  };
  return {
    rolling: () => rolling,
    update(s: BowlingState) {
      if (s.sub === 'roll' && s.last?.track && s.last.seq !== seq) {
        seq = s.last.seq;
        t0 = performance.now();
        rolling = true;
      }
      if (rolling) {
        if (!raf) raf = requestAnimationFrame(loop);
        return;
      }
      // Nach dem Wurf bleibt das Bild stehen (pink = gerade gefallen), bis der Nächste zielt
      if (s.sub !== 'roll') still(s);
    },
  };
}

// ------------------------------------------------------------------ Zuschauen

const MARK_TEXT: Record<string, string> = { strike: 'STRIKE!', spare: 'SPARE!', gutter: 'Rinne …', miss: 'Daneben!' };

function nextPlayer(s: BowlingState): string | null {
  const i = s.order.indexOf(s.turn);
  for (let k = 1; k <= s.order.length; k++) {
    const id = s.order[(i + k) % s.order.length];
    const rolls = s.rolls[id] ?? [];
    if (scoreFrames(rolls, s.frames).frames[s.frames - 1].total === null) return id;
  }
  return null;
}

function buildWatch(over: boolean) {
  // Handy-Modus (kein TV): Pin-Anzeige unter der Überschrift, der Wurf läuft darauf ab
  const hm = handyMode() && !over;
  const root = el(`
    <div class="center bw-watch${hm ? ' bw-hwatch' : ''}">
      <h2 class="headline"></h2>
      <p class="sub"></p>
      ${hm ? '<div class="bw-hrack"></div>' : ''}
    </div>
    <div class="panel bw-board"></div>
  `);
  app.append(root);
  const board = q(root, '.bw-board');
  const card = feedbackCard();
  board.before(card.root);
  const rack = hm ? watchRack(q(root, '.bw-hrack'), () => update()) : null;
  let boardKey = '';
  const update = () => {
    const s = bowling();
    if (!s) return;
    rack?.update(s);
    const id = store.playerId!;
    const last = s.last;
    let head = '';
    let sub = '';
    if (over) {
      const totals = s.order.map((p) => scoreFrames(s.rolls[p], s.frames).total);
      const best = Math.max(...totals);
      const mine = scoreFrames(s.rolls[id], s.frames).total;
      head = mine === best ? 'Du hast gewonnen!' : 'Spiel vorbei!';
      sub = `Du hast ${mine} Pins.`;
    } else if (s.sub === 'roll' && last) {
      head = last.playerId === id ? 'Deine Kugel rollt …' : `${nameOf(last.playerId)} wirft …`;
      // Ohne TV fallen die Pins oben in der Anzeige – danach steht das Ergebnis da
      sub = tvHint('Schau auf den Fernseher!', rack?.rolling() ? '' : rollText(last));
    } else {
      const mineNext = s.turn !== id && nextPlayer(s) === id;
      head = mineNext ? 'Gleich bist du dran!' : `${nameOf(s.turn)} ist dran`;
      const lines = [];
      if (mineNext) lines.push(`Erst noch ${nameOf(s.turn)}.`);
      if (last) lines.push(`Zuletzt ${nameOf(last.playerId)}: ${MARK_TEXT[last.mark] ?? `${last.knocked} Pins`}`);
      sub = lines.join('\n');
    }
    q(root, '.headline').textContent = head;
    q(root, '.sub').textContent = sub;
    const fb = lastFeedback('bowling');
    if (fb !== card.current) card.set(fb);

    // Während die Kugel rollt, das Ergebnis noch nicht verraten (der TV bzw. die Pin-Anzeige zeigt es gleich)
    const rolls = { ...s.rolls };
    if (s.sub === 'roll' && last && (!rack || rack.rolling())) rolls[last.playerId] = rolls[last.playerId].slice(0, -1);
    const key = JSON.stringify([rolls, s.turn]);
    if (key === boardKey) return;
    boardKey = key;
    const rows = s.order
      .map((p) => ({ p, sc: scoreFrames(rolls[p], s.frames) }))
      .sort((a, b) => b.sc.total - a.sc.total);
    board.innerHTML = rows
      .map(({ p, sc }) => {
        const marks = sc.frames.map((f) => `<span class="bw-f">${f.marks.join('') || '·'}</span>`).join('');
        return `<div class="bw-row ${p === id ? 'me' : ''} ${p === s.turn && !over ? 'turn' : ''}"><span class="bw-name">${escapeHtml(nameOf(p).replace(/^Bot\s+/, ''))}</span><span class="bw-fs">${marks}</span><b>${sc.total}</b></div>`;
      })
      .join('');
  };
  return update;
}
