import Phaser from 'phaser';
import QRCode from 'qrcode';
import type { GameMode, GameState, MiniKind, PlayerPublic } from '../../shared/types';
import { ARCADE_KINDS, MINI_INFO } from '../../shared/games';
import { WORLD } from '../../shared/flunky';
import {
  LOBBY,
  LOBBY_CABINET_X,
  LOBBY_GOAL,
  LOBBY_LIFT,
  LOBBY_PLATS,
  LOBBY_SIGN,
  type LobbyGoalEvent,
  type LobbyHallState,
  type LobbyRecord,
  type LobbyWalkState,
  POSE,
  lobbyLiftY,
  lobbySlots,
  lobbyTime,
} from '../../shared/lobby';
import * as O from '../art/objects';
import {
  CABINET_ACCENTS,
  CABINET_H,
  CABINET_SCREEN,
  CABINET_W,
  HALL,
  HALL_FLOOR_Y,
  cabinet,
  hallSpeaker,
  hallTrophy,
  liftPlatform,
  liftRail,
  marquee,
  neonPanel,
  neonShelf,
  paintHall,
  pixelBlock,
  qrKiosk,
} from '../art/arcadeHall';
import { bus, getState, joinUrlOf } from './store';
import { type Figure, figure } from './textures';
import { lookKey } from '../../shared/avatar';
import { GOLD, LIGHT, background, ensureTex, fitText, layoutNameTags, nameTag, tagName, txt } from './ui';
import { drawSessionBoard } from './sessionBoard';
import { Juice } from './juice';
import { SelectionPanel } from './selectionPanel';
import { SnapBuffer, lerpJump } from './interp';
import { type SfxName, type SfxOpts, sfx } from './sfx';
import { addOnboardingBadge, onboardingLabel } from './onboardingBadge';
import { BoardPickCard, boardPickOf } from './stagePicker';
import { serverNow } from '../timesync';

/** Bis 8 Spieler: 2 Reihen à 4; ab 9 Spielern: 2 Reihen à 6 im Zickzack (Platz für 12) */
const SLOTS = 8;
const SLOTS_MAX = 12;

/** Punkte unter den Namen: Spitzenreiter golden */
const GOLD_INK = '#ffd25e';
const SOFT = '#9ad6ff';

/** So viele Zeichen (8 px, Festbreite) passen auf das Laufband unten (316 px breit) */
const URL_CHARS = 38;

/** Automaten an der Rückwand: Unterkante steht auf der Bodenlinie. Klassisch wie früher verteilt, in der Auswahl dicht (Parkour an den Rändern) */
const CLASSIC_CABINET_X = [172, 226, 280, 334, 388, 442] as const;
const CABINET_BOTTOM = HALL_FLOOR_Y + 6;
/** Lichtfleck vor jedem Automaten: klassisch auf dem Teppich, in der Auswahl unter den Füßen (= hier hinstellen) */
const MAT_Y_CLASSIC = 114.5;
const MAT_Y = LOBBY.FLOOR_Y - 1;
/** VIP-Krone über dem Kopf einer laufenden Figur (Kopf endet 27 px über den Füßen) */
const CROWN_DY = 31;
/** Namensschilder in der Auswahl beginnen frühestens hier (rechts vom QR-Automaten) */
const TAG_LEFT = 124;
/** Rampenlicht-Schild in der Auswahl: unter den Bildschirmen (dort, wo Köpfe am Boden nie hinreichen) */
const SPOT_Y_WALK = 81;

/**
 * Zwei Aufteilungen der Halle: `klassisch` (Party, Turnier, Trinken, Story, Leaderboard des Abends) wie bisher –
 * QR-Automat links, Spieler auf dem Teppich, Adresse auf dem Laufband. `auswahl` (Arcade): QR-Automat oben links,
 * davor ein kleines Jump'n'Run (Figuren laufen, springen, klettern zum Pokal auf dem Neon-Schild), darunter die
 * Spielauswahl als Neon-Tafel (`SelectionPanel`), Adresse + „VIP … wählt“ in deren Fußzeile.
 */
type Layout = 'klassisch' | 'auswahl';
const layoutOf = (s: GameState | null): Layout => ((s?.mode ?? 'arcade') === 'arcade' && !s?.showBoard ? 'auswahl' : 'klassisch');

/** QR-Automat je Aufteilung (Pixel-Kasten ohne Füße) */
const KIOSK: Record<Layout, { x: number; y: number; w: number; h: number }> = {
  klassisch: { x: 10, y: 104, w: 124, h: 122 },
  auswahl: { x: 6, y: 14, w: 116, h: 116 },
};
/** Auswahl-Tafel (volle Breite unter der Halle) */
const PANEL = { x: 4, y: 140, w: 472, h: 128 };
/** Rekord-Schild oben links über dem Parkour (zwischen „Steuerung“-Knopf und Schild) */
const RECORD = { x: 92, y: 1, w: 112, h: 14 };

const MODE_TITLE: Record<GameMode, string> = { arcade: '~ ARCADE ~', party: '~ PARTY ~', turnier: '~ TURNIER ~', drink: '~ TRINKSPIEL ~', date: '~ STORY ~' };
const MODE_COLOR: Record<GameMode, string> = { arcade: HALL.neonCyan, party: HALL.neonGreen, turnier: HALL.neonYellow, drink: '#ff9a4a', date: HALL.neonPink };

/** Adresse in höchstens zwei Zeilen à `max` Zeichen – umbrechen vor „.“ oder nach „-“/„:“, notfalls hart */
function fitLines(text: string, max: number): string[] {
  if (text.length <= max) return [text];
  let cut = -1;
  for (let i = 1; i <= max; i++) if (text[i] === '.' || text[i - 1] === '-' || text[i - 1] === ':') cut = i;
  if (cut < 8) cut = max;
  const rest = text.slice(cut);
  return [text.slice(0, cut), rest.length > max ? `${rest.slice(0, max - 1)}…` : rest];
}

interface Cabinet {
  x: number;
  kind: MiniKind;
  icon: Phaser.GameObjects.Text;
  glow: Phaser.GameObjects.Ellipse;
  screenLight: Phaser.GameObjects.Rectangle;
  /** Solange jemand davorsteht: Neon-Rahmen um den Bildschirm + der ganze Automat leuchtet in seiner Farbe auf */
  frame: Phaser.GameObjects.Rectangle;
  beam: Phaser.GameObjects.Rectangle;
  occupied: boolean;
}

/** Figur im Jump'n'Run der Arcade-Auswahl (Position vom Server, geglättet) */
interface Walker {
  fig: Figure;
  img: Phaser.GameObjects.Sprite;
  shadow: Phaser.GameObjects.Ellipse;
  /** Namensschild (voll) und Kurzform (Initiale), falls es mit einem anderen Schild zusammenstößt */
  tag: Phaser.GameObjects.Container;
  short: Phaser.GameObjects.Container;
  /** Breite des vollen Schilds inkl. Punkte rechts daneben; Versatz seiner Mitte gegenüber der Figur */
  tagW: number;
  tagDx: number;
  lay: { dy: number; short: boolean };
  crown: Phaser.GameObjects.Image | null;
  online: boolean;
  /** Sprung-Zähler und Pose zuletzt gesehen (−1 = noch nichts) */
  jumps: number;
  pose: number;
  at: number;
  x: number;
  y: number;
}

/**
 * Startseite als Arcade-Halle: Neon-Schild, Automaten an der Rückwand, deren Bildschirme durch die Minispiele blättern
 * (der Server wählt: getestete zuerst, passend zur Spielerzahl), die anwesenden Spieler stehen davor; QR-Automat links,
 * Adresse auf dem Laufband unten. In der Arcade-Auswahl ist die Halle ein kleines Jump'n'Run (Stick + SPRUNG am Handy,
 * Physik auf dem Server, `server/lobbyHall.ts`): wer am Boden vor einem Automaten steht, leuchtet ihn an und wünscht
 * sich dessen Spiel; wer über Lautsprecher, Regal und Automaten-Dach (oder den Aufzug) bis zum Pokal auf dem Schild
 * klettert, bekommt Konfetti und seine Zeit – die beste des Abends steht oben links.
 */
export class LobbyScene extends Phaser.Scene {
  private playerLayer!: Phaser.GameObjects.Container;
  private qrLayer!: Phaser.GameObjects.Container;
  private urlText!: Phaser.GameObjects.Text;
  private urlPanel!: Phaser.GameObjects.Image;
  private urlPanelTall!: Phaser.GameObjects.Image;
  private hintText!: Phaser.GameObjects.Text;
  private renderedUrl = '';
  private renderedPlayers = '';
  private subtitle!: Phaser.GameObjects.Text;
  private cabinets: Cabinet[] = [];
  private spot = -1;
  private spotSeq = -1;
  private spotLabel!: Phaser.GameObjects.Container;
  private spotLabelBg!: Phaser.GameObjects.Image;
  private spotLabelText!: Phaser.GameObjects.Text;
  private layout: Layout = 'klassisch';
  private panel: SelectionPanel | null = null;
  /** Party-Modus: Brett-Wahl (Karte oben links, Laptop 1–4 / ← →) */
  private boardCard: BoardPickCard | null = null;
  private juice!: Juice;
  /** Arcade-Auswahl: Figuren + Puffer der Server-Stände */
  private walkers = new Map<string, Walker>();
  private walkBuf = new SnapBuffer<LobbyWalkState>();
  /** Was außer den Positionen zuletzt gezeichnet wurde (Spielerliste = meta-Objekt, Modus, Stimmen) */
  private restPlayers: unknown = null;
  private restKey = '';
  /** Töne der Halle gedrosselt (viele Leute springen gleichzeitig herum): Name → frühestens wieder ab (Szenenzeit) */
  private quietUntil = new Map<string, number>();
  /** Parkour: Aufzug, Pokal, Rekord-Schild; zuletzt gesehenes Ziel-Ereignis (−1 = noch keins gesehen) */
  private lift: Phaser.GameObjects.Image | null = null;
  private trophy: Phaser.GameObjects.Image | null = null;
  private record: Phaser.GameObjects.Container | null = null;
  private recordText: Phaser.GameObjects.Text | null = null;
  private recordKey = '';
  private goalSeen = -1;

  constructor() {
    super('lobby');
  }

  create() {
    // Szenen-Instanzen werden beim Neustart wiederverwendet → Zustand zurücksetzen
    this.renderedUrl = '';
    this.renderedPlayers = '';
    this.cabinets = [];
    this.spot = -1;
    this.spotSeq = -1;
    this.panel = null;
    this.boardCard = null;
    this.walkers = new Map();
    this.walkBuf = new SnapBuffer<LobbyWalkState>();
    this.restPlayers = null;
    this.restKey = '';
    this.quietUntil = new Map();
    this.lift = null;
    this.trophy = null;
    this.record = null;
    this.recordText = null;
    this.recordKey = '';
    this.goalSeen = -1;
    this.layout = layoutOf(getState());
    const walk = this.layout === 'auswahl';
    this.juice = new Juice(this);

    background(this, 'hall', WORLD.W, WORLD.H, (p) => paintHall(p, WORLD.W, WORLD.H));

    // Automaten an der Rückwand – Bildschirm bekommt ein Spiel-Icon, Lichtschein auf den Boden (= Stehplatz davor)
    const s0 = getState();
    const cabX = walk ? LOBBY_CABINET_X : CLASSIC_CABINET_X;
    const matY = walk ? MAT_Y : MAT_Y_CLASSIC;
    cabX.forEach((x, i) => {
      const accent = CABINET_ACCENTS[i % CABINET_ACCENTS.length];
      const key = ensureTex(this, `cabinet_${i % CABINET_ACCENTS.length}`, () => cabinet(accent, i + 1));
      this.add.image(x, CABINET_BOTTOM, key).setOrigin(0.5, 1).setDepth(CABINET_BOTTOM);
      const top = CABINET_BOTTOM - 4 - CABINET_H;
      const sx = x - CABINET_W / 2 + CABINET_SCREEN.x + CABINET_SCREEN.w / 2;
      const sy = top + CABINET_SCREEN.y + CABINET_SCREEN.h / 2;
      const screenLight = this.add.rectangle(sx, sy, CABINET_SCREEN.w, CABINET_SCREEN.h, Phaser.Display.Color.HexStringToColor(accent).color, 0.16).setDepth(CABINET_BOTTOM + 1);
      const icon = txt(this, sx, sy + 1, '', { size: 16, origin: [0.5, 0.5], shadow: false }).setScale(0.8).setDepth(CABINET_BOTTOM + 2);
      const color = Phaser.Display.Color.HexStringToColor(accent).color;
      const glow = this.add.ellipse(x, matY, 40, 9, color, 0.14).setDepth(CABINET_BOTTOM - 1);
      const frame = this.add.rectangle(sx, sy, CABINET_SCREEN.w + 4, CABINET_SCREEN.h + 4).setStrokeStyle(2, color, 1).setDepth(CABINET_BOTTOM + 3).setAlpha(0);
      const beam = this.add.rectangle(x, top + CABINET_H / 2, CABINET_W + 6, CABINET_H + 10, color, 0.3).setBlendMode(Phaser.BlendModes.ADD).setDepth(CABINET_BOTTOM + 1.5).setAlpha(0);
      this.tweens.add({ targets: screenLight, alpha: 0.3, duration: 900 + i * 130, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      const cab: Cabinet = { x, kind: s0?.lobby?.cabs[i] ?? ARCADE_KINDS[i], icon, glow, screenLight, frame, beam, occupied: false };
      icon.setText(MINI_INFO[cab.kind].icon);
      this.cabinets.push(cab);
    });

    // Rampenlicht: Schild mit dem Titel des gerade leuchtenden Automaten (Server wählt Automat und Spiel)
    this.spotLabelBg = this.add.image(0, 0, ensureTex(this, 'neon_label_8', () => neonPanel(8, 14))).setOrigin(0.5, 0);
    this.spotLabelText = txt(this, 0, 3, '', { color: LIGHT, shadow: false });
    this.spotLabel = this.add.container(0, walk ? SPOT_Y_WALK : 38, [this.spotLabelBg, this.spotLabelText]).setDepth(400).setAlpha(0);

    if (walk) this.buildParkour();
    else {
      // Neon-Schild mit Lauflicht
      const mqA = this.add.image(150, 0, ensureTex(this, 'marquee_a', () => marquee(220, 36, 0))).setOrigin(0, 0).setDepth(500);
      const mqB = this.add.image(150, 0, ensureTex(this, 'marquee_b', () => marquee(220, 36, 1))).setOrigin(0, 0).setDepth(500).setVisible(false);
      this.time.addEvent({ delay: 420, loop: true, callback: () => (mqA.setVisible(!mqA.visible), mqB.setVisible(!mqA.visible)) });
      const glowTitle = txt(this, 260, 7, 'LAN-ABFAHRT', { size: 16, color: GOLD, shadow: false }).setDepth(501).setAlpha(0.45);
      glowTitle.setStroke(HALL.neonPink, 4);
      this.tweens.add({ targets: glowTitle, alpha: 0.85, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      txt(this, 260, 7, 'LAN-ABFAHRT', { size: 16, color: GOLD }).setDepth(502);
    }
    this.subtitle = txt(this, 260, 25, MODE_TITLE.arcade, { color: HALL.neonCyan, shadow: false }).setDepth(502).setVisible(!walk);

    // QR-Code auf einem Automaten
    const k = KIOSK[this.layout];
    this.add.image(k.x, k.y, ensureTex(this, `qrkiosk_${k.w}_${k.h}`, () => qrKiosk(k.w, k.h))).setOrigin(0, 0).setDepth(240);
    this.qrLayer = this.add.container(0, 0).setDepth(241);

    this.playerLayer = this.add.container(0, 0).setDepth(300);
    if (this.layout === 'klassisch') this.boardCard = new BoardPickCard(this, 18, 14);

    this.urlPanel = this.add.image(150, 232, ensureTex(this, 'neon_panel_316_36', () => neonPanel(316, 36))).setOrigin(0, 0).setDepth(500);
    // Höheres Laufband für Adressen auf zwei Zeilen (TV bei Freunden über den Online-Tunnel)
    this.urlPanelTall = this.add.image(150, 225, ensureTex(this, 'neon_panel_316_43', () => neonPanel(316, 43))).setOrigin(0, 0).setDepth(500).setVisible(false);
    this.urlText = txt(this, 308, 240, '', { color: LIGHT, shadow: false }).setDepth(501);
    this.hintText = txt(this, 308, 252, '', { color: HALL.neonCyan, shadow: false }).setDepth(501);
    if (walk) {
      // Adresse und Hinweis stehen in der Fußzeile der Tafel
      for (const o of [this.urlPanel, this.urlPanelTall, this.urlText, this.hintText]) o.setVisible(false);
      this.panel = new SelectionPanel(this, PANEL, this.juice, (id, kind) => this.onVote(id, kind));
    }

    const onState = (s: GameState) => this.render(s);
    bus.on('state', onState);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', onState));

    const s = getState();
    if (s) this.render(s);
  }

  /**
   * Parkour der Arcade-Auswahl (Geometrie aus `shared/lobby.ts`): Lautsprecher, Neonregal und Pixelblock links,
   * Aufzug rechts, das Neon-Schild über den Automaten 2–5 mit dem Pokal obendrauf, Rekord-Schild oben links.
   * Bild-Oberkante = Oberkante der Plattform (die Füße stehen genau darauf).
   */
  private buildParkour() {
    const plat = (id: string) => LOBBY_PLATS.find((p) => p.id === id)!;
    const box = plat('box');
    this.add.image(box.x0, box.y, ensureTex(this, `hall_speaker_${box.x1 - box.x0}`, () => hallSpeaker(box.x1 - box.x0, box.h))).setOrigin(0, 0).setDepth(150);
    const shelf = plat('shelf');
    this.add.image(shelf.x0 - 1, shelf.y, ensureTex(this, `hall_shelf_${shelf.x1 - shelf.x0}`, () => neonShelf(shelf.x1 - shelf.x0 + 2, HALL.neonCyan))).setOrigin(0, 0).setDepth(150);
    const block = plat('block');
    const blockImg = this.add.image(block.x0 - 1, block.y, ensureTex(this, `hall_block_${block.x1 - block.x0}`, () => pixelBlock(block.x1 - block.x0 + 2, block.h))).setOrigin(0, 0).setDepth(150);
    this.tweens.add({ targets: blockImg, alpha: 0.85, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.inOut' });

    // Aufzug: Schiene an der Wand, Plattform fährt nach der Serverzeit (siehe `update`)
    const L = LOBBY_LIFT;
    const lx = (L.x0 + L.x1) / 2;
    this.add.image(lx - 2, L.top - 6, ensureTex(this, `hall_rail_${L.bottom - L.top + 6}`, () => liftRail(L.bottom - L.top + 6))).setOrigin(0, 0).setDepth(140);
    this.lift = this.add.image(L.x0 - 1, lobbyLiftY(serverNow()), ensureTex(this, `hall_lift_${L.x1 - L.x0}`, () => liftPlatform(L.x1 - L.x0 + 2))).setOrigin(0, 0).setDepth(150);

    // Neon-Schild (fest) mit Lauflicht – liegt über allem, Figuren stehen obendrauf
    const S = LOBBY_SIGN;
    const w = S.x1 - S.x0;
    const mqA = this.add.image(S.x0, S.y, ensureTex(this, `marquee_${w}_${S.h}_a`, () => marquee(w, S.h, 0))).setOrigin(0, 0).setDepth(500);
    const mqB = this.add.image(S.x0, S.y, ensureTex(this, `marquee_${w}_${S.h}_b`, () => marquee(w, S.h, 1))).setOrigin(0, 0).setDepth(500).setVisible(false);
    this.time.addEvent({ delay: 420, loop: true, callback: () => (mqA.setVisible(!mqA.visible), mqB.setVisible(!mqA.visible)) });
    const cx = (S.x0 + S.x1) / 2;
    const glowTitle = txt(this, cx, S.y + 4, 'LAN-ABFAHRT', { size: 16, color: GOLD, shadow: false }).setDepth(501).setAlpha(0.45);
    glowTitle.setStroke(HALL.neonPink, 4);
    this.tweens.add({ targets: glowTitle, alpha: 0.85, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    txt(this, cx, S.y + 4, 'LAN-ABFAHRT', { size: 16, color: GOLD }).setDepth(502);

    // Pokal obendrauf (Ziel) – glitzert ab und zu
    const G = LOBBY_GOAL;
    this.trophy = this.add.image(G.x, G.y, ensureTex(this, 'hall_trophy', hallTrophy)).setOrigin(0.5, 1).setDepth(190);
    this.tweens.add({ targets: this.trophy, y: G.y - 1, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    this.time.addEvent({ delay: 2600, loop: true, callback: () => this.juice.burst(G.x - 3 + Math.random() * 6, G.y - 11, 'spark', 2) });

    // Rekord des Abends (erst, wenn es einen gibt)
    const R = RECORD;
    const bg = this.add.image(0, 0, ensureTex(this, `neon_panel_${R.w}_${R.h}_gold`, () => neonPanel(R.w, R.h, HALL.neonYellow))).setOrigin(0, 0);
    this.recordText = txt(this, R.w / 2, 3, '', { color: GOLD_INK, shadow: false });
    this.record = this.add.container(R.x, R.y, [bg, this.recordText]).setDepth(505).setVisible(false);
  }

  /** Automaten und Rampenlicht wie vom Server: neues Spiel → Bildschirm flackert um, neuer Rampenlicht-Stand → Schild */
  private syncHall(h: LobbyHallState) {
    h.cabs.forEach((kind, i) => {
      const cab = this.cabinets[i];
      if (!cab || cab.kind === kind) return;
      cab.kind = kind;
      // Flackern: altes Icon aus, neues rein (vor einem besetzten Automaten = 🪙 umgeschaltet → Münz-Klimpern)
      this.tweens.add({ targets: cab.icon, alpha: 0, duration: 90, yoyo: true, repeat: 1, onYoyo: () => cab.icon.setText(MINI_INFO[kind].icon) });
      if (cab.occupied) this.hallSfx('switch', 'coin', 0, { vol: 0.3, x: cab.x });
    });
    if (h.spotSeq !== this.spotSeq) {
      this.spotSeq = h.spotSeq;
      this.showSpot(h.spot);
    }
  }

  /** Rampenlicht auf Automat `i`: Lichtfleck größer, Icon hüpft, Schild mit dem Titel (im Bild gehalten) */
  private showSpot(i: number) {
    const cab = this.cabinets[i];
    if (!cab) return;
    const prev = this.cabinets[this.spot];
    this.spot = i;
    if (prev && prev !== cab) this.glowCab(prev);
    this.glowCab(cab);
    this.tweens.add({ targets: cab.icon, scale: 1, duration: 260, yoyo: true, ease: 'Back.Out', onComplete: () => cab.icon.setScale(0.8) });

    // Titel-Schild über dem Automaten bzw. (Auswahl) unter seinem Bildschirm – innerhalb des Bildes halten
    const info = MINI_INFO[cab.kind];
    const title = info.title.length > 24 ? `${info.title.slice(0, 23)}…` : info.title;
    this.spotLabelText.setText(title);
    const w = Math.max(40, title.length * 8 + 10);
    this.spotLabelBg.setTexture(ensureTex(this, `neon_label_${w}`, () => neonPanel(w, 14)));
    fitText(this.spotLabelText, w - 6);
    // (Auswahl: nur zwischen den äußeren Automaten – links und rechts davon liegt der Parkour)
    const [left, right] = this.layout === 'auswahl' ? [LOBBY_CABINET_X[0] - 20, LOBBY_CABINET_X[LOBBY_CABINET_X.length - 1] + 20] : [150, WORLD.W - 4];
    const x = Phaser.Math.Clamp(cab.x, left + w / 2, right - w / 2);
    this.spotLabel.setAlpha(0);
    this.spotLabel.setX(x);
    this.tweens.add({ targets: this.spotLabel, alpha: 1, duration: 220, delay: 120 });
  }

  /** Lichtfleck vor dem Automaten: Rampenlicht größer, besetzt am hellsten (+ pulsierender Neon-Rahmen um den Bildschirm) */
  private glowCab(cab: Cabinet) {
    const spot = this.cabinets[this.spot] === cab;
    this.tweens.killTweensOf(cab.glow);
    this.tweens.add({ targets: cab.glow, alpha: cab.occupied ? 0.55 : spot ? 0.42 : 0.14, scaleX: cab.occupied ? 1.25 : spot ? 1.4 : 1, scaleY: cab.occupied ? 1.3 : 1, duration: 300 });
    this.tweens.killTweensOf([cab.frame, cab.beam]);
    if (cab.occupied) {
      cab.frame.setAlpha(1);
      cab.beam.setAlpha(1);
      this.tweens.add({ targets: [cab.frame, cab.beam], alpha: 0.45, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    } else this.tweens.add({ targets: [cab.frame, cab.beam], alpha: 0, duration: 250 });
  }

  private render(s: GameState) {
    // Modus gewechselt bzw. Leaderboard ein/aus → Halle in der anderen Aufteilung neu aufbauen
    if (layoutOf(s) !== this.layout) return void this.scene.restart();
    if (s.lobby) this.syncHall(s.lobby);
    this.boardCard?.render(boardPickOf(s));
    const walk = this.layout === 'auswahl' ? s.lobby?.walk : null;
    if (walk) {
      this.walkBuf.push(walk.t, walk);
      this.renderRecord(walk.best);
      this.checkGoal(walk.goal);
    }
    // Beim Laufen kommt der Zustand bis zu 20×/s – der Rest (Tafel, Schilder) nur, wenn sich außer den Positionen
    // etwas geändert hat: Spielerliste/Leaderboards (neues meta-Objekt), Modus, Leaderboard-Ansicht, Stimmen
    const rest = `${s.mode}|${s.showBoard}|${JSON.stringify(s.arcadeVote ?? null)}`;
    if (s.players === this.restPlayers && rest === this.restKey) return;
    this.restPlayers = s.players;
    this.restKey = rest;
    const url = joinUrlOf(s);
    if (url !== this.renderedUrl) this.renderQr(url);
    this.panel?.update(s);

    this.subtitle.setText(MODE_TITLE[s.mode] ?? MODE_TITLE.arcade).setColor(MODE_COLOR[s.mode] ?? HALL.neonCyan);
    const n = s.players.filter((p) => p.connected && !p.removed).length;
    const offMin = (p: GameState['players'][number]) => Math.floor((p.offlineMs ?? 0) / 60_000);
    this.hintText.setText(
      // (Arcade ohne Leaderboard hat die Auswahl-Tafel mit eigener Fußzeile – Abstimmung und Wünsche stehen dort)
      s.showBoard ? 'Leaderboard des Abends (L / VIP-Handy)' : n < 2 ? 'Scannt den QR-Code – mind. 2 Spieler!' : s.mode === 'turnier' ? 'Der VIP wählt am Handy eine Playlist!' : 'Der VIP wählt am Handy ein Spiel!',
    );

    // Startseite = die Spieler, die gerade da sind. Das Leaderboard des Abends (nur Anwesende) gibt es auf Wunsch
    // (L / VIP-Handy); in Arcade/Turnier stehen die Punkte von heute klein unter den Namen.
    const players = s.players.filter((p) => !p.removed);
    const scored = (s.mode === 'arcade' || s.mode === 'turnier') && s.session.rows.some((r) => r.points > 0);
    const scores = scored ? new Map(s.session.rows.map((r) => [r.id, r])) : null;
    const key =
      s.mode +
      players.map((p) => `${p.id}${p.connected}${p.isVip}${p.onboarding ? '🎓' : ''}${p.name}${lookKey(p.look)}${p.connected ? '' : offMin(p)}`).join('|') +
      (s.showBoard ? `S${JSON.stringify(s.session)}` : scores ? `P${s.session.rows.map((r) => `${r.id}:${r.rank}:${r.points}`).join('|')}` : '');
    if (key === this.renderedPlayers) return;
    this.renderedPlayers = key;

    if (this.layout === 'auswahl') return this.renderWalkers(players, scores);
    this.playerLayer.removeAll(true);
    if (s.showBoard) {
      drawSessionBoard(this, this.playerLayer, s.session, { x: 150, y: 42, w: 316, maxBottom: 228 }, { title: s.session.games ? undefined : 'LEADERBOARD HEUTE · NOCH LEER' });
      return;
    }
    const wide = players.length > SLOTS;
    for (let i = 0; i < (wide ? SLOTS_MAX : SLOTS); i++) {
      const p = players[i];
      const cols = wide ? 6 : 4;
      const col = i % cols;
      const row = Math.floor(i / cols);
      // Breit: Spalten abwechselnd versetzt, damit sich die Namensschilder nicht überlappen.
      // Vordere Reihe so hoch, dass „offline“/Punkte unter dem Namen noch über dem Laufband stehen.
      const x = wide ? 178 + col * 52 : 196 + col * 74 + (row % 2) * 18;
      const y = wide ? 114 + row * 80 + (col % 2) * 14 : 136 + row * 74;
      if (!p) {
        // Leerer Platz: Lichtfleck auf dem Teppich
        const ghost = this.add.ellipse(x, y - 2, 22, 7, 0xffffff, 0.06);
        this.playerLayer.add(ghost);
        continue;
      }
      const f = figure(this, p.look, x, y, 2);
      if (!p.connected) f.setAlpha(0.4);
      const img = f.getData('img') as Phaser.GameObjects.Image;
      this.tweens.add({ targets: img, y: -3, duration: 380 + i * 41, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      this.playerLayer.add(f);
      // Macht am Handy gerade die Handy-Übung → Sprechblase mit Doktorhut + „übt noch“ (onboardingBadge.ts)
      if (p.onboarding) addOnboardingBadge(this, f, 2);
      this.playerLayer.add(nameTag(this, x, y + 4, p.name.slice(0, 8), undefined, undefined, p.color));
      if (p.isVip) this.playerLayer.add(this.crown(x, y - 59));
      // Offline: grau + Hinweis (nach ein paar Minuten fliegt er automatisch raus)
      if (!p.connected) this.playerLayer.add(txt(this, x, y + 19, offMin(p) ? `offline ${offMin(p)}m` : 'offline', { color: '#ff8aa8' }));
      else if (p.onboarding) this.playerLayer.add(onboardingLabel(this, x, y + 19));
      else if (scores) {
        const r = scores.get(p.id);
        const lead = r?.rank === 1 && r.points > 0;
        this.playerLayer.add(txt(this, x, y + 19, `${r?.points ?? 0} Pkt`, { color: lead ? GOLD_INK : SOFT }));
      }
    }
  }

  /** Rekord des Abends oben links: „🏆 Name 3,1 s“ (erst, wenn es einen gibt) */
  private renderRecord(best: LobbyRecord | null) {
    if (!this.record || !this.recordText) return;
    const key = best ? `${best.id}|${best.name}|${best.ms}` : '';
    if (key === this.recordKey) return;
    this.recordKey = key;
    this.record.setVisible(!!best);
    if (!best) return;
    this.recordText.setText(`🏆 ${tagName(best.name).slice(0, 7)} ${lobbyTime(best.ms)}`);
    fitText(this.recordText, RECORD.w - 8);
  }

  /** Neues Ziel-Ereignis (Zähler gestiegen): Konfetti + Zeit, wenn die geglättete Figur den Pokal erreicht */
  private checkGoal(g: LobbyGoalEvent | null) {
    const n = g?.n ?? 0;
    if (this.goalSeen < 0) {
      // Erster Stand nach dem Laden: alte Ereignisse nicht nachfeiern
      this.goalSeen = n;
      return;
    }
    if (!g || n <= this.goalSeen) return;
    this.goalSeen = n;
    if (serverNow() - g.t > 5000) return;
    this.walkBuf.after(g.t, () => this.celebrate(g));
  }

  private celebrate(g: LobbyGoalEvent) {
    const G = LOBBY_GOAL;
    this.juice.burst(G.x, G.y - 10, 'confetti', g.rec ? 40 : 22);
    this.juice.burst(G.x, G.y - 8, 'spark', 8);
    this.hallSfx('goal', g.rec ? 'fanfare' : 'win', 400, { vol: g.rec ? 0.45 : 0.3, x: G.x });
    // Zeit neben dem Pokal (auf der Seite der Figur), nicht über dem goldenen Pokal
    const w = this.walkers.get(g.id);
    const side = (w?.x ?? G.x) < G.x ? -1 : 1;
    this.juice.float(G.x + side * 34, G.y - 20, lobbyTime(g.ms), g.rec ? GOLD_INK : LIGHT);
    if (this.trophy) {
      this.tweens.killTweensOf(this.trophy);
      this.trophy.setScale(1);
      this.tweens.add({ targets: this.trophy, scale: 1.5, duration: 180, yoyo: true, ease: 'Back.Out', onComplete: () => this.trophy?.setY(G.y) });
      this.tweens.add({ targets: this.trophy, y: G.y - 1, duration: 700, yoyo: true, repeat: -1, delay: 400, ease: 'Sine.inOut' });
    }
    if (g.rec && this.record) {
      // Neuer Rekord: Schild blitzt auf
      this.tweens.add({ targets: this.record, scale: 1.12, duration: 160, yoyo: true, repeat: 2, ease: 'Sine.inOut' });
      this.juice.burst(RECORD.x + RECORD.w / 2, RECORD.y + RECORD.h, 'confetti', 14);
    }
  }

  /**
   * Arcade-Auswahl: Jede Figur bewegt sich nach dem Server (`walkBuf`, gezeichnet in `update()`) – Namensschild
   * unter den Füßen, Krone über dem VIP, Offline-Spieler grau; bis 6 Spieler stehen die Punkte von heute rechts am Schild.
   * Neu gebaut wird nur, wenn sich Spieler, Aussehen, VIP oder Punkte ändern – Laufen und Springen brauchen keinen Neubau.
   */
  private renderWalkers(players: PlayerPublic[], scores: Map<string, GameState['session']['rows'][number]> | null) {
    const old = this.walkers;
    this.walkers = new Map();
    for (const w of old.values()) {
      w.fig.destroy();
      w.tag.destroy();
      w.short.destroy();
      w.crown?.destroy();
    }
    const n = players.length;
    const slots = lobbySlots(n);
    // Schilder so breit, dass sie sich in der Startreihe nicht überdecken
    const step = n > 1 ? slots[1].x - slots[0].x : 62;
    const tagW = Math.min(68, Math.max(20, step - (scores && n <= 6 ? 14 : 4)));
    const latest = this.walkBuf.latest?.figs ?? {};
    players.forEach((p, i) => {
      const prev = old.get(p.id);
      const f = latest[p.id];
      const x = prev?.x ?? f?.[0] ?? slots[i].x;
      const y = prev?.y ?? f?.[1] ?? slots[i].y;
      const fig = figure(this, p.look, x, y, LOBBY.SCALE).setDepth(200 + y);
      if (p.onboarding) addOnboardingBadge(this, fig, LOBBY.SCALE);
      const tag = nameTag(this, x, y + 2, p.name.slice(0, 8), undefined, tagW, p.color).setDepth(340 + y / 10);
      const board = (tag.list[0] as Phaser.GameObjects.Image).width;
      let ptsW = 0;
      if (scores && n <= 6 && p.connected) {
        const r = scores.get(p.id);
        const lead = r?.rank === 1 && r.points > 0;
        const pts = txt(this, board / 2 + 2, 2, String(r?.points ?? 0), { origin: [0, 0], color: lead ? GOLD_INK : SOFT });
        tag.add(pts);
        ptsW = pts.width + 2;
      }
      const short = nameTag(this, x, y + 2, tagName(p.name).charAt(0).toUpperCase(), undefined, undefined, p.color).setDepth(340 + y / 10).setVisible(false);
      if (!p.connected) {
        fig.setAlpha(0.4);
        tag.setAlpha(0.6);
        short.setAlpha(0.6);
      }
      const crown = p.isVip ? this.add.image(x, y - CROWN_DY, ensureTex(this, 'crown', O.crown)).setDepth(360) : null;
      this.walkers.set(p.id, {
        fig,
        img: fig.getData('img') as Phaser.GameObjects.Sprite,
        shadow: fig.list[0] as Phaser.GameObjects.Ellipse,
        tag,
        short,
        tagW: board + ptsW,
        tagDx: ptsW / 2,
        lay: prev?.lay ?? { dy: 0, short: false },
        crown,
        online: p.connected,
        jumps: prev?.jumps ?? f?.[4] ?? -1,
        pose: prev?.pose ?? f?.[5] ?? -1,
        at: prev?.at ?? -1,
        x,
        y,
      });
    });
  }

  update() {
    if (this.layout !== 'auswahl') return;
    const smp = this.walkers.size ? this.walkBuf.sample() : null;
    // Aufzug nach der Serverzeit (gleiche Uhr wie die Figuren, damit Mitfahrer nicht auf- und abwackeln)
    if (this.lift) this.lift.setY(Math.round(lobbyLiftY(smp ? this.walkBuf.time : serverNow() - 50)));
    if (!smp) return;
    const occupied = new Set<number>();
    for (const [id, w] of this.walkers) {
      const b = smp.b.figs[id];
      if (!b) continue;
      const a = smp.a.figs[id] ?? b;
      w.x = lerpJump(a[0], b[0], smp.f, 24);
      w.y = lerpJump(a[1], b[1], smp.f, 40);
      const pose = smp.f < 0.5 ? a[5] : b[5];
      // Absprung bzw. Kopf-Hopser (Zähler gestiegen): Ton, am Boden ein Staubwölkchen; Landung: Staub
      if (b[4] !== w.jumps) {
        if (w.jumps >= 0 && b[4] > w.jumps) this.onJump(id, w, w.pose === POSE.Air);
        w.jumps = b[4];
      }
      if (w.pose === POSE.Air && pose !== POSE.Air) this.juice.burst(w.x, w.y, 'puff', 3);
      w.pose = pose;
      const air = pose === POSE.Air;
      w.img.setFlipX(b[2] < 0);
      w.fig.play(air ? 'jump' : pose === POSE.Cheer ? 'cheer' : pose === POSE.Walk ? 'walk' : 'idle');
      w.shadow.setVisible(!air);
      w.fig.setPosition(w.x, w.y).setDepth(200 + w.y);
      w.crown?.setPosition(w.x, w.y - CROWN_DY + Math.round(Math.sin(this.time.now / 300)));
      // Vor einem Automaten angekommen: Funken am Bildschirm, leises Münz-Klimpern; Automat leuchtet, solange jemand da ist
      const at = w.online ? b[3] : -1;
      if (at !== w.at) {
        if (at >= 0) this.arrive(at);
        w.at = at;
      }
      if (at >= 0) occupied.add(at);
    }
    this.layoutTags();
    this.cabinets.forEach((cab, i) => {
      const o = occupied.has(i);
      if (o === cab.occupied) return;
      cab.occupied = o;
      this.glowCab(cab);
    });
  }

  /** Absprung (Ton gedrosselt, Staub am Boden) bzw. Kopf-Hopser (Plopp, die Figur darunter wird kurz gestaucht) */
  private onJump(id: string, w: Walker, inAir: boolean) {
    if (!inAir) {
      this.hallSfx('jump', 'jump', 110, { vol: 0.16, x: w.x, pitch: 1.3 });
      this.juice.burst(w.x, w.y, 'puff', 2);
      return;
    }
    this.hallSfx('boing', 'pop', 120, { vol: 0.3, x: w.x, pitch: 1.4 });
    for (const [oid, o] of this.walkers) {
      if (oid === id || Math.abs(o.x - w.x) > LOBBY.HEAD_DX + 2 || Math.abs(o.y - LOBBY.FIG_H - w.y) > 8) continue;
      this.tweens.killTweensOf(o.img);
      o.img.setScale(LOBBY.SCALE * 1.15, LOBBY.SCALE * 0.75);
      this.tweens.add({ targets: o.img, scaleX: LOBBY.SCALE, scaleY: LOBBY.SCALE, duration: 220, ease: 'Back.Out' });
    }
  }

  /**
   * Namensschilder unter den Füßen: stoßen zwei zusammen, rutscht eines eine Zeile hoch bzw. zeigt nur die Initiale
   * (`layoutNameTags`, mit Ruhe gegen Flackern) – untere Figuren behalten ihr Schild, die oberen weichen aus. Auf und
   * über dem Neon-Schild bleibt es weg (Schriftzug und Pokal bleiben frei).
   */
  private layoutTags() {
    const S = LOBBY_SIGN;
    // Auf und über dem Neon-Schild kein Schild (es läge über dem Schriftzug bzw. dem Pokal)
    const top = (w: Walker) => w.y < S.y + S.h + 4 && w.x > S.x0 - 8 && w.x < S.x1 + 8;
    const list = [...this.walkers.values()].filter((w) => {
      if (!top(w)) return true;
      w.tag.setVisible(false);
      w.short.setVisible(false);
      return false;
    });
    // Im Bild halten: nie über den QR-Code (links) und nicht über den rechten Rand hinaus
    const fit = (x: number, w: number) => Phaser.Math.Clamp(x, TAG_LEFT + w / 2, WORLD.W - 2 - w / 2);
    const res = layoutNameTags(list.map((w) => ({ x: fit(w.x + w.tagDx, w.tagW), y: w.y + 2, w: w.tagW, ws: 20, prev: w.lay })));
    list.forEach((w, i) => {
      const r = res[i];
      w.lay = r;
      const depth = 340 + w.y / 10;
      w.tag.setVisible(!r.short).setPosition(fit(w.x + w.tagDx, w.tagW) - w.tagDx, w.y + 2 + r.dy).setDepth(depth);
      w.short.setVisible(r.short).setPosition(fit(w.x, 20), w.y + 2 + r.dy).setDepth(depth);
    });
  }

  private arrive(i: number) {
    const cab = this.cabinets[i];
    if (!cab) return;
    const top = CABINET_BOTTOM - 4 - CABINET_H;
    this.juice.burst(cab.x, top + CABINET_SCREEN.y + CABINET_SCREEN.h / 2, 'spark', 5);
    this.hallSfx('arrive', 'coin', 700, { vol: 0.14, x: cab.x, pitch: 1.25 });
  }

  /** Ton der Halle, höchstens alle `gap` ms je Sorte – zwölf Leute, die herumspringen, sollen nicht dauernd klimpern */
  private hallSfx(key: string, name: SfxName, gap: number, o: SfxOpts) {
    const now = this.time.now;
    if (now < (this.quietUntil.get(key) ?? 0)) return;
    this.quietUntil.set(key, now + gap);
    sfx(name, o);
  }

  /** Stimme abgegeben: das Wunsch-Icon steigt über der Figur auf (den Automaten schaltet der Server) */
  private onVote(id: string, kind: MiniKind) {
    const w = this.walkers.get(id);
    if (!w) return;
    const head = Math.max(10, w.y - CROWN_DY - 6);
    const icon = txt(this, w.x, head, MINI_INFO[kind].icon, { size: 16, origin: [0.5, 0.5], shadow: false }).setDepth(420).setScale(0.4);
    this.tweens.add({ targets: icon, scale: 1, duration: 220, ease: 'Back.Out' });
    this.tweens.add({ targets: icon, y: head - 12, alpha: 0, delay: 900, duration: 600, onComplete: () => icon.destroy() });
  }

  private crown(x: number, y: number) {
    const key = ensureTex(this, 'crown', O.crown);
    const img = this.add.image(x, y, key).setScale(1);
    this.tweens.add({ targets: img, y: y - 2, duration: 600, yoyo: true, repeat: -1 });
    return img;
  }

  private renderQr(url: string) {
    this.renderedUrl = url;
    this.qrLayer.removeAll(true);
    // Lange Adressen (Online-Tunnel: …trycloudflare.com) auf zwei Zeilen, der Hinweis rutscht darunter
    const lines = fitLines(url.replace(/^https?:\/\//, '').replace(/\/$/, ''), URL_CHARS);
    const two = lines.length > 1;
    // Auswahl-Aufteilung: kein Laufband (Adresse steht in der Fußzeile der Tafel)
    const band = this.layout === 'klassisch';
    this.urlPanel.setVisible(band && !two);
    this.urlPanelTall.setVisible(band && two);
    this.urlText.setText(lines.join('\n')).setY(two ? 231 : 240);
    this.hintText.setY(two ? 255 : 252);

    const qr = QRCode.create(url, { errorCorrectionLevel: 'M' });
    const size = qr.modules.size;
    const k = KIOSK[this.layout];
    const cell = Math.max(2, Math.floor(Math.min(k.w - 20, k.h - 18) / (size + 2)));
    const total = (size + 2) * cell;
    const ox = k.x + Math.floor((k.w - total) / 2);
    const oy = k.y + Math.floor((k.h - total) / 2);
    const g = this.add.graphics();
    g.fillStyle(0xffffff).fillRect(ox, oy, total, total);
    g.fillStyle(Phaser.Display.Color.HexStringToColor(HALL.outline).color);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (qr.modules.get(x, y)) g.fillRect(ox + (x + 1) * cell, oy + (y + 1) * cell, cell, cell);
      }
    }
    this.qrLayer.add(g);
  }
}
