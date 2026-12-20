import type { Look, MiniKind } from '../../../shared/types';
import { BEARDS, HAIRS, HAIR_STYLES, LOOK_EXTRAS, SHIRTS, SKINS, randomLook } from '../../../shared/avatar';
import {
  ARCADE_GROUPS, ARCADE_SORTS, ARCADE_SORT_KEY, type ArcadeSort, DATE_KINDS, DRINK_KINDS, HANDY_ALL, HANDY_TISCH, KURZPARTY, MINI_INFO, PARTY_KINDS, PARTY_POOLS,
  PARTY_ROUND_OPTIONS, type PartyPool, ROULETTE_OFFERS, TURNIER_CUSTOM, TURNIER_KINDS, TURNIER_PLAYLISTS, arcadeSections, arcadeSortOf, fitsPlayers, isHandyKind,
  miniInspired, partyPoolKinds,
} from '../../../shared/games';
import { DATE_COMING_SOON, DATE_VERSIONS } from '../../../shared/dates';
import { LS, app, avatarCanvas, el, escapeHtml, handyMode, myColor, paintAvatar, q, socket, store, toast } from '../core';
import { lobbyPlayerList } from '../players';
import { BOT_SKILLS, BOT_SKILL_LABEL } from '../../../shared/players';
import { loadFavorites, toggleFavorite } from '../../favorites';
import { sessionPanel } from './leaderboard';
import { onboardingButton } from '../onboarding';
import { farbsichtPanel, symbolHtml } from '../farbsicht';
import { lobbyTabs, walkAvailable } from './lobbyWalk';
import { BOARD_PICKS, boardDef } from '../../../shared/boards';
import { boardPreview } from '../../art/boards';
import { type StageCardItem, stageCards } from '../stageCards';

/** VIP-Schalter im Party-Modus: auch lange Minispiele (> 4 min) aufs Brett – bleibt bis zum Neuladen */
let partyLongGames = false;
/** Party-Einstellung (VIP): Minispiel-Pool und Spiele-Roulette – bleiben bis zum Neuladen */
let partyPool: PartyPool = 'alle';
let partyRoulette = true;

/** Karten der Brett-Wahl: Vorschaubild aus derselben Zeichnung wie am TV (einmal pro Handy gezeichnet) */
let boardCards: StageCardItem[] | null = null;
function boardCardItems(): StageCardItem[] {
  boardCards ??= BOARD_PICKS.map((b) => ({ id: b.id, name: b.short, icon: b.icon, img: boardPreview(b.id, 192, 108).toDataURL() }));
  return boardCards;
}

/**
 * Party-Einstellung des VIP: oben die Brett-Wahl (Vorschaubilder, „Zufall“ – gilt den Abend über, der Laptop wählt
 * per Zahlentaste mit), dann Kurzparty (Standard, 3 Runden mit Zeitbudget) als großer Knopf, darunter Minispiel-Pool
 * und Spiele-Roulette (gelten für jede Party), dann die große Party (5/8 Runden ohne Budget) mit „Lange Spiele“.
 * Favoriten kommen vom Gerät (☆ in der Arcade-Übersicht) und werden beim Start mitgeschickt.
 * Liefert die Update-Funktion (gewähltes Brett vom Server).
 */
function partySettings(menu: HTMLElement, gated: { btn: HTMLButtonElement; min: number; max?: number; hint?: string }[], resumable: boolean) {
  const box = el(`<div class="party-set"></div>`).firstElementChild as HTMLElement;
  const start = (extra: Record<string, unknown>) =>
    socket.emit('vip:start', { mode: 'party', pool: partyPool, favorites: loadFavorites(), roulette: partyRoulette, ...extra });
  // Brett-Wahl: Gartenfest, Hafenstadt, Berghütte, Zufall
  const cards = stageCards(boardCardItems(), (id) => socket.emit('vip:mini', `brett:${id}`), { title: 'BRETT', grid: true });
  const boardHint = el(`<p class="pool-hint"></p>`).firstElementChild as HTMLElement;
  box.append(cards.el, boardHint);
  const kurz = el(`<button class="${resumable ? '' : 'btn-primary '}kurzparty">🎉 Kurzparty · ca. ${KURZPARTY.BUDGET_MIN} min<small>${KURZPARTY.ROUNDS} Runden · kurze Spiele · Zeitbudget am TV</small></button>`).firstElementChild as HTMLButtonElement;
  kurz.addEventListener('click', () => start({ kurzparty: true }));
  gated.push({ btn: kurz, min: 2 });
  box.append(kurz);

  // Minispiel-Pool
  box.append(el(`<p class="ps-label">Minispiele</p>`));
  const chips = el(`<div class="pool-chips"></div>`).firstElementChild as HTMLElement;
  const hint = el(`<p class="pool-hint"></p>`).firstElementChild as HTMLElement;
  const count = (pool: PartyPool) => partyPoolKinds(pool, { kurzform: true, reviewed: store.state?.reviewed ?? [], favorites: loadFavorites() }).length;
  const paint = () => {
    for (const b of chips.querySelectorAll<HTMLButtonElement>('button')) {
      const on = b.dataset.pool === partyPool;
      b.classList.toggle('active', on);
      b.classList.toggle('secondary', !on);
    }
    const info = PARTY_POOLS.find((x) => x.id === partyPool)!;
    const n = count(partyPool);
    const few = n < ROULETTE_OFFERS ? ` – zu wenige, es wird mit anderen Spielen aufgefüllt` : '';
    hint.textContent = `${info.desc}: ${n} ${n === 1 ? 'Spiel' : 'Spiele'}${few}.`;
  };
  for (const pool of PARTY_POOLS) {
    const extra = pool.id === 'favoriten' || pool.id === 'getestet' ? ` (${count(pool.id)})` : '';
    const b = el(`<button class="secondary" data-pool="${pool.id}">${pool.icon} ${escapeHtml(pool.label)}${extra}</button>`).firstElementChild as HTMLButtonElement;
    b.addEventListener('click', () => {
      partyPool = pool.id;
      paint();
    });
    chips.append(b);
  }
  box.append(chips, hint);

  // Spiele-Roulette
  const rlLabel = () => `🎡 Spiele-Roulette: ${partyRoulette ? 'AN' : 'AUS (Zufall)'}`;
  const rl = el(`<button class="small vote-toggle"></button>`).firstElementChild as HTMLButtonElement;
  const rlPaint = () => {
    rl.textContent = rlLabel();
    rl.classList.toggle('on', partyRoulette);
    rl.classList.toggle('secondary', !partyRoulette);
  };
  rl.addEventListener('click', () => {
    partyRoulette = !partyRoulette;
    rlPaint();
  });
  rlPaint();
  box.append(rl);

  // Große Party ohne Zeitbudget
  box.append(el(`<p class="ps-label">Große Party (ohne Zeitbudget)</p>`));
  const roundRow = el(`<div class="btn-row two"></div>`).firstElementChild as HTMLElement;
  for (const r of PARTY_ROUND_OPTIONS.filter((x) => x !== KURZPARTY.ROUNDS)) {
    const b = el(`<button>${r} Runden</button>`).firstElementChild as HTMLButtonElement;
    b.addEventListener('click', () => start({ rounds: r, longGames: partyLongGames }));
    roundRow.append(b);
    gated.push({ btn: b, min: 2 });
  }
  box.append(roundRow);
  const longLabel = () => `Lange Spiele (Bowling, Mäxchen …): ${partyLongGames ? 'AN' : 'AUS'}`;
  const longTog = el(`<button class="small ${partyLongGames ? '' : 'secondary'}"></button>`).firstElementChild as HTMLButtonElement;
  longTog.textContent = longLabel();
  longTog.addEventListener('click', () => {
    partyLongGames = !partyLongGames;
    longTog.textContent = longLabel();
    longTog.classList.toggle('secondary', !partyLongGames);
  });
  box.append(longTog, el(`<p class="pool-hint">Ohne „Lange Spiele“ laufen Wackelturm, Waschbär-Bande, Kofferpacken, Minigolf und Sektkorken auf dem Brett als Kurzform.</p>`));
  paint();
  menu.append(box);
  return () => {
    const pick = store.state?.partyBoard ?? 'zufall';
    cards.update(pick, true, true);
    boardHint.textContent = BOARD_PICKS.find((b) => b.id === pick)?.desc ?? '';
  };
}

/**
 * „Online mitspielen“: erscheint, sobald der Laptop einen Tunnel offen hat (`npm run online`).
 * Teilen-Menü des Handys (nur über HTTPS) → sonst in die Zwischenablage → sonst Link zum Abschreiben markieren.
 */
function onlineInvite() {
  const root = el(`
    <div class="panel online-invite hidden">
      <p class="label-left">Online mitspielen</p>
      <p class="invite-text">Freunde woanders spielen über diesen Link mit – den Fernseher öffnen sie unter …/tv.html.</p>
      <p class="invite-url"></p>
      <button class="small" data-act="share">Link teilen</button>
    </div>
  `).firstElementChild as HTMLElement;
  const urlEl = q(root, '.invite-url');
  let url: string | null = null;
  q(root, '[data-act=share]').addEventListener('click', async () => {
    if (!url) return;
    const text = `Spiel mit bei LAN-Abfahrt! Handy: ${url} · Fernseher/Laptop: ${url}tv.html`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'LAN-Abfahrt', text });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return; // Teilen-Menü selbst geschlossen
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      return toast('Link kopiert – jetzt in den Gruppenchat einfügen.');
    } catch {
      // Ohne HTTPS gibt es weder Teilen noch Zwischenablage: Adresse markieren, Kopieren macht man selbst
      getSelection()?.selectAllChildren(urlEl);
      toast('Link markiert – kopieren und schicken.');
    }
  });
  return {
    root,
    update(next: string | null) {
      if (next === url) return;
      url = next;
      root.classList.toggle('hidden', !url);
      urlEl.textContent = url ?? '';
    },
  };
}

/** Reiter des Avatar-Editors – bleibt bis zum Neuladen */
let editTab: 'figur' | 'style' = 'figur';

/** Editor-Zeile: Look-Feld mit Beschriftung, Anzahl und Anzeige (Farbfelder mit Farbklecks) */
interface EditField {
  key: keyof Look;
  label: string;
  n: number;
  text: (i: number) => string;
  color?: (i: number) => string;
}

/**
 * Avatar-Editor. `onDone` tritt dem Spiel bei bzw. aktualisiert den Charakter.
 * Oben Vorschau (antippen = drehen: Rückansicht) neben Name und Zufall, darunter zwei Reiter:
 * „Figur“ (Haut, Frisur, Haare, Bart, Shirt-Farbe) und „Style“ (Kopf, Augen, Gesicht, Schmuck, Outfit).
 */
export function buildEdit(onDone: () => void) {
  // Vorschau in ganzzahliger Vergrößerung (scharfe Pixel): auf hohen Handys größer
  const preview = avatarCanvas(innerHeight >= 760 ? 7 : 5);
  const root = el(`
    <div class="av-edit">
    <h1>LAN-ABFAHRT</h1>
    <div class="av-top">
      <button class="av-preview secondary" aria-label="Figur drehen"><span class="av-turn">↻</span></button>
      <div class="av-side">
        <label for="av-name">Dein Name</label>
        <input id="av-name" type="text" maxlength="12" placeholder="z. B. Marlon" />
        <button class="secondary" data-act="random">🎲 Zufall</button>
      </div>
    </div>
    <div class="mode-tabs av-tabs"></div>
    <div class="pickers"></div>
    <button class="btn-primary" data-act="go">Los geht's!</button>
    </div>
  `);
  const turn = q<HTMLButtonElement>(root, '.av-preview');
  turn.prepend(preview);
  let back = false;
  turn.addEventListener('click', () => {
    back = !back;
    update();
  });
  const input = q<HTMLInputElement>(root, 'input');
  input.value = store.name;

  const count = (n: number) => (i: number) => `${i + 1}/${n}`;
  const tabs: Record<typeof editTab, { label: string; fields: EditField[] }> = {
    figur: {
      label: '🧍 Figur',
      fields: [
        { key: 'skin', label: 'Haut', n: SKINS.length, text: count(SKINS.length), color: (i) => SKINS[i] },
        { key: 'hairStyle', label: 'Frisur', n: HAIR_STYLES.length, text: (i) => HAIR_STYLES[i] },
        { key: 'hair', label: 'Haare', n: HAIRS.length, text: count(HAIRS.length), color: (i) => HAIRS[i] },
        { key: 'beard', label: 'Bart', n: BEARDS.length, text: (i) => BEARDS[i] },
        { key: 'shirt', label: 'Shirt-Farbe', n: SHIRTS.length, text: count(SHIRTS.length), color: (i) => SHIRTS[i] },
      ],
    },
    style: {
      label: '🎩 Style',
      fields: LOOK_EXTRAS.map((f) => ({ key: f.key, label: f.label, n: f.names.length, text: (i: number) => f.names[i] })),
    },
  };
  const tabRow = q(root, '.av-tabs');
  const pickers = q(root, '.pickers');
  let rows: { f: EditField; value: HTMLElement; sw: HTMLElement | null }[] = [];
  const val = (k: keyof Look) => store.look[k] ?? 0;

  const showTab = () => {
    for (const b of tabRow.querySelectorAll<HTMLButtonElement>('button')) {
      const on = b.dataset.tab === editTab;
      b.classList.toggle('active', on);
      b.classList.toggle('secondary', !on);
    }
    pickers.replaceChildren();
    rows = tabs[editTab].fields.map((f) => {
      const row = el(
        `<div class="picker"><button class="small" aria-label="${f.label} zurück">‹</button><span class="pk-mid"><small>${f.label}</small><span class="pk-val"><span class="value"></span></span></span><button class="small" aria-label="${f.label} weiter">›</button></div>`,
      ).firstElementChild as HTMLElement;
      const [prev, next] = row.querySelectorAll('button');
      const step = (d: number) => {
        store.look = { ...store.look, [f.key]: (val(f.key) + d + f.n) % f.n };
        // Was man nur von vorn sieht: Vorschau zurückdrehen
        if (f.key === 'eyes' || f.key === 'mark' || f.key === 'beard') back = false;
        update();
      };
      prev.addEventListener('click', () => step(-1));
      next.addEventListener('click', () => step(1));
      const value = q(row, '.value');
      let sw: HTMLElement | null = null;
      if (f.color) {
        sw = document.createElement('i');
        sw.className = 'pk-sw';
        value.before(sw);
      }
      pickers.append(row);
      return { f, value, sw };
    });
    update();
  };
  for (const t of ['figur', 'style'] as const) {
    const b = el(`<button class="mode-tab" data-tab="${t}">${tabs[t].label}</button>`).firstElementChild as HTMLButtonElement;
    b.addEventListener('click', () => {
      if (editTab === t) return;
      editTab = t;
      showTab();
    });
    tabRow.append(b);
  }

  q(root, '[data-act=random]').addEventListener('click', () => {
    store.look = randomLook();
    update();
  });
  q(root, '[data-act=go]').addEventListener('click', () => {
    const n = input.value.trim().slice(0, 12);
    if (!n) return toast('Bitte gib einen Namen ein.');
    store.name = n;
    localStorage.setItem(LS.name, n);
    localStorage.setItem(LS.look, JSON.stringify(store.look));
    store.editing = false;
    onDone();
  });
  app.append(root);

  function update() {
    paintAvatar(preview, store.look, back ? { view: 'back' } : undefined);
    for (const r of rows) {
      const i = val(r.f.key);
      r.value.textContent = r.f.text(i);
      if (r.sw && r.f.color) r.sw.style.background = r.f.color(i);
    }
  }
  showTab();
  return null;
}

export function buildLobby(vip: boolean, onEdit: () => void, onTab: () => void = () => undefined) {
  const mode = store.state?.mode ?? 'arcade';
  const root = el(`
    <h1>LAN-ABFAHRT</h1>
    <div class="row-center"></div>
    <h2 class="hello"></h2>
    <p class="count"></p>
    <div class="menu"></div>
    <div class="session-slot"></div>
    <div class="panel q-panel">
      <p class="label-left">${mode === 'drink' ? 'Eigene Frage / Aussage' : 'Eigener Startsatz / Spruch'}</p>
      <div class="mode-tabs q-kind"></div>
      <input type="text" maxlength="120" class="q-input" />
      <button class="small" data-act="addq">Hinzufügen</button>
      <p class="q-count"></p>
    </div>
    <div class="bot-row"></div>
    <button class="secondary small" data-act="edit">Charakter ändern</button>
  `);
  q(root, '.row-center').append(avatarCanvas(6, store.look));
  // Arcade: Reiter „📋 Liste · 🕹️ Laufen“ (nur solange am TV gelaufen werden kann – sonst ausgeblendet)
  const tabs = lobbyTabs('list', onTab);
  q(root, 'h1').after(tabs);
  const plist = lobbyPlayerList();
  q(root, '.count').after(plist.root);
  const invite = onlineInvite();
  plist.root.after(invite.root);
  const menu = q(root, '.menu');
  const gated: { btn: HTMLButtonElement; min: number; max?: number; hint?: string }[] = [];
  /** Arcade-Kacheln + Abstimmung: wird im Updater aufgefrischt */
  let arcadeUpdate: ((n: number) => void) | null = null;
  /** Ewige Tabelle (Arcade): folgt Spielerliste und Punkten */
  let lbUpdate: (() => void) | null = null;
  /** Party: gewähltes Brett (vom Server) in der Brett-Wahl markieren */
  let partyUpdate: (() => void) | null = null;
  if (mode === 'date') q(root, '.q-panel').classList.add('hidden');
  // Handy-Modus (kein TV verbunden): nur Spiele, die ganz aufs Handy passen – Spielbrett und Story brauchen den TV
  const handy = handyMode();
  if (handy) menu.append(el(`<div class="panel handy-banner"><b>📱 Handy-Modus</b><small>Kein TV verbunden – alles läuft auf euren Handys. Bei Action-Spielen zeigt dein Handy das Spielfeld selbst, quer gehalten. Bei vielen anderen redet ihr miteinander: zusammen oder per Anruf.</small></div>`));

  if (vip) {
    menu.append(el(`<p>Du bist der VIP – du wählst, was gespielt wird.</p>`));
    // Arcade und Party sind die Hauptmodi (groß), Turnier/Trinken/Story darunter
    const main = el(`<div class="mode-tabs main"></div>`);
    for (const [m, icon, label, sub] of [['arcade', '🕹️', 'Arcade', 'Spiel für Spiel'], ['party', '🎲', 'Party', handy ? '📺 braucht TV' : 'Brett + Minispiele']] as const) {
      const b = el(`<button class="mode-tab big ${m === mode ? 'active' : 'secondary'}"><span class="mt-icon">${icon}</span>${label}<small>${sub}</small></button>`).firstElementChild as HTMLButtonElement;
      b.addEventListener('click', () => socket.emit('vip:mode', m));
      b.disabled = handy && m === 'party';
      q(main, '.mode-tabs').append(b);
    }
    menu.append(main);
    const more = el(`<div class="mode-tabs three more"></div>`);
    for (const [m, label] of [['turnier', 'Turnier'], ['drink', 'Trinken'], ['date', 'Story ♥']] as const) {
      const b = el(`<button class="mode-tab small ${m === mode ? 'active' : 'secondary'}">${label}</button>`).firstElementChild as HTMLButtonElement;
      b.addEventListener('click', () => socket.emit('vip:mode', m));
      b.disabled = handy && m === 'date';
      q(more, '.mode-tabs').append(b);
    }
    menu.append(more);
  }

  const singles = (kinds: MiniKind[], title = 'Einzelspiel') => {
    menu.append(el(`<h2>${title}</h2>`));
    const row = el(`<div class="btn-grid"></div>`);
    for (const kind of kinds) {
      const info = MINI_INFO[kind];
      const b = el(`<button class="secondary small">${info.title}${info.orientation === 'landscape' ? ' <b class="or-mark">↔</b>' : ''}</button>`).firstElementChild as HTMLButtonElement;
      b.addEventListener('click', () => socket.emit('vip:start', { mode: kind }));
      q(row, '.btn-grid').append(b);
      gated.push({ btn: b, min: info.minPlayers, max: info.maxPlayers, hint: info.maxPlayers ? `max. ${info.maxPlayers} Spieler` : undefined });
    }
    menu.append(row);
  };

  if (mode === 'arcade') {
    const voteOpen = !!store.state?.arcadeVote;
    if (vip) {
      menu.append(el(`<h2>Arcade</h2><p>Jedes Spiel einzeln – die Punkte landen im Leaderboard.</p>`));
      const tog = el(`<button class="vote-toggle ${voteOpen ? 'on' : 'secondary'}">Alle dürfen wählen: ${voteOpen ? 'AN' : 'AUS'}</button>`).firstElementChild as HTMLButtonElement;
      tog.addEventListener('click', () => socket.emit('vip:arcadeVote', !voteOpen));
      menu.append(tog);
      const rnd = el(`<button class="drink-btn">Zufälliges Spiel</button>`).firstElementChild as HTMLButtonElement;
      rnd.addEventListener('click', () => socket.emit('vip:start', { mode: 'random' }));
      menu.append(rnd);
      gated.push({ btn: rnd, min: 1 });
    } else if (voteOpen) {
      menu.append(el(`<h2>Arcade</h2><p>Tippe auf dein Wunschspiel – der VIP sieht alle Stimmen und startet.</p>`));
    } else {
      menu.append(el(`<div class="center"><h2>Arcade</h2><p>Warte, bis der VIP ein Spiel startet ...</p></div>`));
    }
    if (vip || voteOpen) arcadeUpdate = arcadeTiles(menu, vip, voteOpen, gated, handy);
    const lb = leaderboardPanel();
    lbUpdate = lb.update;
    menu.append(lb.root);
    if (vip) {
      const reset = el(`<button class="btn-danger small">Leaderboard zurücksetzen</button>`).firstElementChild as HTMLButtonElement;
      reset.textContent = 'Ewige Tabelle zurücksetzen';
      reset.addEventListener('click', () => confirm('Ewige Arcade-Tabelle (alle Abende) löschen?') && socket.emit('vip:resetLeaderboard'));
      menu.append(reset);
    }
  } else if (vip && mode === 'turnier') {
    menu.append(el(`<h2>Turnier</h2><p>3–6 Spiele am Stück, Punkte wie in der Arcade – am Ende Siegerehrung.</p>`));
    for (const pl of TURNIER_PLAYLISTS.filter((p) => !handy || p.kinds.every(isHandyKind))) {
      const games = pl.kinds.map((k) => `${MINI_INFO[k].icon} ${escapeHtml(MINI_INFO[k].title)}`).join(' → ');
      const b = el(`<button class="drink-btn tour-btn">${pl.icon} ${escapeHtml(pl.name)}<br/><small>${games}</small></button>`).firstElementChild as HTMLButtonElement;
      b.addEventListener('click', () => socket.emit('vip:start', { mode: 'turnier', playlist: pl.id }));
      menu.append(b);
      // Alle Spiele der Playlist müssen zur Spielerzahl passen
      const min = Math.max(...pl.kinds.map((k) => MINI_INFO[k].minPlayers));
      const maxes = pl.kinds.map((k) => MINI_INFO[k].maxPlayers).filter((m): m is number => m !== undefined);
      const max = maxes.length ? Math.min(...maxes) : undefined;
      gated.push({ btn: b, min, max, hint: max ? `max. ${max} Spieler` : undefined });
    }
    arcadeUpdate = turnierCustom(menu, gated, handy);
  } else if (vip && mode === 'date') {
    menu.append(el(`<h2>Story</h2><p>Eine Geschichte für genau 2 – sammelt zusammen Herzen.</p>`));
    for (const v of DATE_VERSIONS) {
      const b = el(`<button class="date-btn">${v.title}<br/><small>${v.subtitle}</small></button>`).firstElementChild as HTMLButtonElement;
      b.addEventListener('click', () => socket.emit('vip:start', { mode: 'date', version: v.id }));
      menu.append(b);
      gated.push({ btn: b, min: 2, max: 2 });
    }
    for (const t of DATE_COMING_SOON) menu.append(el(`<button class="secondary" disabled>${t} – kommt bald</button>`));
    singles(DATE_KINDS, 'Einzelnes Kapitel');
  } else if (vip && mode === 'drink') {
    menu.append(el(`<h2>Trinkspiel</h2><p>Partyklassiker reihum – Wasser zählt auch!</p>`));
    const b = el(`<button class="drink-btn">Los geht’s!</button>`).firstElementChild as HTMLButtonElement;
    b.addEventListener('click', () => socket.emit('vip:start', { mode: 'drink' }));
    menu.append(b);
    gated.push({ btn: b, min: 2 });
    singles(DRINK_KINDS);
  } else if (vip) {
    menu.append(el(`<h2>Party</h2><p>Spielbrett + nach jeder Runde ein Minispiel, Finale: Mord oder Verräter</p>`));
    // Gespeicherter Brettstand (data/party.json, z. B. nach einem Server-Neustart) → fortsetzen
    const saved = store.state?.partyResume;
    if (saved) {
      const names = saved.names.slice(0, 4).join(', ') + (saved.names.length > 4 ? ' …' : '');
      const bd = boardDef(saved.board);
      const b = el(`<button class="drink-btn">Party fortsetzen? ${bd.icon} ${escapeHtml(bd.name)} · Runde ${saved.round}/${saved.maxRounds}</button>`).firstElementChild as HTMLButtonElement;
      b.addEventListener('click', () => socket.emit('vip:start', { mode: 'party', resume: true }));
      menu.append(b, el(`<p>Mit ${escapeHtml(names)}</p>`));
      gated.push({ btn: b, min: 2 });
    }
    // Gibt es eine gespeicherte Party, ist „fortsetzen“ die Hauptaktion (Styleguide: eine pro Screen)
    partyUpdate = partySettings(menu, gated, !!saved);
    singles(PARTY_KINDS);
  } else {
    const label = mode === 'date' ? 'Story ♥' : mode === 'drink' ? 'Trinkspiel' : mode === 'turnier' ? 'Turnier' : 'Party';
    menu.append(el(`<div class="center"><h2>${label}</h2><p>${mode === 'turnier' ? 'Warte, bis der VIP eine Playlist startet ...' : 'Warte, bis der VIP ein Spiel startet ...'}</p></div>`));
    if (mode === 'party') {
      // Alle sehen, auf welchem Brett es losgeht (wählt der VIP)
      const line = el(`<p class="pool-hint center"></p>`).firstElementChild as HTMLElement;
      menu.append(line);
      partyUpdate = () => {
        const b = BOARD_PICKS.find((x) => x.id === (store.state?.partyBoard ?? 'zufall'));
        line.textContent = b ? `Brett: ${b.icon} ${b.name}` : '';
      };
    }
  }

  // Leaderboard des Abends (alle Modi): Tabelle auf Wunsch, VIP: auf dem TV zeigen + zurücksetzen
  const ses = sessionPanel({ open: (store.state?.session.games ?? 0) > 0 });
  const slot = q(root, '.session-slot');
  slot.append(ses.root);
  let tvBtn: HTMLButtonElement | null = null;
  let resetSes: HTMLButtonElement | null = null;
  if (vip) {
    const row = el(`<div class="btn-row lb-vip"></div>`).firstElementChild as HTMLElement;
    tvBtn = el(`<button class="secondary small"></button>`).firstElementChild as HTMLButtonElement;
    tvBtn.addEventListener('click', () => socket.emit('vip:showBoard', !store.state?.showBoard));
    resetSes = el(`<button class="btn-danger small">Zurücksetzen</button>`).firstElementChild as HTMLButtonElement;
    resetSes.addEventListener('click', () => confirm('Leaderboard des Abends löschen? Alle Punkte von heute gehen verloren.') && socket.emit('vip:resetSession'));
    // Ohne TV gibt es nichts zu zeigen
    if (handy) row.append(resetSes);
    else row.append(tvBtn, resetSes);
    ses.root.append(row);
  }

  // Bots zum Testen
  let skillBtn: HTMLButtonElement | null = null;
  if (vip) {
    const row = q(root, '.bot-row');
    const add = el(`<button class="secondary small">+ Bot</button>`).firstElementChild as HTMLButtonElement;
    add.addEventListener('click', () => socket.emit('vip:addBot'));
    const rm = el(`<button class="btn-danger small">Bots entfernen</button>`).firstElementChild as HTMLButtonElement;
    rm.addEventListener('click', () => socket.emit('vip:removeBots'));
    // Stärke in Action-Spielen: Leicht → Normal (menschliche Reaktionszeit) → Profi (sofort, exakt)
    skillBtn = el(`<button class="secondary small" style="grid-column: 1 / -1"></button>`).firstElementChild as HTMLButtonElement;
    skillBtn.addEventListener('click', () => {
      const cur = BOT_SKILLS.indexOf(store.state?.botSkill ?? 'normal');
      socket.emit('vip:botSkill', BOT_SKILLS[(cur + 1) % BOT_SKILLS.length]);
    });
    row.append(add, rm, skillBtn);
  }

  // Eigene Fragen (Wer würde eher / Ich hab noch nie) bzw. Startsätze für Stille Post / Fragen fürs Sprüche-Duell
  type QKind = 'wwe' | 'nhie' | 'post' | 'quip' | 'werwars';
  const qKinds: [QKind, string][] =
    mode === 'drink' ? [['nhie', 'Ich hab noch nie'], ['wwe', 'Wer würde eher']] : [['post', 'Stille Post'], ['quip', 'Sprüche-Duell'], ['werwars', 'Wer war’s?']];
  const qNames: Record<QKind, string> = { nhie: 'Ich hab noch nie', wwe: 'Wer würde eher', post: 'Stille Post:', quip: 'Sprüche-Duell:', werwars: 'Wer war’s?:' };
  let qKind: QKind = qKinds[0][0];
  const qInput = q<HTMLInputElement>(root, '.q-input');
  const kindTabs = q(root, '.q-kind');
  const kindBtns: HTMLButtonElement[] = [];
  if (qKinds.length === 1) kindTabs.classList.add('hidden');
  if (qKinds.length === 3) kindTabs.classList.add('three');
  const setKind = (k: QKind) => {
    qKind = k;
    kindBtns.forEach((b) => b.classList.toggle('active', b.dataset.k === k));
    kindBtns.forEach((b) => b.classList.toggle('secondary', b.dataset.k !== k));
    qInput.placeholder =
      k === 'wwe'
        ? 'Wer würde eher ... den Flug verpassen?'
        : k === 'post'
          ? 'z. B. Ein Hai beim Kindergeburtstag'
          : k === 'quip'
            ? 'z. B. Das beste Mitbringsel: ___'
            : k === 'werwars'
              ? 'z. B. Mein erstes Haustier'
              : 'Ich hab noch nie ... im Zelt geschlafen.';
  };
  for (const [k, label] of qKinds) {
    const b = el(`<button class="mode-tab small" data-k="${k}">${label}</button>`).firstElementChild as HTMLButtonElement;
    b.addEventListener('click', () => setKind(k));
    kindBtns.push(b);
    kindTabs.append(b);
  }
  setKind(qKind);
  q(root, '[data-act=addq]').addEventListener('click', () => {
    const text = qInput.value.trim();
    if (text.length < 4) return toast('Zu kurz.');
    // Ack-Callback muss bei Socket.IO das letzte Argument sein (sonst wird er nie gerufen und die Eingabe bleibt stehen)
    socket.emit('question:add', text, qKind, (r: { ok: boolean; question?: string }) => {
      if (r.ok) {
        qInput.value = '';
        toast(`Gespeichert: ${qNames[qKind]} ${r.question}`);
      } else {
        toast('Hat nicht geklappt.');
      }
    });
  });
  q(root, '[data-act=edit]').addEventListener('click', onEdit);
  // Handy-Übung für neue Gäste jederzeit wieder (onboarding.ts)
  q(root, '[data-act=edit]').after(onboardingButton());
  // Farbsicht (Farbenblind-Modus): eigenes Handy, VIP zusätzlich den Fernseher
  const farb = farbsichtPanel(vip);
  q(root, '.bot-row').before(farb.root);
  app.append(root);

  // Laufen in der Halle schickt den Zustand bis zu 20×/s – ändern sich nur die Figuren-Positionen, frischt die Liste
  // höchstens einmal pro Sekunde auf („offline seit …“ zählt so trotzdem weiter)
  let seenPlayers: unknown = null;
  let seenLive = '';
  let seenAt = 0;
  return () => {
    const st = store.state;
    const live = st ? `${st.mode}|${st.showBoard}|${!!st.lobby?.walk}|${JSON.stringify(st.arcadeVote ?? null)}|${JSON.stringify(st.partyResume ?? null)}|${st.partyBoard ?? ''}` : '';
    const now = performance.now();
    if (st && st.players === seenPlayers && live === seenLive && now - seenAt < 1000) return;
    seenPlayers = st?.players ?? null;
    seenLive = live;
    seenAt = now;
    const n = st?.players.filter((p) => p.connected && !p.removed).length ?? 0;
    const off = st?.players.filter((p) => !p.connected && !p.removed).length ?? 0;
    tabs.classList.toggle('hidden', !walkAvailable());
    q(root, '.hello').innerHTML = `Hi ${escapeHtml(store.name)}!` + ((c) => (c ? ` Du bist <span class="me-color" style="background:${c.hex};color:${c.ink}">${symbolHtml(c.index, { onColor: true })}${c.name.toUpperCase()}</span>` : ''))(myColor());
    farb.update();
    q(root, '.count').textContent = `${n} Spieler in der Lobby${st?.botCount ? ` (davon ${st.botCount} Bots)` : ''}${off ? ` · ${off} offline` : ''}`;
    plist.update();
    if (skillBtn) skillBtn.textContent = `Bot-Stärke: ${BOT_SKILL_LABEL[st?.botSkill ?? 'normal']}`;
    invite.update(st?.onlineUrl ?? null);
    q(root, '.q-count').textContent =
      mode === 'drink'
        ? `${st?.customNhieCount ?? 0} eigene Aussagen · ${st?.customQuestionCount ?? 0} eigene Fragen`
        : `${st?.customPostCount ?? 0} eigene Startsätze · ${st?.customQuipCount ?? 0} eigene Sprüche-Fragen · ${st?.customWerwarsCount ?? 0} eigene Wer-war’s-Fragen`;
    arcadeUpdate?.(n);
    partyUpdate?.();
    lbUpdate?.();
    ses.update();
    if (tvBtn) tvBtn.textContent = st?.showBoard ? 'TV: Lobby zeigen' : 'Auf dem TV zeigen';
    if (resetSes) resetSes.disabled = !st?.session.games;
    for (const g of gated) {
      const tooMany = g.max !== undefined && n > g.max;
      g.btn.disabled = n < g.min || tooMany;
      // Kurzer Hinweis, warum ein Spiel ausgegraut ist (z. B. „max. 8 Spieler“)
      if (g.hint) {
        const small = g.btn.querySelector('small.max-hint');
        if (tooMany && !small) g.btn.insertAdjacentHTML('beforeend', `<small class="max-hint"><br/>${g.hint}</small>`);
        else if (!tooMany && small) small.remove();
      }
    }
  };
}

/** Gemerkte Arcade-Sortierung dieses Handys (privater Modus/gesperrter Speicher → Standard) */
function readSort(): string | null {
  try {
    return localStorage.getItem(ARCADE_SORT_KEY);
  } catch {
    return null;
  }
}
function writeSort(v: ArcadeSort) {
  try {
    localStorage.setItem(ARCADE_SORT_KEY, v);
  } catch {
    /* egal – gilt dann nur bis zum Neuladen */
  }
}

/**
 * Arcade-Übersicht als Kacheln (Icon, Titel, „à la …“, Stimmen).
 * VIP: Tippen startet das Spiel. Andere (nur bei „Alle dürfen wählen“): Tippen = Stimme (nochmal = zurückziehen).
 */
function arcadeTiles(menu: HTMLElement, vip: boolean, voteOpen: boolean, gated: { btn: HTMLButtonElement; min: number; max?: number; hint?: string }[], handy = false) {
  let top: HTMLButtonElement | null = null;
  let fav: HTMLButtonElement | null = null;
  if (vip && voteOpen) {
    const row = el(`<div class="bot-row vote-actions"><button class="small">Meiste Stimmen starten</button><button class="small secondary">Zufall aus Stimmen</button></div>`);
    [top, fav] = [...row.querySelectorAll('button')] as HTMLButtonElement[];
    top.addEventListener('click', () => socket.emit('vip:start', { mode: 'top' }));
    fav.addEventListener('click', () => socket.emit('vip:start', { mode: 'favorites' }));
    menu.append(row);
  }
  const tiles: { kind: MiniKind; btn: HTMLButtonElement; votes: HTMLElement; key: string }[] = [];

  // Sortierung: Getestet zuerst (Standard) · A–Z · Kategorien – pro Handy gemerkt
  let sort: ArcadeSort = arcadeSortOf(readSort());
  /** Favoriten dieses Handys (nur der VIP kann sie setzen, gelten in jeder Sortierung ganz oben) */
  let favs = vip ? loadFavorites() : [];
  let builtKey = '';
  let lastN = store.state?.players.filter((p) => p.connected && !p.removed).length ?? 0;
  const tabs = el(`<div class="mode-tabs three arcade-sort"></div>`);
  const tabBtns = ARCADE_SORTS.map((o) => {
    const b = el(`<button class="mode-tab small">${escapeHtml(o.label)}</button>`).firstElementChild as HTMLButtonElement;
    b.addEventListener('click', () => {
      sort = o.id;
      writeSort(sort);
      build();
    });
    q(tabs, '.arcade-sort').append(b);
    return { id: o.id, b };
  });
  const area = el(`<div class="arcade-area"></div>`);
  menu.append(tabs, area);
  const areaEl = q(area, '.arcade-area');

  /** Kacheln (neu) aufbauen – nur wenn sich Sortierung oder die Liste der getesteten Spiele ändert */
  const build = () => {
    const reviewed = store.state?.reviewed ?? [];
    const key = `${sort}:${sort === 'getestet' ? reviewed.join(',') : ''}:${favs.join(',')}`;
    if (key === builtKey) return;
    builtKey = key;
    for (const t of tabBtns) {
      t.b.classList.toggle('active', t.id === sort);
      t.b.classList.toggle('secondary', t.id !== sort);
    }
    // Alte Kacheln aus der Spielerzahl-Sperre (gated) nehmen, bevor die neuen dazukommen
    for (const t of tiles) {
      const i = gated.findIndex((g) => g.btn === t.btn);
      if (i >= 0) gated.splice(i, 1);
    }
    tiles.length = 0;
    areaEl.innerHTML = '';
    const sections = arcadeSections(sort, reviewed, favs, handy ? HANDY_ALL : undefined);
    for (const g of sections) {
      if (sections.length > 1) areaEl.append(el(`<h2>${escapeHtml(g.title)}</h2>`));
      const grid = el(`<div class="arcade-grid"></div>`);
      for (const kind of g.kinds) {
        const info = MINI_INFO[kind];
        const insp = miniInspired(kind);
        const b = el(
          `<button class="secondary arcade-tile"><span class="ic">${info.icon}</span><span class="t">${escapeHtml(info.title)}${info.orientation === 'landscape' ? ' <b class="or-mark" title="Handy quer halten">↔</b>' : ''}${handy && HANDY_TISCH.includes(kind) ? ' <b class="or-mark" title="Nur, wenn ihr am selben Tisch sitzt">🪑</b>' : ''}</span>${insp ? `<small class="insp">${escapeHtml(insp)}</small>` : ''}<span class="votes"></span></button>`,
        ).firstElementChild as HTMLButtonElement;
        b.addEventListener('click', () => (vip ? socket.emit('vip:start', { mode: kind }) : socket.emit('arcade:vote', kind)));
        // Gleich richtig ausgrauen (der Lobby-Updater übernimmt ab dem nächsten Durchlauf, inkl. „max. x Spieler“)
        b.disabled = !fitsPlayers(kind, lastN);
        if (vip) {
          // VIP: ☆ oben links = Favorit an/aus (eigener Knopf neben der Kachel – geht auch, wenn sie ausgegraut ist)
          const wrap = document.createElement('div');
          wrap.className = 'tile-wrap';
          const fav = favs.includes(kind);
          const star = el(`<button class="fav-star${fav ? ' on' : ''}" aria-label="${fav ? 'Favorit entfernen' : 'Als Favorit merken'}">${fav ? '★' : '☆'}</button>`).firstElementChild as HTMLButtonElement;
          star.addEventListener('click', () => {
            favs = toggleFavorite(kind, favs);
            toast(favs.includes(kind) ? `⭐ ${info.title} gemerkt` : `${info.title} ist kein Favorit mehr`);
            build();
          });
          wrap.append(b, star);
          q(grid, '.arcade-grid').append(wrap);
        } else q(grid, '.arcade-grid').append(b);
        gated.push({ btn: b, min: info.minPlayers, max: info.maxPlayers, hint: info.maxPlayers ? `max. ${info.maxPlayers} Spieler` : undefined });
        tiles.push({ kind, btn: b, votes: q(b, '.votes'), key: '' });
      }
      areaEl.append(grid);
    }
    refreshVotes();
  };

  /** Stimmen (Zahl + Avatare) an den Kacheln */
  const refreshVotes = () => {
    const st = store.state;
    const votes = st?.arcadeVote?.votes ?? {};
    const byKind = new Map<MiniKind, string[]>();
    for (const [id, k] of Object.entries(votes)) byKind.set(k, [...(byKind.get(k) ?? []), id]);
    for (const t of tiles) {
      const ids = byKind.get(t.kind) ?? [];
      const key = ids.join(',');
      t.btn.classList.toggle('mine', !!store.playerId && votes[store.playerId] === t.kind);
      t.btn.classList.toggle('voted', ids.length > 0);
      if (key === t.key) continue;
      t.key = key;
      t.votes.innerHTML = '';
      if (!ids.length) continue;
      t.votes.append(el(`<b>${ids.length}</b>`));
      for (const id of ids.slice(0, 6)) {
        const p = st?.players.find((pl) => pl.id === id);
        if (p) t.votes.append(avatarCanvas(1, p.look));
      }
    }
    return byKind;
  };
  build();

  return (n: number) => {
    lastN = n;
    build();
    const byKind = refreshVotes();
    if (top && fav) {
      const fitting = [...byKind].filter(([k]) => fitsPlayers(k, n));
      const best = Math.max(0, ...fitting.map(([, ids]) => ids.length));
      const leaders = fitting.filter(([, ids]) => ids.length === best);
      top.disabled = !fitting.length;
      fav.disabled = !fitting.length;
      top.textContent = !fitting.length
        ? 'Meiste Stimmen starten'
        : leaders.length === 1
          ? `Starten: ${MINI_INFO[leaders[0][0]].icon} ${MINI_INFO[leaders[0][0]].title} (${best})`
          : `Meiste Stimmen (${leaders.length}× ${best}) – Zufall`;
    }
  };
}

/**
 * Turnier „Eigene“: VIP tippt 3–6 Spiele in Reihenfolge an (nochmal tippen = raus), dann „Turnier starten“.
 * Liefert den Updater (Spielerzahl → Kacheln ausgrauen, Startknopf beschriften).
 */
function turnierCustom(menu: HTMLElement, gated: { btn: HTMLButtonElement; min: number; max?: number; hint?: string }[], handy = false) {
  menu.append(el(`<h2>Eigene Playlist</h2><p>Tippe ${TURNIER_CUSTOM.MIN}–${TURNIER_CUSTOM.MAX} Spiele in der Reihenfolge an, in der sie laufen sollen.</p>`));
  const startBtn = el(`<button class="drink-btn"></button>`).firstElementChild as HTMLButtonElement;
  const pick = el(`<p class="tour-pick"></p>`).firstElementChild as HTMLElement;
  menu.append(startBtn, pick);
  const chosen: MiniKind[] = [];
  const tiles: { kind: MiniKind; btn: HTMLButtonElement; num: HTMLElement }[] = [];
  startBtn.addEventListener('click', () => socket.emit('vip:start', { mode: 'turnier', playlist: 'custom', kinds: [...chosen] }));
  const refresh = () => {
    const n = chosen.length;
    startBtn.disabled = n < TURNIER_CUSTOM.MIN || n > TURNIER_CUSTOM.MAX;
    startBtn.textContent = n < TURNIER_CUSTOM.MIN ? `Turnier starten (${n}/${TURNIER_CUSTOM.MIN} gewählt)` : `Turnier starten: ${n} Spiele`;
    pick.innerHTML = chosen.map((k, i) => `${i + 1}. ${MINI_INFO[k].icon} ${escapeHtml(MINI_INFO[k].title)}`).join('<br/>');
    for (const t of tiles) {
      const i = chosen.indexOf(t.kind);
      t.btn.classList.toggle('mine', i >= 0);
      t.num.textContent = i >= 0 ? String(i + 1) : '';
    }
  };
  for (const g of ARCADE_GROUPS) {
    const kinds = g.kinds.filter((k) => TURNIER_KINDS.includes(k) && (!handy || isHandyKind(k)));
    if (!kinds.length) continue;
    menu.append(el(`<h2>${escapeHtml(g.title)}</h2>`));
    const grid = el(`<div class="arcade-grid"></div>`);
    for (const kind of kinds) {
      const info = MINI_INFO[kind];
      const insp = miniInspired(kind);
      const b = el(
        `<button class="secondary arcade-tile"><span class="ic">${info.icon}</span><span class="t">${escapeHtml(info.title)}${info.orientation === 'landscape' ? ' <b class="or-mark" title="Handy quer halten">↔</b>' : ''}</span>${insp ? `<small class="insp">${escapeHtml(insp)}</small>` : ''}<span class="votes"><b class="tour-num"></b></span></button>`,
      ).firstElementChild as HTMLButtonElement;
      b.addEventListener('click', () => {
        const i = chosen.indexOf(kind);
        if (i >= 0) chosen.splice(i, 1);
        else if (chosen.length < TURNIER_CUSTOM.MAX) chosen.push(kind);
        else return toast(`Höchstens ${TURNIER_CUSTOM.MAX} Spiele.`);
        refresh();
      });
      q(grid, '.arcade-grid').append(b);
      gated.push({ btn: b, min: info.minPlayers, max: info.maxPlayers, hint: info.maxPlayers ? `max. ${info.maxPlayers} Spieler` : undefined });
      tiles.push({ kind, btn: b, num: q(b, '.tour-num') });
    }
    menu.append(grid);
  }
  refresh();
  return (n: number) => {
    // Gewählte Spiele, die nicht mehr zur Spielerzahl passen, fliegen raus
    const bad = chosen.filter((k) => !fitsPlayers(k, n));
    if (bad.length) {
      for (const k of bad) chosen.splice(chosen.indexOf(k), 1);
      refresh();
    }
  };
}

/**
 * Ewige Tabelle (alle Abende) – nur mit den Spielern, die gerade in der Runde sind (Platz unter ihnen),
 * dazu die eigenen Punkte pro Spiel. Frischt sich über `update()` auf, ohne den Screen neu zu bauen.
 */
function leaderboardPanel() {
  const root = el(`<div class="panel"><p class="label-left">Ewige Tabelle (alle Abende · wer da ist · Punkte · Siege)</p><div class="lb-body"></div></div>`).firstElementChild as HTMLElement;
  const body = q(root, '.lb-body');
  let key = '';
  const update = () => {
    const here = new Set((store.state?.players ?? []).filter((p) => !p.removed).map((p) => p.name));
    const list = (store.state?.leaderboard ?? []).filter((e) => here.has(e.name));
    const mine = list.find((e) => e.name === store.name);
    const k = JSON.stringify([store.name, list]);
    if (k === key) return;
    key = k;
    const rows = list
      .slice(0, 12)
      .map((e, i) => `<tr class="${e.name === store.name ? 'me' : ''}"><td>${i + 1}.</td><td>${escapeHtml(e.name)}</td><td>${e.points}</td><td>${e.wins}</td></tr>`)
      .join('');
    const per = mine
      ? Object.entries(mine.perGame)
          .sort((a, b) => (b[1]?.points ?? 0) - (a[1]?.points ?? 0))
          .map(([k, g]) => `<tr><td>${MINI_INFO[k as MiniKind] ? `${MINI_INFO[k as MiniKind].icon} ${escapeHtml(MINI_INFO[k as MiniKind].title)}` : escapeHtml(k)}</td><td>${g!.points}</td><td>${g!.plays}x</td></tr>`)
          .join('')
      : '';
    body.innerHTML =
      (rows ? `<table class="lb"><tbody>${rows}</tbody></table>` : '<p>Noch keine Punkte – spielt los!</p>') +
      (mine ? `<p class="label-left">Deine Punkte pro Spiel</p><table class="lb"><tbody>${per}</tbody></table>` : '');
  };
  update();
  return { root, update };
}
