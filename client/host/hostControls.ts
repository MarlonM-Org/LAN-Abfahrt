import type { Socket } from 'socket.io-client';
import { isMusicMenuOpen } from './musicMenu';
import type { GameState } from '../../shared/types';
import { bus, getState } from './store';
import { installArcadePicker } from './arcadePicker';
import { hdFactor, setHdFactor } from './hd';
import { highlightCount, playBestOf, skipReplay, stopBestOf } from './replay';
import { playersLabel, playersPanelOpen, togglePlayersPanel } from './playersPanel';

/**
 * Steuerung direkt am Laptop (Maus + Tastatur), falls kein Handy-VIP mehr da ist.
 * Overlay oben links: Leertaste oder Knopf „☰ Steuerung“ (oben links – in der Lobby immer, im Spiel nach einer
 * Mausbewegung) öffnen es, offen bleibt es bis Leertaste, Esc oder X. Beim Start und nach Tastenbefehlen (Enter, S, F, H …)
 * erscheint es kurz als Rückmeldung und verschwindet nach ein paar Sekunden von selbst.
 * Enthält auch „Spieler (P)“ (Panel aus `playersPanel.ts`) – solange das Panel offen ist, bleibt es zu.
 * Der Server nimmt die Befehle nur von Verbindungen an, die vom Laptop selbst (localhost) kommen.
 *
 *   Leertaste       Steuerung auf/zu (bleibt offen)
 *   P               Spieler-Panel (online/offline, entfernen, VIP, Profile)
 *   M               Musik-Menü (main.ts)
 *   Esc (2×)        Spiel abbrechen → Lobby (ist die Steuerung per Leertaste offen: erst schließen)
 *   Enter           Weiter (wie „Weiter“ des VIP) – im Ergebnis eines Einzelspiels: Nochmal
 *   A               Arcade-Auswahl: beliebiges Spiel per Maus/Tastatur starten (im Ergebnis: anderes Spiel)
 *   L               Lobby: Leaderboard des Abends groß ein-/ausblenden
 *   S               Zug/Phase überspringen (wie das VIP-Menü am Handy) – nur in Zug-/Warte-Phasen
 *   F               Farbsicht-Modus weiterschalten (Normal → Deuteranopie → Protanopie → Tritanopie → Hoher Kontrast)
 *   H               Highlights des Abends: Best of der 5 besten Wiederholungen (Lobby/Ergebnis)
 *   Enter           während einer Wiederholung bzw. im Best of: überspringen (Esc beendet das Best of)
 *   Auflösung ×1/×2  Render-Auflösung der TV-Seite (hd.ts) – lädt die Seite neu
 */
const HIDE_MS = 3500;
const ARM_MS = 3000;

type Cmd = 'abort' | 'continue' | 'removeBots' | 'pick' | 'again' | 'menu' | 'board' | 'resetSession' | 'skip' | 'colorMode';

/** Eigenes Stylesheet, damit tv.html unangetastet bleibt */
const CSS = `
body.hc-idle { cursor: none; }
#host-ctl { position: fixed; left: 2vh; top: 2vh; z-index: 10; box-sizing: border-box; max-width: min(66vh, calc(100vw - 4vh)); padding: 1.2vh 1.4vh; font: 1.2vh 'Press Start 2P', monospace; color: #fff4d6; background: rgba(45, 27, 18, 0.92); border: 0.3vh solid rgba(247, 228, 181, 0.5); opacity: 0; pointer-events: none; transition: opacity 0.3s; }
#host-ctl.show { opacity: 1; pointer-events: auto; }
#host-ctl .hc-title { color: #f7c948; margin-bottom: 1vh; }
#host-ctl .hc-row { display: flex; gap: 0.8vh; flex-wrap: wrap; max-width: 62vh; }
#host-ctl .hc-row + .hc-row { margin-top: 0.8vh; }
#host-ctl button.hc-again:not(:disabled) { background: #f0973a; color: #fff4d6; }
#host-ctl button[hidden] { display: none; }
#host-ctl button { font: inherit; color: #3d2414; background: #f7e4b5; border: 0.3vh solid #8d5629; padding: 0.8vh 1vh; cursor: pointer; }
#host-ctl button:hover:not(:disabled) { background: #fff4d6; }
#host-ctl button:disabled { opacity: 0.35; cursor: default; }
#host-ctl button.warn { color: #a8342a; }
#host-ctl button.armed, #host-ctl button.armed:hover { background: #e2574c; color: #fff4d6; }
#host-ctl .hc-keys { margin-top: 1.2vh; opacity: 0.8; font-size: 1.1vh; line-height: 1.7; }
#host-ctl .hc-msg { margin-top: 0.8vh; min-height: 1.4vh; color: #f7c948; }
#host-ctl .hc-title { display: flex; justify-content: space-between; align-items: center; gap: 2vh; }
#host-ctl button.hc-close { padding: 0.5vh 0.8vh; }
#hc-open { position: fixed; left: 2vh; top: 2vh; z-index: 10; padding: 0.8vh 1.2vh; font: 1.2vh 'Press Start 2P', monospace; color: #3d2414; background: #f7e4b5; border: 0.4vh solid #8d5629; box-shadow: 0 0 0 0.25vh #2d1b12; cursor: pointer; opacity: 0.55; }
#hc-open:hover, #hc-open.warn { opacity: 1; }
#hc-open.warn { color: #a8342a; }
#hc-open[hidden] { display: none; }
`;

export function installHostControls(socket: Socket) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);

  const root = document.createElement('div');
  root.id = 'host-ctl';
  root.innerHTML = `
    <div class="hc-title"><span>Laptop-Steuerung</span><button class="hc-close" tabindex="-1" title="Schließen (Leertaste/Esc)">X</button></div>
    <div class="hc-row">
      <button data-local="players" tabindex="-1" title="Spieler online/offline, entfernen, zum VIP machen, Profile">Spieler (P)</button>
      <button data-cmd="abort" tabindex="-1">Spiel abbrechen</button>
      <button data-cmd="continue" tabindex="-1">Weiter</button>
      <button data-cmd="skip" tabindex="-1">Zug überspringen (S)</button>
      <button data-cmd="removeBots" tabindex="-1">Bots entfernen</button>
      <button data-cmd="pick" tabindex="-1">Spiel wählen (A)</button>
    </div>
    <div class="hc-row">
      <button data-cmd="again" class="hc-again" tabindex="-1" hidden>Nochmal (Enter)</button>
      <button data-cmd="menu" tabindex="-1" hidden>Anderes Spiel (A)</button>
      <button data-cmd="board" tabindex="-1">Leaderboard (L)</button>
      <button data-cmd="resetSession" tabindex="-1">Leaderboard zurücksetzen</button>
      <button data-cmd="colorMode" tabindex="-1" title="Farbsicht-Modus für alle: andere Spielerfarben + Symbole (Rot-Grün, Blau-Gelb, Hoher Kontrast)">Farbsicht (F)</button>
      <button data-local="bestof" tabindex="-1" title="Die 5 besten Wiederholungen des Abends (Taste H)">Best of (H)</button>
      <button data-local="hd" tabindex="-1" title="Render-Auflösung: ×2 = 960 × 540 (glattere Bewegung, Welt bleibt 480 × 270) – lädt die TV-Seite neu">Auflösung ×${hdFactor()}</button>
    </div>
    <div class="hc-keys">Leertaste = Steuerung auf/zu · P = Spieler · M = Musik · Esc 2× = abbrechen · Enter = weiter / jetzt starten / nochmal / Wiederholung überspringen · S = überspringen · A = Spiel wählen · L = Leaderboard · H = Best of · F = Farbsicht</div>
    <div class="hc-msg"></div>
  `;
  // Knopf zum Öffnen (oben links: in der Lobby immer, im Spiel kurz nach einer Mausbewegung; nie, solange die Steuerung
  // offen ist) – ersetzt dort den Spieler-Knopf
  const opener = document.createElement('button');
  opener.id = 'hc-open';
  opener.tabIndex = -1;
  opener.title = 'Laptop-Steuerung öffnen (Leertaste)';
  document.body.append(root, opener);
  document.body.classList.add('hc-on');
  const btn = (c: Cmd) => root.querySelector<HTMLButtonElement>(`button[data-cmd="${c}"]`)!;
  const msgEl = root.querySelector<HTMLDivElement>('.hc-msg')!;

  let hideTimer: number | undefined;
  let hovered = false;
  /** Per Leertaste/Knopf geöffnet: bleibt offen, bis Leertaste, Esc oder X */
  let pinned = false;
  /** Bis wann der Knopf nach einer Mausbewegung im Spiel sichtbar bleibt */
  let peekUntil = 0;
  const syncOpener = () => {
    const lobby = (getState()?.phase ?? 'lobby') === 'lobby';
    opener.hidden = (!lobby && Date.now() > peekUntil) || root.classList.contains('show') || playersPanelOpen();
    const pl = playersLabel();
    opener.textContent = pl.warn ? `☰ Steuerung · ${pl.text.replace(/^Spieler · | \(P\)$/g, '')}` : '☰ Steuerung (Leertaste)';
    opener.classList.toggle('warn', pl.warn);
  };
  /** Steuerung zu – `idle`: auch den Mauszeiger ausblenden (nicht, solange das Spieler-Panel offen ist) */
  const hide = (idle = true) => {
    clearTimeout(hideTimer);
    pinned = false;
    root.classList.remove('show');
    document.body.classList.toggle('hc-idle', idle);
    syncOpener();
  };
  const show = () => {
    // Spieler-Panel offen: liegt an derselben Stelle – Steuerung bleibt zu, Mauszeiger bleibt
    if (playersPanelOpen()) return hide(false);
    root.classList.add('show');
    document.body.classList.remove('hc-idle');
    clearTimeout(hideTimer);
    syncOpener();
    hideTimer = window.setTimeout(() => {
      if (hovered || pinned || armedUntil > Date.now()) return show();
      hide();
    }, HIDE_MS);
  };
  /** Leertaste / Knopf: offen halten bzw. wieder schließen */
  const togglePinned = () => {
    if (pinned) return hide(false);
    pinned = true;
    show();
  };
  opener.addEventListener('click', togglePinned);
  root.querySelector<HTMLButtonElement>('button.hc-close')!.addEventListener('click', () => hide(false));
  root.addEventListener('pointerenter', () => (hovered = true));
  root.addEventListener('pointerleave', () => (hovered = false));
  // Maus bewegt: Mauszeiger und Knopf „☰ Steuerung“ zeigen (nicht gleich die ganze Steuerung – die läge sonst über dem Knopf)
  let idleTimer: number | undefined;
  window.addEventListener('mousemove', () => {
    peekUntil = Date.now() + HIDE_MS;
    document.body.classList.remove('hc-idle');
    syncOpener();
    clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => {
      if (!root.classList.contains('show') && !playersPanelOpen()) document.body.classList.add('hc-idle');
      syncOpener();
    }, HIDE_MS + 50);
  });
  const playersBtn = root.querySelector<HTMLButtonElement>('button[data-local="players"]')!;
  playersBtn.addEventListener('click', () => {
    hovered = false;
    pinned = false;
    togglePlayersPanel();
  });
  bus.on('playersPanel', (open: boolean) => (open ? hide(false) : show()));

  let msgTimer: number | undefined;
  const say = (text: string) => {
    msgEl.textContent = text;
    clearTimeout(msgTimer);
    msgTimer = window.setTimeout(() => (msgEl.textContent = ''), 3000);
    show();
  };

  const send = (cmd: Cmd) =>
    socket.timeout(3000).emit('host:cmd', cmd, (err: unknown, r?: { ok: boolean; msg?: string }) => {
      if (err) return say('Server antwortet nicht.');
      if (r?.msg) say(r.msg);
    });

  // Abbrechen braucht eine Bestätigung (zweimal klicken bzw. zweimal Esc)
  let armedUntil = 0;
  let armTimer: number | undefined;
  const abort = () => {
    if (btn('abort').disabled) return say('Es läuft gerade kein Spiel.');
    if (armedUntil > Date.now()) {
      armedUntil = 0;
      clearTimeout(armTimer);
      update();
      return send('abort');
    }
    armedUntil = Date.now() + ARM_MS;
    update();
    say('Nochmal klicken bzw. Esc zum Abbrechen');
    clearTimeout(armTimer);
    armTimer = window.setTimeout(() => {
      armedUntil = 0;
      update();
    }, ARM_MS);
  };
  const cont = () => {
    // Läuft eine Wiederholung (oder das Best of)? Dann nur die überspringen
    if (skipReplay()) return;
    const st = getState();
    // Ergebnis eines Einzelspiels: Enter = Nochmal (gleiches Spiel, gleiche Leute)
    if (st?.phase === 'results' && st.nochmal) return again();
    if (btn('continue').disabled) return say('Gerade gibt es nichts zum Weiterschalten.');
    send('continue');
  };
  const again = () => {
    const n = getState()?.nochmal;
    if (!n) return say('Nochmal gibt es nur im Ergebnis eines Einzelspiels.');
    if (n.disabled) return say(`Nochmal geht nicht: ${n.disabled}`);
    send('again');
  };

  // Leaderboard des Abends zurücksetzen: zweimal klicken
  let resetArmedUntil = 0;
  const resetSession = () => {
    if (resetArmedUntil > Date.now()) {
      resetArmedUntil = 0;
      update();
      return send('resetSession');
    }
    resetArmedUntil = Date.now() + ARM_MS;
    update();
    say('Nochmal klicken: Punkte des Abends löschen');
    window.setTimeout(() => update(), ARM_MS + 50);
  };

  const skip = () => {
    if (btn('skip').disabled) return say('Gerade gibt es nichts zum Überspringen.');
    send('skip');
  };

  btn('abort').addEventListener('click', abort);
  btn('skip').addEventListener('click', skip);
  btn('continue').addEventListener('click', cont);
  btn('removeBots').addEventListener('click', () => send('removeBots'));
  const picker = installArcadePicker(socket, say);
  btn('pick').addEventListener('click', () => picker.toggle());
  btn('again').addEventListener('click', again);
  btn('menu').addEventListener('click', () => picker.toggle(true));
  btn('board').addEventListener('click', () => send('board'));
  btn('resetSession').addEventListener('click', resetSession);
  btn('colorMode').addEventListener('click', () => send('colorMode'));
  // Best of: die besten Wiederholungen des Abends (nur zwischen den Spielen)
  const bestBtn = root.querySelector<HTMLButtonElement>('button[data-local="bestof"]')!;
  const bestOf = () => {
    const phase = getState()?.phase;
    if (phase !== 'lobby' && phase !== 'results') return say('Best of geht in der Lobby oder im Ergebnis.');
    if (!highlightCount()) return say('Noch keine Wiederholungen heute – erst spielen!');
    if (!playBestOf({ title: 'BEST OF DES ABENDS' })) say('Best of geht gerade nicht.');
  };
  bestBtn.addEventListener('click', bestOf);
  // Render-Auflösung umschalten (lädt die Seite neu; ein laufendes Spiel läuft am Server weiter)
  root.querySelector<HTMLButtonElement>('button[data-local="hd"]')!.addEventListener('click', () => setHdFactor(hdFactor() === 2 ? 1 : 2));

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    // Offenes Musik-Menü (oder Eingabefeld darin) hat Vorrang: Esc schließt nur das Menü
    if (document.querySelector('#musik-menu-root .open, #musik-menu-root [data-open="1"]') || isMusicMenuOpen()) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (stopBestOf()) return;
      // Per Leertaste offen gehaltene Steuerung: Esc schließt erst sie (Abbrechen bleibt Esc 2×)
      if (pinned && armedUntil <= Date.now()) return hide(false);
      abort();
    } else if (e.key === ' ') {
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]')) return;
      e.preventDefault();
      togglePinned();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      show();
      cont();
    } else if ((e.key === 's' || e.key === 'S') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // Nicht, während ein Eingabefeld (z. B. Arcade-Suche) den Fokus hat
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable]')) return;
      e.preventDefault();
      show();
      skip();
    } else if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // F ist in der offenen Arcade-Auswahl „Favorit“ – dort nicht umschalten
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]')) return;
      if (document.getElementById('ap-panel')?.hidden === false) return;
      e.preventDefault();
      show();
      send('colorMode');
    } else if ((e.key === 'h' || e.key === 'H') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]')) return;
      e.preventDefault();
      show();
      bestOf();
    } else if (e.key === 'l' || e.key === 'L') {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      send('board');
    }
  });

  function update(s: GameState | null = getState()) {
    const phase = s?.phase ?? 'lobby';
    const pl = playersLabel();
    playersBtn.textContent = pl.text;
    playersBtn.classList.toggle('warn', pl.warn);
    syncOpener();
    const sp = s?.mini?.kind === 'stillepost' ? s.mini.state : null;
    const waits =
      (phase === 'results' && !!s?.results) ||
      (phase === 'story' && !!s?.date?.card) ||
      (phase === 'intro' && !!s?.intro) ||
      (s?.mini?.kind === 'murder' && s.mini.state.sub === 'meeting') ||
      (!!sp && (sp.sub === 'reveal' || sp.sub === 'vote' || sp.sub === 'tally'));
    btn('abort').disabled = phase === 'lobby';
    btn('abort').textContent = armedUntil > Date.now() ? 'Wirklich abbrechen?' : 'Spiel abbrechen';
    btn('abort').classList.toggle('armed', armedUntil > Date.now());
    btn('continue').disabled = !waits;
    // Regelkarte: Enter startet das Spiel sofort, ohne auf die übrigen „Bereit“ zu warten
    btn('continue').textContent = phase === 'intro' ? 'Jetzt starten (Enter)' : 'Weiter';
    const skippable = (phase === 'mini' || phase === 'board') && s?.skippable ? s.skippable : null;
    btn('skip').disabled = !skippable;
    btn('skip').textContent = skippable ? `${skippable.label} (S)` : 'Zug überspringen (S)';
    btn('removeBots').disabled = phase !== 'lobby' || !s?.botCount;
    const single = phase === 'results' && !!s?.nochmal;
    btn('pick').disabled = phase !== 'lobby';
    btn('pick').hidden = single;
    btn('again').hidden = !single;
    btn('menu').hidden = !single;
    btn('again').disabled = !!s?.nochmal?.disabled;
    btn('again').title = s?.nochmal?.disabled ?? '';
    btn('again').textContent = s?.nochmal ? `Nochmal: ${s.nochmal.next} (Enter)` : 'Nochmal (Enter)';
    btn('continue').hidden = single;
    btn('board').disabled = phase !== 'lobby';
    btn('board').textContent = s?.showBoard ? 'Lobby zeigen (L)' : 'Leaderboard (L)';
    btn('resetSession').disabled = (phase !== 'lobby' && phase !== 'results') || !s?.session.games;
    btn('resetSession').textContent = resetArmedUntil > Date.now() ? 'Wirklich zurücksetzen?' : 'Leaderboard zurücksetzen';
    btn('resetSession').classList.toggle('armed', resetArmedUntil > Date.now());
    bestBtn.disabled = (phase !== 'lobby' && phase !== 'results') || !highlightCount();
  }
  bus.on('state', (s: GameState) => update(s));
  update();
  show();
}
