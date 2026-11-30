import Phaser from 'phaser';
import type { GameState, Team } from '../../shared/types';
import { lookKey } from '../../shared/avatar';
import { WORLD, TEAM_INFO } from '../../shared/flunky';
import { KB, KB_WORDS, type KbField, type KbKind, type KbState, kbDir, kbField, kbMode } from '../../shared/kopfball';
import { kopfBall, kopfBody, kopfGoal, kopfHoop, kopfHudPix, kopfLeg, kopfLines, kopfLinesTop, kopfMarker, kopfStar, kopfSweat, kopfWall } from '../art/kopfball';
import { bus, getState, playerById } from './store';
import { ensurePortrait } from './textures';
import { pcol } from './playerColor';
import { addSymbol, teamSymbol } from './farbsicht';
import { Countdown, GOLD, backPlate, ensureTex, ink, tagName, txt } from './ui';
import { Juice } from './juice';
import { SnapBuffer, lerpJump } from './interp';
import { sfx } from './sfx';
import { say, spokenName } from './speech';
import { CameraRig } from './camera';
import { type KopfKulisse, buildKopfKulisse } from './kopfKulisse';

interface Fig {
  root: Phaser.GameObjects.Container;
  body: Phaser.GameObjects.Image;
  leg: Phaser.GameObjects.Image;
  head: Phaser.GameObjects.Image;
  marker: Phaser.GameObjects.Image;
  name: Phaser.GameObjects.Text;
  shadow: Phaser.GameObjects.Ellipse;
  team: Team;
  x: number;
  y: number;
  air: boolean;
  ks: number;
  /** Zeitpunkt (Szenenzeit) des letzten Schusses – für die Bein- bzw. Wurf-Animation */
  kickT: number;
  h: number;
  /** Treten: zuletzt gesehener Tritt-Zähler, Zeitpunkt und Richtung des letzten Tritts (Taumeln), K.O. gerade an */
  kd: number;
  hitT: number;
  hitDir: number;
  ko: boolean;
  /** Kreisende Sterne im K.O., Schweißtropfen in der Vorstufe – eigene Ebene über dem Tornetz (folgt der Figur) */
  fx: Phaser.GameObjects.Container;
  stars: Phaser.GameObjects.Image[];
  sweat: Phaser.GameObjects.Image[];
}

const TEAMS: Team[] = ['A', 'B'];
/** Unterkante der Anzeigetafel (Bildschirm) */
const HUD_H = 30;
const fmtClock = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const hexNum = (h: string) => parseInt(h.slice(1), 16);
/** Farben der Anzeigetafel (dunkle Tafel statt Pergament): Schrift, Uhr, Verlängerung, Plakette hinter Bannern */
const HUD_INK = {
  fuss: { text: '#dfe6f5', clock: '#ffcf5a', over: '#ff6a5a', plate: 0x0b1024, plateLine: 0x3a4468 },
  korb: { text: '#f4e8dc', clock: '#ff9a3c', over: '#ff5a5a', plate: 0x1a1520, plateLine: 0xa4502e },
};

/**
 * Kopfball-Duell / Kopf-Korb auf dem TV (eine Szene, zwei Schlüssel): Seitenansicht, Figuren mit Riesenköpfen
 * (Avatar-Porträt 3×) auf kleinen Körpern. Die Kamera steht und zoomt aufs Feld (`kbField().zoom` – je kleiner
 * das Team, desto größer). Tafel, Banner und Ansagen liegen auf der HUD-Kamera (`rig.hud`).
 * Figuren und Ball laufen über den SnapBuffer (60 ms hinter dem Server), Effekte über `buf.after`.
 * Kulisse je Spiel (`kopfKulisse.ts`): Flutlicht-Stadion bei Nacht bzw. Streetball-Court unter der Hochbahn.
 */
export class KopfballScene extends Phaser.Scene {
  private readonly kind: KbKind;
  private figs = new Map<string, Fig>();
  private field: KbField | null = null;
  private fieldKey = '';
  private fieldObjs: Phaser.GameObjects.GameObject[] = [];
  private nets: Phaser.GameObjects.Image[] = [];
  private ball!: Phaser.GameObjects.Image;
  private ballShadow!: Phaser.GameObjects.Ellipse;
  private rig!: CameraRig;
  private hud!: Phaser.GameObjects.Container;
  private banner!: Phaser.GameObjects.Text;
  private sub!: Phaser.GameObjects.Text;
  private clockText!: Phaser.GameObjects.Text;
  private juice!: Juice;
  private latest: KbState | null = null;
  private buf = new SnapBuffer<KbState>();
  private shown = { x: 240, y: 200 };
  private spin = 0;
  private hudKey = '';
  private phaseKey = '';
  private goalSeq = 0;
  private touchSeq = 0;
  private clankSeq = 0;
  private trailAt = 0;
  private cd = new Countdown();
  private clockCd = new Countdown();
  private kulisse!: KopfKulisse;

  constructor(kind: KbKind = 'kopfball') {
    super(kind);
    this.kind = kind;
  }

  create() {
    this.figs.clear();
    this.field = null;
    this.fieldKey = '';
    this.fieldObjs = [];
    this.nets = [];
    this.latest = null;
    this.buf = new SnapBuffer();
    this.shown = { x: 240, y: 200 };
    this.spin = 0;
    this.hudKey = '';
    this.phaseKey = '';
    this.goalSeq = 0;
    this.touchSeq = 0;
    this.clankSeq = 0;
    this.trailAt = 0;
    const mode = kbMode(this.kind);
    // Feste Kamera (vor allem anderen anlegen: alles Spätere ist Welt, außer in rig.hud())
    this.rig = new CameraRig(this, { w: WORLD.W, h: WORLD.H });
    this.juice = new Juice(this, { depth: 1700, clock: this.buf });

    // Feste Tageszeit je Kulisse (Nacht bzw. Abend) – deshalb ohne daylight()
    this.kulisse = buildKopfKulisse(this, mode);

    this.ballShadow = this.add.ellipse(240, KB.GROUND + 1, KB.BALL_R * 2, 3, 0x000000, 0.25).setDepth(40);
    this.ball = this.add.image(240, 200, ensureTex(this, `kb_ball_${mode}`, () => kopfBall(mode))).setDepth(400);

    this.rig.hud(() => {
      this.hud = this.add.container(0, 0).setDepth(2000);
      this.banner = txt(this, WORLD.W / 2, 64, '', { size: 16, color: GOLD }).setDepth(2001);
      this.sub = txt(this, WORLD.W / 2, 90, '', { size: 8, wrap: 360 }).setDepth(2001);
      // Dunkle Plakette folgt den Texten (wächst mit mehrzeiligen Untertiteln)
      const hi = HUD_INK[mode];
      backPlate(this, [this.banner, this.sub], 2000, 8).setFillStyle(hi.plate, 0.92).setStrokeStyle(2, hi.plateLine, 0.9);
      this.clockText = ink(this, 240, 21, '', { color: hi.clock }).setDepth(2002);
    });
    const fn = (s: GameState) => this.onState(s);
    bus.on('state', fn);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', fn));
    const s = getState();
    if (s) this.onState(s);
  }

  /** Tore bzw. Körbe, Banden, Linien und Kamera passend zur Feldgröße (einmal pro Spiel) */
  private buildField(st: KbState) {
    const key = `${st.mode}-${st.size}`;
    if (key === this.fieldKey) return;
    this.fieldKey = key;
    for (const o of this.fieldObjs) o.destroy();
    this.fieldObjs = [];
    this.nets = [];
    const f = kbField(st.mode, st.size);
    this.field = f;
    this.rig.follow({ x: 240, y: f.camY }, f.zoom, { cut: true });
    const G = KB.GROUND;
    const keep = <T extends Phaser.GameObjects.GameObject>(o: T) => (this.fieldObjs.push(o), o);
    keep(this.add.image(0, kopfLinesTop(st.mode), ensureTex(this, `kb_lines_${key}`, () => kopfLines(f))).setOrigin(0, 0).setDepth(-890));
    // Banden bis unter die Decke (Pfosten mit Netz bzw. Maschendraht nach außen)
    const wallH = G - f.ceil + 4;
    const wall = ensureTex(this, `kb_wall_${st.mode}_${wallH}`, () => kopfWall(wallH, st.mode));
    keep(this.add.image(f.x0, G + 2, wall).setOrigin(1, 1).setDepth(30));
    keep(this.add.image(f.x1, G + 2, wall).setOrigin(0, 1).setFlipX(true).setDepth(30));
    if (st.mode === 'fuss') {
      const top = G - KB.GOAL_H - KB.BAR_T;
      this.nets.push(keep(this.add.image(f.x0 - 1, top, ensureTex(this, 'kb_goal_l', () => kopfGoal(false))).setOrigin(0, 0).setDepth(450)));
      this.nets.push(keep(this.add.image(f.x1 + 1, top, ensureTex(this, 'kb_goal_r', () => kopfGoal(true))).setOrigin(1, 0).setDepth(450)));
    } else {
      const top = G - KB.BOARD_TOP;
      this.nets.push(keep(this.add.image(f.x0, top, ensureTex(this, 'kb_hoop_l', () => kopfHoop(false))).setOrigin(0, 0).setDepth(450)));
      this.nets.push(keep(this.add.image(f.x1, top, ensureTex(this, 'kb_hoop_r', () => kopfHoop(true))).setOrigin(1, 0).setDepth(450)));
      // Dreier-Linie = Mittellinie: gestrichelt die Wand hoch, „3“ auf beiden Seiten
      for (let y = G - 44; y < G; y += 6) keep(this.add.rectangle(f.mid, y, 2, 3, 0xffd25e, 0.8).setDepth(-880));
      keep(txt(this, f.mid - 10, G - 54, '3', { color: '#ffd25e' }).setDepth(-880).setScale(0.75));
      keep(txt(this, f.mid + 10, G - 54, '3', { color: '#ffd25e' }).setDepth(-880).setScale(0.75));
    }
    // Teamfarben an den Toren
    for (const t of TEAMS) {
      const x = t === 'A' ? f.x0 + 14 : f.x1 - 14;
      keep(this.add.rectangle(x, G + 6, 18, 4, TEAM_INFO[t].colorNum).setStrokeStyle(1, 0x2d1b12).setDepth(-880));
    }
  }

  private fig(id: string, st: KbState): Fig | undefined {
    const have = this.figs.get(id);
    if (have) return have;
    const p = st.players[id];
    const pl = playerById(id);
    if (!p || !pl) return undefined;
    const lk = lookKey(pl.look);
    const flip = p.t === 'B';
    const body = this.add.image(0, 0, ensureTex(this, `kb_body_${lk}_${p.t}`, () => kopfBody(pl.look, p.t))).setOrigin(0.5, 1).setFlipX(flip);
    // Bein: Drehpunkt an der Hüfte (Bildpunkt 4,3 von 14 × 12) – Phaser spiegelt um den Ursprung
    const leg = this.add.image(kbDir(p.t) * 3, -9, ensureTex(this, `kb_leg_${lk}_${p.t}`, () => kopfLeg(pl.look, p.t)))
      .setOrigin(4 / 14, 3 / 12)
      .setFlipX(flip);
    // Riesenkopf: Porträt 3× – Kopfmitte liegt im Porträt bei (8, 10) von 16 × 15
    const head = this.add.image(0, -KB.HEAD_Y, ensurePortrait(this, pl.look)).setScale(3).setOrigin(0.5, 10 / 15);
    const marker = this.add.image(0, -KB.HEAD_Y - KB.HEAD_R - 12, ensureTex(this, 'kb_marker', kopfMarker)).setTint(pcol(id).num);
    const name = txt(this, 0, -KB.HEAD_Y - KB.HEAD_R - 22, tagName(pl.name), { size: 8, color: pcol(id).hex }).setScale(0.6);
    const starTex = ensureTex(this, 'kb_star', kopfStar);
    const stars = [0, 1, 2].map(() => this.add.image(0, 0, starTex).setVisible(false));
    // Schweißtropfen an der Stirn (Blickrichtung = Spielrichtung)
    const sweatTex = ensureTex(this, 'kb_sweat', kopfSweat);
    const sweat = [0, 1].map(() => this.add.image(0, 0, sweatTex).setScale(1.3).setVisible(false));
    const root = this.add.container(p.x, p.y, [body, leg, head, marker, name]).setDepth(p.t === 'A' ? 300 : 290);
    const fx = this.add.container(p.x, p.y, [...sweat, ...stars]).setDepth(465);
    addSymbol(root, this, id, -name.displayWidth / 2 - 4, name.y + 2.5, 6);
    const shadow = this.add.ellipse(p.x, KB.GROUND + 1, 22, 5, 0x000000, 0.25).setStrokeStyle(1, TEAM_INFO[p.t].colorNum, 0.9).setDepth(45);
    const f: Fig = {
      root, body, leg, head, marker, name, shadow, team: p.t, x: p.x, y: p.y, air: p.air, ks: p.ks, kickT: -1e9, h: p.h,
      kd: p.kd ?? 0, hitT: -1e9, hitDir: 0, ko: !!p.ko, fx, stars, sweat,
    };
    this.figs.set(id, f);
    return f;
  }

  // ---------------------------------------------------------------- Frame

  update() {
    const st = this.latest;
    const s = this.buf.sample();
    if (!st || !s || !this.field) return;
    const now = this.time.now;
    const { a, b, f } = s;
    const korb = st.mode === 'korb';

    // Ball
    const ox = this.shown.x;
    this.shown = { x: lerpJump(a.ball.x, b.ball.x, f, 70), y: lerpJump(a.ball.y, b.ball.y, f, 70) };
    const hover = b.hold ? Math.sin(now / 160) * 1.2 : 0;
    this.ball.setPosition(this.shown.x, this.shown.y + hover);
    this.spin += ((this.shown.x - ox) / KB.BALL_R) * (korb ? 0.6 : 1);
    this.ball.setRotation(this.spin);
    const hgt = KB.GROUND - this.shown.y;
    const sh = Math.max(0.3, 1 - hgt / 160);
    this.ballShadow.setPosition(this.shown.x, KB.GROUND + 1).setScale(sh).setAlpha(0.3 * sh + 0.05);
    const speed = Math.hypot(b.ball.vx, b.ball.vy);
    if ((b.sub === 'play' || b.sub === 'goal') && speed > 330 && now - this.trailAt > 28) {
      this.trailAt = now;
      const d = this.add.circle(this.shown.x, this.shown.y, KB.BALL_R - 2, korb ? 0xffb070 : 0xf4f8ff, korb ? 0.6 : 0.5).setDepth(390);
      this.tweens.add({ targets: d, scale: 0.2, alpha: 0, duration: 240, onComplete: () => d.destroy() });
    }

    // Figuren
    const showNames = b.sub === 'countdown' || b.sub === 'kickoff' || b.hold;
    for (const [id, p] of Object.entries(b.players)) {
      const g = this.fig(id, st);
      if (!g) continue;
      const vis = !p.out;
      g.root.setVisible(vis);
      g.shadow.setVisible(vis);
      g.fx.setVisible(vis);
      if (!vis) continue;
      const pa = a.players[id] ?? p;
      g.x = lerpJump(pa.x, p.x, f, 50);
      g.y = lerpJump(pa.y, p.y, f, 50);
      // Schutz nach dem K.O.: blinkt
      const blink = p.inv && Math.floor(now / 90) % 2 === 0;
      g.root.setPosition(g.x, g.y).setAlpha(p.off ? 0.45 : blink ? 0.3 : 1);
      g.fx.setPosition(g.x, g.y);
      g.shadow.setPosition(g.x, KB.GROUND + 1).setScale(Math.max(0.45, 1 - (KB.GROUND - g.y) / 90));
      g.name.setVisible(showNames);
      const d = kbDir(p.t);
      const ko = !!p.ko;
      const running = Math.abs(p.vx) > 20 && !p.air && !ko;
      // Bein: Schuss = schneller Tritt nach vorn, Laufen = Pendeln, Sprung = angewinkelt, K.O. = sitzt mit Bein vorn
      const kt = now - g.kickT;
      let legA = 0;
      if (ko) legA = -1.35;
      else if (!korb && kt < KB.KICK_MS) {
        const u = kt / KB.KICK_MS;
        legA = u < 0.45 ? Phaser.Math.Linear(0.5, -1.7, u / 0.45) : Phaser.Math.Linear(-1.7, 0, (u - 0.45) / 0.55);
      } else if (p.air) legA = -0.5;
      else if (running) legA = Math.sin(now / 55) * 0.55;
      g.leg.setRotation(legA * d);
      // Wurf: Körper streckt sich, Kopf nickt nach hinten
      const throwing = korb && kt < 260;
      const bob = running ? Math.abs(Math.sin(now / 55)) * -1.5 : 0;
      // Vorstufe (der nächste Tritt sitzt): Kopf zittert, Schweißtropfen rinnt
      const shaky = !ko && p.kc === KB.KO_HITS - 1;
      g.head.setX(shaky ? Math.sin(now / 28) * 0.7 : 0);
      if (ko) g.head.setY(-KB.HEAD_Y + 3).setRotation(Math.sin(now / 210) * 0.3);
      else g.head.setY(-KB.HEAD_Y + bob + (throwing ? -3 : 0)).setRotation(throwing ? -0.25 * d : p.air ? 0.08 * d : Math.sin(now / 55) * (running ? 0.05 : 0));
      g.body.setScale(1, throwing ? 1.15 : ko ? 0.8 : 1);
      // Schweißtropfen links und rechts an der Stirn, versetzt
      g.sweat.forEach((sw, i) => {
        sw.setVisible(shaky);
        if (!shaky) return;
        const u = ((now + i * 350) % 700) / 700;
        sw.setPosition((i ? -d * 13 : d * 15), -KB.HEAD_Y - 12 + u * 12).setAlpha(u < 0.75 ? 1 : (1 - u) * 4);
      });
      // Getreten: kippt kurz gegen die Flugrichtung; K.O.: schwankt im Sitzen, Sterne kreisen über dem Kopf
      const ht = now - g.hitT;
      g.root.setRotation(ko ? Math.sin(now / 170) * 0.14 : ht < KB.TAUMEL_MS ? -g.hitDir * 0.45 * (1 - ht / KB.TAUMEL_MS) : 0);
      g.marker.setVisible(!ko);
      for (let i = 0; i < g.stars.length; i++) {
        const st = g.stars[i];
        st.setVisible(ko);
        if (!ko) continue;
        const a = now / 230 + (i * Math.PI * 2) / g.stars.length;
        const front = Math.sin(a) > 0;
        st.setPosition(Math.cos(a) * 17, -KB.HEAD_Y - KB.HEAD_R - 5 + Math.sin(a) * 5).setScale(front ? 1.4 : 1).setAlpha(front ? 1 : 0.85).setRotation(now / 160);
      }
      // Landung: kleine Staubwolke
      if (g.air && !p.air) this.puff(g.x, KB.GROUND, 3);
      g.air = p.air;
    }

    if (st.sub === 'play' && !st.practice) this.clockText.setText(`${st.overtime ? (korb ? 'GOLDEN BASKET ' : 'GOLDEN GOAL ') : ''}${fmtClock(this.clockCd.remaining)}`);
    if (st.sub === 'countdown') this.banner.setText(String(Math.max(1, this.cd.seconds)));
  }

  /** Landung/Schuss am Boden: Kunstrasen spritzt Halme und Gummikrümel, Asphalt staubt grau */
  private puff(x: number, y: number, n: number) {
    if (this.latest?.mode === 'korb') {
      for (let i = 0; i < n; i++) {
        const d = this.add.circle(x + (i - 1) * 5, y, 2, i % 2 ? 0x8a8496 : 0x726c80, 0.85).setDepth(305);
        this.tweens.add({ targets: d, y: y - 3, x: d.x + (i - 1) * 3, scale: 1.8, alpha: 0, duration: 320, onComplete: () => d.destroy() });
      }
      return;
    }
    const cols = [0x1c2a1c, 0x5cb050, 0x3f8f3c, 0x8ad07a];
    for (let i = 0; i < n * 3; i++) {
      const dx = (Math.random() - 0.5) * 12;
      const d = this.add.rectangle(x + dx * 0.5, y - 1, 1, 2, cols[i % cols.length], 1).setDepth(305);
      this.tweens.add({ targets: d, x: x + dx * 1.4, y: y - 3 - Math.random() * 5, angle: dx * 20, alpha: 0, duration: 260 + Math.random() * 120, ease: 'Quad.Out', onComplete: () => d.destroy() });
    }
  }

  // ---------------------------------------------------------------- Zustand

  private onState(s: GameState) {
    if (s.mini?.kind !== this.kind) return;
    const st = s.mini.state;
    if (!this.latest) {
      // TV erst mitten im Spiel geöffnet: alte Tore/Kontakte nicht nachspielen
      this.goalSeq = st.lastGoal?.seq ?? 0;
      this.touchSeq = st.touch?.seq ?? 0;
      this.clankSeq = st.clank?.seq ?? 0;
      this.shown = { x: st.ball.x, y: st.ball.y };
    }
    this.latest = st;
    this.kulisse.state(st);
    this.buildField(st);
    this.buf.push(st.t, st);

    for (const [id, p] of Object.entries(st.players)) {
      const g = this.fig(id, st);
      if (!g) continue;
      if (p.ks !== g.ks) {
        g.ks = p.ks;
        this.buf.after(st.t, () => {
          g.kickT = this.time.now;
          sfx('whoosh', { x: g.x, vol: 0.35, pitch: 1.4 });
        });
      }
      // Treten: Zähler statt Ereignis (ein ausgefallener Stand verschluckt nichts)
      const kd = p.kd ?? 0;
      if (kd > g.kd) {
        g.kd = kd;
        const dir = Math.sign(p.vx) || -kbDir(p.t);
        this.buf.after(st.t, () => this.onTritt(g, dir));
      }
      if (!!p.ko !== g.ko) {
        g.ko = !!p.ko;
        if (g.ko) this.buf.after(st.t, () => this.onKo(g, id));
      }
    }
    const tc = st.touch;
    if (tc && tc.seq !== this.touchSeq) {
      this.touchSeq = tc.seq;
      this.buf.after(st.t, () => this.onTouch(tc.how, tc.power, tc.x, tc.y));
    }
    const cl = st.clank;
    if (cl && cl.seq !== this.clankSeq) {
      this.clankSeq = cl.seq;
      this.buf.after(st.t, () => {
        sfx('crack', { x: cl.x, vol: 0.55, pitch: st.mode === 'korb' ? 1.4 : 0.9 });
        const ring = this.add.circle(cl.x, cl.y, 3).setStrokeStyle(1, 0xffffff, 0.9).setDepth(460);
        this.tweens.add({ targets: ring, scale: 3, alpha: 0, duration: 260, onComplete: () => ring.destroy() });
      });
    }
    const g = st.lastGoal;
    if (g && g.seq !== this.goalSeq) {
      this.goalSeq = g.seq;
      this.buf.after(st.t, () => this.onGoal(st, g));
    }

    const key = `${st.sub}-${st.round}-${st.overtime}`;
    if (key !== this.phaseKey) {
      this.phaseKey = key;
      this.cd.set(st.endsIn);
      this.onPhase(st);
    }
    if (st.sub === 'play') this.clockCd.set(st.endsIn);
    this.drawHud(st);
  }

  private kickLine(st: KbState) {
    const w = KB_WORDS[st.mode];
    return `${w.kick}: ${TEAM_INFO[st.kick].name}${st.first ? ' (per Los)' : ''}`;
  }

  private onPhase(st: KbState) {
    // Tor/Korb: das Banner setzt onGoal() (über die Wiedergabe-Uhr, zeitgleich mit dem Ball im Netz)
    if (st.sub === 'goal') return;
    this.tweens.killTweensOf([this.banner, this.sub]);
    this.banner.setAlpha(1).setColor(GOLD).setFontSize(16);
    this.sub.setAlpha(1);
    const korb = st.mode === 'korb';
    if (st.sub === 'countdown') {
      this.banner.setText('3');
      // Text-Diät: Ziel und Zeit als Symbol + Zahl
      this.sub.setText(`${this.kickLine(st)}\n🏆 ${st.target} ${KB_WORDS[st.mode].target} · ⏱ ${fmtClock(st.clock)} min${korb ? '\n🏀 aus eigener Hälfte = 3' : ''}`);
      say(`${KB_WORDS[st.mode].kick} für ${TEAM_INFO[st.kick].name}`, { rate: 1.25 });
    } else if (st.sub === 'kickoff') {
      this.banner.setText(st.overtime ? (korb ? 'GOLDEN BASKET' : 'GOLDEN GOAL') : KB_WORDS[st.mode].kick.toUpperCase()).setColor(st.overtime ? '#ff9a6a' : GOLD);
      this.sub.setText(`${TEAM_INFO[st.kick].name}${st.overtime ? ' · ⚡ nächster Treffer' : ''}${st.practice ? '\nAufwärmen – nichts zählt' : ''}`);
      sfx('whistle', { vol: 0.5 });
      if (st.overtime) {
        say(korb ? 'Golden Basket! Der nächste Korb gewinnt.' : 'Golden Goal! Das nächste Tor gewinnt.');
        sfx('drumroll', { vol: 0.6, delay: 0.3 });
      }
    } else if (st.sub === 'play') {
      this.tweens.add({ targets: [this.banner, this.sub], alpha: 0, duration: 260, onComplete: () => (this.banner.setText(''), this.sub.setText('')) });
    } else if (st.sub === 'over') {
      const w = st.winner;
      this.banner.setText(w ? `${TEAM_INFO[w].name.toUpperCase()} GEWINNT!` : 'UNENTSCHIEDEN').setColor(w ? TEAM_INFO[w].color : GOLD);
      this.sub.setText(`${st.score.A} : ${st.score.B}`);
      sfx('whistle');
      sfx('fanfare', { delay: 0.4 });
      sfx('cheer', { delay: 0.5 });
      if (w) {
        say(`Abpfiff! ${TEAM_INFO[w].name} gewinnt ${st.score[w]} zu ${st.score[w === 'A' ? 'B' : 'A']}.`);
        this.confetti(w);
      } else say('Abpfiff! Unentschieden.');
    }
  }

  private onTouch(how: 'kopf' | 'schuss' | 'koerper', power: number, x: number, y: number) {
    const st = this.latest;
    if (!st) return;
    if (how === 'schuss') {
      const hard = power > 330;
      sfx(hard ? 'hitHard' : 'hit', { x, vol: 0.8, pitch: st.mode === 'korb' ? 1.25 : 1 });
      if (hard && st.mode === 'fuss') {
        this.juice.hitStop(45);
        this.juice.shake(1);
        this.juice.burst(x, y, 'spark', 8);
      }
      if (st.mode === 'fuss' && y > KB.GROUND - 14) this.puff(x, KB.GROUND, 2);
    } else if (how === 'kopf') {
      sfx('bonk', { x, vol: 0.7, pitch: 0.9 + Math.min(0.5, power / 800) });
    } else sfx('bonk', { x, vol: 0.4, pitch: 0.7 });
    const ring = this.add.circle(x, y, KB.BALL_R).setStrokeStyle(1, 0xffffff, 0.9).setDepth(410);
    this.tweens.add({ targets: ring, scale: 2, alpha: 0, duration: 220, onComplete: () => ring.destroy() });
  }

  /** Tritt-Treffer: Aufprall am Getroffenen – Funken, kurz weiß aufblitzen, dumpfer Schlag */
  private onTritt(g: Fig, dir: number) {
    g.hitT = this.time.now;
    g.hitDir = dir;
    const x = g.x - dir * 8;
    const y = g.y - 14;
    sfx('hit', { x, vol: 0.9, pitch: 0.75 });
    this.juice.hitStop(35);
    this.juice.burst(x, y, 'spark', 8);
    // Comic-Aufprall: gelber Zackenstern mit weißem Kern, poppt auf und verblasst
    const pow = this.add.container(x, y, [
      this.add.star(0, 0, 8, 5, 12, 0xffd25e, 1).setStrokeStyle(1.5, 0x2d1b12),
      this.add.star(0, 0, 8, 2.5, 6, 0xffffff, 1),
    ]).setDepth(470).setScale(0.4).setAngle(Math.random() * 40);
    this.tweens.add({ targets: pow, scale: 1.25, duration: 110, ease: 'Back.Out' });
    this.tweens.add({ targets: pow, alpha: 0, scale: 1.5, delay: 220, duration: 160, onComplete: () => pow.destroy() });
    for (const o of [g.head, g.body]) o.setTintFill(0xffffff);
    this.time.delayedCall(90, () => {
      g.head.clearTint();
      g.body.clearTint();
    });
  }

  /** K.O.: Sterne (in update), Knall, kurzes Banner (nicht während des Tor-Jubels) */
  private onKo(g: Fig, id: string) {
    sfx('ko', { x: g.x, vol: 0.9 });
    this.juice.shake(1);
    this.juice.burst(g.x, g.y - KB.HEAD_Y - KB.HEAD_R, 'spark', 10);
    const name = playerById(id)?.name ?? '';
    if (this.latest?.sub !== 'play') return;
    this.tweens.killTweensOf([this.banner, this.sub]);
    this.banner.setAlpha(1).setText('💫 K.O.!').setColor(GOLD).setFontSize(16);
    this.sub.setAlpha(1).setText(tagName(name));
    this.tweens.add({ targets: this.banner, scale: { from: 1.6, to: 1 }, duration: 240, ease: 'Back.out' });
    this.tweens.add({ targets: [this.banner, this.sub], alpha: 0, delay: 1200, duration: 300, onComplete: () => (this.banner.setText(''), this.sub.setText('')) });
    if (name) say(`${spokenName(name)} ist K.O.!`, { rate: 1.2 });
  }

  private onGoal(st: KbState, g: NonNullable<KbState['lastGoal']>) {
    const korb = st.mode === 'korb';
    const info = TEAM_INFO[g.team];
    const name = g.scorer ? (playerById(g.scorer)?.name ?? '') : '';
    const head = korb ? (g.dunk ? 'DUNK!' : g.pts === 3 ? 'DREIER!' : 'KORB!') : g.own ? 'EIGENTOR!' : 'TOR!';
    // Netz zappelt, Konfetti in Teamfarbe, Blitz
    const net = this.nets[g.team === 'A' ? 1 : 0];
    if (net) this.tweens.add({ targets: net, scaleY: 1.06, scaleX: 0.96, duration: 90, yoyo: true, repeat: 3 });
    this.juice.flash(0xffffff, 120);
    this.juice.shake(2);
    this.rig.punch(0.04, 220);
    this.juice.burst(g.x, g.y, 'confetti', 26);
    sfx('goal', { x: g.x });
    sfx(g.own ? 'lose' : 'cheer', { x: g.x, delay: 0.2 });
    this.kulisse.goal(g.team);
    const short = tagName(name);
    const who = g.own ? `Eigentor von ${short} – ` : short ? `${short} trifft${korb ? ` (+${g.pts})` : ''} – ` : '';
    if (korb) say(`${head.replace('!', '')}${name && !g.own ? ` – ${spokenName(name)}` : ''}! ${g.pts} Punkte für ${info.name}.`, { interrupt: true });
    else say(g.own ? `Eigentor! Tor für ${info.name}.` : `Tor! ${name ? spokenName(name) : info.name}!`, { interrupt: true });
    if (st.sub === 'over') return;
    this.tweens.killTweensOf([this.banner, this.sub]);
    this.banner.setAlpha(1).setText(head).setColor(g.own ? '#ff8a7a' : info.color).setFontSize(korb && g.pts === 3 ? 16 : 24);
    this.sub.setAlpha(1).setText(`${who}${g.own || !short ? `Punkt für ${info.name}` : info.name}\n${st.score.A} : ${st.score.B}`);
    this.tweens.add({ targets: this.banner, scale: { from: 1.5, to: 1 }, duration: 260, ease: 'Back.out' });
  }

  private confetti(team: Team) {
    const f = this.field;
    if (!f) return;
    const cols = [hexNum(TEAM_INFO[team].color), 0xffd25e, 0xfdf7ea];
    for (let i = 0; i < 40; i++) {
      const x = f.x0 + Math.random() * f.w;
      const d = this.add.rectangle(x, f.ceil + 4, 2, 3, cols[i % 3]).setDepth(1600);
      this.tweens.add({ targets: d, y: KB.GROUND - Math.random() * 30, angle: 360, alpha: 0, duration: 1400 + Math.random() * 900, delay: Math.random() * 500, onComplete: () => d.destroy() });
    }
  }

  // ---------------------------------------------------------------- Anzeigetafel

  private drawHud(st: KbState) {
    const ids = Object.keys(st.players);
    const key = JSON.stringify([st.sub, st.score, st.kick, st.overtime, st.practice, ids.map((id) => [st.players[id].t, !!st.players[id].off, !!st.players[id].out])]);
    if (key === this.hudKey) return;
    this.hudKey = key;
    this.rig.hud(() => this.buildHud(st, ids));
  }

  private buildHud(st: KbState, ids: string[]) {
    this.hud.removeAll(true);
    const hi = HUD_INK[st.mode];
    this.hud.add(this.add.image(2, 1, ensureTex(this, `kb_hud_${st.mode}`, () => kopfHudPix(st.mode, 476, HUD_H))).setOrigin(0, 0));
    this.hud.add(ink(this, 222, 4, String(st.score.A), { size: 16, origin: [1, 0], color: TEAM_INFO.A.color }));
    this.hud.add(ink(this, 240, 4, ':', { size: 16, color: hi.text }));
    this.hud.add(ink(this, 258, 4, String(st.score.B), { size: 16, origin: [0, 0], color: TEAM_INFO.B.color }));
    const korb = st.mode === 'korb';
    const clock = st.practice ? 'AUFWÄRMEN' : st.sub === 'play' ? '' : `${st.overtime ? (korb ? 'GOLDEN BASKET ' : 'GOLDEN GOAL ') : ''}${fmtClock(st.clock)}`;
    this.clockText.setText(clock).setColor(st.overtime ? hi.over : hi.clock);
    for (const t of TEAMS) {
      const info = TEAM_INFO[t];
      const mine = ids.filter((id) => st.players[id].t === t);
      const left = t === 'A';
      this.hud.add(this.add.rectangle(left ? 8 : 472, 5, 4, 22, info.colorNum).setOrigin(left ? 0 : 1, 0).setStrokeStyle(1, 0x070912));
      this.hud.add(ink(this, left ? 16 : 464, 21, info.name.toUpperCase(), { origin: [left ? 0 : 1, 0], color: hi.text }));
      const ts = teamSymbol(this, t, left ? 10 : 470, 10, 8);
      if (ts) this.hud.add(ts);
      mine.forEach((id, i) => {
        const pl = playerById(id);
        if (!pl) return;
        const p = st.players[id];
        const cx = left ? 24 + i * 17 : 456 - i * 17;
        const alpha = p.out ? 0.25 : p.off ? 0.5 : 1;
        this.hud.add(this.add.rectangle(cx, 3, 16, 15, pcol(id).num).setOrigin(0.5, 0).setAlpha(alpha));
        this.hud.add(this.add.image(cx, 3, ensurePortrait(this, pl.look)).setOrigin(0.5, 0).setAlpha(alpha));
        addSymbol(this.hud, this, id, cx + 7, 15);
      });
      // Anstoß bzw. Einwurf: kleiner Ball neben dem Team
      if (st.kick === t && (st.sub === 'countdown' || st.sub === 'kickoff' || st.hold)) {
        this.hud.add(this.add.image(left ? 172 : 308, 12, ensureTex(this, `kb_ball_${st.mode}`, () => kopfBall(st.mode))));
      }
    }
  }
}

/** Kopf-Korb: gleiche Szene unter eigenem Schlüssel */
export class KopfkorbScene extends KopfballScene {
  constructor() {
    super('kopfkorb');
  }
}

export const KOPF_SCENES = [KopfballScene, KopfkorbScene];

