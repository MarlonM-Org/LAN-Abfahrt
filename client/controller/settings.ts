/**
 * ⚙️ Einstellungen am Handy (Marlon, 20.12.: „Startseite nicht so voll“): Blatt über der Lobby wie das Profil, geöffnet
 * über das Zahnrad oben rechts. Hier lebt, was man selten braucht: 🎨 Farbmodus (eigenes Handy, VIP auch den TV),
 * 🧍 Figur, 🎓 Handy-Übung, ✍️ eigene Fragen/Startsätze (Stille Post, Sprüche-Duell, Wer war's? bzw. Trinkspiele) und –
 * nur für den VIP – 🤖 Bots. Liegt außerhalb von #app (eigenes DOM), damit der Lobby-Screen nie neu gebaut werden muss;
 * der Inhalt wird bei jedem Öffnen frisch gebaut (VIP/Modus können sich geändert haben), `meta`/`state` frischen ihn auf.
 * Startet ein Spiel, geht das Blatt zu.
 */
import { BOT_SKILLS, BOT_SKILL_LABEL } from '../../shared/players';
import { el, escapeHtml, handyMode, q, socket, store, toast } from './core';
import { farbsichtPanel } from './farbsicht';
import { onboardingButton } from './onboarding';
import { kickOthersButton } from './players';

let sheet: HTMLElement | null = null;
/** Auffrischen der offenen Abschnitte (Farbmodus-Markierung, Bot-Stärke, Zahl eigener Fragen, TV-Zeile) */
let refresh: (() => void) | null = null;

function ensureSheet(): HTMLElement {
  if (sheet) return sheet;
  sheet = el(`
    <div class="pf-sheet st-sheet hidden" role="dialog" aria-label="Einstellungen">
      <div class="panel pf-panel st-panel">
        <h2 class="st-title">⚙️ Einstellungen</h2>
        <div class="st-body"></div>
        <button class="secondary" data-act="close">Schließen</button>
      </div>
    </div>
  `).firstElementChild as HTMLElement;
  document.body.append(sheet);
  const s = sheet;
  q(s, '[data-act=close]').addEventListener('click', closeSettings);
  // Tipp neben das Blatt schließt es (wie beim Profil)
  s.addEventListener('click', (e) => {
    if (e.target === s) closeSettings();
  });
  const onChange = () => {
    if (s.classList.contains('hidden')) return;
    // Spiel startet → zu, sonst verdeckt das Blatt den Controller
    if (store.state && store.state.phase !== 'lobby') return closeSettings();
    refresh?.();
  };
  socket.on('state', onChange);
  socket.on('meta', onChange);
  return s;
}

export function closeSettings() {
  sheet?.classList.add('hidden');
  refresh = null;
}

/** Blatt öffnen; `onEdit` öffnet den Figuren-Editor (wie bisher der Knopf „🧍 Figur“ in der Lobby) */
export function openSettings(opts: { vip: boolean; onEdit: () => void }) {
  const s = ensureSheet();
  const body = q(s, '.st-body');
  body.innerHTML = '';
  const parts: (() => void)[] = [];

  // TV-Zeile: ersetzt den Dauer-Hinweis „Handy-Modus“ auf der Startseite (dort nur einmal, wegklickbar)
  const tvLine = el(`<p class="st-tv"></p>`).firstElementChild as HTMLElement;
  body.append(tvLine);
  parts.push(() => (tvLine.textContent = handyMode() ? '📱 Handy-Modus · kein TV' : '📺 TV verbunden'));

  const row = el(`<div class="st-row"><button class="secondary small" data-act="edit">🧍 Figur</button></div>`).firstElementChild as HTMLElement;
  q(row, '[data-act=edit]').addEventListener('click', () => {
    closeSettings();
    opts.onEdit();
  });
  const ob = onboardingButton();
  ob.addEventListener('click', closeSettings);
  row.append(ob);
  body.append(row);

  const farb = farbsichtPanel(opts.vip, { fixed: true });
  body.append(farb.root);
  parts.push(farb.update);

  const mode = store.state?.mode ?? 'arcade';
  if (mode !== 'date') {
    const qs = questionsPanel(mode === 'drink');
    body.append(qs.root);
    parts.push(qs.update);
  }

  if (opts.vip) {
    const bots = botsPanel();
    body.append(bots.root);
    parts.push(bots.update);
    // Einzelne Spieler entfernt der VIP per Tipp auf die Figur (Profil-Blatt), alle auf einmal hier
    const others = el(`<div class="st-sec"><p class="label-left">👥 Spieler</p></div>`).firstElementChild as HTMLElement;
    const kickAll = kickOthersButton();
    others.append(kickAll);
    body.append(others);
    parts.push(() => {
      const n = store.state?.players.filter((x) => !x.removed).length ?? 0;
      kickAll.disabled = n < 2;
    });
  }

  refresh = () => parts.forEach((p) => p());
  refresh();
  s.classList.remove('hidden');
  q(s, '.panel').scrollTop = 0;
}

/**
 * Eigene Fragen (Wer würde eher / Ich hab noch nie) bzw. Startsätze für Stille Post / Fragen fürs Sprüche-Duell und
 * „Wer war's?“ – gespeichert unter `data/`, gezählt am Reiter („✍️ 3“).
 */
type QKind = 'wwe' | 'nhie' | 'post' | 'quip' | 'werwars';
const Q_HINT: Record<QKind, string> = {
  wwe: 'Wer würde eher ... den Flug verpassen?',
  nhie: 'Ich hab noch nie ... im Zelt geschlafen.',
  post: 'z. B. Ein Hai beim Kindergeburtstag',
  quip: 'z. B. Das beste Mitbringsel: ___',
  werwars: 'z. B. Mein erstes Haustier',
};
function questionsPanel(drink: boolean) {
  const kinds: [QKind, string][] = drink ? [['nhie', 'Ich hab noch nie'], ['wwe', 'Wer würde eher']] : [['post', 'Stille Post'], ['quip', 'Sprüche-Duell'], ['werwars', 'Wer war’s?']];
  const root = el(`
    <div class="st-sec">
      <p class="label-left">✍️ Eigene Fragen</p>
      <div class="mode-tabs q-kind${kinds.length === 3 ? ' three' : ''}"></div>
      <input type="text" maxlength="120" class="q-input" />
      <button class="small" data-act="addq">Hinzufügen</button>
    </div>
  `).firstElementChild as HTMLElement;
  const input = q<HTMLInputElement>(root, '.q-input');
  const tabs = q(root, '.q-kind');
  const btns: HTMLButtonElement[] = [];
  let kind: QKind = kinds[0][0];
  const setKind = (k: QKind) => {
    kind = k;
    for (const b of btns) {
      b.classList.toggle('active', b.dataset.k === k);
      b.classList.toggle('secondary', b.dataset.k !== k);
    }
    input.placeholder = Q_HINT[k];
  };
  for (const [k, label] of kinds) {
    const b = el(`<button class="mode-tab small" data-k="${k}">${escapeHtml(label)}<span class="q-n"></span></button>`).firstElementChild as HTMLButtonElement;
    b.addEventListener('click', () => setKind(k));
    btns.push(b);
    tabs.append(b);
  }
  setKind(kind);
  q(root, '[data-act=addq]').addEventListener('click', () => {
    const text = input.value.trim();
    if (text.length < 4) return toast('Zu kurz.');
    // Ack-Callback muss bei Socket.IO das letzte Argument sein (sonst wird er nie gerufen und die Eingabe bleibt stehen)
    socket.emit('question:add', text, kind, (r: { ok: boolean }) => {
      if (r.ok) {
        input.value = '';
        toast('✓ Gespeichert');
      } else {
        toast('Hat nicht geklappt.');
      }
    });
  });
  const update = () => {
    const st = store.state;
    const count: Record<QKind, number> = {
      nhie: st?.customNhieCount ?? 0,
      wwe: st?.customQuestionCount ?? 0,
      post: st?.customPostCount ?? 0,
      quip: st?.customQuipCount ?? 0,
      werwars: st?.customWerwarsCount ?? 0,
    };
    for (const b of btns) {
      const c = count[b.dataset.k as QKind] ?? 0;
      q(b, '.q-n').textContent = c ? ` ✍️${c}` : '';
    }
  };
  return { root, update };
}

/** VIP: Testspieler (+ Bot, alle entfernen, Stärke in Action-Spielen: Leicht → Normal → Profi) */
function botsPanel() {
  const root = el(`
    <div class="st-sec">
      <p class="label-left">🤖 Bots</p>
      <div class="bot-row">
        <button class="secondary small" data-act="add">+ Bot</button>
        <button class="btn-danger small" data-act="rm">Bots entfernen</button>
        <button class="secondary small" data-act="skill" style="grid-column: 1 / -1"></button>
      </div>
    </div>
  `).firstElementChild as HTMLElement;
  q(root, '[data-act=add]').addEventListener('click', () => socket.emit('vip:addBot'));
  q(root, '[data-act=rm]').addEventListener('click', () => socket.emit('vip:removeBots'));
  const skill = q<HTMLButtonElement>(root, '[data-act=skill]');
  skill.addEventListener('click', () => {
    const cur = BOT_SKILLS.indexOf(store.state?.botSkill ?? 'normal');
    socket.emit('vip:botSkill', BOT_SKILLS[(cur + 1) % BOT_SKILLS.length]);
  });
  const update = () => {
    skill.textContent = `Stärke: ${BOT_SKILL_LABEL[store.state?.botSkill ?? 'normal']}`;
    (q(root, '[data-act=rm]') as HTMLButtonElement).disabled = !store.state?.botCount;
  };
  return { root, update };
}
