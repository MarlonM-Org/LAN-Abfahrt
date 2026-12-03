import { LAYER, LOBBY, LOBBY_GOAL, LOBBY_LADDERS, LOBBY_PLATS, LOBBY_RAFT, LOBBY_TOWER, POSE, lobbyRaftX, lobbyTime } from '../../../shared/lobby';
import { playerColor } from '../../../shared/players';
import { app, el, q, socket, store } from '../core';
import { onInputReset, stickZone } from '../stick';
import { haptic } from '../haptic';
import { serverNow } from '../../timesync';

/**
 * Lobby „🕹️ Laufen“ (Arcade): die eigene Figur im Jump'n'Run am Block-Turm auf dem TV steuern – Stick links/rechts =
 * laufen (Halbstufen geht man hinauf), an Leiter/Ranke hoch/runter = klettern, Stick runter = durch Bretter fallen;
 * SPRUNG (länger halten = höher; Stick hoch geht auch, an der Leiter = abspringen), SCHLAG = Faustschlag nach vorn.
 * Oben eine kleine Karte des Turms (vorn hell, hinten gedimmt, Leiter, Ranke, Floß, Pokal) mit allen Figuren als
 * Punkten, darunter die eigene Uhr bzw. Zeit und der Rekord des Abends. Gewählt und gestartet wird in der Liste (VIP).
 * Hochkant wie die Liste (kein Drehen beim Reiterwechsel).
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

/** Ausschnitt der Welt auf der Karte (der ganze Turm mit Boden) */
const MAP = { x0: 30, x1: 450, y0: 14, y1: 262 };
const px = (x: number) => ((x - MAP.x0) / (MAP.x1 - MAP.x0)) * 100;
const py = (y: number) => ((y - MAP.y0) / (MAP.y1 - MAP.y0)) * 100;
const box = (x0: number, y0: number, x1: number, y1: number) => `left:${px(x0)}%;top:${py(y0)}%;width:${px(x1) - px(x0)}%;height:${py(y1) - py(y0)}%`;

export function buildLobbyWalk(_vip: boolean, onTab: () => void) {
  const root = el(`
    <div class="lw">
      <div class="lw-map"><div class="lw-level"></div></div>
      <div class="lw-status"><b class="lw-title"></b><small class="lw-sub"></small></div>
      <div class="lw-pad">
        <div class="lw-stick"><span class="st-label">◀ ▶ laufen · ▲▼ Leiter</span></div>
        <div class="lw-btns">
          <button class="lw-punch">👊 SCHLAG</button>
          <button class="lw-jump">SPRUNG</button>
        </div>
      </div>
    </div>
  `).firstElementChild as HTMLElement;
  root.prepend(lobbyTabs('walk', onTab));
  const level = q(root, '.lw-level');
  const title = q(root, '.lw-title');
  const sub = q(root, '.lw-sub');
  const punchBtn = q<HTMLButtonElement>(root, '.lw-punch');
  const jumpBtn = q<HTMLButtonElement>(root, '.lw-jump');

  // Karte: Turm, Teile (vorn hell, hinten gedimmt, Ecken grau, Schleim grün), Leiter/Ranke, Floß, Pokal, Boden
  const T = LOBBY_TOWER;
  level.append(el(`<div class="lw-tower" style="${box(T.x0, T.top - T.depth, T.x1 + T.depth, LOBBY.FLOOR_Y)}"></div>`));
  level.append(el(`<div class="lw-floor" style="top:${py(LOBBY.FLOOR_Y)}%"></div>`));
  for (const p of LOBBY_PLATS) {
    if (p.mat === 'turm') continue;
    const layer = p.z === LAYER.Back ? 'b' : p.z === LAYER.Both ? 'o' : 'f';
    level.append(el(`<div class="lw-p lw-${layer} lw-${p.mat}" style="${box(p.x0, p.y, p.x1, p.y + Math.max(4, Math.min(p.h, 10)))}"></div>`));
  }
  for (const L of LOBBY_LADDERS) level.append(el(`<div class="lw-ladder lw-${L.kind}" style="${box(L.x - 3, L.top - 4, L.x + 3, L.bottom)}"></div>`));
  level.append(el(`<div class="lw-goal" style="left:${px(LOBBY_GOAL.x)}%;top:${py(LOBBY_GOAL.y)}%">🏆</div>`));
  const raft = el(`<div class="lw-p lw-f lw-raft" style="${box(0, LOBBY_RAFT.y, LOBBY_RAFT.w, LOBBY_RAFT.y + 5)}"></div>`).firstElementChild as HTMLElement;
  level.append(raft);
  const moveRaft = () => (raft.style.left = `${px(lobbyRaftX(serverNow()))}%`);
  moveRaft();
  const raftTimer = window.setInterval(() => {
    if (!root.isConnected) return window.clearInterval(raftTimer);
    moveRaft();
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
  // SCHLAG: beim Antippen (nicht erst beim Loslassen) – die Abklingzeit macht der Server
  punchBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    socket.emit('lobby:punch');
    haptic('tap');
    punchBtn.classList.add('down');
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave'] as const) punchBtn.addEventListener(ev, () => punchBtn.classList.remove('down'));
  punchBtn.addEventListener('contextmenu', (e) => e.preventDefault());
  app.append(root);

  let shown = '';
  let hits = -1;
  /** Eigene Turm-Uhr (nur Anzeige – gewertet wird auf dem Server): seit wann weg vom Boden, letztes eigenes Ziel */
  let runSince = 0;
  let goalSeen = -1;
  let finished = false;
  /** Eigene Zeit im Ziel – steht da, bis man wieder auf dem Boden ist */
  let myGoal: { ms: number; rec: boolean } | null = null;

  /** Text-Zeilen: eigene Zeit bzw. laufende Uhr, sonst Ziel; darunter der Rekord */
  const status = (): [string, string] => {
    const walk = store.state?.lobby?.walk;
    if (!walk) return ['', ''];
    const best = walk.best ? `Rekord 🏆 ${walk.best.name.slice(0, 8)} ${lobbyTime(walk.best.ms)}` : '🏆 Noch kein Rekord';
    if (myGoal) return [`🏆 ${lobbyTime(myGoal.ms)}${myGoal.rec ? ' NEU!' : ''}`, best];
    if (runSince) return [`⏱ ${lobbyTime(performance.now() - runSince)}`, best];
    return ['🗼 Rauf zum Pokal!', best];
  };
  const showStatus = () => {
    const [t, s] = status();
    const key = `${t}|${s}`;
    if (key === shown) return;
    shown = key;
    title.textContent = t;
    sub.textContent = s;
  };
  /** Laufende Uhr: alle 100 ms neu schreiben */
  function tickClock() {
    if (runSince) showStatus();
  }

  return () => {
    const st = store.state;
    const walk = st?.lobby?.walk;
    if (!st || !walk) return;
    const mine = walk.figs[store.playerId ?? ''];

    // Figuren als Punkte (in der Spielerfarbe, Körpermitte), die eigene groß; hinter dem Turm blasser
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
      d.classList.toggle('back', f[3] === LAYER.Back);
    }
    for (const [id, d] of dots) {
      if (walk.figs[id]) continue;
      d.remove();
      dots.delete(id);
    }

    // Turm-Uhr: läuft, sobald die eigene Figur den Boden verlässt (nach dem Ziel erst wieder nach dem Boden);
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
    // Getroffen: kurz vibrieren
    if (mine) {
      if (hits >= 0 && mine[7] > hits) haptic('hit');
      hits = mine[7];
    }
    showStatus();
  };
}
