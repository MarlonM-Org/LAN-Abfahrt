import type { PostStroke } from '../../../shared/types';
import { POST, POST_BRUSHES, POST_COLORS, POST_ERASER, POST_PAPER, paintDrawing, paintStroke } from '../../../shared/stillepost';
import { MALER, type MalerChat, type MalerOp, type MalerPrivate, type MalerState, applyInkOp, cloneStrokes, strokePoints } from '../../../shared/maler';
import { type Screen, app, el, escapeHtml, handyMode, message, nameOf, q, send, store, tapButton, timerText, toast, tvHint } from '../core';
import { haptic } from '../haptic';
import { type StandRow, standingsHtml, standingsPanel, whoHtml } from '../handy';

/**
 * Montagsmaler live am Handy: Maler wählt ein Wort und malt (Striche gehen gebündelt ~15 Hz als Ops an den Server),
 * alle anderen tippen Tipps. Malstand und Tipp-Entwurf überleben einen Neuaufbau des Screens; nach einem Neuladen
 * holt sich das Maler-Handy das Bild vom Server zurück (Schlüsselbild).
 *
 * Handy-Modus (kein TV, `handyMode()`): Rater und Zuschauer sehen das Bild live am Handy (`inkView()`, gespiegelt wie
 * am TV), dazu den Rate-Chat und das Muster; Wartezeit und Auflösung zeigen den Punktestand. Screen-Keys bekommen
 * dann `-hm`, damit ein TV, der kommt oder geht, den Screen umbaut.
 */
const local = {
  /** `${miniSeq}-${round}` – neues Bild = alles frisch */
  key: '',
  strokes: [] as PostStroke[],
  /** So viele Ops sind schon raus (der Server zählt mit) */
  n: 0,
  pending: [] as MalerOp[],
  restoring: false,
  restoreSince: 0,
  color: 0,
  size: 1,
  draft: '',
};

const st = () => (store.state?.mini?.kind === 'maler' ? store.state.mini.state : null);
/** Privater Zustand – nur, wenn er zum aktuellen Bild passt */
const priv = (): MalerPrivate | null => {
  const p = store.priv?.kind === 'maler' ? store.priv.state : null;
  const s = st();
  return p && s && p.round === s.round ? p : null;
};
const short = (name: string) => name.replace(/^Bot\s+/, '');
const tick = (root: ParentNode) => {
  const t = root.querySelector('.timer');
  if (t) t.textContent = timerText((sec) => `⏱ ${sec}s`);
};
const head = (s: MalerState, right?: string) => `<div class="top-row"><span class="timer"></span><span class="ml-head">${right ?? `Bild ${s.round}/${s.rounds}`}</span></div>`;
/** Handy-Modus: Kopf mit Maler (Farbpunkt + Name) statt „Bild x/y“ */
const handyHead = (s: MalerState) => head(s, `🖍 ${whoHtml(s.drawer)} · ${s.round}/${s.rounds}`);

export function pickMaler(s: MalerState): Screen {
  injectCss();
  const id = store.playerId!;
  const r = s.round;
  const hm = handyMode() ? '-hm' : '';
  if (!s.players.includes(id)) {
    if (!hm) return ['ml-spectate', message('Du schaust zu', tvHint('Schau auf den Fernseher!'))];
    // Handy-Modus: Zuschauer sehen Wortwahl, Bild und Auflösung wie die Rater (nur ohne Tipp-Feld)
    if (s.sub === 'choose') return [`ml-spectate-wait-${r}`, buildWait];
    if (s.sub === 'draw') return [`ml-spectate-draw-${r}`, buildWatch];
    if (s.sub === 'reveal') return [`ml-spectate-reveal-${r}`, buildReveal];
  }
  const drawer = s.drawer === id;
  switch (s.sub) {
    case 'choose':
      return drawer ? [`ml-choose-${r}${hm}`, buildChoose] : [`ml-wait-${r}${hm}`, buildWait];
    case 'draw':
      if (drawer) return [`ml-draw-${r}${hm}`, buildDraw];
      return s.guessed.includes(id) ? [`ml-got-watch-${r}${hm}`, buildGot] : [`ml-guess-${r}${hm}`, buildGuess];
    case 'reveal':
      return [`ml-reveal-${r}${hm}`, buildReveal];
    default:
      return ['ml-end', message('Das war Montagsmaler!', 'Gleich gibt’s die Auswertung ...')];
  }
}

// ------------------------------------------------------------------ Wort wählen / warten

function buildChoose() {
  const s = st()!;
  const root = el(`
    ${head(s)}
    <h2>Du bist dran! Was willst du malen?</h2>
    <div class="ml-choices"><p>Einen Moment ...</p></div>
    <p class="ml-sub">${tvHint('Die anderen sehen dein Bild live auf dem TV und raten auf ihren Handys.', 'Die anderen sehen dein Bild live am Handy und raten.')} Nicht schreiben – nur malen!</p>
  `);
  const box = q(root, '.ml-choices');
  let shown = '';
  let picked = false;
  app.append(root);
  haptic('hit');
  return () => {
    tick(root);
    const p = priv();
    const choices = p?.choices ?? [];
    const key = choices.join('|');
    if (!choices.length || key === shown) return;
    shown = key;
    box.innerHTML = '';
    choices.forEach((w, i) => {
      const b = el(`<button class="ml-choice">${escapeHtml(w)}</button>`).firstElementChild as HTMLButtonElement;
      b.addEventListener('click', () => {
        if (picked) return;
        picked = true;
        haptic('tap');
        b.classList.add('on');
        box.querySelectorAll('button').forEach((x) => ((x as HTMLButtonElement).disabled = x !== b));
        send('choose', { round: s.round, index: i });
      });
      box.append(b);
    });
  };
}

function buildWait() {
  const s = st()!;
  const hm = handyMode();
  const player = s.players.includes(store.playerId!);
  const root = el(`
    ${hm ? handyHead(s) : head(s)}
    <div class="center">
      <h2>${escapeHtml(short(nameOf(s.drawer)))} sucht ein Wort aus ...</h2>
      <p>${tvHint('Gleich wird gemalt – schau auf den TV und tipp los, sobald du’s erkennst!', player ? 'Gleich wird gemalt – tipp los, sobald du’s erkennst!' : 'Gleich wird gemalt!')}</p>
      <p class="ml-score"></p>
    </div>
  `);
  // Handy-Modus: Punktestand aller (am TV steht er neben der Staffelei)
  const stand = hm ? standingsPanel('⭐ Punkte') : null;
  if (stand) root.append(stand.root);
  app.append(root);
  return () => {
    const cur = st();
    tick(root);
    if (cur && player) q(root, '.ml-score').textContent = `Deine Punkte: ${cur.points[store.playerId!] ?? 0}`;
    if (cur && stand) stand.update(pointRows(cur, cur.drawer));
  };
}

// ------------------------------------------------------------------ Malen

function buildDraw() {
  const s = st()!;
  const round = s.round;
  const key = `${store.state?.miniSeq ?? 0}-${round}`;
  if (local.key !== key) {
    local.key = key;
    local.strokes = [];
    local.pending = [];
    local.n = 0;
    // Seite neu geladen o. Ä.: Auf dem Server liegen schon Striche → erst zurückholen
    local.restoring = s.ink.seq > 0;
    local.restoreSince = performance.now();
    if (local.restoring) send('sync');
  }
  const root = el(`
    ${head(s, '<span class="ml-gotn"></span>')}
    <div class="sp-prompt ml-prompt"><small>Du malst:</small><h2 class="ml-word">...</h2></div>
    <div class="ml-canvas-wrap"><canvas class="sp-canvas draw ml-canvas"></canvas><p class="ml-restore hidden">Bild wird geladen ...</p></div>
    <div class="sp-palette"></div>
    <div class="sp-tools"></div>
  `);
  // Handy-Modus: die letzten Tipps unter den Werkzeugen (am TV läuft der Chat neben dem Bild)
  const tick3 = handyMode() ? chatList(3) : null;
  if (tick3) root.append(tick3.root);
  const canvas = q<HTMLCanvasElement>(root, 'canvas');
  const g = canvas.getContext('2d')!;
  const base = document.createElement('canvas');
  let size = 0;
  /** Strich unter dem Finger (liegt schon in local.strokes, aber noch nicht auf `base`) */
  let active: (PostStroke & { fx: number; fy: number }) | null = null;
  let dirty = true;
  let warned = false;
  let lastFull = 0;

  // ---- Senden: Ops sammeln, ~15 Hz raus
  const flush = () => {
    if (!local.pending.length || local.restoring) return;
    const ops = local.pending;
    local.pending = [];
    send('ink', { round, n: local.n, ops });
    local.n += ops.length;
  };
  const timer = window.setInterval(() => {
    if (!canvas.isConnected) return window.clearInterval(timer);
    flush();
  }, MALER.SEND_MS);
  const queuePoint = (x: number, y: number) => {
    const last = local.pending[local.pending.length - 1];
    if (last && (last.t === 's' || last.t === 'a') && last.p.length / 2 < MALER.OP_POINTS) last.p.push(x, y);
    else local.pending.push({ t: 'a', p: [x, y] });
  };
  const sendFull = () => {
    local.pending = [];
    send('full', { round, n: local.n, s: local.strokes });
    lastFull = performance.now();
  };

  // ---- Werkzeuge (wie Stille Post)
  const palette = q(root, '.sp-palette');
  const swatches: HTMLButtonElement[] = [];
  [...POST_COLORS, POST_PAPER].forEach((col, i) => {
    const b = document.createElement('button');
    b.className = `sp-swatch${i === POST_ERASER ? ' eraser' : ''}`;
    b.style.background = col;
    if (i === POST_ERASER) b.textContent = 'Radierer';
    tapButton(b, () => {
      local.color = i;
      haptic('tick');
      refreshTools();
    });
    swatches.push(b);
    palette.append(b);
  });
  const tools = q(root, '.sp-tools');
  const sizeBtns = POST_BRUSHES.map((_, i) => {
    const b = document.createElement('button');
    b.className = 'sp-size secondary';
    b.innerHTML = `<i style="width:${4 + i * 5}px;height:${4 + i * 5}px"></i>`;
    tapButton(b, () => {
      local.size = i;
      haptic('tick');
      refreshTools();
    });
    tools.append(b);
    return b;
  });
  const undo = el(`<button class="secondary small">Zurück</button>`).firstElementChild as HTMLButtonElement;
  const clear = el(`<button class="secondary small">Leeren</button>`).firstElementChild as HTMLButtonElement;
  tapButton(undo, () => {
    if (active || local.restoring || !local.strokes.length) return;
    haptic('tick');
    local.strokes.pop();
    local.pending.push({ t: 'u' });
    flush();
    rebuild();
  });
  // Leeren mit zweitem Tipp bestätigen (kein Dialog, der das Spiel aufhält)
  let armed = 0;
  tapButton(clear, () => {
    if (active || local.restoring || !local.strokes.length) return;
    if (performance.now() - armed > 1800) {
      armed = performance.now();
      clear.textContent = 'Sicher?';
      clear.classList.add('ml-armed');
      window.setTimeout(() => {
        clear.textContent = 'Leeren';
        clear.classList.remove('ml-armed');
      }, 1800);
      return;
    }
    armed = 0;
    clear.textContent = 'Leeren';
    clear.classList.remove('ml-armed');
    haptic('hit');
    local.strokes = [];
    local.pending.push({ t: 'x' });
    flush();
    rebuild();
  });
  tools.append(undo, clear);
  const refreshTools = () => {
    swatches.forEach((b, i) => b.classList.toggle('active', i === local.color));
    sizeBtns.forEach((b, i) => {
      b.classList.toggle('active', i === local.size);
      b.querySelector('i')!.style.background = local.color === POST_ERASER ? '#b89a70' : POST_COLORS[local.color];
    });
  };
  refreshTools();

  // ---- Zeichnen
  const rebuild = () => {
    if (!size) return;
    base.width = base.height = size;
    paintDrawing(base.getContext('2d')!, { s: active ? local.strokes.slice(0, -1) : local.strokes }, size);
    dirty = true;
  };
  const resize = () => {
    const w = canvas.getBoundingClientRect().width || 300;
    const sz = Math.round(w * Math.min(3, window.devicePixelRatio || 1));
    if (canvas.width !== sz) canvas.width = canvas.height = sz;
    if (sz !== size) {
      size = sz;
      rebuild();
    }
  };
  const toGrid = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(POST.GRID, ((e.clientX - r.left) / r.width) * POST.GRID)),
      y: Math.max(0, Math.min(POST.GRID, ((e.clientY - r.top) / r.height) * POST.GRID)),
    };
  };
  const full = () => strokePoints(local.strokes) >= MALER.MAX_POINTS;
  const addPoint = (x: number, y: number, force = false) => {
    if (!active) return;
    const n = active.p.length;
    const qx = Math.round(x);
    const qy = Math.round(y);
    if (n && qx === active.p[n - 2] && qy === active.p[n - 1]) return;
    if (n && !force && Math.hypot(qx - active.p[n - 2], qy - active.p[n - 1]) < MALER.MIN_DIST) return;
    if (full()) {
      if (!warned) toast('Das Bild ist voll – nimm „Zurück“, um Platz zu machen.');
      warned = true;
      return;
    }
    active.p.push(qx, qy);
    queuePoint(qx, qy);
    dirty = true;
  };
  let pointer: number | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (pointer !== null || local.restoring || local.strokes.length >= MALER.MAX_STROKES || full()) return;
    e.preventDefault();
    resize();
    pointer = e.pointerId;
    canvas.setPointerCapture(e.pointerId);
    const p = toGrid(e);
    const qx = Math.round(p.x);
    const qy = Math.round(p.y);
    active = { c: local.color, w: local.size, p: [qx, qy], fx: p.x, fy: p.y };
    local.strokes.push(active);
    local.pending.push({ t: 's', c: local.color, w: local.size, p: [qx, qy] });
    dirty = true;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointer || !active) return;
    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    for (const ev of events.length ? events : [e]) {
      const p = toGrid(ev);
      // Leichte Glättung gegen Finger-Zittern
      active.fx += (p.x - active.fx) * 0.6;
      active.fy += (p.y - active.fy) * 0.6;
      addPoint(active.fx, active.fy);
    }
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    pointer = null;
    if (!active) return;
    if (e.type === 'pointerup') {
      const p = toGrid(e);
      addPoint(p.x, p.y);
    }
    const done = active;
    active = null;
    // Nur die reinen Strichdaten behalten (fx/fy waren Glättungs-Hilfen)
    local.strokes[local.strokes.length - 1] = { c: done.c, w: done.w, p: done.p };
    if (size) paintStroke(base.getContext('2d')!, done.c, done.w, done.p, size);
    dirty = true;
    flush();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  const frame = () => {
    if (!canvas.isConnected) return;
    if (!size || canvas.width !== size) resize();
    if (dirty && size) {
      dirty = false;
      g.drawImage(base, 0, 0);
      if (active) paintStroke(g, active.c, active.w, active.p, size);
    }
    requestAnimationFrame(frame);
  };
  app.append(root);
  requestAnimationFrame(frame);
  haptic('win');

  return () => {
    const cur = st();
    if (!cur) return;
    tick(root);
    const p = priv();
    if (p?.word) q(root, '.ml-word').textContent = p.word;
    const others = cur.players.length - 1;
    q(root, '.ml-gotn').textContent = `${cur.guessed.length}/${others} haben’s`;
    tick3?.update(cur.chat);
    // Wiederherstellen nach Neuladen: Schlüsselbild übernehmen und dem Server den eigenen Zähler mitteilen
    if (local.restoring) {
      if (cur.ink.full) {
        local.strokes = cloneStrokes(cur.ink.full);
        local.restoring = false;
        sendFull();
        rebuild();
      } else if (performance.now() - local.restoreSince > 6000) {
        local.restoring = false;
      } else if (performance.now() - local.restoreSince > 1500 && performance.now() - lastFull > 1500) {
        lastFull = performance.now();
        send('sync');
      }
    }
    q(root, '.ml-restore').classList.toggle('hidden', !local.restoring);
    // Server hat Striche verpasst → ganzes Bild schicken
    if (p?.need && !local.restoring && performance.now() - lastFull > 1000) sendFull();
  };
}

// ------------------------------------------------------------------ Raten

function hintHtml(hint: string) {
  return [...hint]
    .map((c) => (c === ' ' ? '<span class="ml-gap"></span>' : c === '-' ? '<span class="ml-l ml-dash">-</span>' : `<span class="ml-l">${c === '_' ? '' : escapeHtml(c)}</span>`))
    .join('');
}

function buildGuess() {
  const s = st()!;
  const round = s.round;
  const key = `${store.state?.miniSeq ?? 0}-${round}`;
  if (local.key !== key) {
    local.key = key;
    local.draft = '';
  }
  const hm = handyMode();
  const root = el(`
    ${hm ? handyHead(s) : head(s)}
    ${tvHint(`<p class="ml-who">${escapeHtml(short(nameOf(s.drawer)))} malt – schau auf den TV!</p>`, '<div class="ml-view-slot"></div>')}
    <div class="ml-hint"></div>
    <form class="ml-form" autocomplete="off">
      <input type="text" class="ml-input" maxlength="${MALER.GUESS_MAX}" placeholder="Dein Tipp ..." autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="send" />
      <button type="button" class="ml-send">Raten</button>
    </form>
    <p class="ml-fb">&nbsp;</p>
    <div class="ml-mine"></div>
  `);
  // Handy-Modus: Bild live statt am TV, darunter der Rate-Chat statt der eigenen Tipps (Fehltipps stehen im Chat,
  // „knapp daneben“ in der Rückmeldung)
  const view = hm ? inkView('ml-fit-guess') : null;
  const chat = hm ? chatList(8) : null;
  if (view && chat) {
    q(root, '.ml-view-slot').replaceWith(view.root);
    q(root, '.ml-mine').replaceWith(chat.root);
  }
  const input = q<HTMLInputElement>(root, '.ml-input');
  const fb = q(root, '.ml-fb');
  input.value = local.draft;
  input.addEventListener('input', () => (local.draft = input.value));
  let lastSent = 0;
  const submit = () => {
    const text = input.value.replace(/\s+/g, ' ').trim();
    if (!text) return;
    if (performance.now() - lastSent < MALER.GUESS_GAP_MS) return;
    lastSent = performance.now();
    send('guess', { round, text });
    input.value = local.draft = '';
    haptic('tick');
    // Tastatur offen lassen – gleich der nächste Tipp
    input.focus();
  };
  q(root, '.ml-form').addEventListener('submit', (e) => {
    e.preventDefault();
    submit();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    }
  });
  // Beim Berühren auslösen, ohne dem Eingabefeld den Fokus zu nehmen
  tapButton(q(root, '.ml-send'), submit);
  let hint = '';
  let tries = priv()?.tries ?? 0;
  app.append(root);
  window.setTimeout(() => input.focus(), 50);
  return () => {
    const cur = st();
    if (!cur) return;
    tick(root);
    view?.feed(cur);
    chat?.update(cur.chat);
    if (cur.hint !== hint) {
      const more = hint && cur.hint.split('_').length < hint.split('_').length;
      hint = cur.hint;
      const box = q(root, '.ml-hint');
      box.innerHTML = hintHtml(hint);
      box.classList.toggle('long', [...hint].length > 10);
      if (more) {
        box.classList.remove('ml-pop');
        void box.offsetWidth;
        box.classList.add('ml-pop');
        haptic('tick');
      }
    }
    const p = priv();
    if (!p) return;
    if (p.tries !== tries) {
      tries = p.tries;
      const last = p.mine[p.mine.length - 1];
      if (last?.res === 'close') {
        fb.textContent = `„${last.text}“ – knapp daneben!`;
        fb.className = 'ml-fb close';
        haptic('hit');
      } else if (last?.res === 'miss') {
        fb.textContent = `„${last.text}“ – leider nein`;
        fb.className = 'ml-fb miss';
      }
    }
    if (!hm) q(root, '.ml-mine').innerHTML = [...p.mine]
      .reverse()
      .map((m) => `<span class="${m.res}">${m.res === 'close' ? '≈' : m.res === 'hit' ? '✓' : '✗'} ${escapeHtml(m.text)}</span>`)
      .join('');
  };
}

function buildGot() {
  const s = st()!;
  const hm = handyMode();
  const root = el(
    hm
      ? `
    ${handyHead(s)}
    <div class="ml-gotbar"><b class="ml-ok">✓</b><b class="ml-word">...</b><span class="ml-gain"></span></div>
    <div class="ml-view-slot"></div>
    <p class="ml-sub ml-left"></p>
  `
      : `
    ${head(s)}
    <div class="center ml-got">
      <h1>✓ Richtig!</h1>
      <p>Das Wort: <b class="ml-word">...</b></p>
      <h2 class="ml-gain"></h2>
      <p class="ml-sub ml-left"></p>
    </div>
  `,
  );
  // Handy-Modus: weiter zuschauen, wie die anderen raten
  const view = hm ? inkView('ml-fit-watch') : null;
  const chat = hm ? chatList(6) : null;
  if (view && chat) {
    q(root, '.ml-view-slot').replaceWith(view.root);
    root.append(chat.root);
  }
  app.append(root);
  haptic('win');
  return () => {
    const cur = st();
    if (!cur) return;
    tick(root);
    view?.feed(cur);
    chat?.update(cur.chat);
    const p = priv();
    if (p?.word) q(root, '.ml-word').textContent = p.word;
    const id = store.playerId!;
    q(root, '.ml-gain').textContent = hm ? `+${cur.gain[id] ?? 0} ⭐` : `+${cur.gain[id] ?? 0} Punkte`;
    const others = cur.players.length - 1;
    q(root, '.ml-left').textContent = `${cur.guessed.length}/${others} haben’s${tvHint(' – schick dem TV ein Emoji!')}`;
  };
}

/** Handy-Modus, Zuschauer (spielt nicht mit): Bild live, Muster und Rate-Chat – ohne Tipp-Feld */
function buildWatch() {
  const s = st()!;
  const root = el(`
    ${handyHead(s)}
    <div class="ml-view-slot"></div>
    <div class="ml-hint"></div>
    <p class="ml-sub ml-left"></p>
  `);
  const view = inkView('ml-fit-watch');
  const chat = chatList(8);
  q(root, '.ml-view-slot').replaceWith(view.root);
  root.append(chat.root);
  app.append(root);
  let hint = '';
  return () => {
    const cur = st();
    if (!cur) return;
    tick(root);
    view.feed(cur);
    chat.update(cur.chat);
    if (cur.hint !== hint) {
      hint = cur.hint;
      const box = q(root, '.ml-hint');
      box.innerHTML = hintHtml(hint);
      box.classList.toggle('long', [...hint].length > 10);
    }
    q(root, '.ml-left').textContent = `${cur.guessed.length}/${cur.players.length - 1} haben’s`;
  };
}

// ------------------------------------------------------------------ Auflösung

function buildReveal() {
  const s = st()!;
  const id = store.playerId!;
  const gain = s.gain[id] ?? 0;
  const drawer = s.drawer === id;
  const got = s.guessed.includes(id);
  const player = s.players.includes(id);
  const hm = handyMode();
  const line = drawer
    ? gain
      ? `+${gain} Punkte als Maler!`
      : 'Keiner hat’s erraten ...'
    : got
      ? `+${gain} Punkte`
      : 'Nicht erraten';
  const sorted = [...s.players].sort((a, b) => (s.points[b] ?? 0) - (s.points[a] ?? 0));
  const place = sorted.findIndex((x) => (s.points[x] ?? 0) === (s.points[id] ?? 0)) + 1;
  const next = s.round < s.rounds ? s.order[s.round] : null;
  const root = el(`
    <div class="center">
      <p>Das Wort war</p>
      <h1 class="ml-reveal">${escapeHtml((s.word ?? '?').toUpperCase())}</h1>
      ${hm ? '<div class="ml-view-slot"></div>' : ''}
      ${player ? `<h2 class="${gain ? 'ml-plus' : ''}">${escapeHtml(line)}</h2>` : ''}
      ${player && !hm ? `<p>Gesamt: ${s.points[id] ?? 0} Punkte · Platz ${place}</p>` : ''}
      ${next ? `<p class="ml-sub">Als Nächstes malt: ${next === id ? '<b>du!</b>' : escapeHtml(short(nameOf(next)))}</p>` : '<p class="ml-sub">Das war das letzte Bild!</p>'}
    </div>
  `);
  // Handy-Modus: fertiges Bild (in der Auflösung immer als Schlüsselbild im Stand) + Punktestand aller mit „+x“
  const view = hm ? inkView('ml-fit-reveal') : null;
  if (view) {
    q(root, '.ml-view-slot').replaceWith(view.root);
    root.append(el(standingsHtml(pointRows(s, null, true), '⭐ Punkte')));
  }
  app.append(root);
  if (gain) haptic('win');
  if (!view) return null;
  return () => {
    const cur = st();
    if (cur) view.feed(cur);
  };
}

// ------------------------------------------------------------------ Handy-Modus: Bild, Chat und Punkte am Handy

/** Punktestand aller Spieler (meiste zuerst) für die Stand-Liste – `withGain`: „+x“ aus dem aktuellen Bild */
function pointRows(s: MalerState, active: string | null, withGain = false): StandRow[] {
  return [...s.players]
    .sort((a, b) => (s.points[b] ?? 0) - (s.points[a] ?? 0))
    .map((id) => {
      const g = withGain ? (s.gain[id] ?? 0) : 0;
      return { id, text: `⭐ ${s.points[id] ?? 0}${g ? ` +${g}` : ''}`, active: id === active };
    });
}

/** Rate-Chat wie am TV (falsche Tipps mit Text, „✓ hat’s“ ohne – das Wort bleibt geheim), Neuestes oben */
function chatList(max: number) {
  const root = el(`<ol class="ml-chat hidden"></ol>`).firstElementChild as HTMLElement;
  let key = '';
  return {
    root,
    update(chat: MalerChat[]) {
      const k = `${chat.length}-${chat[chat.length - 1]?.n ?? 0}`;
      if (k === key) return;
      key = k;
      root.classList.toggle('hidden', !chat.length);
      root.innerHTML = chat
        .slice(-max)
        .reverse()
        .map((c) => (c.ok ? `<li class="ok">✓ ${whoHtml(c.id)}</li>` : `<li>${whoHtml(c.id)}<span>${escapeHtml(c.text ?? '')}</span></li>`))
        .join('');
    },
  };
}

/**
 * Live-Bild am Handy (Handy-Modus): spiegelt die Striche wie der TV (`MalerScene.syncInk`) – neue Ops anhängen, sonst
 * das Schlüsselbild `ink.full` nehmen; fehlen Striche und kommt keins, per Eingabe `sync` eins anfordern (der Server
 * drosselt, ohne Nachfrage kommt es spätestens nach `MALER.KEY_MS`). Fertige Striche liegen auf einer Zwischenfläche,
 * pro Bild wird nur der letzte (wachsende) Strich neu gemalt. Die sichtbare Höhe (Tastatur offen?) steht als `--ml-vv`
 * am Element – die Größe regelt das CSS je Screen (`ml-fit-…`).
 */
function inkView(fit: string) {
  const root = el(`<div class="ml-view-wrap ${fit}"><canvas class="sp-canvas view ml-view"></canvas></div>`).firstElementChild as HTMLElement;
  const canvas = q<HTMLCanvasElement>(root, 'canvas');
  const g = canvas.getContext('2d')!;
  const base = document.createElement('canvas');
  let mirror: PostStroke[] = [];
  let key = '';
  let applied = 0;
  /** So viele fertige Striche liegen schon auf `base` (-1 = alles neu malen) */
  let baked = -1;
  let size = 0;
  let dirty = true;
  let lastSync = 0;
  let running = false;
  const vv = window.visualViewport;
  const fitHeight = () => root.style.setProperty('--ml-vv', `${Math.round(vv?.height ?? window.innerHeight)}px`);
  fitHeight();
  vv?.addEventListener('resize', fitHeight);

  const paint = () => {
    const w = canvas.getBoundingClientRect().width;
    if (!w) return;
    const sz = Math.round(w * Math.min(3, window.devicePixelRatio || 1));
    if (sz !== size) {
      size = sz;
      canvas.width = canvas.height = base.width = base.height = sz;
      baked = -1;
      dirty = true;
    }
    if (!dirty) return;
    dirty = false;
    const done = Math.max(0, mirror.length - 1);
    const b = base.getContext('2d')!;
    if (baked < 0 || baked > done) {
      paintDrawing(b, { s: mirror.slice(0, done) }, size);
      baked = done;
    }
    for (; baked < done; baked++) paintStroke(b, mirror[baked].c, mirror[baked].w, mirror[baked].p, size);
    g.drawImage(base, 0, 0);
    const last = mirror[mirror.length - 1];
    if (last) paintStroke(g, last.c, last.w, last.p, size);
  };
  const frame = () => {
    if (!root.isConnected) {
      running = false;
      vv?.removeEventListener('resize', fitHeight);
      return;
    }
    paint();
    requestAnimationFrame(frame);
  };

  return {
    root,
    feed(s: MalerState) {
      if (!running) {
        running = true;
        requestAnimationFrame(frame);
      }
      const ink = s.ink;
      const k = `${store.state?.miniSeq ?? 0}-${s.round}`;
      if (k !== key || ink.seq < applied) {
        key = k;
        mirror = [];
        applied = 0;
        baked = -1;
        dirty = true;
      }
      if (ink.seq === applied) return;
      if (ink.from <= applied) {
        for (let i = applied - ink.from; i < ink.ops.length; i++) if (applyInkOp(mirror, ink.ops[i])) baked = -1;
        applied = ink.seq;
        dirty = true;
      } else if (ink.full) {
        mirror = cloneStrokes(ink.full);
        applied = ink.seq;
        baked = -1;
        dirty = true;
      } else if (performance.now() - lastSync > 1200) {
        // Striche verpasst (später dazugekommen, WLAN-Loch) → Schlüsselbild anfordern
        lastSync = performance.now();
        send('sync');
      }
    },
  };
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
.ml-head { color: var(--ink-soft); }
.ml-sub { font-size: 9px; line-height: 1.6; margin: 0; }
.ml-choices { display: flex; flex-direction: column; gap: 10px; }
.ml-choice { font-size: 15px; padding: 18px 8px; background: var(--sea); box-shadow: inset 0 4px 0 #7fbcf0, inset 0 -6px 0 #2d64a8, 0 3px 0 var(--outline); }
.ml-choice.on { background: var(--green); box-shadow: inset 0 4px 0 #7fd47f, inset 0 -6px 0 #2f7d32, 0 3px 0 var(--outline); }
.ml-score { color: var(--ink); }
#app:has(.ml-canvas) { gap: 8px; padding-top: 10px; padding-bottom: 10px; }
#app:has(.ml-canvas):has(> .abort) { padding-top: 34px; }
.ml-prompt { padding: 4px 8px; }
.ml-prompt h2 { font-size: 15px; }
.ml-canvas-wrap { position: relative; display: flex; justify-content: center; }
.ml-canvas { width: min(100%, 52vh); }
.ml-restore { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(255, 246, 220, 0.8); color: var(--red); }
.ml-armed { background: #e46e98 !important; color: #fff4d6 !important; }
.ml-who { margin: 0; }
.ml-hint { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px; padding: 10px 4px; background: var(--paper-light); border: 3px solid var(--wood-dark); }
.ml-l { width: 20px; height: 26px; display: flex; align-items: flex-end; justify-content: center; font-size: 17px; line-height: 1; color: var(--red); border-bottom: 3px solid var(--ink); }
.ml-hint.long .ml-l { width: 15px; font-size: 13px; height: 22px; }
.ml-l.ml-dash { border-bottom: 0; color: var(--ink); }
.ml-gap { width: 12px; }
.ml-pop { animation: ml-pop 0.45s ease-out; }
@keyframes ml-pop { 0% { transform: scale(1.12); background: #fff1b0; } 100% { transform: scale(1); } }
.ml-form { display: grid; grid-template-columns: 1fr auto; gap: 6px; }
.ml-form input { font-size: 16px; padding: 12px 10px; }
.ml-send { padding: 10px 12px; font-size: 11px; background: var(--green); box-shadow: inset 0 3px 0 #7fd47f, inset 0 -4px 0 #2f7d32, 0 3px 0 var(--outline); }
.ml-fb { margin: 0; min-height: 1.7em; font-size: 10px; }
.ml-fb.close { color: #c06a1f; animation: ml-pop 0.45s ease-out; }
.ml-fb.miss { color: var(--ink-soft); }
.ml-mine { display: flex; flex-direction: column; gap: 4px; }
.ml-mine span { padding: 6px 8px; background: var(--paper-light); border: 2px solid var(--paper-dark); font-size: 10px; color: var(--ink-soft); overflow-wrap: anywhere; }
.ml-mine span.close { color: #c06a1f; border-color: #f0b13a; }
.ml-got h1 { color: var(--green); }
.ml-word { color: var(--red); font-weight: normal; }
.ml-gain, .ml-plus { color: #2f7d32; }
.ml-reveal { font-size: 20px; overflow-wrap: anywhere; }
`;
