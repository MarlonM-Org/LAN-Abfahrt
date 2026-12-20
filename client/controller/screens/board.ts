import type { BoardAsk, BoardBlitz, BoardDuel, BoardState, DuelPick, MiniKind } from '../../../shared/types';
import {
  BAHN_PRICE, BLITZ_FELD, BLITZ_COINS, BLITZ_SPIELE, DUEL_PENALTY, FINALE_COCKTAILS, FINALE_KINDS, ITEM_INFO, KURZFORM, MINI_INFO, SHOWDOWN_COINS,
  blitzValue, boardMinutes, miniInspired,
} from '../../../shared/games';
import { PARTY_GOAL, boardDef, fieldSteps, forkInfo } from '../../../shared/boards';
import { type Screen, app, avatarCanvas, el, escapeHtml, iconMessage, nameOf, playerButtons, q, socket, store, tapButton, waitLine } from '../core';
import { haptic } from '../haptic';

function stats(b: BoardState) {
  const id = store.playerId!;
  const item = b.items?.[id];
  const slot = item ? `<span title="${escapeHtml(ITEM_INFO[item].title)}">${ITEM_INFO[item].icon}</span>` : '';
  // Münzen bleiben „$“ (🪙 fehlt auf alten Androids), Cocktails als 🍹 wie auf der TV-Tafel
  return `<div class="stats"><span>$ ${b.coins[id] ?? 0}</span>${slot}<span class="pink">🍹 ${b.cocktails[id] ?? 0}</span></div>`;
}

/** „⏳ Anna, Ben“ bzw. „⏳ 5“ – wer noch fehlt (ohne eigenes Häkchen), sonst „✓ Alle“ */
const waitFor = (ids: string[]) => (ids.length ? waitLine(ids.map((id) => nameOf(id)), false) : '✓ Alle');

export function pickBoard(b: BoardState): Screen {
  const id = store.playerId ?? '';
  // Bonus-Cocktails und Rangliste sehen alle (auch wer gerade erst dazugekommen ist)
  if (b.sub === 'bonus') return ['board-bonus', buildBonus];
  if (b.sub === 'ranking' && b.ranking) return ['board-ranking', buildRanking];
  // Nachzügler: steht noch nicht auf dem Brett → steigt zur nächsten Runde ein
  if (!b.order.includes(id)) return ['board-late', iconMessage('⏳', '', 'Nächste Runde bist du dabei')];
  if (b.sub === 'standings' && b.standings) return [`board-standings-${b.standings.round}`, buildStandings];
  if (b.sub === 'roll') return [`board-roll-${b.round}`, () => buildRoll(b)];
  if (b.sub === 'moving') {
    const ask = b.ask;
    if (ask && ask.playerId === id) return [`board-ask-${ask.seq}`, () => buildAsk(ask)];
    const d = b.duel;
    if (d && (d.a === id || d.b === id)) return [`board-duel-${d.seq}-${d.sub === 'choose' ? 'choose' : 'reveal'}`, () => (d.sub === 'choose' ? buildDuelChoose(d) : buildDuelReveal(d))];
    const z = b.blitz;
    // Blitz/Showdown: BEREIT, dann ein Screen für Countdown + Spiel (Taps gehen nicht verloren), dann das Ergebnis
    if (z && z.ids.includes(id)) {
      const part = z.sub === 'ready' ? 'ready' : z.sub === 'done' ? 'done' : 'play';
      return [`board-blitz-${z.seq}-${part}`, () => (part === 'ready' ? buildBlitzReady(z) : part === 'done' ? buildBlitzDone(z) : buildBlitzPlay(z))];
    }
  }
  if (b.sub === 'roulette' && b.roulette) return [`board-roulette-${b.roulette.seq}`, () => buildRoulette(b.roulette!.seq)];
  if (b.sub === 'intro' && b.nextMini) {
    const info = MINI_INFO[b.nextMini];
    // Ansage: nur Icon + Titel (Finale: Preis, Kurzform: Stichpunkt) – die Regelkarte mit Ziel und Haltung folgt Sekunden später
    return [`board-intro-${b.round}`, () => {
      const finale = b.round === b.maxRounds && FINALE_KINDS.includes(b.nextMini!);
      const kurz = finale ? undefined : kurzText(b, b.nextMini!);
      app.append(el(`<div class="center">${finale ? `<p>🏆 FINALE · +${FINALE_COCKTAILS} 🍹</p>` : ''}<div class="intro-icon">${info.icon}</div><h1>${escapeHtml(info.title)}</h1>${kurz ? `<p class="kurz-line">⚡ ${escapeHtml(kurz)}</p>` : ''}</div>`));
      return null;
    }];
  }
  return ['board-watch', buildWatch];
}

/** Kurzform-Text zu einem Spiel, wenn das Brett Kurzformen spielt */
const kurzText = (b: BoardState, kind: MiniKind) => (b.kurzform ? KURZFORM[kind]?.desc : undefined);

/** „≈ 2′“ – geschätzte Dauer auf dem Brett */
const minText = (b: BoardState, kind: MiniKind) => {
  const m = boardMinutes(kind, !!b.kurzform);
  return m < 1 ? '< 1′' : `≈ ${String(Math.round(m * 2) / 2).replace('.', ',')}′`;
};

/** „🍹 in 4“ – wie weit es bis zur Bar ist */
function barLine(b: BoardState): string {
  const d = fieldSteps(boardDef(b.board), b.pos[store.playerId ?? ''] ?? 0, b.barField);
  return d < 0 ? '' : d === 0 ? '🍹 hier!' : `🍹 in ${d}`;
}

/**
 * Spiele-Roulette: drei Vorschläge antippen (umentscheiden geht, bis alle gestimmt haben). Kein Zeitlimit – wer kein
 * Handy hat, blockiert nicht; VIP/Laptop können die Abstimmung beenden. Den Sieger zeigt erst das Rad am TV.
 */
function buildRoulette(seq: number) {
  const b = store.state!.board!;
  const r = b.roulette!;
  const teams = b.teams;
  // Zwei Zeilen je Vorschlag: Titel + „à la … · ≈ 2′ · ⚡ Kurzform“ (Tagline nur ohne „à la“, Haltung erst im Spiel)
  const opts = r.offers
    .map((kind, i) => {
      const info = MINI_INFO[kind];
      const kurz = kurzText(b, kind);
      const meta = `${escapeHtml(miniInspired(kind) || info.tagline)} · ${minText(b, kind)}${kurz ? ` · <span class="rl-kurz">⚡ ${escapeHtml(kurz)}</span>` : ''}`;
      return `<button class="rl-opt" data-i="${i}">
        <span class="rl-icon">${info.icon}</span>
        <span class="rl-text"><b>${escapeHtml(info.title)}</b><small class="rl-meta">${meta}</small></span>
        <span class="rl-count"></span>
      </button>`;
    })
    .join('');
  const root = el(`
    <div class="stat-slot"></div>
    <div class="roulette">
      <h2 class="rl-title">🎡 Spiele-Roulette</h2>
      ${teams ? `<p class="rl-sub">⚔️ ${escapeHtml(teams.label)}</p>` : ''}
      <div class="rl-list">${opts}</div>
      <p class="rl-wait center"></p>
    </div>
  `);
  app.append(root);
  const me = store.playerId ?? '';
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('.rl-opt')];
  let mine: number | null = r.votes[me] ?? null;
  for (const btn of buttons) {
    tapButton(btn, () => {
      const cur = store.state?.board?.roulette;
      if (!cur || cur.seq !== seq || cur.pick !== null) return;
      const i = Number(btn.dataset.i);
      if (mine === i) return;
      mine = i;
      haptic('tap');
      socket.emit('board:vote', { seq, idx: i });
      paint();
    });
  }
  const paint = () => {
    const s = store.state?.board;
    const cur = s?.roulette;
    if (!s || !cur || cur.seq !== seq) return;
    if (cur.votes[me] !== undefined && mine === null) mine = cur.votes[me];
    const done = cur.pick !== null;
    buttons.forEach((btn, i) => {
      const n = Object.values(cur.votes).filter((v) => v === i).length;
      btn.classList.toggle('mine', mine === i);
      btn.disabled = done;
      q(btn, '.rl-count').textContent = n ? `${n}` : '';
      q(btn, '.rl-count').classList.toggle('hidden', !n);
    });
    const here = s.order.filter((id) => store.state?.players.find((p) => p.id === id && !p.removed));
    const missing = here.filter((id) => !(id in cur.votes) && store.state?.players.find((p) => p.id === id && p.connected));
    q(root, '.rl-wait').textContent = done ? '🎡 → 📺' : mine === null ? '👆 Abstimmen!' : waitFor(missing);
  };
  paint();
  return () => {
    const s = store.state?.board;
    if (!s) return;
    q(root, '.stat-slot').innerHTML = stats(s);
    paint();
  };
}

/**
 * Würfelfenster: alle gleichzeitig – vorher ggf. das Item einsetzen (Tauschring: Ziel wählen), nach dem Wurf Augenzahl +
 * wer noch fehlt. In der ersten Runde (und für Nachzügler) steht das Ziel der Party darunter – sonst sagt es nirgends.
 */
function buildRoll(b: BoardState) {
  const goal = b.round === 1 || !!b.joined?.includes(store.playerId ?? '');
  const root = el(`
    <div class="stat-slot"></div>
    <h2 class="roll-title"></h2>
    ${goal ? `<p class="roll-sub">${PARTY_GOAL}</p>` : ''}
    <p class="roll-bar"></p>
    <div class="item-slot"></div>
    <button class="big-btn roll">WÜRFELN!</button>
    <p class="roll-wait center"></p>
  `);
  const btn = q<HTMLButtonElement>(root, '.big-btn');
  let rolled = false;
  let shown = false;
  tapButton(btn, () => {
    if (rolled) return;
    rolled = true;
    btn.textContent = '...';
    haptic('tap');
    socket.emit('board:roll');
  });
  app.append(root);
  // Kein Zeitlimit: es geht weiter, sobald alle gewürfelt haben
  const title = q(root, '.roll-title');
  const paint = () => {
    const s = store.state?.board;
    if (!s || s.sub !== 'roll') return;
    title.textContent = `🎲 Runde ${s.round}/${s.maxRounds}${s.double ? ' · 🪙×2' : ''}`;
    const fog = s.fog?.includes(store.playerId ?? '') && s.rolls[store.playerId ?? ''] === undefined;
    q(root, '.roll-bar').textContent = fog ? `🌫️ 1–3 · ${barLine(s)}` : barLine(s);
  };
  paint();
  const me = store.playerId ?? '';
  let itemKey = '';
  /** Tauschring: Ziel wählen (Liste der Mitspieler) */
  let picking = false;
  const update = () => {
    const s = store.state?.board;
    if (!s) return;
    q(root, '.stat-slot').innerHTML = stats(s);
    const mine = s.rolls[me];
    const using = s.using?.[me];
    const item = s.items?.[me];
    // Item-Karte: Einsetzen vor dem Würfeln, Schild und Doppelcocktail wirken von allein
    const key = `${item ?? ''}|${using ?? ''}|${mine ?? ''}|${picking}`;
    if (key !== itemKey) {
      itemKey = key;
      const slot = q(root, '.item-slot');
      if (using) {
        const info = ITEM_INFO[using];
        const target = s.swapWith?.[me];
        const line = using === 'taxi' ? '🚕 → 🍹' : using === 'ring' && target ? `💍 ⇄ ${nameOf(target)}` : '✓ aktiv';
        slot.innerHTML = `<div class="item-card used"><b>${info.icon} ${escapeHtml(info.title)}</b><small>${escapeHtml(line)}</small></div>`;
      } else if (item && picking) {
        // Tauschring: mit wem?
        slot.innerHTML = `<div class="item-card"><b>${ITEM_INFO.ring.icon} Mit wem?</b></div>`;
        const players = (store.state?.players ?? []).filter((p) => p.id !== me && s.order.includes(p.id) && !p.removed);
        const grid = playerButtons(players, (target) => {
          haptic('tap');
          socket.emit('board:item', { target });
          picking = false;
        });
        slot.append(grid);
        const back = el(`<button class="secondary small">Zurück</button>`);
        tapButton(q(back, 'button'), () => {
          picking = false;
          itemKey = '';
          update();
        });
        slot.append(back);
      } else if (item) {
        const info = ITEM_INFO[item];
        const can = info.active && mine === undefined;
        // Ohne Beschreibung (die stand beim Kauf am Kiosk) – Icon, Name und ein Knopf
        const label = item === 'taxi' ? '🚕 LOS!' : item === 'ring' ? '💍 Tauschen' : 'Einsetzen';
        slot.innerHTML = `<div class="item-card"><b>${info.icon} ${escapeHtml(info.title)}</b>${can ? `<button class="small use-item">${label}</button>` : `<small class="muted">${info.active ? '⏳ nächste Runde' : '🔄 automatisch'}</small>`}</div>`;
        const use = slot.querySelector<HTMLButtonElement>('.use-item');
        if (use) tapButton(use, () => {
          haptic('tap');
          if (item === 'ring') {
            picking = true;
            itemKey = '';
            update();
            return;
          }
          use.disabled = true;
          socket.emit('board:item');
        });
      } else slot.innerHTML = '';
    }
    if (using === 'taxi') {
      rolled = true;
      btn.textContent = '🚕';
      btn.disabled = true;
    } else if (using === 'dice2' && !mine) btn.textContent = s.fog?.includes(me) ? '🌫️ 2× 1–3 WÜRFELN!' : '2× WÜRFELN!';
    else if (using === 'gluck' && !mine) btn.textContent = '🍀 1–3 WÜRFELN!';
    else if (s.fog?.includes(me) && !mine) btn.textContent = '🌫️ 1–3 WÜRFELN!';
    btn.classList.toggle('hidden', picking);
    if (mine && !shown) {
      shown = true;
      rolled = true;
      btn.textContent = `${mine}!`;
      haptic(mine >= 5 ? 'win' : 'hit');
    }
    const missing = s.order.filter((id) => !(id in s.rolls) && store.state?.players.find((p) => p.id === id && p.connected && !p.removed));
    // Vor dem Wurf nichts – der Knopf ist die Aufforderung
    q(root, '.roll-wait').textContent = mine !== undefined ? waitFor(missing) : '';
    paint();
  };
  return update;
}

/**
 * Entscheidung am Handy: Cocktail kaufen, Kiosk, Abzweigung, Teleport (Gartenbahn/Fähre/Seilbahn), Showdown-Gegner – ohne
 * Zeitlimit (nur VIP/Laptop überspringen). Kein Warte-Satz: dass niemand drängelt, sieht man daran, dass keine Uhr läuft.
 */
function buildAsk(ask: BoardAsk) {
  const b = store.state!.board!;
  const me = store.playerId ?? '';
  let html = '';
  if (ask.kind === 'bar') {
    const doppel = b.items?.[me] === 'doppel';
    html = `
      <h2 class="ask-title">🍹 für ${ask.price} 🪙?</h2>
      ${doppel ? '<p>🍸 ×2</p>' : ''}
      <button class="big-btn roll" data-choice="yes">🍹 JA!</button>
      <button class="secondary" data-choice="no">Sparen</button>
      <p class="ask-wait center"></p>`;
  } else if (ask.kind === 'shop') {
    const offer = ask.offer ?? [];
    html = `
      <h2 class="ask-title">🛒 Kiosk</h2>
      <div class="shop-list">${offer.map((k) => `<button class="shop-item" data-choice="${k}"><b>${ITEM_INFO[k].icon} ${escapeHtml(ITEM_INFO[k].title)}</b><small>${escapeHtml(ITEM_INFO[k].desc)}</small><span>$ ${ITEM_INFO[k].price}</span></button>`).join('')}</div>
      <button class="secondary" data-choice="none">Nichts</button>
      <p class="ask-wait center"></p>`;
  } else if (ask.kind === 'bahn') {
    const def = boardDef(b.board);
    const here = fieldSteps(def, b.pos[me] ?? 0, b.barField);
    const there = fieldSteps(def, ask.to ?? 0, b.barField);
    html = `
      <h2 class="ask-title">${def.teleport.icon} ${escapeHtml(def.teleport.name)} · ${ask.price ?? BAHN_PRICE} 🪙</h2>
      <p class="ask-hint">🍹 hier ${here} · dort ${there}</p>
      <button class="big-btn roll" data-choice="yes">EINSTEIGEN!</button>
      <button class="secondary" data-choice="no">Bleiben</button>
      <p class="ask-wait center"></p>`;
  } else if (ask.kind === 'showdown') {
    html = `
      <h2 class="ask-title">🤠 Wen forderst du?</h2>
      <p>🏆 = 1 🍹 (sonst ${SHOWDOWN_COINS} 🪙)</p>
      <div class="sd-pick"></div>
      <p class="ask-wait center"></p>`;
  } else {
    // Gabelung: Feld-Symbole wie auf den Steinen am TV (`forkInfo`)
    const fork = boardDef(b.board).fork;
    const info = forkInfo(boardDef(b.board));
    const long = [ask.barOnLong ? '🍹 hier!' : '', info.long].filter(Boolean).join(' · ');
    html = `
      <h2 class="ask-title">⇄ Gabelung!</h2>
      <button class="fork-btn" data-choice="short"><b>${fork.shortLabel.icon} ${escapeHtml(fork.shortLabel.title)}</b><small>${escapeHtml(info.short)}</small></button>
      <button class="fork-btn long" data-choice="long"><b>${fork.longLabel.icon} ${escapeHtml(fork.longLabel.title)}</b>${long ? `<small>${escapeHtml(long)}</small>` : ''}</button>
      <p class="ask-wait center"></p>`;
  }
  const root = el(`<div class="stat-slot"></div><div class="ask">${html}</div>`);
  app.append(root);
  let answered = false;
  const send = (choice: unknown) => {
    if (answered) return;
    answered = true;
    socket.emit('board:answer', { seq: ask.seq, choice });
    haptic('tap');
    q(root, '.ask-wait').textContent = '✓';
  };
  if (ask.kind === 'showdown') {
    const players = (store.state?.players ?? []).filter((p) => ask.options?.includes(p.id));
    const grid = playerButtons(players, (id) => {
      send(id);
      for (const o of grid.querySelectorAll('button')) o.disabled = true;
    });
    // Cocktails und Münzen der Gegner unter dem Namen
    for (const btn of grid.querySelectorAll<HTMLButtonElement>('.player-btn')) {
      const p = players[[...grid.querySelectorAll('.player-btn')].indexOf(btn)];
      if (p) btn.append(el(`<small class="sd-meta">${b.cocktails[p.id] ?? 0} 🍹 · $ ${b.coins[p.id] ?? 0}</small>`));
    }
    q(root, '.sd-pick').append(grid);
  }
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-choice]')];
  for (const btn of buttons) {
    tapButton(btn, () => {
      if (answered) return;
      const c = btn.dataset.choice!;
      send(ask.kind === 'bar' || ask.kind === 'bahn' ? c === 'yes' : ask.kind === 'shop' ? (c === 'none' ? null : c) : c);
      for (const o of buttons) o.disabled = o !== btn;
    });
  }
  return () => {
    const s = store.state?.board;
    if (!s) return;
    q(root, '.stat-slot').innerHTML = stats(s);
  };
}

/** Symbol über der Figur, die gerade am Handy entscheidet (wie die Sprechblase am TV) */
const ASK_ICON = { bar: '🍹', shop: '🛒', fork: '⇄', showdown: '🤠' } as const;

/**
 * Zuschauen: eine Zeile, wer dran ist und was passiert („🏃 Anna · 4“, „⏳ Anna 🍹?“) – die Meldung der Kopfzeile steht
 * nur am TV.
 */
function buildWatch() {
  const root = el(`
    <div class="stat-slot"></div>
    <div class="center">
      <h2 class="who"></h2>
      <p class="duel-line pink"></p>
    </div>
  `);
  app.append(root);
  return () => {
    const b = store.state?.board;
    if (!b) return;
    q(root, '.stat-slot').innerHTML = stats(b);
    const cur = b.order[b.turnIdx];
    const roll = b.lastRoll;
    const d = b.duel;
    const z = b.blitz;
    const bahn = boardDef(b.board).teleport.icon;
    const ask = b.ask;
    q(root, '.who').textContent = d
      ? `⚔️ ${nameOf(d.a)} – ${nameOf(d.b)}`
      : z?.mode === 'showdown'
        ? `🤠 ${nameOf(z.ids[0])} – ${nameOf(z.ids[1])}`
        : ask
          ? `⏳ ${nameOf(ask.playerId)} ${ask.kind === 'bahn' ? bahn : ASK_ICON[ask.kind]}?`
          : b.sub === 'moving' && roll && roll.playerId === cur
            ? cur === store.playerId
              ? roll.kind === 'taxi' ? '🚕 → 🍹' : roll.kind === 'bahn' ? `${bahn}!` : `🏃 ${roll.value}`
              : roll.kind === 'taxi' ? `🚕 ${nameOf(cur)}` : roll.kind === 'bahn' ? `${bahn} ${nameOf(cur)}` : `🏃 ${nameOf(cur)} · ${roll.value}`
            : `Runde ${Math.min(b.round, b.maxRounds)}/${b.maxRounds}`;
    q(root, '.duel-line').textContent = d
      ? d.sub === 'reveal' ? '📺' : d.sub === 'done' ? (d.result ?? '') : ''
      : z?.mode === 'showdown'
        ? z.sub === 'done' ? (z.result ?? '') : `${BLITZ_SPIELE[z.kind].icon} ${BLITZ_SPIELE[z.kind].title} 📺`
        : '';
  };
}

/** Duell „Teilen oder Klauen“: geheime Wahl (die eigene Wahl kommt über `private` zurück) */
function buildDuelChoose(d: BoardDuel) {
  const me = store.playerId ?? '';
  const opp = d.a === me ? d.b : d.a;
  const root = el(`
    <div class="stat-slot"></div>
    <div class="duel">
      <h2>⚔️ vs ${escapeHtml(nameOf(opp))} · ${d.pot} 🪙</h2>
      <p class="duel-pay">🤝🤝 je +${d.pot / 2}<br>😈🤝 Dieb +${d.pot}<br>😈😈 je −${DUEL_PENALTY}</p>
      <button class="big-btn half duel-share" data-pick="share">🤝 TEILEN</button>
      <button class="big-btn half duel-steal" data-pick="steal">😈 KLAUEN</button>
      <p class="duel-wait center"></p>
    </div>
  `);
  app.append(root);
  let picked: DuelPick | null = null;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-pick]')];
  const show = (p: DuelPick) => {
    picked = p;
    for (const o of buttons) o.disabled = o.dataset.pick !== p;
  };
  for (const btn of buttons) {
    tapButton(btn, () => {
      if (picked) return;
      show(btn.dataset.pick as DuelPick);
      haptic('tap');
      socket.emit('board:duel', { seq: d.seq, pick: picked });
    });
  }
  const paint = () => {
    const s = store.state?.board?.duel;
    const other = s?.chosen.includes(opp);
    // Die eigene Wahl zeigt der gedrückte Knopf
    q(root, '.duel-wait').textContent = picked ? (other ? '📺' : `⏳ ${nameOf(opp)}`) : other ? `${nameOf(opp)} ✓` : '';
  };
  paint();
  return () => {
    const s = store.state?.board;
    if (!s) return;
    q(root, '.stat-slot').innerHTML = stats(s);
    // Nach einem Reconnect: die eigene Wahl kommt über das private Event zurück
    const priv = store.priv;
    if (!picked && priv?.kind === 'board' && priv.state.duelPick) show(priv.state.duelPick);
    paint();
  };
}

/** Aufdecken läuft am TV – das Handy verrät nichts, bis die Münzen verteilt sind */
function buildDuelReveal(d: BoardDuel) {
  const me = store.playerId ?? '';
  const opp = d.a === me ? d.b : d.a;
  const root = el(`
    <div class="stat-slot"></div>
    <div class="center">
      <h2 class="duel-title">🃏 📺</h2>
      <p class="duel-res pink"></p>
    </div>
  `);
  app.append(root);
  let done = false;
  return () => {
    const s = store.state?.board;
    if (!s) return;
    q(root, '.stat-slot').innerHTML = stats(s);
    const cur = s.duel;
    if (!cur || cur.seq !== d.seq || cur.sub !== 'done' || done) return;
    done = true;
    const mine = cur.picks?.[me], theirs = cur.picks?.[opp];
    const lab = (p?: DuelPick) => (p === 'steal' ? '😈' : '🤝');
    q(root, '.duel-title').textContent = `${lab(mine)} vs ${lab(theirs)}`;
    // Ergebnis als eigene Zahl (Auszahlung wie in der Tabelle beim Wählen)
    const delta = mine === 'steal' ? (theirs === 'steal' ? -DUEL_PENALTY : cur.pot) : theirs === 'steal' ? 0 : cur.pot / 2;
    q(root, '.duel-res').textContent = `${delta > 0 ? '+' : delta < 0 ? '−' : '+'}${Math.abs(delta)} 🪙`;
    const won = (mine === 'share' && theirs === 'share') || (mine === 'steal' && theirs === 'share');
    haptic(won ? 'win' : 'hit');
  };
}

// ---------------------------------------------------------------- Blitz-Spiel und Showdown

/** Kopfzeile: Blitz für alle bzw. Showdown gegen wen, um was */
function blitzHead(z: BoardBlitz): string {
  const me = store.playerId ?? '';
  if (z.mode === 'blitz') return `<p class="bz-kicker">⚡ BLITZ · +${BLITZ_COINS.join('/+')} 🪙</p>`;
  const opp = z.ids[0] === me ? z.ids[1] : z.ids[0];
  return `<p class="bz-kicker sd">🤠 vs ${escapeHtml(nameOf(opp))} · 1 🍹</p>`;
}

/**
 * BEREIT: Ziel in einem Satz (einziger Ort – Blitz-Spiele haben keine Regelkarte), großer Knopf – kein Zeitlimit (beim
 * Blitz für alle blockiert ein Handy, das weg ist, nicht)
 */
function buildBlitzReady(z: BoardBlitz) {
  const info = BLITZ_SPIELE[z.kind];
  const root = el(`
    <div class="stat-slot"></div>
    <div class="blitz">
      ${blitzHead(z)}
      <div class="bz-icon">${info.icon}</div>
      <h2 class="bz-title">${escapeHtml(info.title)}</h2>
      <p class="bz-goal">${escapeHtml(info.goal)}</p>
      <button class="btn-primary bz-ready">BEREIT!</button>
      <p class="bz-wait center"></p>
    </div>
  `);
  app.append(root);
  const me = store.playerId ?? '';
  const btn = q<HTMLButtonElement>(root, '.bz-ready');
  let sent = false;
  tapButton(btn, () => {
    if (sent) return;
    sent = true;
    btn.disabled = true;
    btn.textContent = 'BEREIT ✓';
    haptic('tap');
    socket.emit('board:blitz', { seq: z.seq, a: 'ready' });
  });
  haptic('hit');
  return () => {
    const s = store.state?.board;
    const cur = s?.blitz;
    if (!s || !cur || cur.seq !== z.seq) return;
    q(root, '.stat-slot').innerHTML = stats(s);
    if (cur.ready.includes(me) && !sent) {
      sent = true;
      btn.disabled = true;
      btn.textContent = 'BEREIT ✓';
    }
    const missing = cur.ids.filter((id) => !cur.ready.includes(id) && (cur.mode === 'showdown' || store.state?.players.find((p) => p.id === id && p.connected)));
    q(root, '.bz-wait').textContent = !sent ? '' : missing.length ? waitLine(missing.map((id) => nameOf(id)), false) : '✓';
  };
}

/**
 * Countdown + Spiel auf einem Screen (Taps gehen beim Wechsel nicht verloren):
 * Tipp-Sturm zählt jeden Tipp (alle 120 ms an den Server), Stoppuhr zeigt die Zeit nur 2 s lang,
 * Schnellziehen: rot = warten, grün = JETZT! (die Reaktionszeit misst das Handy selbst).
 */
function buildBlitzPlay(z: BoardBlitz) {
  const info = BLITZ_SPIELE[z.kind];
  const root = el(`
    <div class="blitz play">
      ${blitzHead(z)}
      <button class="big-btn bz-btn bz-${z.kind}"><span class="bz-big"></span><small class="bz-small"></small></button>
      <p class="bz-note center"></p>
    </div>
  `);
  app.append(root);
  const btn = q<HTMLButtonElement>(root, '.bz-btn');
  const big = q(root, '.bz-big');
  const small = q(root, '.bz-small');
  let taps = 0;
  let sentTaps = 0;
  let playAt = 0;
  let goAt = 0;
  let done = false;
  let lastSec = -1;
  let raf = 0;
  const flush = () => {
    if (!root.isConnected) return cleanup();
    if (taps > sentTaps) {
      sentTaps = taps;
      socket.emit('board:blitz', { seq: z.seq, a: 'tap', n: taps });
    }
  };
  const sender = window.setInterval(flush, 120);
  tapButton(btn, () => {
    const cur = store.state?.board?.blitz;
    if (!cur || cur.seq !== z.seq || cur.sub !== 'play' || done) return;
    if (z.kind === 'tipp') {
      taps += 1;
      big.textContent = String(taps);
      haptic('tick');
      btn.classList.remove('pulse');
      void btn.offsetWidth;
      btn.classList.add('pulse');
      return;
    }
    done = true;
    if (z.kind === 'stopp') {
      socket.emit('board:blitz', { seq: z.seq, a: 'stop' });
      big.textContent = '✋';
      small.textContent = 'Gestoppt!';
      haptic('hit');
    } else {
      const early = !cur.go;
      socket.emit('board:blitz', { seq: z.seq, a: 'draw', ms: early ? 0 : Math.round(performance.now() - goAt) });
      big.textContent = early ? '✗' : `${Math.max(BLITZ_FELD.MIN_REACT_MS, Math.round(performance.now() - goAt))} ms`;
      small.textContent = early ? 'Fehlstart!' : 'Gezogen!';
      btn.classList.toggle('bad', early);
      haptic(early ? 'bad' : 'win');
    }
    btn.disabled = true;
  });
  /** Stoppuhr: Zeit nur in den ersten 2 s – danach „?,??“ */
  const tick = () => {
    if (!root.isConnected) return cleanup();
    raf = requestAnimationFrame(tick);
    if (!playAt || done || z.kind !== 'stopp') return;
    const t = performance.now() - playAt;
    big.textContent = t < BLITZ_FELD.STOPP_SHOW_MS ? `${(t / 1000).toFixed(2).replace('.', ',')}` : '?,??';
  };
  function cleanup() {
    window.clearInterval(sender);
    cancelAnimationFrame(raf);
  }
  raf = requestAnimationFrame(tick);
  return () => {
    const s = store.state?.board;
    const cur = s?.blitz;
    if (!s || !cur || cur.seq !== z.seq || cur.sub === 'done' || cur.sub === 'ready') {
      flush();
      cleanup();
      return;
    }
    if (cur.sub === 'count') {
      const sec = Math.max(1, Math.ceil(cur.endsIn / 1000));
      if (sec !== lastSec) {
        lastSec = sec;
        big.textContent = String(sec);
        small.textContent = '';
        haptic('tick');
      }
      btn.classList.add('wait');
      return;
    }
    // Spiel läuft
    if (!playAt) {
      playAt = performance.now();
      btn.classList.remove('wait');
      haptic('hit');
      if (z.kind === 'tipp') {
        big.textContent = '0';
        small.textContent = info.button;
      } else if (z.kind === 'stopp') small.textContent = '🎯 5,00 s';
      else {
        big.textContent = 'WARTEN …';
        small.textContent = '';
        btn.classList.add('hold');
      }
    }
    if (z.kind === 'reflex' && cur.go && !goAt) {
      goAt = performance.now();
      if (!done) {
        big.textContent = 'JETZT!';
        small.textContent = info.button;
        btn.classList.remove('hold');
        btn.classList.add('go');
        haptic('win');
      }
    }
    if (z.kind === 'tipp') q(root, '.bz-note').textContent = `⏱ ${Math.max(0, Math.ceil(cur.endsIn / 1000))}`;
  };
}

/** Ergebnis: eigener Platz und Münzen bzw. Showdown-Ausgang */
function buildBlitzDone(z: BoardBlitz) {
  const me = store.playerId ?? '';
  const s0 = store.state!.board!;
  const cur = s0.blitz?.seq === z.seq ? s0.blitz : z;
  const places = cur.places ?? [];
  const gi = places.findIndex((g) => g.includes(me));
  const coins = cur.coins?.[me] ?? 0;
  const val = blitzValue(cur.kind, cur.scores[me]);
  let title = '';
  let line = '';
  if (cur.mode === 'showdown') {
    title = cur.winner === me ? '🏆 Gewonnen!' : cur.winner ? 'Verloren …' : 'Unentschieden';
    // Nur die eigene Änderung: Münzen, wenn der Verlierer keinen Cocktail hatte (`coins` des Siegers), sonst ein Cocktail
    // (mit Doppelcocktail zwei – das steht nur im Ergebnis-Text des Servers)
    const pay = cur.winner ? cur.coins?.[cur.winner] : undefined;
    const won = pay === undefined ? `+${/🍸/.test(cur.result ?? '') ? 2 : 1} 🍹` : `+${pay} 🪙`;
    const lost = pay === undefined ? '−1 🍹' : pay ? `−${pay} 🪙` : '–';
    line = !cur.winner ? '' : cur.winner === me ? won : lost;
  } else {
    // Blitz für alle: eigener Platz – wer gewonnen hat, zeigt der TV
    title = gi < 0 ? '–' : `${gi + 1}.${coins ? ` · +${coins} 🪙` : ''}`;
  }
  const root = el(`
    <div class="stat-slot"></div>
    <div class="center blitz">
      ${blitzHead(cur)}
      <h2 class="bz-res">${escapeHtml(title)}</h2>
      <p class="bz-val">Du: ${escapeHtml(val)}</p>
      <p class="pink">${escapeHtml(line)}</p>
    </div>
  `);
  app.append(root);
  haptic(cur.winner === me || gi === 0 ? 'win' : gi < 0 || (cur.mode === 'showdown' && cur.winner) ? 'bad' : 'hit');
  return () => {
    const s = store.state?.board;
    if (s) q(root, '.stat-slot').innerHTML = stats(s);
  };
}

// ---------------------------------------------------------------- Zwischenstand, Rangliste, Bonus

/** Zwischenstand nach der Runde: eigener Platz, Auf-/Abstieg */
function buildStandings() {
  const root = el(`
    <div class="stat-slot"></div>
    <div class="center standings">
      <p class="bz-kicker">📊 ZWISCHENSTAND</p>
      <div class="st-me"></div>
      <h2 class="st-place"></h2>
      <p class="st-move"></p>
      <p class="st-lead pink"></p>
    </div>
  `);
  app.append(root);
  let shown = false;
  return () => {
    const b = store.state?.board;
    const st = b?.standings;
    if (!b || !st) return;
    q(root, '.stat-slot').innerHTML = stats(b);
    if (shown) return;
    shown = true;
    const me = store.playerId ?? '';
    const row = st.rows.find((r) => r.id === me);
    if (!row) return;
    q(root, '.st-me').append(avatarCanvas(4, store.state?.players.find((p) => p.id === me)?.look));
    q(root, '.st-place').textContent = `Platz ${row.place} von ${st.rows.length}`;
    const up = row.prev !== null && row.prev > row.place;
    const down = row.prev !== null && row.prev < row.place;
    q(root, '.st-move').textContent = up ? `▲ ${row.prev! - row.place}` : down ? `▼ ${row.place - row.prev!}` : row.prev !== null ? '=' : '';
    const lead = st.rows.filter((r) => r.place === 1).map((r) => nameOf(r.id));
    q(root, '.st-lead').textContent = row.place === 1 ? '👑 Du!' : `👑 ${lead.join(', ')}`;
    haptic(row.place === 1 || up ? 'win' : 'tap');
  };
}

/** Großes Finale: das Handy verrät den eigenen Platz erst, wenn der TV ihn aufdeckt */
function buildRanking() {
  const root = el(`
    <div class="center standings">
      <p class="bz-kicker">🏆 RANGLISTE</p>
      <div class="st-me"></div>
      <h2 class="st-place">🥁</h2>
      <p class="st-move">📺</p>
    </div>
  `);
  app.append(root);
  let revealed = false;
  return () => {
    const r = store.state?.board?.ranking;
    const me = store.playerId ?? '';
    if (!r || revealed) return;
    const idx = r.steps.findIndex((step) => step.includes(me));
    if (idx < 0 || idx >= r.shown) return;
    revealed = true;
    const row = r.rows.find((x) => x.id === me)!;
    q(root, '.st-me').append(avatarCanvas(4, store.state?.players.find((p) => p.id === me)?.look));
    q(root, '.st-place').textContent = row.place === 1 ? '🏆 PARTY-CHAMPION!' : `Platz ${row.place}`;
    q(root, '.st-move').textContent = `${row.cocktails} 🍹 · ${row.coins} 🪙`;
    haptic(row.place === 1 ? 'win' : 'hit');
  };
}

/** Bonus-Cocktails am Ende: die Karten zeigt der TV – am Handy nur der eigene Preis (sonst 🥁) */
function buildBonus() {
  const root = el(`
    <div class="stat-slot"></div>
    <div class="center">
      <h2>🍹 Bonus!</h2>
      <h2 class="bonus-me pink"></h2>
      <p class="bonus-wait">🥁 📺</p>
    </div>
  `);
  app.append(root);
  let lastKey = '';
  return () => {
    const b = store.state?.board;
    const bonus = b?.bonus;
    if (!b || !bonus) return;
    q(root, '.stat-slot').innerHTML = stats(b);
    const key = `${bonus.shown}-${bonus.revealed}`;
    if (key === lastKey) return;
    lastKey = key;
    const me = store.playerId ?? '';
    const cur = bonus.awards[bonus.shown - 1];
    const won = bonus.awards.filter((a, i) => (i < bonus.shown - 1 || bonus.revealed) && a.winners.includes(me));
    q(root, '.bonus-me').textContent = won.length ? `${won.map((a) => a.title).join(' · ')} · +${won.length} 🍹` : '';
    q(root, '.bonus-wait').classList.toggle('hidden', won.length > 0);
    if (bonus.revealed && cur?.winners.includes(me)) haptic('win');
  };
}
