import type { ParcoursGain, ParcoursState } from '../../../shared/types';
import { GAIN_KINDS, PARCOURS as P, PART_DEFS, type PartType, gainTotal, parcoursMap } from '../../../shared/parcours';
import { partPix } from '../../art/parcours';
import { type Screen, app, el, escapeHtml, message, nameOf, q, send, store, tapButton } from '../core';
import { onInputReset, stickZone } from '../stick';
import { haptic } from '../haptic';

/**
 * Fallen-Parcours am Handy – durchgehend im Querformat (Wählen, Platzieren, Laufen, Warten, Wertung),
 * damit niemand zwischen den Phasen das Handy drehen muss. Hochkant gibt es den Hinweis „quer halten“
 * (wie beim Kart-Rennen); die Knöpfe funktionieren trotzdem.
 * Alle Knöpfe reagieren auf pointerdown (tapButton) – Screens werden nur bei neuem Screen-Key neu gebaut.
 */

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const pc = () => (store.state?.mini?.kind === 'parcours' ? store.state.mini.state : null);
const secs = (ms: number) => Math.max(1, Math.ceil(ms / 1000));

/** Teil-Bild, das in eine Box der Breite maxW passt (höchstens 3-fach) – Plattform/Planke in der Optik der Karte */
function partIcon(type: PartType, maxW = 84) {
  const c = partPix(type, pc()?.map).canvas;
  const scale = Math.min(3, maxW / c.width);
  c.className = 'pc-icon';
  c.style.width = `${c.width * scale}px`;
  c.style.height = `${c.height * scale}px`;
  return c;
}

/**
 * Gemeinsames Querlayout `.lx` für die Daumen-Phasen (Platzieren, Laufen): Kopf · Stick links ·
 * Infos Mitte · Knöpfe rechts – wie die anderen Quer-Spiele.
 * Die Modus-Klasse heißt bewusst `pc-lx-<mode>`: Hieße sie wie ein Knopf (z. B. `pc-place`), fände
 * `q(root, '.pc-place')` das ganze Layout statt des Knopfs – dann baute jeder Stick-Tipp das Teil sofort ein.
 */
function lxFrame(s: ParcoursState, mode: string, left: string, mid: string, right: string) {
  const id = store.playerId!;
  const color = hex(P.COLORS[s.colors[id] ?? 0]);
  const root = el(`
    <div class="lx pc-lx pc-lx-${mode}">
      <div class="lx-head">
        <span class="lx-tag"><i class="pc-dot" style="background:${color}"></i>Runde ${Math.max(1, s.round)}/${s.rounds}</span>
        <span class="pc-pts">${s.points[id] ?? 0}/${s.target} P</span>
        <span class="grow"></span>
      </div>
      <div class="lx-left pc-stick">${left}</div>
      <div class="lx-mid">${mid}</div>
      <div class="lx-right">${right}</div>
    </div>
  `);
  app.append(root);
  const pts = q(root, '.pc-pts');
  const head = () => {
    const st = pc();
    if (st) pts.textContent = `${st.points[store.playerId!] ?? 0}/${st.target} P`;
    return st;
  };
  return { root, head };
}

/** Querformat-Rahmen: Kopfzeile (Runde, Punkte), Inhalt, Dreh-Hinweis. Liefert Root + Updater für die Kopfzeile. */
function frame(s: ParcoursState, mode: string, body: string) {
  const id = store.playerId!;
  const color = hex(P.COLORS[s.colors[id] ?? 0]);
  const root = el(`
    <div class="pcq pcq-${mode}">
      <div class="pcq-top">
        <span><i class="pc-dot" style="background:${color}"></i>Runde ${Math.max(1, s.round)}/${s.rounds}</span>
        <span class="pc-pts">${s.points[id] ?? 0}/${s.target} P</span>
      </div>
      <div class="pcq-body">${body}</div>
    </div>
  `);
  app.append(root);
  const pts = q(root, '.pc-pts');
  const head = () => {
    const st = pc();
    if (st) pts.textContent = `${st.points[store.playerId!] ?? 0}/${st.target} P`;
    return st;
  };
  return { root, head };
}

export function pickParcours(s: ParcoursState): Screen {
  const id = store.playerId!;
  if (!(id in s.points)) return ['spectate', message('Du schaust zu')];
  if (s.sub === 'intro') {
    return [
      'pc-intro',
      () =>
        buildWait(
          s,
          'Fallen-Parcours',
          `Karte: ${parcoursMap(s.map).name}\n\nJede Runde baut jeder ein Teil in die Strecke – dann rennen alle ${parcoursMap(s.map).route}.\n\nPunkte gibt es nur, wenn manche ankommen – aber nicht alle! Halte das Handy quer.`,
        ),
    ];
  }
  if (s.sub === 'build') {
    const b = s.builders[id];
    if (!b) return [`pc-watch-${s.round}`, () => buildWait(s, 'Du schaust zu', 'Nächste Runde bist du wieder dabei.')];
    if (b.stage === 'done') {
      return b.skipped
        ? [
            `pc-skip-${s.round}`,
            () => buildWait(s, b.pass ? 'Ausgesetzt' : 'Übersprungen', b.pass ? 'Diese Runde ohne dein Teil – warte auf die anderen ...' : 'Du warst zu lange untätig – diese Runde ohne dein Teil.'),
          ]
        : [`pc-done-${s.round}`, () => buildWait(s, 'Eingebaut!', 'Warte auf die anderen ...')];
    }
    if (b.stage === 'pick') return [`pc-pick-${s.round}`, () => buildPick(s)];
    return [`pc-place-${s.round}-${b.pick}`, () => buildPlace(s, b.pick!)];
  }
  if (s.sub === 'countdown' || s.sub === 'run') {
    const r = s.runners[id];
    if (!r) return [`pc-watch-${s.round}`, () => buildWait(s, 'Du schaust zu', 'Nächste Runde bist du wieder dabei.')];
    if (r.st === 'dead') {
      const why = r.zzz
        ? 'Eingeschlafen – du warst zu lange untätig.'
        : r.quit
          ? 'Aufgegeben.'
        : r.by && r.by !== id
          ? `${nameOf(r.by)}s Falle hat dich erwischt.`
          : r.by === id
            ? 'Von deiner eigenen Falle ...'
            : parcoursMap(s.map).fall;
      return [`pc-dead-${s.round}`, () => buildWait(s, r.zzz ? 'Zzz ...' : 'Erwischt!', `${why}\nWarte, bis alle fertig sind.`)];
    }
    if (r.st === 'goal') {
      const m = parcoursMap(s.map);
      return [`pc-goal-${s.round}`, () => buildWait(s, r.place === 1 ? `Erster ${m.atGoal}!` : `Angekommen – ${m.atGoal}!`, `${m.cheer} Schau, wer es noch schafft.`)];
    }
    return [`pc-run-${s.round}`, () => buildRun(s)];
  }
  return [`pc-score-${s.round}-${s.sub}`, () => buildScore(s)];
}

function buildWait(s: ParcoursState, title: string, sub: string) {
  const { head } = frame(s, 'wait', `<div class="pcq-center"><h2>${escapeHtml(title)}</h2><p>${escapeHtml(sub).replace(/\n/g, '<br>')}</p></div>`);
  return () => void head();
}

function afkText(ms: number, what: 'build' | 'run') {
  if (ms <= 0) return '';
  return what === 'build' ? `Noch ${secs(ms)}s, dann wirst du übersprungen!` : `Beweg dich! In ${secs(ms)}s schläfst du ein.`;
}

function buildPick(s: ParcoursState) {
  const b = s.builders[store.playerId!];
  const { root, head } = frame(s, 'pick', `<div class="pcq-cards"></div><p class="pcq-hint"></p>`);
  const cards = q(root, '.pcq-cards');
  for (const type of b.choice) {
    const d = PART_DEFS[type];
    const btn = el(`<button class="pc-card"><span class="pc-card-icon"></span><span class="pc-card-text"><b>${d.name}</b><small>${d.desc}</small></span></button>`)
      .firstElementChild as HTMLButtonElement;
    q(btn, '.pc-card-icon').append(partIcon(type));
    tapButton(btn, () => {
      send('pick', { type });
      haptic('tap');
    });
    cards.append(btn);
  }
  const hint = q(root, '.pcq-hint');
  return () => {
    const st = head();
    const me = st?.builders[store.playerId!];
    if (!st || !me) return;
    const warn = afkText(me.afk, 'build');
    hint.textContent = warn || 'Tippe auf ein Teil – dann platzierst du es mit dem Joystick.';
    hint.classList.toggle('warn', !!warn);
  };
}

function buildPlace(s: ParcoursState, type: PartType) {
  const d = PART_DEFS[type];
  const { root, head } = lxFrame(
    s,
    'place',
    '<span class="st-label">SCHIEBEN · Daumen irgendwo aufsetzen</span>',
    `
    <div class="pcq-info">
      <span class="pc-card-icon"></span>
      <b>${d.name}</b>
      <small class="pc-status"></small>
      <small class="pcq-hint"></small>
      <button class="secondary small pc-skip" style="font-size:8px">Passt nirgends? Aussetzen</button>
    </div>
  `,
    `
      <div class="pcq-row">
        <button class="secondary pc-back">Zurück</button>
        ${d.rots > 1 ? '<button class="secondary pc-rot">Drehen</button>' : ''}
      </div>
      <button class="big-btn pc-place">PLATZIEREN</button>
  `,
  );
  q(root, '.pc-card-icon').append(partIcon(type, 64));
  stickZone(q(root, '.pc-stick'), (x, y) => send('stick', { x, y }));
  tapButton(q(root, '.pc-back'), () => (send('unpick'), haptic('tick')));
  confirmTap(q(root, '.pc-skip'), 'Wirklich? Nochmal tippen', () => send('skip'));
  const rot = root.querySelector<HTMLButtonElement>('.pc-rot');
  if (rot) tapButton(rot, () => (send('rotate'), haptic('tick')));
  const place = q<HTMLButtonElement>(root, '.pc-place');
  let wasOk = false;
  tapButton(place, () => {
    if (place.disabled) return haptic('bad');
    send('place');
    haptic('hit');
  });
  const status = q(root, '.pc-status');
  const hint = q(root, '.pcq-hint');
  return () => {
    const st = head();
    const b = st?.builders[store.playerId!];
    if (!st || !b) return;
    place.disabled = !b.ok;
    if (b.ok && !wasOk) haptic('tick');
    wasOk = b.ok;
    status.textContent = b.ok ? 'Passt hier!' : 'Hier nicht möglich';
    status.classList.toggle('bad', !b.ok);
    const warn = afkText(b.afk, 'build');
    hint.textContent = warn || 'Schieb den Geist auf dem Fernseher an die richtige Stelle.';
    hint.classList.toggle('warn', !!warn);
  };
}

/** Knopf, der erst beim zweiten Tippen (innerhalb von 3 s) auslöst – gegen versehentliches Aufgeben/Aussetzen */
function confirmTap(btn: HTMLElement, ask: string, fn: () => void) {
  const label = btn.textContent ?? '';
  let armedUntil = 0;
  tapButton(btn, () => {
    const now = performance.now();
    if (now < armedUntil) {
      armedUntil = 0;
      btn.textContent = label;
      haptic('hit');
      fn();
      return;
    }
    armedUntil = now + 3000;
    btn.textContent = ask;
    haptic('tick');
    setTimeout(() => {
      if (performance.now() >= armedUntil) btn.textContent = label;
    }, 3100);
  });
}

function buildRun(s: ParcoursState) {
  const { root, head } = lxFrame(
    s,
    'run',
    '<span class="st-label">LAUFEN ◀ ▶ · Daumen irgendwo aufsetzen</span>',
    '<p class="pcq-hint pc-run-hint"></p><button class="secondary small pc-giveup" style="font-size:8px">Festgesteckt? Aufgeben</button>',
    '<button class="big-btn jump pc-jump">SPRINGEN</button>',
  );
  stickZone(q(root, '.pc-stick'), (x) => send('stick', { x, y: 0 }), { axis: 'x' });
  const jump = q<HTMLButtonElement>(root, '.pc-jump');
  let pointer: number | null = null;
  jump.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    jump.setPointerCapture(e.pointerId);
    pointer = e.pointerId;
    jump.classList.add('down');
    send('jump', { down: true });
    haptic('tick');
  });
  const release = () => {
    if (pointer === null) return;
    pointer = null;
    jump.classList.remove('down');
    send('jump', { down: false });
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId === pointer) release();
  };
  jump.addEventListener('pointerup', up);
  jump.addEventListener('pointercancel', up);
  // Handy gedreht / Overlay: Sprung-Taste loslassen
  onInputReset(root, release);

  jump.addEventListener('contextmenu', (e) => e.preventDefault());
  const hint = q(root, '.pc-run-hint');
  const giveup = q(root, '.pc-giveup');
  confirmTap(giveup, 'Wirklich? Nochmal tippen', () => send('giveup'));
  return () => {
    const st = head();
    if (!st) return;
    giveup.classList.toggle('hidden', st.sub !== 'run');
    const warn = st.sub === 'run' ? afkText(st.runners[store.playerId!]?.afk ?? 0, 'run') : '';
    hint.textContent = st.sub === 'countdown' ? `Gleich geht’s los! ${secs(st.endsIn)}` : warn || `Ab ${parcoursMap(st.map).toGoal}! Länger drücken = höher springen`;
    hint.classList.toggle('warn', !!warn);
  };
}

const ZERO: ParcoursGain = { goal: 0, first: 0, traps: 0 };

/**
 * Balken wie am TV: bisherige Runden gedämpft, diese Runde leuchtend (wächst per CSS an), Ziellinie bei
 * `target`. `units` = Skala (Zielpunktzahl oder mehr, wenn jemand drüber ist).
 */
function barHtml(history: ParcoursGain[], now: boolean, target: number, units: number) {
  const segs: string[] = [];
  history.forEach((g, ri) => {
    const fresh = now && ri === history.length - 1;
    GAIN_KINDS.forEach((k, ki) => {
      const v = g[k.key];
      if (!v) return;
      const style = `width:${(v / units) * 100}%;background:${hex(k.color)}${fresh ? `;animation-delay:${0.35 + ki * 0.45}s` : ''}`;
      segs.push(`<i class="pc-seg${fresh ? ' new' : ''}" style="${style}">${(v / units) * 100 > 7 ? k.short : ''}</i>`);
    });
  });
  return `<span class="pc-bar">${segs.join('')}<span class="pc-line" style="left:${(target / units) * 100}%"></span></span>`;
}

function buildScore(s: ParcoursState) {
  const id = store.playerId!;
  const now = s.sub === 'score';
  const g = (now && s.last?.gains[id]) || ZERO;
  const verdict = s.sub === 'over' ? 'Spiel vorbei!' : s.last?.verdict === 'easy' ? 'Zu leicht!' : s.last?.verdict === 'hard' ? 'Zu schwer!' : 'Wertung';
  const lines =
    s.sub === 'over'
      ? 'Schau auf den Fernseher!'
      : s.last?.verdict !== 'ok'
        ? s.last?.verdict === 'easy'
          ? 'Alle sind angekommen – niemand bekommt Punkte.'
          : 'Keiner hat es geschafft – niemand bekommt Punkte.'
        : gainTotal(g)
          ? GAIN_KINDS.filter((k) => g[k.key]).map((k) => `${k.label} +${g[k.key]}`).join(' · ')
          : 'Diesmal keine Punkte';
  const ids = Object.keys(s.points);
  const units = Math.max(s.target, ...ids.map((pid) => s.points[pid] ?? 0));
  const hist = (pid: string) => s.history[pid] ?? [];
  const legend = GAIN_KINDS.map((k) => `<span><i style="background:${hex(k.color)}">${k.short}</i>${k.label}</span>`).join('');
  const ranking = [...ids]
    .sort((a, b) => s.points[b] - s.points[a])
    .map(
      (pid) =>
        `<li${pid === id ? ' class="me"' : ''}><i class="pc-dot" style="background:${hex(P.COLORS[s.colors[pid] ?? 0])}"></i><span class="pc-rname">${escapeHtml(nameOf(pid).replace(/^Bot\s+/, ''))}</span>${barHtml(hist(pid), now, s.target, units)}<b>${s.points[pid]}</b></li>`,
    )
    .join('');
  frame(
    s,
    'score',
    `<div class="pcq-center pc-me"><h2>${verdict}</h2><p>${escapeHtml(lines)}</p><div class="pc-mybar">${barHtml(hist(id), now, s.target, units)}</div><p class="pc-big">${s.points[id] ?? 0} / ${s.target} Punkte</p><p class="pc-legend">${legend}</p></div><ol class="pc-rank">${ranking}</ol>`,
  );
  return null;
}
