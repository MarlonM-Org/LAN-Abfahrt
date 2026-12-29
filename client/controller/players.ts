/**
 * Handy: Spielerliste mit Online/Offline-Status, Spieler entfernen (VIP) und
 * der „Du wurdest entfernt“-Screen. Gegenstück zum Server-Abschnitt
 * „Spieler entfernen & Offline“ in server/room.ts.
 */
import type { KickResponse, PlayerPublic } from '../../shared/types';
import { offlineLabel } from '../../shared/players';
import { activeColorMode } from '../../shared/farbsicht';
import { avatarCanvas, el, escapeHtml, me, myColor, q, socket, store, toast } from './core';
import { openProfile } from './profile';
import { swatchHtml, symbolHtml } from './farbsicht';

/** Wann die letzte Spielerliste (`meta`) ankam – damit „offline seit X min“ ohne neue Liste weiterzählt */
let stateAt = performance.now();
socket.on('meta', () => (stateAt = performance.now()));

/** Sichtbare Spieler (ohne bereits entfernte) */
const visiblePlayers = (): PlayerPublic[] => store.state?.players.filter((p) => !p.removed) ?? [];

const offlineMs = (p: PlayerPublic) => (p.offlineMs ?? 0) + (performance.now() - stateAt);

const statusText = (p: PlayerPublic) => (p.connected ? (p.bot ? 'Bot' : p.onboarding ? '🎓 übt noch' : 'online') : offlineLabel(offlineMs(p)));

function kick(p: PlayerPublic) {
  if (!confirm(`${p.name} entfernen?`)) return;
  socket.emit('vip:kick', p.id, (r: KickResponse) => toast(r.ok ? `${p.name} wurde entfernt.` : (r.error ?? 'Hat nicht geklappt.')));
}

function kickOthers() {
  if (!confirm('Alle anderen entfernen?')) return;
  socket.emit('vip:kickOthers', (r: KickResponse) => toast(r.ok ? `${r.removed ?? 0} Spieler entfernt.` : (r.error ?? 'Hat nicht geklappt.')));
}

/**
 * Eine Zeile pro Spieler; `kickable` entscheidet, wer einen „✕ entfernen“-Knopf bekommt.
 * `profiles`: Tipp auf einen Menschen öffnet sein Profil (nur lesen, controller/profile.ts).
 */
function fillList(list: HTMLElement, players: PlayerPublic[], kickable: (p: PlayerPublic) => boolean, profiles = false) {
  list.innerHTML = '';
  for (const p of players) {
    const tap = profiles && !p.bot;
    const row = el(
      `<div class="pl-row${p.connected ? '' : ' offline'}${tap ? ' pl-tap' : ''}"><div class="pl-av"></div><div class="pl-info"><span class="pl-name"></span><span class="pl-state"></span></div>${tap ? '<span class="pl-go" aria-hidden="true">📇</span>' : ''}</div>`,
    ).firstElementChild as HTMLElement;
    if (tap) {
      row.setAttribute('role', 'button');
      row.setAttribute('aria-label', `Profil von ${p.name}`);
      row.addEventListener('click', (e) => {
        if (!(e.target as Element).closest('button')) openProfile(p.id === store.playerId ? undefined : p.id);
      });
    }
    q(row, '.pl-av').append(avatarCanvas(2, p.look));
    q(row, '.pl-name').innerHTML = `${swatchHtml(p.color)}${escapeHtml(p.name)}${p.isVip ? ' <b class="pl-tag">VIP</b>' : ''}${p.id === store.playerId ? ' <b class="pl-tag">du</b>' : ''}`;
    q(row, '.pl-state').textContent = statusText(p);
    if (kickable(p)) {
      const b = el(`<button class="btn-danger small pl-kick">✕ entfernen</button>`).firstElementChild as HTMLButtonElement;
      b.addEventListener('click', () => kick(p));
      row.append(b);
    }
    list.append(row);
  }
}

const listKey = (players: PlayerPublic[], vip: boolean) =>
  `${vip}|${activeColorMode()}|${players.map((p) => `${p.id}${p.name}${p.connected}${p.isVip}${p.onboarding ? '🎓' : ''}${p.connected ? '' : statusText(p)}`).join('|')}`;

/** Kurzer Status unter der Figur in der Lobby-Leiste */
function chipState(p: PlayerPublic, mine: boolean) {
  if (!p.connected) {
    const m = Math.floor(offlineMs(p) / 60000);
    return `💤 ${m < 1 ? 'eben' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h`}`;
  }
  if (p.bot) return '🤖';
  if (p.onboarding) return '🎓';
  return mine ? 'du' : '';
}

/**
 * Spieler in der Lobby als kompakte Figuren-Leiste statt langer Liste (die Spielwahl rückt nach oben). Tipp auf eine
 * Figur öffnet das Profil-Blatt (profile.ts) – dort hat der VIP „👑 VIP übergeben“ und „✕ Entfernen“; „Alle anderen
 * entfernen“ steht in den ⚙️ Einstellungen. Neu gebaut nur bei echter Änderung (sonst gehen Taps verloren).
 */
export function lobbyPlayerStrip() {
  const root = el(`<div class="pls"><div class="pls-grid" aria-label="Spieler"></div></div>`);
  const grid = q(root, '.pls-grid');
  let key = '';
  const update = () => {
    const vip = !!me()?.isVip;
    const players = visiblePlayers();
    const k = listKey(players, vip);
    if (k === key) return;
    key = k;
    grid.innerHTML = '';
    for (const p of players) {
      const mine = p.id === store.playerId;
      const b = el(
        `<button class="pls-chip${p.connected ? '' : ' off'}${mine ? ' me' : ''}${p.bot ? ' bot' : ''}"><span class="pls-av"></span><span class="pls-name"></span><small class="pls-st"></small>${p.isVip ? '<i class="pls-crown" aria-label="VIP">👑</i>' : ''}</button>`,
      ).firstElementChild as HTMLButtonElement;
      b.setAttribute('aria-label', `${p.name}${p.isVip ? ' (VIP)' : ''}${mine ? ' (du)' : ''}`);
      q(b, '.pls-av').append(avatarCanvas(2, p.look));
      q(b, '.pls-name').innerHTML = `${swatchHtml(p.color)}${escapeHtml(p.name)}`;
      // Eigene Figur: Farbe des Abends als Marke („ROT“) statt „du“ – früher ein eigener Chip neben der großen Figur
      const c = mine && p.connected ? myColor() : null;
      if (c) q(b, '.pls-st').innerHTML = `<span class="me-color" style="background:${c.hex};color:${c.ink}">${symbolHtml(c.index, { onColor: true })}${c.name.toUpperCase()}</span>`;
      else q(b, '.pls-st').textContent = chipState(p, mine);
      b.addEventListener('click', () => openProfile(mine ? undefined : p.id));
      grid.append(b);
    }
  };
  update();
  return { root, update };
}

/** VIP in den ⚙️ Einstellungen: alle anderen auf einmal entfernen */
export function kickOthersButton() {
  const b = el(`<button class="btn-danger small">Alle anderen entfernen</button>`).firstElementChild as HTMLButtonElement;
  b.addEventListener('click', kickOthers);
  return b;
}

/** „👋 Entfernt“ + „Neu beitreten“ (kein Bann – einsteigen geht jederzeit) */
export function buildKicked(onRejoin: () => void) {
  const root = el(`
    <div class="center ico-msg">
      <div class="ico-big">👋</div>
      <h2>Entfernt</h2>
      <button class="btn-primary" data-act="rejoin">Neu beitreten</button>
    </div>
  `);
  q(root, '[data-act=rejoin]').addEventListener('click', onRejoin);
  document.getElementById('app')!.append(root);
  return null;
}

// ---------------------------------------------------------------- VIP während des Spiels

/**
 * Während eines Spiels: kleiner Knopf „n offline“ für den VIP, sobald jemand offline ist.
 * Liegt außerhalb von #app (eigenes DOM), damit Screen-Wechsel ihn nicht stören. Er sitzt oben rechts
 * direkt links neben „Abbrechen“ (gleiche Bedingung: VIP, nicht Lobby) – `html.pl-on` reserviert dafür
 * Platz in der Kopfzeile, damit er nichts verdeckt.
 */
export function initVipPlayersButton() {
  const btn = el(`<button class="pl-fab hidden"></button>`).firstElementChild as HTMLButtonElement;
  const sheet = el(`
    <div class="pl-sheet hidden">
      <div class="panel">
        <h2>Spieler</h2>
        <div class="pl-list"></div>
        <button class="secondary small" data-act="close">Schließen</button>
      </div>
    </div>
  `).firstElementChild as HTMLElement;
  document.body.append(btn, sheet);
  const list = q(sheet, '.pl-list');
  let open = false;
  let key = '';
  btn.addEventListener('click', () => ((open = true), (key = ''), update()));
  q(sheet, '[data-act=close]').addEventListener('click', () => ((open = false), update()));
  // Tipp neben das Blatt schließt es (wie beim VIP-Menü)
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) ((open = false), update());
  });

  const update = () => {
    const s = store.state;
    const vip = !!me()?.isVip;
    const inGame = !!s && s.phase !== 'lobby' && store.joined && vip && !store.editing;
    const players = visiblePlayers();
    const offline = players.filter((p) => !p.connected);
    const show = inGame && offline.length > 0;
    btn.classList.toggle('hidden', !show);
    document.documentElement.classList.toggle('pl-on', show);
    btn.textContent = `${offline.length} offline`;
    btn.setAttribute('aria-label', `Spieler verwalten – ${offline.length} offline`);
    if (!inGame || (!offline.length && open)) open = false;
    sheet.classList.toggle('hidden', !open);
    if (!open) return;
    const k = listKey(players, vip);
    if (k === key) return;
    key = k;
    // Offline zuerst – um die geht es hier; „Schließen“ bleibt unten angeheftet (style.css)
    const sorted = [...players].sort((a, b) => Number(a.connected) - Number(b.connected));
    fillList(list, sorted, (p) => !p.connected && p.id !== store.playerId);
  };
  socket.on('meta', update);
  setInterval(update, 1000);
}
