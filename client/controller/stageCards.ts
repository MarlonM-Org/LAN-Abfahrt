import { el, escapeHtml, q, tapButton } from './core';
import { haptic } from './haptic';

/** Eine Karte der Bühnenwahl: Vorschaubild (Bild-URL), Name, Symbol der Gefahr */
export interface StageCardItem {
  id: string;
  name: string;
  icon: string;
  img: string;
}

/**
 * Bühnenwahl mit Vorschaubildern (Aufwärmrunde, Brett-Wahl der Party): eine Reihe Karten, die gewählte leuchtet. Wer
 * wählen darf (VIP), tippt – `onPick` schickt die Wahl an den Server; alle anderen sehen dieselbe Reihe nur als Anzeige.
 * Einmal bauen, danach nur noch `update()` (der Screen wird bei neuen Werten nicht neu gebaut).
 * `o.title` = Überschrift (Standard „BÜHNE“), `o.grid` = Karten zweispaltig und größer (Lobby, hochkant).
 */
export function stageCards(items: StageCardItem[], onPick: (id: string) => void, o: { title?: string; grid?: boolean } = {}) {
  const root = el(`
    <div class="stage-cards${o.grid ? ' grid2' : ''}" hidden style="--n: ${items.length}">
      <span class="sc-head"><b>${escapeHtml(o.title ?? 'BÜHNE')}</b><small></small></span>
      <div class="sc-row"></div>
    </div>
  `).firstElementChild as HTMLElement;
  const row = q(root, '.sc-row');
  const small = q(root, '.sc-head small');
  const cards = new Map<string, HTMLElement>();
  let canPick = false;
  const mark = (id: string) => cards.forEach((b, k) => b.classList.toggle('on', k === id));
  for (const it of items) {
    const long = it.name.length > 12 ? ' long' : '';
    const b = el(`<button class="sc-card${long}" type="button"><img alt="" src="${it.img}"><span>${it.icon} ${escapeHtml(it.name)}</span></button>`).firstElementChild as HTMLElement;
    tapButton(b, () => {
      if (!canPick || b.classList.contains('on')) return;
      haptic(15);
      mark(it.id);
      onPick(it.id);
    });
    row.append(b);
    cards.set(it.id, b);
  }
  let last = '';
  return {
    el: root,
    /** Gewählte Karte, ob die Reihe zu sehen ist und ob man selbst wählen darf */
    update(current: string, show: boolean, pick: boolean) {
      const key = `${current}|${show}|${pick}`;
      if (key === last) return;
      last = key;
      root.hidden = !show;
      canPick = pick;
      root.classList.toggle('ro', !pick);
      small.textContent = pick ? 'Tippen = wählen' : 'wählt der VIP';
      mark(current);
    },
  };
}
