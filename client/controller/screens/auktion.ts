import { AUKTION, type AuktionArt, type AuktionHint, type AuktionItem, type AuktionPrivate, type AuktionState, HINT_ICON, VERDICT_TEXT, euro, fakeWord, hintText, piecesOf, serieById, setBonus } from '../../../shared/auktion';
import { itemPix } from '../../art/auktion';
import { type Screen, app, el, escapeHtml, handyMode, message, nameOf, q, send, socket, store, tvHint } from '../core';
import { haptic } from '../haptic';
import { standingsHtml, whoHtml } from '../handy';

/** Lokale Eingabe – überlebt einen Neuaufbau des Screens (z. B. „Gebot ändern“ oder kurzer WLAN-Aussetzer) */
const local = { key: '', digits: '', notesOpen: false };

const ak = () => (store.state?.mini?.kind === 'auktion' ? store.state.mini.state : null);
/** Privater Zustand – nur, wenn er zum aktuellen Stück und zur Phase passt */
const priv = (): AuktionPrivate | null => {
  const p = store.priv?.kind === 'auktion' ? store.priv.state : null;
  const s = ak();
  return p && s && p.round === s.round && p.sub === s.sub ? p : null;
};
/** Eigene Hinweise (stehen das ganze Spiel über fest) */
const myHints = (): AuktionHint[] => (store.priv?.kind === 'auktion' ? store.priv.state.hints : []);

const short = (name: string) => name.replace(/^Bot\s+/, '');

/** Fundstück-Bild als Daten-URL (einmal pro Sorte) */
const artCache = new Map<AuktionArt, string>();
function artUrl(art: AuktionArt) {
  let u = artCache.get(art);
  if (!u) artCache.set(art, (u = itemPix(art).canvas.toDataURL()));
  return u;
}
const artImg = (art: AuktionArt, cls = '') => `<img class="ak-art ${cls}" src="${artUrl(art)}" alt="">`;

function hintLine(it: AuktionItem, h: AuktionHint | undefined) {
  if (!h) return `<div class="ak-hint none">🤷 Kein Hinweis – Bauchgefühl!</div>`;
  return `<div class="ak-hint ${h.kind}">${HINT_ICON[h.kind]} ${escapeHtml(hintText(h, fakeWord(it.art)))}</div>`;
}

function serieLine(s: AuktionState, it: AuktionItem) {
  const serie = serieById(it.set);
  if (!serie) return '';
  const mine = piecesOf(s.items, store.playerId!);
  return `<p class="ak-set">${serie.icon} Serie: Teil ${it.piece}/${AUKTION.SET_SIZE} · du hast ${mine} · 2 = +${setBonus(2)} €, 3 = +${setBonus(3)} €</p>`;
}

/** Screen-Schlüssel: Wechsel in den/aus dem Handy-Modus baut neu auf */
const hk = () => (handyMode() ? '-h' : '');

export function pickAuktion(s: AuktionState, vip: boolean): Screen {
  injectCss();
  const id = store.playerId!;
  if (!s.players.includes(id)) return ['ak-spectate', message('Du schaust zu', tvHint('Schau auf den Fernseher!', 'Beim nächsten Spiel bist du dabei!'))];
  const r = s.round;
  switch (s.sub) {
    case 'bid': {
      const p = priv();
      if (!p) return ['ak-wait', message('Moment ...')];
      return p.bid === null ? [`ak-bid-${r}`, () => buildBid(s)] : [`ak-bidded-${r}`, () => buildBidded(s)];
    }
    case 'sold':
      return [`ak-sold-${r}-${vip}${hk()}`, () => buildSold(s, vip)];
    case 'appraise':
    case 'final':
      return [`ak-show-${s.sub}-${vip}${hk()}`, () => buildShow(s, vip)];
    default:
      return ['ak-over', message('Die Auktion ist vorbei!', 'Gleich gibt’s die Auswertung ...')];
  }
}

function head(s: AuktionState) {
  return `<div class="top-row"><span>Stück ${s.round}/${s.rounds}</span><span class="ak-cash">💰 <b></b></span></div>`;
}
const tickCash = (root: ParentNode) => {
  const s = ak();
  const b = root.querySelector('.ak-cash b');
  if (s && b) b.textContent = euro(s.money[store.playerId!] ?? 0);
};

/** Fundstück mit Bild, Name, Serie */
function itemCard(s: AuktionState, it: AuktionItem) {
  return `<div class="ak-item">${artImg(it.art, 'big')}<div><h2>${escapeHtml(it.name)}</h2>${serieLine(s, it)}</div></div>`;
}

// ------------------------------------------------------------------ Meine Notizen (alle Stücke + eigene Hinweise)

function notesHtml(s: AuktionState) {
  const hints = myHints();
  const me = store.playerId!;
  const rows = s.items.map((it) => {
    const h = hints.find((x) => x.item === it.idx);
    const status =
      it.status === 'now'
        ? '<b class="now">jetzt</b>'
        : it.status === 'wait'
          ? 'kommt noch'
          : it.status === 'unsold'
            ? 'Ladenhüter'
            : it.owner === me
              ? `<b class="mine">deins · ${euro(it.price ?? 0)}</b>`
              : `${escapeHtml(short(nameOf(it.owner)))} · ${euro(it.price ?? 0)}`;
    const verdict = it.verdict ? ` · <b class="v-${it.verdict}">${escapeHtml(VERDICT_TEXT[it.verdict])}</b>` : '';
    const hint = h ? `${HINT_ICON[h.kind]} ${escapeHtml(hintText(h, fakeWord(it.art)))}` : it.set ? `${serieById(it.set)?.icon ?? ''} Serienteil ${it.piece}/${AUKTION.SET_SIZE}` : '–';
    return `<li class="${it.status}">${artImg(it.art)}<span><b>${it.idx + 1}. ${escapeHtml(it.name)}</b><small>${status}${verdict}</small><i>${hint}</i></span></li>`;
  });
  return `<details class="ak-notes"><summary>📒 Meine Notizen (${hints.length} Hinweise)</summary><ul>${rows.join('')}</ul></details>`;
}

/** Notizen einhängen und bei Änderungen (Zuschlag, Urteil) neu füllen, ohne den Rest anzufassen */
function mountNotes(root: HTMLElement) {
  const box = document.createElement('div');
  root.append(box);
  let last = '';
  return () => {
    const s = ak();
    if (!s) return;
    const html = notesHtml(s);
    if (html === last) return;
    last = html;
    box.innerHTML = html;
    const d = box.querySelector('details');
    if (!d) return;
    d.open = local.notesOpen;
    d.addEventListener('toggle', () => (local.notesOpen = d.open));
  };
}

// ------------------------------------------------------------------ Bieten

function buildBid(s: AuktionState) {
  const key = `${s.round}-${s.items[s.round - 1]?.name}`;
  if (local.key !== key) {
    local.key = key;
    local.digits = '';
  }
  const it = s.items[s.round - 1];
  const h = myHints().find((x) => x.item === it.idx);
  const root = el(`
    ${head(s)}
    ${itemCard(s, it)}
    ${hintLine(it, h)}
    <div class="ak-display"><span class="ak-num"></span><small>€</small></div>
    <div class="ak-pad">
      ${['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', 'C'].map((k) => `<button class="secondary" data-k="${k}">${k}</button>`).join('')}
    </div>
    <div class="ak-actions">
      <button class="secondary" data-act="pass">Passen</button>
      <button class="btn-primary ak-go" data-act="bid" disabled>Bieten!</button>
    </div>
    <p class="ak-note">Verdeckt – alle sehen nur, DASS du geboten hast.</p>
  `);
  const num = q(root, '.ak-num');
  const go = q<HTMLButtonElement>(root, '[data-act=bid]');
  const money = () => ak()?.money[store.playerId!] ?? 0;
  const show = () => {
    const v = Number(local.digits || '0');
    num.textContent = local.digits ? String(v) : '0';
    num.classList.toggle('empty', !local.digits);
    const over = v > money();
    num.classList.toggle('over', over);
    go.disabled = !local.digits || v <= 0 || over;
    go.textContent = over ? 'Zu wenig Geld' : v > 0 ? `${euro(v)} bieten!` : 'Bieten!';
  };
  let sent = false;
  root.querySelectorAll<HTMLButtonElement>('[data-k]').forEach((b) => {
    const k = b.dataset.k!;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (sent) return;
      haptic('tick');
      if (k === '⌫') local.digits = local.digits.slice(0, -1);
      else if (k === 'C') local.digits = '';
      else {
        const next = `${local.digits}${k}`.replace(/^0+(?=\d)/, '');
        if (Number(next) > money()) {
          haptic('bad');
          local.digits = String(money());
        } else if (next.length <= 4) local.digits = next;
      }
      show();
    });
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  });
  const submit = (value: number) => {
    if (sent) return;
    sent = true;
    haptic('hit');
    send('bid', { round: s.round, value });
    go.disabled = true;
  };
  go.addEventListener('click', () => {
    const v = Number(local.digits || '0');
    if (v > 0 && v <= money()) submit(v);
  });
  q(root, '[data-act=pass]').addEventListener('click', () => submit(0));
  const notes = mountNotes(root);
  show();
  app.append(root);
  return () => {
    tickCash(root);
    notes();
  };
}

function buildBidded(s: AuktionState) {
  const it = s.items[s.round - 1];
  const root = el(`
    ${head(s)}
    ${itemCard(s, it)}
    <div class="center ak-mine">
      <p>Dein Gebot</p>
      <h1 class="ak-bid"></h1>
      <p class="wait"></p>
      <button class="secondary small" data-act="undo">Gebot ändern</button>
    </div>
  `);
  q(root, '[data-act=undo]').addEventListener('click', () => {
    haptic('tick');
    send('unbid', { round: s.round });
  });
  const notes = mountNotes(root);
  app.append(root);
  return () => {
    const cur = ak();
    if (!cur) return;
    tickCash(root);
    notes();
    const b = priv()?.bid;
    q(root, '.ak-bid').textContent = b === null || b === undefined ? '?' : b > 0 ? euro(b) : 'Gepasst';
    const missing = cur.players.length - cur.bidDone.length;
    q(root, '.wait').textContent = missing > 0 ? `Warte noch auf ${missing} ...` : 'Alle haben geboten – Hammer!';
  };
}

// ------------------------------------------------------------------ Zuschlag

let lastNext = 0;
function nextButton(label: string) {
  const b = el(`<button class="btn-primary ak-next">${label}</button>`).firstElementChild as HTMLButtonElement;
  b.addEventListener('click', () => {
    if (performance.now() - lastNext < 500) return;
    lastNext = performance.now();
    haptic('tap');
    socket.emit('vip:mini', 'next');
  });
  return b;
}

function buildSold(s: AuktionState, vip: boolean) {
  const id = store.playerId!;
  const it = s.items[s.round - 1];
  const res = s.result;
  const mine = res?.bids[id] ?? 0;
  const won = res?.winner === id;
  if (won) haptic('win');
  const title = !res?.winner ? 'Ladenhüter – keiner wollte es.' : won ? 'Zuschlag! Du hast es!' : `Verkauft an ${short(nameOf(res.winner))}`;
  const h = myHints().find((x) => x.item === it.idx);
  const handy = handyMode();
  const root = el(`
    <div class="center${handy ? ' hm-compact' : ''}">
      ${artImg(it.art, 'big')}
      <h2>${escapeHtml(it.name)}</h2>
      <h1 class="${won ? 'ak-won' : ''}">${escapeHtml(title)}</h1>
      ${res?.winner ? `<p>für <b>${euro(res.price)}</b>${res.tie.length ? ' (Los bei Gleichstand)' : ''}</p>` : ''}
      <p>Dein Gebot: ${mine > 0 ? euro(mine) : 'gepasst'}</p>
      ${it.verdict ? `<p class="ak-verdict v-${it.verdict}">Gutachterin: ${escapeHtml(VERDICT_TEXT[it.verdict])}</p>` : ''}
      ${h ? hintLine(it, h) : ''}
      ${handy && res ? bidsHtml(s, res) : ''}
      <p>Deine Kasse: <b>${euro(s.money[id] ?? 0)}</b></p>
    </div>
  `);
  if (vip) q(root, '.center').append(nextButton(s.round >= s.rounds ? 'Zur Gutachter-Show' : 'Nächstes Stück'));
  app.append(root);
  return null;
}

// ------------------------------------------------------------------ Gutachter-Show + Endstand

function buildShow(s0: AuktionState, vip: boolean) {
  const final = s0.sub === 'final';
  // Handy-Modus: aufgedecktes Stück (bzw. Serien-Bonus) und der Stand aller – sonst nur am TV
  const handy = handyMode();
  const root = el(`
    <div class="center ak-show${handy ? ' hm-compact' : ''}">
      <h2>${final ? '🏁 Endstand' : '🔍 Gutachter-Show'}</h2>
      <p>${final ? 'Kasse + Wert deiner Fundstücke + Serien-Bonus' : tvHint('Schau auf den Fernseher – die Werte kommen!', '🔍 Die Werte kommen!')}</p>
      ${handy ? '<div class="hm-show"></div>' : ''}
      <ul class="ak-sum"></ul>
      <h1 class="ak-total"></h1>
      ${handy ? '<div class="hm-stand"></div>' : ''}
    </div>
  `);
  if (vip) q(root, '.center').append(nextButton(final ? 'Zur Auswertung' : 'Weiter'));
  const list = q(root, '.ak-sum');
  const total = q(root, '.ak-total');
  let last = '';
  let lastHandy = '';
  app.append(root);
  return () => {
    const s = ak();
    if (!s) return;
    if (handy) {
      const show = showHtml(s);
      const stand = standHtml(s);
      if (show + stand !== lastHandy) {
        lastHandy = show + stand;
        q(root, '.hm-show').innerHTML = show;
        q(root, '.hm-stand').innerHTML = stand;
      }
    }
    const id = store.playerId!;
    const shown = Math.min(s.shown, s.rounds);
    const mine = s.items.filter((it) => it.owner === id);
    const known = mine.filter((it) => it.idx < shown);
    const bonus = s.bonus?.[id] ?? (s.shown > s.rounds ? setBonus(piecesOf(s.items, id)) : 0);
    const cash = s.money[id] ?? 0;
    const sum = cash + known.reduce((a, it) => a + (it.value ?? 0), 0) + bonus;
    const rows = [
      `<li><span>💰 Kasse</span><b>${euro(cash)}</b></li>`,
      ...mine.map((it) => {
        const v = it.idx < shown ? it.value : null;
        const diff = v !== null ? v - (it.price ?? 0) : null;
        return `<li>${artImg(it.art)}<span>${escapeHtml(it.name)}<small>bezahlt ${euro(it.price ?? 0)}</small></span><b class="${diff === null ? '' : diff >= 0 ? 'plus' : 'minus'}">${v === null ? '?' : euro(v)}</b></li>`;
      }),
      s.shown > s.rounds ? `<li><span>${serieById(s.set)?.icon ?? ''} Serien-Bonus</span><b class="${bonus ? 'plus' : ''}">${bonus ? `+${euro(bonus)}` : '–'}</b></li>` : '',
    ];
    const html = rows.join('');
    if (html !== last) {
      last = html;
      list.innerHTML = html;
    }
    const t = s.totals?.[id];
    const totals = s.totals;
    const place = totals ? 1 + s.players.filter((x) => (totals[x]?.total ?? 0) > (t?.total ?? 0)).length : 0;
    total.textContent = t ? `Platz ${place} · ${euro(t.total)}` : `bisher ${euro(sum)}`;
  };
}

// ------------------------------------------------------------------ Handy-Modus: Gebote, Gutachten und Stand aller (sonst nur am TV)

/** Zuschlag: alle Gebote aufgedeckt (höchstes oben, Käufer markiert) */
function bidsHtml(s: AuktionState, res: NonNullable<AuktionState['result']>) {
  const bid = (pid: string) => res.bids[pid] ?? 0;
  const rows = [...s.players].sort((a, b) => bid(b) - bid(a)).map((pid) => ({ id: pid, text: bid(pid) ? euro(bid(pid)) : '–', active: pid === res.winner }));
  return standingsHtml(rows, '🪧 Gebote');
}

/** Laufender Wert wie am TV: Kasse + aufgedeckte Ware (+ Serien-Bonus) bzw. im Endstand die Summe */
function standHtml(s: AuktionState) {
  const shown = s.items.slice(0, Math.min(s.shown, s.rounds));
  const value = (pid: string) =>
    s.totals?.[pid]?.total ?? (s.money[pid] ?? 0) + shown.filter((it) => it.owner === pid).reduce((a, it) => a + (it.value ?? 0), 0) + (s.bonus?.[pid] ?? 0);
  const rows = [...s.players].sort((a, b) => value(b) - value(a)).map((pid) => ({ id: pid, text: `💰 ${euro(value(pid))}` }));
  return standingsHtml(rows, s.totals ? '🏁 Kasse + Ware + Serie' : '💰 Bisher');
}

/** Gutachter-Show: das gerade aufgedeckte Stück (Besitzer, Wert, Gewinn/Verlust, Urteil) bzw. der Serien-Bonus */
function showHtml(s: AuktionState) {
  if (s.sub !== 'appraise' || s.shown < 1) return '';
  if (s.shown > s.rounds) {
    const serie = serieById(s.set);
    const pieces = s.items
      .filter((it) => it.set)
      .map((it) => `<li>${artImg(it.art)}<span>${it.owner ? whoHtml(it.owner) : '–'}</span></li>`)
      .join('');
    const winners = s.players.filter((pid) => (s.bonus?.[pid] ?? 0) > 0);
    return `<div class="hm-appraise">
      <p class="hm-step-k">${serie?.icon ?? ''} Serien-Bonus</p>
      <ul class="hm-pieces">${pieces}</ul>
      <p>${winners.length ? winners.map((pid) => `${whoHtml(pid)} <b class="plus">+${euro(s.bonus![pid])}</b>`).join(' ') : 'Keiner hat zwei Teile – kein Bonus!'}</p>
    </div>`;
  }
  const it = s.items[s.shown - 1];
  if (!it) return '';
  const v = it.value ?? 0;
  const diff = it.owner && it.price !== null ? v - it.price : null;
  return `<div class="hm-appraise">
    <p class="hm-step-k">Stück ${s.shown}/${s.rounds}</p>
    <div class="hm-arow">${artImg(it.art)}<span><b>${escapeHtml(it.name)}</b><small>${it.owner ? whoHtml(it.owner) : 'Ladenhüter'}</small></span><b class="hm-aval">${euro(v)}</b></div>
    ${diff !== null ? `<p><b class="${diff >= 0 ? 'plus' : 'minus'}">${diff >= 0 ? '+' : '−'}${euro(Math.abs(diff))}</b> · bezahlt ${euro(it.price ?? 0)}</p>` : ''}
    ${it.verdict ? `<p class="ak-verdict v-${it.verdict}">${escapeHtml(VERDICT_TEXT[it.verdict])}</p>` : ''}
  </div>`;
}

// ------------------------------------------------------------------ Stil (eigenes <style>, damit style.css unberührt bleibt)

let cssDone = false;
function injectCss() {
  if (cssDone) return;
  cssDone = true;
  const css = document.createElement('style');
  css.textContent = CSS;
  document.head.append(css);
}

const CSS = `
.ak-cash b { color: var(--red); font-weight: normal; }
.ak-art { image-rendering: pixelated; width: 40px; height: auto; flex: 0 0 auto; }
.ak-art.big { width: 60px; }
.center .ak-art.big { width: 84px; }
.center .ak-art.big { align-self: center; }
.ak-item { display: flex; align-items: center; gap: 12px; padding: 6px 8px; background: #2b1d2e; border: 3px solid var(--wood-darker); box-shadow: inset 0 0 0 2px #4a3450; }
.ak-item h2 { color: #fff4d6; text-align: left; font-size: 11px; }
.ak-set { color: #b8f0e0; text-align: left; font-size: 8px; line-height: 1.6; margin-top: 4px; }
.ak-hint { padding: 6px 8px; font-size: 9px; line-height: 1.6; text-align: center; border: 3px solid var(--outline); background: #fff1b0; color: var(--ink); }
.ak-hint.exact { background: #ffd25e; }
.ak-hint.fake { background: #ffb3a8; }
.ak-hint.none { background: var(--paper-dark); color: var(--ink-soft); }
.ak-display { display: flex; align-items: baseline; justify-content: center; gap: 8px; padding: 6px 8px; background: #2b1d2e; border: 3px solid #d99a2b; box-shadow: inset 0 0 0 2px #5a3d6e, 0 3px 0 var(--outline); }
.ak-num { font-size: 20px; color: #ffd25e; text-shadow: 2px 2px 0 #120624; }
.ak-num.empty { color: #7a5a8a; }
.ak-num.over { color: #ff8a7a; }
.ak-display small { font-size: 12px; color: #e9d7ff; }
.ak-pad { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.ak-pad button { font-size: 15px; padding: 9px 0; touch-action: none; }
.ak-actions { display: grid; grid-template-columns: 1fr 2fr; gap: 8px; }
.ak-actions button { padding: 12px 6px; }
.ak-go { font-size: 11px; }
.ak-note { font-size: 8px; line-height: 1.5; }
.ak-mine h1 { font-size: 22px; }
.ak-won { color: #2f7d32; }
.ak-verdict { padding: 6px; color: #fff; border: 2px solid var(--outline); }
.ak-verdict.v-schatz { background: #c98a10; }
.ak-verdict.v-fake { background: var(--red); }
.ak-verdict.v-plunder { background: #6b4a2a; }
.ak-verdict.v-solide { background: #2d64a8; }
.ak-next { margin-top: 6px; }
.ak-notes { background: var(--paper-light); border: 3px solid var(--wood-dark); padding: 6px 8px; }
.ak-notes summary { font-size: 10px; color: var(--ink); cursor: pointer; padding: 4px 0; }
.ak-notes ul { list-style: none; margin: 6px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.ak-notes li { display: flex; gap: 8px; align-items: center; padding: 4px; border-top: 2px dashed var(--paper-dark); }
.ak-notes li.now { background: #fff1b0; }
.ak-notes li.sold, .ak-notes li.unsold { opacity: 0.7; }
.ak-notes li .ak-art { width: 30px; }
.ak-notes li span { display: flex; flex-direction: column; gap: 3px; font-size: 8px; line-height: 1.5; color: var(--ink); min-width: 0; }
.ak-notes li b { font-weight: normal; }
.ak-notes li small { color: var(--ink-soft); font-size: 8px; }
.ak-notes li i { font-style: normal; color: var(--red); }
.ak-notes b.now { color: var(--red); }
.ak-notes b.mine { color: #2f7d32; }
.ak-notes .v-schatz { color: #c98a10; } .ak-notes .v-fake, .ak-notes .v-plunder { color: var(--red); } .ak-notes .v-solide { color: #2d64a8; }
.ak-sum { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.ak-sum li { display: flex; align-items: center; gap: 8px; padding: 6px 8px; background: var(--paper-light); border: 2px solid var(--wood-dark); font-size: 9px; color: var(--ink); }
.ak-sum li span { flex: 1; text-align: left; display: flex; flex-direction: column; gap: 3px; line-height: 1.4; }
.ak-sum li small { color: var(--ink-soft); font-size: 8px; }
.ak-sum li b { font-weight: normal; font-size: 11px; }
.ak-sum li .ak-art { width: 28px; }
.ak-sum b.plus { color: #2f7d32; } .ak-sum b.minus { color: var(--red); }
.ak-total { font-size: 16px; }
`;
