import {
  BOTH_MS,
  ButtonDrill,
  ONB_KEY,
  ONB_NEW,
  ONB_STATIONS,
  type OnbResult,
  type OnbStation,
  STICK_SECTORS,
  ShakeCounter,
  StickCircle,
  TiltTask,
  onbAutoStart,
  onbNewDevice,
  zoomInfo,
} from '../../shared/onboarding';
import { LS, type Screen, app, avatarCanvas, el, me, q, socket, store, toast } from './core';
import { haptic } from './haptic';
import { enableMotion, motionSupport, onMotion, swingAcc } from './motion';
import { deviceOrient, orientExempt, setPseudoWanted } from './orientation';
import { pseudoLandscape, stickZone } from './stick';
import { tiltRoll } from './tilt';
import { unlockAudio } from './audio';

/**
 * Handy-Übung für neue Gäste (Onboarding): Beim ersten Beitritt eines neuen Geräts (localStorage leer) zeigt die Lobby statt
 * des Menüs eine kurze Übung, Bild statt Text – Stationen aus `ONB_STATIONS` (`shared/onboarding.ts`), jede hakt sich
 * selbst ab (Häkchen + Haptik):
 *   🕹️ Stick kreisen (`stickZone()` wie in den Spielen) · 🔘 tippen, tippen, halten · 📳 kippen + schütteln (holt die
 *   Sensor-Erlaubnis wie die Sensor-Spiele; ohne HTTPS/Erlaubnis überspringbar) · ↔️ quer halten mit zwei Daumen
 *   (Haltung über das dritte Tupel-Element, Lock/„Trotzdem spielen 🔄“ wie im Spiel, orientation.ts) · 🏁 Fertig mit Zoom-Check.
 *
 * - Läuft nur in der Lobby-Phase (pickScreen in main.ts fragt `onboardingScreen()`); der Spielstart wartet nicht darauf:
 *   Verlässt der Raum die Lobby, endet die Übung („später“) und das Handy ist ganz normal im Spiel.
 * - Server-Flag `player:onboarding` → `PlayerPublic.onboarding` → TV zeigt „🎓 übt noch“ an der Figur, die Handy-Liste ebenso.
 * - „Später“ oben rechts; jederzeit wieder über „🎓 Handy-Übung“ unten in der Lobby (`onboardingButton()`).
 * - Automatisierte Browser (Playwright) bekommen sie nur mit `?onboarding` in der Adresse (`onbAutoStart`).
 */

// ------------------------------------------------------------------ Zustand

let running = false;
/** Station (Index in ONB_STATIONS) */
let at = 0;
const results: Partial<Record<OnbStation, OnbResult>> = {};
/** Beim ersten Lobby-Besuch nach dem Beitritt einmal geprüft, ob die Übung von selbst startet */
let autoChecked = false;
/** Station gerade abgehakt – kurz das große Häkchen zeigen, dann weiter */
let advancing = false;
/** Sensor-Station: Ergebnis der Erlaubnis-Abfrage (iPhone) */
let sensorAsk: 'idle' | 'denied' = 'idle';
/** Zuletzt ans Server-Flag gesendet (gegen Spam), siehe syncFlag() */
let flagSent: boolean | null = null;
let flagAt = 0;

const rerender = () => window.dispatchEvent(new Event('kart-rerender'));

function readFlag(): { flag: string | null; ok: boolean } {
  try {
    return { flag: localStorage.getItem(ONB_KEY), ok: true };
  } catch {
    return { flag: null, ok: false };
  }
}
// Neues Gerät (noch nichts gespeichert) gleich beim Laden merken – die Übung kommt dann beim ersten Lobby-Besuch
try {
  if (onbNewDevice({ flag: localStorage.getItem(ONB_KEY), name: localStorage.getItem(LS.name), playerId: localStorage.getItem(LS.id) })) {
    localStorage.setItem(ONB_KEY, ONB_NEW);
  }
} catch {
  /* privater Modus */
}

function writeFlag(v: 'done' | 'later') {
  try {
    // „done“ bleibt, auch wenn jemand die Übung später nochmal abbricht
    if (v === 'later' && localStorage.getItem(ONB_KEY) === 'done') return;
    localStorage.setItem(ONB_KEY, v);
  } catch {
    /* privater Modus – dann eben nicht merken */
  }
}

/** Server soll wissen, ob wir üben (TV-Badge). Gleicht laufend ab – auch nach Wiederverbinden. */
function syncFlag(force = false) {
  const want = running && store.joined && store.state?.phase === 'lobby';
  const have = !!me()?.onboarding;
  const now = performance.now();
  if (!force && want === have) return;
  if (!force && flagSent === want && now - flagAt < 1500) return;
  if (!socket.connected) return;
  flagSent = want;
  flagAt = now;
  socket.emit('player:onboarding', want);
}

function begin() {
  running = true;
  at = 0;
  advancing = false;
  sensorAsk = 'idle';
  for (const k of Object.keys(results)) delete results[k as OnbStation];
  syncFlag(true);
}

function end(how: 'done' | 'later', msg?: string) {
  if (!running) return;
  running = false;
  advancing = false;
  writeFlag(how);
  syncFlag(true);
  if (msg) toast(msg);
  rerender();
}

/** Lobby-Knopf „🎓 Handy-Übung“: jederzeit von vorn */
export function startOnboarding() {
  autoChecked = true;
  begin();
  rerender();
}

// Spielstart (Raum verlässt die Lobby) → Übung endet, das Handy ist ganz normal im Spiel
socket.on('state', (l: { phase?: string }) => {
  if (!store.joined || l.phase === 'lobby') return;
  // Mitten in ein Spiel beigetreten: diesmal keine Übung (beim nächsten Laden des Handys wieder). Im Ergebnis
  // beigetreten: Die Übung kommt, sobald die Lobby da ist.
  if (l.phase !== 'results') autoChecked = true;
  if (running) end('later', '🎓 Spiel startet – Übung später in der Lobby');
});
// Neue Spielerliste: Flag ggf. nachziehen (z. B. nach Wiederverbinden hat der Server es vergessen)
socket.on('meta', () => requestAnimationFrame(() => syncFlag()));

/**
 * Für pickScreen() in der Lobby-Phase: Screen der Übung oder null (= normales Lobby-Menü).
 * Prüft beim ersten Mal, ob die Übung von selbst startet.
 */
export function onboardingScreen(): Screen | null {
  if (!autoChecked && store.joined) {
    autoChecked = true;
    const { flag, ok } = readFlag();
    const forced = new URLSearchParams(location.search).has('onboarding');
    if (onbAutoStart({ flag, storageOk: ok, webdriver: navigator.webdriver === true, forced })) begin();
  }
  if (!running) return null;
  const st = ONB_STATIONS[at];
  switch (st.id) {
    case 'stick':
      return ['onb-stick', () => buildStation(buildStick)];
    case 'knopf':
      return ['onb-knopf', () => buildStation(buildKnopf)];
    case 'sensor': {
      const mode = sensorMode();
      return [`onb-sensor-${mode}`, () => buildStation((stage) => buildSensor(stage, mode))];
    }
    case 'quer': {
      if (orientExempt()) return ['onb-quer-x', () => buildStation(buildQuerExempt)];
      const land = pseudoLandscape() || deviceOrient() === 'landscape';
      // Haltung „quer“: Android sperrt im Vollbild wie im Spiel, iPhone mit Drehsperre bekommt „Trotzdem spielen 🔄“
      return land ? ['onb-quer-l', buildQuerLand, 'landscape'] : ['onb-quer-p', () => buildStation(buildQuerTurn), 'landscape'];
    }
    case 'fertig':
      return ['onb-fertig', () => buildStation(buildFertig, true)];
  }
}

/** Station geschafft/übersprungen: Häkchen, Haptik, nach kurzer Pause die nächste */
function complete(result: OnbResult, stage?: HTMLElement | null) {
  if (advancing || !running) return;
  advancing = true;
  const id = ONB_STATIONS[at].id;
  results[id] = result;
  if (result === 'ok') haptic('win');
  else haptic('tap');
  const stamp = el(`<div class="ob-stamp ${result}"><span>${result === 'ok' ? '✓' : '»'}</span></div>`).firstElementChild!;
  (stage ?? document.querySelector('.ob-stage') ?? app).append(stamp);
  paintSteps();
  window.setTimeout(
    () => {
      advancing = false;
      if (!running || ONB_STATIONS[at].id !== id) return;
      at = Math.min(ONB_STATIONS.length - 1, at + 1);
      rerender();
    },
    result === 'ok' ? 750 : 250,
  );
}

// ------------------------------------------------------------------ Gerüst (hochkant)

/** Fortschritt: ein Feld je Station (✓ geschafft, – übersprungen, Rahmen = jetzt) */
function stepsHtml() {
  return `<div class="ob-steps">${ONB_STATIONS.map((s, i) => `<span class="ob-step" data-i="${i}">${s.icon}</span>`).join('')}</div>`;
}
function paintSteps() {
  document.querySelectorAll<HTMLElement>('.ob-step').forEach((e) => {
    const i = Number(e.dataset.i);
    const r = results[ONB_STATIONS[i].id];
    e.classList.toggle('now', i === at && !r);
    e.classList.toggle('ok', r === 'ok');
    e.classList.toggle('skip', r === 'skip');
  });
}

function headHtml() {
  return `<div class="ob-head"><span class="ob-cap" aria-hidden="true">🎓</span>${stepsHtml()}<button class="secondary small ob-later">Später</button></div>`;
}
function wireHead(root: ParentNode) {
  q(root, '.ob-later').addEventListener('click', () => end('later', '🎓 Übung später: unten in der Lobby'));
  paintSteps();
}

type StationBuild = (stage: HTMLElement) => (() => void) | null | void;

/** Station hat einen eigenen großen „Weiter ▶“ → den kleinen unten weglassen */
const dropSkip = (stage: HTMLElement) => stage.closest('.ob')?.querySelector('.ob-skip')?.remove();

function buildStation(fill: StationBuild, final = false): () => void {
  injectCss();
  const st = ONB_STATIONS[at];
  const root = el(`
    <div class="ob">
      ${headHtml()}
      <h2 class="ob-title">${st.icon} ${st.title}</h2>
      <div class="ob-stage"></div>
      ${final ? '' : '<button class="secondary small ob-skip">Weiter ▸</button>'}
    </div>
  `);
  const stage = q(root, '.ob-stage');
  app.append(root);
  wireHead(root);
  if (final) q(root, '.ob-later').classList.add('hidden');
  root.querySelector('.ob-skip')?.addEventListener('click', () => complete('skip', stage));
  const up = fill(stage) ?? null;
  return () => {
    syncFlag();
    up?.();
  };
}

// ------------------------------------------------------------------ 🕹️ Stick kreisen

function buildStick(stage: HTMLElement) {
  const dots = Array.from({ length: STICK_SECTORS }, (_, i) => {
    const a = (i / STICK_SECTORS) * Math.PI * 2;
    return `<i class="ob-dot" data-s="${i}" style="left:${50 + Math.cos(a) * 42}%;top:${50 + Math.sin(a) * 42}%"></i>`;
  }).join('');
  stage.append(
    el(`
      <div class="ob-compass">${dots}<div class="ob-me"></div></div>
      <div class="ob-zone"><span class="ob-ghost" aria-hidden="true">👆</span><span class="st-label">↻ kreisen</span></div>
    `),
  );
  const meBox = q(stage, '.ob-me');
  meBox.append(avatarCanvas(3, store.look));
  const zone = q(stage, '.ob-zone');
  const circle = new StickCircle();
  stickZone(
    zone,
    (x, y) => {
      meBox.style.transform = `translate(${x * 34}px, ${y * 34}px)`;
      zone.classList.add('touched');
      const s = circle.add(x, y);
      if (s === null) return;
      stage.querySelector(`.ob-dot[data-s="${s}"]`)?.classList.add('on');
      haptic('tick');
      if (circle.done) complete('ok', stage);
    },
    { step: 0.04, every: 16 },
  );
}

// ------------------------------------------------------------------ 🔘 tippen, tippen, halten

function buildKnopf(stage: HTMLElement) {
  stage.append(
    el(`
      <div class="ob-pips">
        <span class="ob-pip"><b>👆</b><small>tipp</small></span>
        <span class="ob-pip"><b>👆</b><small>tipp</small></span>
        <span class="ob-pip hold"><b>✊</b><small>halten</small><i class="ob-fill"></i></span>
      </div>
      <button class="big-btn ob-a">A</button>
    `),
  );
  const btn = q<HTMLButtonElement>(stage, '.ob-a');
  const pips = [...stage.querySelectorAll<HTMLElement>('.ob-pip')];
  const fill = q(stage, '.ob-fill');
  const drill = new ButtonDrill();
  let raf = 0;
  const paint = (f = 0) => {
    pips.forEach((p, i) => {
      p.classList.toggle('ok', i < drill.step);
      p.classList.toggle('now', i === drill.step);
    });
    fill.style.width = `${Math.round((drill.step >= 3 ? 1 : f) * 100)}%`;
  };
  const loop = () => {
    raf = 0;
    if (!btn.isConnected) return;
    const f = drill.hold(performance.now());
    paint(f);
    if (drill.done) {
      btn.classList.remove('held');
      return complete('ok', stage);
    }
    if (btn.classList.contains('held')) raf = requestAnimationFrame(loop);
  };
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (drill.done) return;
    try {
      btn.setPointerCapture(e.pointerId);
    } catch {
      /* egal */
    }
    unlockAudio();
    const before = drill.step;
    drill.down(performance.now());
    btn.classList.add('held');
    haptic(before < 2 ? 'tap' : 'tick');
    paint();
    if (before >= 2 && !raf) raf = requestAnimationFrame(loop);
  });
  const up = () => {
    if (!btn.classList.contains('held')) return;
    btn.classList.remove('held');
    drill.up(performance.now());
    paint();
    if (drill.done) complete('ok', stage);
  };
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('lostpointercapture', up);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  paint();
}

// ------------------------------------------------------------------ 📳 kippen + schütteln

type SensorMode = 'ask' | 'ok' | 'insecure' | 'none' | 'denied';

function sensorMode(): SensorMode {
  if (sensorAsk === 'denied') return 'denied';
  const s = motionSupport();
  return s === 'needs-permission' ? 'ask' : s === 'insecure' ? 'insecure' : s === 'unsupported' ? 'none' : 'ok';
}

function buildSensor(stage: HTMLElement, mode: SensorMode) {
  if (mode === 'ask') {
    stage.append(
      el(`
        <div class="ob-card">
          <div class="ob-phone wobble" aria-hidden="true"><i></i></div>
          <button class="btn-primary ob-allow">📳 Sensor erlauben</button>
          <p class="ob-note">Für Spiele mit Kippen &amp; Schütteln</p>
        </div>
      `),
    );
    // iPhone fragt nur aus einem echten Tipp heraus – click zählt
    q(stage, '.ob-allow').addEventListener('click', async () => {
      unlockAudio();
      const ok = await enableMotion();
      if (!ok) sensorAsk = 'denied';
      rerender();
    });
    return;
  }
  if (mode !== 'ok') {
    const [icon, line] =
      mode === 'insecure'
        ? ['🔒', 'Sensor geht nur über https://']
        : mode === 'denied'
          ? ['🚫', 'Sensor nicht erlaubt']
          : ['📵', 'Kein Sensor gefunden'];
    stage.append(
      el(`
        <div class="ob-card">
          <span class="ob-bigicon">${icon}</span>
          <p class="ob-line">${line}</p>
          <p class="ob-note">Kein Problem: Jedes Sensor-Spiel geht auch mit Tippen 👆</p>
          <button class="btn-primary ob-next">Weiter ▶</button>
        </div>
      `),
    );
    q(stage, '.ob-next').addEventListener('click', () => complete('skip', stage));
    dropSkip(stage);
    return;
  }
  stage.append(
    el(`
      <div class="ob-task ob-tilt">
        <p class="ob-tasktitle">📱 kippen</p>
        <div class="ob-level"><b class="ob-side l">◀</b><i class="ob-ball"></i><b class="ob-side r">▶</b></div>
      </div>
      <div class="ob-task ob-shake">
        <p class="ob-tasktitle">📳 schütteln</p>
        <div class="ob-shakerow"><span class="ob-cup">🎲</span><span class="ob-shakepips"><i></i><i></i><i></i><i></i></span></div>
      </div>
      <p class="ob-nosig hidden">📵 Kein Signal vom Sensor – einfach weiter ▸</p>
    `),
  );
  const ball = q(stage, '.ob-ball');
  const sideL = q(stage, '.ob-side.l');
  const sideR = q(stage, '.ob-side.r');
  const cup = q(stage, '.ob-cup');
  const shakePips = [...stage.querySelectorAll<HTMLElement>('.ob-shakepips i')];
  const nosig = q(stage, '.ob-nosig');
  const tilt = new TiltTask();
  const shake = new ShakeCounter();
  let got = false;
  let finished = false;
  const t0 = performance.now();
  const angle = () => screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0;
  const unsub = onMotion((m) => {
    if (!stage.isConnected) return unsub();
    // Ohne Sensor schicken manche Browser ein einziges leeres Ereignis (alles null → hier 0) – das ist kein Messwert
    if (!m.ax && !m.ay && !m.az && !m.beta && !m.gamma) return;
    got = true;
    nosig.classList.add('hidden');
    const roll = tiltRoll(m.beta, m.gamma, angle());
    const r = Math.max(-1, Math.min(1, roll / 35));
    ball.style.left = `${50 + r * 42}%`;
    const side = tilt.add(roll);
    if (side) {
      (side < 0 ? sideL : sideR).classList.add('on');
      haptic('tick');
      if (tilt.done) q(stage, '.ob-tilt').classList.add('done');
    }
    if (shake.add(swingAcc(m), m.t || performance.now())) {
      cup.classList.remove('wig');
      void cup.offsetWidth;
      cup.classList.add('wig');
      shakePips.forEach((p, i) => p.classList.toggle('on', i < shake.count));
      haptic('tick');
      if (shake.done) q(stage, '.ob-shake').classList.add('done');
    }
    if (!finished && tilt.done && shake.done) {
      finished = true;
      complete('ok', stage);
    }
  });
  return () => {
    // Nach 3 s ohne Messwert (Laptop, Sensor aus): Hinweis + „Weiter“ reicht
    if (!got && performance.now() - t0 > 3000) nosig.classList.remove('hidden');
  };
}

// ------------------------------------------------------------------ ↔️ quer halten

function buildQuerTurn(stage: HTMLElement) {
  stage.append(
    el(`
      <div class="ob-card">
        <div class="ob-phone turn" aria-hidden="true"><i></i></div>
        <p class="ob-line">Handy quer drehen ↻</p>
        <div class="ob-lock hidden">
          <p class="ob-note">Dreht sich nicht? Ausrichtungssperre im Kontrollzentrum aus 🔒 – oder:</p>
          <button class="secondary ob-pseudo">Trotzdem spielen 🔄<small>Anzeige wird gedreht – Sperre kann anbleiben</small></button>
        </div>
      </div>
    `),
  );
  q(stage, '.ob-pseudo').addEventListener('click', () => setPseudoWanted(true));
  const t0 = performance.now();
  const lock = q(stage, '.ob-lock');
  return () => {
    if (performance.now() - t0 > 4000) lock.classList.remove('hidden');
  };
}

function buildQuerExempt(stage: HTMLElement) {
  stage.append(
    el(`
      <div class="ob-card">
        <span class="ob-bigicon">💻</span>
        <p class="ob-line">Großer Bildschirm: jede Haltung passt</p>
        <button class="btn-primary ob-next">Weiter ▶</button>
      </div>
    `),
  );
  q(stage, '.ob-next').addEventListener('click', () => complete('ok', stage));
  dropSkip(stage);
}

/** Quer: Querlayout wie in den Spielen (`.lx`) – Stick links, Knopf rechts, beide Daumen gleichzeitig */
function buildQuerLand() {
  injectCss();
  const st = ONB_STATIONS[at];
  const root = el(`
    <div class="lx ob-lx">
      <div class="lx-head">${headHtml().replace('class="ob-head"', 'class="ob-head ob-head-lx"')}</div>
      <div class="lx-left ob-zone"><span class="ob-ghost still" aria-hidden="true">👍</span><span class="st-label">linker Daumen</span></div>
      <div class="lx-mid ob-stage">
        <p class="ob-tasktitle">${st.icon} ${st.title}</p>
        <div class="ob-thumbs"><span class="ob-thumb l">👍</span><b>+</b><span class="ob-thumb r">👍</span></div>
        <div class="ob-both"><i></i></div>
        <button class="secondary small ob-skip">Weiter ▸</button>
      </div>
      <div class="lx-right"><button class="big-btn ob-a">A</button></div>
    </div>
  `);
  app.append(root);
  wireHead(root);
  const stage = q(root, '.ob-stage');
  q(root, '.ob-skip').addEventListener('click', () => complete('skip', stage));
  const zone = q(root, '.ob-zone');
  const btn = q<HTMLButtonElement>(root, '.ob-a');
  const thumbL = q(root, '.ob-thumb.l');
  const thumbR = q(root, '.ob-thumb.r');
  const bar = q(root, '.ob-both i');
  stickZone(zone, () => undefined);
  let held = false;
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try {
      btn.setPointerCapture(e.pointerId);
    } catch {
      /* egal */
    }
    held = true;
    btn.classList.add('held');
    haptic('tap');
  });
  const up = () => {
    held = false;
    btn.classList.remove('held');
  };
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('lostpointercapture', up);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  let since = 0;
  let raf = 0;
  const loop = (now: number) => {
    raf = 0;
    if (!root.isConnected) return;
    const left = zone.classList.contains('st-active');
    thumbL.classList.toggle('on', left);
    thumbR.classList.toggle('on', held);
    zone.classList.toggle('touched', left);
    if (left && held) {
      if (!since) {
        since = now;
        haptic('tick');
      }
    } else since = 0;
    const f = since ? Math.min(1, (now - since) / BOTH_MS) : 0;
    bar.style.width = `${Math.round(f * 100)}%`;
    if (f >= 1) return complete('ok', stage);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return () => {
    syncFlag();
    if (!raf && root.isConnected && !advancing) raf = requestAnimationFrame(loop);
  };
}

// ------------------------------------------------------------------ 🏁 Fertig + Zoom-Check

const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function currentZoom() {
  const vv = window.visualViewport;
  return zoomInfo({
    screenW: screen.width,
    screenH: screen.height,
    innerW: window.innerWidth,
    vvScale: vv?.scale ?? 1,
    portrait: deviceOrient() === 'portrait' && !orientExempt() && !pseudoLandscape(),
  });
}

function buildFertig(stage: HTMLElement) {
  const rows = ONB_STATIONS.filter((s) => s.id !== 'fertig')
    .map((s) => {
      const r = results[s.id];
      return `<li class="${r ?? 'skip'}"><span>${s.icon}</span><b>${r === 'ok' ? '✓' : '–'}</b></li>`;
    })
    .join('');
  stage.append(
    el(`
      <div class="ob-card">
        <div class="ob-me big"></div>
        <ul class="ob-sum">${rows}<li class="ob-zoomrow"><span>🔍</span><b></b></li></ul>
        <div class="ob-zoomfix hidden">
          <p class="ob-line">🔍 Seite ist gezoomt: <b class="ob-zoompct"></b></p>
          <p class="ob-note">${isIOS() ? 'In der Adressleiste <b>aA</b> antippen → <b>100 %</b>' : 'Browser-Menü ⋮ → Einstellungen → Bedienungshilfen → Zoom <b>100 %</b>'}</p>
        </div>
        <button class="btn-primary ob-go">LOS GEHT'S!</button>
      </div>
    `),
  );
  q(stage, '.ob-me').append(avatarCanvas(5, store.look));
  q(stage, '.ob-go').addEventListener('click', () => end('done'));
  const zRow = q(stage, '.ob-zoomrow');
  const zFix = q(stage, '.ob-zoomfix');
  const zPct = q(stage, '.ob-zoompct');
  haptic('win');
  const check = () => {
    const z = currentZoom();
    const pct = Math.round((z.pinch > 1.05 ? z.pinch : z.page) * 100);
    zRow.className = `ob-zoomrow ${z.off ? 'warn' : 'ok'}`;
    q(zRow, 'b').textContent = z.off ? `${pct} %` : '100 % ✓';
    zFix.classList.toggle('hidden', !z.off);
    zPct.textContent = `${pct} %`;
  };
  check();
  // Zoom kann sich jederzeit ändern (Finger-Zoom, aA-Menü) – zoom.ts zeigt bei Finger-Zoom zusätzlich sein Overlay
  return check;
}

// ------------------------------------------------------------------ Lobby-Knopf

/** „🎓 Handy-Übung“ unten in der Lobby (neben „Charakter ändern“) */
export function onboardingButton(): HTMLElement {
  const done = readFlag().flag === 'done';
  const b = el(`<button class="secondary small ob-again">🎓 Handy-Übung${done ? '' : ' · 1 min'}</button>`).firstElementChild as HTMLButtonElement;
  b.addEventListener('click', startOnboarding);
  return b;
}

// ------------------------------------------------------------------ Stil (eigenes <style>, damit style.css unberührt bleibt)

let cssDone = false;
function injectCss() {
  if (cssDone) return;
  cssDone = true;
  const css = document.createElement('style');
  css.textContent = CSS;
  document.head.append(css);
}

const CSS = `
.ob { display: flex; flex-direction: column; gap: 10px; flex: 1; min-height: 0; }
.ob-head { display: flex; align-items: center; gap: 8px; min-width: 0; }
.ob-cap { font-size: 22px; line-height: 1; flex: none; }
.ob-steps { flex: 1; min-width: 0; display: flex; gap: 4px; }
.ob-step { position: relative; flex: 1 1 0; min-width: 0; height: 30px; display: flex; align-items: center; justify-content: center; font-size: 15px; line-height: 1;
  background: var(--paper-light); border: 2px solid var(--paper-dark); opacity: 0.55; }
.ob-step.now { opacity: 1; border: 3px solid var(--gold); box-shadow: 0 0 0 1px var(--wood-dark); animation: ob-glow 1.2s ease-in-out infinite; }
.ob-step.ok { opacity: 1; background: #d9f2c8; border-color: #2f7d32; }
.ob-step.ok::after, .ob-step.skip::after { position: absolute; right: -3px; bottom: -5px; font-size: 9px; line-height: 1; padding: 2px 2px 1px; border: 2px solid var(--outline); }
.ob-step.ok::after { content: '✓'; background: #46b04a; color: var(--btn-ink); }
.ob-step.skip::after { content: '–'; background: var(--paper-dark); color: var(--ink); }
@keyframes ob-glow { 50% { box-shadow: 0 0 0 3px rgba(240, 177, 58, 0.5); } }
.ob-later { flex: none; }
.ob-title { font-size: 12px; color: var(--red); }
.ob-stage { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 10px; }
.ob-skip { align-self: center; min-width: 150px; }
.ob-note { font-size: 8px; line-height: 1.7; color: var(--ink-soft); }
.ob-line { font-size: 10px; line-height: 1.7; color: var(--ink); }
.ob-bigicon { font-size: 44px; line-height: 1; text-align: center; }
.ob-card { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; flex: 1; text-align: center; }
.ob-card .btn-primary { min-width: 220px; }

/* Häkchen-Stempel beim Abhaken */
.ob-stamp { position: absolute; inset: 0; z-index: 5; display: flex; align-items: center; justify-content: center; pointer-events: none; }
.ob-stamp span { font-size: 64px; line-height: 1; padding: 10px 22px; color: var(--btn-ink); background: #46b04a; border: 4px solid var(--outline); box-shadow: 0 5px 0 var(--outline); animation: ob-stamp 0.35s cubic-bezier(0.2, 1.6, 0.4, 1); }
.ob-stamp.skip span { font-size: 40px; background: var(--paper-dark); }
@keyframes ob-stamp { from { transform: scale(2.2) rotate(-12deg); opacity: 0; } }

/* Stick */
.ob-compass { position: relative; width: 168px; height: 168px; margin: 0 auto; flex: none; border-radius: 50%; background: radial-gradient(circle, var(--paper-light) 0 58%, var(--paper-dark) 59% 61%, transparent 62%); }
.ob-dot { position: absolute; width: 18px; height: 18px; margin: -9px 0 0 -9px; border-radius: 50%; background: var(--paper-dark); border: 3px solid var(--wood-dark); transition: background 0.15s, transform 0.15s; }
.ob-dot.on { background: #46b04a; border-color: #1f5a22; transform: scale(1.25); }
.ob-me { position: absolute; left: 50%; top: 50%; width: 48px; height: 81px; margin: -40px 0 0 -24px; transition: transform 60ms linear; }
.ob-me canvas, .ob-me.big canvas { image-rendering: pixelated; display: block; }
.ob-me.big { position: static; margin: 0 auto; width: auto; height: auto; }
.ob-zone { flex: 1; min-height: 170px; }
.ob-ghost { position: absolute; left: 50%; top: 50%; margin: -14px 0 0 -12px; font-size: 26px; line-height: 1; pointer-events: none; animation: ob-orbit 1.6s linear infinite; }
.ob-ghost.still { animation: ob-press 1.2s ease-in-out infinite; }
.ob-zone.touched .ob-ghost, .ob-zone.st-active .ob-ghost { display: none; }
@keyframes ob-orbit { from { transform: rotate(0deg) translateX(40px) rotate(0deg); } to { transform: rotate(360deg) translateX(40px) rotate(-360deg); } }
@keyframes ob-press { 50% { transform: translateY(6px) scale(0.92); } }

/* Knopf */
.ob-pips { display: flex; justify-content: center; gap: 10px; }
.ob-pip { position: relative; overflow: hidden; width: 76px; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 8px 4px 6px; background: var(--paper-light); border: 3px solid var(--paper-dark); opacity: 0.6; }
.ob-pip b { font-weight: normal; font-size: 22px; line-height: 1; position: relative; z-index: 1; }
.ob-pip small { font-size: 7px; line-height: 1.4; color: var(--ink); position: relative; z-index: 1; }
.ob-pip.now { opacity: 1; border-color: var(--gold); }
.ob-pip.ok { opacity: 1; border-color: #2f7d32; background: #d9f2c8; }
.ob-pip .ob-fill { position: absolute; left: 0; top: 0; bottom: 0; width: 0; background: #9fe39a; }
.big-btn.ob-a { flex: 1; min-height: 200px; font-size: 40px; color: var(--btn-ink); text-shadow: none; background: var(--primary); touch-action: none;
  box-shadow: inset 0 5px 0 var(--primary-hi), inset 0 -7px 0 var(--primary-lo), 0 4px 0 var(--outline); -webkit-touch-callout: none; }
.big-btn.ob-a.held { transform: translateY(3px); filter: brightness(1.1); box-shadow: inset 0 -2px 0 rgba(0, 0, 0, 0.3), 0 1px 0 var(--outline); }

/* Sensor */
.ob-task { display: flex; flex-direction: column; gap: 8px; padding: 10px; background: var(--paper-light); border: 3px solid var(--paper-dark); }
.ob-task.done { border-color: #2f7d32; background: #d9f2c8; }
.ob-tasktitle { font-size: 10px; color: var(--ink); }
.ob-level { position: relative; height: 40px; border: 3px solid var(--wood-darker); border-radius: 20px; background: linear-gradient(90deg, #f3c8b8, var(--paper) 30% 70%, #f3c8b8); }
.ob-side { position: absolute; top: 50%; transform: translateY(-50%); font-weight: normal; font-size: 14px; color: var(--ink-soft); }
.ob-side.l { left: 10px; } .ob-side.r { right: 10px; }
.ob-side.on { color: #2f7d32; }
.ob-side.on::after { content: '✓'; margin-left: 2px; }
.ob-ball { position: absolute; top: 50%; left: 50%; width: 26px; height: 26px; margin: -13px 0 0 -13px; border-radius: 50%; background: radial-gradient(circle at 35% 35%, #fff 0 3px, var(--sea) 5px, #2d64a8); border: 2px solid var(--outline); transition: left 80ms linear; }
.ob-shakerow { display: flex; align-items: center; justify-content: center; gap: 16px; }
.ob-cup { font-size: 38px; line-height: 1; display: inline-block; }
.ob-cup.wig { animation: ob-wig 0.3s ease-in-out; }
@keyframes ob-wig { 25% { transform: rotate(-18deg); } 75% { transform: rotate(18deg); } }
.ob-shakepips { display: flex; gap: 6px; }
.ob-shakepips i { width: 16px; height: 16px; border: 3px solid var(--wood-dark); background: var(--paper-dark); }
.ob-shakepips i.on { background: #46b04a; border-color: #1f5a22; }
.ob-nosig { font-size: 8px; line-height: 1.6; color: var(--red); }
.ob-phone { width: 44px; height: 76px; margin: 14px; border: 5px solid var(--wood-darker); border-radius: 9px; position: relative; background: var(--paper-light); }
.ob-phone i { position: absolute; left: 50%; bottom: 4px; width: 10px; height: 4px; margin-left: -5px; background: var(--wood-darker); border-radius: 2px; }
.ob-phone.turn { animation: or-turn 1.8s ease-in-out infinite; }
.ob-phone.wobble { animation: ob-wobble 1.4s ease-in-out infinite; }
@keyframes ob-wobble { 20% { transform: rotate(-16deg); } 40% { transform: rotate(16deg); } 60% { transform: translateX(-6px); } 70% { transform: translateX(6px); } 80% { transform: translateX(-6px); } }
.ob-lock { display: flex; flex-direction: column; align-items: center; gap: 10px; animation: oc-in 0.3s ease-out; }
.ob-pseudo { display: flex; flex-direction: column; gap: 6px; align-items: center; }
.ob-pseudo small { font-size: 7px; line-height: 1.5; color: var(--ink); text-transform: none; }

/* Quer (Querlayout .lx) */
.ob-lx { --lx-l: 40%; --lx-r: 30%; }
.ob-head-lx { flex: 1; gap: 6px; }
.ob-head-lx .ob-cap { font-size: 16px; }
.ob-head-lx .ob-steps { flex: 0 1 auto; }
.ob-head-lx .ob-step { flex: none; width: 34px; height: 22px; font-size: 12px; }
.ob-head-lx .ob-step.ok::after, .ob-head-lx .ob-step.skip::after { font-size: 7px; bottom: -4px; }
.ob-head-lx .ob-later { min-height: 0; padding: 4px 8px; font-size: 8px; }
.ob-lx .ob-zone { min-height: 0; }
.ob-lx .ob-stage { gap: 8px; align-items: center; }
.ob-thumbs { display: flex; align-items: center; justify-content: center; gap: 8px; }
.ob-thumbs b { font-weight: normal; font-size: 14px; color: var(--ink-soft); }
.ob-thumb { font-size: 26px; line-height: 1; padding: 6px; border: 3px solid var(--paper-dark); background: var(--paper-light); opacity: 0.5; }
.ob-thumb.r { transform: scaleX(-1); }
.ob-thumb.on { opacity: 1; border-color: #2f7d32; background: #d9f2c8; }
.ob-both { width: 100%; height: 12px; border: 2px solid var(--wood-darker); background: var(--paper-dark); }
.ob-both i { display: block; height: 100%; width: 0; background: #46b04a; }
.ob-lx .ob-skip { min-width: 0; min-height: 0; padding: 6px 10px; font-size: 8px; }
.ob-lx .big-btn.ob-a { min-height: 0; font-size: 30px; }

/* Fertig */
.ob-sum { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; width: 100%; }
.ob-sum li { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 6px 2px; background: var(--paper-light); border: 3px solid var(--paper-dark); }
.ob-sum li span { font-size: 18px; line-height: 1; }
.ob-sum li b { font-weight: normal; font-size: 9px; color: var(--ink-soft); white-space: nowrap; }
.ob-sum li.ok { border-color: #2f7d32; background: #d9f2c8; }
.ob-sum li.ok b { color: #1f5a22; }
.ob-sum li.warn { border-color: var(--red); background: #f7d4c8; animation: shake 0.4s 2; }
.ob-sum li.warn b { color: var(--red); }
.ob-sum .ob-zoomrow b { font-size: 7px; }
.ob-zoomfix { display: flex; flex-direction: column; gap: 6px; padding: 10px; background: #f7d4c8; border: 3px solid var(--red); }
.ob-zoomfix b { color: var(--ink); }

/* Kleine Handys (iPhone SE & Co.): Kompass und Stick-Feld etwas kleiner, damit nichts scrollt */
@media (max-height: 620px) {
  .ob-compass { width: 136px; height: 136px; }
  .ob-zone { min-height: 140px; }
  .ob-title { font-size: 11px; }
  .big-btn.ob-a { min-height: 150px; }
}

/* Lobby-Knopf */
.ob-again { align-self: stretch; }
`;
