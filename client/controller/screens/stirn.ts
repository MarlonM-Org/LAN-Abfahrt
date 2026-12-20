import type { Team } from '../../../shared/types';
import { TEAM_INFO, otherTeam } from '../../../shared/flunky';
import {
  STIRN, STIRN_CATS, type StirnCat, type StirnMode, type StirnPrivate, type StirnState, stirnAutoRounds, stirnCatName, stirnPitch,
  stirnTally, stirnTiltInit, stirnTiltStep,
} from '../../../shared/stirn';
import { type Screen, app, el, escapeHtml, handyMode, message, nameOf, q, send, socket, store, tapButton, toast, tvHint } from '../core';
import { enableMotion, motionSupport } from '../motion';
import { haptic } from '../haptic';
import { audio, pluck, unlockAudio } from '../audio';

/**
 * Stirnraten am Handy:
 *   Setup     – VIP wählt Kategorien und Runden je Team, alle anderen sehen ihr Team
 *   Rater     – quer: „Du rätst!“, Steuerung wählen (Kippen/Tippen), LOS → das Display zeigt den Begriff groß nach außen.
 *               Kippen nach unten = erraten, nach oben = weiter; ohne Sensor blind tippen: Display-Hälfte links = ✓
 *               (an der Stirn liegt sie unter der rechten Hand), rechts = weiter
 *   Erklärer  – Begriff + große Knöpfe ✓ RICHTIG / ↷ WEITER (falls der Rater nicht kippt)
 *   Gegner    – Begriff zum Mitfiebern, Zuschauer-Leiste (Emotes)
 */

const cur = () => (store.state?.mini?.kind === 'stirn' ? store.state.mini.state : null);
const priv = (): StirnPrivate | null => (store.priv?.kind === 'stirn' ? store.priv.state : null);
const teamOf = (s: StirnState, id: string): Team | null => (s.teams.A.includes(id) ? 'A' : s.teams.B.includes(id) ? 'B' : null);
const MODE_KEY = 'lanabfahrt.stirnMode';
/** Symbol in Systemschrift (der Pixel-Font kennt ✓ ↷ ⬇ ⬆ ⏱ nicht und zeigt sie winzig) */
const sy = (c: string) => `<i class="sy">${c}</i>`;
/** So lange wartet eine Wertung auf den nächsten Begriff, bevor der aktuelle wieder als offen gilt */
const SENT_WAIT_MS = 1500;

/** Kippen möglich (Sensor da, über HTTPS – auf dem iPhone fragt LOS einmal nach der Erlaubnis)? */
const tiltPossible = () => {
  const sup = motionSupport();
  return sup === 'ok' || sup === 'needs-permission';
};

function storedMode(): StirnMode {
  let pref: string | null = null;
  try {
    pref = localStorage.getItem(MODE_KEY);
  } catch {
    /* privater Modus */
  }
  if (pref === 'tap') return 'tap';
  return tiltPossible() ? 'tilt' : 'tap';
}

function saveMode(m: StirnMode) {
  try {
    localStorage.setItem(MODE_KEY, m);
  } catch {
    /* egal */
  }
}

/** Wie der Rater in dieser Runde wertet (Sensor ohne Messwerte → Tippen) */
const face = { turn: -1, mode: 'tilt' as StirnMode };

export function pickStirn(s: StirnState, vip: boolean): Screen {
  ensureStyle();
  const id = store.playerId!;
  const team = teamOf(s, id);
  // Handy-Modus (kein TV): Zuschauer sehen Stand, Rater, Zeit und die schon gewerteten Begriffe (nie den offenen)
  if (!team) return handyMode() ? ['spectate-h', buildSpectate, 'any'] : ['spectate', message('Du schaust zu', tvHint('Stirnraten läuft – schau auf den Fernseher!'))];
  if (s.sub === 'over') return [`st-over${handyMode() ? '-h' : ''}`, buildOver];
  if (s.sub === 'setup') return vip ? ['st-setup-vip', buildSetupVip] : ['st-setup', buildSetupInfo];
  if (s.sub === 'done') return [`st-done-${s.turn}`, buildDone];
  if (s.rater === id) {
    if (s.sub === 'ready') return [`st-ready-${s.turn}`, buildReady, 'landscape'];
    return [`st-face-${s.turn}`, buildFace, 'landscape'];
  }
  if (team === s.active) return [`st-team-${s.turn}-${s.rater}`, buildTeam, 'any'];
  return [`st-watch-${s.turn}-${s.rater}`, buildWatch, 'any'];
}

// ---------------------------------------------------------------- Bausteine

function scoreHtml(s: StirnState) {
  return `<span class="st-sc st-A">${TEAM_INFO.A.dot} ${s.score.A}</span><span class="st-sc st-B">${s.score.B} ${TEAM_INFO.B.dot}</span>`;
}

function teamLine(s: StirnState, t: Team) {
  return s.teams[t].map((id) => escapeHtml(nameOf(id))).join(', ');
}

const secs = () => Math.max(0, Math.ceil((store.endsAt - performance.now()) / 1000));

/** Begriff so groß wie möglich in eine Fläche setzen (Press Start 2P: 1 em pro Zeichen) */
function fitWord(elWord: HTMLElement, word: string, maxW: number, maxH: number, maxPx = 72) {
  const words = word.split(' ');
  // Mehrwort-Begriffe auf höchstens zwei ausgewogene Zeilen
  let lines = [word];
  if (words.length > 1 && word.length > 11) {
    let best = [word];
    let bestLen = word.length;
    for (let k = 1; k < words.length; k++) {
      const a = words.slice(0, k).join(' ');
      const b = words.slice(k).join(' ');
      const len = Math.max(a.length, b.length);
      if (len < bestLen) {
        bestLen = len;
        best = [a, b];
      }
    }
    lines = best;
  }
  const longest = Math.max(...lines.map((l) => l.length));
  const px = Math.max(12, Math.floor(Math.min(maxPx, maxW / (longest * 1.02), maxH / (lines.length * 1.3))));
  elWord.innerHTML = lines.map((l) => escapeHtml(l)).join('<br>');
  elWord.style.fontSize = `${px}px`;
}

// ---------------------------------------------------------------- Setup

function buildSetupVip() {
  const s0 = cur()!;
  const root = el(`
    <div class="st st-setup">
      <h2>🙆 Stirnraten</h2>
      <div class="st-teams">
        <div class="st-tm st-tA"><b>${TEAM_INFO.A.dot} ${TEAM_INFO.A.name}</b><span>${teamLine(s0, 'A')}</span></div>
        <div class="st-tm st-tB"><b>${TEAM_INFO.B.dot} ${TEAM_INFO.B.name}</b><span>${teamLine(s0, 'B')}</span></div>
      </div>
      <p>Welche Begriffe? (Tippen = an/aus)</p>
      <div class="st-cats">${STIRN_CATS.map((c) => `<button class="secondary st-cat" data-c="${c.id}">${c.icon} ${escapeHtml(c.name)}</button>`).join('')}</div>
      <div class="st-rounds"><span>Runden je Team</span><button class="secondary small st-minus">−</button><b class="st-rn"></b><button class="secondary small st-plus">+</button></div>
      <p class="st-hint"></p>
      <button class="btn-primary st-go">LOS GEHT’S!</button>
    </div>
  `);
  app.append(root);
  // Optimistisch: eigene Auswahl sofort zeigen, der Server bestätigt
  let local: { cats: StirnCat[]; rounds: number } | null = null;
  let localAt = 0;
  const view = () => {
    const s = cur();
    if (!s) return null;
    if (local && performance.now() - localAt < 1500) return local;
    local = null;
    return { cats: s.cats, rounds: s.rounds };
  };
  const on = (cats: StirnCat[], c: StirnCat) => !cats.length || cats.includes(c);
  root.querySelectorAll<HTMLButtonElement>('.st-cat').forEach((b) =>
    b.addEventListener('click', () => {
      const v = view();
      if (!v) return;
      const c = b.dataset.c as StirnCat;
      const set = STIRN_CATS.map((x) => x.id).filter((x) => on(v.cats, x) !== (x === c));
      if (!set.length) return toast('Mindestens eine Kategorie bleibt an.');
      const cats = set.length === STIRN_CATS.length ? [] : set;
      local = { cats, rounds: v.rounds };
      localAt = performance.now();
      socket.emit('vip:mini', `cats:${cats.join(',')}`);
      haptic('tick');
      update();
    }),
  );
  const step = (d: number) => {
    const v = view();
    if (!v) return;
    const n = Math.max(STIRN.ROUNDS_MIN, Math.min(STIRN.ROUNDS_MAX, v.rounds + d));
    if (n === v.rounds) return;
    local = { cats: v.cats, rounds: n };
    localAt = performance.now();
    socket.emit('vip:mini', `rounds:${n}`);
    haptic('tick');
    update();
  };
  q(root, '.st-minus').addEventListener('click', () => step(-1));
  q(root, '.st-plus').addEventListener('click', () => step(1));
  q(root, '.st-go').addEventListener('click', () => {
    haptic('hit');
    socket.emit('vip:mini', 'go');
  });
  const update = () => {
    const s = cur();
    const v = view();
    if (!s || !v) return;
    root.querySelectorAll<HTMLButtonElement>('.st-cat').forEach((b) => b.classList.toggle('on', on(v.cats, b.dataset.c as StirnCat)));
    q(root, '.st-rn').textContent = String(v.rounds);
    const auto = stirnAutoRounds(s.teams.A.length, s.teams.B.length);
    const big = Math.max(s.teams.A.length, s.teams.B.length);
    const min = (v.rounds * 2 * 75) / 60;
    q(root, '.st-hint').textContent = `${v.rounds >= big ? 'Jeder rät mindestens einmal' : `${v.rounds} von ${big} raten je Team`} · ≈ ${Math.round(min)} min${v.rounds === auto ? '' : ` (empfohlen: ${auto})`}`;
  };
  update();
  return update;
}

function buildSetupInfo() {
  const s0 = cur()!;
  const t = teamOf(s0, store.playerId!)!;
  const mates = s0.teams[t].filter((id) => id !== store.playerId).map((id) => escapeHtml(nameOf(id)));
  const root = el(`
    <div class="st st-setup">
      <h2>🙆 Stirnraten</h2>
      <div class="st-myteam st-t${t}"><small>Du spielst in</small><b>${TEAM_INFO[t].dot} ${TEAM_INFO[t].name}</b><span>${mates.length ? `mit ${mates.join(', ')}` : ''}</span></div>
      <p>Gegner: ${TEAM_INFO[otherTeam(t)].dot} ${teamLine(s0, otherTeam(t))}</p>
      <p class="st-cats-info"></p>
      <p class="st-hint">Der VIP wählt gleich die Begriffe – dann geht’s los.</p>
    </div>
  `);
  app.append(root);
  const update = () => {
    const s = cur();
    if (!s) return;
    const cats = s.cats.length ? s.cats.map((c) => stirnCatName(c)).join(', ') : 'alle Kategorien';
    q(root, '.st-cats-info').textContent = `${cats} · ${s.rounds} Runden je Team`;
  };
  update();
  return update;
}

// ---------------------------------------------------------------- Rater: bereit machen

function buildReady() {
  const s = cur()!;
  const t = s.active;
  const sup = motionSupport();
  let mode = storedMode();
  const tiltNote = sup === 'insecure' ? 'nur über https://' : sup === 'unsupported' ? 'kein Sensor' : `${sy('⬇')} richtig · ${sy('⬆')} weiter`;
  const root = el(`
    <div class="st st-ready st-t${t}">
      <div class="st-r-left">
        <div class="st-r-head">${TEAM_INFO[t].dot} ${TEAM_INFO[t].name} · Runde ${s.turn}/${s.turns}</div>
        <h2>Du rätst!</h2>
        <p>Handy <b>quer an die Stirn</b>, Display zu den anderen. Dein Team erklärt – du rätst laut.</p>
        <div class="st-r-pic">🙆<i></i></div>
      </div>
      <div class="st-r-right">
        <div class="st-modes">
          <button class="secondary st-m" data-m="tilt" ${tiltPossible() ? '' : 'disabled'}>📱 Kippen<small>${tiltNote}</small></button>
          <button class="secondary st-m" data-m="tap">👆 Tippen<small>rechte Hand ${sy('✓')} · linke ${sy('↷')}</small></button>
        </div>
        <button class="btn-primary st-go">LOS!</button>
      </div>
    </div>
  `);
  app.append(root);
  const sync = () => root.querySelectorAll<HTMLButtonElement>('.st-m').forEach((b) => b.classList.toggle('on', b.dataset.m === mode));
  root.querySelectorAll<HTMLButtonElement>('.st-m').forEach((b) =>
    b.addEventListener('click', () => {
      mode = b.dataset.m as StirnMode;
      saveMode(mode);
      haptic('tick');
      sync();
    }),
  );
  sync();
  let sent = false;
  q(root, '.st-go').addEventListener('click', async () => {
    if (sent) return;
    sent = true;
    unlockAudio();
    haptic('hit');
    let m = mode;
    // iPhone: Erlaubnis für den Sensor muss aus diesem Tipp heraus kommen
    if (m === 'tilt' && !(await enableMotion())) {
      m = 'tap';
      toast('Kein Sensor-Zugriff – du tippst an der Stirn.');
    }
    face.turn = s.turn;
    face.mode = m;
    send('start', { turn: s.turn, mode: m });
  });
  return null;
}

// ---------------------------------------------------------------- Rater: Display an der Stirn

function buildFace() {
  const s0 = cur()!;
  const turn = s0.turn;
  if (face.turn !== turn) {
    // Neu geladen oder Bot-Start: Modus vom Server übernehmen
    face.turn = turn;
    face.mode = s0.mode === 'tap' || !tiltPossible() ? 'tap' : 'tilt';
  }
  const root = el(`
    <div class="st-face st-t${s0.active}">
      <div class="st-f-top"><span class="st-f-time"></span><span class="st-f-n"></span></div>
      <div class="st-f-mid"><b class="st-f-word"></b><small class="st-f-sub"></small></div>
      <div class="st-f-half st-f-ok"><span>${sy('✓')} RICHTIG</span></div>
      <div class="st-f-half st-f-skip"><span>WEITER ${sy('↷')}</span></div>
      <div class="st-f-flash"></div>
    </div>
  `);
  app.append(root);
  const box = q(root, '.st-face');
  const wordEl = q(root, '.st-f-word');
  const subEl = q(root, '.st-f-sub');
  const flash = q(root, '.st-f-flash');
  const timeEl = q(root, '.st-f-time');
  const nEl = q(root, '.st-f-n');
  let shownWord = '';
  let shownKey = '';
  /** Für diese Begriff-Nummer schon gewertet (wartet auf den nächsten Begriff) – verwirft der Server die Wertung
   *  (Teamkollege war schneller), gilt der Begriff nach SENT_WAIT_MS wieder als offen */
  let sentFor = 0;
  let sentAt = 0;
  let feedbackUntil = 0;
  let lastSec = -1;
  const tilt = stirnTiltInit();
  let gotSample = false;
  let unsub: (() => void) | null = null;

  const setMode = (m: StirnMode) => {
    face.mode = m;
    box.classList.toggle('tap', m === 'tap');
  };
  setMode(face.mode);

  const fire = (ok: boolean) => {
    const s = cur();
    const p = priv();
    if (!s || s.sub !== 'play' || !p || p.turn !== turn || !p.word || (sentFor === p.wordNo && performance.now() - sentAt < SENT_WAIT_MS)) return;
    sentFor = p.wordNo;
    sentAt = performance.now();
    send(ok ? 'hit' : 'pass', { turn, w: p.wordNo });
    haptic(ok ? 'win' : 'tap');
    // Ton nur, wenn LOS den Audio-Kontext schon entsperrt hat (kein neuer Kontext ohne Tipp)
    if (audio()) {
      if (ok) {
        pluck(784);
        setTimeout(() => pluck(1175), 90);
      } else pluck(294);
    }
    flash.textContent = ok ? 'RICHTIG!' : 'WEITER';
    flash.className = `st-f-flash show ${ok ? 'ok' : 'skip'}`;
    feedbackUntil = performance.now() + 650;
    update();
  };

  // Blind tippen: Display-Hälfte links = ✓ (liegt an der Stirn unter der rechten Hand), rechts = weiter
  tapButton(q(root, '.st-f-ok'), () => face.mode === 'tap' && fire(true));
  tapButton(q(root, '.st-f-skip'), () => face.mode === 'tap' && fire(false));

  if (face.mode === 'tilt') {
    const onOrient = (e: DeviceOrientationEvent) => {
      if (!root.isConnected) return stop();
      if (e.beta == null || e.gamma == null) return;
      if (!gotSample && e.beta === 0 && e.gamma === 0) return;
      gotSample = true;
      const r = stirnTiltStep(tilt, stirnPitch(e.beta, e.gamma), performance.now());
      if (r && cur()?.sub === 'play') fire(r === 'hit');
    };
    const stop = () => {
      window.removeEventListener('deviceorientation', onOrient);
      unsub = null;
    };
    window.addEventListener('deviceorientation', onOrient);
    unsub = stop;
    // Keine Messwerte (Laptop, Sensor gesperrt) → Tippen
    setTimeout(() => {
      if (root.isConnected && !gotSample && face.mode === 'tilt') {
        unsub?.();
        setMode('tap');
        update();
      }
    }, 1800);
  }

  const update = () => {
    if (!root.isConnected) {
      unsub?.();
      return;
    }
    const s = cur();
    const p = priv();
    if (!s) return;
    const now = performance.now();
    const sec = secs();
    const { ok } = stirnTally(s.log);
    nEl.innerHTML = `${sy('✓')} ${ok}`;
    let key: string;
    if (s.sub === 'countdown') {
      key = `c${sec}`;
      if (key !== shownKey) {
        wordEl.textContent = String(Math.max(1, sec));
        wordEl.style.fontSize = '96px';
        subEl.textContent = 'An die Stirn – Display nach außen!';
        timeEl.innerHTML = '';
        if (sec !== lastSec && sec >= 1 && sec <= 3) {
          if (audio()) pluck(523);
          haptic('tick');
        }
      }
      lastSec = sec;
    } else {
      timeEl.innerHTML = `${sy('⏱')} ${sec}`;
      if (sec !== lastSec && sec <= 5 && sec >= 1 && audio()) pluck(sec === 1 ? 988 : 659);
      lastSec = sec;
      const word = p && p.turn === turn ? p.word : null;
      const waiting = feedbackUntil > now || (!!p && sentFor === p.wordNo && now - sentAt < SENT_WAIT_MS);
      const armed = face.mode === 'tap' || tilt.armed;
      if (!waiting) flash.className = 'st-f-flash';
      if (!word) key = 'none';
      else if (waiting) key = 'wait';
      else if (!armed) key = 'arm';
      else key = `w${p!.wordNo}`;
      if (key !== shownKey) {
        if (key.startsWith('w') && word) {
          if (word !== shownWord) haptic('tick');
          shownWord = word;
          fitWord(wordEl, word, box.clientWidth - 32, box.clientHeight * 0.55);
          subEl.innerHTML = face.mode === 'tap' ? '' : `${sy('⬇')} richtig · ${sy('⬆')} weiter`;
        } else if (key === 'arm') {
          wordEl.textContent = '📱';
          wordEl.style.fontSize = '56px';
          subEl.textContent = gotSample ? 'Gerade an die Stirn halten …' : 'Sensor startet …';
        } else if (key === 'none') {
          wordEl.textContent = '…';
          wordEl.style.fontSize = '48px';
          subEl.textContent = '';
        }
      }
    }
    shownKey = key;
    box.classList.toggle('hurry', s.sub === 'play' && sec <= 10);
  };
  // Ohne Server-Update weiterlaufen lassen (Kippen braucht schnelle Rückmeldung)
  const tick = window.setInterval(() => {
    if (!root.isConnected) return window.clearInterval(tick);
    update();
  }, 80);
  update();
  return update;
}

// ---------------------------------------------------------------- Erklärer & Gegner

function buildTeam() {
  return buildSide(true);
}

function buildWatch() {
  return buildSide(false);
}

function buildSide(explain: boolean) {
  const s0 = cur()!;
  const turn = s0.turn;
  const t = s0.active;
  const rater = escapeHtml(nameOf(s0.rater));
  const root = el(`
    <div class="st st-side st-t${t}">
      <div class="st-top">${scoreHtml(s0)}<span class="st-time"></span></div>
      <p class="st-who">${explain ? `<b>${rater}</b> rät – erklärt!` : `${TEAM_INFO[t].dot} <b>${rater}</b> rät für ${TEAM_INFO[t].name}`}</p>
      <div class="st-card"><b class="st-word"></b><small class="st-catx"></small></div>
      <p class="st-rule">${explain ? 'Nicht das Wort sagen – keine Teilwörter!' : 'Psst – nicht verraten!'}</p>
      ${explain ? `<div class="st-btns"><button class="st-ok">${sy('✓')} RICHTIG!</button><button class="secondary st-skip">${sy('↷')} WEITER</button></div>` : ''}
      <p class="st-tally"></p>
    </div>
  `);
  app.append(root);
  const wordEl = q(root, '.st-word');
  const catEl = q(root, '.st-catx');
  const card = q(root, '.st-card');
  let shown = '';
  let sentFor = 0;
  let sentAt = 0;
  const pending = (p: StirnPrivate | null) => !!p && sentFor === p.wordNo && performance.now() - sentAt < SENT_WAIT_MS;
  const press = (ok: boolean) => {
    const s = cur();
    const p = priv();
    if (!s || s.sub !== 'play' || !p?.word || pending(p)) return;
    sentFor = p.wordNo;
    sentAt = performance.now();
    send(ok ? 'hit' : 'pass', { turn, w: p.wordNo });
    haptic(ok ? 'win' : 'tap');
  };
  const okBtn = root.querySelector<HTMLButtonElement>('.st-ok');
  const skipBtn = root.querySelector<HTMLButtonElement>('.st-skip');
  if (okBtn) tapButton(okBtn, () => press(true));
  if (skipBtn) tapButton(skipBtn, () => press(false));
  const update = () => {
    const s = cur();
    const p = priv();
    if (!s) return;
    q(root, '.st-top').innerHTML = `${scoreHtml(s)}<span class="st-time">${s.sub === 'play' ? `${sy('⏱')} ${secs()}` : ''}</span>`;
    const { ok, skip } = stirnTally(s.log);
    q(root, '.st-tally').innerHTML = s.sub === 'play' || s.log.length ? `${sy('✓')} ${ok} erraten · ${sy('↷')} ${skip} weiter` : '';
    let key: string;
    if (s.sub === 'ready') key = 'ready';
    else if (s.sub === 'countdown') key = `c${secs()}`;
    else key = p?.word ? `w${p.wordNo}` : 'none';
    if (key !== shown) {
      shown = key;
      card.classList.toggle('live', key.startsWith('w'));
      if (s.sub === 'ready') {
        wordEl.textContent = '…';
        wordEl.style.fontSize = '';
        catEl.textContent = `${nameOf(s.rater)} hält gleich das Handy an die Stirn`;
      } else if (s.sub === 'countdown') {
        wordEl.textContent = String(Math.max(1, secs()));
        wordEl.style.fontSize = '40px';
        catEl.textContent = 'Gleich geht’s los!';
      } else if (p?.word) {
        fitWord(wordEl, p.word, Math.max(160, card.clientWidth - 24), 120, 40);
        catEl.textContent = stirnCatName(s.cat);
        card.classList.remove('pop');
        void card.offsetWidth;
        card.classList.add('pop');
      }
    }
    const live = s.sub === 'play' && !!p?.word && !pending(p);
    if (okBtn) okBtn.disabled = !live;
    if (skipBtn) skipBtn.disabled = !live;
  };
  update();
  return update;
}

// ---------------------------------------------------------------- Auflösung & Ende

function buildDone() {
  const s = cur()!;
  const t = s.active;
  const { ok, skip } = stirnTally(s.log);
  const rows = s.log
    .map((e) => `<li class="${e.ok === true ? 'ok' : e.ok === false ? 'skip' : 'time'}"><i>${e.ok === true ? '✓' : e.ok === false ? '↷' : '⏱'}</i>${escapeHtml(e.word)}</li>`)
    .join('');
  const root = el(`
    <div class="st st-done st-t${t}">
      <div class="st-top">${scoreHtml(s)}<span>Runde ${s.turn}/${s.turns}</span></div>
      <h2>${escapeHtml(nameOf(s.rater))}: ${ok} erraten!</h2>
      <p>${TEAM_INFO[t].name} +${ok}${skip ? ` · ${skip}× weiter` : ''}</p>
      <ul class="st-list">${rows || '<li class="time"><i>·</i>Kein Begriff</li>'}</ul>
      <p class="st-hint">${s.turn >= s.turns ? 'Gleich kommt das Ergebnis …' : 'Gleich ist das andere Team dran.'}</p>
    </div>
  `);
  app.append(root);
  haptic(ok ? 'win' : 'tap');
  return null;
}

function buildOver() {
  const s = cur()!;
  const win: Team | null = s.score.A > s.score.B ? 'A' : s.score.B > s.score.A ? 'B' : null;
  const root = el(`
    <div class="st st-done">
      <h2>${win ? `${TEAM_INFO[win].dot} ${TEAM_INFO[win].name} gewinnt!` : 'Unentschieden!'}</h2>
      <div class="st-final">${scoreHtml(s)}</div>
      <p>${escapeHtml(tvHint('Schau auf den Fernseher …', s.best ? `🏆 ${nameOf(s.best.id)} · ${s.best.n} in einer Runde` : 'Gleich kommt das Ergebnis …'))}</p>
    </div>
  `);
  app.append(root);
  return null;
}

/** Handy-Modus: Zuschauer ohne Team – wie die TV-Ansicht, aber ohne den offenen Begriff (der kommt erst gewertet) */
function buildSpectate() {
  const root = el(`
    <div class="st st-side st-spec">
      <div class="st-top"></div>
      <h2>Du schaust zu</h2>
      <p class="st-who"></p>
      <p class="st-tally"></p>
      <ul class="st-list"></ul>
    </div>
  `);
  app.append(root);
  let key = '';
  return () => {
    const s = cur();
    if (!s) return;
    q(root, '.st-top').innerHTML = `${scoreHtml(s)}<span class="st-time">${s.sub === 'play' ? `${sy('⏱')} ${secs()}` : s.turn ? `Runde ${s.turn}/${s.turns}` : ''}</span>`;
    const k = JSON.stringify([s.sub, s.turn, s.rater, s.active, s.log.length, s.cat, nameOf(s.rater)]);
    if (k === key) return;
    key = k;
    const box = q(root, '.st-spec');
    box.classList.toggle('st-tA', s.turn > 0 && s.active === 'A');
    box.classList.toggle('st-tB', s.turn > 0 && s.active === 'B');
    const cat = s.sub === 'play' && s.cat ? ` · ${stirnCatName(s.cat)}` : '';
    q(root, '.st-who').innerHTML = s.turn ? `${TEAM_INFO[s.active].dot} <b>${escapeHtml(nameOf(s.rater))}</b> rät${escapeHtml(cat)}` : 'Gleich geht’s los …';
    const { ok, skip } = stirnTally(s.log);
    q(root, '.st-tally').innerHTML = s.log.length ? `${sy('✓')} ${ok} erraten · ${sy('↷')} ${skip} weiter` : '';
    q(root, '.st-list').classList.toggle('hidden', !s.log.length);
    q(root, '.st-list').innerHTML = [...s.log]
      .reverse()
      .map((e) => `<li class="${e.ok === true ? 'ok' : e.ok === false ? 'skip' : 'time'}"><i>${e.ok === true ? '✓' : e.ok === false ? '↷' : '⏱'}</i>${escapeHtml(e.word)}</li>`)
      .join('');
  };
}

// ---------------------------------------------------------------- Stil

function ensureStyle() {
  if (document.getElementById('st-style')) return;
  const st = document.createElement('style');
  st.id = 'st-style';
  st.textContent = `
.st { display: flex; flex-direction: column; gap: 10px; flex: 1; }
.st-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 10px; color: var(--ink-soft); }
.st-sc { padding: 2px 6px; border: 2px solid var(--outline); color: var(--ink); }
.st-sc.st-A { background: #f4c542; }
.st-sc.st-B { background: #3fa7e0; color: #fff4d6; text-shadow: 1px 1px 0 var(--outline); }
.st-teams { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.st-tm { padding: 8px; border: 3px solid var(--outline); display: flex; flex-direction: column; gap: 4px; font-size: 9px; line-height: 1.5; }
.st-tm b { font-size: 10px; }
.st-tA { background: #fbe7a2; } .st-tB { background: #bfe2f6; }
.st-myteam { padding: 12px; border: 3px solid var(--outline); display: flex; flex-direction: column; gap: 6px; text-align: center; }
.st-myteam b { font-size: 14px; }
.st-myteam small, .st-myteam span { font-size: 9px; color: var(--ink-soft); }
.st-myteam.st-tA { background: #fbe7a2; } .st-myteam.st-tB { background: #bfe2f6; }
.st-cats { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.st-cat { padding: 10px 6px; font-size: 9px; color: var(--ink-soft); text-shadow: none; opacity: 0.75; }
@media (max-height: 680px) { .st-cat { padding: 6px 4px; font-size: 8px; } .st-cats { gap: 4px; } }
.st-cat.on { background: #9be37f; color: var(--ink); opacity: 1; box-shadow: inset 0 0 0 3px #2f7d32, 0 3px 0 var(--outline); }
.st-rounds { display: flex; align-items: center; justify-content: center; gap: 10px; font-size: 10px; }
.st-rounds b { font-size: 18px; min-width: 28px; text-align: center; color: var(--red); }
.st-hint { font-size: 9px; }
.st-go { font-size: 16px; padding: 16px 12px; }
/* Rater: bereit machen (quer) */
.st-ready { display: grid; grid-template-columns: 1.1fr 1fr; gap: 14px; align-items: center; }
.st-r-left { display: flex; flex-direction: column; gap: 8px; }
.st-r-left h2 { font-size: 20px; color: var(--red); text-align: left; }
.st-r-left p { text-align: left; font-size: 10px; }
.st-r-head { font-size: 9px; padding: 4px 6px; border: 2px solid var(--outline); align-self: flex-start; }
.st-ready.st-tA .st-r-head { background: #f4c542; } .st-ready.st-tB .st-r-head { background: #3fa7e0; color: #fff4d6; }
.st-r-pic { font-size: 40px; line-height: 1; position: relative; align-self: flex-start; padding-left: 4px; }
.st-r-pic i { position: absolute; left: 14px; top: -6px; width: 28px; height: 12px; background: #2b2b3a; border: 2px solid var(--outline); border-radius: 2px; transform: rotate(-4deg); }
.st-r-right { display: flex; flex-direction: column; gap: 10px; }
.st-modes { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.st-m { padding: 10px 4px; font-size: 10px; display: flex; flex-direction: column; gap: 4px; align-items: center; color: var(--ink-soft); text-shadow: none; }
.st-m small { font-size: 7px; line-height: 1.4; }
.st-m.on { background: #9be37f; color: var(--ink); box-shadow: inset 0 0 0 3px #2f7d32, 0 3px 0 var(--outline); }
.st-m:disabled { opacity: 0.45; }
.st-ready .st-go { font-size: 22px; padding: 18px 12px; }
/* Rater: Display an der Stirn – füllt den ganzen Bildschirm */
#app:has(.st-face) { padding: 0; border: 0; box-shadow: none; min-height: 0; }
#app:has(.st-face) > .abort, body:has(#app .st-face) .vm-tab, body:has(#app .st-face) .pl-fab { display: none; }
.st-face { position: fixed; inset: 0; z-index: 1; overflow: hidden; touch-action: none; user-select: none; -webkit-user-select: none;
  display: flex; flex-direction: column; align-items: center; justify-content: center; color: #1c1208; }
.st-face.st-tA { background: #f4c542; }
.st-face.st-tB { background: #2f86c4; color: #fffaf0; }
.st-face.hurry { animation: st-hurry 0.5s steps(2) infinite; }
@keyframes st-hurry { 50% { filter: brightness(1.18); } }
.st-f-top { position: absolute; left: 0; right: 0; top: 0; display: flex; justify-content: space-between; padding: calc(8px + env(safe-area-inset-top, 0px)) calc(14px + env(safe-area-inset-right, 0px)) 0 calc(14px + env(safe-area-inset-left, 0px)); font-size: 16px; z-index: 3; pointer-events: none; }
.st-f-mid { position: relative; z-index: 3; display: flex; flex-direction: column; align-items: center; gap: 14px; text-align: center; pointer-events: none; padding: 0 16px; }
.st-f-word { line-height: 1.25; text-shadow: 3px 3px 0 rgba(0,0,0,0.18); }
.st-face.st-tB .st-f-word { text-shadow: 3px 3px 0 #123a5a; }
.st-f-sub { font-size: 11px; opacity: 0.8; }
.st-f-half { position: absolute; top: 0; bottom: 0; width: 50%; z-index: 2; display: none; align-items: flex-end; padding: 0 16px calc(10px + env(safe-area-inset-bottom, 0px)); font-size: 12px; }
.st-face.tap .st-f-half { display: flex; }
.st-f-ok { left: 0; justify-content: flex-start; background: linear-gradient(90deg, rgba(47,125,50,0.28), rgba(47,125,50,0)); }
.st-f-skip { right: 0; justify-content: flex-end; background: linear-gradient(270deg, rgba(200,90,30,0.28), rgba(200,90,30,0)); }
.st-f-half:active { filter: brightness(0.85); }
.st-f-flash { position: absolute; inset: 0; z-index: 5; display: none; align-items: center; justify-content: center; font-size: 64px; color: #fffaf0; text-shadow: 4px 4px 0 rgba(0,0,0,0.3); pointer-events: none; }
.st-f-flash.show { display: flex; }
.st-f-flash.ok { background: #2f9a3c; }
.st-f-flash.skip { background: #d6702a; }
/* Erklärer & Gegner */
.st-who { font-size: 10px; color: var(--ink); }
.st-card { min-height: 150px; padding: 14px 10px; border: 4px solid var(--outline); background: var(--paper-light); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; text-align: center; box-shadow: inset 0 0 0 3px var(--paper-dark); }
.st-side.st-tA .st-card.live { background: #fbe7a2; } .st-side.st-tB .st-card.live { background: #cfe9f8; }
.st-word { font-size: 18px; line-height: 1.3; color: var(--ink); word-break: break-word; }
.st-catx { font-size: 9px; color: var(--ink-soft); }
.st-card.pop { animation: st-pop 0.25s ease-out; }
@keyframes st-pop { from { transform: scale(0.9); } to { transform: scale(1); } }
.st-rule { font-size: 9px; color: var(--red); }
.st-btns { display: grid; grid-template-columns: 1.4fr 1fr; gap: 8px; }
.st-ok { background: #6cc86c; color: var(--btn-ink); text-shadow: none; font-size: 14px; padding: 20px 8px; box-shadow: inset 0 4px 0 #9be39b, inset 0 -6px 0 #2f7d32, 0 3px 0 var(--outline); }
.st-skip { font-size: 12px; padding: 20px 8px; }
.st-btns button:disabled { opacity: 0.45; }
.st-tally { font-size: 9px; }
.sy { font-family: system-ui, -apple-system, 'Segoe UI Symbol', sans-serif; font-style: normal; font-weight: 700; font-size: 1.5em; line-height: 1; vertical-align: -0.12em; }
.st-list li i { font-family: system-ui, -apple-system, 'Segoe UI Symbol', sans-serif; font-weight: 700; font-size: 1.4em; line-height: 1; }
/* Auflösung */
.st-done h2 { font-size: 14px; color: var(--red); }
.st-list { list-style: none; margin: 0; padding: 8px; display: flex; flex-direction: column; gap: 4px; background: var(--paper-light); border: 3px solid var(--wood-dark); max-height: 46vh; overflow-y: auto; }
.st-list li { display: flex; gap: 8px; align-items: center; font-size: 10px; }
.st-list li i { font-style: normal; width: 16px; text-align: center; }
.st-list li.ok { color: #2f7d32; } .st-list li.skip { color: #a8642e; } .st-list li.time { color: var(--ink-soft); }
.st-final { display: flex; justify-content: center; gap: 12px; font-size: 18px; }
`;
  document.head.append(st);
}
