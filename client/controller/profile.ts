/**
 * Handy: Spieler-Profil als Blatt über der Lobby („📇 Mein Profil“ bzw. Tipp auf einen Namen in der Spielerliste).
 * Statistik über alle Abende aus `server/profiles.ts` (Event `profile:get`, nur lesen): Kacheln mit Zahlen und kleinen
 * Balken, Lieblings-/Paradespiel, Top-5, Titel-Sammlung als Abzeichen, Bestleistungen. Liegt außerhalb von #app
 * (eigenes DOM wie das Spieler-Blatt), damit der Lobby-Screen nie neu gebaut werden muss. Zurücksetzen gibt es nur,
 * wenn der Server `canReset` meldet (Seite direkt am Laptop geöffnet) – der VIP darf das nicht.
 */
import type { MiniKind } from '../../shared/types';
import { MINI_INFO } from '../../shared/games';
import { type ProfileGame, type ProfileResponse, type ProfileView, shortDate } from '../../shared/profile';
import { avatarCanvas, el, escapeHtml, me, q, socket, store, toast } from './core';

let sheet: HTMLElement | null = null;
/** Wessen Profil gerade offen ist (Spieler-ID; leer = das eigene) – für „neu laden“ nach dem Zurücksetzen */
let openFor: string | undefined;
/** Antworten auf ältere Anfragen ignorieren (schnell hintereinander zwei Namen angetippt) */
let reqSeq = 0;

const pct = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, Math.round((part / whole) * 100))) : 0);
const bar = (fill: number, cls = '') => `<div class="pf-bar ${cls}"><i style="width:${fill}%"></i></div>`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const gameName = (k: MiniKind) => `${MINI_INFO[k]?.icon ?? '🎮'} ${escapeHtml(MINI_INFO[k]?.title ?? k)}`;

/** „heute“, „gestern“ oder Datum – für erste/letzte Teilnahme */
function when(ms: number) {
  const day = (t: number) => new Date(t).toDateString();
  if (day(ms) === day(Date.now())) return 'heute';
  if (day(ms) === day(Date.now() - 86_400_000)) return 'gestern';
  return `am ${shortDate(ms)}`;
}

function tile(icon: string, value: string, label: string, sub: string, fill: number | null) {
  return `<div class="pf-tile"><span class="pf-ic">${icon}</span><b>${value}</b><span class="pf-lbl">${label}</span>${fill === null ? `<small>${sub}</small>` : `${bar(fill)}<small>${sub}</small>`}</div>`;
}

function gameCard(label: string, g: ProfileGame | null, line: (g: ProfileGame) => string, empty: string) {
  if (!g) return `<div class="pf-card empty"><span class="pf-lbl">${label}</span><small>${empty}</small></div>`;
  const info = MINI_INFO[g.kind];
  return `<div class="pf-card"><span class="pf-lbl">${label}</span><span class="pf-big">${info?.icon ?? '🎮'}</span><b>${escapeHtml(info?.title ?? g.kind)}</b><small>${line(g)}</small></div>`;
}

function bodyHtml(v: ProfileView): string {
  const tiles = [
    tile('🌙', String(v.evenings), v.evenings === 1 ? 'Abend' : 'Abende', `seit ${shortDate(v.first)}`, null),
    tile('🎮', String(v.games), v.games === 1 ? 'Spiel' : 'Spiele', plural(v.kinds, 'Spiel-Art', 'Spiel-Arten'), null),
    tile('🏆', String(v.wins), v.wins === 1 ? 'Sieg' : 'Siege', `von ${v.games}`, pct(v.wins, v.games)),
    tile('📈', v.rate === null ? '–' : `${v.rate}%`, 'Quote', v.rate === null ? 'nur Koop' : 'ohne Koop', v.rate ?? 0),
    tile('🔥', String(v.bestStreak), 'Serie', `jetzt ${v.streak}`, pct(v.streak, v.bestStreak)),
    tile('🎖️', String(v.titleCount), 'Titel', plural(v.titles.length, 'Art', 'Arten'), null),
  ].join('');
  const cards =
    gameCard('Lieblingsspiel', v.favorite, (g) => `${g.plays}× gespielt`, 'noch keins') +
    gameCard('Paradespiel', v.parade, (g) => `${g.rate}% · ${g.wins} von ${g.plays}`, 'ab 3 Spielen');
  const maxPlays = Math.max(1, ...v.top.map((g) => g.plays));
  const top = v.top
    .map(
      (g, i) =>
        `<div class="pf-row"><span class="pf-rank">${i + 1}.</span><div class="pf-gl"><span class="pf-gn">${gameName(g.kind)}</span><div class="pf-bar two"><i style="width:${pct(g.plays, maxPlays)}%"><b style="width:${pct(g.wins, g.plays)}%"></b></i></div></div><span class="pf-num">${g.plays}×<br/><em>${g.wins} 🏆</em></span></div>`,
    )
    .join('');
  const multi = [
    v.party.plays ? `🎲 Party: ${v.party.plays}× · ${v.party.wins}× Champion` : '',
    v.turnier.plays ? `🏆 Turnier: ${v.turnier.plays}× · ${v.turnier.wins}× gewonnen` : '',
  ].filter(Boolean);
  const badges = v.titles
    .map((t) => `<div class="pf-badge" title="${escapeHtml(t.text)}"><span class="pf-big">${t.icon}</span><span>${escapeHtml(t.title)}</span>${t.n > 1 ? `<b>×${t.n}</b>` : ''}</div>`)
    .join('');
  const records = v.records
    .map((r) => `<div class="pf-rec"><span>${gameName(r.kind)}</span><b>${escapeHtml(r.text)}</b><small>${r.rank === 1 ? '🥇 Rekord' : `Platz ${r.rank} von ${r.of}`}</small></div>`)
    .join('');
  return `
    <div class="pf-tiles">${tiles}</div>
    <div class="pf-cards">${cards}</div>
    ${top ? `<p class="label-left">Meistgespielt</p><p class="pf-legend"><i class="pl"></i>gespielt <i class="wn"></i>gewonnen</p><div class="pf-top">${top}</div>` : ''}
    ${multi.length ? `<div class="pf-multi">${multi.map((m) => `<p>${m}</p>`).join('')}</div>` : ''}
    <p class="label-left">Titel-Sammlung</p>
    ${badges ? `<div class="pf-badges">${badges}</div>` : '<p class="pf-none">🎖️ noch keiner</p>'}
    ${records ? `<p class="label-left">Bestleistungen (Balance Board)</p><div class="pf-recs">${records}</div>` : ''}
  `;
}

function ensureSheet(): HTMLElement {
  if (sheet) return sheet;
  sheet = el(`
    <div class="pf-sheet hidden" role="dialog" aria-label="Spieler-Profil">
      <div class="panel pf-panel">
        <div class="pf-head"><div class="pf-av"></div><div class="pf-who"><h2 class="pf-name"></h2><p class="pf-since"></p></div></div>
        <div class="pf-actions hidden"><button class="btn-primary pf-vip hidden">👑 VIP übergeben</button><button class="btn-danger pf-kick hidden">✕ Entfernen</button></div>
        <div class="pf-body"></div>
        <button class="btn-danger small pf-reset hidden">Profil zurücksetzen</button>
        <button class="secondary" data-act="close">Schließen</button>
      </div>
    </div>
  `).firstElementChild as HTMLElement;
  document.body.append(sheet);
  const s = sheet;
  q(s, '[data-act=close]').addEventListener('click', closeProfile);
  // Tipp neben das Blatt schließt es (wie beim Spieler-Blatt)
  s.addEventListener('click', (e) => {
    if (e.target === s) closeProfile();
  });
  // Spiel startet, während das Blatt offen ist → zu, sonst verdeckt es den Controller
  socket.on('state', () => {
    if (!s.classList.contains('hidden') && store.state && store.state.phase !== 'lobby') closeProfile();
  });
  return s;
}

export function closeProfile() {
  sheet?.classList.add('hidden');
  openFor = undefined;
}

/** Profil öffnen: ohne ID das eigene, sonst das eines Spielers aus der Spielerliste (nur lesen) */
export function openProfile(id?: string) {
  const s = ensureSheet();
  openFor = id;
  const seq = ++reqSeq;
  const own = !id || id === store.playerId;
  const p = store.state?.players.find((x) => x.id === (id ?? store.playerId));
  const av = q(s, '.pf-av');
  av.innerHTML = '';
  if (p) av.append(avatarCanvas(3, p.look));
  q(s, '.pf-name').textContent = own ? 'Mein Profil' : (p?.name ?? 'Profil');
  q(s, '.pf-since').textContent = own ? (p?.name ?? store.name) : 'nur ansehen';
  q(s, '.pf-body').innerHTML = '<p>Lade …</p>';
  q(s, '.pf-reset').classList.add('hidden');
  // VIP: Tipp auf einen anderen Menschen in der Spielerliste → VIP an ihn übergeben (Server: „vip:handover“)
  const vipBtn = q<HTMLButtonElement>(s, '.pf-vip');
  const target = !own && p && !p.bot && p.connected && !p.removed ? p : null;
  vipBtn.classList.toggle('hidden', !(me()?.isVip && target));
  // VIP: jeden anderen (auch Bots und Offline) entfernen – früher ein Knopf je Zeile in der Lobby-Liste
  const kickBtn = q<HTMLButtonElement>(s, '.pf-kick');
  const kickable = !own && !!p && !p.removed && !!me()?.isVip;
  kickBtn.classList.toggle('hidden', !kickable);
  q(s, '.pf-actions').classList.toggle('hidden', vipBtn.classList.contains('hidden') && !kickable);
  kickBtn.onclick = () => {
    if (!p || !confirm(`${p.name} entfernen?`)) return;
    socket.emit('vip:kick', p.id, (r: { ok: boolean; error?: string }) => {
      toast(r.ok ? `${p.name} wurde entfernt.` : (r.error ?? 'Hat nicht geklappt.'));
      if (r.ok) closeProfile();
    });
  };
  vipBtn.onclick = () => {
    if (!target || !confirm(`VIP an ${target.name} übergeben?`)) return;
    socket.timeout(4000).emit('vip:handover', target.id, (e: unknown, r?: { ok: boolean; error?: string }) => {
      if (e || !r?.ok) return toast(r?.error ?? 'Hat nicht geklappt.');
      closeProfile();
    });
  };
  s.classList.remove('hidden');
  q(s, '.panel').scrollTop = 0;
  socket.timeout(4000).emit('profile:get', { id }, (err: unknown, r?: ProfileResponse) => {
    if (seq !== reqSeq || s.classList.contains('hidden')) return;
    const body = q(s, '.pf-body');
    if (err || !r) return void (body.innerHTML = '<p>⚠ Keine Antwort – nochmal</p>');
    if (!r.ok) return void (body.innerHTML = `<p>${escapeHtml(r.error)}</p>`);
    const v = r.profile;
    if (r.bot) return void (body.innerHTML = '<p class="pf-none">🤖 Bot – kein Profil</p>');
    if (!v) {
      body.innerHTML = `<p class="pf-none">${own ? '📊 Noch leer – erst spielen!' : `📊 ${escapeHtml(r.name)}: noch leer`}</p>`;
      return;
    }
    if (v.look && !p) av.append(avatarCanvas(3, v.look));
    q(s, '.pf-since').textContent = `${own ? `${v.name} · ` : ''}dabei seit ${shortDate(v.first)} · zuletzt ${when(v.last)}`;
    body.innerHTML = bodyHtml(v);
    const reset = q<HTMLButtonElement>(s, '.pf-reset');
    reset.classList.toggle('hidden', !r.canReset);
    reset.onclick = () => {
      if (!confirm(`Profil von ${v.name} löschen? (Rekorde bleiben)`)) return;
      socket.timeout(4000).emit('host:profileReset', v.name, (e: unknown, res?: { ok: boolean; error?: string }) => {
        if (e || !res?.ok) return toast(res?.error ?? 'Hat nicht geklappt.');
        toast(`Profil von ${v.name} zurückgesetzt.`);
        openProfile(openFor);
      });
    };
  });
}
