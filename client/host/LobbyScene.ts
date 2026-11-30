import Phaser from 'phaser';
import QRCode from 'qrcode';
import type { GameMode, GameState, MiniKind, PlayerPublic } from '../../shared/types';
import { ARCADE_KINDS, MINI_INFO } from '../../shared/games';
import { WORLD } from '../../shared/flunky';
import { LOBBY, LOBBY_CABINET_X, type LobbyHallState, type LobbyWalkState, lobbySlots } from '../../shared/lobby';
import * as O from '../art/objects';
import { CABINET_ACCENTS, CABINET_H, CABINET_SCREEN, CABINET_W, HALL, HALL_FLOOR_Y, cabinet, marquee, neonPanel, paintHall, qrKiosk } from '../art/arcadeHall';
import { bus, getState, joinUrlOf } from './store';
import { type Figure, figure } from './textures';
import { lookKey } from '../../shared/avatar';
import { GOLD, LIGHT, RED_INK, background, ensureTex, fitText, ink, layoutNameTags, nameTag, tagName, txt } from './ui';
import { drawSessionBoard } from './sessionBoard';
import { Juice } from './juice';
import { SelectionPanel } from './selectionPanel';
import { SnapBuffer, lerpJump } from './interp';
import { type SfxName, type SfxOpts, sfx } from './sfx';
import { addOnboardingBadge, onboardingLabel } from './onboardingBadge';
import { BoardPickCard, boardPickOf } from './stagePicker';

/** Bis 8 Spieler: 2 Reihen à 4; ab 9 Spielern: 2 Reihen à 6 im Zickzack (Platz für 12) */
const SLOTS = 8;
const SLOTS_MAX = 12;

/** Punkte unter den Namen: Spitzenreiter golden */
const GOLD_INK = '#ffd25e';
const SOFT = '#9ad6ff';

/** So viele Zeichen (8 px, Festbreite) passen auf das Laufband unten (316 px breit) */
const URL_CHARS = 38;

/** Automaten an der Rückwand: Mitten (x, gemeinsam mit dem Server), Unterkante steht auf der Bodenlinie */
const CABINET_X = LOBBY_CABINET_X;
const CABINET_BOTTOM = HALL_FLOOR_Y + 6;
/** Lichtfleck vor jedem Automaten = da hinstellen (Mitte der Zone, in der die Füße „davor“ stehen) */
const MAT_Y = (LOBBY.Y_MIN + LOBBY.ZONE_Y) / 2 + 1;
/** VIP-Krone über dem Kopf einer laufenden Figur (×1,25: Kopf endet ~26 px über den Füßen) */
const CROWN_DY = 32;

/**
 * Zwei Aufteilungen der Halle: `klassisch` (Party, Turnier, Trinken, Story, Leaderboard des Abends) wie bisher –
 * QR-Automat links, Spieler auf dem Teppich, Adresse auf dem Laufband. `auswahl` (Arcade): QR-Automat oben links,
 * die Spieler stehen in einer Reihe vor den Automaten, darunter die Spielauswahl als Neon-Tafel (`SelectionPanel`),
 * Adresse + „VIP … wählt“ in deren Fußzeile.
 */
type Layout = 'klassisch' | 'auswahl';
const layoutOf = (s: GameState | null): Layout => ((s?.mode ?? 'arcade') === 'arcade' && !s?.showBoard ? 'auswahl' : 'klassisch');

/** QR-Automat je Aufteilung (Pixel-Kasten ohne Füße) */
const KIOSK: Record<Layout, { x: number; y: number; w: number; h: number }> = {
  klassisch: { x: 10, y: 104, w: 124, h: 122 },
  auswahl: { x: 6, y: 14, w: 116, h: 116 },
};
/** Auswahl-Tafel (volle Breite unter dem Lauf-Streifen vor den Automaten) */
const PANEL = { x: 4, y: 140, w: 472, h: 128 };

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

/** Frei laufende Figur in der Arcade-Auswahl (Position vom Server, geglättet) */
interface Walker {
  fig: Figure;
  /** Namensschild (voll) und Kurzform (Initiale), falls es mit einem anderen Schild zusammenstößt */
  tag: Phaser.GameObjects.Container;
  short: Phaser.GameObjects.Container;
  /** Breite des vollen Schilds inkl. Punkte rechts daneben; Versatz seiner Mitte gegenüber der Figur */
  tagW: number;
  tagDx: number;
  lay: { dy: number; short: boolean };
  crown: Phaser.GameObjects.Image | null;
  online: boolean;
  /** Hüpfer-Zähler zuletzt gesehen (−1 = noch keiner) und Startzeit des eigenen Hüpfers (Szenenzeit) */
  hop: number;
  hopAt: number;
  at: number;
  x: number;
  y: number;
}

/**
 * Startseite als Arcade-Halle: Neon-Schild, Automaten an der Rückwand, deren Bildschirme durch die Minispiele blättern
 * (der Server wählt: getestete zuerst, passend zur Spielerzahl), die anwesenden Spieler stehen davor; QR-Automat links,
 * Adresse auf dem Laufband unten. In der Arcade-Auswahl laufen die Figuren frei herum (Stick am Handy): wer vor einem
 * Automaten steht, leuchtet ihn an und wünscht sich dessen Spiel (`server/lobbyHall.ts`).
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
  /** Arcade-Auswahl: laufende Figuren + Puffer der Server-Stände */
  private walkers = new Map<string, Walker>();
  private walkBuf = new SnapBuffer<LobbyWalkState>();
  /** Was außer den Positionen zuletzt gezeichnet wurde (Spielerliste = meta-Objekt, Modus, Stimmen) */
  private restPlayers: unknown = null;
  private restKey = '';
  /** Töne der Halle gedrosselt (viele Leute laufen gleichzeitig herum): Name → frühestens wieder ab (Szenenzeit) */
  private quietUntil = new Map<string, number>();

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
    this.layout = layoutOf(getState());
    this.juice = new Juice(this);

    background(this, 'hall', WORLD.W, WORLD.H, (p) => paintHall(p, WORLD.W, WORLD.H));

    // Automaten an der Rückwand – Bildschirm bekommt ein Spiel-Icon, Lichtschein auf den Boden (= Stehplatz davor)
    const s0 = getState();
    CABINET_X.forEach((x, i) => {
      const accent = CABINET_ACCENTS[i % CABINET_ACCENTS.length];
      const key = ensureTex(this, `cabinet_${i % CABINET_ACCENTS.length}`, () => cabinet(accent, i + 1));
      this.add.image(x, CABINET_BOTTOM, key).setOrigin(0.5, 1).setDepth(CABINET_BOTTOM);
      const top = CABINET_BOTTOM - 4 - CABINET_H;
      const sx = x - CABINET_W / 2 + CABINET_SCREEN.x + CABINET_SCREEN.w / 2;
      const sy = top + CABINET_SCREEN.y + CABINET_SCREEN.h / 2;
      const screenLight = this.add.rectangle(sx, sy, CABINET_SCREEN.w, CABINET_SCREEN.h, Phaser.Display.Color.HexStringToColor(accent).color, 0.16).setDepth(CABINET_BOTTOM + 1);
      const icon = txt(this, sx, sy + 1, '', { size: 16, origin: [0.5, 0.5], shadow: false }).setScale(0.8).setDepth(CABINET_BOTTOM + 2);
      const color = Phaser.Display.Color.HexStringToColor(accent).color;
      const glow = this.add.ellipse(x, MAT_Y, 40, 9, color, 0.14).setDepth(CABINET_BOTTOM - 1);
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
    this.spotLabel = this.add.container(0, 38, [this.spotLabelBg, this.spotLabelText]).setDepth(400).setAlpha(0);

    // Neon-Schild mit Lauflicht
    const mqA = this.add.image(150, 0, ensureTex(this, 'marquee_a', () => marquee(220, 36, 0))).setOrigin(0, 0).setDepth(500);
    const mqB = this.add.image(150, 0, ensureTex(this, 'marquee_b', () => marquee(220, 36, 1))).setOrigin(0, 0).setDepth(500).setVisible(false);
    this.time.addEvent({ delay: 420, loop: true, callback: () => (mqA.setVisible(!mqA.visible), mqB.setVisible(!mqA.visible)) });
    const glowTitle = txt(this, 260, 7, 'LAN-ABFAHRT', { size: 16, color: GOLD, shadow: false }).setDepth(501).setAlpha(0.45);
    glowTitle.setStroke(HALL.neonPink, 4);
    this.tweens.add({ targets: glowTitle, alpha: 0.85, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    txt(this, 260, 7, 'LAN-ABFAHRT', { size: 16, color: GOLD }).setDepth(502);
    this.subtitle = txt(this, 260, 25, MODE_TITLE.arcade, { color: HALL.neonCyan, shadow: false }).setDepth(502);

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
    if (this.layout === 'auswahl') {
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

  /** Rampenlicht auf Automat `i`: Lichtfleck größer, Icon hüpft, Schild mit dem Titel darüber (im Bild gehalten) */
  private showSpot(i: number) {
    const cab = this.cabinets[i];
    if (!cab) return;
    const prev = this.cabinets[this.spot];
    this.spot = i;
    if (prev && prev !== cab) this.glowCab(prev);
    this.glowCab(cab);
    this.tweens.add({ targets: cab.icon, scale: 1, duration: 260, yoyo: true, ease: 'Back.Out', onComplete: () => cab.icon.setScale(0.8) });

    // Titel-Schild über dem Automaten (innerhalb des Bildes halten)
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
    if (this.layout === 'auswahl' && s.lobby?.walk) this.walkBuf.push(s.lobby.walk.t, s.lobby.walk);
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

  /**
   * Arcade-Auswahl: Jede Figur läuft frei (Position vom Server über `walkBuf`, gezeichnet in `update()`) – Namensschild
   * unter den Füßen, Krone über dem VIP, Offline-Spieler grau; bis 6 Spieler stehen die Punkte von heute rechts am Schild.
   * Neu gebaut wird nur, wenn sich Spieler, Aussehen, VIP oder Punkte ändern – Laufen braucht keinen Neubau.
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
    // Schilder so breit, dass sie sich in der Startreihe nicht überdecken (Zickzack: zwei Abstände)
    const step = n > 1 ? slots[1].x - slots[0].x : 62;
    const tagW = n > 6 ? Math.min(60, 2 * step - 6) : Math.min(68, step - (scores ? 14 : 4));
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
        tag,
        short,
        tagW: board + ptsW,
        tagDx: ptsW / 2,
        lay: prev?.lay ?? { dy: 0, short: false },
        crown,
        online: p.connected,
        hop: prev?.hop ?? f?.[4] ?? -1,
        hopAt: prev?.hopAt ?? -Infinity,
        at: prev?.at ?? -1,
        x,
        y,
      });
    });
  }

  update() {
    if (!this.walkers.size) return;
    const smp = this.walkBuf.sample();
    if (!smp) return;
    const now = this.time.now;
    const occupied = new Set<number>();
    for (const [id, w] of this.walkers) {
      const b = smp.b.figs[id];
      if (!b) continue;
      const a = smp.a.figs[id] ?? b;
      w.x = lerpJump(a[0], b[0], smp.f, 24);
      w.y = lerpJump(a[1], b[1], smp.f, 24);
      // Hüpfer-Zähler gestiegen → hüpfen (der erste Stand nach dem Laden zählt nicht)
      if (b[4] !== w.hop) {
        if (w.hop >= 0 && b[4] > w.hop) this.startHop(w, true);
        w.hop = b[4];
      }
      const t = (now - w.hopAt) / LOBBY.HOP_MS;
      const air = t >= 0 && t < 1 ? Math.sin(Math.PI * t) * 9 : 0;
      const img = w.fig.getData('img') as Phaser.GameObjects.Sprite;
      img.setY(-air).setFlipX(b[2] < 0);
      w.fig.play(air ? 'jump' : b[5] ? 'walk' : 'idle');
      w.fig.setPosition(w.x, w.y).setDepth(200 + w.y);
      w.crown?.setPosition(w.x, w.y - CROWN_DY - air + Math.round(Math.sin(now / 300)));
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

  /**
   * Namensschilder unter den Füßen: stoßen zwei zusammen, rutscht eines eine Zeile hoch bzw. zeigt nur die Initiale
   * (`layoutNameTags`, mit Ruhe gegen Flackern) – vordere Figuren behalten ihr Schild, die hinteren weichen aus.
   */
  private layoutTags() {
    const list = [...this.walkers.values()];
    const res = layoutNameTags(list.map((w) => ({ x: w.x + w.tagDx, y: w.y + 2, w: w.tagW, ws: 20, prev: w.lay })));
    list.forEach((w, i) => {
      const r = res[i];
      w.lay = r;
      const depth = 340 + w.y / 10;
      w.tag.setVisible(!r.short).setPosition(w.x, w.y + 2 + r.dy).setDepth(depth);
      w.short.setVisible(r.short).setPosition(w.x, w.y + 2 + r.dy).setDepth(depth);
    });
  }

  /** Hüpfer (HÜPFEN am Handy bzw. Freudensprung bei einer Stimme) – mit Staubwölkchen bei der Landung */
  private startHop(w: Walker, sound: boolean) {
    w.hopAt = this.time.now;
    if (sound) this.hallSfx('hop', 'jump', 120, { vol: 0.22, x: w.x, pitch: 1.3 });
    this.time.delayedCall(LOBBY.HOP_MS, () => w.fig.active && this.juice.burst(w.x, w.y, 'puff', 3));
  }

  private arrive(i: number) {
    const cab = this.cabinets[i];
    if (!cab) return;
    const top = CABINET_BOTTOM - 4 - CABINET_H;
    this.juice.burst(cab.x, top + CABINET_SCREEN.y + CABINET_SCREEN.h / 2, 'spark', 5);
    this.hallSfx('arrive', 'coin', 700, { vol: 0.14, x: cab.x, pitch: 1.25 });
  }

  /** Ton der Halle, höchstens alle `gap` ms je Sorte – zwölf Leute, die herumlaufen, sollen nicht dauernd klimpern */
  private hallSfx(key: string, name: SfxName, gap: number, o: SfxOpts) {
    const now = this.time.now;
    if (now < (this.quietUntil.get(key) ?? 0)) return;
    this.quietUntil.set(key, now + gap);
    sfx(name, o);
  }

  /** Stimme abgegeben: Figur macht einen Freudensprung, das Wunsch-Icon steigt über ihr auf (den Automaten schaltet der Server) */
  private onVote(id: string, kind: MiniKind) {
    const w = this.walkers.get(id);
    if (!w) return;
    this.startHop(w, false);
    const head = w.y - CROWN_DY - 9;
    const icon = txt(this, w.x, head, MINI_INFO[kind].icon, { size: 16, origin: [0.5, 0.5], shadow: false }).setDepth(420).setScale(0.4);
    this.tweens.add({ targets: icon, scale: 1, duration: 220, ease: 'Back.Out' });
    this.tweens.add({ targets: icon, y: head - 14, alpha: 0, delay: 900, duration: 600, onComplete: () => icon.destroy() });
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
