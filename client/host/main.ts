import '@fontsource/press-start-2p/400.css';
import Phaser from 'phaser';
import { io } from 'socket.io-client';
import type { GameLive, GameMeta, GameState, HostInfo } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { LobbyScene } from './LobbyScene';
import { BoardScene } from './BoardScene';
import { ResultsScene } from './ResultsScene';
import { FlunkyScene } from './FlunkyScene';
import { WweScene } from './WweScene';
import { SprintScene } from './SprintScene';
import { MurderScene } from './MurderScene';
import { TttScene } from './TttScene';
import { mergeLive, mergeMeta, setAtLaptop, setState, setHostSocket, setViaTunnel } from './store';
import { installHostControls } from './hostControls';
import { startTimeSync } from '../timesync';
import { connectMusic, setScene, unlockMusic } from './music';
import { isMusicMenuOpen, musicMenuScene, setupMusicMenu, toggleMusicMenu } from './musicMenu';
import { watchServerVersion } from '../version';
import { MINI_INFO, ORIENT_TEXT } from '../../shared/games';
import { DATE_SCENES } from './DateScenes';
import { DRINK_SCENES } from './DrinkScenes';
import { CONTROLLER_SCENES } from './ControllerScenes';
import { FliegerScene } from './FliegerScene';
import { KurveScene } from './KurveScene';
import { ArenaScene } from './ArenaScene';
import { BowlingScene } from './BowlingScene';
import { SektScene } from './SektScene';
import { BouleScene } from './BouleScene';
import { EntenScene } from './EntenScene';
import { VersteckScene } from './VersteckScene';
import { ParcoursScene } from './ParcoursScene';
import { KART_SCENES } from './KartScene';
import { TurmScene } from './TurmScene';
import { IgelScene } from './IgelScene';
import { SmashScene } from './SmashScene';
import { StillepostScene } from './StillepostScene';
import { FangenScene } from './FangenScene';
import { GeistScene } from './GeistScene';
import { initPlayersPanel } from './playersPanel';
import { initWelcome } from './welcome';
import { GrillScene } from './GrillScene';
import { SumoScene } from './SumoScene';
import { KOPF_SCENES } from './KopfballScene';
import { TouristScene } from './TouristScene';
import { SpruecheScene } from './SpruecheScene';
import { BogenScene } from './BogenScene';
import { ZauberScene } from './ZauberScene';
import { DartsScene } from './DartsScene';
import { GolfScene } from './GolfScene';
import { AutoballScene } from './AutoballScene';
import { WerwolfScene } from './WerwolfScene';
import { WolfrundeScene } from './WolfrundeScene';
import { PixelScene } from './PixelScene';
import { WpistoleScene } from './WpistoleScene';
import { AngelnScene } from './AngelnScene';
import { KingsCupScene } from './KingsCupScene';
import { KofferScene } from './KofferScene';
import { SuessScene } from './SuessScene';
import { SpionScene } from './SpionScene';
import { UmzugScene } from './UmzugScene';
import { WackelScene } from './WackelScene';
import { FunkScene } from './FunkScene';
import { IntroScene } from './IntroScene';
import { WarmupScene, isWarmup } from './WarmupScene';
import { PickFlashScene } from './PickFlashScene';
import { SchaetzScene } from './SchaetzScene';
import { LexikonScene } from './LexikonScene';
import { LiederScene } from './LiederScene';
import { WerwarsScene } from './WerwarsScene';
import { MaexScene } from './MaexScene';
import { SkisprungScene } from './SkisprungScene';
import { TeppichScene } from './TeppichScene';
import { KugelScene } from './KugelScene';
import { BandScene } from './BandScene';
import { MalerScene } from './MalerScene';
import { UbootScene } from './UbootScene';
import { AuktionScene } from './AuktionScene';
import { DracheScene } from './DracheScene';
import { ReplayScene } from './ReplayScene';
import { holdSceneSwitch, onHoldReleased, playBestOf, stopReplays } from './replay';
import { GeheimcodeScene } from './GeheimcodeScene';
import { EntschaerferScene } from './EntschaerferScene';
import { BlitzScene } from './BlitzScene';
import { KartoffelScene } from './KartoffelScene';
import { KletterScene } from './KletterScene';
import { WerbinichScene } from './WerbinichScene';
import { installBalanceBoard } from './balanceBoard';
import { hdFactor, installHd } from './hd';
import { remapSnapshotColors } from '../../shared/farbsicht';
import { ackState, deltaMemo, restoreLive, syncThrottle } from '../../shared/netdelta';
import { initFarbsichtTv, syncTvColorMode } from './farbsicht';

import { StirnScene } from './StirnScene';

const SCENE_KEYS = ['lobby', 'board', 'intro', 'results', 'flunky', 'wwe', 'sprint', 'murder', 'story', 'descent', 'rhythm', 'wrap', 'stars', 'nhie', 'hilo', 'bomb', 'kingscup', 'sup', 'tidy', 'flieger', 'kurve', 'arena', 'bowling', 'sekt', 'enten', 'ttt', 'verstecken', 'parcours', 'kart', 'turm', 'igel', 'smash', 'stillepost', 'fangen', 'geist', 'grill', 'boule', 'sumo', 'kopfball', 'kopfkorb', 'tourist', 'sprueche', 'werwolf', 'wolfrunde', 'pixel', 'bogen', 'darts', 'golf', 'autoball', 'wpistole', 'zauber', 'angeln', 'koffer', 'suess', 'spion', 'umzug', 'wackel', 'werwars', 'maexchen', 'schaetz', 'lexikon', 'lieder', 'funk', 'skisprung', 'teppich', 'kugel', 'maler', 'band', 'uboot', 'auktion', 'drache', 'stirn', 'geheimcode', 'entschaerfer', 'blitz', 'kartoffel', 'kletter', 'werbinich'];

/** Welche Phaser-Szene gehört zu welchem Zustand? */
function sceneKey(s: GameState): string {
  if (s.phase === 'mini' && s.mini) return s.mini.kind;
  // Aufwärmrunde: die echte Szene des Spiels (darüber die WarmupScene), sonst die Regelkarte (IntroScene)
  if (s.phase === 'intro') return isWarmup(s) ? s.mini!.kind : s.intro ? 'intro' : 'lobby';
  return s.phase === 'mini' ? 'lobby' : s.phase;
}

async function start() {
  // Pixel-Font laden, bevor Phaser Texte rendert (sonst Fallback-Font)
  await Promise.race([
    document.fonts.load('8px "Press Start 2P"'),
    new Promise((r) => setTimeout(r, 1500)),
  ]).catch(() => undefined);

  // Render-Auflösung ×2 (960 × 540) bei unveränderter Welt 480 × 270 – siehe hd.ts (?hd=1|2, Laptop-Steuerung)
  const hd = hdFactor();
  installHd(hd);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: WORLD.W * hd,
    height: WORLD.H * hd,
    pixelArt: true,
    backgroundColor: '#2d1b12',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: [LobbyScene, BoardScene, IntroScene, ResultsScene, FlunkyScene, WweScene, SprintScene, MurderScene, ...DATE_SCENES, ...DRINK_SCENES, KingsCupScene, ...CONTROLLER_SCENES, FliegerScene, KurveScene, ArenaScene, BowlingScene, SektScene, EntenScene, TttScene, VersteckScene, ParcoursScene, ...KART_SCENES, TurmScene, IgelScene, SmashScene, StillepostScene, FangenScene, GeistScene, GrillScene, BouleScene, SumoScene, ...KOPF_SCENES, TouristScene, SpruecheScene, WerwolfScene, WolfrundeScene, PixelScene, BogenScene, DartsScene, GolfScene, AutoballScene, WpistoleScene, ZauberScene, AngelnScene, KofferScene, SuessScene, SpionScene, UmzugScene, WackelScene, WerwarsScene, MaexScene, SchaetzScene, LexikonScene, LiederScene, FunkScene, SkisprungScene, TeppichScene, KugelScene, MalerScene, BandScene, UbootScene, AuktionScene, DracheScene, StirnScene, GeheimcodeScene, EntschaerferScene, BlitzScene, KartoffelScene, KletterScene, WerbinichScene, WarmupScene, PickFlashScene, ReplayScene],
  });

  let currentKey = '';
  /** Instanz des Minispiels, für die die laufende Szene gestartet wurde (Aufwärmrunde → echtes Spiel = Neustart) */
  let currentInst = -1;
  // Gleich per WebSocket (schneller, kein Polling-Umweg); nur wenn das scheitert, Polling als Notlösung
  const socket = io({ transports: ['websocket', 'polling'], tryAllTransports: true });
  startTimeSync(socket);
  initPlayersPanel(socket); // Panel „Spieler“ (Taste P)
  initWelcome(socket); // „Willkommen zurück“ für Spieler mit Profil (server/profiles.ts)
  connectMusic(socket);
  setHostSocket(socket);
  setupMusicMenu();
  watchServerVersion(socket);
  void import('./emotes').then((m) => m.initSpectatorOverlay()); // Emotes + Wetten der Zuschauer als DOM-Overlay über allen Szenen

  // Browser erlauben Ton erst nach einer Nutzeraktion → einmal klicken/Taste drücken
  const overlay = document.getElementById('sound');
  const unlock = () => {
    unlockMusic();
    overlay?.remove();
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', (e) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === 'm' || e.key === 'M') {
      // M öffnet das Musik-Menü (Lautstärke, Stumm, Bibliothek, Zuordnung)
      unlock();
      toggleMusicMenu();
      return;
    }
    if (e.key === 'Escape' && isMusicMenuOpen()) {
      // Nur das Menü schließen – nicht zusätzlich „Spiel abbrechen“ (Laptop-Steuerung) auslösen
      toggleMusicMenu(false);
      e.stopImmediatePropagation();
      return;
    }
    unlock();
  });
  socket.on('connect', () => socket.emit('host:hello'));
  // Steuer-Overlay nur, wenn die TV-Seite direkt am Laptop läuft (der Server prüft das)
  let controls = false;
  socket.on('host:info', (info: Partial<HostInfo>) => {
    setViaTunnel(!!info?.online);
    setAtLaptop(!!info?.local);
    if (info?.local && !controls) {
      controls = true;
      installHostControls(socket);
      // Balance Board (WebHID) nur am Laptop – dort hängt es per Bluetooth
      installBalanceBoard(socket);
    }
  });
  // Farbsicht-Modus (VIP/Laptop): Anzeige umstellen, bevor Szenen Farben lesen – ein Wechsel startet die Szene neu
  initFarbsichtTv(() => game.canvas);
  let metaSeen = false;
  // meta (selten) + state (laufend) → ein GameState für Szenen und Panels
  socket.on('meta', (m: GameMeta) => {
    if (syncTvColorMode(m.colorMode, { announce: metaSeen })) currentInst = Number.NaN;
    metaSeen = true;
    show(mergeMeta(m));
  });
  // Felder, die der Server nur als Änderung schickt (Waschbär-Bande: Krater, Wiederholung), wieder zusammensetzen –
  // fehlt etwas, ein Schlüsselbild anfordern (shared/netdelta.ts)
  const delta = deltaMemo();
  const syncOk = syncThrottle();
  socket.on('state', (l: GameLive) => {
    // Flusskontrolle (Ticket 6): sofort bestätigen – hing der TV, schickt der Server danach nur den neuesten Stand
    ackState(socket, l);
    if (restoreLive(delta, l) && syncOk()) socket.emit('host:mini', 'sync');
    remapSnapshotColors(l.mini);
    show(mergeLive(l));
  });

  // Highlights & Replays (replay.ts): Endet ein Spiel, während am TV noch die Wiederholung läuft, wartet der Wechsel
  // zum Ergebnis kurz (Handys und Server sind schon weiter). Vor der Siegerehrung einer Party/eines Turniers läuft
  // das Best of der Party. Höchstwartezeit, falls etwas hängt; jeder andere Wechsel (Abbruch, Nochmal …) sofort.
  let holdUntil = 0;
  let holdWaiting = false;
  /** Seit wann läuft die Party/das Turnier (Best of nur aus diesen Clips) */
  let partySince = 0;
  let bestOfFor = '';
  let lastShown: GameState | null = null;
  const ceremony = (s: GameState) => {
    const r = s.results;
    if (s.phase !== 'results' || !r?.final || !(s.partyActive || s.turnier) || r.sips || r.hearts !== undefined) return;
    const rk = JSON.stringify([r.title, r.subtitle]);
    if (rk === bestOfFor) return;
    bestOfFor = rk;
    stopReplays();
    if (!playBestOf({ since: partySince, title: s.turnier ? 'BEST OF DES TURNIERS' : 'BEST OF DER PARTY', min: 2 })) return;
    holdUntil = performance.now() + 90_000;
    // Turnier: das Ergebnis des letzten Spiels läuft schon – die Siegerehrung startet erst nach dem Best of neu
    if (currentKey === 'results') {
      game.scene.stop('results');
      currentKey = '';
    }
  };
  const holdFor = (key: string): boolean => {
    if (key !== 'results' || !holdSceneSwitch()) return false;
    if (!holdUntil) holdUntil = performance.now() + 6500;
    if (performance.now() > holdUntil) {
      stopReplays();
      return false;
    }
    if (!holdWaiting) {
      holdWaiting = true;
      const again = () => {
        if (!holdWaiting) return;
        holdWaiting = false;
        holdUntil = 0;
        if (lastShown) show(lastShown);
      };
      onHoldReleased(again);
      window.setTimeout(again, Math.max(0, holdUntil - performance.now()) + 50);
    }
    return true;
  };

  function show(s: GameState | null) {
    if (!s) return;
    lastShown = s;
    let key = sceneKey(s);
    if ((s.partyActive || s.turnier) && !partySince) partySince = Date.now();
    else if (!s.partyActive && !s.turnier) partySince = 0;
    ceremony(s);
    // Wiederholung bzw. Best of zu Ende schauen: alte Szene bleibt noch kurz stehen
    if (key !== currentKey) {
      if (holdFor(key)) key = currentKey;
      else {
        holdUntil = 0;
        if (key !== 'results') stopReplays();
      }
    }
    const inst = s.mini && key === s.mini.kind ? (s.miniSeq ?? 0) : key === currentKey ? currentInst : -1;
    setState(s);
    // Arcade: Spiel aus der Lobby gestartet → die gewählte Kachel kurz groß über Regelkarte/Aufwärmrunde (wartet auf nichts)
    const pick = currentKey === 'lobby' && key !== 'lobby' && s.mode === 'arcade' ? (s.intro?.kind ?? s.mini?.kind) : undefined;
    if (key !== currentKey || inst !== currentInst) {
      // Neue Instanz desselben Spiels (Aufwärmrunde → echtes Spiel, frische Übungsrunde): Szene neu starten, create() setzt zurück
      const music = key !== currentKey;
      currentKey = key;
      currentInst = inst;
      for (const k of SCENE_KEYS) if (k !== key) game.scene.stop(k);
      game.scene.start(key);
      if (music) {
        setScene(key);
        musicMenuScene(key);
      }
    }
    // Aufwärm-Leiste über der Spielszene
    if (isWarmup(s)) {
      if (!game.scene.isActive('warmup')) game.scene.run('warmup');
      game.scene.bringToTop('warmup');
    } else if (game.scene.isActive('warmup') || game.scene.isPaused('warmup')) game.scene.stop('warmup');
    if (pick) game.scene.run('pickflash', { kind: pick });
    if (game.scene.isActive('pickflash')) game.scene.bringToTop('pickflash');
    showOrientBanner(s);
  }

  // „📱↔ Handys QUER halten“ bzw. hochkant, 4 s unten mittig – nur wenn ein Minispiel OHNE Regelkarte startet
  // (Trinkspiel, Date Night, „Nochmal“); nach der Phase `intro` hat die IntroScene die Haltung schon gezeigt
  const orientTv = document.getElementById('orient-tv');
  let orientKind = '';
  let orientPrev = '';
  let orientTimer: number | undefined;
  const hideOrient = (now: boolean) => {
    clearTimeout(orientTimer);
    orientTv?.classList.toggle('now', now);
    orientTv?.classList.add('off');
  };
  function showOrientBanner(s: GameState) {
    const prev = orientPrev;
    orientPrev = s.phase;
    if (s.phase === 'results' || s.phase === 'board' || s.phase === 'lobby') hideOrient(true);
    const kind = s.phase === 'mini' && s.mini ? s.mini.kind : '';
    if (kind === orientKind) return;
    orientKind = kind;
    if (!kind || prev === 'intro') return;
    const info = MINI_INFO[kind as keyof typeof MINI_INFO];
    if (!orientTv || !info) return;
    const text = ORIENT_TEXT[info.orientation].replace('Handy ', 'Handys ').replace('Halte das Handy, wie du magst', 'Haltet die Handys, wie ihr mögt');
    orientTv.textContent = `${info.icon} ${info.title} · ${text}`;
    orientTv.classList.toggle('landscape', info.orientation === 'landscape');
    orientTv.classList.remove('off', 'now');
    clearTimeout(orientTimer);
    orientTimer = window.setTimeout(() => hideOrient(false), 4000);
  }
}

start();
