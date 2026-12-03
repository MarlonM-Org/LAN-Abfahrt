import Phaser from 'phaser';
import QRCode from 'qrcode';
import type { GameMode, GameState, Look, MiniKind, PlayerPublic } from '../../shared/types';
import { ARCADE_KINDS, MINI_INFO } from '../../shared/games';
import { WORLD } from '../../shared/flunky';
import {
  LAYER,
  LOBBY,
  LOBBY_GOAL,
  LOBBY_LADDERS,
  LOBBY_PLATS,
  LOBBY_RAFT,
  LOBBY_TOWER,
  LOBBY_UI,
  type LobbyGoalEvent,
  type LobbyHallState,
  type LobbyRecord,
  type LobbyWalkState,
  POSE,
  lobbyRaftX,
  lobbySlots,
  lobbyTime,
} from '../../shared/lobby';
import * as O from '../art/objects';
import { CABINET_ACCENTS, CABINET_H, CABINET_SCREEN, CABINET_W, HALL, HALL_FLOOR_Y, cabinet, hallTrophy, marquee, neonPanel, paintHall, qrKiosk } from '../art/arcadeHall';
import { BLOCK_D, blockRow, blockTree, cloudPix, fistPix, flagPix, impactPix, ladderPix, paintSky, raftPix, signPix, torchPix, towerPix, vinePix } from '../art/blockTower';
import { bus, getState, joinUrlOf } from './store';
import { type Figure, figure } from './textures';
import { AV_H, AV_W, drawAvatar, lookKey } from '../../shared/avatar';
import { GOLD, LIGHT, background, ensureTex, fitText, layoutNameTags, nameTag, tagName, txt } from './ui';
import { drawSessionBoard } from './sessionBoard';
import { Juice } from './juice';
import { SnapBuffer, lerpJump } from './interp';
import { type SfxName, type SfxOpts, sfx } from './sfx';
import { addOnboardingBadge, onboardingLabel } from './onboardingBadge';
import { BoardPickCard, boardPickOf } from './stagePicker';
import { serverNow } from '../timesync';
import { hintArrow } from './hinweis';

/** Bis 8 Spieler: 2 Reihen à 4; ab 9 Spielern: 2 Reihen à 6 im Zickzack (Platz für 12) */
const SLOTS = 8;
const SLOTS_MAX = 12;

/** Punkte unter den Namen: Spitzenreiter golden */
const GOLD_INK = '#ffd25e';
const SOFT = '#9ad6ff';

/** So viele Zeichen (8 px, Festbreite) passen auf das Laufband unten (316 px breit) */
const URL_CHARS = 38;

/** Automaten der klassischen Halle an der Rückwand: Unterkante steht auf der Bodenlinie */
const CLASSIC_CABINET_X = [172, 226, 280, 334, 388, 442] as const;
const CABINET_BOTTOM = HALL_FLOOR_Y + 6;
/** Lichtfleck vor jedem Automaten auf dem Teppich */
const MAT_Y_CLASSIC = 114.5;
/** VIP-Krone über dem Kopf einer laufenden Figur (Kopf endet 27 px über den Füßen) */
const CROWN_DY = 31;
/** Füße oben auf der Turmspitze (Mitte der schrägen Oberseite) */
const SUMMIT_Y = LOBBY_TOWER.top - LOBBY_TOWER.depth / 2;

/**
 * Zwei Aufteilungen: `klassisch` (Party, Turnier, Trinken, Story, Leaderboard des Abends) – Arcade-Halle mit QR-Automat
 * links, Spielern auf dem Teppich, Adresse auf dem Laufband. `turm` (Arcade): der ganze Bildschirm ist ein Jump'n'Run
 * am Block-Turm (feste Kamera), QR-Code klein oben rechts, Rekord oben links. Gewählt wird am Handy (VIP).
 */
type Layout = 'klassisch' | 'turm';
const layoutOf = (s: GameState | null): Layout => ((s?.mode ?? 'arcade') === 'arcade' && !s?.showBoard ? 'turm' : 'klassisch');

/** QR-Automat der klassischen Halle (Pixel-Kasten ohne Füße) */
const KIOSK = { x: 10, y: 104, w: 124, h: 122 };

const MODE_TITLE: Record<GameMode, string> = { arcade: '~ ARCADE ~', party: '~ PARTY ~', turnier: '~ TURNIER ~', drink: '~ TRINKSPIEL ~', date: '~ STORY ~' };
const MODE_COLOR: Record<GameMode, string> = { arcade: HALL.neonCyan, party: HALL.neonGreen, turnier: HALL.neonYellow, drink: '#ff9a4a', date: HALL.neonPink };

/** Tiefen am Turm: hinten (Teile, Figuren) < Turm < Geister (durch den Turm) < Ecken < vorn (Teile, Figuren) < Schilder */
const D = { back: 100, backFig: 150, tower: 200, ghostPath: 204, ghost: 206, both: 250, ladder: 255, front: 300, trophy: 310, fig: 400, tag: 500, ui: 600 } as const;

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
}

/** Figur am Turm (Position vom Server, geglättet) */
interface Walker {
  fig: Figure;
  img: Phaser.GameObjects.Sprite;
  shadow: Phaser.GameObjects.Ellipse;
  /** Klettern: Rückenansicht (2 Bilder) statt des Avatars */
  climb: Phaser.GameObjects.Image;
  climbKey: string;
  /** Hinter dem Turm: Umriss in der Spielerfarbe durch den Turm hindurch */
  ghost: Phaser.GameObjects.Sprite;
  /** Faust beim Schlag */
  fist: Phaser.GameObjects.Image;
  /** Namensschild (voll) und Kurzform (Initiale), falls es mit einem anderen Schild zusammenstößt */
  tag: Phaser.GameObjects.Container;
  short: Phaser.GameObjects.Container;
  tagW: number;
  tagDx: number;
  lay: { dy: number; short: boolean };
  crown: Phaser.GameObjects.Image | null;
  online: boolean;
  /** Zähler und Pose zuletzt gesehen (−1 = noch nichts) */
  jumps: number;
  pose: number;
  punches: number;
  hits: number;
  z: number;
  x: number;
  y: number;
}

/** Rückenansicht zum Klettern (2 Bilder: linkes/rechtes Bein hoch, Arme oben) – Schlüssel über `lookKey` */
function ensureClimbTex(scene: Phaser.Scene, look: Look): string {
  const key = `avclimb_${lookKey(look)}`;
  if (!scene.textures.exists(key)) {
    const c = document.createElement('canvas');
    c.width = AV_W * 2;
    c.height = AV_H;
    const ctx = c.getContext('2d')!;
    drawAvatar(ctx, look, 0, 0, 1, { view: 'back', arms: 'up', legs: 'liftL' });
    drawAvatar(ctx, look, AV_W, 0, 1, { view: 'back', arms: 'up', legs: 'liftR', dy: -1 });
    const tex = scene.textures.addCanvas(key, c)!;
    tex.add(0, 0, 0, 0, AV_W, AV_H);
    tex.add(1, 0, AV_W, 0, AV_W, AV_H);
  }
  return key;
}

/**
 * Startseite. Arcade: Jump'n'Run am Block-Turm (Stick + SPRUNG + SCHLAG am Handy, Physik auf dem Server,
 * `server/lobbyHall.ts`) – der Weg windet sich vorn und hinten um den Turm (hinten gedimmt, durch den Turm als Umriss),
 * oben wartet der Pokal: Konfetti, Zeit, Rekord des Abends oben links. Andere Modi und Leaderboard: die klassische
 * Arcade-Halle mit Automaten, Spielern auf dem Teppich und QR-Automat.
 */
export class LobbyScene extends Phaser.Scene {
  private playerLayer!: Phaser.GameObjects.Container;
  private qrLayer!: Phaser.GameObjects.Container;
  private urlText!: Phaser.GameObjects.Text;
  private urlPanel: Phaser.GameObjects.Image | null = null;
  private urlPanelTall: Phaser.GameObjects.Image | null = null;
  private hintText!: Phaser.GameObjects.Text;
  private renderedUrl = '';
  private renderedPlayers = '';
  private subtitle: Phaser.GameObjects.Text | null = null;
  private cabinets: Cabinet[] = [];
  private spot = -1;
  private spotSeq = -1;
  private spotLabel: Phaser.GameObjects.Container | null = null;
  private spotLabelBg: Phaser.GameObjects.Image | null = null;
  private spotLabelText: Phaser.GameObjects.Text | null = null;
  private layout: Layout = 'klassisch';
  /** Party-Modus: Brett-Wahl (Karte oben links, Laptop 1–4 / ← →) */
  private boardCard: BoardPickCard | null = null;
  private juice!: Juice;
  /** Turm: Figuren + Puffer der Server-Stände */
  private walkers = new Map<string, Walker>();
  private walkBuf = new SnapBuffer<LobbyWalkState>();
  /** Was außer den Positionen zuletzt gezeichnet wurde (Spielerliste = meta-Objekt, Modus, Stimmen) */
  private restPlayers: unknown = null;
  private restKey = '';
  /** Töne gedrosselt (viele Leute springen gleichzeitig herum): Name → frühestens wieder ab (Szenenzeit) */
  private quietUntil = new Map<string, number>();
  /** Turm: Floß, Pokal, Rekord-Schild, VIP-/Stimmen-Zeile, Maske für Umrisse hinter dem Turm */
  private raft: Phaser.GameObjects.Image | null = null;
  private trophy: Phaser.GameObjects.Image | null = null;
  private record: Phaser.GameObjects.Container | null = null;
  private recordText: Phaser.GameObjects.Text | null = null;
  private recordKey = '';
  private infoText: Phaser.GameObjects.Text | null = null;
  private towerMask: Phaser.Display.Masks.GeometryMask | null = null;
  /** Wippender Pfeil an der Treppe, bis heute jemand oben war */
  private startArrow: Phaser.GameObjects.Image | null = null;
  private goalSeen = -1;
  /** Stimmen beim letzten Stand (neue Stimme → Icon steigt über der Figur auf); null = noch keiner gesehen */
  private votesSeen: Record<string, MiniKind> | null = null;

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
    this.spotLabel = this.spotLabelBg = this.spotLabelText = null;
    this.subtitle = null;
    this.urlPanel = this.urlPanelTall = null;
    this.boardCard = null;
    this.walkers = new Map();
    this.walkBuf = new SnapBuffer<LobbyWalkState>();
    this.restPlayers = null;
    this.restKey = '';
    this.quietUntil = new Map();
    this.raft = null;
    this.trophy = null;
    this.record = null;
    this.recordText = null;
    this.recordKey = '';
    this.infoText = null;
    this.towerMask = null;
    this.startArrow = null;
    this.goalSeen = -1;
    this.votesSeen = null;
    this.layout = layoutOf(getState());
    this.juice = new Juice(this);

    if (this.layout === 'turm') this.buildTower();
    else this.buildClassic();

    const onState = (s: GameState) => this.render(s);
    bus.on('state', onState);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', onState));

    const s = getState();
    if (s) this.render(s);
  }

  // ---------------------------------------------------------------- Klassische Halle

  private buildClassic() {
    background(this, 'hall', WORLD.W, WORLD.H, (p) => paintHall(p, WORLD.W, WORLD.H));

    // Automaten an der Rückwand – Bildschirm bekommt ein Spiel-Icon, Lichtschein auf den Teppich
    const s0 = getState();
    CLASSIC_CABINET_X.forEach((x, i) => {
      const accent = CABINET_ACCENTS[i % CABINET_ACCENTS.length];
      const key = ensureTex(this, `cabinet_${i % CABINET_ACCENTS.length}`, () => cabinet(accent, i + 1));
      this.add.image(x, CABINET_BOTTOM, key).setOrigin(0.5, 1).setDepth(CABINET_BOTTOM);
      const top = CABINET_BOTTOM - 4 - CABINET_H;
      const sx = x - CABINET_W / 2 + CABINET_SCREEN.x + CABINET_SCREEN.w / 2;
      const sy = top + CABINET_SCREEN.y + CABINET_SCREEN.h / 2;
      const color = Phaser.Display.Color.HexStringToColor(accent).color;
      const screenLight = this.add.rectangle(sx, sy, CABINET_SCREEN.w, CABINET_SCREEN.h, color, 0.16).setDepth(CABINET_BOTTOM + 1);
      const icon = txt(this, sx, sy + 1, '', { size: 16, origin: [0.5, 0.5], shadow: false })
        .setScale(0.8)
        .setDepth(CABINET_BOTTOM + 2);
      const glow = this.add.ellipse(x, MAT_Y_CLASSIC, 40, 9, color, 0.14).setDepth(CABINET_BOTTOM - 1);
      this.tweens.add({ targets: screenLight, alpha: 0.3, duration: 900 + i * 130, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      const cab: Cabinet = { x, kind: s0?.lobby?.cabs[i] ?? ARCADE_KINDS[i], icon, glow, screenLight };
      icon.setText(MINI_INFO[cab.kind].icon);
      this.cabinets.push(cab);
    });

    // Rampenlicht: Schild mit dem Titel des gerade leuchtenden Automaten (Server wählt Automat und Spiel)
    this.spotLabelBg = this.add
      .image(
        0,
        0,
        ensureTex(this, 'neon_label_8', () => neonPanel(8, 14)),
      )
      .setOrigin(0.5, 0);
    this.spotLabelText = txt(this, 0, 3, '', { color: LIGHT, shadow: false });
    this.spotLabel = this.add.container(0, 38, [this.spotLabelBg, this.spotLabelText]).setDepth(400).setAlpha(0);

    // Neon-Schild mit Lauflicht
    const mqA = this.add
      .image(
        150,
        0,
        ensureTex(this, 'marquee_a', () => marquee(220, 36, 0)),
      )
      .setOrigin(0, 0)
      .setDepth(500);
    const mqB = this.add
      .image(
        150,
        0,
        ensureTex(this, 'marquee_b', () => marquee(220, 36, 1)),
      )
      .setOrigin(0, 0)
      .setDepth(500)
      .setVisible(false);
    this.time.addEvent({ delay: 420, loop: true, callback: () => (mqA.setVisible(!mqA.visible), mqB.setVisible(!mqA.visible)) });
    const glowTitle = txt(this, 260, 7, 'LAN-ABFAHRT', { size: 16, color: GOLD, shadow: false }).setDepth(501).setAlpha(0.45);
    glowTitle.setStroke(HALL.neonPink, 4);
    this.tweens.add({ targets: glowTitle, alpha: 0.85, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    txt(this, 260, 7, 'LAN-ABFAHRT', { size: 16, color: GOLD }).setDepth(502);
    this.subtitle = txt(this, 260, 25, MODE_TITLE.arcade, { color: HALL.neonCyan, shadow: false }).setDepth(502);

    // QR-Code auf einem Automaten
    const k = KIOSK;
    this.add
      .image(
        k.x,
        k.y,
        ensureTex(this, `qrkiosk_${k.w}_${k.h}`, () => qrKiosk(k.w, k.h)),
      )
      .setOrigin(0, 0)
      .setDepth(240);
    this.qrLayer = this.add.container(0, 0).setDepth(241);

    this.playerLayer = this.add.container(0, 0).setDepth(300);
    this.boardCard = new BoardPickCard(this, 18, 14);

    this.urlPanel = this.add
      .image(
        150,
        232,
        ensureTex(this, 'neon_panel_316_36', () => neonPanel(316, 36)),
      )
      .setOrigin(0, 0)
      .setDepth(500);
    // Höheres Laufband für Adressen auf zwei Zeilen (TV bei Freunden über den Online-Tunnel)
    this.urlPanelTall = this.add
      .image(
        150,
        225,
        ensureTex(this, 'neon_panel_316_43', () => neonPanel(316, 43)),
      )
      .setOrigin(0, 0)
      .setDepth(500)
      .setVisible(false);
    this.urlText = txt(this, 308, 240, '', { color: LIGHT, shadow: false }).setDepth(501);
    this.hintText = txt(this, 308, 252, '', { color: HALL.neonCyan, shadow: false }).setDepth(501);
  }

  /** Automaten und Rampenlicht wie vom Server: neues Spiel → Bildschirm flackert um, neuer Rampenlicht-Stand → Schild */
  private syncHall(h: LobbyHallState) {
    h.cabs.forEach((kind, i) => {
      const cab = this.cabinets[i];
      if (!cab || cab.kind === kind) return;
      cab.kind = kind;
      this.tweens.add({ targets: cab.icon, alpha: 0, duration: 90, yoyo: true, repeat: 1, onYoyo: () => cab.icon.setText(MINI_INFO[kind].icon) });
    });
    if (h.spotSeq !== this.spotSeq) {
      this.spotSeq = h.spotSeq;
      this.showSpot(h.spot);
    }
  }

  /** Rampenlicht auf Automat `i`: Lichtfleck größer, Icon hüpft, Schild mit dem Titel (im Bild gehalten) */
  private showSpot(i: number) {
    const cab = this.cabinets[i];
    if (!cab || !this.spotLabel || !this.spotLabelText || !this.spotLabelBg) return;
    const prev = this.cabinets[this.spot];
    this.spot = i;
    if (prev && prev !== cab) this.glowCab(prev);
    this.glowCab(cab);
    this.tweens.add({ targets: cab.icon, scale: 1, duration: 260, yoyo: true, ease: 'Back.Out', onComplete: () => cab.icon.setScale(0.8) });
    const info = MINI_INFO[cab.kind];
    const title = info.title.length > 24 ? `${info.title.slice(0, 23)}…` : info.title;
    this.spotLabelText.setText(title);
    const w = Math.max(40, title.length * 8 + 10);
    this.spotLabelBg.setTexture(ensureTex(this, `neon_label_${w}`, () => neonPanel(w, 14)));
    fitText(this.spotLabelText, w - 6);
    const x = Phaser.Math.Clamp(cab.x, 150 + w / 2, WORLD.W - 4 - w / 2);
    this.spotLabel.setAlpha(0);
    this.spotLabel.setX(x);
    this.tweens.add({ targets: this.spotLabel, alpha: 1, duration: 220, delay: 120 });
  }

  /** Lichtfleck vor dem Automaten: Rampenlicht größer */
  private glowCab(cab: Cabinet) {
    const spot = this.cabinets[this.spot] === cab;
    this.tweens.killTweensOf(cab.glow);
    this.tweens.add({ targets: cab.glow, alpha: spot ? 0.42 : 0.14, scaleX: spot ? 1.4 : 1, duration: 300 });
  }

  private renderClassic(s: GameState) {
    if (s.lobby) this.syncHall(s.lobby);
    this.boardCard?.render(boardPickOf(s));
    const rest = `${s.mode}|${s.showBoard}|${JSON.stringify(s.arcadeVote ?? null)}`;
    if (s.players === this.restPlayers && rest === this.restKey) return;
    this.restPlayers = s.players;
    this.restKey = rest;
    const url = joinUrlOf(s);
    if (url !== this.renderedUrl) this.renderClassicQr(url);

    this.subtitle?.setText(MODE_TITLE[s.mode] ?? MODE_TITLE.arcade).setColor(MODE_COLOR[s.mode] ?? HALL.neonCyan);
    const n = s.players.filter((p) => p.connected && !p.removed).length;
    const offMin = (p: GameState['players'][number]) => Math.floor((p.offlineMs ?? 0) / 60_000);
    this.hintText.setText(
      s.showBoard
        ? 'Leaderboard des Abends (L / VIP-Handy)'
        : n < 2
          ? 'Scannt den QR-Code – mind. 2 Spieler!'
          : s.mode === 'turnier'
            ? 'Der VIP wählt am Handy eine Playlist!'
            : 'Der VIP wählt am Handy ein Spiel!',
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
        this.playerLayer.add(this.add.ellipse(x, y - 2, 22, 7, 0xffffff, 0.06));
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

  private renderClassicQr(url: string) {
    this.renderedUrl = url;
    this.qrLayer.removeAll(true);
    // Lange Adressen (Online-Tunnel: …trycloudflare.com) auf zwei Zeilen, der Hinweis rutscht darunter
    const lines = fitLines(url.replace(/^https?:\/\//, '').replace(/\/$/, ''), URL_CHARS);
    const two = lines.length > 1;
    this.urlPanel?.setVisible(!two);
    this.urlPanelTall?.setVisible(two);
    this.urlText.setText(lines.join('\n')).setY(two ? 231 : 240);
    this.hintText.setY(two ? 255 : 252);
    const k = KIOSK;
    this.qrLayer.add(this.qrGraphics(url, k.x, k.y, k.w - 20, k.h - 18, k.w, k.h));
  }

  /** QR-Code als Grafik: so groß wie möglich (ganze Pixel pro Modul), mittig in den Kasten (x, y, w, h) */
  private qrGraphics(url: string, x: number, y: number, maxW: number, maxH: number, boxW: number, boxH: number) {
    const qr = QRCode.create(url, { errorCorrectionLevel: 'M' });
    const size = qr.modules.size;
    const cell = Math.max(2, Math.floor(Math.min(maxW, maxH) / (size + 2)));
    const total = (size + 2) * cell;
    const ox = x + Math.floor((boxW - total) / 2);
    const oy = y + Math.floor((boxH - total) / 2);
    const g = this.add.graphics();
    g.fillStyle(0xffffff).fillRect(ox, oy, total, total);
    g.fillStyle(Phaser.Display.Color.HexStringToColor(HALL.outline).color);
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) if (qr.modules.get(i, j)) g.fillRect(ox + (i + 1) * cell, oy + (j + 1) * cell, cell, cell);
    return g;
  }

  private crown(x: number, y: number) {
    const key = ensureTex(this, 'crown', O.crown);
    const img = this.add.image(x, y, key).setScale(1);
    this.tweens.add({ targets: img, y: y - 2, duration: 600, yoyo: true, repeat: -1 });
    return img;
  }

  // ---------------------------------------------------------------- Turm (Arcade)

  /**
   * Der Turm (Geometrie aus `shared/lobby.ts`): Himmel, Bäume, Wolken; hintere Teile gedimmt hinter dem Turm, ihre
   * verdeckten Stücke als Schatten-Umriss auf dem Turm; Ecken, Leiter, Ranke; vordere Teile über dem Turm; Floß, Pokal,
   * Fahne, Zinnen. Bild-Oberkante eines Blocks = Füße − halbe Schräge (die Füße stehen mitten auf der Oberseite).
   */
  private buildTower() {
    const T = LOBBY_TOWER;
    background(this, 'turm_sky', WORLD.W, WORLD.H, (p) => paintSky(p, WORLD.W, WORLD.H, LOBBY.FLOOR_Y));

    // Wolken ziehen langsam vorbei (die Kamera steht)
    [
      { y: 58, w: 64, s: 1, dur: 140_000, at: 0.15 },
      { y: 120, w: 48, s: 2, dur: 180_000, at: 0.62 },
      { y: 168, w: 80, s: 3, dur: 220_000, at: 0.35 },
    ].forEach((c) => {
      const img = this.add
        .image(
          0,
          c.y,
          ensureTex(this, `turm_cloud_${c.w}_${c.s}`, () => cloudPix(c.w, c.s)),
        )
        .setOrigin(0, 0)
        .setDepth(-500);
      const from = -c.w;
      const to = WORLD.W + 10;
      img.setX(from + (to - from) * c.at);
      this.tweens.add({
        targets: img,
        x: to,
        duration: c.dur * (1 - c.at),
        onComplete: () => {
          img.setX(from);
          this.tweens.add({ targets: img, x: to, duration: c.dur, repeat: -1 });
        },
      });
    });
    // Block-Bäume am Rand (Kulisse)
    this.add
      .image(
        4,
        LOBBY.FLOOR_Y + 2,
        ensureTex(this, 'turm_tree_3', () => blockTree(3)),
      )
      .setOrigin(0, 1)
      .setDepth(-400);
    this.add
      .image(
        432,
        LOBBY.FLOOR_Y + 2,
        ensureTex(this, 'turm_tree_8', () => blockTree(8)),
      )
      .setOrigin(0, 1)
      .setDepth(-400)
      .setScale(0.8);

    const tex = (p: (typeof LOBBY_PLATS)[number], dark: boolean) =>
      ensureTex(this, `turm_${p.mat}_${p.x1 - p.x0}_${p.h}_${dark ? 'd' : 'l'}`, () => blockRow(p.mat as 'gras', p.x1 - p.x0, p.h, { dark, seed: p.x0 }));
    for (const p of LOBBY_PLATS) {
      if (p.mat === 'turm') continue;
      const dark = p.z === LAYER.Back;
      const depth = dark ? D.back : p.z === LAYER.Both ? D.both : D.front;
      const img = this.add
        .image(p.x0, p.y - BLOCK_D / 2, tex(p, dark))
        .setOrigin(0, 0)
        .setDepth(depth);
      if (p.mat === 'schleim') this.tweens.add({ targets: img, scaleY: 0.94, y: img.y + 1, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    }

    // Turm: Vorderseite bis unter die Grasnarbe, schräge Oberseite (Spitze) und rechte Seite
    const th = LOBBY.FLOOR_Y + 3 - T.top;
    this.add
      .image(
        T.x0,
        T.top - T.depth,
        ensureTex(this, `turm_tower_${T.x1 - T.x0}_${th}`, () => towerPix(T.x1 - T.x0, th, T.depth)),
      )
      .setOrigin(0, 0)
      .setDepth(D.tower);
    // Fahne hinten rechts auf der Spitze
    const flagA = this.add
      .image(
        T.x1 + T.depth - 10,
        T.top - T.depth + 3,
        ensureTex(this, 'turm_flag_0', () => flagPix(0)),
      )
      .setOrigin(0, 1)
      .setDepth(D.tower + 1);
    this.time.addEvent({
      delay: 380,
      loop: true,
      callback: () => flagA.setTexture(ensureTex(this, `turm_flag_${flagA.getData('f') ? 0 : 1}`, () => flagPix(flagA.getData('f') ? 0 : 1))).setData('f', !flagA.getData('f')),
    });
    // Fackeln am Turm (flackern)
    for (const [x, y] of [
      [T.x0 + 6, 150],
      [T.x1 - 12, 176],
    ]) {
      const t = this.add
        .image(
          x,
          y,
          ensureTex(this, 'turm_torch_0', () => torchPix(0)),
        )
        .setOrigin(0.5, 1)
        .setDepth(D.tower + 1);
      const glow = this.add
        .ellipse(x, y - 9, 22, 22, 0xffb050, 0.12)
        .setDepth(D.tower + 1)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({ targets: glow, alpha: 0.05, scale: 0.85, duration: 260 + x, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      this.time.addEvent({
        delay: 200 + (x % 90),
        loop: true,
        callback: () => t.setTexture(ensureTex(this, `turm_torch_${t.getData('f') ? 0 : 1}`, () => torchPix(t.getData('f') ? 0 : 1))).setData('f', !t.getData('f')),
      });
    }

    // Maske = Umriss des Turms: dort erscheinen verdeckte hintere Wege und Figuren als Schatten bzw. Umriss
    const m = this.make.graphics({}, false);
    m.fillStyle(0xffffff).fillPoints(
      [
        new Phaser.Geom.Point(T.x0, T.top),
        new Phaser.Geom.Point(T.x0 + T.depth, T.top - T.depth),
        new Phaser.Geom.Point(T.x1 + T.depth, T.top - T.depth),
        new Phaser.Geom.Point(T.x1 + T.depth, LOBBY.FLOOR_Y + 3 - T.depth),
        new Phaser.Geom.Point(T.x1, LOBBY.FLOOR_Y + 3),
        new Phaser.Geom.Point(T.x0, LOBBY.FLOOR_Y + 3),
      ],
      true,
    );
    this.towerMask = m.createGeometryMask();
    // Verdeckter Weg hinten: dunkles Band mit gestrichelter heller Oberkante (nur auf dem Turm sichtbar)
    const path = this.add.graphics().setDepth(D.ghostPath).setMask(this.towerMask);
    for (const p of LOBBY_PLATS) {
      if (p.z !== LAYER.Back || p.mat === 'turm') continue;
      path.fillStyle(0x0c0818, 0.42).fillRect(p.x0, p.y - 3, p.x1 - p.x0, p.h + 5);
      path.fillStyle(0xffe9b0, 0.55);
      for (let x = p.x0; x < p.x1; x += 6) path.fillRect(x, p.y - 3, 3, 1);
    }
    // Vordere Bretter werfen einen Schatten auf den Turm (sie stehen sichtbar davor)
    const shade = this.add
      .graphics()
      .setDepth(D.tower + 0.5)
      .setMask(this.towerMask);
    for (const p of LOBBY_PLATS) if (p.z === LAYER.Front && p.mat !== 'turm') shade.fillStyle(0x0c0818, 0.3).fillRect(p.x0 + 3, p.y + 3 + p.h, p.x1 - p.x0, 5);

    // Leiter und Ranke (ragen oben etwas über den Ausstieg)
    for (const L of LOBBY_LADDERS) {
      const h = L.bottom - L.top + 10;
      const key = L.kind === 'leiter' ? ensureTex(this, `turm_ladder_${h}`, () => ladderPix(h)) : ensureTex(this, `turm_vine_${h}`, () => vinePix(h));
      this.add
        .image(L.x, L.top - 6, key)
        .setOrigin(0.5, 0)
        .setDepth(D.ladder);
    }

    // Floß (fährt nach der Serverzeit, siehe `update`)
    const R = LOBBY_RAFT;
    this.raft = this.add
      .image(
        lobbyRaftX(serverNow()),
        R.y - BLOCK_D / 2,
        ensureTex(this, `turm_raft_${R.w}`, () => raftPix(R.w)),
      )
      .setOrigin(0, 0)
      .setDepth(D.front);

    // Pokal mitten auf der Spitze – glitzert ab und zu
    const G = LOBBY_GOAL;
    this.trophy = this.add
      .image(G.x, G.y + 1, ensureTex(this, 'hall_trophy', hallTrophy))
      .setOrigin(0.5, 1)
      .setDepth(D.trophy);
    this.tweens.add({ targets: this.trophy, y: G.y, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    this.time.addEvent({ delay: 2600, loop: true, callback: () => this.juice.burst(G.x - 3 + Math.random() * 6, G.y - 11, 'spark', 2) });

    // Hier geht's los: Pfeil auf die erste Stufe (bis heute jemand oben war)
    const s1 = LOBBY_PLATS[0];
    this.startArrow = hintArrow(this, s1.x0 + 8, s1.y - 14, 'down').setDepth(D.tag - 2);

    // QR-Code oben rechts (Holzrahmen), Adresse und VIP-Zeile darunter
    const Q = LOBBY_UI.qr;
    this.add
      .image(
        Q.x,
        Q.y,
        ensureTex(this, `turm_sign_${Q.w}_${Q.h}`, () => signPix(Q.w, Q.h)),
      )
      .setOrigin(0, 0)
      .setDepth(D.ui);
    this.qrLayer = this.add.container(0, 0).setDepth(D.ui + 1);
    const A = LOBBY_UI.addr;
    this.urlText = txt(this, A.x + A.w, A.y, '', { origin: [1, 0], color: LIGHT }).setDepth(D.ui + 1);
    this.infoText = txt(this, A.x + A.w, A.y + 11, '', { origin: [1, 0], color: SOFT }).setDepth(D.ui + 1);

    // Rekord des Abends oben links (erst, wenn es einen gibt)
    const Rc = LOBBY_UI.record;
    const bg = this.add
      .image(
        0,
        0,
        ensureTex(this, `turm_sign_${Rc.w}_${Rc.h}`, () => signPix(Rc.w, Rc.h)),
      )
      .setOrigin(0, 0);
    this.recordText = txt(this, Rc.w / 2, 3, '', { color: GOLD_INK });
    this.record = this.add.container(Rc.x, Rc.y, [bg, this.recordText]).setDepth(D.ui).setVisible(false);
  }

  private render(s: GameState) {
    // Modus gewechselt bzw. Leaderboard ein/aus → in der anderen Aufteilung neu aufbauen
    if (layoutOf(s) !== this.layout) return void this.scene.restart();
    if (this.layout === 'klassisch') return this.renderClassic(s);
    const walk = s.lobby?.walk;
    if (walk) {
      this.walkBuf.push(walk.t, walk);
      this.renderRecord(walk.best);
      this.checkGoal(walk.goal);
      if (walk.goal && this.startArrow) {
        this.startArrow.destroy();
        this.startArrow = null;
      }
    }
    // Beim Laufen kommt der Zustand bis zu 20×/s – der Rest (QR, Schilder, Figuren-Bau) nur, wenn sich außer den
    // Positionen etwas geändert hat: Spielerliste/Leaderboards (neues meta-Objekt), Stimmen
    const rest = `${s.mode}|${JSON.stringify(s.arcadeVote ?? null)}`;
    if (s.players === this.restPlayers && rest === this.restKey) return;
    this.restPlayers = s.players;
    this.restKey = rest;
    const url = joinUrlOf(s);
    if (url !== this.renderedUrl) this.renderTowerQr(url);
    this.renderInfo(s);
    this.noteVotes(s);

    const players = s.players.filter((p) => !p.removed);
    const scored = s.session.rows.some((r) => r.points > 0);
    const scores = scored ? new Map(s.session.rows.map((r) => [r.id, r])) : null;
    const key =
      players.map((p) => `${p.id}${p.connected}${p.isVip}${p.onboarding ? '🎓' : ''}${p.name}${p.color}${lookKey(p.look)}`).join('|') +
      (scores ? `P${s.session.rows.map((r) => `${r.id}:${r.rank}:${r.points}`).join('|')}` : '');
    if (key === this.renderedPlayers) return;
    this.renderedPlayers = key;
    this.renderWalkers(players, scores);
  }

  /** QR-Code oben rechts (2 px pro Modul, rechtsbündig im Holzrahmen) und die Adresse darunter */
  private renderTowerQr(url: string) {
    this.renderedUrl = url;
    this.qrLayer.removeAll(true);
    const Q = LOBBY_UI.qr;
    this.qrLayer.add(this.qrGraphics(url, Q.x, Q.y, Q.w - 6, Q.h - 6, Q.w, Q.h));
    const A = LOBBY_UI.addr;
    this.urlText.setText(url.replace(/^https?:\/\//, '').replace(/\/$/, ''));
    fitText(this.urlText, A.w, 0.55);
  }

  /** Zeile unter der Adresse: wer wählt (VIP) und – bei „Alle dürfen wählen“ – die meistgewünschten Spiele */
  private renderInfo(s: GameState) {
    if (!this.infoText) return;
    const vip = s.players.find((p) => p.isVip && !p.removed);
    const counts = new Map<MiniKind, number>();
    for (const k of Object.values(s.arcadeVote?.votes ?? {})) counts.set(k, (counts.get(k) ?? 0) + 1);
    const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3);
    const wish = top.map(([k, c]) => `${MINI_INFO[k]?.icon ?? '?'}${c}`).join(' ');
    const who = vip ? `👑 ${tagName(vip.name).slice(0, 8)}` : '';
    this.infoText.setText(wish ? `${who} ♥ ${wish}`.trim() : vip ? `${who} wählt` : '');
    fitText(this.infoText, LOBBY_UI.addr.w, 0.6);
  }

  /** Neue Stimme aus der Liste: das Spiel-Icon steigt über der Figur auf (erst ab dem zweiten Stand) */
  private noteVotes(s: GameState) {
    const now = s.arcadeVote?.votes ?? {};
    const prev = this.votesSeen;
    this.votesSeen = { ...now };
    if (!prev) return;
    for (const [id, kind] of Object.entries(now)) {
      if (prev[id] === kind) continue;
      const w = this.walkers.get(id);
      if (!w) continue;
      const head = Math.max(10, w.y - CROWN_DY - 6);
      const icon = txt(this, w.x, head, MINI_INFO[kind]?.icon ?? '?', { size: 16, origin: [0.5, 0.5], shadow: false })
        .setDepth(D.tag + 20)
        .setScale(0.4);
      this.tweens.add({ targets: icon, scale: 1, duration: 220, ease: 'Back.Out' });
      this.tweens.add({ targets: icon, y: head - 12, alpha: 0, delay: 900, duration: 600, onComplete: () => icon.destroy() });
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
    fitText(this.recordText, LOBBY_UI.record.w - 8);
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
    this.juice.burst(G.x, G.y - 10, 'confetti', g.rec ? 44 : 24);
    this.juice.burst(G.x, G.y - 8, 'spark', 8);
    this.hallSfx('goal', g.rec ? 'fanfare' : 'win', 400, { vol: g.rec ? 0.45 : 0.3, x: G.x });
    // Zeit neben dem Pokal (auf der Seite der Figur), nicht über dem goldenen Pokal
    const w = this.walkers.get(g.id);
    const side = (w?.x ?? G.x) < G.x ? -1 : 1;
    this.juice.float(G.x + side * 34, G.y - 22, lobbyTime(g.ms), g.rec ? GOLD_INK : LIGHT);
    if (this.trophy) {
      this.tweens.killTweensOf(this.trophy);
      this.trophy.setScale(1).setY(G.y + 1);
      this.tweens.add({ targets: this.trophy, scale: 1.5, duration: 180, yoyo: true, ease: 'Back.Out' });
      this.tweens.add({ targets: this.trophy, y: G.y, duration: 700, yoyo: true, repeat: -1, delay: 400, ease: 'Sine.inOut' });
    }
    if (g.rec && this.record) {
      // Neuer Rekord: Schild blitzt auf
      this.tweens.add({ targets: this.record, scale: 1.12, duration: 160, yoyo: true, repeat: 2, ease: 'Sine.inOut' });
      const Rc = LOBBY_UI.record;
      this.juice.burst(Rc.x + Rc.w / 2, Rc.y + Rc.h, 'confetti', 14);
    }
  }

  /**
   * Figuren am Turm: jede bewegt sich nach dem Server (`walkBuf`, gezeichnet in `update()`) – Namensschild unter den
   * Füßen, Krone über dem VIP, Offline-Spieler grau; bis 6 Spieler stehen die Punkte von heute rechts am Schild.
   * Neu gebaut wird nur, wenn sich Spieler, Aussehen, Farbe, VIP oder Punkte ändern.
   */
  private renderWalkers(players: PlayerPublic[], scores: Map<string, GameState['session']['rows'][number]> | null) {
    const old = this.walkers;
    this.walkers = new Map();
    for (const w of old.values()) {
      w.fig.destroy();
      w.ghost.destroy();
      w.fist.destroy();
      w.tag.destroy();
      w.short.destroy();
      w.crown?.destroy();
    }
    const n = players.length;
    const slots = lobbySlots(n);
    const tagW = Math.min(68, Math.max(20, n > 8 ? 30 : n > 5 ? 44 : 60));
    const latest = this.walkBuf.latest?.figs ?? {};
    players.forEach((p, i) => {
      const prev = old.get(p.id);
      const f = latest[p.id];
      const x = prev?.x ?? f?.[0] ?? slots[i].x;
      const y = prev?.y ?? f?.[1] ?? slots[i].y;
      const fig = figure(this, p.look, x, y, LOBBY.SCALE).setDepth(D.fig + y / 1000);
      if (p.onboarding) addOnboardingBadge(this, fig, LOBBY.SCALE);
      const climbKey = ensureClimbTex(this, p.look);
      const climb = this.add.image(0, 0, climbKey, 0).setOrigin(0.5, 1).setVisible(false);
      fig.add(climb);
      const img = fig.getData('img') as Phaser.GameObjects.Sprite;
      const ghost = this.add.sprite(x, y, img.texture.key, 0).setOrigin(0.5, 1).setDepth(D.ghost).setAlpha(0.55).setTint(0xc8c0ff).setVisible(false);
      if (this.towerMask) ghost.setMask(this.towerMask);
      const fist = this.add
        .image(x, y, ensureTex(this, 'turm_fist', fistPix))
        .setDepth(D.fig + 1)
        .setVisible(false);
      const tag = nameTag(this, x, y + 2, p.name.slice(0, 8), undefined, tagW, p.color).setDepth(D.tag + y / 1000);
      const board = (tag.list[0] as Phaser.GameObjects.Image).width;
      let ptsW = 0;
      if (scores && n <= 6 && p.connected) {
        const r = scores.get(p.id);
        const lead = r?.rank === 1 && r.points > 0;
        const pts = txt(this, board / 2 + 2, 2, String(r?.points ?? 0), { origin: [0, 0], color: lead ? GOLD_INK : SOFT });
        tag.add(pts);
        ptsW = pts.width + 2;
      }
      const short = nameTag(this, x, y + 2, tagName(p.name).charAt(0).toUpperCase(), undefined, undefined, p.color)
        .setDepth(D.tag + y / 1000)
        .setVisible(false);
      if (!p.connected) {
        fig.setAlpha(0.4);
        tag.setAlpha(0.6);
        short.setAlpha(0.6);
      }
      const crown = p.isVip ? this.add.image(x, y - CROWN_DY, ensureTex(this, 'crown', O.crown)).setDepth(D.tag + 10) : null;
      this.walkers.set(p.id, {
        fig,
        img,
        shadow: fig.list[0] as Phaser.GameObjects.Ellipse,
        climb,
        climbKey,
        ghost,
        fist,
        tag,
        short,
        tagW: board + ptsW,
        tagDx: ptsW / 2,
        lay: prev?.lay ?? { dy: 0, short: false },
        crown,
        online: p.connected,
        jumps: prev?.jumps ?? f?.[4] ?? -1,
        pose: prev?.pose ?? f?.[5] ?? -1,
        punches: prev?.punches ?? f?.[6] ?? -1,
        hits: prev?.hits ?? f?.[7] ?? -1,
        z: prev?.z ?? f?.[3] ?? LAYER.Both,
        x,
        y,
      });
    });
  }

  update() {
    if (this.layout !== 'turm') return;
    const smp = this.walkers.size ? this.walkBuf.sample() : null;
    // Floß nach der Serverzeit (gleiche Uhr wie die Figuren, damit Mitfahrer nicht wackeln)
    if (this.raft) this.raft.setX(Math.round(lobbyRaftX(smp ? this.walkBuf.time : serverNow() - 50)));
    if (!smp) return;
    for (const [id, w] of this.walkers) {
      const b = smp.b.figs[id];
      if (!b) continue;
      const a = smp.a.figs[id] ?? b;
      w.x = lerpJump(a[0], b[0], smp.f, 24);
      w.y = lerpJump(a[1], b[1], smp.f, 40);
      const cur = smp.f < 0.5 ? a : b;
      const pose = cur[5];
      w.z = cur[3];
      // Zähler gestiegen: Absprung/Hopser, Schlag, Treffer (gehen auch bei ausgelassenen Ständen nicht verloren)
      if (b[4] !== w.jumps) {
        if (w.jumps >= 0 && b[4] > w.jumps) this.onJump(id, w, w.pose === POSE.Air || w.pose === POSE.Hurt);
        w.jumps = b[4];
      }
      if (b[6] !== w.punches) {
        if (w.punches >= 0 && b[6] > w.punches) this.onPunch(w, b[2]);
        w.punches = b[6];
      }
      if (b[7] !== w.hits) {
        if (w.hits >= 0 && b[7] > w.hits) this.onHit(w);
        w.hits = b[7];
      }
      if (w.pose === POSE.Air && pose !== POSE.Air && pose !== POSE.Climb) this.juice.burst(w.x, w.y, 'puff', 3);
      w.pose = pose;
      this.drawWalker(w, pose, b[2]);
    }
    this.layoutTags();
  }

  /**
   * Figur zeichnen: Pose → Animation (Klettern = Rückenansicht), Ebene → Tiefe; hinten zusätzlich der Umriss im Turm.
   * Oben auf der Spitze (gehört zur hinteren Ebene) steht man sichtbar – über der Turm-Oberkante verdeckt nichts.
   */
  private drawWalker(w: Walker, pose: number, face: number) {
    const climbing = pose === POSE.Climb;
    const back = w.z === LAYER.Back && w.y > SUMMIT_Y + 1;
    w.img.setVisible(!climbing);
    w.climb.setVisible(climbing);
    if (climbing) w.climb.setFrame(Math.floor(w.y / 5) % 2);
    else {
      w.img.setFlipX(face < 0);
      const anim = pose === POSE.Hurt ? 'hit' : pose === POSE.Punch ? 'jump' : pose === POSE.Air ? 'jump' : pose === POSE.Cheer ? 'cheer' : pose === POSE.Walk ? 'walk' : 'idle';
      w.fig.play(anim);
    }
    w.shadow.setVisible(pose !== POSE.Air && !climbing && pose !== POSE.Hurt);
    w.fig.setPosition(w.x, w.y).setDepth((back ? D.backFig : D.fig) + w.y / 1000);
    w.crown?.setPosition(w.x, w.y - CROWN_DY + Math.round(Math.sin(this.time.now / 300))).setAlpha(back ? 0.6 : 1);
    // Hinten: Umriss in der Spielerfarbe, nur dort sichtbar, wo der Turm die Figur verdeckt
    w.ghost.setVisible(back && w.online);
    if (back && w.online) {
      const src = climbing ? w.climb : w.img;
      w.ghost
        .setTexture(src.texture.key, src.frame.name)
        .setFlipX(!climbing && face < 0)
        .setPosition(w.x, w.y);
    }
    if (w.fist.visible)
      w.fist
        .setPosition(w.x + face * 10, w.y - 15)
        .setFlipX(face < 0)
        .setDepth((back ? D.backFig : D.fig) + 0.5);
  }

  /** Absprung (Ton gedrosselt, Staub) bzw. Kopf-Hopser/Schleim (Plopp, die Figur darunter wird kurz gestaucht) */
  private onJump(id: string, w: Walker, inAir: boolean) {
    const onSlime = LOBBY_PLATS.some((p) => p.mat === 'schleim' && Math.abs(p.y - w.y) < 4 && w.x >= p.x0 - 4 && w.x <= p.x1 + 4);
    if (onSlime) {
      this.hallSfx('slime', 'pop', 120, { vol: 0.35, x: w.x, pitch: 0.7 });
      this.juice.burst(w.x, w.y, 'splash', 4);
      return;
    }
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

  /** Schlag: Faust schnellt vor (kurz sichtbar), Wusch */
  private onPunch(w: Walker, face: number) {
    this.hallSfx('punch', 'whoosh', 80, { vol: 0.22, x: w.x, pitch: 1.5 });
    w.fist
      .setVisible(true)
      .setAlpha(1)
      .setScale(0.8)
      .setPosition(w.x + face * 6, w.y - 15);
    this.tweens.killTweensOf(w.fist);
    this.tweens.add({ targets: w.fist, scale: 1.4, duration: 90, ease: 'Back.Out' });
    this.tweens.add({ targets: w.fist, alpha: 0, delay: LOBBY.PUNCH_MS - 60, duration: 60, onComplete: () => w.fist.setVisible(false) });
  }

  /** Getroffen: Treffer-Stern, Funken, „Plopp“, Figur blitzt kurz weiß */
  private onHit(w: Walker) {
    this.hallSfx('hit', 'hit', 90, { vol: 0.35, x: w.x });
    this.juice.burst(w.x, w.y - 16, 'spark', 7);
    const star = this.add
      .image(w.x, w.y - 16, ensureTex(this, 'turm_impact', impactPix))
      .setDepth(D.tag - 1)
      .setScale(0.4);
    this.tweens.add({ targets: star, scale: 1.1, angle: 30, duration: 120, ease: 'Back.Out' });
    this.tweens.add({ targets: star, alpha: 0, delay: 160, duration: 140, onComplete: () => star.destroy() });
    w.img.setTintFill(0xffffff);
    w.climb.setTintFill(0xffffff);
    this.time.delayedCall(90, () => {
      w.img.clearTint();
      w.climb.clearTint();
    });
  }

  /**
   * Namensschilder unter den Füßen: stoßen zwei zusammen, rutscht eines eine Zeile hoch bzw. zeigt nur die Initiale
   * (`layoutNameTags`, mit Ruhe gegen Flackern). Hinten (hinter dem Turm) etwas blasser. Nie über QR-Code oder Rekord.
   */
  private layoutTags() {
    const list = [...this.walkers.values()];
    const fit = (x: number, w: number) => Phaser.Math.Clamp(x, 2 + w / 2, WORLD.W - 2 - w / 2);
    const res = layoutNameTags(list.map((w) => ({ x: fit(w.x + w.tagDx, w.tagW), y: w.y + 2, w: w.tagW, ws: 20, prev: w.lay })));
    list.forEach((w, i) => {
      const r = res[i];
      w.lay = r;
      const depth = D.tag + w.y / 1000;
      const a = !w.online ? 0.6 : w.z === LAYER.Back && w.y > SUMMIT_Y + 1 ? 0.75 : 1;
      w.tag
        .setVisible(!r.short)
        .setPosition(fit(w.x + w.tagDx, w.tagW) - w.tagDx, w.y + 2 + r.dy)
        .setDepth(depth)
        .setAlpha(a);
      w.short
        .setVisible(r.short)
        .setPosition(fit(w.x, 20), w.y + 2 + r.dy)
        .setDepth(depth)
        .setAlpha(a);
    });
  }

  /** Ton, höchstens alle `gap` ms je Sorte – zwölf Leute, die herumspringen, sollen nicht dauernd klimpern */
  private hallSfx(key: string, name: SfxName, gap: number, o: SfxOpts) {
    const now = this.time.now;
    if (now < (this.quietUntil.get(key) ?? 0)) return;
    this.quietUntil.set(key, now + gap);
    sfx(name, o);
  }
}
