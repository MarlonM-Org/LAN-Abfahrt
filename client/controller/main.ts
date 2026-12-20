import '@fontsource/press-start-2p/400.css';
import type { GameMeta, JoinResponse, MiniSnapshot, PhoneGameState, PhoneLive, PhoneMiniSnapshot, PrivateState } from '../../shared/types';
import { type Screen, LS, REJOINED, app, el, handyMode, iconMessage, kartViewPref, me, message, send, socket, store, toast, watchMsg } from './core';
import { startTimeSync } from '../timesync';
import { knownKind, watchServerVersion } from '../version';
import { buildEdit, buildLobby } from './screens/lobby';
import { buildLobbyWalk, lobbyTab, notePhase } from './screens/lobbyWalk';
import { pickBoard } from './screens/board';
import { pickResults } from './screens/results';
import { pickFlunky } from './screens/flunky';
import { pickWwe } from './screens/wwe';
import { pickSprint } from './screens/sprint';
import { pickMurder } from './screens/murder';
import { pickDescent, pickStars, pickStory, pickWrap } from './screens/date';
import { pickRhythm } from './screens/rhythmus';
import { pickBomb, pickNhie } from './screens/drink';
import { pickBusfahrer } from './screens/busfahrer';
import { pickKingsCup } from './screens/kingscup';
import { pickFlieger } from './screens/flieger';
import { pickKurve } from './screens/kurve';
import { pickArena, pickSup, pickTidy } from './screens/controller';
import { pickBowling } from './screens/bowling';
import { pickSekt } from './screens/sekt';
import { pickBoule } from './screens/boule';
import { pickEnten } from './screens/enten';
import { pickTtt } from './screens/ttt';
import { pickVerstecken } from './screens/verstecken';
import { pickParcours } from './screens/parcours';
import { onKartRerender, pickKart } from './screens/kart';
import { pickTurm } from './screens/turm';
import { pickIgel } from './screens/igel';
import { pickSmash } from './screens/smash';
import { pickStillepost } from './screens/stillepost';
import { pickFangen } from './screens/fangen';
import { pickSpion } from './screens/spion';
import { pickGeist } from './screens/geist';
import { pickGrill } from './screens/grill';
import { pickSumo } from './screens/sumo';
import { pickKopfball } from './screens/kopfball';
import { pickTourist } from './screens/tourist';
import { pickSprueche } from './screens/sprueche';
import { pickPixel } from './screens/pixel';
import { pickWpistole } from './screens/wpistole';
import { pickAngeln } from './screens/angeln';
import { pickKoffer } from './screens/koffer';
import { pickSuess } from './screens/suess';
import { pickUmzug } from './screens/umzug';
import { pickWackel } from './screens/wackel';
import { pickSchaetz } from './screens/schaetz';
import { pickLexikon } from './screens/lexikon';
import { pickLieder } from './screens/lieder';
import { pickMaexchen } from './screens/maexchen';
import { pickBogen } from './screens/bogen';
import { pickZauber } from './screens/zauber';
import { pickDarts } from './screens/darts';
import { pickGolf } from './screens/golf';
import { pickAutoball } from './screens/autoball';
import { pickWerwolf } from './screens/werwolf';
import { pickWolfrunde } from './screens/wolfrunde';
import { pickWerwars } from './screens/werwars';
import { pickMaler } from './screens/maler';
import { pickUboot } from './screens/uboot';
import { pickAuktion } from './screens/auktion';
import { pickDrache } from './screens/drache';
import { pickStirn } from './screens/stirn';
import { pickGeheimcode } from './screens/geheimcode';
import { pickEntschaerfer } from './screens/entschaerfer';
import { pickBlitz } from './screens/blitz';
import { pickKartoffel } from './screens/kartoffel';
import { pickKletter } from './screens/kletter';
import { pickWerbinich } from './screens/werbinich';
import { pickIntro } from './screens/intro';
import { WARM_PREFIX, pickWarmup, syncWarmup } from './warmup';
import { buildKicked, initVipPlayersButton } from './players';
import { initVipMenu } from './vipMenu';
import { onRotate, syncOrientation } from './orientation';
import { attachSpectator } from './spectator';
import { initZoomGuard, setInGame } from './zoom';
import { initButtonHaptics } from './haptic';
import { initEmojiAlign } from './emoji';
import { pickFunk } from './screens/funk';
import { pickKugel, pickSkisprung, pickTeppich } from './screens/balance';
import { pickBand } from './screens/band';
import { onboardingScreen } from './onboarding';
import { remapSnapshotColors } from '../../shared/farbsicht';
import { ackState, deltaMemo, restoreLive, syncThrottle } from '../../shared/netdelta';
import { syncMiniTv } from './miniTv';
import { syncPhoneColorMode } from './farbsicht';

initZoomGuard();
initButtonHaptics();
// Emojis/Symbole neben der Pixelschrift optisch mittig (emoji.ts)
initEmojiAlign();

let screenKey = '';
let updater: (() => void) | null = null;
/** Zuletzt gezeigter Screen – bei einem Verbindungswackler bleibt er stehen (`holdScreen`) */
let shown: Screen | null = null;

/**
 * Verbindungswackler mitten im Spiel (WLAN, Mobilfunk, Cloud): Der Spiel-Screen bleibt bis zu `HOLD_MS` stehen, statt
 * auf „Verbinde …“ und danach frisch aufgebaut zu werden – das flackerte, und gehaltene Finger (Stick, GAS) waren weg.
 * Oben blinkt nur 📶 (`#netlost`). Nach dem Wiederbeitritt bekommt der Screen das Fenster-Event `REJOINED` (Kart schickt
 * dann seine Eingaben neu, der Server hatte sie beim Trennen losgelassen).
 */
const HOLD_MS = 8000;
let lostAt = 0;
const inGame = (s: PhoneGameState | null | undefined) => s?.phase === 'mini' || (s?.phase === 'intro' && !!s.intro?.warm);

function holdScreen(): Screen | null {
  if (!lostAt || !shown) return null;
  if (Date.now() - lostAt < HOLD_MS) return shown;
  lostAt = 0;
  return null;
}

let netBadge: HTMLElement | null = null;
function showNetBadge(on: boolean) {
  if (!on && !netBadge) return;
  if (!netBadge) {
    netBadge = document.createElement('div');
    netBadge.id = 'netlost';
    netBadge.textContent = '📶';
    document.body.append(netBadge);
  }
  netBadge.classList.toggle('on', on);
}

// ---------------------------------------------------------------- Netzwerk

let joinPending = false;
/** Beitritt abgelehnt, weil gerade ein Spiel lief → in der Lobby automatisch nochmal */
let retryInLobby = false;

function join() {
  if (joinPending) return;
  joinPending = true;
  socket.emit('player:join', { name: store.name, look: store.look, playerId: store.playerId, kartView: kartViewPref() }, (r: JoinResponse) => {
    joinPending = false;
    if (r.ok && r.playerId) {
      store.playerId = r.playerId;
      localStorage.setItem(LS.id, r.playerId);
      store.joined = true;
      store.editing = false;
      requestWakeLock();
      if (lostAt) {
        lostAt = 0;
        window.dispatchEvent(new Event(REJOINED));
      }
    } else if (r.kicked) {
      return onKicked();
    } else {
      toast(r.error ?? 'Beitreten hat nicht geklappt.');
      store.joined = false;
      lostAt = 0;
      retryInLobby = !!store.state && store.state.phase !== 'lobby';
    }
    render();
  });
}

/** Vom VIP/Laptop entfernt: gespeicherte Spieler-ID vergessen (kein Bann – „Neu beitreten“ geht immer). */
function onKicked() {
  // Selbst trennen – „Neu beitreten“ baut eine frische Verbindung auf
  if (socket.connected) socket.disconnect();
  store.kicked = true;
  store.joined = false;
  store.playerId = undefined;
  localStorage.removeItem(LS.id);
  render();
}

function rejoin() {
  store.kicked = false;
  store.playerId = undefined;
  if (socket.connected) join();
  else socket.connect(); // → 'connect' → join()
  render();
}

startTimeSync(socket);
watchServerVersion(socket, () => toast('↻ Neu laden (Code veraltet)'));

socket.on('kicked', onKicked);
socket.on('connect', () => {
  if (store.name && !store.editing && !store.kicked) join();
  else render();
});
socket.on('disconnect', (reason) => {
  // Mitten im Spiel: Screen stehen lassen (holdScreen), nach HOLD_MS doch „Verbinde …“
  if (store.joined && !store.kicked && inGame(store.state)) {
    lostAt = Date.now();
    setTimeout(render, HOLD_MS + 50);
  }
  store.joined = false;
  joinPending = false;
  // Vom Server getrennt → socket.io verbindet nicht von selbst neu
  if (reason === 'io server disconnect' && !store.kicked) socket.connect();
  render();
});

/**
 * iOS/Android frieren die Seite ein, sobald man die App wechselt – der Socket ist danach oft
 * tot, ohne dass es jemand merkt (bis zu ~45 s). Beim Zurückkommen deshalb sofort prüfen
 * und notfalls neu verbinden; der Server erkennt uns an der playerId wieder.
 */
let lastCheck = 0;
function checkConnection() {
  if (document.visibilityState === 'hidden' || store.kicked) return;
  const now = Date.now();
  if (now - lastCheck < 1000) return;
  lastCheck = now;
  if (!socket.connected) {
    socket.connect();
    return;
  }
  socket.timeout(2500).emit('time:ping', now, (err: unknown) => {
    if (err && socket.connected) {
      // Verbindung hängt → hart neu verbinden
      socket.disconnect();
      socket.connect();
    }
  });
  if (!store.joined && store.name && !store.editing) join();
}
document.addEventListener('visibilitychange', checkConnection);
window.addEventListener('pageshow', checkConnection);
window.addEventListener('focus', checkConnection);
window.addEventListener('online', checkConnection);
socket.on('toast', (msg: string) => toast(msg));
socket.on('private', (p: PrivateState) => {
  store.priv = p;
  render();
});
// Der Server schickt seltene Daten (meta) und den laufenden Zustand (state) getrennt –
// die Screens lesen weiter alles aus store.state.
let meta: GameMeta | null = null;
let live: PhoneLive | null = null;
/** Felder, die nur als Änderung kommen (Waschbär-Bande: Krater), wieder zusammensetzen – Lücke → Schlüsselbild (shared/netdelta.ts) */
const delta = deltaMemo();
const tvDelta = deltaMemo();
const syncOk = syncThrottle();
socket.on('meta', (m: GameMeta) => {
  meta = m;
  syncPhoneColorMode(m.colorMode);
  if (live) onState({ ...m, ...live });
});
socket.on('state', (l: PhoneLive) => {
  // Flusskontrolle (Ticket 6): sofort bestätigen – nach einem Funkloch schickt der Server dann nur den neuesten Stand
  ackState(socket, l);
  if (restoreLive(delta, l) && store.joined && syncOk()) send('sync');
  remapSnapshotColors(l.mini);
  // Handy-Modus mit TV-Bild: der volle Stand für die TV-Szene (Änderungslisten wie am TV zusammensetzen)
  if (l.tvMini) {
    if (restoreLive(tvDelta, { mini: l.tvMini, miniSeq: l.miniSeq }) && store.joined && syncOk()) send('sync');
    remapSnapshotColors(l.tvMini);
  } else if (l.tvSame && l.mini) l.tvMini = l.mini as unknown as MiniSnapshot; // ohne Handy-Fassung: `mini` ist schon der volle Stand
  live = l;
  if (meta) onState({ ...meta, ...l });
});
// Farbsicht gewechselt (TV-Modus oder eigene Wahl): Screen in den neuen Farben neu bauen
window.addEventListener('farbsicht', () => {
  screenKey = '';
  render();
});

function onState(s: PhoneGameState) {
  const prevKey = timerKey(store.state);
  store.state = s;
  // Nach einem Spiel zurück in der Lobby: Reiter „Laufen“ (lobbyWalk.ts)
  notePhase(s.phase);
  const key = timerKey(s);
  if (key !== prevKey && s.mini && 'endsIn' in s.mini.state) {
    store.endsAt = performance.now() + s.mini.state.endsIn;
    // endsIn 0 zu Beginn einer Phase = kein Zeitlimit
    store.noTimer = s.mini.state.endsIn <= 0;
  }
  // Server neu gestartet oder aus der Lobby geflogen → neu beitreten
  if (store.joined && !s.players.some((p) => p.id === store.playerId)) {
    store.joined = false;
    if (store.name && !store.editing) join();
  }
  // Beitritt wurde abgelehnt (z. B. lief gerade ein Spiel) → in der Lobby erneut versuchen
  if (!store.joined && retryInLobby && !store.kicked && s.phase === 'lobby' && store.name && !store.editing) {
    retryInLobby = false;
    join();
  }
  render();
}

/** Countdown nur neu setzen, wenn sich die Spielphase ändert (oder eine neue Instanz startet: Aufwärmrunde → Spiel) */
function timerKey(s: PhoneGameState | null) {
  if (!s?.mini) return '';
  const st = s.mini.state as unknown as Record<string, unknown>;
  return `${s.miniSeq ?? 0}-${s.mini.kind}-${st.sub}-${st.round ?? ''}-${st.phaseNo ?? ''}`;
}

// ---------------------------------------------------------------- Rendering

/** Mehrere Zustände pro Frame (state, meta, private) → ein einziges Render im nächsten Frame. */
let renderQueued = 0;
function render() {
  if (renderQueued) return;
  renderQueued = requestAnimationFrame(() => {
    renderQueued = 0;
    renderNow();
  });
}

/** Baut den Screen nur neu, wenn sich der Screen-Key ändert – sonst nur Werte aktualisieren.
 *  So gehen keine Taps oder Wischgesten verloren, während Updates reinkommen. */
function renderNow() {
  let screen: Screen;
  try {
    screen = pickScreen();
  } catch (e) {
    // Ohne Fallback bliebe bei einem Fehler einfach der alte Screen (z. B. das Lobby-Menü) stehen
    console.error(e);
    screen = ['error', message('Hoppla!', '↻ Seite neu laden')];
  }
  const [key, build] = screen;
  if (key !== screenKey) {
    // Aufwärmrunde vorbei (echtes Spiel startet frisch): gehaltene Eingaben loslassen, bevor der Controller neu gebaut wird
    if (screenKey.startsWith(WARM_PREFIX) && !key.startsWith(WARM_PREFIX)) window.dispatchEvent(new Event('input-reset'));
    screenKey = key;
    app.innerHTML = '';
    // Neuer Screen beginnt oben – sonst startet ein Spiel so weit gescrollt wie die Spieleliste davor (oben abgeschnitten)
    window.scrollTo(0, 0);
    try {
      updater = build();
      // Zuschauer-/Warte-Screens: Live-Stand, Wetten und Emote-Leiste (spectator.ts)
      updater = attachSpectator(app, key, updater);
      fadeInScreen();
    } catch (e) {
      console.error(e);
      updater = null;
      message('Hoppla!', '↻ Seite neu laden')();
    }
  }
  shown = screen;
  showNetBadge(!!lostAt && (!socket.connected || !store.joined));
  setInGame(inGame(store.state));
  syncVipAbort();
  syncWarmup(key);
  syncOrientation(screen);
  syncMiniTv(store.state);
  try {
    updater?.();
  } catch (e) {
    console.error(e);
  }
}

/** Kurzes Warten zwischen zwei Phasen (Stand kommt gleich): nur ⏳ */
function waitMsg(): Screen {
  return ['wait', iconMessage('⏳', '', '', false)];
}

/** Spiel, das dieser (veraltete) Handy-Code nicht kennt */
function outdatedScreen(): Screen {
  // Gäste brauchen nur ↻ – die Zeile darunter ist für den Gastgeber (Build veraltet)
  return ['outdated', iconMessage('⚠', '↻ Seite neu laden', 'Laptop: npm run build', false)];
}

/** Neuer Screen blendet weich ein. Nur Deckkraft: transform auf den Screen würde position: fixed darin (Quer-Layouts,
 *  „Abbrechen“) für die Dauer verschieben. el()-Hüllen sind display: contents → deren Kinder animieren. */
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function fadeInScreen() {
  if (calm.matches) return;
  for (const c of app.children) {
    const boxes = (c as HTMLElement).style.display === 'contents' ? [...c.children] : [c];
    for (const b of boxes) b.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
  }
}

function pickScreen(): Screen {
  if (store.kicked) return ['kicked', () => buildKicked(rejoin)];
  if (store.editing || !store.name) return ['edit', () => buildEdit(afterEdit)];
  // Online (Tunnel/Cloud) bzw. Handy-Modus: kein Heim-WLAN im Spiel – dann nur „gleich weiter“
  const remote = handyMode() || !!store.state?.onlineUrl?.startsWith(location.origin);
  if (!socket.connected || !store.joined) {
    const held = holdScreen();
    if (held) return held;
  }
  if (!socket.connected) return ['offline', iconMessage('📶', 'Verbinde …', remote ? '' : 'Selbes WLAN wie der PC?', false)];
  const s = store.state;
  if (!store.joined && retryInLobby) return ['waitlobby', iconMessage('⏳', '', 'Spiel läuft – gleich bist du dabei', false)];
  if (!store.joined || !s) return ['joining', iconMessage('⏳', 'Beitreten …', '', false)];
  const vip = !!me()?.isVip;

  switch (s.phase) {
    case 'lobby':
      // Erster Beitritt dieses Handys: erst die kurze Handy-Übung (onboarding.ts), sonst das Lobby-Menü
      const ob = onboardingScreen();
      if (ob) return ob;
      // Arcade: Reiter „🕹️ Laufen“ – eigene Figur am Block-Turm auf dem TV (Stick, SPRUNG, SCHLAG)
      if (lobbyTab(vip) === 'walk') return ['lobby-walk', () => buildLobbyWalk(render)];
      return [`lobby-${vip}-${s.mode}-${s.mode === 'arcade' && s.arcadeVote ? 'vote' : ''}${s.handy ? '-handy' : ''}`, () => buildLobby(vip, () => ((store.editing = true), render()), render)];
    case 'board':
      return s.board ? withPrefix('b', pickBoard(s.board)) : waitMsg();
    case 'results':
      return s.results ? pickResults(s.results, vip || inCouple()) : waitMsg();
    case 'story':
      return s.date ? pickStory(s.date, vip || inCouple()) : waitMsg();
    case 'intro': {
      const it = s.intro;
      if (!it) return waitMsg();
      // Aufwärmrunde: echter Controller des Übungsspiels + BEREIT-Leiste (wer nicht mitübt, bekommt die Regelkarte)
      const m = s.mini;
      if (it.warm && m && m.kind === it.kind && knownKind(m.kind) && store.playerId && s.inGame?.includes(store.playerId)) {
        return pickWarmup(it, pickMini(m, vip), s.miniSeq ?? 0);
      }
      return pickIntro(it, vip);
    }
    case 'mini': {
      const m = s.mini;
      if (!m) return waitMsg();
      if (!knownKind(m.kind)) return outdatedScreen();
      if (!(store.playerId && s.players.some((p) => p.id === store.playerId))) return waitMsg();
      // Erst nach Spielstart zurückgekommen → diese Runde zuschauen (Handy-Modus: Spiele mit eigener Zuschauer-Ansicht
      // am Handy zeigen sie auch Nachzüglern – es gibt ja keinen TV)
      const liveWatch = s.handy && HANDY_LIVE_WATCH.has(m.kind);
      if (s.inGame && !s.inGame.includes(store.playerId) && !liveWatch) return ['watch', watchMsg('Nächstes Spiel: du')];
      return pickMini(m, vip);
    }
  }
  return outdatedScreen();
}

/** Handy-Modus: Spiele, deren Screen Zuschauer (nicht im Spiel) selbst mit Bild/Stand versorgt */
const HANDY_LIVE_WATCH = new Set<string>([
  'maler', 'stillepost', 'sekt', 'angeln', 'drache', 'blitz', 'stirn', 'kartoffel', 'maexchen', 'spion', 'entschaerfer', 'uboot', 'wolfrunde',
]);

/** Screen des laufenden Minispiels (auch für das Übungsspiel der Aufwärmrunde) */
function pickMini(m: PhoneMiniSnapshot, vip: boolean): Screen {
  switch (m.kind) {
    case 'flunky':
      return pickFlunky(m.state);
    case 'wwe':
      return pickWwe(m.state);
    case 'sprint':
      return pickSprint(m.state);
    case 'murder':
      return pickMurder(m.state, vip);
    case 'descent':
      return pickDescent(m.state);
    case 'rhythm':
      return pickRhythm(m.state, vip);
    case 'wrap':
      return pickWrap(m.state);
    case 'stars':
      return pickStars(m.state);
    case 'nhie':
      return pickNhie(m.state);
    case 'hilo':
      return pickBusfahrer(m.state);
    case 'bomb':
      return pickBomb(m.state);
    case 'kingscup':
      return pickKingsCup(m.state, vip);
    case 'sup':
      return pickSup(m.state);
    case 'tidy':
      return pickTidy(m.state);
    case 'flieger':
      return pickFlieger(m.state);
    case 'kurve':
      return pickKurve(m.state);
    case 'arena':
      return pickArena(m.state);
    case 'bowling':
      return pickBowling(m.state);
    case 'sekt':
      return pickSekt(m.state);
    case 'enten':
      return pickEnten(m.state);
    case 'ttt':
      return pickTtt(m.state);
    case 'verstecken':
      return pickVerstecken(m.state);
    case 'parcours':
      return pickParcours(m.state);
    case 'kart':
      return pickKart(m.state);
    case 'turm':
      return pickTurm(m.state);
    case 'igel':
      return pickIgel(m.state);
    case 'smash':
      return pickSmash(m.state);
    case 'stillepost':
      return pickStillepost(m.state, vip);
    case 'fangen':
      return pickFangen(m.state);
    case 'geist':
      return pickGeist(m.state);
    case 'grill':
      return pickGrill(m.state);
    case 'boule':
      return pickBoule(m.state);
    case 'sumo':
      return pickSumo(m.state);
    case 'kopfball':
    case 'kopfkorb':
      return pickKopfball(m.state);
    case 'tourist':
      return pickTourist(m.state);
    case 'sprueche':
      return pickSprueche(m.state, vip);
    case 'bogen':
      return pickBogen(m.state);
    case 'darts':
      return pickDarts(m.state);
    case 'golf':
      return pickGolf(m.state);
    case 'autoball':
      return pickAutoball(m.state);
    case 'werwolf':
      return pickWerwolf(m.state);
    case 'wolfrunde':
      return pickWolfrunde(m.state, vip);
    case 'pixel':
      return pickPixel(m.state, vip);
    case 'wpistole':
      return pickWpistole(m.state);
    case 'zauber':
      return pickZauber(m.state);
    case 'angeln':
      return pickAngeln(m.state);
    case 'koffer':
      return pickKoffer(m.state);
    case 'suess':
      return pickSuess(m.state);
    case 'spion':
      return pickSpion(m.state);
    case 'umzug':
      return pickUmzug(m.state);
    case 'wackel':
      return pickWackel(m.state);
    case 'funk':
      return pickFunk(m.state);
    case 'skisprung':
      return pickSkisprung(m.state);
    case 'teppich':
      return pickTeppich(m.state);
    case 'kugel':
      return pickKugel(m.state);
    case 'schaetz':
      return pickSchaetz(m.state, vip);
    case 'lexikon':
      return pickLexikon(m.state, vip);
    case 'lieder':
      return pickLieder(m.state, vip);
    case 'maexchen':
      return pickMaexchen(m.state);
    case 'werwars':
      return pickWerwars(m.state, vip);
    case 'band':
      return pickBand(m.state);
    case 'maler':
      return pickMaler(m.state);
    case 'uboot':
      return pickUboot(m.state);
    case 'auktion':
      return pickAuktion(m.state, vip);
    case 'drache':
      return pickDrache(m.state);
    case 'stirn':
      return pickStirn(m.state, vip);
    case 'geheimcode':
      return pickGeheimcode(m.state);
    case 'entschaerfer':
      return pickEntschaerfer(m.state);
    case 'blitz':
      return pickBlitz(m.state);
    case 'kartoffel':
      return pickKartoffel(m.state);
    case 'kletter':
      return pickKletter(m.state);
    case 'werbinich':
      return pickWerbinich(m.state, vip);
  }
  return outdatedScreen();
}

function inCouple() {
  return !!store.playerId && !!store.state?.date?.couple.includes(store.playerId);
}

function withPrefix(prefix: string, [key, build]: Screen): Screen {
  return [`${prefix}-${key}`, build];
}

function afterEdit() {
  if (socket.connected) join();
  render();
}

/** Der VIP kann jederzeit abbrechen und zurück in die Lobby. Wird bei jedem Render abgeglichen,
 *  weil sich der VIP-Status ändern kann, ohne dass der Screen neu gebaut wird (z. B. nach Wiederverbinden). */
function syncVipAbort() {
  const s = store.state;
  const show = !!s && store.joined && s.phase !== 'lobby' && !!me()?.isVip && !store.editing;
  const existing = app.querySelector<HTMLButtonElement>(':scope > button.abort');
  if (!show) return existing?.remove();
  if (existing) return;
  const b = el(`<button class="abort">Abbrechen</button>`).firstElementChild as HTMLButtonElement;
  b.addEventListener('click', () => {
    if (confirm('Spiel abbrechen?')) socket.emit('vip:lobby');
  });
  app.append(b);
}

type WakeSentinel = { released: boolean };
let wakeLock: WakeSentinel | null = null;
async function requestWakeLock() {
  if (wakeLock && !wakeLock.released) return;
  try {
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: string) => Promise<WakeSentinel> } }).wakeLock;
    wakeLock = (await wl?.request('screen')) ?? null;
  } catch {
    /* nur über HTTPS verfügbar – egal */
  }
}
// Der Browser gibt die Sperre frei, sobald die Seite verborgen war bzw. beim Vollbildwechsel → neu anfordern
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && store.joined) void requestWakeLock();
});
document.addEventListener('fullscreenchange', () => {
  if (store.joined) void requestWakeLock();
});

onKartRerender(() => render());
// Handy gedreht: Werte nachziehen; Darts/Golf berechnen ihre Größe einmalig → neu bauen (beim Drehen tippt niemand)
onRotate(() => {
  const k = store.state?.mini?.kind;
  if (store.state?.phase === 'mini' && (k === 'darts' || k === 'golf')) screenKey = '';
  render();
});
initVipPlayersButton();
initVipMenu();

// Countdowns etc. regelmäßig aktualisieren
setInterval(() => updater?.(), 250);

render();
