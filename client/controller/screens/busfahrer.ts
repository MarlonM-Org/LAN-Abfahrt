import type { BusCard, BusPrivate, BusPyr, BusState, BusTipp } from '../../../shared/busfahrer';
import { BUS_SUIT_CHARS, BUS_TIPP_TEXT, busFrageText, busMatches, busPyrPos, busPyrSips, busRankEine, busRed, busSchluecke, busTippHint, sipText } from '../../../shared/busfahrer';
import { cardLabel } from '../../../shared/games';
import { type Screen, app, el, escapeHtml, nameOf, playerButtons, q, send, store, tapButton, toast } from '../core';
import { haptic } from '../haptic';

/**
 * Busfahrer (MiniKind `hilo`) am Handy: Kartenreihe oben, die Frage, große Tipp-Knöpfe.
 * Ein Tipp gilt sofort (kein Ändern), dann „Warte auf die anderen“. Auflösung groß: „Trink 2!“ bzw. „Sicher!“.
 * Pyramide: kleine Pyramide oben, darunter groß die eigenen Handkarten (nur per `private`) – passt eine,
 * leuchtet sie: ABLEGEN → (welche, falls mehrere Symbole) → an wen? Sonst PASSEN bzw. warten.
 */

const ARROWS: Partial<Record<BusTipp, string>> = { hoeher: '▲', tiefer: '▼', gleich: '=' };

/** Eigene Tipps (nur zur Anzeige im Warte-/Auflösungs-Screen) – pro Spielinstanz und Karte */
const mine = new Map<string, BusTipp>();
const tipKey = (s: BusState) => `${store.state?.miniSeq ?? 0}-${s.round}`;
const cur = () => (store.state?.mini?.kind === 'hilo' ? store.state.mini.state : null);

function cardHtml(c: BusCard | null, cls = '') {
  if (!c) return `<div class="bf-card back ${cls}"><span>?</span></div>`;
  return `<div class="bf-card ${busRed(c) ? 'red' : ''} ${cls}"><span>${cardLabel(c.rank)}</span><small>${BUS_SUIT_CHARS[c.suit]}</small></div>`;
}

/** Kartenreihe: aufgedeckte Karten, die aktuelle (verdeckt mit „?“ bzw. frisch umgedreht), Rest verdeckt */
function rowHtml(s: BusState) {
  const n = s.fragen.length;
  const cells: string[] = [];
  for (let i = 0; i < n; i++) {
    const c = s.cards[i] ?? null;
    const cur = i === s.step && s.sub !== 'over';
    cells.push(`<div class="bf-cell">${cardHtml(c, `${cur ? 'cur' : ''} ${cur && c ? 'flip' : ''}`)}<b>${busSchluecke(i)}🍺</b></div>`);
  }
  return `<div class="bf-row">${cells.join('')}</div>`;
}

const ACE_NOTE = '<p class="bf-note">Ass ist hoch: 2 … 10 · B 11 · D 12 · K 13 · A 14</p>';

// ---------------------------------------------------------------- Pyramide: Bausteine

/**
 * Eigene Handkarten zur aktuellen Pyramidenkarte. Kommt der neue Zustand kurz vor `private` an, ist die Hand
 * noch dieselbe – dann passende Karten selbst bestimmen (Entscheidung beginnt bei jeder Karte neu), damit der
 * Screen nicht flackert.
 */
function myPriv(s: BusState): BusPrivate | null {
  const p = store.priv?.kind === 'hilo' ? store.priv.state : null;
  if (!p || !s.pyr) return null;
  if (p.idx === s.pyr.idx) return p;
  if (p.idx < s.pyr.idx) return { idx: s.pyr.idx, hand: p.hand, match: busMatches(p.hand, s.pyr.cards[s.pyr.idx]), decided: false };
  return null;
}

/** Kleine Pyramide: Spitze oben, untere Reihen liegen vorn; links die Schlücke der Reihe */
function pyrHtml(p: BusPyr, sub: BusState['sub']) {
  const rows: string[] = [];
  for (let r = p.rows.length - 1; r >= 0; r--) {
    const cells: string[] = [];
    p.cards.forEach((c, i) => {
      if (busPyrPos(i, p.rows).row !== r) return;
      const isCur = i === p.idx && sub === 'pyr';
      const laid = p.lays.filter((l) => l.idx === i).length;
      cells.push(`<div class="bf-pslot">${cardHtml(c, `mini ${isCur ? 'cur flip' : ''} ${c && !isCur ? 'done' : ''}`)}${laid ? `<i class="bf-laid">${laid}</i>` : ''}</div>`);
    });
    rows.push(`<div class="bf-prow"><b>${r + 1}🍺</b><div class="bf-pcards">${cells.join('')}</div><b></b></div>`);
  }
  return `<div class="bf-pyr">${rows.join('')}</div>`;
}

/** Handkarten groß; passende leuchten */
function handHtml(hand: BusCard[], match: number[], cls = '') {
  if (!hand.length) return `<div class="bf-hand empty">–</div>`;
  return `<div class="bf-hand ${cls}">${hand.map((c, i) => cardHtml(c, `hand ${match.includes(i) ? 'match' : ''}`)).join('')}</div>`;
}

function pyrHead(s: BusState) {
  const p = s.pyr!;
  const n = busPyrSips(Math.max(0, p.idx), p.rows);
  return `<p class="bf-head">Pyramide · Karte ${p.idx + 1}/${p.cards.length} · Reihe ${busPyrPos(Math.max(0, p.idx), p.rows).row + 1} = ${n}🍺</p>`;
}

/** Letzte Ablagen dieser Karte als kurze Zeilen („Anton → Ben 2🍺“) */
function laysHtml(s: BusState) {
  const p = s.pyr!;
  const id = store.playerId;
  const now = p.lays.filter((l) => l.idx === p.idx).slice(-3);
  return now
    .map((l) => `<p class="bf-lay ${l.to === id ? 'me' : ''}">${escapeHtml(l.by === id ? 'Du' : nameOf(l.by))} → ${escapeHtml(l.to === id ? 'dir' : nameOf(l.to))} <b>${l.sips}🍺</b></p>`)
    .join('');
}

/** Wer etwas zugeschoben bekommt, merkt es sofort: kurze Meldung + Vibration (einmal pro Ablage) */
const seenLays = { seq: -1, n: 0 };
function notifyLays(s: BusState) {
  const seq = store.state?.miniSeq ?? 0;
  const lays = s.pyr?.lays ?? [];
  if (seenLays.seq !== seq) {
    seenLays.seq = seq;
    seenLays.n = lays.length;
    return;
  }
  for (const l of lays.slice(seenLays.n)) {
    if (l.to !== store.playerId) continue;
    toast(`${nameOf(l.by)}: Trink ${l.sips}! 🍺`);
    haptic('bad');
  }
  seenLays.n = lays.length;
}

// ---------------------------------------------------------------- Auswahl

export function pickBusfahrer(s: BusState): Screen {
  const id = store.playerId!;
  if (!(id in s.sips)) return ['spectate', () => {
    app.append(el(`<div class="center"><h2>Du schaust zu</h2><p>Der Bus ist schon voll – beim nächsten Spiel fährst du mit.</p></div>`));
    return null;
  }];
  notifyLays(s);
  if (s.sub === 'deal') return pickDeal(s);
  if (s.sub === 'pyr') return pickPyr(s);
  if (s.sub === 'over') return pickOver(s);

  const frage = s.fragen[s.step];
  const sips = busSchluecke(s.step);
  const head = `<p class="bf-head">Karte ${s.step + 1}/${s.fragen.length}${s.passes > 1 ? ` · Durchgang ${s.pass}/${s.passes}` : ''}</p>`;

  if (s.sub === 'guess' && !s.chosen.includes(id)) {
    return [`bf-g-${s.round}`, () => {
      const btns = s.options
        .map((t) => `<button class="big-btn bf-opt t-${t}" data-t="${t}">${BUS_TIPP_TEXT[t]}${ARROWS[t] ? ` ${ARROWS[t]}` : ''}<small>${escapeHtml(busTippHint(frage, t, s.cards))}</small></button>`)
        .join('');
      const root = el(`
        ${head}
        ${rowHtml(s)}
        <h2>${escapeHtml(busFrageText(frage, s.cards))}</h2>
        <p class="bf-stake">Falsch = <b>${sipText(sips)}</b></p>
        <div class="bf-opts n${s.options.length}">${btns}</div>
        ${frage === 'hoehe' || frage === 'zwischen' ? ACE_NOTE : ''}
      `);
      let sent = false;
      root.querySelectorAll<HTMLButtonElement>('[data-t]').forEach((b) =>
        tapButton(b, () => {
          if (sent) return;
          sent = true;
          const tipp = b.dataset.t as BusTipp;
          mine.set(tipKey(s), tipp);
          b.classList.add('picked');
          haptic('tap');
          send('guess', { round: s.round, tipp });
        }),
      );
      app.append(root);
      return null;
    }];
  }

  if (s.sub === 'guess') {
    return [`bf-w-${s.round}`, () => {
      const t = mine.get(tipKey(s));
      const root = el(`
        ${head}
        ${rowHtml(s)}
        <div class="center">
          <h2>${t ? `Dein Tipp: ${BUS_TIPP_TEXT[t]}` : 'Getippt!'}</h2>
          <p class="bf-wait"></p>
        </div>
      `);
      app.append(root);
      const wait = q(root, '.bf-wait');
      return () => {
        const now = cur() ?? s;
        const total = Object.keys(now.sips).length;
        wait.textContent = `Warte auf die anderen … (${now.chosen.length}/${total})`;
      };
    }];
  }

  return [`bf-r-${s.round}`, () => {
    const n = s.roundSips?.[id] ?? 0;
    const out = s.out.includes(id);
    const g = s.guesses?.[id];
    const card = s.cards[s.step];
    const title = out ? 'Ausgesetzt' : n ? `Trink ${n}!` : 'Sicher!';
    const mineLine = out ? 'Dein Handy war weg – diese Karte zählt nicht.' : g ? `Dein Tipp: ${BUS_TIPP_TEXT[g]}` : 'Kein Tipp abgegeben';
    const root = el(`
      ${head}
      <div class="center bf-result ${out ? 'out' : n ? 'drink' : 'safe'}">
        ${cardHtml(card ?? null, 'big flip')}
        <h1>${title}</h1>
        <p>${escapeHtml(s.answerText)} → <b>${s.answer ? BUS_TIPP_TEXT[s.answer] : ''}</b></p>
        <p>${escapeHtml(mineLine)}</p>
        <p class="bf-total">Bisher: ${sipText(s.sips[id] ?? 0)}</p>
      </div>
    `);
    app.append(root);
    if (!out) haptic(n ? 'bad' : 'win');
    return null;
  }];
}

// ---------------------------------------------------------------- Austeilen

function pickDeal(s: BusState): Screen {
  const p = store.priv?.kind === 'hilo' ? store.priv.state : null;
  return [`bf-deal-${p ? p.hand.length : 'x'}`, () => {
    app.append(el(`
      <p class="bf-head">Pyramide</p>
      ${pyrHtml(s.pyr!, s.sub)}
      <h2>Deine Karten</h2>
      ${p ? handHtml(p.hand, [], 'deal') : '<p class="bf-wait">Karten kommen …</p>'}
      <p class="bf-rule">Gleicher Wert aufgedeckt?<br>Ablegen &amp; Schlücke verteilen!</p>
      <p class="bf-note">Meiste Karten am Ende = Busfahrer 🚌</p>
    `));
    haptic('tap');
    return null;
  }];
}

// ---------------------------------------------------------------- Pyramide

function pickPyr(s: BusState): Screen {
  const p = s.pyr!;
  const priv = myPriv(s);
  const card = p.cards[p.idx];
  if (!priv || !card) return [`bf-p-${p.idx}-x`, () => buildPyrInfo(s, null, 'Karten kommen …')];
  if (!priv.hand.length) return [`bf-p-${p.idx}-leer`, () => buildPyrInfo(s, priv, 'Alle Karten los! 🎉')];
  if (priv.match.length && !priv.decided) return [`bf-p-${p.idx}-lay-${priv.hand.length}`, () => buildLay(s, priv, card)];
  const title = priv.match.length ? 'Behalten' : `Keine ${cardLabel(card.rank)}`;
  return [`bf-p-${p.idx}-w-${priv.hand.length}-${priv.decided}`, () => buildPyrInfo(s, priv, title)];
}

/** Nichts zu tun: Pyramide, eigene Hand (abgedunkelt), was gerade verteilt wird */
function buildPyrInfo(s: BusState, priv: BusPrivate | null, title: string) {
  const root = el(`
    ${pyrHead(s)}
    ${pyrHtml(s.pyr!, s.sub)}
    <h2>${escapeHtml(title)}</h2>
    ${priv ? handHtml(priv.hand, [], 'dim') : ''}
    <div class="bf-lays"></div>
    <p class="bf-wait"></p>
  `);
  app.append(root);
  const lays = q(root, '.bf-lays');
  const wait = q(root, '.bf-wait');
  const update = () => {
    const now = cur();
    if (!now?.pyr) return;
    lays.innerHTML = laysHtml(now);
    wait.textContent = now.pyr.next ? 'Gleich die nächste Karte …' : now.pyr.waiting ? `${now.pyr.waiting === 1 ? 'Einer überlegt' : `${now.pyr.waiting} überlegen`} noch …` : '';
  };
  update();
  return update;
}

/** Passende Karte: ABLEGEN (→ welche → an wen) oder PASSEN */
function buildLay(s: BusState, priv: BusPrivate, card: BusCard) {
  const p = s.pyr!;
  const sips = busPyrSips(p.idx, p.rows);
  const root = el(`<div class="bf-layer"></div>`);
  const box = q(root, '.bf-layer');
  app.append(root);
  haptic('hit');
  let sent = false;
  // Verschiedene Symbole zur Wahl (zwei gleiche Karten aus zwei Blättern zählen nur einmal)
  const choices = priv.match.filter((i, k) => priv.match.findIndex((j) => priv.hand[j].suit === priv.hand[i].suit) === k);

  const start = () => {
    box.innerHTML = `
      ${pyrHead(s)}
      ${pyrHtml(p, s.sub)}
      <h2 class="bf-yes">Du hast ${escapeHtml(busRankEine(card.rank))}!</h2>
      ${handHtml(priv.hand, priv.match)}
      <div class="bf-lay-btns">
        <button class="big-btn bf-drop">ABLEGEN<small>${sips}🍺 verteilen</small></button>
        <button class="secondary bf-pass">PASSEN<small>behalten</small></button>
      </div>
    `;
    tapButton(q(box, '.bf-drop'), () => (choices.length > 1 ? which() : target(priv.hand[choices[0]])));
    tapButton(q(box, '.bf-pass'), () => {
      if (sent) return;
      sent = true;
      haptic('tap');
      send('pass', { idx: p.idx });
    });
  };

  const which = () => {
    haptic('tap');
    box.innerHTML = `
      ${pyrHead(s)}
      <h2>Welche?</h2>
      <div class="bf-hand pick">${choices.map((i) => `<button class="bf-pickcard" data-i="${i}">${cardHtml(priv.hand[i], 'hand match')}</button>`).join('')}</div>
      <button class="secondary small bf-back">Zurück</button>
    `;
    box.querySelectorAll<HTMLButtonElement>('[data-i]').forEach((b) => tapButton(b, () => target(priv.hand[Number(b.dataset.i)])));
    tapButton(q(box, '.bf-back'), start);
  };

  const target = (c: BusCard) => {
    haptic('tap');
    const players = (store.state?.players ?? []).filter((pl) => pl.id !== store.playerId && pl.id in s.sips);
    box.innerHTML = `
      ${pyrHead(s)}
      <div class="bf-target">${cardHtml(c, 'hand match')}<h2>An wen?<br><b>${sipText(sips)}</b></h2></div>
      <div class="bf-players"></div>
      <button class="secondary small bf-back">Zurück</button>
    `;
    q(box, '.bf-players').append(
      playerButtons(players, (to) => {
        if (sent) return;
        sent = true;
        haptic('win');
        send('lay', { idx: p.idx, to, suit: c.suit });
        box.innerHTML = `<div class="center"><h1>Abgelegt!</h1><p>${escapeHtml(nameOf(to))} trinkt ${sipText(sips)}.</p></div>`;
      }),
    );
    tapButton(q(box, '.bf-back'), start);
  };

  start();
  return null;
}

// ---------------------------------------------------------------- Endstation

function pickOver(s: BusState): Screen {
  return ['bf-over', () => {
    const id = store.playerId!;
    const total = s.sips[id] ?? 0;
    const d = s.driver;
    const p = store.priv?.kind === 'hilo' ? store.priv.state : null;
    const isDriver = !!d?.ids.includes(id);
    const driverLine = !d
      ? s.pyr ? 'Alle Karten los – keiner fährt!' : 'Keiner musste trinken!'
      : isDriver ? '' : `Busfahrer: ${d.ids.map(nameOf).join(', ')}`;
    app.append(el(`
      <div class="center bf-over ${isDriver ? 'driver' : ''}">
        <div class="bf-sign">H</div>
        <h1>Endstation!</h1>
        ${isDriver
          ? `<h2>Du fährst den Bus! 🚌</h2>${d!.sips ? `<p class="bf-big-sips">Trink ${d!.sips}!</p><p>${d!.cards === 1 ? '1 Karte' : `${d!.cards} Karten`} übrig</p>` : ''}`
          : `<p>${escapeHtml(driverLine)}</p>`}
        ${p && p.hand.length && !isDriver ? handHtml(p.hand, [], 'dim') : ''}
        <h2>Du: ${sipText(total)}</h2>
      </div>
    `));
    haptic(isDriver ? 'bad' : 'win');
    return null;
  }];
}
