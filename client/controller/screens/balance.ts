import type { KugelState } from '../../../shared/kugel';
import type { SkiState } from '../../../shared/skisprung';
import type { TepState } from '../../../shared/teppich';
import { type Screen, app, el, escapeHtml, iconMessage, nameOf, overMsg, q, store, watchMsg } from '../core';

/**
 * Handy bei den Balance-Board-Spielen: gespielt wird auf dem Board, das Handy zeigt nur, wer dran ist.
 * Wer dran ist, sieht seinen Schwerpunkt live (zum Üben beim Einmessen); alle anderen bekommen die
 * Zuschauer-Leiste (Key mit „watch“).
 */

function buildWatch(text: () => [string, string]) {
  return () => {
    const root = el(`<div class="center"><h2 class="bb-w-title"></h2><p class="bb-w-sub"></p></div>`);
    app.append(root);
    return () => {
      const [t, s] = text();
      q(root, '.bb-w-title').textContent = t;
      q(root, '.bb-w-sub').innerHTML = s;
    };
  };
}

/** Wer auf dem Board dran ist, braucht das Handy nicht: alles läuft am großen Bildschirm */
const goToBoard = (): Screen => ['bb-me', iconMessage('⚖️', 'Du bist dran!', '', false), 'any'];

/** Zahl mit Komma („98,5“) */
const num = (v: number, d: number) => v.toFixed(d).replace('.', ',');

// ---------------------------------------------------------------- Skispringen

const ski = () => (store.state?.mini?.kind === 'skisprung' ? store.state.mini.state : null);

export function pickSkisprung(s: SkiState): Screen {
  const id = store.playerId!;
  if (!(id in s.points)) return ['spectate', watchMsg()];
  if (s.sub === 'over') {
    const rank = Object.keys(s.points).sort((a, b) => s.points[b] - s.points[a]).indexOf(id) + 1;
    return ['ski-over', iconMessage('🏁', `Platz ${rank}`, `⭐ ${num(s.points[id], 1)}`)];
  }
  if (s.active === id) return goToBoard();
  return [`ski-watch-${s.round}`, buildWatch(() => {
    const st = ski();
    if (!st) return ['', ''];
    const my = st.jumps[id] ?? [];
    const mine = my.length ? `🎿 ${my.map((j) => (j.dns ? '–' : num(j.dist, 1))).join(' · ')} · ⭐ ${num(st.points[id], 1)}` : '⏳';
    const next = st.order.indexOf(id) > st.order.indexOf(st.active ?? '') && !my[st.round - 1] ? '<br><b>⚖️ Gleich du!</b>' : '';
    return [st.active ? `${escapeHtml(nameOf(st.active))} springt` : '⏳', `${mine}${next}`];
  })];
}

// ---------------------------------------------------------------- Teppich

const tep = () => (store.state?.mini?.kind === 'teppich' ? store.state.mini.state : null);

export function pickTeppich(s: TepState): Screen {
  const id = store.playerId!;
  if (!(id in s.points)) return ['spectate', watchMsg()];
  if (s.sub === 'over') {
    const r = s.runs[id];
    return ['tep-over', overMsg(r && !r.dns ? `⏱ ${num(r.score, 2)} s` : '')];
  }
  if (s.active === id) return goToBoard();
  return ['tep-watch', buildWatch(() => {
    const st = tep();
    if (!st) return ['', ''];
    const r = st.runs[id];
    const mine = r ? (r.dns ? '–' : `⏱ ${num(r.score, 2)} · 💎 ${r.gems}`) : '⏳';
    return [st.active ? `${escapeHtml(nameOf(st.active))} fliegt` : '⏳', mine];
  })];
}


// ---------------------------------------------------------------- Tempel-Kugel

const kug = () => (store.state?.mini?.kind === 'kugel' ? store.state.mini.state : null);

export function pickKugel(s: KugelState): Screen {
  const id = store.playerId!;
  if (!(id in s.points)) return ['spectate', watchMsg()];
  if (s.sub === 'over') {
    const r = s.runs[id];
    return ['kug-over', overMsg(r && !r.dns ? `⏱ ${num(r.score, 1)} s` : '')];
  }
  if (s.active === id) return goToBoard();
  return ['kug-watch', buildWatch(() => {
    const st = kug();
    if (!st) return ['', ''];
    const r = st.runs[id];
    const mine = r ? (r.dns ? '–' : `⏱ ${num(r.score, 1)} · 💀 ${r.falls}`) : '⏳';
    return [st.active ? `${escapeHtml(nameOf(st.active))} rollt` : '⏳', mine];
  })];
}
