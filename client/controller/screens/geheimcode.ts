import type { Team } from '../../../shared/types';
import { TEAM_INFO } from '../../../shared/flunky';
import { GEHEIM, type GcColor, type GcPrivate, type GcState, gcMajority, gcMaxGuesses, gcOther } from '../../../shared/geheimcode';
import { type Screen, app, colorOfId, el, escapeHtml, nameOf, q, send, store } from '../core';
import { haptic } from '../haptic';

/**
 * Geheimcode am Handy (hochkant):
 *   Melden – „ICH FUNKE!“ (wer zuerst tippt, funkt fürs Team; „Doch nicht“ gibt den Platz frei)
 *   Funker – geheimer Lageplan (Kartenfarben, verdeckbar), Hinweis: EIN Wort + Zahl, FUNKEN!; beim Raten sieht er die
 *            Stimmen seines Teams live auf dem Plan
 *   Team   – Raster zum Antippen (Stimme), Stimmen der Kollegen als Farbpunkte, bei Mehrheit AUFDECKEN!, nach der ersten
 *            Karte „Fertig“; im Zug der Gegner dasselbe Raster zum Zuschauen
 *   Ende   – ganzer Lageplan und Funkprotokoll
 */

const gc = () => (store.state?.mini?.kind === 'geheimcode' ? store.state.mini.state : null);
const priv = (): GcPrivate | null => (store.priv?.kind === 'geheimcode' ? store.priv.state : null);
const up = (s: string) => s.toLocaleUpperCase('de-DE');

export function pickGeheimcode(st: GcState): Screen {
  injectCss();
  const id = store.playerId!;
  const inGame = st.teams.A.includes(id) || st.teams.B.includes(id);
  if (!inGame) return ['gc-spectate', () => buildBoard('spectate')];
  if (st.sub === 'over') return ['gc-over', buildOver];
  if (st.sub === 'pick') return ['gc-pick', buildPick];
  const p = priv();
  if (!p) return ['gc-wait', () => (app.append(el(`<div class="center"><h2>Moment …</h2></div>`)), null)];
  if (p.role === 'funker') return [`gc-funker-${p.team}`, () => buildBoard('funker')];
  if (p.role === 'ex') return ['gc-ex', () => buildBoard('ex')];
  return ['gc-team', () => buildBoard('team')];
}

const myTeam = (st: GcState): Team => (st.teams.A.includes(store.playerId!) ? 'A' : 'B');
/** Rater des Teams (ohne Funker und Ex-Funker) */
const guessersOf = (st: GcState, t: Team) => st.teams[t].filter((id) => id !== st.funker[t] && !st.ex.includes(id));
const connected = (id: string) => !!store.state?.players.find((p) => p.id === id)?.connected;

// ---------------------------------------------------------------- Bausteine

/** Kopf: Stand beider Teams (offene Agenten), Team am Zug hervorgehoben */
function head() {
  const root = el(`<div class="gc-head"><span class="gc-sc gc-A"></span><span class="gc-mid"></span><span class="gc-sc gc-B"></span></div>`);
  const box = q(root, '.gc-head');
  return {
    root,
    update(st: GcState) {
      for (const t of ['A', 'B'] as Team[]) {
        const s = q(box, `.gc-${t}`);
        s.textContent = `${TEAM_INFO[t].dot} ${st.total[t] - st.found[t]} offen`;
        s.classList.toggle('turn', st.turn === t && st.sub !== 'over' && st.sub !== 'pick');
      }
      q(box, '.gc-mid').textContent = st.sub === 'over' ? 'Ende' : `Zug ${st.turnNo}`;
    },
  };
}

/** Hinweis groß („PFERD · 2“) mit Funker und Versuch */
function clueBox() {
  const root = el(`<div class="gc-clue"><b></b><small></small></div>`);
  const box = q(root, '.gc-clue');
  return {
    root,
    update(st: GcState, mine: Team) {
      const b = q(box, 'b');
      const sm = q(box, 'small');
      box.className = `gc-clue t-${st.turn}`;
      const us = st.turn === mine;
      const fn = nameOf(st.funker[st.turn]);
      if (st.sub === 'clue' || !st.clue) {
        b.textContent = us ? 'Funkspruch kommt …' : `${TEAM_INFO[st.turn].name} funkt …`;
        sm.textContent = `${fn} überlegt sich EIN Wort + eine Zahl`;
        box.classList.add('waiting');
        return;
      }
      box.classList.remove('waiting');
      b.textContent = `„${up(st.clue.word)}“ · ${st.clue.n}`;
      const max = gcMaxGuesses(st.clue.n);
      sm.textContent = `${fn} funkt · ${TEAM_INFO[st.turn].short} deckt Karte ${Math.min(max, st.guesses + (st.sub === 'flip' ? 0 : 1))} von ${max} auf`;
    },
  };
}

/** Schriftgröße nach Wortlänge – 11 Zeichen passen noch in eine Karte (4 Spalten) */
const fontFor = (w: string) => (w.length <= 6 ? 10 : w.length <= 8 ? 8 : w.length <= 10 ? 7 : 6);

interface Grid {
  root: HTMLElement;
  cards: HTMLButtonElement[];
  update(st: GcState, opts: { key: GcColor[] | null; masked?: boolean; votes: boolean; tap: boolean; mine?: number }): void;
}

function grid(st: GcState, onTap: ((i: number) => void) | null): Grid {
  const root = el(`<div class="gc-grid"></div>`);
  const box = q(root, '.gc-grid');
  const cards = st.words.map((w, i) => {
    const b = document.createElement('button');
    b.className = 'gc-card';
    b.dataset.i = String(i);
    b.innerHTML = `<span class="w" style="font-size:${fontFor(w)}px">${escapeHtml(up(w))}</span><span class="dots"></span>`;
    if (onTap) b.addEventListener('click', () => onTap(i));
    box.append(b);
    return b;
  });
  return {
    root,
    cards,
    update(s, o) {
      const byCard = new Map<number, string[]>();
      if (o.votes && s.sub === 'guess') for (const [id, v] of Object.entries(s.votes)) if (v >= 0) byCard.set(v, [...(byCard.get(v) ?? []), id]);
      cards.forEach((b, i) => {
        const open = s.open[i];
        const k = o.key?.[i] ?? null;
        const cls = ['gc-card'];
        if (open) cls.push(`o-${open}`);
        else if (k && !o.masked) cls.push(`k-${k}`);
        if (o.key && open) cls.push('done');
        if (s.sub === 'over' && s.key && !open) cls.push(`o-${s.key[i]}`, 'late');
        if (o.mine === i) cls.push('mine');
        if (s.sub === 'guess' && s.ready === i) cls.push('ready');
        if (o.tap && !open) cls.push('tap');
        b.className = cls.join(' ');
        b.disabled = !o.tap || !!open;
        const dots = q(b, '.dots');
        const ids = byCard.get(i) ?? [];
        const want = ids.map((id) => colorOfId(id).hex).join(',');
        if (dots.dataset.v !== want) {
          dots.dataset.v = want;
          dots.innerHTML = ids.map((id) => `<i style="background:${colorOfId(id).hex}"></i>`).join('');
        }
      });
    },
  };
}

// ---------------------------------------------------------------- Funker melden

function buildPick() {
  const st = gc()!;
  const team = myTeam(st);
  const root = el(`
    <div class="gc">
      <div class="team-badge team-${team}">${escapeHtml(TEAM_INFO[team].name)}</div>
      <h2>Wer funkt für euch?</h2>
      <p>Der <b>Funker</b> sieht den geheimen Lageplan und gibt Hinweise: EIN Wort + eine Zahl. Selbst raten darf er nicht.</p>
      <button class="btn-primary gc-volunteer">📡 ICH FUNKE!</button>
      <p class="gc-pickstate"></p>
      <div class="gc-members"></div>
      <p class="gc-other"></p>
    </div>
  `);
  const box = q(root, '.gc');
  const btn = q<HTMLButtonElement>(box, '.gc-volunteer');
  btn.addEventListener('click', () => {
    const s = gc();
    if (!s) return;
    const me = s.funker[team] === store.playerId;
    send('funk', { on: !me });
    haptic(me ? 'tap' : 'hit');
  });
  app.append(root);
  return () => {
    const s = gc();
    if (!s || s.sub !== 'pick') return;
    const f = s.funker[team];
    const me = f === store.playerId;
    btn.textContent = me ? '↩ Doch nicht' : '📡 ICH FUNKE!';
    btn.className = me ? 'secondary gc-volunteer' : 'btn-primary gc-volunteer';
    btn.disabled = !!f && !me;
    q(box, '.gc-pickstate').innerHTML = f ? (me ? '<b class="gc-ok">Du funkst!</b> Gleich siehst du den Lageplan.' : `<b class="gc-ok">${escapeHtml(nameOf(f))}</b> funkt für euch – du rätst mit.`) : 'Noch niemand – wer traut sich?';
    q(box, '.gc-members').innerHTML = s.teams[team].map((id) => `<span class="${id === f ? 'f' : ''}" style="border-color:${colorOfId(id).hex}">${id === f ? '📡 ' : ''}${escapeHtml(nameOf(id))}</span>`).join('');
    const o = gcOther(team);
    q(box, '.gc-other').textContent = `${TEAM_INFO[o].name}: ${s.funker[o] ? `${nameOf(s.funker[o])} funkt` : 'sucht noch einen Funker'}`;
  };
}

// ---------------------------------------------------------------- Brett (Funker, Ex-Funker, Team, Zuschauer)

type Mode = 'funker' | 'ex' | 'team' | 'spectate';

function buildBoard(mode: Mode) {
  const st = gc()!;
  const me = store.playerId!;
  const team = mode === 'spectate' ? st.turn : myTeam(st);
  const h = head();
  const cb = clueBox();
  let masked = false;
  /** Eigene Stimme sofort zeigen (bis der Server antwortet) */
  let pending: { idx: number | null; at: number } | null = null;

  const tapCard = (i: number) => {
    const s = gc();
    if (!s || mode !== 'team' || s.sub !== 'guess' || s.turn !== team || s.open[i]) return;
    const cur = pending && performance.now() - pending.at < 1500 ? pending.idx : (s.votes[me] ?? null);
    pending = { idx: cur === i ? null : i, at: performance.now() };
    send('vote', { idx: i });
    haptic('tap');
    update();
  };

  const role =
    mode === 'funker'
      ? `<div class="team-badge team-${team}">📡 Du funkst für ${escapeHtml(TEAM_INFO[team].name)}</div>`
      : mode === 'ex'
        ? `<div class="team-badge team-${team}">${escapeHtml(TEAM_INFO[team].name)} · Ex-Funker (du kennst den Plan)</div>`
        : mode === 'team'
          ? `<div class="team-badge team-${team}">${escapeHtml(TEAM_INFO[team].name)} · Funker: ${escapeHtml(nameOf(st.funker[team]))}</div>`
          : `<div class="gc-spec">Du schaust zu</div>`;
  const root = el(`
    <div class="gc">
      ${role}
      <div class="gc-headslot"></div>
      <div class="gc-clueslot"></div>
      <p class="gc-status"></p>
      <div class="gc-gridslot"></div>
      <div class="gc-legend hidden">
        <span class="l-A">${TEAM_INFO.A.dot} Gelb</span><span class="l-B">${TEAM_INFO.B.dot} Blau</span><span class="l-n">Passant</span><span class="l-x">💀 ALARM</span>
      </div>
      <div class="gc-form hidden">
        <input type="text" class="gc-word" maxlength="${GEHEIM.MAX_CLUE}" placeholder="EIN Wort …" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="send" />
        <div class="gc-num">
          <button class="secondary gc-minus">−</button>
          <span class="gc-n">2</span>
          <button class="secondary gc-plus">+</button>
          <button class="btn-primary gc-send">📡 FUNKEN!</button>
        </div>
        <p class="gc-reject"></p>
      </div>
      <div class="gc-actions hidden">
        <button class="btn-primary gc-confirm hidden"></button>
        <button class="secondary gc-pass hidden">✋ Fertig – Zug beenden</button>
      </div>
      <button class="secondary small gc-mask hidden">🙈 Plan verdecken</button>
    </div>
  `);
  const box = q(root, '.gc');
  q(box, '.gc-headslot').append(h.root);
  q(box, '.gc-clueslot').append(cb.root);
  const gr = grid(st, mode === 'team' ? tapCard : null);
  q(box, '.gc-gridslot').append(gr.root);

  // Funker: Hinweis-Formular
  const form = q(box, '.gc-form');
  const input = q<HTMLInputElement>(box, '.gc-word');
  let n = 2;
  let lastReject = priv()?.reject?.seq ?? 0;
  const paintN = () => (q(box, '.gc-n').textContent = String(n));
  q(box, '.gc-minus').addEventListener('click', () => ((n = Math.max(1, n - 1)), paintN(), haptic('tick')));
  q(box, '.gc-plus').addEventListener('click', () => ((n = Math.min(GEHEIM.MAX_NUM, n + 1)), paintN(), haptic('tick')));
  const fire = () => {
    const w = input.value.trim();
    if (!w) {
      q(box, '.gc-reject').textContent = 'Erst ein Wort eintippen!';
      haptic('bad');
      return;
    }
    send('clue', { word: w, n });
    haptic('hit');
  };
  q(box, '.gc-send').addEventListener('click', fire);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      fire();
    }
  });
  const maskBtn = q<HTMLButtonElement>(box, '.gc-mask');
  maskBtn.addEventListener('click', () => {
    masked = !masked;
    maskBtn.textContent = masked ? '👁 Plan zeigen' : '🙈 Plan verdecken';
    update();
  });

  // Team: Aufdecken / Fertig
  const confirmBtn = q<HTMLButtonElement>(box, '.gc-confirm');
  confirmBtn.addEventListener('click', () => {
    const s = gc();
    if (!s || s.ready === null) return;
    send('confirm', { idx: s.ready });
    haptic('hit');
  });
  const passBtn = q<HTMLButtonElement>(box, '.gc-pass');
  passBtn.addEventListener('click', () => {
    send('vote', { idx: -1 });
    pending = null;
    haptic('tap');
  });

  let lastFlip = st.last?.seq ?? 0;
  let clueTurn = -1;
  const update = () => {
    const s = gc();
    if (!s) return;
    const p = priv();
    const key = mode === 'funker' || mode === 'ex' ? (p?.key ?? null) : null;
    const ours = s.turn === team;
    const guessing = s.sub === 'guess' && ours;
    h.update(s);
    cb.update(s, team);
    if (pending && (performance.now() - pending.at > 1500 || s.votes[me] === (pending.idx ?? undefined))) pending = null;
    const myVote = pending ? (pending.idx ?? undefined) : s.votes[me];
    gr.update(s, { key, masked, votes: true, tap: mode === 'team' && guessing, mine: mode === 'team' ? myVote : undefined });
    q(box, '.gc-legend').classList.toggle('hidden', !key || masked);
    maskBtn.classList.toggle('hidden', !key);

    // Aufdeck-Rückmeldung am Handy
    if (s.last && s.last.seq > lastFlip) {
      lastFlip = s.last.seq;
      const good = s.last.c === team;
      haptic(s.last.c === 'x' ? (s.last.team === team ? 'bad' : 'win') : good ? 'win' : s.last.team === team ? 'bad' : 'tap');
    }

    // Status-Zeile
    const status = q(box, '.gc-status');
    const live = guessersOf(s, s.turn).filter(connected);
    const need = gcMajority(Math.max(1, live.length));
    const opp = TEAM_INFO[gcOther(team)].name;
    let txt = '';
    if (mode === 'funker') {
      if (s.sub === 'clue' && ours) txt = `EIN Wort, das zu möglichst vielen ${team === 'A' ? 'gelben' : 'blauen'} Karten passt – plus die Anzahl. Bloß weg vom ALARM!`;
      else if (s.sub === 'clue') txt = `${opp} überlegt – schau dir schon mal den Plan an.`;
      else if (guessing) txt = 'Dein Team rät – Pokerface! Punkte = ihre Stimmen.';
      else if (s.sub === 'flip') txt = 'Karte wird aufgedeckt …';
      else txt = `${opp} rät gerade.`;
    } else if (mode === 'ex') txt = 'Du hast den Plan gesehen und rätst nicht mehr mit – nichts verraten!';
    else if (mode === 'spectate') txt = `${TEAM_INFO[s.turn].name} ist dran.`;
    else if (s.sub === 'clue') txt = ours ? `${nameOf(s.funker[team])} überlegt – gleich geht's los!` : `${opp} ist dran – ihr seid gleich wieder dran.`;
    else if (s.sub === 'flip') txt = 'Aufgedeckt …';
    else if (!ours) txt = `${opp} rät – zuschauen und Daumen drücken.`;
    else if (myVote === undefined) txt = `Tippt eine Karte an! Bei ${need} ${need === 1 ? 'Stimme' : 'Stimmen'} kann aufgedeckt werden.`;
    else if (s.ready === null) txt = `Deine Stimme steht. Noch keine Mehrheit (${need} nötig) – besprecht euch!`;
    else txt = '';
    status.textContent = txt;

    // Funker-Formular
    const formOn = mode === 'funker' && s.sub === 'clue' && ours;
    form.classList.toggle('hidden', !formOn);
    if (formOn && clueTurn !== s.turnNo) {
      clueTurn = s.turnNo;
      input.value = '';
      q(box, '.gc-reject').textContent = '';
    }
    const rj = p?.reject;
    if (rj && rj.seq !== lastReject) {
      lastReject = rj.seq;
      q(box, '.gc-reject').textContent = rj.text;
      haptic('bad');
    }

    // Team: Aufdecken / Fertig
    const actions = q(box, '.gc-actions');
    actions.classList.toggle('hidden', !(mode === 'team' && guessing));
    const canConfirm = mode === 'team' && guessing && s.ready !== null && s.votes[me] === s.ready;
    confirmBtn.classList.toggle('hidden', !canConfirm);
    if (canConfirm) {
      const r = s.ready!;
      confirmBtn.textContent = r === -1 ? '✋ ZUG BEENDEN' : `„${up(s.words[r])}“ AUFDECKEN!`;
      confirmBtn.className = `btn-primary gc-confirm${r === -1 ? ' pass' : ''}`;
    }
    const passVotes = Object.values(s.votes).filter((v) => v === -1).length;
    passBtn.classList.toggle('hidden', !(mode === 'team' && guessing && s.guesses >= 1));
    passBtn.classList.toggle('picked', s.votes[me] === -1);
    passBtn.textContent = s.votes[me] === -1 ? `✋ Fertig gewählt (${passVotes}/${need}) – nochmal = zurück` : `✋ Fertig – Zug beenden${passVotes ? ` (${passVotes}/${need})` : ''}`;
  };
  app.append(root);
  update();
  return update;
}

// ---------------------------------------------------------------- Ende

function buildOver() {
  const st = gc()!;
  const team = myTeam(st);
  const win = st.winner === team;
  const h = head();
  const gr = grid(st, null);
  const log = st.log
    .map((c) => `<li class="t-${c.team}"><b>${TEAM_INFO[c.team].dot} „${escapeHtml(up(c.word))}“ · ${c.n}</b> → ${c.hits} ${c.hits === 1 ? 'Treffer' : 'Treffer'}</li>`)
    .join('');
  const root = el(`
    <div class="gc center">
      <h1>${win ? 'GEWONNEN!' : 'VERLOREN …'}</h1>
      <h2>${st.why === 'alarm' ? `${escapeHtml(TEAM_INFO[gcOther(st.winner ?? 'A')].name)} hat den ALARM ausgelöst` : `${escapeHtml(TEAM_INFO[st.winner ?? 'A'].name)} hat alle Agenten gefunden`}</h2>
      <div class="gc-headslot"></div>
      <div class="gc-gridslot"></div>
      <p>Durchsichtig = nicht aufgedeckt</p>
      <ul class="gc-log">${log || '<li>Kein Funkspruch</li>'}</ul>
    </div>
  `);
  const box = q(root, '.gc');
  q(box, '.gc-headslot').append(h.root);
  q(box, '.gc-gridslot').append(gr.root);
  h.update(st);
  gr.update(st, { key: null, votes: false, tap: false });
  haptic(win ? 'win' : 'bad');
  app.append(root);
  return null;
}

// ---------------------------------------------------------------- Stil (eigenes <style>, style.css bleibt unberührt)

let cssDone = false;
function injectCss() {
  if (cssDone) return;
  cssDone = true;
  const css = document.createElement('style');
  css.textContent = CSS;
  document.head.append(css);
}

const CSS = `
.gc { display: flex; flex-direction: column; gap: 8px; user-select: none; -webkit-user-select: none; }
.gc .team-badge { padding: 5px 4px; font-size: 9px; line-height: 1.5; }
.gc-spec { text-align: center; font-size: 9px; color: var(--ink-soft); }
.gc-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-size: 9px; }
.gc-sc { padding: 3px 6px; border: 2px solid var(--outline); color: var(--ink); opacity: .8; }
.gc-sc.gc-A { background: var(--sun); }
.gc-sc.gc-B { background: #7fbcf0; }
.gc-sc.turn { opacity: 1; box-shadow: 0 0 0 2px #fff6dc, 0 0 0 4px var(--outline); }
.gc-mid { color: var(--ink-soft); font-size: 8px; }
.gc-clue { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 8px 6px; background: #f1e8d0; border: 3px solid var(--outline);
  box-shadow: inset 4px 0 0 var(--wood-dark), inset -4px 0 0 var(--wood-dark); text-align: center; }
.gc-clue.t-A { box-shadow: inset 5px 0 0 var(--sun), inset -5px 0 0 var(--sun); }
.gc-clue.t-B { box-shadow: inset 5px 0 0 #3fa7e0, inset -5px 0 0 #3fa7e0; }
.gc-clue b { font-weight: normal; font-size: 14px; color: var(--ink); line-height: 1.4; word-break: break-word; }
.gc-clue.waiting b { font-size: 10px; color: var(--ink-soft); animation: gc-blink 1.2s infinite; }
.gc-clue small { font-size: 7px; color: var(--ink-soft); line-height: 1.6; }
.gc-status { font-size: 8px; line-height: 1.7; min-height: 1.7em; }
.gc-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; margin: 0 -6px; }
.gc-card { position: relative; min-height: 46px; padding: 4px 2px 8px; display: flex; align-items: center; justify-content: center;
  background: #efe5c8; color: #2d1b12; text-shadow: none; border: 2px solid var(--outline);
  box-shadow: inset 0 5px 0 #efe5c8, inset 0 6px 0 #d0605a, 0 2px 0 rgba(0,0,0,.35); overflow: hidden; }
.gc-card .w { line-height: 1.2; word-break: break-all; }
.gc-card:disabled { opacity: 1; filter: none; }
.gc-card.tap:active { transform: translateY(2px); }
.gc-card .dots { position: absolute; left: 2px; right: 2px; bottom: 2px; display: flex; gap: 2px; justify-content: center; }
.gc-card .dots i { width: 7px; height: 7px; border: 1px solid #14100c; }
.gc-card.k-A { background: #f4c542; box-shadow: none; }
.gc-card.k-B { background: #3fa7e0; color: #fff6dc; box-shadow: none; }
.gc-card.k-n { background: #d6ccb4; box-shadow: none; }
.gc-card.k-x { background: #1c1410; color: #ff7a6a; border-color: #e04a3f; box-shadow: inset 0 0 0 2px #e04a3f; }
.gc-card.o-A { background: #f4c542; box-shadow: inset 0 0 0 3px #b38515; }
.gc-card.o-B { background: #3fa7e0; color: #fff6dc; box-shadow: inset 0 0 0 3px #1d5f86; }
.gc-card.o-n { background: #b8ad95; color: #4a4236; box-shadow: inset 0 0 0 3px #7d725e; }
.gc-card.o-x { background: #c9302a; color: #fff6dc; box-shadow: inset 0 0 0 3px #1a1a1a; }
.gc-card[class*=' o-']::after { content: '✓'; position: absolute; right: 3px; top: 1px; font-size: 7px; opacity: .8; }
.gc-card.o-x::after { content: '!'; }
.gc-card.late::after { content: none; }
.gc-card.done { opacity: .45; }
.gc-card.done .w { text-decoration: line-through; }
.gc-card.late { opacity: .55; border-style: dashed; }
.gc-card.mine { outline: 3px solid var(--red); outline-offset: -1px; }
.gc-card.ready { animation: gc-pulse .7s infinite alternate; }
@keyframes gc-pulse { from { box-shadow: 0 0 0 2px #fff6dc, 0 0 0 4px var(--red); } to { box-shadow: 0 0 0 4px #fff6dc, 0 0 0 7px var(--red); } }
@keyframes gc-blink { 50% { opacity: .45; } }
.gc-legend { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; font-size: 7px; }
.gc-legend span { padding: 2px 4px; border: 2px solid var(--outline); }
.gc-legend .l-A { background: #f4c542; } .gc-legend .l-B { background: #3fa7e0; color: #fff6dc; } .gc-legend .l-n { background: #d6ccb4; } .gc-legend .l-x { background: #1c1410; color: #ff7a6a; }
.gc-form { display: flex; flex-direction: column; gap: 8px; }
.gc-word { text-transform: uppercase; text-align: center; }
.gc-num { display: grid; grid-template-columns: 44px 36px 44px 1fr; gap: 6px; align-items: center; }
.gc-num button { padding: 12px 4px; }
.gc-n { text-align: center; font-size: 18px; color: var(--red); }
.gc-send { font-size: 11px; }
.gc-reject { color: var(--red); font-size: 8px; line-height: 1.6; min-height: 1.6em; }
.gc-actions { display: flex; flex-direction: column; gap: 8px; }
.gc-confirm { font-size: 12px; padding: 16px 8px; animation: gc-glow 1s infinite alternate; }
@keyframes gc-glow { to { filter: brightness(1.15); } }
.gc-pass { font-size: 9px; }
.gc-pass.picked { background: #cde7b0; }
.gc-volunteer { font-size: 14px; padding: 18px 10px; }
.gc-volunteer.secondary { font-size: 11px; }
.gc-ok { color: var(--green); font-weight: normal; }
.gc-members { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; font-size: 9px; }
.gc-members span { padding: 3px 6px; border: 3px solid; background: var(--paper-light); }
.gc-members span.f { background: #f9d9a8; }
.gc-other { font-size: 8px; }
.gc-log { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; font-size: 8px; text-align: left; }
.gc-log li { padding: 3px 6px; border-left: 5px solid var(--wood-dark); background: var(--paper-light); }
.gc-log li.t-A { border-color: var(--sun); } .gc-log li.t-B { border-color: #3fa7e0; }
.gc-log b { font-weight: normal; color: var(--ink); }
.gc-mask { align-self: center; font-size: 8px; }
`;
