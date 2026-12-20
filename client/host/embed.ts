/**
 * TV-Bild am Handy (Handy-Modus, Stufe 2): Ohne TV zeigt jedes Handy die Phaser-Szene des laufenden Spiels selbst –
 * dieselben Szenen wie die TV-Seite (`sceneList.ts`), gefüttert mit dem vollen Stand, den der Server im Handy-Modus
 * mitschickt (`PhoneLive.tvMini`). Geladen wird das Modul erst bei Bedarf (`client/controller/miniTv.ts`, eigener
 * Vite-Chunk mit Phaser), die Steuerung bleibt der normale Handy-Screen darüber.
 *
 * Anders als am TV: keine Regelkarte/Aufwärm-Leiste/Ergebnis-Szene (zeigt das Handy selbst), kein Sprecher (jedes Handy
 * würde reden), keine Musik – nur die Effekt-Töne, sobald einmal getippt wurde und das Handy nicht stumm ist. Tasten
 * hört Phaser hier nicht (sonst fängt es Leertaste/Pfeile für Eingabefelder ab).
 */
import Phaser from 'phaser';
import { WORLD } from '../../shared/flunky';
import type { GameState } from '../../shared/types';
import { ALL_SCENES, SCENE_KEYS } from './sceneList';
import { setHostSocket, setState, setViewer } from './store';
import { hdFactor, installHd } from './hd';
import { setMuted, unlockMusic } from './music';
import { setSpeechOn } from './speech';

let game: Phaser.Game | null = null;
let currentKey = '';
let currentInst = -1;
let sleeping = false;

function boot(parent: HTMLElement) {
  const hd = hdFactor();
  installHd(hd);
  // Am Handy nie sprechen (das Gerät gehört dem Spieler, nicht der Runde)
  setSpeechOn(false);
  // Szenen melden sich manchmal beim Spiel (`host:mini`) – das darf nur der TV, am Handy verpuffen die Meldungen
  setHostSocket({ emit: () => undefined });
  game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: WORLD.W * hd,
    height: WORLD.H * hd,
    pixelArt: true,
    backgroundColor: '#1d1410',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    // Die Leinwand liegt unter dem Handy-Screen und bekommt keine Finger; Tasten nur auf dem Behälter (kommen nie an)
    input: { keyboard: { target: parent }, touch: false, mouse: false },
    banner: false,
    scene: ALL_SCENES,
  });
}

/** Effekt-Töne erst nach einer Berührung (Browser-Regel) – stumm, wenn der Spieler am Handy den Ton aus hat */
export function miniTvSound(on: boolean) {
  if (on) unlockMusic();
  setMuted(!on);
}

/**
 * Szene des laufenden Spiels zeigen (startet sie bei neuem Spiel bzw. neuer Instanz neu, sonst nur den Stand);
 * `viewer` = Spieler dieses Handys (Szenen mit einer Ansicht pro Team zeigen nur seine, `viewerId()` in `store.ts`)
 */
export function showMiniTv(parent: HTMLElement, s: GameState, viewer: string | null) {
  if (!s.mini) return;
  if (!game) boot(parent);
  const g = game!;
  if (sleeping) {
    g.loop.wake();
    sleeping = false;
  }
  const key = s.mini.kind;
  const inst = s.miniSeq ?? 0;
  setViewer(viewer);
  setState(s);
  if (key !== currentKey || inst !== currentInst) {
    currentKey = key;
    currentInst = inst;
    for (const k of SCENE_KEYS) if (k !== key) g.scene.stop(k);
    g.scene.start(key);
  }
}

/** Spiel vorbei/kein TV-Spiel mehr: Szene anhalten, Phaser schlafen legen (kein Akku-Verbrauch) */
export function hideMiniTv() {
  if (!game) return;
  if (currentKey) game.scene.stop(currentKey);
  currentKey = '';
  currentInst = -1;
  if (!sleeping) {
    game.loop.sleep();
    sleeping = true;
  }
}

/** Die Leinwand neu einpassen (Behälter hat seine Größe geändert: Drehen, Tastatur) */
export function refitMiniTv() {
  game?.scale.refresh();
}
