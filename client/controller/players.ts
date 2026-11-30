/**
 * Handy: Spielerliste mit Online/Offline-Status, Spieler entfernen (VIP) und
 * der „Du wurdest entfernt“-Screen. Gegenstück zum Server-Abschnitt
 * „Spieler entfernen & Offline“ in server/room.ts.
 */
import type { KickResponse, PlayerPublic } from '../../shared/types';
import { offlineLabel } from '../../shared/players';
import { activeColorMode } from '../../shared/farbsicht';
import { avatarCanvas, el, escapeHtml, me, q, socket, store, toast } from './core';
import { openProfile } from './profile';
import { swatchHtml } from './farbsicht';

/** Wann die letzte Spielerliste (`meta`) ankam – damit „offline seit X min“ ohne neue Liste weiterzählt */
let stateAt = performance.now();
socket.on('meta', () => (stateAt = performance.now()));

/** Sichtbare Spieler (ohne bereits entfernte) */
const visiblePlayers = (): PlayerPublic[] => store.state?.players.filter((p) => !p.removed) ?? [];

const offlineMs = (p: PlayerPublic) => (p.offlineMs ?? 0) + (performance.now() - stateAt);

const statusText = (p: PlayerPublic) => (p.connected ? (p.bot ? 'Bot' : p.onboarding ? '🎓 übt noch' : 'online') : offlineLabel(offlineMs(p)));

function kick(p: PlayerPublic) {
  if (!confirm(`${p.name} wirklich aus der Runde entfernen?`)) return;
  socket.emit('vip:kick', p.id, (r: KickResponse) => toast(r.ok ? `${p.name} wurde entfernt.` : (r.error ?? 'Hat nicht geklappt.')));
}

function kickOthers() {
  if (!confirm('Wirklich alle anderen Spieler entfernen? Du bleibst als VIP in der Lobby.')) return;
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

/**
 * Spielerliste für die Lobby. Gibt Element + Updater zurück; die Liste wird nur neu gebaut,
 * wenn sich wirklich etwas ändert (sonst gehen Taps verloren).
 */
export function lobbyPlayerList() {
  const root = el(`
    <div class="panel pl-panel">
      <div class="pl-head"><p class="label-left">Spieler</p><button class="secondary small pl-me">📇 Mein Profil</button></div>
      <div class="pl-list"></div>
      <button class="btn-danger small pl-all hidden">Alle anderen entfernen</button>
    </div>
  `);
  const list = q(root, '.pl-list');
  const all = q<HTMLButtonElement>(root, '.pl-all');
  all.addEventListener('click', kickOthers);
  q(root, '.pl-me').addEventListener('click', () => openProfile());
  let key = '';
  const update = () => {
    const vip = !!me()?.isVip;
    const players = visiblePlayers();
    const k = listKey(players, vip);
    if (k === key) return;
    key = k;
    fillList(list, players, (p) => vip && p.id !== store.playerId, true);
    all.classList.toggle('hidden', !vip || players.length < 2);
  };
  update();
  return { root, update };
}

/** „Du wurdest aus der Runde entfernt“ + „Neu beitreten“ */
export function buildKicked(onRejoin: () => void) {
  const root = el(`
    <div class="center">
      <h1>Tschüss!</h1>
      <h2>Du wurdest aus der Runde entfernt</h2>
      <p>Der VIP oder der Laptop hat dich rausgenommen. Du kannst jederzeit wieder einsteigen.</p>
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
        <p>Offline-Spieler kannst du hier entfernen – das Spiel läuft ohne sie weiter.</p>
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
