import Phaser from 'phaser';
import type { BoardAward, BoardDuel, BoardFx, BoardRoulette, BoardState, GameState, MiniKind, MiniTeams, Point, Team } from '../../shared/types';
import { BOARD_TIMING, DUEL_PENALTY, FINALE_COCKTAILS, FINALE_KINDS, ITEM_INFO, KURZFORM, MINI_INFO, boardMinutes, miniInspired, teamHandicap } from '../../shared/games';
import { type BoardDef, boardDef } from '../../shared/boards';
import { TEAM_INFO, WORLD } from '../../shared/flunky';
import { C } from '../art/palette';
import * as O from '../art/objects';
import { type BoardScenery, FIELD_GEM, boardScenery } from '../art/boards';
import { bus, getState, playerById } from './store';
import { type Figure, ensurePortrait, figure } from './textures';
import { GOLD, GREEN_INK, INK, RED_INK, background, ensureTex, fitText, ink, panel, prop, tagName, txt } from './ui';
import { Juice } from './juice';
import { sfx } from './sfx';
import { spokenName } from './speech';
import { CameraRig } from './camera';
import { dayColor } from './ambient';
import { announce, chatter, talk as say } from './moderator';
import { BlitzShow, RankingShow, standingsCard } from './boardShow';

const { STEP_MS, MOVE_LEAD_MS, TAXI_MS, DUEL_FLIP_MS, ROULETTE_SPIN_MS, BAHN_MS, SHIFT_MS } = BOARD_TIMING;
/** Kamera: Zoom auf die ziehende Figur (relativ zur Übersicht) */
const FOLLOW_ZOOM = 1.3;
/** Kurzform-Text zu einem Spiel, wenn das Brett Kurzformen spielt */
const kurzOf = (b: BoardState, kind: MiniKind) => (b.kurzform ? KURZFORM[kind]?.desc : undefined);
/** „≈ 2′“ – geschätzte Dauer auf dem Brett */
const minLabel = (b: BoardState, kind: MiniKind) => {
  const m = boardMinutes(kind, !!b.kurzform);
  return m < 1 ? '< 1′' : `≈ ${Math.round(m * 2) / 2}′`.replace('.5', ',5');
};
/** Titel ohne Symbol davor – für den Sprecher („⭐ Minispiel-Star“ → „Minispiel-Star“) */
const spokenTitle = (t: string) => t.replace(/^[^\p{L}\p{N}]+/u, '');
/** Teams als Farbpunkt (Team A = Gelb, B = Blau) */
const TEAM_DOT: Record<Team, string> = { A: '🟡', B: '🔵' };
const ASK_ICON = { bar: '🍹', shop: '🛒', fork: '⇄', bahn: '🚂', showdown: '🤠' };

const BULB_COLORS = [0xff5a5a, 0xffd25e, 0x6ad06a, 0x6ab0ff, 0xf07aa8];
/** Wo Fähre/Gondel zuletzt angelegt haben (bleibt über den Neustart der Szene nach jedem Minispiel) */
const parkedAt = new Map<string, Point>();
/** Fahrzeuge, die im Wasser leicht schaukeln */
const BOBBING = ['hafen_ferry', 'hafen_cutter', 'hafen_rowboat'];

export class BoardScene extends Phaser.Scene {
  private tokens = new Map<string, Figure>();
  private animating = new Set<string>();
  private lastRollSeq = 0;
  private roundText!: Phaser.GameObjects.Text;
  private msgText!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private scoreLayer!: Phaser.GameObjects.Container;
  private bar!: Phaser.GameObjects.Image;
  private arrow!: Phaser.GameObjects.Text;
  private introLayer!: Phaser.GameObjects.Container;
  private bonusLayer!: Phaser.GameObjects.Container;
  private duelLayer!: Phaser.GameObjects.Container;
  private askLayer!: Phaser.GameObjects.Container;
  /** Item-Symbol neben der Figur */
  private itemIcons = new Map<string, Phaser.GameObjects.Text>();
  private prevItems: Record<string, string | null> | null = null;
  private prevUsing: Record<string, string> = {};
  private askKey = '';
  private askText: Phaser.GameObjects.Text | null = null;
  private duelKey = '';
  private introShown = false;
  private scoreKey = '';
  private juice!: Juice;
  /** Für Münzen-/Cocktail-Effekte: letzter bekannter Stand (null = noch nicht gesehen) */
  private prevCoins: Record<string, number> | null = null;
  private prevCocktails: Record<string, number> | null = null;
  private prevRolls: Record<string, number> = {};
  private msgSeq = -1;
  /** Würfelfenster: Restzeit (Server schickt ~1×/s, dazwischen zählt der TV selbst) */
  private roundSeen = '';
  private bonusKey = '';
  // Tageszeit
  private dayOverlay!: Phaser.GameObjects.Rectangle;
  private dayT = -1;
  private dayTween: Phaser.Tweens.Tween | null = null;
  private sun!: Phaser.GameObjects.Container;
  private moon!: Phaser.GameObjects.Container;
  private nightLayer!: Phaser.GameObjects.Container;
  private rig!: CameraRig;
  // Zeitbudget (Kurzparty): kleine Uhr-Karte oben links – zwischen zwei Zuständen zählt der TV selbst weiter
  private budgetLayer!: Phaser.GameObjects.Container;
  private budgetBig!: Phaser.GameObjects.Text;
  private budgetSmall!: Phaser.GameObjects.Text;
  private budgetFill!: Phaser.GameObjects.Rectangle;
  private budgetBase = { used: -1, at: 0 };
  private budgetKey = '';
  /** Würfel-Status oben rechts: zuletzt gesetzter Text */
  private timerKey = '';
  // Spiele-Roulette: drei Karten, Stimmen als Porträts, Rad bis zum Sieger
  private rouletteLayer!: Phaser.GameObjects.Container;
  private rouletteKey = '';
  private rouletteVotesKey = '';
  private rouletteCards: Phaser.GameObjects.Container[] = [];
  private rouletteFoot: Phaser.GameObjects.Text | null = null;
  /** Roulette mit Teams: die Feldfarben wurden schon gezeigt → keine zweite Team-Show vor der Ansage */
  private teamsShownSeq = -1;
  // Party 3.0 Stufe 3/4: Blitz/Showdown, Kiosk-Karte, Zwischenstand, Rangliste, Effekte, Kamera-Regie
  private blitzLayer!: Phaser.GameObjects.Container;
  private blitzShow!: BlitzShow;
  private kioskLayer!: Phaser.GameObjects.Container;
  private kioskKey = '';
  private standingsLayer!: Phaser.GameObjects.Container;
  private standingsKey = '';
  private rankingLayer!: Phaser.GameObjects.Container;
  private rankingShow!: RankingShow;
  /** Letzter abgespielter Effekt (`BoardState.fx`) */
  private fxSeq = -1;
  /** Kamera folgt gerade dieser Figur (null = Übersicht) */
  private camTarget: { x: number; y: number } | null = null;
  /** Bis dahin bleibt die Kamera in der Übersicht (Windstoß/Tausch: alle sehen) */
  private camWideUntil = 0;
  /** Teleport-Fahrzeug unterwegs (Lok über den Garten, Fähre, Gondel) – die Kamera folgt ihm */
  private train: Phaser.GameObjects.Text | Phaser.GameObjects.Image | null = null;
  /** Das Brett (Wege, Namen) und seine Kulisse (`client/art/boards.ts`) */
  private def!: BoardDef;
  private sc!: BoardScenery;
  /** Requisiten nach Schlüssel (geparkte Fähre/Gondel) */
  private props = new Map<string, Phaser.GameObjects.Image>();
  /** Nebel-Symbol über Figuren, deren nächster Wurf nur 1–3 geht (Berghütte) */
  private fogIcons = new Map<string, Phaser.GameObjects.Text>();

  constructor() {
    super('board');
  }

  create() {
    this.tokens.clear();
    this.animating.clear();
    this.itemIcons.clear();
    this.prevItems = null;
    this.prevUsing = {};
    this.askKey = '';
    this.askText = null;
    this.duelKey = '';
    this.introShown = false;
    this.scoreKey = '';
    this.prevCoins = null;
    this.prevCocktails = null;
    this.prevRolls = {};
    this.msgSeq = -1;
    this.roundSeen = '';
    this.bonusKey = '';
    this.dayT = -1;
    this.dayTween = null;
    this.budgetBase = { used: -1, at: 0 };
    this.budgetKey = '';
    this.timerKey = '';
    this.rouletteKey = '';
    this.rouletteVotesKey = '';
    this.rouletteCards = [];
    this.rouletteFoot = null;
    this.teamsShownSeq = -1;
    this.kioskKey = '';
    this.standingsKey = '';
    this.fxSeq = -1;
    this.camTarget = null;
    this.camWideUntil = 0;
    this.train = null;
    this.props.clear();
    this.fogIcons.clear();
    this.juice = new Juice(this, { depth: 2500 });
    const st = getState();
    this.lastRollSeq = st?.board?.lastRoll?.seq ?? 0;
    // Effekte von vor dem (Neu-)Start nicht noch einmal abspielen
    this.fxSeq = Math.max(-1, ...(st?.board?.fx ?? []).map((f) => f.seq));

    // Brett und Kulisse (Gartenfest, Hafenstadt, Berghütte) – Boden, Requisiten und Feldsteine wie im Vorschaubild
    this.def = boardDef(st?.board?.board);
    this.sc = boardScenery(this.def.id);
    const def = this.def;
    const sc = this.sc;
    background(this, `board_${def.id}`, WORLD.W, WORLD.H, (p) => p.draw(sc.backdrop(), 0, 0));

    // Felder
    def.pos.forEach((pt, i) => {
      const [gem, sym] = FIELD_GEM[def.types[i]];
      prop(this, `field_${def.types[i]}`, () => O.fieldStone(gem, sym), pt.x, pt.y + 7).setDepth(pt.y - 20);
    });

    // Deko (Haus, Bäume, Kran, Leuchtturm, Hütte …) und Wegweiser an der Abkürzung
    for (const pr of sc.props) {
      const img = prop(this, pr.key, pr.make, pr.x, pr.y);
      if (pr.depth !== undefined) img.setDepth(pr.depth);
      const at = parkedAt.get(pr.key);
      if (at) img.setPosition(at.x, at.y);
      this.props.set(pr.key, img);
    }
    for (const l of sc.labels) ink(this, l.x, l.y, l.text, { color: l.color }).setDepth(100).setAngle(l.angle ?? 0);
    // Teleport (Gartenbahn, Fähre, Seilbahn): Haltestellen-Schild an beiden Stationen
    for (const i of def.teleport.fields) {
      const pt = def.pos[i];
      const inner = pt.x < 240 ? 1 : -1;
      const sign = this.add.container(pt.x + inner * 20, pt.y - 6).setDepth(pt.y - 21);
      sign.add(this.add.rectangle(0, 4, 2, 14, 0x5e3518));
      sign.add(this.add.rectangle(0, -6, 18, 11, sc.stationColor).setStrokeStyle(1, 0x2d1b12));
      sign.add(txt(this, 0, -11, def.teleport.icon, { size: 8, shadow: false }).setScale(0.75));
    }
    this.ambience();

    this.bar = this.add.image(0, 0, ensureTex(this, 'cocktail', O.cocktail)).setOrigin(0.5, 1).setDepth(800);
    this.tweens.add({ targets: this.bar, scale: 1.15, duration: 500, yoyo: true, repeat: -1 });

    // Mit Zeitbudget steht oben links die Uhr-Karte – der Mond geht dann rechts auf (wo tagsüber die Sonne steht)
    this.createDaytime(!!st?.board?.budget);
    this.arrow = txt(this, 0, 0, 'v', { color: C.gold }).setDepth(950).setVisible(false);
    this.tweens.add({ targets: this.arrow, y: '+=3', duration: 300, yoyo: true, repeat: -1 });

    // Kamera-Schwenk: folgt der ziehenden Figur (Zoom 1.15) und schwenkt zurück; Tafel, Rangliste und Karten
    // liegen auf der festen HUD-Kamera (alles, was in `rig.hud()` entsteht)
    this.rig = new CameraRig(this, { w: WORLD.W, h: WORLD.H, lerp: 0.1 });
    this.rig.hud(() => {
      panel(this, 60, 0, 360, 58).setDepth(1000);
      this.roundText = ink(this, 72, 9, '', { origin: [0, 0], color: RED_INK }).setDepth(1001);
      this.timerText = ink(this, 408, 9, '', { origin: [1, 0], color: RED_INK }).setDepth(1001);
      this.msgText = ink(this, WORLD.W / 2, 22, '', { wrap: 336 }).setDepth(1001);
      this.scoreLayer = this.add.container(0, 0).setDepth(900);
      this.introLayer = this.add.container(0, 0).setDepth(3000);
      this.bonusLayer = this.add.container(0, 0).setDepth(3000);
      this.duelLayer = this.add.container(0, 0).setDepth(2900);
      this.rouletteLayer = this.add.container(0, 0).setDepth(2950);
      this.blitzLayer = this.add.container(0, 0).setDepth(2920);
      this.kioskLayer = this.add.container(0, 0).setDepth(2100);
      this.standingsLayer = this.add.container(0, 0).setDepth(3000);
      this.rankingLayer = this.add.container(0, 0).setDepth(3050);
      this.createBudget();
    });
    this.blitzShow = new BlitzShow(this, this.blitzLayer, this.juice, (fn) => this.rig.hud(fn));
    this.rankingShow = new RankingShow(this, this.rankingLayer, this.juice, (fn) => this.rig.hud(fn));
    // Sprechblase über dem Entscheider liegt in Weltkoordinaten (die Kamera folgt der Figur)
    this.askLayer = this.add.container(0, 0).setDepth(2100);

    const onState = (s: GameState) => this.render(s);
    bus.on('state', onState);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', onState));
    if (st) this.render(st);
  }

  update() {
    const b = getState()?.board;
    if (!b) return;
    this.tickBudget(b);
    this.directCamera(b);
    this.blitzShow.tick(b.sub === 'moving' ? (b.blitz ?? null) : null);
    // Item- und Nebel-Symbole laufen mit den Figuren mit
    for (const [id, icon] of this.itemIcons) {
      const t = this.tokens.get(id);
      if (t) icon.setPosition(t.x + 9, t.y - 30).setDepth(t.depth + 1);
    }
    for (const [id, icon] of this.fogIcons) {
      const t = this.tokens.get(id);
      if (t) icon.setPosition(t.x - 9, t.y - 30).setDepth(t.depth + 1);
    }
    if (b.sub !== 'roll') return;
    // Kein Zeitlimit – wie viele schon gewürfelt haben; fehlen nur noch wenige, stehen sie da (📵 = Handy weg, der VIP kann überspringen)
    const here = b.order.filter((id) => !playerById(id)?.removed);
    const missing = here.filter((id) => !(id in b.rolls));
    const short = (id: string) => `${playerById(id)?.connected === false ? '📵' : ''}${tagName(playerById(id)?.name ?? '?').slice(0, 8)}`;
    const names = missing.length && missing.length <= 2 ? ` · ⏳${missing.map(short).join(', ')}` : '';
    const text = `🎲 ${here.length - missing.length}/${here.length}${names}`;
    // Nur bei Änderung neu setzen – und höchstens so breit wie neben „Runde 2/3 x2“ Platz ist
    if (text !== this.timerKey) {
      this.timerKey = text;
      fitText(this.timerText.setText(text), Math.max(90, 336 - this.roundText.width - 14));
    }
  }

  // ---------------------------------------------------------------- Tageszeit (Overlay, Sonne/Mond, Lichterkette)

  private createDaytime(budget = false) {
    // Multiply-Overlay über der Welt (unter Tafel und HUD): Morgen warm, Mittag neutral, Abend orange, Nacht blau
    this.dayOverlay = this.add.rectangle(0, 0, WORLD.W, WORLD.H, 0xffffff, 1).setOrigin(0).setDepth(850).setBlendMode(Phaser.BlendModes.MULTIPLY);

    const sc = this.sc;
    // Sonne oben rechts – sinkt im Lauf des Abends und wird orange
    this.sun = this.add.container(sc.sunX, 12).setDepth(860);
    const halo = this.add.circle(0, 0, 11, 0xffe680, 0.35).setBlendMode(Phaser.BlendModes.ADD);
    const rays = this.add.graphics();
    rays.fillStyle(0xffd25e, 1);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      rays.fillRect(Math.round(Math.cos(a) * 9) - 1, Math.round(Math.sin(a) * 9) - 1, 2, 2);
    }
    const disc = this.add.circle(0, 0, 6, 0xffd25e).setStrokeStyle(1, 0xc0761f);
    this.sun.add([halo, rays, disc]);
    this.sun.setData('disc', disc);
    this.tweens.add({ targets: rays, angle: 360, duration: 12000, repeat: -1 });

    // Mond + Sterne oben links (nur nachts)
    this.moon = this.add.container(budget ? 446 : 34, 14).setDepth(860).setAlpha(0);
    const glow = this.add.circle(0, 0, 10, 0xc8d4ff, 0.25).setBlendMode(Phaser.BlendModes.ADD);
    const moon = this.add.circle(0, 0, 6, 0xf4f0d8);
    const crater = this.add.circle(-2, 1, 1.5, 0xd8d2b0);
    this.moon.add([glow, moon, crater]);

    // Nachts: Sterne, Lichterketten (Garten: über dem Haus, Hütte: über der Terrasse), leuchtende Fenster und Laternen
    this.nightLayer = this.add.container(0, 0).setDepth(860).setAlpha(0);
    for (const [x, y] of sc.stars) {
      const s = this.add.rectangle(x, y, 1, 1, 0xffffff);
      this.nightLayer.add(s);
      this.tweens.add({ targets: s, alpha: 0.3, duration: 600 + ((x * 7) % 900), yoyo: true, repeat: -1 });
    }
    for (const { x0, x1, y0, sag } of sc.lights) {
      const line = this.add.graphics();
      line.lineStyle(1, 0x2d1b12, 0.8);
      line.beginPath();
      for (let x = x0; x <= x1; x += 4) {
        const k = (x - x0) / (x1 - x0);
        const y = y0 + Math.sin(k * Math.PI) * sag;
        if (x === x0) line.moveTo(x, y);
        else line.lineTo(x, y);
      }
      line.strokePath();
      this.nightLayer.add(line);
      let n = 0;
      for (let x = x0 + 6; x < x1 - 2; x += 9, n++) {
        const k = (x - x0) / (x1 - x0);
        const y = y0 + Math.sin(k * Math.PI) * sag + 2;
        const col = BULB_COLORS[n % BULB_COLORS.length];
        const g = this.add.circle(x, y, 4, col, 0.35).setBlendMode(Phaser.BlendModes.ADD);
        const bulb = this.add.rectangle(x, y, 2, 3, col);
        this.nightLayer.add([g, bulb]);
        this.tweens.add({ targets: g, alpha: 0.12, duration: 500 + (n % 3) * 220, yoyo: true, repeat: -1, delay: n * 90 });
      }
    }
    sc.glows.forEach((gl, i) => {
      const g = this.add.circle(gl.x, gl.y, gl.r, gl.color, 0.3).setBlendMode(Phaser.BlendModes.ADD);
      const core = this.add.circle(gl.x, gl.y, Math.max(2, gl.r * 0.35), gl.color, 0.45).setBlendMode(Phaser.BlendModes.ADD);
      this.nightLayer.add([g, core]);
      this.tweens.add({ targets: g, alpha: 0.16, scale: 0.9, duration: 900 + (i % 4) * 260, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    });
    // Leuchtturm: Lichtkegel dreht sich übers Meer
    if (sc.beacon) {
      const beam = this.add.graphics({ x: sc.beacon.x, y: sc.beacon.y }).setBlendMode(Phaser.BlendModes.ADD);
      beam.fillStyle(0xfff1b8, 0.15);
      beam.fillTriangle(0, 0, -120, -11, -120, 11);
      beam.fillStyle(0xfff1b8, 0.1);
      beam.fillTriangle(0, 0, 120, -11, 120, 11);
      this.nightLayer.add(beam);
      this.tweens.add({ targets: beam, angle: 360, duration: 9000, repeat: -1 });
    }
  }

  /** Bewegte Kulisse: Rauch aus dem Kamin (Hütte), Fähre und Gondel schaukeln leicht */
  private ambience() {
    const sc = this.sc;
    if (sc.smoke) {
      const puff = () => {
        const c = this.add.circle(sc.smoke!.x + Phaser.Math.Between(-1, 1), sc.smoke!.y, Phaser.Math.Between(2, 3), 0xe8ecf0, 0.75).setDepth(870);
        this.tweens.add({ targets: c, y: c.y - 26, x: c.x + Phaser.Math.Between(4, 12), scale: 2.4, alpha: 0, duration: 2600, ease: 'Sine.out', onComplete: () => c.destroy() });
      };
      this.time.addEvent({ delay: 520, loop: true, callback: puff });
    }
    for (const key of BOBBING) this.bob(key);
  }

  /** Boot schaukelt (neu ansetzen, wenn es woanders angelegt hat) */
  private bob(key: string) {
    const img = this.props.get(key);
    if (!img || !BOBBING.includes(key)) return;
    this.tweens.killTweensOf(img);
    this.tweens.add({ targets: img, y: img.y + 1, duration: 1300 + key.length * 90, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
  }

  private applyDaytime(t: number) {
    if (this.sc.night) {
      // Hafenstadt bei Nacht: Mond und Lichter immer an, zum Finale hin noch etwas dunkler
      const k = Phaser.Math.Clamp((t - 0.5) / 0.5, 0, 1);
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(Phaser.Display.Color.ValueToColor(0xffffff), Phaser.Display.Color.ValueToColor(0xc4cbec), 100, k * 100);
      this.dayOverlay.setFillStyle(Phaser.Display.Color.GetColor(c.r, c.g, c.b), 1);
      this.sun.setAlpha(0);
      this.moon.setAlpha(1);
      this.nightLayer.setAlpha(1);
      return;
    }
    const c = dayColor(t);
    this.dayOverlay.setFillStyle(c.color, 1);
    // Sonne sinkt von oben (Mittag) Richtung Horizont und wird rot; nachts weg
    const sunUp = t < 0.35 ? 0.6 + t : 1 - (t - 0.35) * 1.4;
    this.sun.setPosition(this.sc.sunX, 30 - sunUp * 20);
    this.sun.setAlpha(Phaser.Math.Clamp((0.92 - t) / 0.08, 0, 1));
    const disc = this.sun.getData('disc') as Phaser.GameObjects.Arc;
    const sc = Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.ValueToColor(0xffd25e), Phaser.Display.Color.ValueToColor(0xff6a3a), 100, Phaser.Math.Clamp((t - 0.4) / 0.4, 0, 1) * 100,
    );
    disc.setFillStyle(Phaser.Display.Color.GetColor(sc.r, sc.g, sc.b));
    const night = Phaser.Math.Clamp((t - 0.82) / 0.15, 0, 1);
    this.moon.setAlpha(night);
    // Lichterkette ab Sonnenuntergang
    this.nightLayer.setAlpha(Phaser.Math.Clamp((t - 0.7) / 0.25, 0, 1));
  }

  private renderDaytime(b: BoardState) {
    const t = Phaser.Math.Clamp(b.timeOfDay ?? 0, 0, 1);
    if (t === this.dayT) return;
    const from = this.dayT < 0 ? t : this.dayT;
    this.dayT = t;
    this.dayTween?.stop();
    const o = { v: from };
    this.applyDaytime(from);
    this.dayTween = this.tweens.add({ targets: o, v: t, duration: from === t ? 1 : 2500, ease: 'Sine.inOut', onUpdate: () => this.applyDaytime(o.v) });
  }

  // ---------------------------------------------------------------- Figuren & Zustand

  private tokenOffset(id: string, order: string[]): Point {
    const k = Math.max(0, order.indexOf(id));
    return { x: ((k % 4) - 1.5) * 5, y: -Math.floor(k / 4) * 4 };
  }

  private posFor(field: number, id: string, order: string[]): Point {
    const p = this.def.pos[field] ?? this.def.pos[this.def.start];
    const o = this.tokenOffset(id, order);
    return { x: p.x + o.x, y: p.y + 4 + o.y };
  }

  private render(s: GameState) {
    const b = s.board;
    if (!b) return;
    // Neue Party auf einem anderen Brett, während die Szene noch lief → Kulisse neu aufbauen
    if (b.board && b.board !== this.def.id) return void this.scene.restart();

    for (const id of b.order) {
      const p = playerById(id);
      if (!p) continue;
      let t = this.tokens.get(id);
      if (!t) {
        const start = this.posFor(b.pos[id], id, b.order);
        t = figure(this, p.look, start.x, start.y);
        this.tokens.set(id, t);
      }
      t.setAlpha(p.connected ? 1 : 0.45);
      if (!this.animating.has(id)) {
        // Neuer Platz ohne Zug (Windstoß, Tauschring, Stühlerücken, neue Reihenfolge): hinrutschen statt springen
        const target = this.posFor(b.pos[id], id, b.order);
        const goal = `${target.x},${target.y}`;
        const prev = t.getData('goal') as string | undefined;
        if (prev !== goal) {
          t.setData('goal', goal);
          if (prev === undefined || Math.hypot(t.x - target.x, t.y - target.y) < 2) t.setPosition(target.x, target.y);
          else this.slide(id, t, target);
        }
      }
      t.setDepth(t.y);
    }

    if (b.lastRoll && b.lastRoll.seq !== this.lastRollSeq) {
      this.lastRollSeq = b.lastRoll.seq;
      this.animateRoll(b);
    }

    const bp = this.def.pos[b.barField] ?? this.def.pos[this.def.start];
    this.bar.setPosition(bp.x, bp.y - 4).setDepth(bp.y + 30);

    this.roundText.setText(`Runde ${Math.min(b.round, b.maxRounds)}/${b.maxRounds}${b.double && b.sub !== 'bonus' ? '  x2' : ''}`);
    if (b.sub !== 'roll') {
      this.timerText.setText('');
      this.timerKey = '';
    }
    this.msgText.setText(b.message);

    const curId = b.order[b.turnIdx];
    const tok = curId ? this.tokens.get(curId) : undefined;
    this.arrow.setVisible(b.sub === 'moving' && !!tok && b.lastRoll?.playerId === curId);
    if (tok) this.arrow.setPosition(tok.x, tok.y - 40);

    this.roundFx(b);
    this.rollFx(b);
    this.renderDaytime(b);
    this.renderScores(b);
    this.renderItems(b);
    this.renderAsk(b);
    this.renderKiosk(b);
    this.renderDuel(b);
    this.blitzShow.render(b.sub === 'moving' ? (b.blitz ?? null) : null);
    this.renderRoulette(b);
    this.renderIntro(b);
    this.renderStandings(b);
    this.renderBonus(b);
    this.rankingShow.render(b.sub === 'ranking' ? (b.ranking ?? null) : null);
    this.changeFx(b);
    this.boardFx(b);
  }

  // ---------------------------------------------------------------- Kamera-Regie

  /**
   * Die Kamera folgt der Figur, die gerade zieht (Zoom + Schwenk von Figur zu Figur, ohne zwischendurch rauszufahren),
   * und fährt zur Übersicht, sobald alle gezogen haben. Beim gleichzeitigen Würfeln bleibt sie in der Übersicht –
   * die Augenzahlen stehen über den Köpfen; nacheinander gezeigt wird erst beim Laufen, niemand muss warten.
   * Für Duell, Blitz und Showdown (Karten am TV) sowie Windstoß/Tausch geht sie kurz in die Übersicht.
   */
  private directCamera(b: BoardState) {
    let want: { x: number; y: number } | null = null;
    const id = b.order[b.turnIdx];
    const overlay = !!b.duel || !!b.blitz;
    if (b.sub === 'moving' && id && !overlay && performance.now() > this.camWideUntil) {
      if (b.lastRoll?.playerId === id || b.ask?.playerId === id || this.animating.has(id)) {
        want = b.lastRoll?.kind === 'bahn' && this.train ? this.train : (this.tokens.get(id) ?? null);
      }
    }
    if (want === this.camTarget) return;
    const was = this.camTarget;
    this.camTarget = want;
    if (want) this.rig.follow(want, FOLLOW_ZOOM);
    else this.rig.overview();
    // Herangezoomt verdeckt die Tafel sonst die Mitte des Bildes (und damit die Figur) – sie blendet solange aus
    if (!want !== !was) {
      this.tweens.killTweensOf(this.scoreLayer);
      this.tweens.add({ targets: this.scoreLayer, alpha: want ? 0 : 1, duration: want ? 220 : 380, delay: want ? 0 : 200 });
    }
  }

  /** Figur rutscht mit einem kleinen Hüpfer an ihren neuen Platz (Windstoß, Tausch …) */
  private slide(id: string, t: Figure, to: Point) {
    this.animating.add(id);
    const from = { x: t.x, y: t.y };
    const far = Math.hypot(to.x - from.x, to.y - from.y);
    const o = { k: 0 };
    this.tweens.add({
      targets: o,
      k: 1,
      duration: Math.min(SHIFT_MS, 250 + far * 2),
      ease: 'Sine.inOut',
      onUpdate: () => {
        t.setPosition(from.x + (to.x - from.x) * o.k, from.y + (to.y - from.y) * o.k - Math.sin(o.k * Math.PI) * Math.min(18, 6 + far / 12));
        t.setDepth(t.y);
      },
      onComplete: () => {
        t.setPosition(to.x, to.y);
        this.animating.delete(id);
      },
    });
  }

  // ---------------------------------------------------------------- Effekte (Überholen, Windstoß, Tausch, Jubeln/Trauern …)

  private boardFx(b: BoardState) {
    for (const f of b.fx ?? []) {
      if (f.seq <= this.fxSeq) continue;
      this.fxSeq = f.seq;
      this.playFx(f, b);
    }
  }

  private playFx(f: BoardFx, b: BoardState) {
    const tok = (id: string) => this.tokens.get(id);
    const by = f.by ? tok(f.by) : undefined;
    const nm = (id?: string) => spokenName(playerById(id ?? '')?.name);
    switch (f.kind) {
      case 'overtake': {
        for (const id of f.ids) {
          const t = tok(id);
          if (!t) continue;
          this.juice.burst(t.x, t.y - 4, 'puff', 6);
          t.play('hit');
          this.time.delayedCall(500, () => t.play('idle'));
        }
        if (by) this.juice.float(by.x, by.y - 46, `ÜBERHOLT +${f.n ?? f.ids.length}`, 'gold');
        sfx('whoosh', { x: by?.x, vol: 0.6 });
        chatter('overtake', nm(f.by), '', 0.5);
        break;
      }
      case 'wind': {
        // Kurz alle zeigen, Windstreifen übers Brett
        this.camWideUntil = performance.now() + SHIFT_MS + 700;
        this.juice.flash(0xe8f6ff, 160, 0.5);
        sfx('whoosh', { vol: 0.9 });
        sfx('whoosh', { vol: 0.6, delay: 0.18, pitch: 0.8 });
        for (let k = 0; k < 6; k++) this.time.delayedCall(k * 60, () => this.juice.burst(60 + k * 72, 70 + ((k * 53) % 170), 'smoke', 6));
        for (const id of f.ids) {
          const t = tok(id);
          if (t) this.juice.float(t.x, t.y - 44, `💨 −${f.n}`, 'info');
        }
        announce('wind', nm(f.by));
        break;
      }
      case 'swap': {
        this.camWideUntil = performance.now() + SHIFT_MS + 500;
        sfx('powerup', { vol: 0.6, pitch: 1.3 });
        for (const id of [f.by, ...f.ids]) {
          const t = id ? tok(id) : undefined;
          if (t) this.juice.burst(t.x, t.y - 10, 'spark', 10);
        }
        if (f.by && f.ids[0]) chatter('swap', nm(f.by), nm(f.ids[0]), 1);
        break;
      }
      case 'bahn':
        if (this.sc.ride === 'boat') sfx('horn', { vol: 0.45, pitch: 1.6 });
        else if (this.sc.ride === 'rope') sfx('powerup', { vol: 0.45, pitch: 0.7 });
        else sfx('whistle', { vol: 0.6 });
        announce('bahn', nm(f.ids[0]));
        break;
      case 'horn': {
        // Nebelhorn: alle anderen rutschen ein Feld zurück – kurz die Übersicht
        this.camWideUntil = performance.now() + SHIFT_MS + 700;
        sfx('horn', { vol: 0.8 });
        this.juice.shake(1);
        for (const id of f.ids) {
          const t = tok(id);
          if (t) this.juice.float(t.x, t.y - 44, '📯 −1', 'info');
        }
        announce('horn', nm(f.by));
        break;
      }
      case 'gull': {
        const t = tok(f.ids[0]);
        if (t) this.gullSnatch(t);
        chatter('gull', nm(f.ids[0]), '', 1);
        break;
      }
      case 'rock': {
        const t = tok(f.ids[0]);
        if (t) {
          sfx('crack', { x: t.x });
          this.time.delayedCall(140, () => sfx('bonk', { x: t.x, pitch: 0.6 }));
          this.juice.shake(2);
          for (let k = 0; k < 4; k++) this.time.delayedCall(k * 70, () => this.juice.burst(t.x + Phaser.Math.Between(-10, 10), t.y - 30, 'sand', 5));
          this.juice.float(t.x, t.y - 44, `🪨 −${f.n ?? 2}`, 'dmg');
        }
        announce('rock', nm(f.ids[0]));
        break;
      }
      case 'fog': {
        const t = tok(f.ids[0]);
        if (t) {
          for (let k = 0; k < 5; k++) this.time.delayedCall(k * 90, () => this.juice.burst(t.x + Phaser.Math.Between(-14, 14), t.y - 16, 'smoke', 4));
          this.juice.float(t.x, t.y - 44, '🌫️ 1–3', 'info');
        }
        sfx('whoosh', { vol: 0.5, pitch: 0.6 });
        chatter('fog', nm(f.ids[0]), '', 1);
        break;
      }
      case 'cheer':
        for (const id of f.ids) this.cheer(id);
        break;
      case 'sad':
        for (const id of f.ids) this.sad(id);
        if (f.ids.length === 1 && b.sub === 'moving' && b.order[b.turnIdx] === f.ids[0] && this.def.types[b.pos[f.ids[0]]] === 'red') chatter('red', nm(f.ids[0]), '', 0.5);
        break;
      case 'doppel': {
        const t = tok(f.ids[0]);
        if (t) this.juice.float(t.x, t.y - 56, '🍸 DOPPELT!', '#f07aa8');
        sfx('powerup');
        chatter('doppel', nm(f.ids[0]), '', 1);
        break;
      }
      case 'shield': {
        for (const id of f.ids) {
          const t = tok(id);
          if (t) this.juice.float(t.x, t.y - 44, '🛡️', 'heal');
        }
        sfx('pop');
        chatter('shield', nm(f.ids[0]), '', 0.7);
        break;
      }
    }
  }

  /** Möwe stürzt sich auf die Figur und fliegt mit einer Münze davon */
  private gullSnatch(t: Figure) {
    const g = txt(this, t.x - 70, t.y - 70, '🐦', { size: 8, shadow: false }).setDepth(2300).setScale(1.2);
    const coin = this.add.image(t.x, t.y - 20, ensureTex(this, 'coin', O.coinIcon)).setDepth(2299).setAlpha(0);
    sfx('whoosh', { x: t.x, vol: 0.6 });
    this.tweens.add({
      targets: g, x: t.x, y: t.y - 24, duration: 420, ease: 'Quad.in',
      onComplete: () => {
        sfx('coin', { x: t.x, pitch: 0.8 });
        coin.setAlpha(1);
        this.tweens.add({ targets: [g, coin], x: t.x + 90, y: t.y - 90, duration: 700, ease: 'Quad.out', onComplete: () => (g.destroy(), coin.destroy()) });
      },
    });
  }

  /** Figur jubelt: Arme hoch, zwei Hüpfer, Funken */
  private cheer(id: string) {
    const t = this.tokens.get(id);
    if (!t || this.animating.has(id)) return;
    t.play('cheer');
    const y = t.y;
    this.tweens.add({ targets: t, y: y - 8, duration: 140, yoyo: true, repeat: 1, ease: 'Quad.Out', onComplete: () => t.setY(y) });
    this.juice.burst(t.x, t.y - 20, 'spark', 8);
    this.time.delayedCall(1300, () => t.play('idle'));
  }

  /** Figur trauert: Treffer-Gesicht, kurz zusammensacken, Schweißtropfen */
  private sad(id: string) {
    const t = this.tokens.get(id);
    if (!t || this.animating.has(id)) return;
    t.play('hit');
    this.tweens.add({ targets: t, scaleY: 0.85, duration: 160, yoyo: true, hold: 300 });
    this.juice.float(t.x + 8, t.y - 36, '💧', 'water');
    this.time.delayedCall(1100, () => t.play('idle'));
  }

  // ---------------------------------------------------------------- Kiosk, Zwischenstand

  /** Kiosk-Auslage am TV: das wechselnde Sortiment mit Preis, solange der Spieler am Handy wählt */
  private renderKiosk(b: BoardState) {
    const a = b.sub === 'moving' && b.ask?.kind === 'shop' ? b.ask : null;
    const key = a ? String(a.seq) : '';
    if (key === this.kioskKey) return;
    this.kioskKey = key;
    this.kioskLayer.removeAll(true);
    if (!a) return;
    this.rig.hud(() => {
      const offer = a.offer ?? [];
      const L = this.kioskLayer;
      const w = Math.max(220, offer.length * 82 + 20);
      const x0 = WORLD.W / 2 - w / 2;
      const y0 = 176;
      L.add(panel(this, Math.round(x0), y0, Math.round(w), 88));
      L.add(ink(this, WORLD.W / 2, y0 + 6, `🛒 KIOSK · ${tagName(playerById(a.playerId)?.name ?? '?').slice(0, 10)}`, { color: RED_INK }));
      offer.forEach((k, i) => {
        const info = ITEM_INFO[k];
        const cx = WORLD.W / 2 + (i - (offer.length - 1) / 2) * 82;
        const tile = this.add.container(cx, y0 + 20);
        tile.add(this.add.rectangle(0, 30, 78, 60, 0xfff4d6, 0.6).setStrokeStyle(1, 0x7a5a3a));
        tile.add(txt(this, 0, 2, info.icon, { size: 16, shadow: false }));
        tile.add(fitText(ink(this, 0, 26, info.title), 74, 0.5));
        tile.add(this.add.image(-10, 49, ensureTex(this, 'coin', O.coinIcon)));
        tile.add(ink(this, 4, 45, String(info.price), { origin: [0, 0] }));
        L.add(tile);
        tile.setScale(0.3).setAlpha(0);
        this.tweens.add({ targets: tile, scale: 1, alpha: 1, duration: 260, delay: i * 70, ease: 'Back.Out' });
      });
      if (!offer.length) L.add(ink(this, WORLD.W / 2, y0 + 40, 'Leider nichts Bezahlbares …', { color: '#7a5a3a' }));
    });
    chatter('shop', spokenName(playerById(a.playerId)?.name), '', 0.4);
  }

  /** Zwischenstand-Zeremonie nach jeder Runde (Podest, Auf-/Absteiger) */
  private renderStandings(b: BoardState) {
    const st = b.sub === 'standings' ? (b.standings ?? null) : null;
    const key = st ? String(st.round) : '';
    if (key === this.standingsKey) return;
    this.standingsKey = key;
    this.standingsLayer.removeAll(true);
    if (!st) return;
    this.rig.hud(() => standingsCard(this, this.standingsLayer, this.juice, st, b.maxRounds));
  }

  // ---------------------------------------------------------------- Items, Entscheidungen, Duell

  /** Item-Symbol neben der Figur; neues Item / Einsatz / Verbrauch mit Ton und schwebendem Text */
  private renderItems(b: BoardState) {
    const items = b.items ?? {};
    for (const id of b.order) {
      const item = items[id] ?? null;
      let icon = this.itemIcons.get(id);
      if (item && !icon) {
        icon = txt(this, 0, 0, ITEM_INFO[item].icon, { size: 8 }).setDepth(2000);
        this.itemIcons.set(id, icon);
      }
      if (icon) {
        if (!item) {
          icon.destroy();
          this.itemIcons.delete(id);
        } else if (icon.text !== ITEM_INFO[item].icon) icon.setText(ITEM_INFO[item].icon);
      }
      const t = this.tokens.get(id);
      const x = t?.x ?? 240, y = (t?.y ?? 140) - 40;
      const prev = this.prevItems?.[id] ?? null;
      if (this.prevItems && item && item !== prev) {
        sfx('powerup', { x, vol: 0.7 });
        this.juice.float(x, y, `${ITEM_INFO[item].icon} ${ITEM_INFO[item].title}`, 'gold');
      } else if (this.prevItems && !item && prev === 'schild' && !b.using?.[id]) {
        sfx('pop', { x });
        this.juice.float(x, y, `${ITEM_INFO.schild.icon} ABGEPRALLT!`, 'heal');
      }
      const use = b.using?.[id];
      if (use && this.prevUsing[id] !== use) {
        sfx('select', { x, pitch: 1.2 });
        this.juice.float(x, y, use === 'dice2' ? '🎲🎲 DOPPELWÜRFEL' : use === 'taxi' ? '🚕 TAXI!' : '🦜 KLAU!', 'info');
      }
    }
    this.prevItems = { ...items };
    this.prevUsing = { ...(b.using ?? {}) };
    // Nebel (Berghütte): Wolke über der Figur, bis sie gewürfelt hat
    const fog = new Set(b.fog ?? []);
    for (const [id, icon] of this.fogIcons) {
      if (fog.has(id)) continue;
      icon.destroy();
      this.fogIcons.delete(id);
    }
    for (const id of fog) if (!this.fogIcons.has(id)) this.fogIcons.set(id, txt(this, 0, 0, '🌫️', { size: 8 }).setDepth(2000));
  }

  /** Sprechblase über dem Spieler, der gerade am Handy entscheidet (Bar, Laden, Gabelung) */
  private renderAsk(b: BoardState) {
    const a = b.sub === 'moving' ? b.ask : null;
    const key = a ? `${a.seq}` : '';
    if (key === this.askKey) return;
    this.askKey = key;
    this.askLayer.removeAll(true);
    this.askText = null;
    if (!a) return;
    const t = this.tokens.get(a.playerId);
    const x = Phaser.Math.Clamp(t?.x ?? 240, 40, WORLD.W - 40);
    const y = Math.max(70, (t?.y ?? 140) - 46);
    const bubble = this.add.container(x, y);
    bubble.add(panel(this, -30, -11, 60, 22));
    // Kein Countdown: der Spieler entscheidet in Ruhe
    this.askText = ink(this, 0, -4, `${a.kind === 'bahn' ? this.def.teleport.icon : ASK_ICON[a.kind]} ?`, { color: RED_INK });
    bubble.add(this.askText);
    bubble.setScale(0.2);
    this.tweens.add({ targets: bubble, scale: 1, duration: 260, ease: 'Back.out' });
    this.askLayer.add(bubble);
    sfx('tick', { x, vol: 0.6 });
    const name = spokenName(playerById(a.playerId)?.name);
    say(
      a.kind === 'bar'
        ? `${name}: Cocktail für ${a.price} Münzen?`
        : a.kind === 'shop'
          ? `${name} am Kiosk.`
          : a.kind === 'bahn'
            ? `${name}: ${this.def.teleport.name} fahren?`
            : a.kind === 'showdown'
              ? `${name}: Wen forderst du heraus?`
              : `${name}: ${this.def.fork.question}`,
    );
  }

  /** Duell „Teilen oder Klauen“: Karte mit beiden Porträts; beim Aufdecken drehen sich die Karten nacheinander um */
  private renderDuel(b: BoardState) {
    const d = b.sub === 'moving' ? b.duel : null;
    const key = d ? `${d.seq}-${d.sub}` : '';
    if (key === this.duelKey) {
      // Wahl-Haken aktualisieren
      if (d?.sub === 'choose') for (const id of [d.a, d.b]) (this.duelLayer.getByName(`chk-${id}`) as Phaser.GameObjects.Text | null)?.setVisible(d.chosen.includes(id));
      return;
    }
    const prev = this.duelKey;
    this.duelKey = key;
    this.duelLayer.removeAll(true);
    if (!d) return;
    const na = playerById(d.a)?.name ?? '?', nb = playerById(d.b)?.name ?? '?';
    const card = this.duelCard(d);
    if (d.sub === 'choose') {
      card.setScale(0.2);
      this.tweens.add({ targets: card, scale: 1, duration: 420, ease: 'Back.out' });
      sfx('whistle', { vol: 0.7 });
      say(`Duell um ${d.pot} Münzen: ${spokenName(na)} gegen ${spokenName(nb)}. Teilen oder klauen?`);
      return;
    }
    if (d.sub === 'reveal') {
      sfx('drumroll');
      say('Die Karten werden aufgedeckt.');
      // Nacheinander umdrehen – der Server verteilt die Münzen nach DUEL_REVEAL_MS
      [d.a, d.b].forEach((id, i) => {
        this.time.delayedCall(DUEL_FLIP_MS * (i + 1), () => {
          if (this.duelKey !== key) return;
          const back = this.duelLayer.getByName(`back-${id}`) as Phaser.GameObjects.Container | null;
          const face = this.duelLayer.getByName(`face-${id}`) as Phaser.GameObjects.Container | null;
          if (!back || !face) return;
          this.tweens.add({ targets: back, scaleX: 0, duration: 160, onComplete: () => {
            back.setVisible(false);
            face.setVisible(true).setScale(0, 1);
            this.tweens.add({ targets: face, scaleX: 1, duration: 160 });
            const steal = d.picks?.[id] === 'steal';
            sfx(steal ? 'crack' : 'select', { x: 240 + (i ? 70 : -70), pitch: steal ? 0.8 : 1.1 });
            say(`${spokenName(playerById(id)?.name)}: ${steal ? 'klauen!' : 'teilen.'}`);
          } });
        });
      });
      return;
    }
    // done: Ergebnis
    const pa = d.picks?.[d.a], pb = d.picks?.[d.b];
    if (pa === 'share' && pb === 'share') {
      sfx('cheer', { vol: 0.7 });
      this.juice.burst(WORLD.W / 2, 120, 'confetti', 40);
    } else if (pa === 'steal' && pb === 'steal') {
      sfx('lose');
      this.juice.shake(2);
    } else {
      sfx('boom', { vol: 0.8 });
      this.juice.shake(2);
      this.juice.flash(0xffffff, 120);
    }
    // Der Ergebnis-Text ist Symbol + Zahl („😈😈 je −3“) – der Sprecher sagt es als Satz
    const winner = pa === 'steal' ? na : nb;
    if (prev) say(pa === pb ? (pa === 'share' ? `Beide teilen! Je ${d.pot / 2} Münzen.` : `Beide klauen! Je minus ${DUEL_PENALTY}.`) : `${spokenName(winner)} klaut alle ${d.pot} Münzen!`);
  }

  private duelCard(d: BoardDuel) {
    const bg = this.add.rectangle(0, 0, WORLD.W, WORLD.H, 0x1a0818, 0.5).setOrigin(0);
    const card = this.add.container(WORLD.W / 2, WORLD.H / 2 + 4);
    card.add(panel(this, -160, -78, 320, 156));
    card.add(ink(this, 0, -66, `~ Duell · ${d.pot} 🪙 ~`, { color: RED_INK }));
    card.add(ink(this, 0, -50, 'TEILEN oder KLAUEN?', { size: 16 }));
    [d.a, d.b].forEach((id, i) => {
      const p = playerById(id);
      const px = i ? 70 : -70;
      if (p) {
        card.add(this.add.image(px, 8, ensurePortrait(this, p.look)).setOrigin(0.5, 1).setScale(2));
        card.add(ink(this, px, 12, p.name.slice(0, 10)));
      }
      // Karte: Rückseite („?“) und Vorderseite (Wahl) – die Vorderseite erst beim Aufdecken
      const back = this.add.container(px, 44).setName(`back-${id}`);
      back.add(this.add.rectangle(0, 0, 52, 26, 0x3d2414).setStrokeStyle(2, 0x2d1b12));
      back.add(txt(this, 0, -5, '?', { size: 8, color: GOLD }));
      const chk = txt(this, 20, -14, '✓', { size: 8, color: '#7fd47f' }).setName(`chk-${id}`).setVisible(d.chosen.includes(id));
      back.add(chk);
      const steal = d.picks?.[id] === 'steal';
      const face = this.add.container(px, 44).setName(`face-${id}`).setVisible(d.sub === 'done');
      face.add(this.add.rectangle(0, 0, 52, 26, steal ? 0xc0392b : 0x46b04a).setStrokeStyle(2, 0x2d1b12));
      face.add(txt(this, 0, -5, steal ? 'KLAUEN' : 'TEILEN', { size: 8 }));
      if (d.sub === 'done') back.setVisible(false);
      card.add([back, face]);
    });
    // Beim Wählen die Auszahlung als Symbole (wer schon gewählt hat, zeigen die ✓ auf den Karten), danach das Ergebnis
    const pay = `🤝🤝 +${d.pot / 2}  ·  😈🤝 +${d.pot}  ·  😈😈 −${DUEL_PENALTY}`;
    card.add(ink(this, 0, 64, d.sub === 'done' ? d.result ?? '' : d.sub === 'reveal' ? 'Aufdecken …' : pay, { color: d.sub === 'done' ? RED_INK : '#7a5a3a', wrap: 300 }));
    this.duelLayer.add([bg, card]);
    return card;
  }

  /** Neue Runde: Endspurt-Banner, Nachzügler begrüßen */
  private roundFx(b: BoardState) {
    if (b.sub !== 'roll') return;
    const key = `${b.round}/${b.maxRounds}`;
    if (key === this.roundSeen) return;
    const first = this.roundSeen === '';
    this.roundSeen = key;
    if (b.double) {
      const last = b.round === b.maxRounds;
      this.rig.hud(() => this.juice.banner(last ? 'LETZTE RUNDE!' : 'ENDSPURT!', '🪙 ×2', 1800));
      sfx('drumroll', { vol: 0.7 });
      say(last ? 'Letzte Runde! Doppelte Münzen!' : 'Endspurt! Doppelte Münzen!');
    } else if (!first) {
      announce('roundStart');
    }
    for (const id of b.joined ?? []) {
      const t = this.tokens.get(id);
      if (!t) continue;
      this.juice.burst(t.x, t.y - 10, 'confetti', 20);
      this.juice.float(t.x, t.y - 44, 'NEU!', '#7fd47f');
      say(`${spokenName(playerById(id)?.name)} steigt ein!`);
    }
  }

  /** Würfelfenster: wer würfelt, bekommt die Augenzahl kurz über der Figur */
  private rollFx(b: BoardState) {
    const rolls = b.sub === 'roll' ? b.rolls : {};
    for (const [id, v] of Object.entries(rolls)) {
      if (this.prevRolls[id] === v || !v) continue;
      const t = this.tokens.get(id);
      if (t) {
        this.juice.float(t.x, t.y - 40, String(v), 'gold');
        sfx('select', { x: t.x, pitch: 0.9 + v * 0.04, vol: 0.7 });
        if (v >= 6) this.cheer(id);
      }
    }
    this.prevRolls = { ...rolls };
  }

  /** Münzen +/−, Cocktails und Ereignistexte: Ton + schwebende Zahl über der Figur */
  private changeFx(b: BoardState) {
    if (this.msgSeq >= 0 && b.messageSeq !== this.msgSeq && b.sub !== 'intro' && b.sub !== 'bonus') sfx('pop', { vol: 0.6 });
    this.msgSeq = b.messageSeq;
    const coins = this.prevCoins;
    const cocktails = this.prevCocktails;
    this.prevCoins = { ...b.coins };
    this.prevCocktails = { ...b.cocktails };
    if (!coins || !cocktails) return;
    // Bonus-Karten haben eigene Effekte (renderBonus)
    const bonusCard = b.sub === 'bonus' && !!b.bonus?.shown;
    const champs: string[] = [];
    for (const id of b.order) {
      const tok = this.tokens.get(id);
      const x = tok?.x ?? 240;
      const y = (tok?.y ?? 140) - 34;
      const dc = (b.coins[id] ?? 0) - (coins[id] ?? 0);
      const dk = (b.cocktails[id] ?? 0) - (cocktails[id] ?? 0);
      if (dk > 0 && !bonusCard) {
        sfx('fanfare');
        this.juice.burst(x, y + 10, 'confetti', 40);
        this.juice.float(x, y - 10, `+${dk} COCKTAIL${dk > 1 ? 'S' : ''}`, '#f07aa8');
        if (b.sub === 'bonus') champs.push(spokenName(playerById(id)?.name));
        else announce('bar', spokenName(playerById(id)?.name));
      } else if (dk < 0) {
        sfx('lose', { vol: 0.8 });
        this.juice.float(x, y - 10, `${dk} COCKTAIL`, 'dmg');
      }
      if (dc > 0 && id in coins) {
        for (let i = 0; i < Math.min(5, dc); i++) sfx('coin', { x, pitch: 1 + i * 0.04, delay: i * 0.08, vol: 0.8 });
        this.juice.float(x, y, `+${dc}`, 'gold');
        this.juice.burst(x, y + 14, 'spark', 6);
      } else if (dc < 0) {
        sfx('error', { x });
        this.juice.float(x, y, `${dc}`, 'dmg');
      }
    }
    if (champs.length) say(`${champs.join(' und ')} ${champs.length > 1 ? 'gewinnen' : 'gewinnt'} das Finale! Je ${FINALE_COCKTAILS} Cocktails.`);
  }

  private renderScores(b: BoardState) {
    const rolling = b.sub === 'roll';
    const key = JSON.stringify([b.order, b.coins, b.cocktails, b.sub, b.turnIdx, b.items, rolling ? b.rolls : null]);
    if (key === this.scoreKey) return;
    this.scoreKey = key;
    this.scoreLayer.removeAll(true);
    this.rig.hud(() => this.buildScores(b, rolling));
  }

  private buildScores(b: BoardState, rolling: boolean) {
    const sorted = [...b.order].sort((a, c) => b.cocktails[c] - b.cocktails[a] || b.coins[c] - b.coins[a]);
    // Ab 7 Spielern: zwei Spalten, sonst ragt die Tafel über die Abkürzung
    const cols = sorted.length > 6 ? 2 : 1;
    const perCol = Math.ceil(sorted.length / cols);
    const colW = cols === 2 ? 128 : 200;
    const panelAt = this.def.panel;
    const x = cols === 2 ? panelAt.x2 : panelAt.x1, y = panelAt.y, w = cols === 2 ? colW * 2 + 4 : 200;
    const coinX = cols === 2 ? 98 : 136, cocktailX = cols === 2 ? 116 : 172;
    const h = 26 + perCol * 14;
    this.scoreLayer.add(panel(this, x, y, w, h));
    for (let c = 0; c < cols; c++) {
      this.scoreLayer.add(this.add.image(x + c * colW + coinX, y + 13, ensureTex(this, 'coin', O.coinIcon)));
      this.scoreLayer.add(this.add.image(x + c * colW + cocktailX, y + 16, ensureTex(this, 'cocktail', O.cocktail)).setScale(0.8));
    }
    const mover = b.sub === 'moving' ? b.order[b.turnIdx] : null;
    sorted.forEach((id, i) => {
      const p = playerById(id);
      if (!p) return;
      const cx = x + Math.floor(i / perCol) * colW;
      const ry = y + 22 + (i % perCol) * 14;
      this.scoreLayer.add(this.add.image(cx + 16, ry + 13, ensurePortrait(this, p.look)).setOrigin(0.5, 1));
      this.scoreLayer.add(ink(this, cx + 26, ry + 3, p.name.slice(0, cols === 2 ? 6 : 9), { origin: [0, 0], color: mover === id ? RED_INK : INK }));
      const item = b.items?.[id];
      // Im Würfelfenster steht dort der Würfel – das Item sieht man dann über der Figur
      if (item && !(rolling && !p.removed)) this.scoreLayer.add(txt(this, cx + (cols === 2 ? 82 : 110), ry + 2, ITEM_INFO[item].icon, { size: 8, shadow: false }));
      this.scoreLayer.add(ink(this, cx + coinX, ry + 3, String(b.coins[id])));
      this.scoreLayer.add(ink(this, cx + cocktailX, ry + 3, String(b.cocktails[id]), { color: '#b0306a' }));
      // Würfelfenster: kleiner Würfel mit Augenzahl bzw. „?“ für alle, die noch nicht gewürfelt haben
      if (rolling && !p.removed) {
        const v = b.rolls[id];
        const dx = cx + (cols === 2 ? 76 : 112);
        const rolled = id in b.rolls;
        this.scoreLayer.add(this.add.rectangle(dx, ry + 6, 11, 11, rolled ? 0xfff4d6 : 0xd9c39a).setStrokeStyle(1, 0x3d2414));
        // 0 = Taxi statt Würfel
        this.scoreLayer.add(ink(this, dx, ry + 2, rolled ? (v ? String(v) : '🚕') : '?', { color: rolled ? RED_INK : '#7a5a3a' }));
      }
    });
  }

  private renderIntro(b: BoardState) {
    if (b.sub !== 'intro' || !b.nextMini) {
      this.introLayer.removeAll(true);
      this.introShown = false;
      return;
    }
    if (this.introShown) return;
    this.introShown = true;
    const kind = b.nextMini;
    const teams = b.teams ?? null;
    // Nach dem Roulette sind die Teams schon gezeigt worden → gleich die Karte
    if (!teams || (b.roulette && b.roulette.seq === this.teamsShownSeq)) return this.rig.hud(() => this.introCard(kind, b, teams));
    // Team-Spiel nach Feldfarbe: erst zeigen, wer auf Rot und wer auf Blau steht – dann die Karte
    this.teamsFx(teams);
    this.time.delayedCall(1700, () => {
      const now = getState()?.board;
      if (this.introShown && now?.sub === 'intro' && now.nextMini === kind) this.rig.hud(() => this.introCard(kind, now, teams));
    });
  }

  /** Teams nach Feldfarbe (Gelb gegen Blau): Banner, Blitz, farbige Ringe unter den Figuren und ihr Team über dem Kopf */
  private teamsFx(teams: MiniTeams, layer = this.introLayer) {
    this.juice.flash(0xfff4d6, 220);
    sfx('drumroll', { vol: 0.7 });
    this.rig.hud(() => this.juice.banner(`${teams.label.toUpperCase()}!`, `${TEAM_DOT.A} vs ${TEAM_DOT.B}`, 1600));
    say(`${teams.label}! Gelb gegen Blau.`);
    for (const t of ['A', 'B'] as Team[]) {
      for (const id of teams[t]) {
        const tok = this.tokens.get(id);
        if (!tok) continue;
        const ring = this.add.graphics().setDepth(tok.y - 1);
        ring.lineStyle(2, TEAM_INFO[t].colorNum, 1).strokeEllipse(tok.x, tok.y + 3, 24, 12);
        ring.fillStyle(TEAM_INFO[t].colorNum, 0.25).fillEllipse(tok.x, tok.y + 3, 24, 12);
        layer.add(ring);
        this.tweens.add({ targets: ring, alpha: 0.35, duration: 420, yoyo: true, repeat: 3 });
        this.juice.float(tok.x, tok.y - 44, TEAM_INFO[t].short.toUpperCase(), TEAM_INFO[t].color);
      }
    }
  }

  private introCard(kind: MiniKind, b: BoardState, teams: MiniTeams | null) {
    const info = MINI_INFO[kind];
    const isFinale = b.round === b.maxRounds && FINALE_KINDS.includes(kind);
    const bg = this.add.rectangle(0, 0, WORLD.W, WORLD.H, 0x1a1008, 0.6).setOrigin(0);
    const card = this.add.container(WORLD.W / 2, WORLD.H / 2);
    card.add(panel(this, -170, -70, 340, 140));
    const head = isFinale ? `~ FINALE · 🏆 +${FINALE_COCKTAILS} 🍹 ~` : teams ? `~ Minispiel · ${teams.label.toUpperCase()} ~` : '~ Minispiel ~';
    card.add(ink(this, 0, -54, head, { color: RED_INK }));
    const title = ink(this, 0, -36, `${info.icon} ${info.title}`, { size: 16, wrap: 310 });
    card.add(title);
    // Lange Titel brechen um → „à la …“ und Tagline darunter anordnen. Nach dem Roulette standen beide schon auf der
    // Karte – dann nur der Titel (die Regelkarte folgt gleich)
    let y = title.y + title.height + 3;
    const roulette = !!b.roulette && b.roulette.pick !== null;
    const insp = roulette ? '' : miniInspired(kind);
    if (insp) {
      card.add(ink(this, 0, y, insp, { color: '#7a5a3a' }));
      y += 13;
    }
    const tag = roulette ? null : ink(this, 0, Math.max(y + 4, 10), info.tagline, { wrap: 290 });
    if (tag) card.add(tag);
    const kurz = isFinale ? undefined : kurzOf(b, kind);
    // Kurzform unter der Tagline (grün), das Handicap rückt bei Bedarf etwas nach unten
    const ky = tag ? Math.max(31, tag.y + tag.height + 3) : Math.max(y + 4, 10);
    if (kurz) card.add(ink(this, 0, ky, `⚡ ${kurz}`, { color: GREEN_INK, wrap: 310 }));
    // Handicap bei ungleichen Teams: „⚖️ 🟡 +2“ (das kleinere Team startet mit Vorsprung)
    const hc = teams ? teamHandicap(teams.A.length, teams.B.length) : null;
    const hcTeam: Team | null = hc?.A ? 'A' : hc?.B ? 'B' : null;
    if (hc && hcTeam) card.add(ink(this, 0, kurz ? Math.max(46, ky + 14) : 46, `⚖️ ${TEAM_DOT[hcTeam]} +${hc[hcTeam]}`, { color: '#7a5a3a' }));
    this.introLayer.add([bg, card]);
    card.setScale(0.2);
    this.tweens.add({ targets: card, scale: 1, duration: 450, ease: 'Back.out' });
  }

  // ---------------------------------------------------------------- Zeitbudget (Kurzparty)

  /** Uhr-Karte oben links: Restminuten groß, darunter „von 45′“ bzw. „knapp!“, ein Balken für die Restzeit */
  private createBudget() {
    const x = 3, y = 3, w = 54, h = 52;
    this.budgetLayer = this.add.container(0, 0).setDepth(1001).setVisible(false);
    this.budgetLayer.add(panel(this, x, y, w, h));
    this.budgetLayer.add(ink(this, x + w / 2, y + 7, '⏱ ZEIT', { color: '#7a5a3a' }).setScale(0.75));
    this.budgetBig = ink(this, x + w / 2, y + 16, '').setScale(1.5);
    this.budgetSmall = ink(this, x + w / 2, y + 32, '', { color: '#7a5a3a' }).setScale(0.75);
    this.budgetFill = this.add.rectangle(x + 7, y + 42, w - 14, 3, 0x46b04a).setOrigin(0);
    this.budgetLayer.add([this.budgetBig, this.budgetSmall, this.add.rectangle(x + 6, y + 41, w - 12, 5, 0x3d2414).setOrigin(0), this.budgetFill]);
  }

  /** Jeden Frame: Restzeit hochrechnen (der Server schickt den Stand bei jeder Änderung, dazwischen zählt der TV) */
  private tickBudget(b: BoardState) {
    const bud = b.budget;
    this.budgetLayer.setVisible(!!bud);
    if (!bud) return;
    const now = Date.now();
    if (bud.usedMs !== this.budgetBase.used) this.budgetBase = { used: bud.usedMs, at: now };
    const left = bud.totalMs - (this.budgetBase.used + (now - this.budgetBase.at));
    const frac = Phaser.Math.Clamp(left / bud.totalMs, 0, 1);
    this.budgetFill.width = Math.max(0, Math.round(40 * frac));
    this.budgetFill.setFillStyle(frac > 0.5 ? 0x46b04a : frac > 0.2 ? 0xf0973a : 0xc0392b);
    const over = left < 0;
    const mins = over ? Math.ceil(-left / 60_000) : Math.ceil(left / 60_000);
    const key = `${mins}|${over}|${bud.tight}`;
    if (key === this.budgetKey) return;
    this.budgetKey = key;
    this.budgetBig.setText(over ? `+${mins}′` : `${mins}′`).setColor(over ? RED_INK : INK);
    this.budgetSmall.setText(over ? 'drüber' : bud.tight ? 'knapp!' : `von ${Math.round(bud.totalMs / 60_000)}′`).setColor(over || bud.tight ? RED_INK : '#7a5a3a');
  }

  // ---------------------------------------------------------------- Spiele-Roulette

  /** Drei Vorschlagskarten, Stimmen als Porträts darunter; nach der Auflösung dreht das Rad bis zum Sieger */
  private renderRoulette(b: BoardState) {
    const r = b.sub === 'roulette' ? (b.roulette ?? null) : null;
    const key = r ? String(r.seq) : '';
    if (key !== this.rouletteKey) {
      this.rouletteKey = key;
      this.rouletteVotesKey = '';
      this.rouletteLayer.removeAll(true);
      this.rouletteCards = [];
      this.rouletteFoot = null;
      if (!r) return;
      const teams = b.teams ?? null;
      if (teams && this.teamsShownSeq !== r.seq) {
        // Team-Spiel nach Feldfarbe: erst zeigen, wer auf Rot und wer auf Blau steht – dann die Karten
        this.teamsShownSeq = r.seq;
        this.rig.hud(() => this.teamsFx(teams, this.rouletteLayer));
        this.time.delayedCall(1700, () => {
          const now = getState()?.board;
          if (this.rouletteKey === key && now?.roulette) this.openRoulette(now, now.roulette);
        });
        return;
      }
      return this.openRoulette(b, r);
    }
    if (r && this.rouletteCards.length) this.updateRoulette(b, r);
  }

  private openRoulette(b: BoardState, r: BoardRoulette) {
    this.rig.hud(() => this.buildRoulette(b, r));
    sfx('whistle', { vol: 0.6 });
    say(b.budget?.tight ? 'Spiele-Roulette! Die Zeit wird knapp – nur noch kurze Spiele.' : 'Spiele-Roulette! Stimmt am Handy ab.');
    this.updateRoulette(b, r);
  }

  private buildRoulette(b: BoardState, r: BoardRoulette) {
    const L = this.rouletteLayer;
    L.add(this.add.rectangle(0, 0, WORLD.W, WORLD.H, 0x1a1008, 0.55).setOrigin(0));
    L.add(panel(this, 22, 60, 436, 198));
    const teams = b.teams ?? null;
    L.add(ink(this, WORLD.W / 2, 67, teams ? `~ Spiele-Roulette · ${teams.label.toUpperCase()} ~` : '~ Spiele-Roulette ~', { color: RED_INK }));
    // Statuszeile unter dem Titel: wer schon gestimmt hat, auf wen gewartet wird, später das Rad
    this.rouletteFoot = ink(this, WORLD.W / 2, 79, '', { color: '#7a5a3a' }).setScale(0.75);
    L.add(this.rouletteFoot);
    const n = r.offers.length;
    const cw = 130, gap = 9;
    const x0 = WORLD.W / 2 - (n * cw + (n - 1) * gap) / 2;
    r.offers.forEach((kind, i) => {
      const info = MINI_INFO[kind];
      const c = this.add.container(x0 + i * (cw + gap) + cw / 2, 90);
      c.add(panel(this, -cw / 2, 0, cw, 150));
      c.add(txt(this, 0, 6, info.icon, { size: 24, shadow: false }));
      const title = fitText(ink(this, 0, 38, info.title, { wrap: cw - 12 }), cw - 10);
      c.add(title);
      let y = 38 + title.displayHeight + 3;
      const insp = miniInspired(kind);
      if (insp) {
        const t = ink(this, 0, y, insp, { color: '#7a5a3a' });
        t.setScale(Math.min(0.75, (cw - 10) / Math.max(1, t.width)));
        c.add(t);
        y += 10;
      }
      // Kurzform (grün) – sonst die Tagline; schrumpft, wenn sie bis an die Dauer-Zeile reichen würde
      const kurz = kurzOf(b, kind);
      const body = ink(this, 0, y + 2, kurz ? `⚡ ${kurz}` : info.tagline, { color: kurz ? GREEN_INK : INK, wrap: (cw - 14) / 0.75 }).setScale(0.75);
      if (y + 2 + body.displayHeight > 101) body.setScale(Math.max(0.5, (0.75 * (101 - y - 2)) / body.displayHeight));
      c.add(body);
      // Haltung erst im Spiel (Regelkarte) – hier nur die Dauer
      c.add(ink(this, 0, 104, minLabel(b, kind), { color: '#7a5a3a' }).setScale(0.75));
      c.add(this.add.rectangle(-cw / 2 + 8, 115, cw - 16, 1, 0x7a5a3a, 0.5).setOrigin(0));
      // Stimmen: Zahl oben rechts, Porträts unten (baut updateRoulette neu)
      const badge = this.add.container(cw / 2 - 12, 10).setName('badge');
      badge.add(this.add.circle(0, 0, 8, 0xa8342a).setStrokeStyle(1, 0x2d1b12));
      badge.add(txt(this, 0, -4, '0', { size: 8 }).setName('n'));
      badge.setVisible(false);
      c.add(badge);
      c.setScale(0.2);
      this.tweens.add({ targets: c, scale: 1, duration: 380, ease: 'Back.out', delay: i * 110 });
      L.add(c);
      this.rouletteCards.push(c);
    });
    // Unten: Zeitbudget knapp (die Teams zeigen Ringe und GELB/BLAU über den Köpfen)
    if (b.budget?.tight) L.add(ink(this, WORLD.W / 2, 245, '⏱ knapp → nur kurze', { color: RED_INK }).setScale(0.75));
  }

  /** Stimmen (Porträts, Zahl), Statuszeile „3/8 haben gestimmt“ – und nach der Auflösung das Rad */
  private updateRoulette(b: BoardState, r: BoardRoulette) {
    const key = JSON.stringify([r.votes, r.pick]);
    if (key === this.rouletteVotesKey) return;
    const first = this.rouletteVotesKey === '';
    this.rouletteVotesKey = key;
    this.rig.hud(() => {
      this.rouletteCards.forEach((c, i) => {
        (c.getByName('voters') as Phaser.GameObjects.Container | null)?.destroy();
        const ids = b.order.filter((id) => r.votes[id] === i);
        const g = this.add.container(0, 121).setName('voters');
        const shown = ids.slice(0, 6);
        shown.forEach((id, k) => {
          const p = playerById(id);
          if (p) g.add(this.add.image((k - (shown.length - 1) / 2) * 19, 0, ensurePortrait(this, p.look)).setOrigin(0.5, 0));
        });
        if (ids.length > shown.length) g.add(ink(this, 0, 17, `+${ids.length - shown.length}`, { color: '#7a5a3a' }).setScale(0.75));
        c.add(g);
        const badge = c.getByName('badge') as Phaser.GameObjects.Container;
        badge.setVisible(ids.length > 0);
        (badge.getByName('n') as Phaser.GameObjects.Text).setText(String(ids.length));
      });
    });
    const here = b.order.filter((id) => !playerById(id)?.removed);
    const voted = here.filter((id) => id in r.votes);
    const missing = here.filter((id) => !(id in r.votes) && playerById(id)?.connected !== false);
    const offline = here.filter((id) => !(id in r.votes) && playerById(id)?.connected === false);
    const names = (ids: string[]) => ids.map((id) => (playerById(id)?.name ?? '?').replace(/^Bot\s+/, '').slice(0, 8)).join(', ');
    if (r.pick === null) {
      const wait = missing.length && missing.length <= 3 ? `  ·  ⏳ ${names(missing)}` : '';
      const off = offline.length ? `  ·  📵 ${names(offline)}` : '';
      this.rouletteFoot?.setText(`📱 ${voted.length}/${here.length}${wait}${off}`);
      if (!first) sfx('select', { vol: 0.5, pitch: 1 + voted.length * 0.04 });
      return;
    }
    this.spinRoulette(b, r);
  }

  /** Rad: der Rahmen springt von Karte zu Karte (bei Gleichstand nur zwischen den gleichauf liegenden), bremst ab, landet beim Sieger */
  private spinRoulette(b: BoardState, r: BoardRoulette) {
    const pick = r.pick!;
    const key = this.rouletteKey;
    const tie = !!r.tied && r.tied.length > 1;
    const cands = tie ? r.tied! : r.offers.map((_, i) => i);
    const votes = Object.values(r.votes).filter((v) => v === pick).length;
    this.rouletteFoot?.setText(tie || !Object.keys(r.votes).length ? '🎲 Los entscheidet …' : 'Das Rad dreht sich …');
    sfx('drumroll', { vol: 0.6 });
    const frame = this.rig.hud(() => this.add.rectangle(-500, -500, 138, 156).setStrokeStyle(3, 0xffd25e).setFillStyle(0xffd25e, 0.12));
    this.rouletteLayer.add(frame);
    const seq: number[] = [];
    const start = Math.floor(Math.random() * cands.length);
    const laps = cands.length > 1 ? 3 : 1;
    for (let k = 0; k <= 40; k++) {
      const idx = cands[(start + k) % cands.length];
      seq.push(idx);
      if (k >= laps * cands.length && idx === pick) break;
    }
    // Abstände wachsen (das Rad bremst) – zusammen ≈ ROULETTE_SPIN_MS − 700 ms, dann steht der Sieger fest
    const steps = seq.length;
    const total = Math.max(800, ROULETTE_SPIN_MS - 700);
    const a = total / steps / 2;
    const grow = (total - a * steps) / Math.max(1, (steps * (steps - 1)) / 2);
    let t = 0;
    seq.forEach((idx, k) => {
      this.time.delayedCall(t, () => {
        if (this.rouletteKey !== key) return;
        const card = this.rouletteCards[idx];
        if (!card) return;
        frame.setPosition(card.x, card.y + 75);
        sfx('tick', { vol: 0.5, pitch: 1.3 - (k / steps) * 0.4 });
        if (k === steps - 1) this.rouletteWinner(r, idx, votes, tie);
      });
      t += a + grow * k;
    });
  }

  private rouletteWinner(r: BoardRoulette, idx: number, votes: number, tie: boolean) {
    const card = this.rouletteCards[idx];
    const title = MINI_INFO[r.offers[idx]].title;
    this.rouletteCards.forEach((c, i) => i !== idx && c.setAlpha(0.45));
    this.tweens.add({ targets: card, scale: 1.08, duration: 180, yoyo: true, ease: 'Quad.out' });
    sfx('fanfare', { vol: 0.8 });
    this.juice.burst(card.x, card.y + 40, 'confetti', 40);
    this.rouletteFoot?.setText(!tie && votes ? `${title} – ${votes} ${votes === 1 ? 'Stimme' : 'Stimmen'}!` : `Das Los sagt: ${title}!`);
    say(`${title}!`);
  }

  // ---------------------------------------------------------------- Bonus-Cocktails am Ende

  private renderBonus(b: BoardState) {
    const bonus = b.sub === 'bonus' ? b.bonus : null;
    if (!bonus) {
      if (this.bonusKey) this.bonusLayer.removeAll(true);
      this.bonusKey = '';
      return;
    }
    const key = `${bonus.shown}-${bonus.revealed}`;
    if (key === this.bonusKey) return;
    const prev = this.bonusKey;
    this.bonusKey = key;
    if (bonus.shown === 0) {
      if (!prev) {
        this.rig.hud(() => this.juice.banner('BONUS-COCKTAILS!', bonus.awards.length ? '+1 🍹 je Preis' : 'Heute ohne Bonus', 2000));
        sfx('cheer', { vol: 0.6 });
        say('Und jetzt: die Bonus-Cocktails!');
      }
      return;
    }
    const award = bonus.awards[bonus.shown - 1];
    if (!bonus.revealed) {
      this.bonusLayer.removeAll(true);
      this.bonusCard(award, bonus.shown, bonus.awards.length, false);
      sfx('drumroll');
      return;
    }
    this.bonusLayer.removeAll(true);
    this.bonusCard(award, bonus.shown, bonus.awards.length, true);
    sfx('fanfare');
    this.juice.burst(WORLD.W / 2, 110, 'confetti', 60);
    this.cameras.main.shake(180, 0.004);
    const names = award.winners.map((id) => spokenName(playerById(id)?.name));
    say(`${spokenTitle(award.title)}: ${names.join(' und ')}! Plus ein Cocktail.`);
    for (const id of award.winners) {
      const t = this.tokens.get(id);
      if (t) this.juice.float(t.x, t.y - 44, '+1 COCKTAIL', '#f07aa8');
    }
  }

  private bonusCard(a: BoardAward, idx: number, total: number, revealed: boolean) {
    this.rig.hud(() => this.buildBonusCard(a, idx, total, revealed));
  }

  private buildBonusCard(a: BoardAward, idx: number, total: number, revealed: boolean) {
    const bg = this.add.rectangle(0, 0, WORLD.W, WORLD.H, 0x0a0818, 0.55).setOrigin(0);
    const card = this.add.container(WORLD.W / 2, WORLD.H / 2 + 6);
    card.add(panel(this, -160, -82, 320, 164));
    card.add(ink(this, 0, -70, `~ Bonus-Cocktail ${idx}/${total} ~`, { color: RED_INK }));
    // Titel mit Symbol + Wert erklären sich („⭐ Minispiel-Star · 34 🪙“) – ohne Beschreibung
    card.add(ink(this, 0, -54, a.title, { size: 16 }));
    if (!revealed) {
      const q = ink(this, 0, 0, '? ? ?', { size: 24 });
      card.add(q);
      this.tweens.add({ targets: q, scale: 1.15, duration: 160, yoyo: true, repeat: -1 });
    } else {
      const n = a.winners.length;
      const shown = a.winners.slice(0, 6);
      const gap = Math.min(48, 280 / Math.max(1, shown.length));
      shown.forEach((id, i) => {
        const p = playerById(id);
        if (!p) return;
        const px = (i - (shown.length - 1) / 2) * gap;
        const img = this.add.image(px, 22, ensurePortrait(this, p.look)).setOrigin(0.5, 1).setScale(n > 3 ? 1.5 : 2);
        card.add(img);
        card.add(ink(this, px, 26, p.name.slice(0, n > 3 ? 6 : 10)));
        img.setScale(0.2);
        this.tweens.add({ targets: img, scale: n > 3 ? 1.5 : 2, duration: 380, ease: 'Back.out', delay: i * 80 });
      });
      if (n > shown.length) card.add(ink(this, 0, 38, `+${n - shown.length} weitere`, { color: '#7a5a3a' }));
      const tie = a.tied?.filter((id) => !a.winners.includes(id)) ?? [];
      card.add(ink(this, 0, 50, tie.length ? `${a.value} ${a.unit} · = ${tie.map((id) => playerById(id)?.name.slice(0, 8) ?? '?').join(', ')} → Hinterer gewinnt` : `${a.value} ${a.unit}`, { color: '#7a5a3a', wrap: 300 }));
      card.add(txt(this, 0, 64, `+1 COCKTAIL${n > 1 ? ' für jeden' : ''}`, { color: GOLD }));
    }
    this.bonusLayer.add([bg, card]);
    if (!revealed) {
      card.setScale(0.2);
      this.tweens.add({ targets: card, scale: 1, duration: 420, ease: 'Back.out' });
    }
  }

  private animateRoll(b: BoardState) {
    const roll = b.lastRoll!;
    const tok = this.tokens.get(roll.playerId);
    if (!tok || !roll.path.length) return;
    this.animating.add(roll.playerId);

    if (roll.kind === 'bahn') return this.rideTrain(roll.playerId, tok, roll.path[roll.path.length - 1], b);

    if (roll.kind === 'taxi') {
      // Ein großer Hüpfer direkt zur Bar
      const p = this.posFor(roll.path[roll.path.length - 1], roll.playerId, b.order);
      sfx('whoosh', { x: tok.x });
      this.juice.burst(tok.x, tok.y, 'puff', 8);
      this.tweens.add({ targets: tok, x: p.x, duration: TAXI_MS - 80, ease: 'Sine.inOut' });
      this.tweens.add({ targets: tok, y: p.y - 40, duration: (TAXI_MS - 80) / 2, ease: 'Quad.out', yoyo: true, onComplete: () => {
        tok.setPosition(p.x, p.y);
        this.juice.burst(p.x, p.y, 'sand', 8);
        sfx('bonk', { x: p.x, vol: 0.6 });
        this.animating.delete(roll.playerId);
      } });
      return;
    }

    const lead = roll.kind === 'cont' ? 0 : MOVE_LEAD_MS;
    if (roll.kind === 'roll') {
      // Würfel über der Figur – die Augenzahl steht schon fest (Würfelfenster), nur kurz aufpoppen
      const dice = this.add.container(Phaser.Math.Clamp(tok.x, 30, WORLD.W - 30), Math.max(78, tok.y - 52)).setDepth(2000);
      dice.add(panel(this, -13, -13, 26, 26));
      dice.add(ink(this, 0, -4, String(roll.value), { size: 8 }));
      dice.setScale(0.3);
      this.tweens.add({ targets: dice, scale: 1.2, duration: 160, ease: 'Back.Out', onComplete: () => this.tweens.add({ targets: dice, scale: 1, duration: 120 }) });
      sfx('select', { x: dice.x });
      this.tweens.add({ targets: dice, alpha: 0, delay: lead + roll.path.length * STEP_MS, duration: 250, onComplete: () => dice.destroy() });
    }

    // Die Kamera fährt mit (directCamera); großer Wurf = Moderator-Spruch
    if (roll.kind === 'roll') {
      const nm = spokenName(playerById(roll.playerId)?.name);
      if (roll.value >= 8) chatter('bigRoll', nm, String(roll.value), 0.8);
      else if (roll.value === 1) chatter('smallRoll', nm, '1', 0.6);
    }
    tok.play('walk', 1.6);

    // Schritt für Schritt hüpfen (Schnelldurchlauf)
    const steps = roll.path.map((f) => this.posFor(f, roll.playerId, b.order));
    steps.forEach((p, i) => {
      this.time.delayedCall(lead + i * STEP_MS, () => {
        this.tweens.add({
          targets: tok,
          x: p.x,
          y: p.y - 6,
          duration: STEP_MS / 2,
          ease: 'Quad.out',
          onComplete: () => this.tweens.add({ targets: tok, y: p.y, duration: STEP_MS / 2 - 10 }),
        });
        sfx('jump', { x: p.x, pitch: 0.9 + (i % 2) * 0.1, vol: 0.5 });
        if (i === steps.length - 1) {
          this.time.delayedCall(STEP_MS, () => {
            this.animating.delete(roll.playerId);
            tok.setData('goal', `${p.x},${p.y}`);
            tok.play('idle');
          });
        }
      });
    });
  }

  /**
   * Teleport: Figur steigt ein (schrumpft), das Fahrzeug fährt zur anderen Station, Figur steigt aus. Gartenbahn: die Lok
   * fährt im Bogen über den Garten; Fähre: übers Becken von Anleger zu Anleger; Seilbahn: die Gondel am Seil entlang.
   */
  private rideTrain(id: string, tok: Figure, to: number, b: BoardState) {
    if (this.sc.ride !== 'arc') return this.rideVehicle(id, tok, to, b);
    const p = this.posFor(to, id, b.order);
    const from = { x: tok.x, y: tok.y };
    const dur = BAHN_MS - 150;
    this.train?.destroy();
    const train = txt(this, from.x, from.y - 12, '🚂', { size: 16, shadow: false }).setDepth(2200).setOrigin(0.5).setScale(1.5);
    train.setFlipX(p.x > from.x);
    this.train = train;
    this.tweens.add({ targets: tok, scale: 0.2, alpha: 0, duration: 180 });
    sfx('whoosh', { x: from.x });
    const o = { k: 0 };
    this.tweens.add({
      targets: o,
      k: 1,
      delay: 160,
      duration: dur - 160,
      ease: 'Sine.inOut',
      onUpdate: () => {
        const x = from.x + (p.x - from.x) * o.k;
        const y = from.y - 12 + (p.y - from.y) * o.k - Math.sin(o.k * Math.PI) * 50;
        train.setPosition(x, y);
        if (Math.random() < 0.3) this.juice.burst(x, y - 6, 'smoke', 1);
      },
      onComplete: () => {
        train.destroy();
        if (this.train === train) this.train = null;
        tok.setPosition(p.x, p.y).setData('goal', `${p.x},${p.y}`);
        this.tweens.add({ targets: tok, scale: 1, alpha: 1, duration: 220, ease: 'Back.Out' });
        this.juice.burst(p.x, p.y, 'puff', 8);
        sfx('bonk', { x: p.x, vol: 0.6 });
        this.animating.delete(id);
      },
    });
  }

  /**
   * Fähre/Gondel: das geparkte Fahrzeug (Requisite) kommt zur Station der Figur, nimmt sie mit und bleibt an der
   * Zielstation stehen. Fähre gerade übers Wasser mit leichtem Schaukeln, Gondel am Seil mit kleinem Durchhang.
   */
  private rideVehicle(id: string, tok: Figure, to: number, b: BoardState) {
    const sc = this.sc;
    const fromField = b.pos[id];
    const anchor = (f: number) => sc.anchors?.[f] ?? this.def.pos[f];
    const A = anchor(fromField), Z = anchor(to);
    const p = this.posFor(to, id, b.order);
    const boat = sc.ride === 'boat';
    const key = boat ? 'hafen_ferry' : 'berg_gondola';
    const parked = this.props.get(key);
    // Requisite: Ursprung unten Mitte – Fähre liegt 8 px unter dem Anleger, die Gondel hängt mit dem Laufwerk am Seil
    const dy = boat ? 8 : 22;
    if (parked) this.tweens.killTweensOf(parked);
    parked?.setVisible(false);
    this.train?.destroy();
    const v = this.add.image(A.x, A.y + dy, ensureTex(this, key, sc.vehicle!)).setOrigin(0.5, 1).setDepth(2200);
    v.setFlipX(boat ? Z.y < A.y : false);
    this.train = v;
    this.tweens.add({ targets: tok, scale: 0.2, alpha: 0, x: A.x, y: A.y, duration: 220 });
    sfx(boat ? 'splash' : 'whoosh', { x: A.x, vol: 0.5 });
    const dur = BAHN_MS - 150;
    const o = { k: 0 };
    this.tweens.add({
      targets: o,
      k: 1,
      delay: 200,
      duration: dur - 200,
      ease: 'Sine.inOut',
      onUpdate: () => {
        const x = A.x + (Z.x - A.x) * o.k;
        const y = A.y + (Z.y - A.y) * o.k + (boat ? Math.sin(o.k * Math.PI * 6) * 1.2 : Math.sin(o.k * Math.PI) * 3);
        v.setPosition(x, y + dy);
        if (boat && Math.random() < 0.35) this.juice.burst(x + Phaser.Math.Between(-12, 12), y + dy - 2, 'foam', 1);
      },
      onComplete: () => {
        v.destroy();
        if (this.train === v) this.train = null;
        parked?.setPosition(Z.x, Z.y + dy).setVisible(true);
        parkedAt.set(key, { x: Z.x, y: Z.y + dy });
        this.bob(key);
        tok.setPosition(p.x, p.y).setData('goal', `${p.x},${p.y}`);
        this.tweens.add({ targets: tok, scale: 1, alpha: 1, duration: 220, ease: 'Back.Out' });
        this.juice.burst(p.x, p.y, 'puff', 8);
        sfx('bonk', { x: p.x, vol: 0.6 });
        this.animating.delete(id);
      },
    });
  }
}
