import {
  BLITZ,
  BLITZ_H,
  BLITZ_MICROS,
  BLITZ_SENSOR_IDS,
  BLITZ_W,
  BZ,
  type BlitzInput,
  type BlitzInputMap,
  type BlitzMicro,
  type BlitzState,
  type BlitzStroke,
  type BlitzVerdict,
  blitzEmpty,
  blitzJudge,
  inRect,
} from '../../../shared/blitz';
import { drawMicro, drawSpeedCard, drawTitleCard } from '../../art/blitz';
import { type Screen, app, el, escapeHtml, nameOf, q, send, store, tvHint } from '../core';
import { type MotionSample, enableMotion, motionSupport, onMotion, swingAcc, swingRot } from '../motion';
import { haptic } from '../haptic';
import { unlockAudio } from '../audio';

/**
 * Blitz-Chaos am Handy (hochkant): Kopfzeile mit Herzen/Punkten/Runde, Zeitbalken, darunter das Mikrospiel als
 * Pixel-Canvas (120 × 160, scharf hochskaliert) mit Befehl und Ergebnis-Stempel darüber. Ein einziger Screen für
 * das ganze Spiel (Key `bz-game`) – zwischen den Mikrospielen wird nur der Canvas neu belegt, nichts neu gebaut.
 *
 * Eingaben werden im Feld-Koordinatensystem mit Zeitstempel (ms seit Rundenbeginn am Handy) gesammelt; das Handy
 * rechnet mit `blitzJudge` sofort vor (✓/✗-Stempel) und schickt seinen Stand an den Server, sobald es selbst eine
 * Entscheidung sieht, alle 600 ms und am Ende. Der Server prüft und entscheidet. Sensor-Spiele (SCHÜTTELN, KIPPEN)
 * nutzen den Bewegungssensor, ohne Sensor (kein HTTPS, Desktop …) wird gerieben bzw. mit dem Daumen gekippt.
 */

const game = (): BlitzState | null => (store.state?.mini?.kind === 'blitz' ? store.state.mini.state : null);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;

// ------------------------------------------------------------------ Bewegungssensor (bleibt über Runden/Spiele)

/** unknown → (ask: iPhone braucht einen Tipp) → wait → live | none */
let sensor: 'unknown' | 'ask' | 'wait' | 'live' | 'none' = 'unknown';
let motion: MotionSample | null = null;
let shakeAcc = 0;
let shakeN = 0;

function shakeLevel(m: MotionSample) {
  return clamp(Math.max((swingAcc(m) - 2) / 14, (swingRot(m) - 80) / 700), 0, 1.5);
}

function listen() {
  sensor = 'wait';
  onMotion((m) => {
    if (m.ax || m.ay || m.az || m.rotAlpha || m.rotBeta || m.rotGamma) sensor = 'live';
    motion = { ...m };
    shakeAcc += shakeLevel(m);
    shakeN++;
  });
  window.setTimeout(() => {
    if (sensor === 'wait') sensor = 'none';
  }, 2500);
}

function initSensor() {
  if (sensor !== 'unknown') return;
  const s = motionSupport();
  if (s === 'ok') listen();
  else if (s === 'needs-permission') sensor = 'ask';
  else sensor = 'none';
}

// ------------------------------------------------------------------ Auswahl

export function pickBlitz(s: BlitzState): Screen {
  ensureStyle();
  const id = store.playerId!;
  const me = s.players[id];
  // Handy-Modus (kein TV): wer noch lebt, zeigt die Zuschauer-Leiste darunter – dort auch tippen
  if (!me) return ['spectate', () => info('Du schaust zu', tvHint('Blitz-Chaos läuft – schau auf den Fernseher!', 'Blitz-Chaos läuft – tipp unten, wer übrig bleibt!'))];
  if (s.sub === 'over') return ['bz-over', buildOver];
  if (!me.alive) return ['bz-out', buildOut];
  return ['bz-game', buildGame];
}

function info(title: string, sub: string) {
  app.append(el(`<div class="center"><h2>${escapeHtml(title)}</h2><p>${escapeHtml(sub)}</p></div>`));
  return null;
}

function buildOut() {
  const s = game();
  const me = s?.players[store.playerId!];
  app.append(
    el(`<div class="center bz-outbox"><h2>💔 RAUS!</h2><p>Runde ${me?.out ?? '?'} · ${me?.pts ?? 0} Punkte</p><p class="bz-dim">Tipp unten, wer übrig bleibt!</p></div>`),
  );
  haptic('bad');
  return null;
}

function buildOver() {
  const root = el(`<div class="center bz-outbox"><h2 class="bz-over-t"></h2><p class="bz-over-s"></p></div>`);
  app.append(root);
  return () => {
    const s = game();
    if (!s) return;
    const id = store.playerId!;
    const me = s.players[id];
    q(root, '.bz-over-t').textContent = s.winner === id ? '⚡ SIEG! ⚡' : me ? `Platz ${me.place ?? '?'}` : 'Vorbei!';
    q(root, '.bz-over-s').textContent = s.winner ? (s.winner === id ? 'Du hast das Blitz-Chaos überstanden!' : `${nameOf(s.winner)} gewinnt!`) : tvHint('Schau auf den Fernseher!', '🤝 Gleichstand an der Spitze!');
  };
}

// ------------------------------------------------------------------ Spiel

interface Ptr {
  x0: number;
  y0: number;
  t0: number;
  x: number;
  y: number;
  /** Laufende Wischspur (falls das Spiel wischt) */
  stroke: BlitzStroke | null;
  path: number;
}

const SWIPE_IDS = new Set(['fliege', 'putzen', 'kurbel']);
const TAP_CAP = (te: number) => Math.floor(1 + (20 * te) / 1000);

function buildGame() {
  initSensor();
  const root = el(`
    <div class="bz">
      <div class="bz-head"><span class="bz-lives"></span><span class="bz-round"></span><span class="bz-pts"></span></div>
      <div class="bz-bar"><i></i></div>
      <div class="bz-stage">
        <div class="bz-frame"><canvas class="bz-cv" width="${BLITZ_W}" height="${BLITZ_H}"></canvas>
          <div class="bz-cmd"><b></b><small></small></div>
          <div class="bz-stamp"></div>
        </div>
      </div>
      <div class="bz-foot"><button class="bz-sensor secondary hidden">📳 Sensor erlauben</button><span class="bz-note"></span></div>
    </div>
  `);
  app.append(root);
  const stage = q(root, '.bz-stage');
  const frame = q(root, '.bz-frame');
  const cv = q<HTMLCanvasElement>(root, '.bz-cv');
  const g = cv.getContext('2d')!;
  const cmdEl = q(root, '.bz-cmd');
  const stampEl = q(root, '.bz-stamp');
  const barEl = q(root, '.bz-bar > i');
  const noteEl = q(root, '.bz-note');
  const sensorBtn = q<HTMLButtonElement>(root, '.bz-sensor');

  // Canvas so groß wie möglich bei 3 : 4
  const fit = () => {
    const r = stage.getBoundingClientRect();
    const w = Math.max(120, Math.min(r.width, (r.height * 3) / 4));
    frame.style.width = `${Math.floor(w)}px`;
    frame.style.height = `${Math.floor((w * 4) / 3)}px`;
  };
  const ro = new ResizeObserver(fit);
  ro.observe(stage);
  fit();

  sensorBtn.addEventListener('click', async () => {
    unlockAudio();
    const ok = await enableMotion();
    if (ok) listen();
    else sensor = 'none';
    sensorBtn.classList.add('hidden');
  });

  // ---- Zustand des laufenden Mikrospiels
  let cur: BlitzMicro | null = null;
  let inp: BlitzInput = blitzEmpty('birnen');
  let phase: 'idle' | 'cmd' | 'play' | 'done' = 'idle';
  let t0 = 0;
  let frozenT = 0;
  let local: BlitzVerdict = 'open';
  let sentFinal = false;
  let lastSend = 0;
  let dirty = false;
  let touchMode = false;
  let beta0 = 0;
  let lastSample = -1000;
  let bucketPath = 0;
  let lastFingerX: number | null = null;
  let finger: { x: number; y: number } | null = null;
  let tilt: [number, number] | null = null;
  const ptrs = new Map<number, Ptr>();
  let stampKey = '';
  /** Der Server hat die Runde gewertet – sein Stempel gilt (nicht mehr die eigene Vorhersage) */
  let official = false;

  const elapsed = () => (phase === 'play' ? performance.now() - t0 : phase === 'done' ? Math.min(cur?.dur ?? 0, performance.now() - t0) : 0);

  const setupMicro = (m: BlitzMicro) => {
    cur = m;
    inp = blitzEmpty(m.id);
    if (m.id === 'flasche' || m.id === 'kugel') touchMode = sensor !== 'live';
    if (m.id === 'flasche') (inp as BlitzInputMap['flasche']).m = touchMode ? 'r' : 's';
    if (m.id === 'kugel') (inp as BlitzInputMap['kugel']).m = touchMode ? 't' : 's';
    phase = 'cmd';
    local = 'open';
    sentFinal = false;
    dirty = false;
    lastSend = 0;
    lastSample = -1000;
    bucketPath = 0;
    lastFingerX = null;
    tilt = null;
    stampKey = '';
    official = false;
    stampEl.className = 'bz-stamp';
    const meta = BLITZ_MICROS[m.id];
    q(cmdEl, 'b').textContent = meta.cmd;
    q(cmdEl, 'small').textContent = BLITZ_SENSOR_IDS.includes(m.id) && touchMode ? (meta.alt ?? meta.hint) : meta.hint;
    cmdEl.className = `bz-cmd on${m.boss ? ' boss' : ''}`;
    haptic('tick');
  };

  const startPlay = () => {
    if (!cur) return;
    phase = 'play';
    t0 = performance.now();
    shakeAcc = 0;
    shakeN = 0;
    beta0 = motion?.beta ?? 0;
    // Finger lag schon beim Start drauf (Toast halten)
    if (cur.id === 'toast' && ptrs.size) (inp as BlitzInputMap['toast']).d = 0;
    window.setTimeout(() => cmdEl.classList.remove('on'), 450);
  };

  const sendNow = (te: number) => {
    if (!cur) return;
    send('res', { seq: cur.seq, te: Math.round(clamp(te, 0, cur.dur)), i: inp });
    lastSend = performance.now();
    dirty = false;
  };

  const finish = (v: BlitzVerdict, te: number) => {
    if (sentFinal) return;
    sentFinal = true;
    local = v;
    sendNow(te);
    phase = 'done';
    frozenT = te;
    if (v === 'ok') haptic('win');
    else if (v === 'fail') haptic('bad');
  };

  // ---- Eingaben (Feld-Koordinaten)
  const toField = (e: PointerEvent) => {
    const r = cv.getBoundingClientRect();
    return { x: r1(((e.clientX - r.left) / r.width) * BLITZ_W), y: r1(((e.clientY - r.top) / r.height) * BLITZ_H) };
  };
  const now = () => Math.round(elapsed());
  const canPlay = () => phase === 'play' && !!cur && !sentFinal;

  cv.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    cv.setPointerCapture?.(e.pointerId);
    const p = toField(e);
    const t = now();
    const ptr: Ptr = { x0: p.x, y0: p.y, t0: t, x: p.x, y: p.y, stroke: null, path: 0 };
    ptrs.set(e.pointerId, ptr);
    finger = p;
    if (!canPlay() || !cur) return;
    const id = cur.id;
    const tapsOk = (n: number) => n < TAP_CAP(t);
    if (id === 'birnen' || id === 'knopf') {
      const a = (inp as BlitzInputMap['birnen']).taps;
      if (tapsOk(a.length)) {
        a.push([p.x, p.y, t]);
        dirty = true;
        haptic('tick');
      }
    } else if (id === 'ballon' || id === 'foto') {
      const a = (inp as BlitzInputMap['ballon']).taps;
      if (tapsOk(a.length) && (id !== 'foto' || !a.length)) {
        a.push(t);
        dirty = true;
        haptic(id === 'foto' ? 'tap' : 'tick');
      }
    } else if (SWIPE_IDS.has(id)) {
      const sw = (inp as BlitzInputMap['fliege']).sw;
      if (sw.length < 16) {
        ptr.stroke = [[p.x, p.y, t]];
        sw.push(ptr.stroke);
        dirty = true;
      }
    } else if (id === 'toast') {
      const tp = inp as BlitzInputMap['toast'];
      if (tp.d === null) {
        tp.d = t;
        dirty = true;
        haptic('tap');
      }
    } else if (id === 'groesser' || id === 'zaehlen' || id === 'farbe') {
      const pk = inp as BlitzInputMap['groesser'];
      if (pk.pick !== null || t < BLITZ.MIN_REACT_MS) return;
      const rects = id === 'groesser' ? BZ.CARDS : id === 'zaehlen' ? BZ.ANSWERS : BZ.SWATCHES.slice(0, cur.id === 'farbe' ? cur.p.opts.length : 4);
      const hit = rects.findIndex((r) => inRect(r, p.x, p.y));
      if (hit >= 0) {
        pk.pick = hit;
        pk.t = t;
        dirty = true;
        haptic('tap');
      }
    } else if (id === 'fangen') {
      lastFingerX = clamp(p.x, 0, BLITZ_W);
    }
  });

  cv.addEventListener('pointermove', (e) => {
    const ptr = ptrs.get(e.pointerId);
    if (!ptr) return;
    const p = toField(e);
    const d = Math.hypot(p.x - ptr.x, p.y - ptr.y);
    ptr.path += d;
    bucketPath += d;
    ptr.x = p.x;
    ptr.y = p.y;
    finger = p;
    if (!canPlay() || !cur) return;
    const t = now();
    if (ptr.stroke) {
      const last = ptr.stroke[ptr.stroke.length - 1];
      // Höchstens ~120 Punkte pro s und Strich, nicht doppelt
      if (t - last[2] >= 8 && Math.hypot(p.x - last[0], p.y - last[1]) >= 2 && ptr.stroke.length < 79) {
        ptr.stroke.push([p.x, p.y, t]);
        dirty = true;
      }
    }
    if (cur.id === 'fangen') lastFingerX = clamp(p.x, 0, BLITZ_W);
  });

  const up = (e: PointerEvent) => {
    const ptr = ptrs.get(e.pointerId);
    ptrs.delete(e.pointerId);
    if (!ptrs.size) finger = null;
    if (!ptr || !canPlay() || !cur) return;
    const t = now();
    const id = cur.id;
    if (ptr.stroke) {
      const last = ptr.stroke[ptr.stroke.length - 1];
      if (t > last[2] && Math.hypot(ptr.x - last[0], ptr.y - last[1]) >= 1 && ptr.stroke.length < 80) ptr.stroke.push([ptr.x, ptr.y, t]);
      dirty = true;
    } else if (id === 'toast') {
      const tp = inp as BlitzInputMap['toast'];
      if (tp.d !== null && tp.u === null) {
        tp.u = Math.max(tp.d, t);
        dirty = true;
      }
    } else if (id === 'socken') {
      const s = (inp as BlitzInputMap['socken']).s;
      const dx = ptr.x - ptr.x0;
      const dy = ptr.y - ptr.y0;
      let dir = 0;
      if (Math.abs(dx) >= BZ.SOCK_SWIPE && Math.abs(dx) > Math.abs(dy)) dir = Math.sign(dx);
      // Antippen eines Korbs geht auch
      else if (ptr.path < 6) dir = ptr.x < 45 ? -1 : ptr.x > 75 ? 1 : 0;
      const prev = s.length ? s[s.length - 1][1] : 0;
      if (dir && t - prev >= BLITZ.MIN_REACT_MS) {
        s.push([dir, t]);
        dirty = true;
        haptic('tick');
      }
    }
  };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  // Aufwärmrunde → echtes Spiel: gehaltene Finger loslassen
  const reset = () => ptrs.clear();
  window.addEventListener('input-reset', reset);

  // ---- Laufende Messungen (Sensor, Korb, Neigung) – jedes Bild
  const sampleTick = (t: number) => {
    if (!cur || phase !== 'play') return;
    if (cur.id === 'flasche') {
      const fl = inp as BlitzInputMap['flasche'];
      const idx = Math.floor(t / 100);
      while (fl.e.length < idx && fl.e.length < Math.floor(cur.dur / 100) + 1) {
        const v = touchMode ? bucketPath / 50 : shakeN ? shakeAcc / shakeN : 0;
        fl.e.push(Math.round(clamp(v, 0, 1.5) * 100) / 100);
        bucketPath = 0;
        shakeAcc = 0;
        shakeN = 0;
        dirty = true;
      }
    } else if (cur.id === 'kugel') {
      let tx = 0;
      let ty = 0;
      if (!touchMode && motion) {
        tx = clamp((motion.gamma ?? 0) / 22, -1, 1);
        ty = clamp(((motion.beta ?? 0) - beta0) / 22, -1, 1);
      } else {
        // Daumen-Kippen: Ziehen vom Aufsetzpunkt aus (wie ein Stick)
        const ptr = [...ptrs.values()][0];
        if (ptr) {
          tx = clamp((ptr.x - ptr.x0) / 18, -1, 1);
          ty = clamp((ptr.y - ptr.y0) / 18, -1, 1);
        }
      }
      tx = Math.round(tx * 100) / 100;
      ty = Math.round(ty * 100) / 100;
      tilt = [tx, ty];
      const s = (inp as BlitzInputMap['kugel']).s;
      const last = s[s.length - 1];
      if (t - lastSample >= BLITZ.SAMPLE_MS && (!last || Math.abs(last[0] - tx) > 0.02 || Math.abs(last[1] - ty) > 0.02)) {
        s.push([tx, ty, Math.round(t)]);
        lastSample = t;
        dirty = true;
      }
    } else if (cur.id === 'fangen' && lastFingerX !== null) {
      const s = (inp as BlitzInputMap['fangen']).s;
      const last = s[s.length - 1];
      if (t - lastSample >= BLITZ.SAMPLE_MS && (!last || Math.abs(last[0] - lastFingerX) >= 0.5)) {
        s.push([r1(lastFingerX), Math.round(t)]);
        lastSample = t;
        dirty = true;
      }
    }
  };

  // ---- Bildschleife
  const loop = () => {
    if (!cv.isConnected) {
      ro.disconnect();
      window.removeEventListener('input-reset', reset);
      return;
    }
    try {
      frame_();
    } catch (err) {
      console.error(err);
    }
    requestAnimationFrame(loop);
  };
  const frame_ = () => {
    const st = game();
    // Zwischen den Runden: Titelkarte (Countdown) bzw. Tacho („SCHNELLER!“)
    if (st?.sub === 'speed' || st?.sub === 'countdown' || !cur) {
      if (st?.sub === 'speed') drawSpeedCard(g, performance.now(), st.tempo);
      else drawTitleCard(g, performance.now(), st?.sub === 'countdown' ? 'GLEICH!' : '');
      barEl.style.width = '100%';
      return;
    }
    let t = 0;
    if (phase === 'play') {
      t = performance.now() - t0;
      sampleTick(t);
      const end = t >= cur.dur;
      const v = blitzJudge(cur, inp, Math.min(t, cur.dur), end);
      if (v !== 'open') finish(v, Math.min(t, cur.dur));
      else if (dirty && performance.now() - lastSend >= BLITZ.SEND_EVERY_MS) sendNow(t);
    } else if (phase === 'done') t = Math.min(cur.dur + 600, performance.now() - t0);
    const shown = phase === 'done' ? Math.max(t, frozenT) : t;
    drawMicro(g, cur, inp, shown, {
      finger: cur.id === 'fangen' ? (lastFingerX !== null ? { x: lastFingerX, y: 140 } : null) : finger,
      tilt,
      touch: touchMode,
      verdict: local,
    });
    const left = phase === 'play' ? 1 - t / cur.dur : phase === 'cmd' ? 1 : 0;
    barEl.style.width = `${Math.round(clamp(left, 0, 1) * 100)}%`;
    barEl.classList.toggle('low', left < 0.3);
    if (phase === 'done' && local !== 'open' && !official) showStamp(local === 'ok' ? 'ok' : 'fail', local === 'ok' ? '✓' : '✗', '');
  };
  requestAnimationFrame(loop);

  const showStamp = (cls: string, big: string, small: string) => {
    const key = `${cls}|${big}|${small}`;
    if (key === stampKey) return;
    stampKey = key;
    stampEl.innerHTML = `<b>${big}</b>${small ? `<small>${escapeHtml(small)}</small>` : ''}`;
    stampEl.className = `bz-stamp on ${cls}`;
  };

  // ---- Updater (bei jedem Zustand)
  let lastResultSeq = -1;
  return () => {
    const s = game();
    if (!s) return;
    const id = store.playerId!;
    const me = s.players[id];
    if (!me) return;
    // Kopfzeile
    q(root, '.bz-lives').innerHTML = s.practice ? '<i>ÜBUNG</i>' : `${'<b class="h on">♥</b>'.repeat(me.lives)}${'<b class="h">♥</b>'.repeat(Math.max(0, BLITZ.LIVES - me.lives))}`;
    q(root, '.bz-pts').textContent = `★ ${me.pts}`;
    q(root, '.bz-round').textContent = s.round ? `R${s.round}${s.tempo ? ' ' + '⚡'.repeat(s.tempo) : ''}` : '';
    // Sensor-Knopf (iPhone: braucht einen Tipp) nur, wenn gerade Zeit dafür ist – nicht mitten im Spiel
    const calm = s.sub === 'countdown' || s.sub === 'speed' || s.practice || (s.sub === 'cmd' && !!s.micro && BLITZ_SENSOR_IDS.includes(s.micro.id));
    sensorBtn.classList.toggle('hidden', sensor !== 'ask' || !calm);

    const m = s.micro;
    if (m && m.seq !== cur?.seq && (s.sub === 'cmd' || s.sub === 'play')) {
      setupMicro(m);
      if (s.sub === 'play') startPlay();
    } else if (m && cur && m.seq === cur.seq && s.sub === 'play' && phase === 'cmd') startPlay();
    // Runde vorbei: Eingabe zu, ggf. noch letzte Meldung
    if (cur && m?.seq === cur.seq && (s.sub === 'result' || s.sub === 'speed') && phase !== 'done') {
      if (phase === 'play' && !sentFinal) sendNow(Math.min(cur.dur, performance.now() - t0));
      phase = 'done';
      frozenT = cur.dur;
    }

    // Befehl / Zwischenansagen
    if (s.sub === 'countdown') {
      noteEl.textContent = sensor === 'ask' ? 'Für SCHÜTTELN/KIPPEN den Sensor erlauben' : '';
      cmdEl.className = 'bz-cmd on';
      q(cmdEl, 'b').textContent = s.endsIn > 0 ? 'GLEICH …' : 'LOS!';
      q(cmdEl, 'small').textContent = 'Befehl lesen, sofort loslegen!';
    } else if (s.sub === 'speed') {
      cmdEl.className = 'bz-cmd on speed';
      q(cmdEl, 'b').textContent = 'SCHNELLER!';
      q(cmdEl, 'small').textContent = `Tempo ${s.tempo + 1} – alles wird kürzer`;
      stampEl.className = 'bz-stamp';
      stampKey = '';
    } else noteEl.textContent = cur && BLITZ_SENSOR_IDS.includes(cur.id) ? (touchMode ? '👆 ohne Sensor: Finger benutzen' : '📳 Sensor an') : '';

    // Ergebnis der Runde vom Server
    if (s.sub === 'result' && m && lastResultSeq !== m.seq) {
      lastResultSeq = m.seq;
      official = true;
      if (me.v === 'ok') showStamp('ok', '✓', s.practice ? 'Geschafft!' : m.boss ? `+${BLITZ.BOSS_PTS} BOSS!` : '+1');
      else if (me.v === 'fail') {
        const lost = s.lost.includes(id);
        showStamp('fail', '✗', s.mercy ? 'Gnade – alle daneben!' : s.practice ? 'Übung – zählt nicht' : lost ? '−1 ♥' : '');
        if (lost) haptic([80, 40, 160]);
      } else if (me.away) showStamp('away', '⏸', 'ausgesetzt');
    }
  };
}

// ------------------------------------------------------------------ Stil

function ensureStyle() {
  if (document.getElementById('bz-style')) return;
  const st = document.createElement('style');
  st.id = 'bz-style';
  st.textContent = `
.bz { display: flex; flex-direction: column; gap: 6px; flex: 1; min-height: 0; user-select: none; -webkit-user-select: none; }
.bz-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 10px; color: var(--ink); min-height: 22px; }
.bz-lives { display: flex; gap: 3px; font-size: 18px; line-height: 1; }
.bz-lives i { font-style: normal; font-size: 9px; color: #fff4d6; background: #6a4aa0; padding: 4px 6px; border: 2px solid var(--outline); }
.bz-lives .h { color: #c9b8a0; font-weight: normal; text-shadow: 1px 1px 0 var(--outline); }
.bz-lives .h.on { color: #e8304a; }
.bz-round { font-size: 9px; color: var(--ink-soft); }
.bz-pts { font-size: 10px; color: #a06a08; }
.bz-bar { height: 10px; background: #2a2340; border: 2px solid var(--outline); overflow: hidden; }
.bz-bar > i { display: block; height: 100%; width: 100%; background: linear-gradient(180deg, #ffe680, #f0b030); }
.bz-bar > i.low { background: linear-gradient(180deg, #ff8a7a, #e0503f); }
.bz-stage { flex: 1; min-height: 200px; display: flex; align-items: center; justify-content: center; }
.bz-frame { position: relative; border: 3px solid var(--outline); box-shadow: 0 0 0 2px #6a4aa0, 0 4px 0 2px rgba(0,0,0,0.3); background: #1b1236; touch-action: none; }
.bz-cv { display: block; width: 100%; height: 100%; image-rendering: pixelated; image-rendering: crisp-edges; touch-action: none; -webkit-touch-callout: none; }
.bz-cmd { position: absolute; left: 0; right: 0; top: 34%; display: flex; flex-direction: column; align-items: center; gap: 10px; pointer-events: none; opacity: 0; transform: scale(0.6); transition: opacity 0.12s, transform 0.12s; }
.bz-cmd.on { opacity: 1; transform: scale(1); }
.bz-cmd b { font-size: clamp(16px, 7.2vw, 30px); font-weight: normal; color: #ffd25e; background: rgba(26,16,38,0.9); padding: 10px 10px; border: 3px solid #ffd25e; text-shadow: 2px 2px 0 #a8342a; text-align: center; max-width: 94%; line-height: 1.3; }
.bz-cmd small { font-size: 9px; color: #fff4d6; background: rgba(26,16,38,0.85); padding: 6px 8px; line-height: 1.6; text-align: center; max-width: 92%; }
.bz-cmd.boss b { color: #fff4d6; background: rgba(168,52,42,0.95); border-color: #ffd25e; animation: bz-shake 0.12s steps(2) infinite; }
.bz-cmd.boss b::before { content: 'BOSS · '; color: #ffd25e; }
.bz-cmd.speed b { color: #1a1026; background: #ffd25e; border-color: #1a1026; text-shadow: none; animation: bz-shake 0.1s steps(2) infinite; }
@keyframes bz-shake { 50% { transform: translate(2px, -1px); } }
.bz-stamp { position: absolute; right: 6%; top: 6%; display: flex; flex-direction: column; align-items: center; pointer-events: none; opacity: 0; transform: scale(2) rotate(-12deg); transition: opacity 0.1s, transform 0.14s; }
.bz-stamp.on { opacity: 1; transform: scale(1) rotate(-12deg); }
.bz-stamp b { font-size: 44px; font-weight: normal; line-height: 1; padding: 6px 12px; border: 4px solid currentColor; background: rgba(26,16,38,0.82); }
.bz-stamp small { font-size: 10px; margin-top: 6px; padding: 4px 6px; background: rgba(26,16,38,0.85); }
.bz-stamp.ok { color: #7ef08a; }
.bz-stamp.fail { color: #ff6a5a; }
.bz-stamp.away { color: #c9c2b0; }
.bz-foot { min-height: 18px; display: flex; align-items: center; justify-content: center; gap: 8px; font-size: 8px; color: var(--ink-soft); }
.bz-sensor { padding: 8px 10px; font-size: 9px; }
.bz-outbox h2 { color: #a8342a; }
.bz-dim { font-size: 9px; color: var(--ink-soft); }
`;
  document.head.append(st);
}
