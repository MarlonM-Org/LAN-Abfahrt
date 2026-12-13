import {
  WB_CAT_GROUPS,
  WB_CATS,
  WB_CHAR,
  WB_UNI,
  WB_UNI_GROUPS,
  WB_UNIVERSES,
  WB,
  type WbPrivate,
  type WbState,
  wbCandidates,
  wbCatCounts,
  wbPool,
  wbSummary,
} from '../../../shared/werbinich';
import { type Screen, app, colorOfId, el, escapeHtml, message, nameOf, q, send, socket, store } from '../core';
import { symbolHtml } from '../farbsicht';

/**
 * Wer bin ich? (Handy)
 * - setup: Der VIP wählt oben den Tipp (Zufall oder bestimmte Kategorien, mischbar) und darunter die Welten
 *   (pro Gruppe alle an/aus), dann „Los“. Alle anderen sehen die Auswahl.
 * - spiel: oben der gemeinsame Tipp, groß die Figur des Fragenden (bzw. „Du bist dran“ mit Weiter/Erraten),
 *   darunter alle Figuren der anderen – die eigene bleibt ❓, bis sie erraten oder aufgelöst ist.
 * Screen-Keys bewusst ohne „over“/„out“ & Co. (sonst hängt main.ts die Zuschauer-Leiste an).
 */

const wbState = () => (store.state?.mini?.kind === 'werbinich' ? store.state.mini.state : null);
const priv = (): WbPrivate | null => (store.priv?.kind === 'werbinich' ? store.priv.state : null);

export function pickWerbinich(w: WbState, vip: boolean): Screen {
  if (w.sub === 'setup') return vip ? ['wb-setup-vip', buildSetup] : ['wb-setup', buildSetupWait];
  if (w.sub === 'over') return [`wb-ende-${w.deal}`, buildEnd];
  const p = priv();
  if (!p || p.deal !== w.deal) return ['wb-mischen', message('Figuren werden verteilt …')];
  return [`wb-spiel-${w.deal}`, buildPlay];
}

const dot = (id: string) => {
  const c = colorOfId(id);
  return `<i class="wb-dot" style="background:${c.hex}"></i>${symbolHtml(c.index, { size: 11 })}`;
};
const uniName = (charId: string) => WB_UNI[WB_CHAR[charId]?.u]?.name ?? '';
/** Figuren pro Welt (fest) */
const WB_CHARS_PER_UNI: Record<string, number> = Object.fromEntries(WB_UNIVERSES.map((u) => [u.id, wbPool([u.id]).length]));

// ---------------------------------------------------------------- Auswahl (VIP)

function buildSetup() {
  app.append(
    el(`<div class="top-row"><span>🤔 Wer bin ich?</span><span>VIP</span></div>`),
    el(`
    <div class="panel wb-panel">
      <h2>💡 Gemeinsamer Tipp</h2>
      <div class="mode-tabs"><button class="mode-tab wb-zufall">🎲 Zufall</button><button class="mode-tab wb-wahl">🎯 Selbst wählen</button></div>
      <p class="wb-tipp-sum"></p>
      <div class="wb-cats hidden"></div>
    </div>`),
    el(`<div class="panel wb-panel"><h2>🌍 Welten</h2><div class="wb-unis"></div></div>`),
    el(`<div class="wb-dock"><p class="wb-go-sum"></p><button class="btn-primary wb-go">Los!</button></div>`),
  );
  q(app, '.wb-zufall').addEventListener('click', () => socket.emit('vip:mini', 'mode:zufall'));
  q(app, '.wb-wahl').addEventListener('click', () => socket.emit('vip:mini', 'mode:wahl'));
  q(app, '.wb-go').addEventListener('click', () => socket.emit('vip:mini', 'start'));

  // Kategorien nach Gruppen – Zahl = Figuren in den gewählten Welten
  const catBox = q(app, '.wb-cats');
  const catBtns = new Map<string, HTMLButtonElement>();
  for (const g of WB_CAT_GROUPS) {
    catBox.append(el(`<h3 class="wb-gh">${escapeHtml(g.name)}</h3>`));
    const grid = el(`<div class="wb-chips"></div>`).firstElementChild as HTMLElement;
    for (const c of WB_CATS.filter((x) => x.group === g.id)) {
      const b = el(`<button class="secondary wb-chip"><span>${escapeHtml(c.short)}</span><small></small></button>`).firstElementChild as HTMLButtonElement;
      b.addEventListener('click', () => socket.emit('vip:mini', `cat:${c.id}`));
      grid.append(b);
      catBtns.set(c.id, b);
    }
    catBox.append(grid);
  }

  // Welten nach Gruppen, Gruppen-Knopf schaltet alle an bzw. aus
  const uniBox = q(app, '.wb-unis');
  const uniBtns = new Map<string, HTMLButtonElement>();
  const groupBtns = new Map<string, HTMLButtonElement>();
  for (const g of WB_UNI_GROUPS) {
    const head = el(`<div class="wb-ghead"><h3 class="wb-gh">${escapeHtml(g.name)}</h3><button class="secondary small wb-all"></button></div>`).firstElementChild as HTMLElement;
    const all = q<HTMLButtonElement>(head, '.wb-all');
    all.addEventListener('click', () => socket.emit('vip:mini', `ugroup:${g.id}`));
    groupBtns.set(g.id, all);
    const grid = el(`<div class="wb-chips"></div>`).firstElementChild as HTMLElement;
    for (const u of WB_UNIVERSES.filter((x) => x.group === g.id)) {
      const b = el(`<button class="secondary wb-chip"><span>${escapeHtml(u.name)}</span><small></small></button>`).firstElementChild as HTMLButtonElement;
      b.addEventListener('click', () => socket.emit('vip:mini', `uni:${u.id}`));
      q(b, 'small').textContent = String(WB_CHARS_PER_UNI[u.id] ?? 0);
      grid.append(b);
      uniBtns.set(u.id, b);
    }
    uniBox.append(head, grid);
  }

  return () => {
    const w = wbState();
    if (!w) return;
    const c = w.config;
    const n = Math.max(WB.MIN_PLAYERS, w.players.length);
    const wahl = c.mode === 'wahl';
    q(app, '.wb-zufall').classList.toggle('active', !wahl);
    q(app, '.wb-wahl').classList.toggle('active', wahl);
    catBox.classList.toggle('hidden', !wahl);
    const counts = wbCatCounts(c.unis);
    for (const [id, b] of catBtns) {
      const on = wahl && c.cats.includes(id);
      const k = counts[id] ?? 0;
      b.classList.toggle('on', on);
      b.classList.toggle('few', k < n);
      q(b, 'small').textContent = String(k);
    }
    const fits = wbCandidates(c, n).length;
    q(app, '.wb-tipp-sum').textContent = !wahl
      ? `Jede Runde eine andere Gemeinsamkeit (${fits} passen für ${n} Spieler).`
      : c.cats.length
        ? `${c.cats.length} gewählt · ${fits} ${fits === 1 ? 'passt' : 'passen'} für ${n} Spieler`
        : 'Tippe eine oder mehrere Kategorien an.';
    for (const [id, b] of uniBtns) b.classList.toggle('on', c.unis.includes(id));
    for (const [gid, b] of groupBtns) {
      const ids = WB_UNIVERSES.filter((u) => u.group === gid).map((u) => u.id);
      b.textContent = ids.every((id) => c.unis.includes(id)) ? 'keine' : 'alle';
    }
    const pool = wbPool(c.unis).length;
    const go = q<HTMLButtonElement>(app, '.wb-go');
    const tooFew = pool < n;
    const noCat = wahl && !c.cats.length;
    go.disabled = tooFew || noCat || w.players.length < WB.MIN_PLAYERS;
    go.textContent = w.players.length < WB.MIN_PLAYERS ? `Mindestens ${WB.MIN_PLAYERS} Spieler` : tooFew ? 'Mehr Welten wählen' : noCat ? 'Kategorie wählen' : `Los! (${n} Spieler)`;
    q(app, '.wb-go-sum').textContent = `${pool} Figuren${!fits && !tooFew && !noCat ? ' · keine Kategorie passt – dann bunt gemischt' : ''}`;
  };
}

function buildSetupWait() {
  app.append(
    el(`<div class="top-row"><span>🤔 Wer bin ich?</span><span></span></div>`),
    el(`<div class="center"><h1>Wer bin ich?</h1><h2>Der VIP wählt Welten und Tipp …</h2><p class="wb-sum"></p><p class="wb-unilist"></p></div>`),
  );
  return () => {
    const w = wbState();
    if (!w) return;
    q(app, '.wb-sum').textContent = wbSummary(w.config);
    q(app, '.wb-unilist').textContent = w.config.unis.map((u) => WB_UNI[u]?.name).join(' · ');
  };
}

// ---------------------------------------------------------------- Spiel

function buildPlay() {
  app.append(
    el(`
    <div class="wb-play">
      <div class="wb-hint"><b>💡</b><span class="wb-hint-text"></span></div>
      <div class="wb-card"></div>
      <div class="wb-me"></div>
      <div class="wb-list"></div>
    </div>`),
  );
  const card = q(app, '.wb-card');
  const meBox = q(app, '.wb-me');
  const list = q(app, '.wb-list');
  let cardKey = '';
  let meKey = '';
  let listKey = '';

  // Ein Lauscher pro Bereich – die Knöpfe darin werden bei Änderungen neu gezeichnet
  card.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    const w = wbState();
    if (!b || !w) return;
    const act = b.dataset.act;
    if (act === 'next') send('next', { turn: w.turnNo });
    else if (act === 'solved' && w.turn) send('solved', { target: w.turn, turn: w.turnNo });
    else if (act === 'swap' && w.turn) send('swap', { target: w.turn, char: priv()?.others[w.turn] });
  });
  const giveUp = (e: Event) => {
    if (!(e.target as HTMLElement).closest('button[data-act=give]')) return;
    if (confirm('Deine Figur aufdecken? Dann zählst du nicht mehr als erraten.')) send('give');
  };
  card.addEventListener('click', giveUp);
  meBox.addEventListener('click', giveUp);
  list.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-swap]');
    if (!b) return;
    const target = b.dataset.swap!;
    if (confirm(`${nameOf(target)} bekommt eine andere Figur – „kennen wir nicht“?`)) send('swap', { target, char: priv()?.others[target] });
  });

  return () => {
    const w = wbState();
    const p = priv();
    if (!w || !p) return;
    const id = store.playerId!;
    const playing = w.players.includes(id);
    q(app, '.wb-hint-text').textContent = w.hint;

    // Großer Bereich: ich frage – oder die Figur des Fragenden
    const ask = w.turn;
    const mine = ask === id;
    const askChar = ask && !mine ? p.others[ask] : '';
    const ck = JSON.stringify([ask, w.turnNo, askChar, w.spare, playing, w.status[ask ?? '']]);
    if (ck !== cardKey) {
      cardKey = ck;
      if (!ask) card.innerHTML = '';
      else if (mine) {
        card.className = 'wb-card wb-mine';
        card.innerHTML = `
          <small>DU BIST DRAN</small>
          <b class="wb-big">❓</b>
          <p>Stell Ja/Nein-Fragen zu deiner Figur.<br>Bei „Nein“ gibst du ab.</p>
          <button class="btn-primary wb-next" data-act="next">➡️ Weiter</button>
          <div class="wb-row"><button class="wb-yes" data-act="solved">✅ Erraten!</button><button class="btn-danger small" data-act="give">🏳️ Auflösen</button></div>`;
      } else {
        const ch = WB_CHAR[askChar];
        card.className = 'wb-card';
        card.innerHTML = `
          <small>${dot(ask)}${escapeHtml(nameOf(ask).toUpperCase())} FRAGT</small>
          <b class="wb-big">${escapeHtml(ch?.name ?? '?')}</b>
          <p>${escapeHtml(ch?.note ?? '')}</p>
          <span class="wb-uni">${escapeHtml(uniName(askChar))}</span>
          ${playing ? `<button class="btn-primary wb-next" data-act="solved">✅ Erraten!</button>
          <button class="secondary small" data-act="swap" ${w.spare ? '' : 'disabled'}>🤷 Kennen wir nicht</button>` : ''}`;
      }
    }

    // Eigene Figur: bleibt ❓, bis erraten/aufgelöst
    const st = w.status[id];
    const mk = JSON.stringify([st, w.shown[id], mine, playing]);
    if (mk !== meKey) {
      meKey = mk;
      if (!playing) meBox.innerHTML = '<p>Du schaust zu – du siehst alle Figuren.</p>';
      else if (st === 'open') meBox.innerHTML = mine ? '' : `<span>Deine Figur: <b>❓</b></span><button class="btn-danger small" data-act="give">🏳️ Auflösen</button>`;
      else {
        const ch = WB_CHAR[w.shown[id]];
        meBox.innerHTML = `<span>${st === 'solved' ? '✅ Erraten' : '🏳️ Aufgelöst'}: <b>${escapeHtml(ch?.name ?? '?')}</b></span>`;
      }
    }

    // Alle Figuren (die eigene als ❓)
    const lk = JSON.stringify([w.players, p.others, w.status, w.turn, w.turns, w.spare]);
    if (lk !== listKey) {
      listKey = lk;
      list.innerHTML = w.players
        .map((pid) => {
          const ch = WB_CHAR[p.others[pid] ?? w.shown[pid] ?? ''];
          const s = w.status[pid];
          const icon = s === 'solved' ? '✅' : s === 'given' ? '🏳️' : `${w.turns[pid] ?? 0}×`;
          const swap = playing && pid !== id && s === 'open' && w.spare ? `<button class="secondary small wb-swap" data-swap="${escapeHtml(pid)}" aria-label="Kennen wir nicht">🤷</button>` : '';
          return `<div class="wb-li${pid === w.turn ? ' now' : ''}${s !== 'open' ? ` done ${s}` : ''}">
            <span class="wb-who">${dot(pid)}${escapeHtml(nameOf(pid))}${pid === id ? ' (du)' : ''}</span>
            <b class="wb-char">${ch ? escapeHtml(ch.name) : '❓'}</b>
            <span class="wb-st">${icon}</span>${swap}</div>`;
        })
        .join('');
    }
  };
}

// ---------------------------------------------------------------- Ende

function buildEnd() {
  const w = wbState()!;
  const id = store.playerId!;
  const mine = w.shown[id] ? WB_CHAR[w.shown[id]] : null;
  app.append(
    el(`<div class="center wb-end">
      <h1>${mine ? 'Du warst …' : 'Aufgelöst!'}</h1>
      ${mine ? `<h2 class="wb-big">${escapeHtml(mine.name)}</h2><p>${escapeHtml(mine.note)} · ${escapeHtml(uniName(mine.id))}</p>` : ''}
      <p class="wb-hint-end">${escapeHtml(w.hint)}</p>
      <div class="wb-list">${w.players
        .map((pid) => {
          const ch = WB_CHAR[w.shown[pid]];
          const s = w.status[pid];
          return `<div class="wb-li done ${s}"><span class="wb-who">${dot(pid)}${escapeHtml(nameOf(pid))}</span><b class="wb-char">${escapeHtml(ch?.name ?? '?')}</b><span class="wb-st">${s === 'solved' ? `✅ ${w.turns[pid]}×` : s === 'given' ? '🏳️' : '❓'}</span></div>`;
        })
        .join('')}</div>
      <p>Gleich kommt das Ergebnis.</p>
    </div>`),
  );
  return null;
}
