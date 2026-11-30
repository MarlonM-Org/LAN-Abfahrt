/**
 * TV/Laptop, Panel „Spieler“ (Taste P): aufklappbare Liste aller gespeicherten Spieler-Profile (`data/profiles.json`)
 * mit „Profil löschen“ – auch für Spieler, die heute nicht da sind. Der Server nimmt `host:profiles` und
 * `host:profileReset` nur vom Laptop selbst an (`isLaptop()`, nie über den Tunnel); der VIP kann das nicht.
 */
import type { Socket } from 'socket.io-client';
import { type ProfileSummary, shortDate } from '../../shared/profile';

export const PROFILES_CSS = `
#pl-panel .pf-sec { margin-top: 1.4vh; padding-top: 1.2vh; border-top: 0.3vh dashed #e6c88a; }
#pl-panel .pf-sec > button { width: 100%; text-align: left; }
#pl-panel .pf-list { margin-top: 1vh; }
#pl-panel .pf-list[hidden] { display: none; }
`;

interface Opts {
  /** Zweistufig bestätigen (aus dem Spieler-Panel) */
  confirmBtn: (b: HTMLButtonElement, label: string, run: () => void) => void;
  say: (text: string) => void;
  local: () => boolean;
}

export function mountProfiles(slot: HTMLElement, socket: Socket, o: Opts) {
  slot.className = 'pf-sec';
  const toggle = document.createElement('button');
  const list = document.createElement('div');
  list.className = 'pf-list';
  list.hidden = true;
  slot.append(toggle, list);
  let count: number | null = null;
  const label = () => (toggle.textContent = `${list.hidden ? '▶' : '▼'} Gespeicherte Profile${count === null ? '' : ` (${count})`}`);
  label();

  const load = () => {
    if (!o.local()) {
      list.innerHTML = '<p class="hint">Profile verwalten geht nur direkt am Laptop.</p>';
      return;
    }
    socket.timeout(4000).emit('host:profiles', (err: unknown, r?: { ok: boolean; list?: ProfileSummary[]; error?: string }) => {
      if (err || !r?.ok) {
        list.innerHTML = `<p class="hint">${err ? 'Server antwortet nicht.' : (r?.error ?? 'Hat nicht geklappt.')}</p>`;
        return;
      }
      const all = r.list ?? [];
      count = all.length;
      label();
      list.innerHTML = all.length ? '' : '<p class="hint">Noch keine Profile – sie entstehen mit dem ersten gewerteten Spiel.</p>';
      for (const p of all) {
        const row = document.createElement('div');
        row.className = 'row';
        row.innerHTML = '<div class="who"><div class="name"></div><div class="st"></div></div>';
        (row.querySelector('.name') as HTMLElement).textContent = p.name;
        (row.querySelector('.st') as HTMLElement).textContent =
          `${p.games} ${p.games === 1 ? 'Spiel' : 'Spiele'} · ${p.evenings} ${p.evenings === 1 ? 'Abend' : 'Abende'} · zuletzt ${shortDate(p.last)}`;
        const b = document.createElement('button');
        o.confirmBtn(b, 'Profil löschen', () =>
          socket.emit('host:profileReset', p.name, (res: { ok: boolean; error?: string }) => {
            o.say(res?.ok ? `Profil von ${p.name} gelöscht.` : (res?.error ?? 'Hat nicht geklappt.'));
            load();
          }),
        );
        row.append(b);
        list.append(row);
      }
    });
  };

  toggle.addEventListener('click', () => {
    list.hidden = !list.hidden;
    label();
    if (!list.hidden) load();
  });
}
