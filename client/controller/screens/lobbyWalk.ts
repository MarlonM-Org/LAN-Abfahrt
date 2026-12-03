import type { MiniKind } from '../../../shared/types';
import { LOBBY, LOBBY_CABINET_X, LOBBY_GOAL, LOBBY_LIFT, LOBBY_PLATS, POSE, lobbyLiftY, lobbyTime } from '../../../shared/lobby';
import { CABINET_ACCENTS } from '../../art/arcadeHall';
import { MINI_INFO, fitsPlayers } from '../../../shared/games';
import { playerColor } from '../../../shared/players';
import { app, el, q, socket, store } from '../core';
import { onInputReset, stickZone } from '../stick';
import { haptic } from '../haptic';
import { serverNow } from '../../timesync';

/**
 * Lobby „🕹️ Laufen“ (Arcade): die eigene Figur im Jump'n'Run der Arcade-Halle am TV steuern – Stick links/rechts =
 * laufen, SPRUNG (länger halten = höher; Stick hoch geht auch), Stick runter = durch dünne Plattformen fallen. Am
 * Boden vor einem Automaten stehen = Stimme für sein Spiel (bei „Alle dürfen wählen“); 🪙 schaltet den Automaten auf ein
 * anderes Spiel, der VIP startet mit ▶ das Spiel vor ihm. Oben eine kleine Seitenansicht der Halle: Automaten mit ihren
 * Spielen, Parkour bis zum Pokal und alle Figuren als Punkte. Hochkant wie die Liste (kein Drehen beim Reiterwechsel).
 *
 * Reiter „📋 Liste · 🕹️ Laufen“ in beiden Ansichten; die Wahl merkt sich jedes Handy. Ohne gemerkte Wahl startet der
 * VIP in der Liste (er sucht aus und startet), alle anderen im Laufen.
 */

export type LobbyTab = 'list' | 'walk';
const TAB_KEY = 'lanabfahrt.lobbyTab';

let chosen: LobbyTab | null = (() => {
  try {
    const v = localStorage.getItem(TAB_KEY);
    return v === 'list' || v === 'walk' ? v : null;
  } catch {
    return null;
  }
})();

/** Laufen geht gerade: Arcade-Auswahl am TV (Arcade-Modus, kein Leaderboard groß) */
export const walkAvailable = () => !!store.state?.lobby?.walk;

/**
 * Zurück aus einem Spiel (Regelkarte, Minispiel, Ergebnis …) in die Lobby: erst einmal laufen – auch der VIP, der das
 * Spiel aus der Liste gestartet hat (Marlon 03.12.: „man kann nur ganz am Anfang laufen“). Die Liste ist einen Tipp weg.
 */
let wasAway = false;
export function notePhase(phase: string | undefined) {
  if (phase && phase !== 'lobby') wasAway = true;
  else if (phase === 'lobby' && wasAway) {
    wasAway = false;
    chosen = 'walk';
  }
}

/** Aktueller Reiter der Lobby (ohne Laufen immer die Liste) */
export function lobbyTab(vip: boolean): LobbyTab {
  if (!walkAvailable()) return 'list';
  return chosen ?? (vip ? 'list' : 'walk');
}

function setLobbyTab(t: LobbyTab) {
  chosen = t;
  try {
    localStorage.setItem(TAB_KEY, t);
  } catch {
    /* privater Modus – gilt bis zum Neuladen */
  }
}

/** Reiter „📋 Liste · 🕹️ Laufen“ – `onSwitch` baut den Screen neu (neuer Screen-Key) */
export function lobbyTabs(active: LobbyTab, onSwitch: () => void): HTMLElement {
  const row = el(`<div class="mode-tabs lobby-tabs"></div>`).firstElementChild as HTMLElement;
  for (const [t, label] of [
    ['list', '📋 Liste'],
    ['walk', '🕹️ Laufen'],
  ] as const) {
    const b = el(`<button class="mode-tab ${t === active ? 'active' : 'secondary'}">${label}</button>`).firstElementChild as HTMLButtonElement;
    b.addEventListener('click', () => {
      if (t === active) return;
      setLobbyTab(t);
      onSwitch();
    });
    row.append(b);
  }
  return row;
}

/** Ausschnitt der Halle auf der Karte (Welt-Koordinaten): rechts vom QR-Automaten bis zur Wand, oben bis zur Tafel */
const MAP = { x0: 124, x1: 476, y0: 0, y1: 140 };
const px = (x: number) => ((x - MAP.x0) / (MAP.x1 - MAP.x0)) * 100;
const py = (y: number) => ((y - MAP.y0) / (MAP.y1 - MAP.y0)) * 100;
const box = (x0: number, y0: number, x1: number, y1: number) => `left:${px(x0)}%;top:${py(y0)}%;width:${px(x1) - px(x0)}%;height:${py(y1) - py(y0)}%`;

export function buildLobbyWalk(vip: boolean, onTab: () => void) {
  const root = el(`
    <div class="lw">
      <div class="lw-map"><div class="lw-level"></div></div>
      <div class="lw-status"><b class="lw-title"></b><small class="lw-sub"></small></div>
      <div class="lw-pad">
        <div class="lw-stick"><span class="st-label">◀ ▶ laufen · ▼ runter</span></div>
        <div class="lw-btns">
          ${vip ? '<button class="btn-primary lw-start" disabled>▶ Starten</button>' : ''}
          <button class="secondary lw-switch" disabled>🪙 Anderes Spiel</button>
          <button class="lw-jump">SPRUNG</button>
        </div>
      </div>
    </div>
  `).firstElementChild as HTMLElement;
  root.prepend(lobbyTabs('walk', onTab));
  const level = q(root, '.lw-level');
  const title = q(root, '.lw-title');
  const sub = q(root, '.lw-sub');
  const startBtn = root.querySelector<HTMLButtonElement>('.lw-start');
  const switchBtn = q<HTMLButtonElement>(root, '.lw-switch');
  const jumpBtn = q<HTMLButtonElement>(root, '.lw-jump');

  // Karte: Boden, Automaten mit Spiel-Icon, Parkour (Lautsprecher, Regal, Block, Dächer, Schild mit Pokal), Aufzug
  level.append(el(`<div class="lw-floor" style="top:${py(LOBBY.FLOOR_Y)}%"></div>`));
  const cabs = LOBBY_CABINET_X.map((x, i) => {
    const c = el(`<div class="lw-cab" style="${box(x - 20, LOBBY.ROOF_Y, x + 20, LOBBY.CAB_BOTTOM)};--c:${CABINET_ACCENTS[i % CABINET_ACCENTS.length]}"></div>`).firstElementChild as HTMLElement;
    level.append(c);
    return { el: c, kind: '' as MiniKind | '', fits: true, on: false, mine: false };
  });
  for (const p of LOBBY_PLATS) {
    if (p.id === 'roof0' || p.id === 'roof5') continue;
    level.append(el(`<div class="lw-plat lw-${p.id}" style="${box(p.x0, p.y, p.x1, p.y + Math.max(3, p.h))}"></div>`));
  }
  level.append(el(`<div class="lw-goal" style="left:${px(LOBBY_GOAL.x)}%;top:${py(LOBBY_GOAL.y)}%">🏆</div>`));
  const lift = el(`<div class="lw-plat lw-lift" style="${box(LOBBY_LIFT.x0, 0, LOBBY_LIFT.x1, 4)}"></div>`).firstElementChild as HTMLElement;
  level.append(lift);
  const moveLift = () => (lift.style.top = `${py(lobbyLiftY(serverNow()))}%`);
  moveLift();
  const liftTimer = window.setInterval(() => {
    if (!root.isConnected) return window.clearInterval(liftTimer);
    moveLift();
    tickClock();
  }, 100);
  const dots = new Map<string, HTMLElement>();

  stickZone(q(root, '.lw-stick'), (x, y) => socket.emit('lobby:move', { x, y }));
  // SPRUNG: gedrückt halten = höher (der Server bremst den Sprung, sobald losgelassen wird)
  let pointer: number | null = null;
  jumpBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    jumpBtn.setPointerCapture(e.pointerId);
    pointer = e.pointerId;
    jumpBtn.classList.add('down');
    socket.emit('lobby:jump', true);
    haptic('tick');
  });
  const release = () => {
    if (pointer === null) return;
    pointer = null;
    jumpBtn.classList.remove('down');
    socket.emit('lobby:jump', false);
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId === pointer) release();
  };
  jumpBtn.addEventListener('pointerup', up);
  jumpBtn.addEventListener('pointercancel', up);
  jumpBtn.addEventListener('contextmenu', (e) => e.preventDefault());
  onInputReset(root, release);
  switchBtn.addEventListener('click', () => socket.emit('lobby:switch'));
  startBtn?.addEventListener('click', () => {
    const kind = myCab();
    if (kind) socket.emit('vip:start', { mode: kind });
  });
  app.append(root);

  let lastAt = -1;
  let shown = '';
  /** Eigene Parkour-Uhr (nur Anzeige – gewertet wird auf dem Server): seit wann weg vom Boden, letztes eigenes Ziel */
  let runSince = 0;
  let goalSeen = -1;
  let finished = false;
  /** Eigene Zeit im Ziel – steht da, bis man wieder auf dem Boden ist */
  let myGoal: { ms: number; rec: boolean } | null = null;
  /** Spiel des Automaten, vor dem ich stehe (oder null) */
  const myCab = (): MiniKind | null => {
    const h = store.state?.lobby;
    const f = h?.walk?.figs[store.playerId ?? ''];
    return h && f && f[3] >= 0 ? (h.cabs[f[3]] ?? null) : null;
  };

  /** Text-Zeilen: Automat (Stimme/Start), sonst Parkour-Uhr bzw. eigene Zeit/Rekord, sonst Hinweis */
  const status = (): [string, string] => {
    const st = store.state;
    const h = st?.lobby;
    const walk = h?.walk;
    if (!st || !h || !walk) return ['', ''];
    const mine = walk.figs[store.playerId ?? ''];
    const at = mine ? mine[3] : -1;
    const n = st.players.filter((p) => p.connected && !p.removed).length;
    // (Spiel, das dieser ältere Handy-Code nicht kennt: wie kein Automat)
    const kind = at >= 0 && MINI_INFO[h.cabs[at]] ? h.cabs[at] : null;
    const votesOn = !!st.arcadeVote;
    const myVote = st.arcadeVote?.votes[store.playerId ?? ''];
    const best = walk.best ? `Rekord 🏆 ${walk.best.name.slice(0, 8)} ${lobbyTime(walk.best.ms)}` : '🏆 Noch kein Rekord';
    if (kind) {
      const info = MINI_INFO[kind];
      const fits = fitsPlayers(kind, n);
      let s: string;
      if (!fits) s = n < info.minPlayers ? `Erst ab ${info.minPlayers} Spielern` : `Höchstens ${info.maxPlayers} Spieler`;
      else if (myVote === kind) s = '♥ Deine Stimme';
      else if (myVote) s = `♥ Liste: ${MINI_INFO[myVote]?.icon ?? '?'}`;
      else s = vip ? '▶ Starten?' : 'Der VIP sieht dich hier 👀';
      return [`${info.icon} ${info.title}`, s];
    }
    if (myGoal) return [`🏆 ${lobbyTime(myGoal.ms)}${myGoal.rec ? ' NEU!' : ''}`, best];
    if (runSince) return [`⏱ ${lobbyTime(performance.now() - runSince)}`, best];
    return ['🕹️ Lauf zu einem Automaten', votesOn ? 'Davorstehen = Stimme' : vip ? 'Davorstehen, dann ▶ Starten' : '🏆 Oben wartet der Pokal'];
  };
  const showStatus = () => {
    const [t, s] = status();
    const key = `${t}|${s}`;
    if (key === shown) return;
    shown = key;
    title.textContent = t;
    sub.textContent = s;
    root.classList.toggle('lw-at', myCab() !== null);
  };
  /** Laufende Uhr: alle 100 ms neu schreiben */
  function tickClock() {
    if (runSince) showStatus();
  }

  return () => {
    const st = store.state;
    const h = st?.lobby;
    const walk = h?.walk;
    if (!st || !h || !walk) return;
    const mine = walk.figs[store.playerId ?? ''];
    const at = mine ? mine[3] : -1;
    const n = st.players.filter((p) => p.connected && !p.removed).length;

    // Automaten auf der Karte: Spiel-Icon, besetzt leuchtet, meiner mit weißem Rahmen, unpassende blass
    const occupied = new Set(Object.values(walk.figs).map((f) => f[3]));
    cabs.forEach((c, i) => {
      const kind = h.cabs[i];
      if (c.kind !== kind) {
        c.kind = kind;
        c.el.textContent = MINI_INFO[kind]?.icon ?? '?';
      }
      const fit = !MINI_INFO[kind] || fitsPlayers(kind, n);
      if (fit !== c.fits) c.el.classList.toggle('unfit', !(c.fits = fit));
      const on = occupied.has(i);
      if (on !== c.on) c.el.classList.toggle('on', (c.on = on));
      const m = i === at;
      if (m !== c.mine) c.el.classList.toggle('mine', (c.mine = m));
    });

    // Figuren als Punkte (in der Spielerfarbe, Körpermitte), die eigene groß
    for (const [id, f] of Object.entries(walk.figs)) {
      let d = dots.get(id);
      if (!d) {
        const p = st.players.find((pl) => pl.id === id);
        d = document.createElement('div');
        d.className = `lw-dot${id === store.playerId ? ' me' : ''}`;
        d.style.setProperty('--c', playerColor(p?.color).hex);
        level.append(d);
        dots.set(id, d);
      }
      d.style.left = `${px(f[0])}%`;
      d.style.top = `${py(f[1] - 9)}%`;
      d.classList.toggle('off', !st.players.find((pl) => pl.id === id)?.connected);
    }
    for (const [id, d] of dots) {
      if (walk.figs[id]) continue;
      d.remove();
      dots.delete(id);
    }

    // Parkour-Uhr: läuft, sobald die eigene Figur den Boden verlässt (nach dem Ziel erst wieder nach dem Boden);
    // Ziel → Zeit vom Server
    const g = walk.goal;
    if (goalSeen < 0) goalSeen = g?.n ?? 0;
    else if (g && g.n > goalSeen) {
      goalSeen = g.n;
      if (g.id === store.playerId) {
        myGoal = { ms: g.ms, rec: g.rec };
        runSince = 0;
        finished = true;
        haptic('win');
      }
    }
    const onFloor = !!mine && mine[5] !== POSE.Air && mine[1] >= LOBBY.FLOOR_Y - 0.5;
    if (onFloor) {
      runSince = 0;
      finished = false;
      myGoal = null;
    } else if (mine && !runSince && !finished) runSince = performance.now();

    // Vor einem Automaten angekommen: kurz vibrieren
    if (at !== lastAt) {
      if (at >= 0) haptic('tap');
      lastAt = at;
    }
    showStatus();
    const kind = at >= 0 && MINI_INFO[h.cabs[at]] ? h.cabs[at] : null;
    switchBtn.disabled = at < 0;
    if (startBtn) startBtn.disabled = !kind || !fitsPlayers(kind, n);
  };
}
