import type { MiniKind } from '../../../shared/types';
import { LOBBY, LOBBY_CABINET_X } from '../../../shared/lobby';
import { CABINET_ACCENTS } from '../../art/arcadeHall';
import { MINI_INFO, fitsPlayers } from '../../../shared/games';
import { playerColor } from '../../../shared/players';
import { app, el, q, socket, store, tapButton } from '../core';
import { stickZone } from '../stick';
import { haptic } from '../haptic';

/**
 * Lobby „🕹️ Laufen“ (Arcade): die eigene Figur mit dem Stick durch die Arcade-Halle am TV steuern. Vor einem Automaten
 * stehen = Stimme für sein Spiel (bei „Alle dürfen wählen“); 🪙 schaltet den Automaten auf ein anderes Spiel, der VIP
 * startet mit ▶ das Spiel vor ihm. HÜPFEN ist der Spaß-Knopf (schubst Nachbarn bei der Landung ein Stück weg).
 * Oben eine kleine Karte der Halle: die sechs Automaten mit ihren Spielen und alle Figuren als Punkte.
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

/** Karten-Koordinaten (Prozent der Kartenbreite bzw. Höhe des Bodenstreifens) */
const mapX = (x: number) => 4 + ((x - LOBBY.X_MIN) / (LOBBY.X_MAX - LOBBY.X_MIN)) * 92;
const mapY = (y: number) => ((y - LOBBY.Y_MIN) / (LOBBY.Y_MAX - LOBBY.Y_MIN)) * 100;

export function buildLobbyWalk(vip: boolean, onTab: () => void) {
  const root = el(`
    <div class="lw">
      <div class="lw-map"><div class="lw-cabs"></div><div class="lw-floor"></div></div>
      <div class="lw-status"><b class="lw-title"></b><small class="lw-sub"></small></div>
      <div class="lw-pad">
        <div class="lw-stick"><span class="st-label">laufen</span></div>
        <div class="lw-btns">
          ${vip ? '<button class="btn-primary lw-start" disabled>▶ Starten</button>' : ''}
          <button class="secondary lw-switch" disabled>🪙 Anderes Spiel</button>
          <button class="lw-hop">HÜPFEN</button>
        </div>
      </div>
    </div>
  `).firstElementChild as HTMLElement;
  root.prepend(lobbyTabs('walk', onTab));
  const cabsEl = q(root, '.lw-cabs');
  const floor = q(root, '.lw-floor');
  const title = q(root, '.lw-title');
  const sub = q(root, '.lw-sub');
  const startBtn = root.querySelector<HTMLButtonElement>('.lw-start');
  const switchBtn = q<HTMLButtonElement>(root, '.lw-switch');

  const cabs = LOBBY_CABINET_X.map((x, i) => {
    const c = el(`<div class="lw-cab" style="left:${mapX(x)}%;--c:${CABINET_ACCENTS[i % CABINET_ACCENTS.length]}"></div>`).firstElementChild as HTMLElement;
    cabsEl.append(c);
    return { el: c, kind: '' as MiniKind | '', fits: true, on: false, mine: false };
  });
  const dots = new Map<string, HTMLElement>();

  stickZone(q(root, '.lw-stick'), (x, y) => socket.emit('lobby:move', { x, y }));
  tapButton(q(root, '.lw-hop'), () => {
    socket.emit('lobby:hop');
    haptic('tick');
  });
  switchBtn.addEventListener('click', () => socket.emit('lobby:switch'));
  startBtn?.addEventListener('click', () => {
    const kind = myCab();
    if (kind) socket.emit('vip:start', { mode: kind });
  });
  app.append(root);

  let lastAt = -1;
  let shown = '';
  /** Spiel des Automaten, vor dem ich stehe (oder null) */
  const myCab = (): MiniKind | null => {
    const h = store.state?.lobby;
    const f = h?.walk?.figs[store.playerId ?? ''];
    return h && f && f[3] >= 0 ? (h.cabs[f[3]] ?? null) : null;
  };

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

    // Figuren als Punkte (in der Spielerfarbe), die eigene groß
    for (const [id, f] of Object.entries(walk.figs)) {
      let d = dots.get(id);
      if (!d) {
        const p = st.players.find((pl) => pl.id === id);
        d = document.createElement('div');
        d.className = `lw-dot${id === store.playerId ? ' me' : ''}`;
        d.style.setProperty('--c', playerColor(p?.color).hex);
        floor.append(d);
        dots.set(id, d);
      }
      d.style.left = `${mapX(f[0])}%`;
      d.style.top = `${mapY(f[1])}%`;
      d.classList.toggle('off', !st.players.find((pl) => pl.id === id)?.connected);
    }
    for (const [id, d] of dots) {
      if (walk.figs[id]) continue;
      d.remove();
      dots.delete(id);
    }

    // Angekommen: kurz vibrieren
    if (at !== lastAt) {
      if (at >= 0) haptic('tap');
      lastAt = at;
    }

    // Was steht hier? Text kurz halten (Text-Diät)
    // (Spiel, das dieser ältere Handy-Code nicht kennt: wie kein Automat)
    const kind = at >= 0 && MINI_INFO[h.cabs[at]] ? h.cabs[at] : null;
    const votesOn = !!st.arcadeVote;
    const myVote = st.arcadeVote?.votes[store.playerId ?? ''];
    const fits = kind ? fitsPlayers(kind, n) : false;
    let t = '🕹️ Lauf zu einem Automaten';
    let s = votesOn ? 'Davorstehen = Stimme' : vip ? 'Davorstehen, dann ▶ Starten' : '';
    if (kind) {
      const info = MINI_INFO[kind];
      t = `${info.icon} ${info.title}`;
      if (!fits) s = n < info.minPlayers ? `Erst ab ${info.minPlayers} Spielern` : `Höchstens ${info.maxPlayers} Spieler`;
      else if (myVote === kind) s = '♥ Deine Stimme';
      else if (myVote) s = `♥ Liste: ${MINI_INFO[myVote]?.icon ?? '?'}`;
      else s = vip ? '▶ Starten?' : 'Der VIP sieht dich hier 👀';
    }
    const key = `${t}|${s}`;
    if (key !== shown) {
      shown = key;
      title.textContent = t;
      sub.textContent = s;
      root.classList.toggle('lw-at', !!kind);
    }
    switchBtn.disabled = at < 0;
    if (startBtn) startBtn.disabled = !kind || !fits;
  };
}
