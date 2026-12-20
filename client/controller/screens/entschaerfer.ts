import {
  ENT,
  ENT_DIM,
  ENT_GLYPH_SIZE,
  ENT_HEX,
  ENT_LAMPS,
  ENT_MODS,
  type EntCell,
  type EntDir,
  type EntModView,
  type EntPage,
  type EntPrivate,
  type EntState,
  drawEntGlyph,
  drawEntMaze,
  entClock,
  entFlashAt,
  entHoldCount,
  entMorseRx,
} from '../../../shared/entschaerfer';
import { type Builder, type Screen, app, el, escapeHtml, handyMode, nameOf, q, send, store, tvHint } from '../core';
import { haptic } from '../haptic';

/**
 * Bombenentschärfer (Handy, hochkant).
 * - Entschärfer: Bombe zum Bedienen – Reiter je Modul, darunter das gewählte Modul groß (Drähte schneiden, Not-Aus
 *   tippen/halten, Symbol-Tasten, Lampen, Funkgerät, Schacht mit Steuerkreuz). Keine Regeln – die haben die Experten.
 * - Experten: nur ihre Handbuch-Seiten (aus `privateFor`), blätterbar; die Seite folgt dem Modul, an dem der
 *   Entschärfer gerade ist. Die Bombe selbst steht am TV.
 * Screen-Keys ohne „over“/„out“ & Co. (sonst hängt main.ts die Zuschauer-Leiste an).
 */

const ent = () => (store.state?.mini?.kind === 'entschaerfer' ? store.state.mini.state : null);
const priv = (): EntPrivate | null => (store.priv?.kind === 'entschaerfer' ? store.priv.state : null);

/** Hinweis im Labor-Look (BUMM/ENTSCHÄRFT mit großem Symbol und Vibration) */
const entMessage = (title: string, sub = '', cls = ''): Builder => () => {
  const icon = cls === 'bad' ? '💥' : cls === 'good' ? '✅' : '';
  app.append(el(`<div class="ent ent-msg ${cls}">${icon ? `<div class="ent-big">${icon}</div>` : ''}<h2>${escapeHtml(title)}</h2><p>${escapeHtml(sub)}</p></div>`));
  if (cls === 'bad') haptic([220, 80, 320]);
  else if (cls === 'good') haptic('win');
  return null;
};

export function pickEntschaerfer(s: EntState): Screen {
  const id = store.playerId!;
  // Handy-Modus (kein TV): Zuschauer sehen die Bombe von außen – Uhr, Fehler, wer entschärft, welche Module schon aus sind
  if (!s.players.includes(id)) {
    if (handyMode()) return [`ent-zu-h-${s.bomb}`, buildSpectate];
    return ['ent-zu', entMessage('Du schaust zu', `Diese Runde läuft ohne dich – ${tvHint('schau auf den Fernseher!')}`)];
  }
  if (s.sub === 'over') {
    const safe = s.results.filter((r) => r === 'safe').length;
    return ['ent-ende', entMessage(`${safe} von ${s.bombs} entschärft`, 'Gleich kommt das Ergebnis.', safe ? 'good' : 'bad')];
  }
  if (s.sub === 'boom') return [`ent-res-${s.bomb}-boom`, entMessage('BUMM!', s.why === 'zeit' ? 'Die Zeit ist abgelaufen.' : 'Drei Fehler – das war einer zu viel.', 'bad')];
  if (s.sub === 'safe') return [`ent-res-${s.bomb}-safe`, entMessage('ENTSCHÄRFT!', `Noch ${entClock(s.clock)} auf der Uhr – gut geredet!`, 'good')];
  if (s.defuser === id) return [`ent-def-${s.bomb}`, buildDefuser];
  const p = priv();
  if (!p || p.bomb !== s.bomb || p.role !== 'expert') return ['ent-warte', entMessage('Handbuch wird verteilt …')];
  return [`ent-exp-${s.bomb}-${p.pages.map((x) => x.mod).join('.')}`, buildExpert];
}

// ---------------------------------------------------------------- Kopfzeile (beide Rollen)

function head(label: string) {
  return `<div class="ent-head"><span class="ent-role">${label}</span><span class="ent-x"><i></i><i></i><i></i></span><span class="ent-clock">0:00</span></div>`;
}

/** Uhr + Strikes laufen lokal weiter (der Server schickt nur bei Änderungen) */
function headTicker(root: HTMLElement) {
  let rx = performance.now();
  let last: EntState | null = null;
  const clock = q(root, '.ent-clock');
  const xs = [...root.querySelectorAll<HTMLElement>('.ent-x i')];
  const frame = () => {
    if (!root.isConnected) return;
    const s = ent();
    if (s) {
      if (s !== last) {
        last = s;
        rx = performance.now();
      }
      const running = s.sub === 'defuse' && !s.paused;
      const left = running ? Math.max(0, s.clock - (performance.now() - rx)) : s.clock;
      clock.textContent = s.paused ? `⏸ ${entClock(left)}` : entClock(left);
      clock.classList.toggle('urgent', running && left < 10_000);
      xs.forEach((x, i) => x.classList.toggle('on', i < s.strikes));
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/**
 * Funkgerät: wann am Handy der letzte Empfang begann (`performance.now()`), je Bombe und Modul. Wird bei jedem neuen
 * Stand nachgeführt (`rx` neu → `rxAge` zurückrechnen) und übersteht so das Wechseln der Reiter.
 */
const rxClock = new Map<string, { rx: number; t0: number }>();
function syncRxClock(s: EntState) {
  s.mods.forEach((m, i) => {
    if (m.kind !== 'morse' || !m.rx) return;
    const key = `${s.bomb}-${i}`;
    if (rxClock.get(key)?.rx !== m.rx) rxClock.set(key, { rx: m.rx, t0: performance.now() - m.rxAge });
  });
}

const batteries = (n: number) => (n ? '<i class="ent-batt"></i>'.repeat(n) : '<span class="ent-nobatt">keine</span>');

// ---------------------------------------------------------------- Zuschauer (Handy-Modus)

/** Handy-Modus: Bombe von außen (was sonst der TV zeigt) – nicht bedienbar */
function buildSpectate() {
  const s0 = ent()!;
  const root = el(`
    <div class="ent ent-spec">
      ${head(`BOMBE ${s0.bomb + 1}/${s0.bombs}`)}
      <h2>Du schaust zu</h2>
      <p class="ent-spec-who"></p>
      <div class="ent-tabs ent-spec-mods"></div>
      <p class="ent-spec-res"></p>
    </div>`).firstElementChild as HTMLElement;
  app.append(root);
  headTicker(root);
  let key = '';
  return () => {
    const s = ent();
    if (!s) return;
    const k = JSON.stringify([s.sub, s.defuser, s.sel, s.mods.map((m) => m.done), s.results, nameOf(s.defuser)]);
    if (k === key) return;
    key = k;
    const status = s.sub === 'boom' ? '💥 BUMM!' : s.sub === 'safe' ? '✅ ENTSCHÄRFT!' : s.sub === 'over' ? 'Vorbei!' : `✂️ ${nameOf(s.defuser)} entschärft`;
    q(root, '.ent-spec-who').textContent = status;
    q(root, '.ent-spec-mods').innerHTML = s.mods
      .map((m, i) => `<span class="ent-tab${m.done ? ' done' : ''}${i === s.sel && s.sub === 'defuse' ? ' on' : ''}"><span>${ENT_MODS[m.kind].icon}</span><small>${ENT_MODS[m.kind].tv}</small><i></i></span>`)
      .join('');
    q(root, '.ent-spec-res').textContent = s.results.length ? s.results.map((r) => (r === 'safe' ? '✅' : '💥')).join(' ') : '';
  };
}

// ---------------------------------------------------------------- Entschärfer

function buildDefuser() {
  const s0 = ent()!;
  const root = el(`
    <div class="ent ent-def">
      ${head(`BOMBE ${s0.bomb + 1}/${s0.bombs}`)}
      <div class="ent-edge"><span class="ent-sn">SN ${escapeHtml(s0.serial)}</span><span class="ent-bats">🔋 ${batteries(s0.batteries)}</span></div>
      <div class="ent-banner"></div>
      <div class="ent-tabs"></div>
      <div class="ent-mod"></div>
      <div class="ent-tip hidden"></div>
    </div>`).firstElementChild as HTMLElement;
  app.append(root);
  headTicker(root);
  const tabs = q(root, '.ent-tabs');
  const box = q(root, '.ent-mod');
  const banner = q(root, '.ent-banner');
  const tip = q(root, '.ent-tip');

  // Reiter je Modul
  const tabBtns = s0.mods.map((m, i) => {
    const b = el(`<button class="ent-tab"><span>${ENT_MODS[m.kind].icon}</span><small>${ENT_MODS[m.kind].tv}</small><i></i></button>`).firstElementChild as HTMLButtonElement;
    b.addEventListener('click', () => {
      shown = i;
      send('sel', { m: i });
      sync();
    });
    tabs.append(b);
    return b;
  });

  let shown = s0.sel;
  let serverSel = s0.sel;
  let panel: { i: number; update: (m: EntModView, s: EntState) => void } | null = null;
  let strikes = s0.strikes;
  let doneCount = s0.mods.filter((m) => m.done).length;
  let tipSeq = s0.tip?.seq ?? 0;
  let tipTimer: number | undefined;

  const sync = () => {
    const s = ent();
    if (!s || s.bomb !== s0.bomb) return;
    syncRxClock(s);
    if (s.sel !== serverSel) {
      serverSel = s.sel;
      shown = s.sel;
    }
    tabBtns.forEach((b, i) => {
      b.classList.toggle('on', i === shown);
      b.classList.toggle('done', !!s.mods[i]?.done);
    });
    if (!panel || panel.i !== shown) {
      box.innerHTML = '';
      panel = { i: shown, update: buildModule(box, shown, s.mods[shown], s.bomb) };
    }
    panel.update(s.mods[shown], s);
    const live = s.sub === 'defuse' && !s.paused;
    box.classList.toggle('locked', !live);
    banner.classList.toggle('hidden', live);
    banner.textContent =
      s.sub === 'brief'
        ? 'DU ENTSCHÄRFST! Sag den Experten, was du siehst – die Regeln haben nur sie.'
        : s.sub === 'countdown'
          ? 'Gleich tickt die Uhr …'
          : s.paused
            ? 'Uhr steht – Verbindung weg?'
            : '';
    // Rückmeldung: Strike / Modul geschafft
    if (s.strikes > strikes) haptic('bad');
    const done = s.mods.filter((m) => m.done).length;
    if (done > doneCount) haptic('win');
    strikes = s.strikes;
    doneCount = done;
    // Zuruf eines Bot-Experten
    if (s.tip && s.tip.seq !== tipSeq) {
      tipSeq = s.tip.seq;
      tip.textContent = `💬 ${nameOf(s.tip.by)}: „${s.tip.text}“`;
      tip.classList.remove('hidden');
      clearTimeout(tipTimer);
      tipTimer = window.setTimeout(() => tip.classList.add('hidden'), 12_000);
    }
  };
  return sync;
}

/** Baut die Bedienung eines Moduls und liefert die Update-Funktion */
function buildModule(box: HTMLElement, m: number, v0: EntModView, bomb: number): (v: EntModView, s: EntState) => void {
  box.append(el(`<div class="ent-mtitle">${ENT_MODS[v0.kind].icon} ${ENT_MODS[v0.kind].title}<i class="ent-led"></i></div>`));
  const led = q(box, '.ent-led');
  const wrap = (fn: (v: EntModView, s: EntState) => void) => (v: EntModView, s: EntState) => {
    led.classList.toggle('done', v.done);
    box.classList.toggle('solved', v.done);
    fn(v, s);
  };
  switch (v0.kind) {
    case 'draehte': {
      const list = el(`<div class="ent-wires"></div>`).firstElementChild as HTMLElement;
      const btns = v0.wires.map((w, i) => {
        const b = el(`<button class="ent-wire" style="--c:${ENT_HEX[w]};--d:${ENT_DIM[w]}"><span class="ent-wno">${i + 1}</span><span class="ent-wbar"></span><span class="ent-snip">✂</span></button>`).firstElementChild as HTMLButtonElement;
        b.addEventListener('click', () => {
          if (b.disabled) return;
          haptic('hit');
          send('cut', { m, w: i });
        });
        list.append(b);
        return b;
      });
      box.append(list, el(`<p class="ent-hint">Antippen = Draht schneiden. Von oben gezählt.</p>`));
      return wrap((v) => {
        if (v.kind !== 'draehte') return;
        btns.forEach((b, i) => {
          b.classList.toggle('cut', v.cut[i]);
          b.disabled = v.cut[i] || v.done;
        });
      });
    }
    case 'knopf': {
      const ui = el(`
        <div class="ent-knopf">
          <div class="ent-ringbox"><button class="ent-pilz" style="--c:${ENT_HEX[v0.color]};--d:${ENT_DIM[v0.color]}"></button></div>
          <div class="ent-side"><small>ZÄHLER</small><b class="ent-count">-</b></div>
        </div>
        <div class="ent-sticker">${escapeHtml(v0.label)}</div>
        <p class="ent-hint">Kurz tippen oder gedrückt halten?</p>`);
      box.append(ui);
      const btn = q<HTMLButtonElement>(box, '.ent-pilz');
      const ringBox = q(box, '.ent-ringbox');
      const count = q(box, '.ent-count');
      let downAt = 0;
      const release = () => {
        if (!downAt) return;
        downAt = 0;
        btn.classList.remove('down');
        send('release', { m });
      };
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (downAt || btn.disabled) return;
        downAt = performance.now();
        btn.setPointerCapture?.(e.pointerId);
        btn.classList.add('down');
        haptic('tap');
        send('press', { m });
      });
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
      window.addEventListener('input-reset', release);
      let lastCount = 0;
      const frame = () => {
        if (!btn.isConnected) {
          window.removeEventListener('input-reset', release);
          return;
        }
        const c = downAt ? entHoldCount(performance.now() - downAt) : 0;
        count.textContent = c ? String(Math.min(9, c)) : '-';
        if (c && c !== lastCount) haptic('tick');
        lastCount = c;
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      return wrap((v) => {
        if (v.kind !== 'knopf') return;
        btn.disabled = v.done;
        ringBox.style.setProperty('--r', v.held && v.ring ? ENT_HEX[v.ring] : 'transparent');
        ringBox.classList.toggle('lit', v.held && !!v.ring);
      });
    }
    case 'symbole': {
      const grid = el(`<div class="ent-keys"></div>`).firstElementChild as HTMLElement;
      const keys = v0.syms.map((sym, i) => {
        const b = el(`<button class="ent-key"><canvas width="${ENT_GLYPH_SIZE * 5}" height="${ENT_GLYPH_SIZE * 5}"></canvas><i></i></button>`).firstElementChild as HTMLButtonElement;
        drawEntGlyph(q<HTMLCanvasElement>(b, 'canvas').getContext('2d')!, sym, 0, 0, 5, '#23262b');
        b.addEventListener('click', () => {
          if (b.disabled) return;
          haptic('tap');
          send('sym', { m, i });
        });
        grid.append(b);
        return b;
      });
      box.append(grid, el(`<p class="ent-hint">Vier Tasten in der richtigen Reihenfolge.</p>`));
      return wrap((v) => {
        if (v.kind !== 'symbole') return;
        keys.forEach((b, i) => {
          b.classList.toggle('pressed', v.pressed[i]);
          b.disabled = v.pressed[i] || v.done;
        });
      });
    }
    case 'lampen': {
      const grid = el(`<div class="ent-lamps"></div>`).firstElementChild as HTMLElement;
      const lamps = ENT_LAMPS.map((c) => {
        const b = el(`<button class="ent-lamp" style="--c:${ENT_HEX[c]};--d:${ENT_DIM[c]}"></button>`).firstElementChild as HTMLButtonElement;
        b.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          if (box.classList.contains('locked') || b.disabled) return;
          haptic('tap');
          echo = { c, until: performance.now() + 220 };
          send('lamp', { m, c });
        });
        grid.append(b);
        return b;
      });
      const stages = el(`<div class="ent-stages"></div>`).firstElementChild as HTMLElement;
      box.append(grid, stages, el(`<p class="ent-hint">Folge anschauen, Experten fragen, drücken.</p>`));
      let v = v0 as Extract<EntModView, { kind: 'lampen' }>;
      let seq = -1;
      let t0 = 0;
      let echo: { c: string; until: number } | null = null;
      const frame = () => {
        if (!grid.isConnected) return;
        const now = performance.now();
        const s = ent();
        const on = !v.done && s?.sub === 'defuse' && now >= t0 ? entFlashAt(v.flash, now - t0) : null;
        lamps.forEach((b, i) => b.classList.toggle('lit', on === ENT_LAMPS[i] || (!!echo && echo.until > now && echo.c === ENT_LAMPS[i])));
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      return wrap((nv) => {
        if (nv.kind !== 'lampen') return;
        v = nv;
        if (nv.flashSeq !== seq) {
          seq = nv.flashSeq;
          t0 = performance.now() + 500;
        }
        lamps.forEach((b) => (b.disabled = nv.done));
        stages.innerHTML = Array.from({ length: nv.stages }, (_, k) => `<i class="${nv.done || k < nv.stage ? 'ok' : k === nv.stage ? 'cur' : ''}"></i>`).join('');
      });
    }
    case 'morse': {
      box.append(
        el(`
        <div class="ent-funk">
          <div class="ent-rxrow"><div class="ent-bulb"></div><button class="ent-rx">▶ EMPFANGEN</button></div>
          <div class="ent-rxbar"><i></i></div>
          <div class="ent-dial"><button class="ent-dm">◀</button><div class="ent-lcd"><small>KANAL</small><b>--</b></div><button class="ent-dp">▶</button></div>
        </div>
        <button class="btn-primary ent-tx">📡 FUNKEN</button>
        <p class="ent-hint">EMPFANGEN: Lämpchen morst das Wort einmal. Kanal einstellen, funken.</p>`),
      );
      const bulb = q(box, '.ent-bulb');
      const rx = q<HTMLButtonElement>(box, '.ent-rx');
      const bar = q(box, '.ent-rxbar i');
      const lcd = q(box, '.ent-lcd b');
      const tx = q<HTMLButtonElement>(box, '.ent-tx');
      const minus = q<HTMLButtonElement>(box, '.ent-dm');
      const plus = q<HTMLButtonElement>(box, '.ent-dp');
      rx.addEventListener('click', () => (haptic('tap'), send('rx', { m })));
      minus.addEventListener('click', () => (haptic('tick'), send('dial', { m, d: -1 })));
      plus.addEventListener('click', () => (haptic('tick'), send('dial', { m, d: 1 })));
      tx.addEventListener('click', () => (haptic('hit'), send('tx', { m })));
      let v = v0 as Extract<EntModView, { kind: 'morse' }>;
      let label = '';
      const frame = () => {
        if (!bulb.isConnected) return;
        const c = rxClock.get(`${bomb}-${m}`);
        const live = !v.done && ent()?.sub === 'defuse';
        const r = c && c.rx === v.rx && live ? entMorseRx(v.code, performance.now() - c.t0) : null;
        bulb.classList.toggle('lit', !!r?.lit);
        rx.classList.toggle('on', !!r?.playing);
        bar.style.width = `${r?.playing ? Math.round(r.progress * 100) : 0}%`;
        const l = r?.playing ? '↻ VON VORN' : v.rx ? '▶ NOCHMAL' : '▶ EMPFANGEN';
        if (l !== label) rx.textContent = label = l;
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      return wrap((nv) => {
        if (nv.kind !== 'morse') return;
        v = nv;
        lcd.textContent = String(nv.dial).padStart(2, '0');
        rx.disabled = nv.done;
        minus.disabled = nv.done || nv.dial <= ENT.DIAL_MIN;
        plus.disabled = nv.done || nv.dial >= ENT.DIAL_MAX;
        tx.disabled = nv.done;
      });
    }
    case 'schacht': {
      box.append(
        el(`
        <div class="ent-maze"><canvas width="240" height="240"></canvas></div>
        <div class="ent-pad"><button data-d="n">▲</button><button data-d="w">◀</button><button data-d="o">▶</button><button data-d="s">▼</button></div>
        <p class="ent-hint">Weißer Punkt → rotes Dreieck. Wände sieht nur der Experte!</p>`),
      );
      const cv = q<HTMLCanvasElement>(box, 'canvas');
      const g = cv.getContext('2d')!;
      const pads = [...box.querySelectorAll<HTMLButtonElement>('.ent-pad button')];
      for (const b of pads) {
        b.addEventListener('click', () => {
          haptic('tick');
          send('move', { m, d: b.dataset.d as EntDir });
        });
      }
      return wrap((v) => {
        if (v.kind !== 'schacht') return;
        g.clearRect(0, 0, 240, 240);
        drawEntMaze(g, { x: 0, y: 0, cell: 40, walls: null, marks: v.marks, pos: v.pos, goal: v.goal, bg: '#16241c', grid: '#2f4a3a', ink: '#3d5a44' });
        for (const b of pads) b.disabled = v.done;
      });
    }
  }
}

// ---------------------------------------------------------------- Experte

function buildExpert() {
  const s0 = ent()!;
  const p0 = priv()!;
  const pages = p0.pages;
  const root = el(`
    <div class="ent ent-exp">
      ${head('📖 HANDBUCH')}
      <div class="ent-edge"><span class="ent-who"></span><span class="ent-sn">SN ${escapeHtml(s0.serial)}</span><span class="ent-bats">🔋 ${batteries(s0.batteries)}</span></div>
      <div class="ent-ptabs ${pages.length > 1 ? '' : 'hidden'}"></div>
      <div class="ent-page"></div>
    </div>`).firstElementChild as HTMLElement;
  app.append(root);
  headTicker(root);
  const tabs = q(root, '.ent-ptabs');
  const pageBox = q(root, '.ent-page');
  let shown = Math.max(0, pages.findIndex((p) => p.mod === s0.mods[s0.sel]?.kind));
  let lastSel = -1;
  const tabBtns = pages.map((p, i) => {
    const b = el(`<button class="ent-ptab"><span>${ENT_MODS[p.mod].icon}</span><small>${escapeHtml(p.title)}</small><i></i></button>`).firstElementChild as HTMLButtonElement;
    b.addEventListener('click', () => {
      shown = i;
      render();
      sync();
    });
    tabs.append(b);
    return b;
  });
  const render = () => {
    pageBox.innerHTML = '';
    pageBox.scrollTop = 0;
    renderPage(pageBox, pages[shown]);
  };
  render();
  const sync = () => {
    const s = ent();
    if (!s || s.bomb !== s0.bomb) return;
    // Die Seite folgt dem Modul, an dem der Entschärfer gerade ist (wenn man sie hat)
    if (s.sel !== lastSel) {
      lastSel = s.sel;
      const i = pages.findIndex((p) => p.mod === s.mods[s.sel]?.kind);
      if (i >= 0 && i !== shown) {
        shown = i;
        render();
      }
    }
    const here = s.mods[s.sel]?.kind;
    tabBtns.forEach((b, i) => {
      b.classList.toggle('on', i === shown);
      b.classList.toggle('here', pages[i].mod === here && s.sub === 'defuse');
      b.classList.toggle('done', s.mods.some((m) => m.kind === pages[i].mod && m.done));
    });
    const who = q(root, '.ent-who');
    who.innerHTML = `🧨 <b>${escapeHtml(nameOf(s.defuser))}</b>`;
    const page = pages[shown];
    const mod = s.mods.find((m) => m.kind === page.mod);
    pageBox.classList.toggle('solved', !!mod?.done);
    pageBox.classList.toggle('active', here === page.mod && s.sub === 'defuse');
  };
  return sync;
}

/** GROSS geschriebene Wörter fett (Schlüsselwörter der Regeln) */
const rich = (t: string) => escapeHtml(t).replace(/\b([A-ZÄÖÜ]{3,}[A-ZÄÖÜ-]*)\b/g, '<b>$1</b>');

function cellHtml(c: EntCell): string {
  if (typeof c === 'string') return escapeHtml(c);
  if ('sym' in c) return `<canvas class="ent-gl" data-sym="${c.sym}" width="${ENT_GLYPH_SIZE * 2}" height="${ENT_GLYPH_SIZE * 2}"></canvas>`;
  return `<span class="ent-sw" style="--c:${ENT_HEX[c.color]}"></span>${escapeHtml(c.text ?? '')}`;
}

function renderPage(box: HTMLElement, p: EntPage) {
  box.append(el(`<div class="ent-ptitle">${ENT_MODS[p.mod].icon} ${escapeHtml(p.title)}</div><p class="ent-lead">${rich(p.lead)}</p>`));
  for (const b of p.blocks ?? []) {
    box.append(el(`<div class="ent-block"><h3>${escapeHtml(b.head)}</h3><ol>${b.rules.map((r) => `<li>${rich(r)}</li>`).join('')}</ol></div>`));
  }
  if (p.table) {
    const t = p.table;
    box.append(
      el(`<table class="ent-table ent-t-${p.mod}"><thead><tr>${t.head.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${t.rows
        .map((r) => `<tr>${r.map((c) => `<td>${cellHtml(c)}</td>`).join('')}</tr>`)
        .join('')}</tbody></table>${t.note ? `<p class="ent-note">${rich(t.note)}</p>` : ''}`),
    );
    for (const cv of box.querySelectorAll<HTMLCanvasElement>('canvas.ent-gl')) drawEntGlyph(cv.getContext('2d')!, Number(cv.dataset.sym), 0, 0, 2, '#e9e4d6');
  }
  if (p.morse) {
    box.append(el(`<h3 class="ent-sub">Morse-Tabelle</h3><div class="ent-morse">${p.morse.map(([l, c]) => `<span><b>${l}</b>${c}</span>`).join('')}</div>`));
  }
  if (p.mazes) {
    const grid = el(`<div class="ent-mazes"></div>`).firstElementChild as HTMLElement;
    p.mazes.forEach((mz, i) => {
      const cell = 22;
      const wrap = el(`<div class="ent-mz"><small>Plan ${String.fromCharCode(65 + i)}</small><canvas width="${cell * 6 + 6}" height="${cell * 6 + 6}"></canvas></div>`).firstElementChild as HTMLElement;
      const g = q<HTMLCanvasElement>(wrap, 'canvas').getContext('2d')!;
      drawEntMaze(g, { x: 3, y: 3, cell, walls: mz.walls, marks: mz.marks, bg: '#16241c', grid: '#2f4a3a', ink: '#e8f2e0' });
      grid.append(wrap);
    });
    box.append(grid);
  }
  if (p.foot) box.append(el(`<p class="ent-note">${rich(p.foot)}</p>`));
}
