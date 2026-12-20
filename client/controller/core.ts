import { io } from 'socket.io-client';
import type { Look, PhoneGameState, PlayerPublic, PrivateState, Team } from '../../shared/types';
import type { PhoneOrientation } from '../../shared/games';
import { AV_H, AV_W, type AvatarPose, drawAvatar, randomLook, sanitizeLook } from '../../shared/avatar';
import { TEAM_INFO } from '../../shared/flunky';
import { playerColor } from '../../shared/players';

export const LS = { id: 'lanabfahrt.playerId', name: 'lanabfahrt.name', look: 'lanabfahrt.look', kartView: 'lanabfahrt.kartView', pseudoLand: 'lanabfahrt.pseudoLand' };

/** Kart-Rennen: gespeicherte Ansichts-Wahl (eigene Verfolger-Ansicht am Handy oder TV-Splitscreen) */
export function kartViewPref(): 'phone' | 'tv' | undefined {
  const v = localStorage.getItem(LS.kartView);
  return v === 'phone' || v === 'tv' ? v : undefined;
}

// Gleich per WebSocket (schneller Aufbau, kein Polling-Umweg im schwachen WLAN); Polling nur, wenn WebSocket scheitert
export const socket = io({ transports: ['websocket', 'polling'], tryAllTransports: true });

/** Gemeinsamer Zustand des Handy-Controllers */
export const store = {
  /**
   * meta (Spieler, Leaderboards – nur bei Änderung) + state (laufendes Spiel) zusammengeführt. Handys bekommen die
   * Handy-Fassung des Minispiels (`PhoneMiniSnapshot`, Lasttest-Ticket 3) – Screens lesen nur, was darin steht.
   */
  state: null as PhoneGameState | null,
  priv: null as PrivateState,
  playerId: (localStorage.getItem(LS.id) ?? undefined) as string | undefined,
  name: localStorage.getItem(LS.name) ?? '',
  look: loadLook(),
  joined: false,
  editing: !localStorage.getItem(LS.name),
  /** Vom VIP/Laptop entfernt → „Du wurdest entfernt“-Screen */
  kicked: false,
  /** performance.now()-Zeitpunkt, an dem der aktuelle Countdown abläuft */
  endsAt: 0,
  /** Aktuelle Phase hat kein Zeitlimit (Server schickt endsIn 0) → keinen Countdown zeigen */
  noTimer: false,
};

export type Builder = () => (() => void) | null;
/** [Key, Builder, optional: Handy-Haltung für genau diesen Screen – übersteuert MINI_INFO[kind].orientation] */
export type Screen = [key: string, build: Builder, orient?: PhoneOrientation];

export const app = document.getElementById('app')!;
const toastEl = document.getElementById('toast')!;

/** Fenster-Event: nach einem Verbindungswackler wieder beigetreten, der Spiel-Screen blieb stehen (`main.ts`) */
export const REJOINED = 'lan-rejoined';

/** Minispiel-Eingabe an den Server */
export function send(action: string, payload?: unknown) {
  socket.emit('mini:input', { action, payload });
}

export function me(): PlayerPublic | undefined {
  return store.state?.players.find((p) => p.id === store.playerId);
}

/**
 * Handy-Modus (unterwegs ohne TV, `GameMeta.handy`): Niemand sieht einen Fernseher – Screens zeigen dann am Handy, was
 * sonst nur der TV zeigt (Stand, Auflösung, Zeichnung …), statt „Schau auf den TV“.
 */
export function handyMode(): boolean {
  return !!store.state?.handy;
}

/** „Schau auf den TV“ nur, wenn es einen gibt – im Handy-Modus der Ersatztext (Standard: leer) */
export function tvHint(tv: string, handy = ''): string {
  return handyMode() ? handy : tv;
}

/**
 * Spiele mit TV-Welt (Handy-Modus, Stufe 2): ohne TV zeigt das Handy das Spielfeld selbst (`miniTv.ts`) – aus
 * „Schau auf den Fernseher!“ wird dann „Schau aufs Spielfeld!“, aus „am Fernseher“ „im Bild“. Mit TV unverändert.
 */
export function tvBild(text: string): string {
  if (!handyMode()) return text;
  return text
    .replace(/([Ss])chau auf den (Fernseher|TV)/g, '$1chau aufs Spielfeld')
    .replace(/\bauf den (Fernseher|TV)\b/g, 'aufs Spielfeld')
    .replace(/\bzum (Fernseher|TV)\b/g, 'zum Spielfeld')
    .replace(/\b([Aa])uf dem (Fernseher|TV)\b/g, (_m, a: string) => (a === 'A' ? 'Im Bild' : 'im Bild'))
    .replace(/\b(am|vor dem) (Fernseher|TV)\b/g, 'im Bild')
    .replace(/\bder Fernseher\b/g, 'das Spielfeld')
    .replace(/\bTV-Mitte\b/g, 'Bildmitte');
}

/** Eigene Spielerfarbe des Abends (Rahmen von #app, „Du bist ORANGE“ in der Lobby) */
export function myColor() {
  const m = me();
  return m ? playerColor(m.color) : null;
}

/**
 * Spielerfarbe des Abends für eine beliebige Spieler-ID (wie `pcol()` am TV).
 * `fallback` greift nur, wenn der Spieler nicht (mehr) in der Liste steht – z. B. die Reihenfolge im Spiel.
 */
export function colorOfId(id: string | null | undefined, fallback = 0) {
  return playerColor(store.state?.players.find((p) => p.id === id)?.color ?? fallback);
}

// Rahmen von #app dauerhaft in der eigenen Farbe – nach dem Zusammenführen von meta/state in main.ts
function paintMyColor() {
  const c = myColor();
  if (c) app.style.setProperty('--me-color', c.hex);
  else app.style.removeProperty('--me-color');
}
socket.on('meta', () => requestAnimationFrame(paintMyColor));

export function nameOf(id: string | null | undefined): string {
  return store.state?.players.find((p) => p.id === id)?.name ?? '?';
}

export function secondsLeft(): number {
  return Math.max(0, Math.ceil((store.endsAt - performance.now()) / 1000));
}

/** Countdown-Text – leer, wenn die Phase kein Zeitlimit hat (dann wird in Ruhe gespielt) */
export function timerText(fmt: (sec: number) => string = (sec) => `${sec}s`): string {
  return store.noTimer ? '' : fmt(secondsLeft());
}

export function el(html: string) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  const frag = document.createElement('div');
  frag.style.display = 'contents';
  frag.append(t.content);
  return frag;
}

export function q<T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T {
  return root.querySelector(sel) as T;
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function teamBadge(team: Team) {
  return `<div class="team-badge team-${team}">${TEAM_INFO[team].name}</div>`;
}

export function avatarCanvas(scale: number, look?: Look) {
  const c = document.createElement('canvas');
  c.width = AV_W * scale;
  c.height = AV_H * scale;
  c.className = 'avatar';
  c.dataset.scale = String(scale);
  if (look) paintAvatar(c, look);
  return c;
}

export function paintAvatar(c: HTMLCanvasElement, l: Look, pose?: AvatarPose) {
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);
  drawAvatar(ctx, l, 0, 0, Number(c.dataset.scale), pose);
}

/** Button, der schon beim Berühren auslöst (schneller als click) */
export function tapButton(btn: HTMLElement, onTap: () => void) {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    onTap();
  });
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}

export function message(title: string, sub = ''): Builder {
  return () => {
    app.append(el(`<div class="center"><h2>${escapeHtml(title)}</h2><p>${escapeHtml(sub)}</p></div>`));
    return null;
  };
}

/*
 * Text-Diät 2 (Paket C, docs/review/texte): EIN Baustein für Zuschauen, Raus, Warten und Spielende statt eines eigenen
 * Satzes je Screen („Du schaust zu / … läuft – schau auf den Fernseher!“). Großes Symbol + höchstens ein kurzer Titel,
 * mit TV darunter ein 📺 (im Handy-Modus nicht – dort zeigt der Screen selbst Stand/Spielfeld). Screen-Keys mit
 * `spectate`/`watch`/`dead`/`out`/`over` bekommen die Zuschauer-Leiste (Stand, Wetten, Emotes) wie bisher automatisch.
 */

/** Symbol-Screen: großes Icon, optional Titel (≤ 3 Wörter) und eine Zeile (Zahl/Name); `tv` = 📺 anhängen (nur mit TV) */
export function iconMessage(icon: string, title = '', sub = '', tv = true): Builder {
  return () => {
    const tvMark = tv ? tvHint('📺') : '';
    app.append(el(`<div class="center ico-msg"><div class="ico-big">${escapeHtml(icon)}</div>${title ? `<h2>${escapeHtml(title)}</h2>` : ''}${sub ? `<p>${escapeHtml(sub)}</p>` : ''}${tvMark ? `<p class="ico-tv">${tvMark}</p>` : ''}</div>`));
    return null;
  };
}

/** Zuschauen (nicht dabei / wartet aufs nächste Spiel): 👀 (+ optional wer dran ist) */
export function watchMsg(sub = ''): Builder {
  return iconMessage('👀', '', sub);
}

/** Ausgeschieden: „💀 Raus“ (+ optional Platz/Zahl) – die Zuschauer-Leiste mit Wetten kommt über den Screen-Key */
export function outMsg(sub = ''): Builder {
  return iconMessage('💀', 'Raus', sub);
}

/** Spiel/Runde vorbei: 🏁 (+ optional eigenes Ergebnis als Symbol + Zahl, z. B. „🏆 Platz 2“ oder „⭐ 42“) */
export function overMsg(sub = '', icon = '🏁'): Builder {
  return iconMessage(icon, '', sub);
}

/**
 * Warte-Zeile statt „Danke! Warte auf die anderen …“: „✓ · ⏳ 2“ – bis zwei fehlende Namen werden genannt
 * („⏳ Anna, Ben“), sonst nur die Zahl. `done` = eigenes Häkchen davor.
 */
export function waitLine(missing: readonly string[] | number, done = true): string {
  const n = typeof missing === 'number' ? missing : missing.length;
  const who = typeof missing === 'number' || missing.length > 2 ? String(n) : missing.join(', ');
  const wait = n > 0 ? `⏳ ${who}` : '';
  return [done ? '✓' : '', wait].filter(Boolean).join(' · ');
}

/** Liste mit Spieler-Buttons (Avatar + Name) für Abstimmungen */
export function playerButtons(players: PlayerPublic[], onPick: (id: string) => void) {
  const grid = el(`<div class="player-grid"></div>`);
  const inner = q(grid, '.player-grid');
  // Ab 9 Spielern (auf kleinen Handys ab 5) drei Spalten mit kleineren Avataren, damit alle ohne viel Scrollen passen
  const many = players.length > 8 || (players.length > 4 && innerHeight < 700);
  if (many) inner.classList.add('many');
  for (const p of players) {
    const b = document.createElement('button');
    b.className = 'player-btn';
    b.append(avatarCanvas(many ? 2 : 3, p.look));
    const span = document.createElement('span');
    span.textContent = p.name;
    b.append(span);
    b.addEventListener('click', () => onPick(p.id));
    inner.append(b);
  }
  return grid;
}

let toastTimer: number | undefined;
export function toast(msg: string) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.add('hidden'), 2500);
}

function loadLook(): Look {
  try {
    const raw = localStorage.getItem(LS.look);
    if (raw) return sanitizeLook(JSON.parse(raw));
  } catch {
    /* ignorieren */
  }
  return randomLook();
}
