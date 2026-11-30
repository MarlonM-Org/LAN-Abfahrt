import Phaser from 'phaser';
import type { GameState, SumoState } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { SUMO, sumoIdx, sumoTileX, sumoTileY } from '../../shared/sumo';
import {
  TEICH_LATERNEN, TEICH_TORO, TEICH_TRITTSTEINE, TEICH_UFER, paintSumoTeich, sumoAhorn, sumoBambus, sumoBlatt, sumoBruecke, sumoGlow, sumoKirsche,
  sumoKoi, sumoLaterne, sumoLeinen, sumoPfahl, sumoPfosten, sumoPlank, sumoSchwimmer, sumoSeerose, sumoToro, sumoTorii, sumoTreibholz, sumoWelle,
} from '../art/sumo';
import { rng, type Pix } from '../art/pix';
import { SPECTATOR } from '../../shared/spectator';
import { bus, getState, playerById } from './store';
import { pcol } from './playerColor';
import { ensurePortrait, figure, type Figure } from './textures';
import { Countdown, backPlate, background, ensureTex, ink, panel, tagName, txt } from './ui';
import { Juice } from './juice';
import { SnapBuffer, lerpJump } from './interp';
import { sfx } from './sfx';
import { CameraRig } from './camera';
import { sway } from './ambient';
import { Replay } from './replay';
import { spokenName } from './speech';
import { roundGoal, roundScore } from './hinweis';

const T = SUMO.TILE;
const hexNum = (h: string) => parseInt(h.slice(1), 16);
/** Spieler stehen über den Planken (Planken-Tiefe = Reihe 0…12) */
const figDepth = (y: number) => 100 + y;
/**
 * Tiefen der Garten-Kulisse: Kois/Seerosen/Pfähle im Wasser unter den Planken (0…12), Geländer und Deko darüber,
 * Laternen-Leinen knapp unter den Figuren (100 + y ≥ 144) – nichts Großes liegt über einer Figur.
 */
const D = { koi: -8, pad: -6, pfahl: -5, warm: 13, pfosten: 30, seil: 31, deko: 35, welle: 95, leine: 139, laterne: 140, glow: 141, gluehwurm: 1620, blatt: 1630 };
/** Seil des Geländers: so weit unter der Pfostenkappe angeknotet, so weit hängt es durch */
const SEIL_Y = 10;
const SEIL_SAG = 3;
/** Liegt ein Punkt am Ufer oder auf der Insel (mit Rand)? Dort schwimmen weder Kois noch Seerosen */
const amUfer = (x: number, y: number, m = 0) => TEICH_UFER.some((ells) => ells.some(([cx, cy, rx, ry]) => ((x - cx) / (rx + m)) ** 2 + ((y - cy) / (ry + m)) ** 2 <= 1));
/** Freihalten: Torbogen, Trittsteine, Brücke */
const frei = (x: number, y: number) =>
  (x < 40 && y > 108 && y < 162) || (y < 66 && x > 340) || TEICH_TRITTSTEINE.some(([sx, sy]) => Math.abs(sx - x) < 12 && Math.abs(sy - y) < 9);

interface Koi {
  img: Phaser.GameObjects.Image;
  v: number;
  x: number;
  y: number;
  a: number;
  tx: number;
  ty: number;
  speed: number;
  fleeUntil: number;
  frameAt: number;
  frame: number;
}

interface Post {
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
}

interface Fig {
  f: Figure;
  ring: Phaser.GameObjects.Ellipse;
  swim: Phaser.GameObjects.Container;
  x: number;
  y: number;
  alive: boolean;
  dash: boolean;
  hits: number;
  dustAt: number;
  color: string;
}

/** Sumo-Steg: dunkler Holzsteg über einem Koi-Teich im japanischen Garten (Abend), der wegbricht – alle schubsen sich ins Wasser */
export class SumoScene extends Phaser.Scene {
  private planks = new Map<number, Phaser.GameObjects.Image>();
  /** Geländer-Pfosten am Stegrand: Schlüssel = Planke·2 (+1 = Vorderkante) */
  private posts = new Map<number, Post>();
  /** Seilstücke zwischen zwei Pfosten (Schlüssel) */
  private ropes: [number, number][] = [];
  private ropeTex: Phaser.Textures.CanvasTexture | null = null;
  /** Seerosen und Treibholz der Runde (liegen nur auf freiem Wasser) */
  private pond: Phaser.GameObjects.Image[] = [];
  private kois: Koi[] = [];
  /** Freie Wasserstellen, zu denen die Kois schwimmen */
  private waterSpots: [number, number][] = [];
  /** Zuschauer-Wellen am TV (seq → Kamm) */
  private waveImgs = new Map<number, { img: Phaser.GameObjects.Image; sprayAt: number }>();
  private figs = new Map<string, Fig>();
  private hud!: Phaser.GameObjects.Container;
  private banner!: Phaser.GameObjects.Text;
  private sub!: Phaser.GameObjects.Text;
  private latest: SumoState | null = null;
  /** Wiedergabe-Uhr (60 ms hinter dem Server), Figuren laufen dazwischen interpoliert */
  private buf = new SnapBuffer<SumoState>();
  private hudKey = '';
  private phaseKey = '';
  private round = 0;
  private suddenShown = false;
  private clock = new Countdown();
  private juice!: Juice;
  private cheerRound = 0;
  private rig!: CameraRig;
  /** Finale: die beiden letzten Spieler, auf die die Kamera zoomt */
  private duel: string[] = [];
  /** Wiederholung des letzten Rauswurfs (replay.ts) */
  private replay!: Replay;
  /** Letzter Platsch: Serverzeit des Standes, wer, wer geschubst hat (dessen `pushes` stieg im selben Stand) */
  private lastFall: { ts: number; id: string; by: string | null } | null = null;
  private prevPushes = new Map<string, number>();
  /** Lebt laut gezeigtem Stand der Wiederholung? (Platsch nachspielen) */
  private rpAlive = new Map<string, boolean>();

  constructor() {
    super('sumo');
  }

  create() {
    this.planks.clear();
    this.figs.clear();
    this.posts.clear();
    this.ropes = [];
    this.pond = [];
    this.kois = [];
    this.waterSpots = [];
    this.waveImgs.clear();
    this.latest = null;
    this.hudKey = '';
    this.phaseKey = '';
    this.round = 0;
    this.suddenShown = false;
    this.cheerRound = 0;
    this.buf = new SnapBuffer();
    this.juice = new Juice(this, { depth: 1650, clock: this.buf });

    // Koi-Teich im japanischen Garten, Abend (feste Stimmung – folgt nicht der Tageszeit des Raums)
    background(this, 'sumo_teich', WORLD.W, WORLD.H, (p) => paintSumoTeich(p, WORLD.W, WORLD.H));
    // Kräusel, die im Laternenlicht glitzern
    for (let i = 0; i < 16; i++) {
      const x = 10 + ((i * 97) % 460);
      const y = 40 + ((i * 53) % 225);
      const w = this.add.rectangle(x, y, 5 + (i % 3) * 2, 1, i % 4 ? 0xbfe3cc : 0xffd9a0, 0.55).setDepth(-900);
      this.tweens.add({ targets: w, x: x + 5, alpha: 0.08, duration: 1600 + (i % 4) * 350, yoyo: true, repeat: -1, ease: 'Sine.inOut', delay: i * 140 });
    }
    // Pfähle unter dem Steg (sieht man erst, wenn die Planken weg sind)
    for (let r = 1; r < SUMO.ROWS; r += 3) {
      for (let c = (r % 2) + 1; c < SUMO.COLS; c += 4) {
        this.add.image(sumoTileX(c) + T / 2, sumoTileY(r) + T / 2 + 2, ensureTex(this, 'sumo_pfahl', sumoPfahl)).setDepth(D.pfahl);
      }
    }
    // Seil des Geländers: eine Leinwand über der ganzen Welt, wird je Runde (und wenn ein Pfosten fällt) neu gezeichnet
    this.ropeTex = this.textures.exists('sumo_seil') ? (this.textures.get('sumo_seil') as Phaser.Textures.CanvasTexture) : this.textures.createCanvas('sumo_seil', WORLD.W, WORLD.H);
    this.add.image(0, 0, 'sumo_seil').setOrigin(0, 0).setDepth(D.seil);
    this.drawRopes();

    this.garden();
    this.spawnKois();

    // Kamera-Regie: im Finale (zwei übrig) auf die beiden zoomen – HUD und Banner bleiben auf der festen HUD-Kamera
    this.rig = new CameraRig(this, { w: WORLD.W, h: WORLD.H, lerp: 0.05 });
    this.duel = [];
    this.rig.hud(() => {
      this.hud = this.add.container(0, 0).setDepth(2000);
      this.banner = txt(this, WORLD.W / 2, 118, '', { size: 16, color: '#ffd25e' }).setDepth(2001);
      this.sub = txt(this, WORLD.W / 2, 142, '', { size: 8 }).setDepth(2001);
      // Dunkle Plakette, damit die Texte über den Figuren lesbar bleiben
      backPlate(this, [this.banner, this.sub], 2000);
    });
    // Nach der Kamera-Regie anlegen: die Wiederholung stellt die Kamera als Letzte
    this.lastFall = null;
    this.prevPushes.clear();
    this.rpAlive.clear();
    this.replay = new Replay(this, { kind: 'sumo', juice: this.juice, onStart: () => this.onReplay(true), onEnd: () => this.onReplay(false) });
    const fn = (s: GameState) => this.onState(s);
    bus.on('state', fn);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', fn));
    const s = getState();
    if (s) this.onState(s);
  }

  update(_t: number, delta: number) {
    this.swimKois(Math.min(0.05, delta / 1000) * this.time.timeScale);
    const st = this.latest;
    const s = this.buf.sample();
    if (!st || !s) return;
    const now = this.time.now;
    this.drawWaves(s.a, s.b, s.f, now);
    for (const [id, p] of Object.entries(s.b.players)) {
      const a = this.figs.get(id);
      if (!a) continue;
      // Wiederholung: wer laut gezeigtem Stand noch auf dem Steg ist, steht wieder da – und platscht nochmal
      if (this.replay.active && !this.replayFig(id, a, p.alive)) continue;
      if (!this.replay.active && !a.alive) {
        // im Schwimmring dümpeln
        a.swim.setY(a.y + Math.sin(now / 320 + a.x) * 1.2);
        continue;
      }
      const ox = a.x;
      const oy = a.y;
      const pa = s.a.players[id] ?? p;
      a.x = lerpJump(pa.x, p.x, s.f, 40);
      a.y = lerpJump(pa.y, p.y, s.f, 40);
      const moving = Math.hypot(a.x - ox, a.y - oy) > 0.15;
      const img = a.f.getData('img') as Phaser.GameObjects.Image;
      img.setFlipX(p.f < 0);
      if (p.stun) {
        img.setAngle(Math.sin(now / 40) * 14).setY(0);
        a.f.play('hit');
      } else if (p.dash) {
        img.setAngle(p.f * 14).setY(-1);
        a.f.play('walk', 2);
      } else {
        img.setAngle(0).setY(0);
        a.f.play(moving ? 'walk' : 'idle');
      }
      a.f.setPosition(a.x, a.y + 3).setDepth(figDepth(a.y)).setAlpha(p.away ? 0.4 : 1); // away = Verbindung weg (eingefroren)
      a.ring.setPosition(a.x, a.y + 2);
      // Staubspur beim Sprinten – und beim Weggeschubst-Werden (der Getroffene rutscht sichtbar über die Planken)
      if ((p.dash || p.stun) && now - a.dustAt > 45) {
        a.dustAt = now;
        this.dust(p.stun ? a.x : a.x - p.f * 5, a.y + 2);
      }
    }
    // Knackende Planken blinken rötlich
    const blink = Math.floor(now / 140) % 2 === 0;
    for (const img of this.planks.values()) if (img.getData('cracked')) img.setTint(blink ? 0xff9a80 : 0xffd2b0);
    if (st.sub === 'countdown') this.banner.setText(String(Math.max(1, this.clock.seconds)));
  }

  // ---------------------------------------------------------------- Zustand

  private resetRound(st: SumoState) {
    for (const img of this.planks.values()) img.destroy();
    this.planks.clear();
    this.suddenShown = false;
    for (let i = 0; i < st.tiles.length; i++) {
      if (st.tiles[i] === '.') continue;
      const c = i % SUMO.COLS;
      const r = Math.floor(i / SUMO.COLS);
      const v = (c * 7 + r * 3) % 4;
      const img = this.add.image(sumoTileX(c), sumoTileY(r), ensureTex(this, `sumo_planke${v}`, () => sumoPlank(v))).setOrigin(0, 0).setDepth(r);
      img.setData('v', v);
      this.planks.set(i, img);
    }
    this.railing(st.tiles);
    this.lilies(st.tiles, st.round);
    for (const [id, p] of Object.entries(st.players)) {
      let a = this.figs.get(id);
      if (!a) {
        const pl = playerById(id);
        if (!pl) continue;
        const color = pcol(id).hex;
        const ring = this.add.ellipse(p.x, p.y + 2, 15, 6).setStrokeStyle(1, hexNum(color)).setDepth(50);
        const f = figure(this, pl.look, p.x, p.y + 3);
        const swim = this.add.container(p.x, p.y).setDepth(60);
        swim.add(this.add.image(0, -1, ensurePortrait(this, pl.look)).setOrigin(0.5, 1));
        swim.add(this.add.image(0, 3, ensureTex(this, `sumo_schwimmer_${color}`, () => sumoSchwimmer(color))).setOrigin(0.5, 1));
        a = { f, ring, swim, x: p.x, y: p.y, alive: true, dash: false, hits: p.hits, dustAt: 0, color };
        this.figs.set(id, a);
      }
      a.x = p.x;
      a.y = p.y;
      a.alive = p.alive;
      a.hits = p.hits;
      this.tweens.killTweensOf([a.f, a.swim]);
      a.f.setVisible(p.alive).setAlpha(1).setAngle(0).setScale(1).setPosition(p.x, p.y + 3);
      a.ring.setVisible(p.alive).setPosition(p.x, p.y + 2);
      a.swim.setVisible(false);
    }
  }

  private onState(s: GameState) {
    if (s.mini?.kind !== 'sumo') return;
    const st = s.mini.state;
    this.latest = st;
    this.buf.push(st.t, st);
    if (st.round !== this.round) {
      this.round = st.round;
      this.resetRound(st);
    }
    const key = `${st.sub}-${st.round}`;
    if (key !== this.phaseKey) {
      this.phaseKey = key;
      this.clock.set(st.endsIn);
      this.onPhase(st);
    }

    // Planken: knacken und wegbrechen
    for (const [i, img] of this.planks) {
      const t = st.tiles[i];
      const v = img.getData('v') as number;
      if (t === '!' && !img.getData('cracked')) {
        img.setData('cracked', true);
        img.setTexture(ensureTex(this, `sumo_planke${v}c`, () => sumoPlank(v, true)));
        sfx('crack', { x: img.x + T / 2, vol: 0.6 });
        const x0 = img.x;
        this.tweens.add({ targets: img, x: x0 + 1, duration: 60, yoyo: true, repeat: -1 });
      } else if (t === '.') {
        this.planks.delete(i);
        this.tweens.killTweensOf(img);
        this.tweens.add({
          targets: img,
          y: img.y + 7,
          angle: (i % 2 ? 1 : -1) * 12,
          alpha: 0,
          duration: 420,
          ease: 'Quad.in',
          onComplete: () => img.destroy(),
        });
        this.ripple(img.x + T / 2, img.y + T / 2 + 4, 0.6);
        // Planke bricht: Holzsplitter + kleiner Platscher; Geländer-Pfosten darauf kippen mit ins Wasser
        this.juice.burst(img.x + T / 2, img.y + T / 2, 'wood', 7);
        this.juice.burst(img.x + T / 2, img.y + T / 2 + 4, 'foam', 3);
        sfx('crack', { x: img.x + T / 2, pitch: 0.7 });
        sfx('splash', { x: img.x + T / 2, vol: 0.35, pitch: 1.3, delay: 0.12 });
        this.sinkPosts(i);
        this.waterSpots.push([img.x + T / 2, img.y + T / 2]);
      }
    }

    // Spieler: Rempler, Treffer, Platsch
    for (const [id, p] of Object.entries(st.players)) {
      const a = this.figs.get(id);
      if (!a) continue;
      if (p.dash && !a.dash) {
        this.whoosh(a.x, a.y, p.f);
        sfx('whoosh', { x: a.x, vol: 0.7, pitch: 1.3 });
        this.juice.burst(a.x - p.f * 5, a.y + 2, 'puff', 4);
      }
      a.dash = p.dash;
      if (p.hits > a.hits) {
        a.hits = p.hits;
        this.bonk(a.x, a.y - 12);
        sfx('bonk', { x: a.x });
        this.juice.burst(a.x, a.y - 12, 'spark', 6);
      }
      if (!a.alive && p.alive && st.sub === 'play') {
        // Aufwärmrunde: wieder auf dem Steg (Respawn mitten in der Runde)
        a.alive = true;
        a.x = p.x;
        a.y = p.y;
        this.tweens.killTweensOf([a.f, a.swim]);
        a.swim.setVisible(false);
        a.f.setVisible(true).setAlpha(1).setAngle(0).setScale(1).setPosition(p.x, p.y + 3);
        a.ring.setVisible(true).setPosition(p.x, p.y + 2);
        this.juice.burst(p.x, p.y - 6, 'spark', 10);
        sfx('pop', { x: p.x, pitch: 1.3 });
      }
      if (a.alive && !p.alive) {
        a.alive = false;
        a.x = p.x;
        a.y = p.y;
        // Für die Wiederholung: wer zuletzt gerempelt hat, dessen Zähler steigt im selben Stand
        const by = Object.keys(st.players).find((o) => o !== id && st.players[o].pushes > (this.prevPushes.get(o) ?? 0)) ?? null;
        this.lastFall = { ts: st.t, id, by };
        if (this.replay.active) continue;
        this.platsch(a, id);
        if (this.duel.includes(id)) {
          // Letzter Rauswurf im Finale: Zeitlupe, Zoom-Stoß, kurz auf dem Platscher bleiben, dann Übersicht
          this.juice.slowMo(0.35, 900);
          this.rig.punch(0.12, 320);
          this.rig.hold(1400);
          this.rig.overview();
          this.duel = [];
        }
      }
    }
    for (const [id, p] of Object.entries(st.players)) this.prevPushes.set(id, p.pushes);
    this.direct(st);

    if (st.sudden && !this.suddenShown) {
      this.suddenShown = true;
      this.flash('DER STEG BRICHT!', 'Jetzt zählt jede Planke …');
      sfx('crack', { vol: 1.2, pitch: 0.6 });
      sfx('strike', { vol: 0.6, pitch: 0.6, delay: 0.1 });
      this.cameras.main.shake(300, 0.004);
    }
    this.drawHud(st);
  }

  // ---------------------------------------------------------------- Wiederholung

  /** Rundenende: der letzte Rauswurf in Zeitlupe (Kamera auf Rempler und Opfer, dann auf den Platscher) */
  private playLastFall(st: SumoState) {
    const fall = this.lastFall;
    if (!fall || st.t - fall.ts > 6000) return;
    const victim = tagName(playerById(fall.id)?.name ?? '?');
    const pusher = fall.by ? tagName(playerById(fall.by)?.name ?? '?') : null;
    const winner = st.roundWinner ? tagName(playerById(st.roundWinner)?.name ?? '?') : null;
    const last = st.sub === 'over' || Object.values(st.players).some((p) => p.wins >= st.winRounds);
    const fig = (id: string | null) => (id ? this.figs.get(id) : undefined);
    this.replay.play(this.buf, {
      at: fall.ts,
      before: 1800,
      after: 650,
      budget: last ? 3400 : 2800,
      zoom: 2.2,
      focus: (t) => {
        const v = fig(fall.id);
        const k = fig(fall.by);
        if (!v) return null;
        if (k && t < fall.ts - 300) return { x: (v.x + k.x) / 2, y: (v.y + k.y) / 2 - 8 };
        return { x: v.x, y: v.y - 8 };
      },
      title: 'PLATSCH!',
      color: '#a8e0c0',
      // Den Hergang sagt der Sprecher – die Unterzeile zeigt nur Pfeil + Rundensieger
      sub: `${pusher ? `💦 ${pusher} → ${victim}` : `💦 ${victim} fällt allein`}${winner ? ` · 🏆 ${winner}` : ''}`,
      say: pusher ? `Der letzte Rauswurf: ${spokenName(pusher)} schubst ${spokenName(victim)} ins Wasser!` : `${spokenName(victim)} fällt ganz allein ins Wasser!`,
      score: last ? 60 : 48,
    });
  }

  /** Eine Figur in der Wiederholung: false = sie ist laut gezeigtem Stand schon im Wasser (nicht weiter bewegen) */
  private replayFig(id: string, a: Fig, alive: boolean): boolean {
    const was = this.rpAlive.get(id);
    this.rpAlive.set(id, alive);
    if (was === undefined) {
      // Erstes Bild der Wiederholung: hart auf den damaligen Stand
      this.tweens.killTweensOf([a.f, a.swim]);
      a.f.setVisible(alive).setAlpha(1).setAngle(0).setScale(1);
      a.ring.setVisible(alive);
      a.swim.setVisible(!alive);
    } else if (was && !alive) this.platsch(a, id);
    return alive;
  }

  private onReplay(on: boolean) {
    // Banner-Plakette folgt den Texten von selbst (backPlate)
    for (const o of [this.hud, this.banner, this.sub]) o.setVisible(!on);
    this.rpAlive.clear();
    if (on) return;
    // Zurück auf live: Figuren wie im neuesten Stand
    const st = this.latest;
    if (!st) return;
    for (const [id, p] of Object.entries(st.players)) {
      const a = this.figs.get(id);
      if (!a) continue;
      this.tweens.killTweensOf([a.f, a.swim]);
      a.alive = p.alive;
      a.x = p.x;
      a.y = p.y;
      a.f.setVisible(p.alive).setAlpha(1).setAngle(0).setScale(1).setPosition(p.x, p.y + 3);
      a.ring.setVisible(p.alive).setPosition(p.x, p.y + 2);
      a.swim.setVisible(!p.alive).setAlpha(1).setScale(1).setPosition(p.x, p.y);
    }
  }

  /** Kamera-Regie: sind nur noch zwei auf dem Steg, fährt die Kamera auf die beiden (Zoom nach Abstand) */
  private direct(st: SumoState) {
    const alive = Object.keys(st.players).filter((id) => st.players[id].alive);
    if (st.sub === 'play' && alive.length === 2) {
      this.duel = alive;
      const [a, b] = alive.map((id) => this.figs.get(id));
      if (!a || !b) return;
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      this.rig.follow(() => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), Phaser.Math.Clamp(380 / (d + 170), 1.1, 1.6));
    } else if (this.duel.length) {
      this.duel = [];
      this.rig.overview();
    }
  }

  private onPhase(st: SumoState) {
    // Neue Runde: eine noch laufende Wiederholung sofort beenden; Rundenende: kurz das Banner, dann der letzte Platscher
    if (st.sub === 'countdown') this.replay.stop();
    if (st.sub === 'roundOver') this.time.delayedCall(600, () => this.latest?.sub === 'roundOver' && this.playLastFall(this.latest));
    this.tweens.killTweensOf([this.banner, this.sub]);
    this.banner.setAlpha(1);
    this.sub.setAlpha(1);
    if (st.sub === 'countdown') {
      this.banner.setText('3');
      // Text-Diät: Ziel als Symbole (wie Regelkarte), so viele Pokale wie Rundensiege nötig
      this.sub.setText(`Runde ${st.round} · 🤼 → 🌊\n${roundGoal(st.winRounds)} = Steg-Champion`);
    } else if (st.sub === 'play') {
      this.flash('LOS!', '');
    } else if (st.sub === 'roundOver' || st.sub === 'over') {
      const w = st.roundWinner ? playerById(st.roundWinner)?.name ?? '?' : null;
      this.banner.setText(w ? `${w} gewinnt!` : 'Alle im Wasser!');
      if (this.cheerRound !== st.round) {
        this.cheerRound = st.round;
        sfx(w ? 'win' : 'lose');
        const wf = st.roundWinner ? this.figs.get(st.roundWinner) : undefined;
        if (wf) this.juice.burst(wf.x, wf.y - 14, 'confetti', 30);
      }
      this.sub.setText(st.sub === 'over' ? 'Sumo-Steg vorbei!' : roundScore(st.roundWinner ? st.players[st.roundWinner]?.wins : null, st.winRounds));
    }
  }

  private flash(text: string, sub: string) {
    this.banner.setText(text).setAlpha(1);
    this.sub.setText(sub).setAlpha(1);
    this.tweens.add({
      targets: [this.banner, this.sub],
      alpha: 0,
      delay: 1000,
      duration: 400,
      onComplete: () => {
        this.banner.setText('').setAlpha(1);
        this.sub.setText('').setAlpha(1);
      },
    });
  }

  // ---------------------------------------------------------------- Effekte

  private dust(x: number, y: number) {
    // Holzstaub von den dunklen Planken
    const d = this.add.circle(x, y, 2, 0xb48a5e, 0.8).setDepth(figDepth(y) - 1);
    this.tweens.add({ targets: d, y: y - 3, scale: 2, alpha: 0, duration: 300, onComplete: () => d.destroy() });
  }

  private whoosh(x: number, y: number, f: number) {
    for (let i = 0; i < 3; i++) {
      const l = this.add.rectangle(x - f * 6, y - 14 + i * 5, 7, 1, 0xffffff, 0.9).setDepth(1500);
      this.tweens.add({ targets: l, x: x - f * 18, alpha: 0, duration: 260, delay: i * 30, onComplete: () => l.destroy() });
    }
  }

  private bonk(x: number, y: number) {
    const star = this.add.star(x, y, 5, 2, 6, 0xffd25e).setStrokeStyle(1, 0x2d1b12).setDepth(1600);
    this.tweens.add({ targets: star, scale: 1.6, angle: 90, alpha: 0, duration: 380, onComplete: () => star.destroy() });
    this.cameras.main.shake(70, 0.003);
  }

  private ripple(x: number, y: number, s = 1) {
    const e = this.add.ellipse(x, y, 8 * s, 3 * s).setStrokeStyle(1, 0xcfe9d6, 0.9).setDepth(55);
    this.tweens.add({ targets: e, scaleX: 3, scaleY: 3, alpha: 0, duration: 650, onComplete: () => e.destroy() });
  }

  private platsch(a: Fig, id: string) {
    const x = a.x;
    const y = a.y;
    a.ring.setVisible(false);
    this.tweens.killTweensOf(a.f);
    // Figur kippt und taucht ein
    this.tweens.add({
      targets: a.f,
      y: a.f.y + 10,
      scaleY: 0.4,
      alpha: 0,
      duration: SUMO.FALL_MS,
      ease: 'Quad.in',
      onComplete: () => {
        a.f.setVisible(false).setScale(1);
        a.swim.setPosition(x, y).setVisible(true).setAlpha(0).setScale(0.6);
        this.tweens.add({ targets: a.swim, alpha: 1, scale: 1, duration: 300, ease: 'Back.out' });
      },
    });
    // Spritzer (Teichwasser: blasses Jadegrün, im Laternenlicht leicht golden)
    for (let i = 0; i < 12; i++) {
      const d = this.add.circle(x, y, i % 3 ? 2 : 3, i % 2 ? 0xe6f4e6 : i % 3 ? 0x9fd1b5 : 0xffe2a8).setDepth(1600);
      const ang = (i / 12) * Math.PI * 2;
      this.tweens.add({
        targets: d,
        x: x + Math.cos(ang) * (14 + (i % 3) * 5),
        y: y + Math.sin(ang) * 6 - 14 - (i % 4) * 3,
        alpha: 0,
        duration: 520,
        ease: 'Quad.out',
        onComplete: () => d.destroy(),
      });
    }
    this.ripple(x, y + 2, 1.3);
    this.time.delayedCall(180, () => this.ripple(x, y + 2, 1));
    this.juice.burst(x, y, 'splash', 6);
    this.juice.burst(x, y, 'foam', 10);
    sfx('splash', { x });
    this.juice.shake(2);
    this.scareKois(x, y);
    const name = playerById(id)?.name ?? '';
    const ty = Math.max(48, y - 34);
    const t = txt(this, x, ty, 'PLATSCH!', { color: '#a8e0c0' }).setDepth(1700);
    const n = txt(this, x, ty + 10, name.slice(0, 10)).setDepth(1700);
    this.tweens.add({ targets: [t, n], y: '-=12', alpha: 0, delay: 700, duration: 900, onComplete: () => (t.destroy(), n.destroy()) });
  }

  /** Zuschauer-Wellen: ein jadegrüner Kamm rollt von der Absturzstelle quer über den Steg (Lage wie am Server, interpoliert) */
  private drawWaves(a: SumoState, b: SumoState, f: number, now: number) {
    const live = new Set<number>();
    for (const w of b.waves ?? []) {
      live.add(w.seq);
      const wa = a.waves?.find((o) => o.seq === w.seq);
      const d = wa ? wa.d + (w.d - wa.d) * f : w.d;
      let v = this.waveImgs.get(w.seq);
      if (!v) {
        const img = this.add.image(w.x, w.y, ensureTex(this, 'sumo_welle', sumoWelle)).setOrigin(0.5, 0).setDepth(D.welle);
        img.setRotation(Math.atan2(w.dy, w.dx) + Math.PI / 2).setAlpha(0);
        v = { img, sprayAt: 0 };
        this.waveImgs.set(w.seq, v);
        const sx = Phaser.Math.Clamp(w.x, 8, WORLD.W - 8);
        const sy = Phaser.Math.Clamp(w.y, 40, WORLD.H - 8);
        this.ripple(sx, sy, 1.6);
        sfx('splash', { x: sx, vol: 0.5, pitch: 0.6 });
        sfx('whoosh', { x: sx, vol: 0.35, pitch: 0.55 });
      }
      const x = w.x + w.dx * d;
      const y = w.y + w.dy * d;
      v.img.setPosition(x, y).setAlpha(Math.min(0.9, Math.max(0, d) / 30));
      if (now - v.sprayAt > 120) {
        v.sprayAt = now;
        const o = (Math.random() - 0.5) * 1.6 * SPECTATOR.SUMO_WAVE_HALF;
        this.juice.burst(x - w.dy * o, y + w.dx * o, 'foam', 2);
      }
    }
    for (const [seq, v] of this.waveImgs) {
      if (live.has(seq)) continue;
      this.waveImgs.delete(seq);
      this.tweens.add({ targets: v.img, alpha: 0, duration: 260, onComplete: () => v.img.destroy() });
    }
  }

  // ---------------------------------------------------------------- Garten-Kulisse

  /** Feste Kulisse am Rand – nur dort, wo auch der größte Steg (12 Spieler) nie hinreicht */
  private garden() {
    const put = (key: string, make: () => Pix, x: number, y: number, ox: number, oy: number, depth = D.deko) =>
      this.add.image(x, y, ensureTex(this, key, make)).setOrigin(ox, oy).setDepth(depth);
    put('sumo_kirsche', sumoKirsche, 22, 82, 14 / 68, 61 / 63);
    put('sumo_ahorn', sumoAhorn, 456, 266, 30 / 60, 54 / 56);
    put('sumo_torii', sumoTorii, -1, 114, 0, 0);
    put('sumo_bruecke', sumoBruecke, 374, 32, 0, 0, D.deko - 1);
    const bamboo = [put('sumo_bambus0', () => sumoBambus(11), 12, 244, 0.5, 1), put('sumo_bambus1', () => sumoBambus(23), 468, 136, 0.5, 1)];
    sway(this, bamboo, { angle: 1.2, ms: 2600 });
    for (const [x, y] of TEICH_TORO) {
      put('sumo_toro', sumoToro, x, y, 0.5, 1, D.deko + 1);
      this.glow(x, y - 15, 0.7, 0.55);
    }
    // Papierlaternen an zwei Leinen unter dem HUD: wiegen sich und leuchten warm
    this.add.image(0, 26, ensureTex(this, 'sumo_leinen', sumoLeinen)).setOrigin(0, 0).setDepth(D.leine);
    TEICH_LATERNEN.forEach((l, i) => {
      const lat = this.add.image(l.x, l.y, ensureTex(this, `sumo_laterne${l.k}`, () => sumoLaterne(l.k))).setOrigin(0.5, 0).setDepth(D.laterne);
      this.tweens.add({ targets: lat, angle: { from: -5, to: 5 }, duration: 1900 + (i % 3) * 260, yoyo: true, repeat: -1, ease: 'Sine.inOut', delay: i * 210 });
      this.glow(l.x, l.y + 7, 0.6, 0.6);
    });
    // Warmes Laternenlicht auf dem Steg, die Ränder bleiben abendlich dunkler
    this.add.image(WORLD.W / 2, 150, ensureTex(this, 'sumo_glow', sumoGlow)).setScale(11, 7).setTint(0xffb050).setAlpha(0.1).setBlendMode(Phaser.BlendModes.ADD).setDepth(D.warm);
    this.fireflies();
    this.petals();
  }

  /** Warmer Lichtschein (additiv), flackert leicht */
  private glow(x: number, y: number, scale: number, alpha: number) {
    const g = this.add.image(x, y, ensureTex(this, 'sumo_glow', sumoGlow)).setScale(scale).setTint(0xffb35a).setAlpha(alpha).setBlendMode(Phaser.BlendModes.ADD).setDepth(D.glow);
    this.tweens.add({ targets: g, alpha: alpha * 0.6, scale: scale * 0.92, duration: 600 + Math.random() * 700, yoyo: true, repeat: -1, ease: 'Sine.inOut', delay: Math.random() * 900 });
    return g;
  }

  /** Glühwürmchen an Ufer, Bambus und Torbogen */
  private fireflies() {
    const spots: [number, number][] = [[18, 196], [40, 150], [66, 232], [34, 62], [470, 96], [446, 232], [410, 252], [352, 46]];
    spots.forEach(([x, y], i) => {
      const f = this.add.image(x, y, ensureTex(this, 'sumo_glow', sumoGlow)).setScale(0.16).setTint(0xf0ff8a).setBlendMode(Phaser.BlendModes.ADD).setDepth(D.gluehwurm).setAlpha(0);
      this.tweens.add({ targets: f, x: x + Phaser.Math.Between(-10, 10), y: y + Phaser.Math.Between(-8, 8), duration: 2600 + i * 230, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      this.tweens.add({ targets: f, alpha: 0.95, duration: 500, yoyo: true, hold: 300, repeat: -1, repeatDelay: 900 + i * 260, delay: i * 400 });
    });
  }

  /** Kirschblüten wehen von oben links übers Bild, unter dem Ahorn fallen rote Blättchen ins Wasser */
  private petals() {
    for (let i = 0; i < 11; i++) {
      const maple = i >= 9;
      const img = this.add.image(-10, -10, ensureTex(this, `sumo_blatt${maple ? 1 : 0}`, () => sumoBlatt(maple ? 1 : 0))).setDepth(D.blatt).setAlpha(0);
      const fall = (first: boolean) => {
        const x0 = maple ? 428 + Math.random() * 44 : -20 + Math.random() * 320;
        const y0 = maple ? 216 + Math.random() * 14 : 30 + Math.random() * 40;
        img.setPosition(x0, y0).setAlpha(0).setAngle(Math.random() * 360);
        this.tweens.add({
          targets: img,
          x: x0 + (maple ? 6 + Math.random() * 18 : 70 + Math.random() * 160),
          y: maple ? 256 + Math.random() * 10 : y0 + 80 + Math.random() * 150,
          angle: `+=${180 + Math.random() * 360}`,
          duration: (maple ? 2600 : 6500) + Math.random() * 3000,
          delay: (first ? 6000 : 2500) * Math.random(),
          ease: 'Sine.inOut',
          onStart: () => img.setAlpha(0.95),
          onComplete: () => this.tweens.add({ targets: img, alpha: 0, duration: 1200, onComplete: () => fall(false) }),
        });
      };
      fall(true);
    }
  }

  /** Freie Wasserstellen am Rand (bevor der erste Stand da ist) */
  private edgeSpots(): [number, number][] {
    const out: [number, number][] = [];
    for (let y = 50; y < 262; y += 18) out.push([14, y], [466, y]);
    for (let x = 40; x < 450; x += 26) out.push([x, 262]);
    return out.filter(([x, y]) => !amUfer(x, y, 5) && !frei(x, y));
  }

  private spawnKois() {
    const spots = this.edgeSpots();
    for (let i = 0; i < 6; i++) {
      const v = i % 5;
      const [x, y] = spots[Math.floor(Math.random() * spots.length)];
      ensureTex(this, `sumo_koi${v}_1`, () => sumoKoi(v, 1));
      const img = this.add.image(x, y, ensureTex(this, `sumo_koi${v}_0`, () => sumoKoi(v, 0))).setDepth(D.koi).setAlpha(0.88);
      const k: Koi = { img, v, x, y, a: Math.random() * Math.PI * 2, tx: x, ty: y, speed: 9 + Math.random() * 7, fleeUntil: 0, frameAt: 0, frame: 0 };
      this.koiTarget(k, spots);
      this.kois.push(k);
    }
  }

  /** Neues Ziel: eine freie Wasserstelle, nicht zu nah */
  private koiTarget(k: Koi, spots = this.waterSpots) {
    if (!spots.length) return;
    for (let tries = 0; tries < 6; tries++) {
      const [x, y] = spots[Math.floor(Math.random() * spots.length)];
      if (Math.hypot(x - k.x, y - k.y) > 40 || tries === 5) {
        k.tx = x + (Math.random() - 0.5) * 8;
        k.ty = y + (Math.random() - 0.5) * 8;
        return;
      }
    }
  }

  /** Kois ziehen gemächlich zu freien Stellen (auch unter dem Steg durch), am Ufer drehen sie ab */
  private swimKois(dt: number) {
    const now = this.time.now;
    for (const k of this.kois) {
      const flee = now < k.fleeUntil;
      const want = Math.atan2(k.ty - k.y, k.tx - k.x);
      const turn = (flee ? 6 : 1.4) * dt;
      k.a += Phaser.Math.Clamp(Phaser.Math.Angle.Wrap(want - k.a), -turn, turn);
      const sp = flee ? 52 : k.speed;
      const nx = k.x + Math.cos(k.a) * sp * dt;
      const ny = k.y + Math.sin(k.a) * sp * dt;
      if (amUfer(nx, ny, 3) || nx < 2 || nx > WORLD.W - 2 || ny < 38 || ny > WORLD.H - 2) {
        k.a += Math.PI * dt * 2;
        if (Math.random() < 0.05) this.koiTarget(k);
      } else {
        k.x = nx;
        k.y = ny;
      }
      if (Math.hypot(k.tx - k.x, k.ty - k.y) < 8) this.koiTarget(k);
      if (now >= k.frameAt) {
        k.frame = 1 - k.frame;
        k.frameAt = now + (flee ? 90 : 240 + Math.random() * 120);
        k.img.setTexture(`sumo_koi${k.v}_${k.frame}`);
      }
      k.img.setPosition(k.x, k.y).setRotation(k.a);
    }
  }

  /** Platsch: Kois in der Nähe flitzen davon */
  private scareKois(x: number, y: number) {
    const now = this.time.now;
    for (const k of this.kois) {
      const d = Math.hypot(k.x - x, k.y - y);
      if (d > 80) continue;
      k.fleeUntil = now + 1300;
      k.tx = Phaser.Math.Clamp(k.x + ((k.x - x) / (d || 1)) * 90, 10, WORLD.W - 10);
      k.ty = Phaser.Math.Clamp(k.y + ((k.y - y) / (d || 1)) * 90, 42, WORLD.H - 6);
    }
  }

  /** Seerosen und Treibholz auf freiem Wasser (nicht direkt am Steg, nicht am Ufer) – je Runde neu verteilt */
  private lilies(tiles: string, round: number) {
    for (const o of this.pond) {
      this.tweens.killTweensOf(o);
      o.destroy();
    }
    this.pond = [];
    this.waterSpots = [];
    const water = (c: number, r: number) => c < 0 || r < 0 || c >= SUMO.COLS || r >= SUMO.ROWS || tiles[sumoIdx(c, r)] === '.';
    const rnd = rng(9000 + round * 31 + tiles.split('#').length);
    let wood = 0;
    for (let r = -1; r <= SUMO.ROWS; r++) {
      for (let c = -2; c <= SUMO.COLS + 1; c++) {
        const x = Math.round(sumoTileX(c) + T / 2 + (rnd() - 0.5) * 8);
        const y = Math.round(sumoTileY(r) + T / 2 + (rnd() - 0.5) * 8);
        const roll = rnd();
        if (x < 6 || x > WORLD.W - 6 || y < 40 || y > WORLD.H - 4) continue;
        if (!water(c, r) || amUfer(x, y, 5) || frei(x, y)) continue;
        this.waterSpots.push([x, y]);
        let open = true;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (!water(c + dc, r + dr)) open = false;
        if (!open) continue;
        let img: Phaser.GameObjects.Image | null = null;
        if (roll < 0.22) {
          const v = Math.floor(rnd() * 6);
          img = this.add.image(x, y, ensureTex(this, `sumo_seerose${v}`, () => sumoSeerose(v)));
          this.tweens.add({ targets: img, y: y + 1, duration: 2200 + rnd() * 1400, yoyo: true, repeat: -1, ease: 'Sine.inOut', delay: rnd() * 1500 });
        } else if (roll < 0.26 && wood < 2) {
          const v = wood++;
          img = this.add.image(x, y, ensureTex(this, `sumo_treibholz${v}`, () => sumoTreibholz(v)));
          this.tweens.add({ targets: img, x: x + 5, duration: 5000 + rnd() * 2000, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
        }
        if (img) this.pond.push(img.setDepth(D.pad).setFlipX(rnd() < 0.5));
      }
    }
  }

  /** Seilgeländer am Stegrand: Pfosten an Hinter- und Vorderkante (jede 3. Spalte + Enden), Seil zwischen Nachbarn */
  private railing(tiles: string) {
    for (const p of this.posts.values()) p.img.destroy();
    this.posts.clear();
    this.ropes = [];
    const cols: number[] = [];
    for (let c = 0; c < SUMO.COLS; c++) {
      for (let r = 0; r < SUMO.ROWS; r++) {
        if (tiles[sumoIdx(c, r)] !== '.') {
          cols.push(c);
          break;
        }
      }
    }
    const tex = ensureTex(this, 'sumo_pfosten', sumoPfosten);
    for (const back of [true, false]) {
      let prev: { key: number; c: number; r: number } | null = null;
      for (const c of cols) {
        if ((c - cols[0]) % 3 !== 0 && c !== cols[cols.length - 1]) continue;
        let r = back ? 0 : SUMO.ROWS - 1;
        while (tiles[sumoIdx(c, r)] === '.') r += back ? 1 : -1;
        const key = sumoIdx(c, r) * 2 + (back ? 0 : 1);
        const x = sumoTileX(c) + T / 2;
        const y = sumoTileY(r) + (back ? 3 : T + 2);
        this.posts.set(key, { img: this.add.image(x, y, tex).setOrigin(0.5, 1).setDepth(D.pfosten), x, y });
        if (prev && c - prev.c <= 3 && Math.abs(r - prev.r) <= 1) this.ropes.push([prev.key, key]);
        prev = { key, c, r };
      }
    }
    this.drawRopes();
  }

  /** Seil zwischen den stehenden Pfosten (leicht durchhängend, gedreht: hell/dunkel) */
  private drawRopes() {
    const tex = this.ropeTex;
    if (!tex) return;
    const g = tex.getContext();
    g.clearRect(0, 0, WORLD.W, WORLD.H);
    for (const [ka, kb] of this.ropes) {
      const a = this.posts.get(ka);
      const b = this.posts.get(kb);
      if (!a || !b) continue;
      const x0 = Math.round(a.x) + 3;
      const x1 = Math.round(b.x) - 3;
      const ya = a.y - SEIL_Y;
      const yb = b.y - SEIL_Y;
      for (let x = x0; x <= x1; x++) {
        const t = (x - x0) / Math.max(1, x1 - x0);
        const y = Math.round(ya + (yb - ya) * t + SEIL_SAG * 4 * t * (1 - t));
        g.fillStyle = x % 3 ? '#d2b77e' : '#b39662';
        g.fillRect(x, y, 1, 1);
        g.fillStyle = '#5e4a2c';
        g.fillRect(x, y + 1, 1, 1);
      }
    }
    tex.refresh();
  }

  /** Planke bricht: Pfosten darauf kippen ins Wasser, ihr Seil fällt mit */
  private sinkPosts(i: number) {
    let hit = false;
    for (const key of [i * 2, i * 2 + 1]) {
      const p = this.posts.get(key);
      if (!p) continue;
      hit = true;
      this.posts.delete(key);
      this.tweens.add({ targets: p.img, y: p.y + 8, angle: (i % 2 ? 1 : -1) * 25, alpha: 0, duration: 450, ease: 'Quad.in', onComplete: () => p.img.destroy() });
    }
    if (hit) this.drawRopes();
  }

  private drawHud(st: SumoState) {
    const ids = Object.keys(st.players);
    const secs = st.sub === 'play' && !st.sudden ? Math.ceil(st.endsIn / 1000) : -1;
    const key = JSON.stringify([secs, st.sub, st.round, st.sudden, ids.map((id) => [st.players[id].alive, st.players[id].wins])]);
    if (key === this.hudKey) return;
    this.hudKey = key;
    this.hud.removeAll(true);
    this.rig.hud(() => this.buildHud(st, ids, secs));
  }

  private buildHud(st: SumoState, ids: string[], secs: number) {
    this.hud.add(panel(this, 2, 1, 476, 32));
    const clock = st.sudden ? 'BRUCH!' : secs >= 0 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : '--';
    this.hud.add(ink(this, 10, 6, `Runde ${st.round}`, { origin: [0, 0] }));
    this.hud.add(ink(this, 10, 19, clock, { origin: [0, 0], color: st.sudden ? '#a8342a' : undefined }));
    const n = ids.length;
    const slot = Math.min(36, Math.floor(390 / Math.max(1, n)));
    const x0 = 84 + (390 - slot * n) / 2;
    ids.forEach((id, i) => {
      const pl = playerById(id);
      const p = st.players[id];
      if (!pl) return;
      const cx = x0 + i * slot + slot / 2;
      this.hud.add(this.add.rectangle(cx, 4, 18, 17, pcol(id).num).setOrigin(0.5, 0).setAlpha(p.alive ? 1 : 0.35));
      this.hud.add(this.add.image(cx, 5, ensurePortrait(this, pl.look)).setOrigin(0.5, 0).setAlpha(p.alive ? 1 : 0.35));
      if (!p.alive && st.sub !== 'countdown') this.hud.add(ink(this, cx, 8, 'x', { color: '#2d6a4a' }));
      for (let w = 0; w < st.winRounds; w++) {
        this.hud.add(this.add.rectangle(cx - (st.winRounds - 1) * 3 + w * 6, 25, 4, 4, w < p.wins ? 0xffd25e : 0x000000, w < p.wins ? 1 : 0.2));
      }
    });
  }
}
