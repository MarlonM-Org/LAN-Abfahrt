import { colorOfId, el, escapeHtml, nameOf, store } from './core';
import { symbolHtml } from './farbsicht';

/**
 * Bausteine für den Handy-Modus (unterwegs ohne TV, `handyMode()` in `core.ts`): Was sonst nur der TV zeigt – Stand
 * aller Spieler, wer gerade dran ist, Auflösung –, steht dann am Handy. Nur im Handy-Modus einblenden, mit TV bleibt
 * der Screen wie er ist (Text-Diät: Symbol + Zahl statt Satz).
 */

export interface StandRow {
  /** Spieler-ID (Name + Farbe kommen aus der Spielerliste) */
  id: string;
  /** Rechts: Wert als Symbol + Zahl, z. B. „❤ 2“, „⭐ 7“, „🍺 3“ */
  text: string;
  /** Ausgeschieden/raus: grau + durchgestrichen */
  out?: boolean;
  /** Hervorheben (z. B. wer gerade dran ist) – kleines ▶ vor dem Namen */
  active?: boolean;
}

/** Farbpunkt des Spielers (mit Symbol im Farbmodus) */
export function dotHtml(id: string): string {
  const c = colorOfId(id);
  return `<span class="hs-dot" style="background:${c.hex}">${symbolHtml(c.index, { size: 9, onColor: true })}</span>`;
}

/** Name mit Farbpunkt (eigener Name fett) */
export function whoHtml(id: string): string {
  const me = id === store.playerId;
  return `<span class="hs-who${me ? ' me' : ''}">${dotHtml(id)}${escapeHtml(nameOf(id))}</span>`;
}

/** Stand-Liste aller Spieler als HTML (Reihenfolge wie übergeben) – `title` klein darüber */
export function standingsHtml(rows: StandRow[], title = ''): string {
  const items = rows
    .map((r) => {
      const cls = [r.id === store.playerId ? 'me' : '', r.out ? 'out' : '', r.active ? 'active' : ''].filter(Boolean).join(' ');
      return `<li class="${cls}">${r.active ? '<span class="hs-act">▶</span>' : ''}${dotHtml(r.id)}<span class="hs-name">${escapeHtml(nameOf(r.id))}</span><span class="hs-val">${escapeHtml(r.text)}</span></li>`;
    })
    .join('');
  return `<div class="panel hs-panel">${title ? `<p class="hs-title">${escapeHtml(title)}</p>` : ''}<ol class="hs-list">${items}</ol></div>`;
}

/**
 * Stand-Liste als Element mit `update(rows)` – baut nur neu, wenn sich der Inhalt ändert (für Screen-Updater,
 * die oft laufen). Leere Liste = ausgeblendet.
 */
export function standingsPanel(title = '') {
  const root = el(`<div class="hs-slot"></div>`).firstElementChild as HTMLElement;
  let key = '';
  return {
    root,
    update(rows: StandRow[]) {
      const k = JSON.stringify([title, rows, store.playerId]);
      if (k === key) return;
      key = k;
      root.innerHTML = rows.length ? standingsHtml(rows, title) : '';
    },
  };
}
