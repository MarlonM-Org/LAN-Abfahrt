import Phaser from 'phaser';
import type { GameState, TurmLane, TurmState } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { TURM, turmCellOffsets, turmCom } from '../../shared/games';
import { C } from '../art/palette';
import { heart } from '../art/objects';
import { Pix } from '../art/pix';
import { gustStreak, turmPiece } from '../art/turm';
import { type AlpenPlan, GONDOLA_H, WATER_DROP, cableY, cow, craneLoad, gondola, hazed, paintAlpen, paintLakeFront, planAlpen, summitCross } from '../art/turmAlpen';
import { bus, getState, playerById } from './store';
import { pcol } from './playerColor';
import { GOLD, background, ensureTex, ink, panel, txt } from './ui';
import { Juice } from './juice';
import { sfx } from './sfx';
import { clouds, sway, twinkle } from './ambient';

const B = TURM.BLOCK;
const HUD = 22;
const LABEL = 20;
/** Benötigte Bahnbreite in Blöcken (Plattform + etwas Luft für überstehende Teile) */
const VIEW_W = TURM.PLATFORM_W + 3;
const meters = (h: number) => `${(h / B).toFixed(1).replace('.', ',')}m`;

interface LaneLayout {
  cx: number;
  /** Bildschirm-y der Plattform-Oberkante */
  baseY: number;
  laneW: number;
  labelY: number;
  top: number;
}

/** Bahnen auf dem TV verteilen: eine oder zwei Reihen – je nachdem, was größer wird. */
function layout(n: number): { s: number; lanes: LaneLayout[] } {
  let best: { s: number; rows: number } = { s: 0, rows: 1 };
  for (const rows of n >= 4 ? [1, 2] : [1]) {
    const perRow = Math.ceil(n / rows);
    const laneW = WORLD.W / perRow;
    const rowH = (WORLD.H - HUD) / rows;
    const s = Math.min((laneW - 6) / (VIEW_W * B), (rowH - LABEL - 4) / ((TURM.VIEW_TOP + TURM.VIEW_BOTTOM) * B));
    if (s > best.s + 0.01) best = { s, rows };
  }
  const { rows } = best;
  // Ganzzahlige Pixel pro Block: Teile werden unskaliert gezeichnet, Kanten benachbarter Teile treffen
  // sich exakt (bei krummen Faktoren entstehen sonst 1-px-Lücken, obwohl die Teile anliegen)
  const s = best.s * B >= 4 ? Math.floor(best.s * B) / B : best.s;
  const perRow = Math.ceil(n / rows);
  const laneW = WORLD.W / perRow;
  const rowH = (WORLD.H - HUD) / rows;
  const lanes: LaneLayout[] = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / perRow);
    const inRow = row === rows - 1 ? n - row * perRow : perRow;
    const col = i % perRow;
    const offset = ((perRow - inRow) * laneW) / 2;
    const top = HUD + row * rowH;
    const labelY = Math.round(top + rowH - LABEL);
    lanes.push({
      cx: Math.round(offset + (col + 0.5) * laneW),
      // Plattform unten verankern – ist die Bahn schmal, bleibt oben mehr Himmel
      baseY: Math.round(labelY - Math.max(10, TURM.VIEW_BOTTOM * B * s)),
      laneW,
      labelY,
      top,
    });
  }
  return { s, lanes };
}

interface Sprite {
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  a: number;
  tx: number;
  ty: number;
  ta: number;
  /** Schon im See gelandet (Platsch gespielt) */
  wet: boolean;
}

interface LaneView {
  sprites: Map<number, Sprite>;
  name: Phaser.GameObjects.Text;
  info: Phaser.GameObjects.Text;
  hearts: Phaser.GameObjects.Image[];
  badge: Phaser.GameObjects.Text;
  lostSeq: number;
  key: string;
  gustAt: number;
  /** Zeitpunkt des letzten Platschers (sonst platscht der Verlust-Zähler noch einmal) */
  splashAt: number;
}

/** Materialseilbahn: pendelt ab und zu mit Baumaterial zwischen den Bergflanken */
interface Gondola {
  img: Phaser.GameObjects.Image;
  cable: NonNullable<AlpenPlan['cable']>;
  /** Fortschritt der Fahrt 0–1 (nur wenn `wait` ≤ 0) */
  t: number;
  dir: 1 | -1;
  /** ms bis zur nächsten Fahrt */
  wait: number;
  load: number;
}

/** Grasende Kuh mit Glocke */
interface Cow {
  img: Phaser.GameObjects.Image;
  up: boolean;
  next: number;
}

const GONDOLA_MS = 17000;

export class TurmScene extends Phaser.Scene {
  private views = new Map<string, LaneView>();
  private geo: { s: number; lanes: LaneLayout[] } | null = null;
  private g!: Phaser.GameObjects.Graphics;
  /** Über den Teilen: Umriss des aufgesetzten, noch steuerbaren Teils */
  private fg!: Phaser.GameObjects.Graphics;
  private hud!: Phaser.GameObjects.Container;
  private banner!: Phaser.GameObjects.Text;
  private latest: TurmState | null = null;
  private hudKey = '';
  private cell = 8;
  private juice!: Juice;
  /** Pro Bahn: letztes aktives Teil, Platz, Böe, eingefroren (für Effekte) */
  private laneFx = new Map<string, { active: number | null; place: number; gust: number; frozen: boolean }>();
  private lastSub = '';
  private gondola: Gondola | null = null;
  private cow: Cow | null = null;

  constructor() {
    super('turm');
  }

  create() {
    this.views.clear();
    this.geo = null;
    this.latest = null;
    this.hudKey = '';
    this.laneFx.clear();
    this.lastSub = '';
    this.gondola = null;
    this.cow = null;
    this.juice = new Juice(this, { depth: 900 });
    this.g = this.add.graphics().setDepth(5);
    this.fg = this.add.graphics().setDepth(12);
    this.hud = this.add.container(0, 0).setDepth(1000);
    this.banner = txt(this, WORLD.W / 2, 110, '', { size: 24, color: GOLD }).setDepth(1001);
    const fn = (s: GameState) => this.onState(s);
    bus.on('state', fn);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', fn));
    const s = getState();
    if (s) this.onState(s);
  }

  /** Hintergrund + Bahnen einmalig aufbauen (abhängig von der Spielerzahl) */
  private build(st: TurmState) {
    const n = st.lanes.length;
    const geo = layout(n);
    this.geo = geo;
    const s = geo.s;
    this.cell = Phaser.Math.Clamp(Math.round(B * s), 4, 16);
    const platW = Math.round(TURM.PLATFORM_W * B * s);
    // Alpen-Kulisse je Reihe: Felsplateaus im Bergsee, Alm, Tannen, Bergpanorama, Seilbahn
    const rowsBy = new Map<number, number[]>();
    geo.lanes.forEach((l, i) => rowsBy.set(l.baseY, [...(rowsBy.get(l.baseY) ?? []), i]));
    const rowIdx = [...rowsBy.values()];
    const plan = planAlpen(
      rowIdx.map((ids, ri) => {
        const l0 = geo.lanes[ids[0]];
        return { y0: ri === 0 ? 0 : l0.top, baseY: l0.baseY, labelY: l0.labelY, lanes: ids.map((i) => ({ cx: geo.lanes[i].cx, laneW: geo.lanes[i].laneW })) };
      }),
      platW,
      LABEL,
    );
    background(this, `turmAlp_${n}`, WORLD.W, WORLD.H, (p) => {
      paintAlpen(p, plan);
      geo.lanes.forEach((l) => {
        // Ziellinie: rot-weiß wie eine Wegmarkierung, mit leichtem Schatten (auch vor Schnee lesbar)
        const gy = Math.round(l.baseY - TURM.GOAL * B * s);
        const half = Math.round((l.laneW - 8) / 2);
        for (let x = l.cx - half; x < l.cx + half; x += 6) p.rect(x, gy, 3, 1, x % 12 < 6 ? C.red : C.white).rect(x, gy + 1, 3, 1, 'rgba(40,52,74,0.35)');
        // Bahn-Trenner
        if (l.cx - l.laneW / 2 > 1) for (let y = l.top + 2; y < l.labelY - WATER_DROP; y += 4) p.px(Math.round(l.cx - l.laneW / 2), y, 'rgba(255,255,255,0.5)');
      });
    });
    // Vordergrund: Wasserkante (dahinter versinken heruntergefallene Teile) + Steg mit Farbmarken
    const fgKey = ensureTex(this, `turmAlpFg_${n}_${st.lanes.map((l, i) => pcol(l.id, i).index).join('.')}`, () => {
      const p = new Pix(WORLD.W, WORLD.H);
      paintLakeFront(p, plan, (ri, li) => {
        const i = rowIdx[ri][li];
        return pcol(st.lanes[i]?.id, i).hex;
      });
      return p;
    });
    this.add.image(0, 0, fgKey).setOrigin(0, 0).setDepth(11);
    this.ambient(plan);
    const crossKey = ensureTex(this, 'turm_summitCross', summitCross);
    geo.lanes.forEach((l, i) => {
      const gy = Math.round(l.baseY - TURM.GOAL * B * s);
      this.add.image(Math.round(l.cx + (l.laneW - 8) / 2 - 6), gy + 1, crossKey).setOrigin(0.5, 1).setScale(s < 0.45 ? 0.5 : 1).setDepth(4);
      const lane = st.lanes[i];
      const p = playerById(lane.id);
      const maxChars = Math.max(3, Math.floor((l.laneW - 10) / 8));
      const name = ink(this, l.cx + 2, l.labelY + 2, (p?.name ?? '?').replace(/^Bot\s+/, '').slice(0, maxChars)).setDepth(20);
      const info = ink(this, l.cx + 2, l.labelY + 11, '').setDepth(20);
      const hearts: Phaser.GameObjects.Image[] = [];
      const badge = txt(this, l.cx, l.top + 8, '', { size: 16, color: GOLD }).setDepth(30);
      this.views.set(lane.id, { sprites: new Map(), name, info, hearts, badge, lostSeq: lane.lostSeq, key: '', gustAt: 0, splashAt: -1e9 });
    });
  }

  /** Bewegte Kleinigkeiten in der Kulisse: Wolken, Funkeln auf dem See, Seilbahn, Kranlast, Kuh */
  private ambient(plan: AlpenPlan) {
    const top = plan.rows[0];
    clouds(this, { n: 3, y: [top.y0 + top.F * 0.12, top.y0 + top.F * 0.36], depth: -960, alpha: 0.85 });
    for (const row of plan.rows) twinkle(this, { n: 7, y: [row.shoreY + 4, row.labelY - WATER_DROP - 2], color: 0xffffff, depth: -950, w: 2 });
    if (plan.cable) {
      const img = this.add.image(0, 0, ensureTex(this, 'turm_gondola0', () => gondola(0))).setOrigin(0.5, 1.5 / GONDOLA_H).setDepth(-900).setVisible(false);
      this.gondola = { img, cable: plan.cable, t: 0, dir: -1, wait: 4000 + Math.random() * 6000, load: Math.floor(Math.random() * 3) };
    }
    if (plan.craneTip) {
      const key = ensureTex(this, `turm_craneLoad${plan.craneHaze}`, () => hazed(craneLoad(), plan.craneHaze));
      const load = this.add.image(plan.craneTip.x, plan.craneTip.y, key).setOrigin(0.5, 0).setDepth(-900);
      sway(this, [load], { angle: 2.5, ms: 2600 });
    }
    if (plan.cow) {
      ensureTex(this, 'turm_cow1', () => cow(1));
      const img = this.add.image(plan.cow.x, plan.cow.y + 2, ensureTex(this, 'turm_cow0', () => cow(0))).setOrigin(5 / 12, 1).setDepth(-900);
      this.cow = { img, up: false, next: 2000 + Math.random() * 3000 };
    }
  }

  /** Seilbahn fahren lassen: anfahren, pendeln, abbremsen – dann eine Weile Pause */
  private rideGondola(dt: number) {
    const gd = this.gondola;
    if (!gd) return;
    if (gd.wait > 0) {
      gd.wait -= dt;
      if (gd.wait > 0) return;
      gd.t = 0;
      gd.dir = gd.dir > 0 ? -1 : 1;
      gd.load = (gd.load + 1) % 3;
      gd.img.setTexture(ensureTex(this, `turm_gondola${gd.load}`, () => gondola(gd.load))).setVisible(true);
    }
    gd.t = Math.min(1, gd.t + dt / GONDOLA_MS);
    const e = 0.5 - 0.5 * Math.cos(Math.PI * gd.t);
    const a = gd.cable.x0 + 6;
    const b = gd.cable.x1 - 6;
    const x = gd.dir > 0 ? a + (b - a) * e : b - (b - a) * e;
    // Beim Anfahren hängt die Last zurück, beim Bremsen schwingt sie vor – dazu leichtes Pendeln
    const ang = gd.dir * 7 * Math.sin(2 * Math.PI * gd.t) + 1.5 * Math.sin(this.time.now / 480);
    gd.img.setPosition(Math.round(x), Math.round(cableY(gd.cable, x))).setAngle(ang).setAlpha(Math.min(1, gd.t * 14, (1 - gd.t) * 14));
    if (gd.t >= 1) {
      gd.img.setVisible(false);
      gd.wait = 16000 + Math.random() * 14000;
    }
  }

  /** Kuh hebt ab und zu den Kopf – manchmal bimmelt dabei leise die Glocke */
  private grazeCow(dt: number) {
    const c = this.cow;
    if (!c) return;
    c.next -= dt;
    if (c.next > 0) return;
    c.up = !c.up;
    c.img.setTexture(c.up ? 'turm_cow1' : 'turm_cow0');
    c.next = c.up ? 1400 + Math.random() * 2200 : 3500 + Math.random() * 6000;
    if (c.up && Math.random() < 0.45) {
      sfx('catch', { x: c.img.x, pitch: 0.6, vol: 0.1 });
      sfx('catch', { x: c.img.x, pitch: 0.56, vol: 0.07, delay: 0.34 });
    }
  }

  /** Teil fällt in den See: Spritzer, Ring auf dem Wasser, Platsch */
  private splash(view: LaneView, lay: LaneLayout, x: number) {
    const y = lay.labelY - WATER_DROP;
    const cx = Math.round(Phaser.Math.Clamp(x, lay.cx - lay.laneW / 2 + 4, lay.cx + lay.laneW / 2 - 4));
    view.splashAt = this.time.now;
    this.juice.burst(cx, y, 'splash', 12);
    const ring = this.add.ellipse(cx, y + 1, 10, 3).setStrokeStyle(1, 0xe9f8fa, 0.95).setDepth(12);
    this.tweens.add({ targets: ring, scaleX: 2.6, scaleY: 1.3, alpha: 0, duration: 650, ease: 'Quad.Out', onComplete: () => ring.destroy() });
    sfx('splash', { x: cx, vol: 0.85 });
  }

  private texFor(shape: number, v: number) {
    const cell = this.cell;
    return ensureTex(this, `turm_${shape}_${v}_${cell}`, () => turmPiece(shape, v, cell));
  }

  private sprite(view: LaneView, id: number, shape: number, v: number, x: number, y: number, a: number): Sprite {
    let sp = view.sprites.get(id);
    if (!sp) {
      const com = turmCom(shape);
      const img = this.add
        .image(0, 0, this.texFor(shape, v))
        .setOrigin(com.x / com.cols, com.y / com.rows)
        .setScale((B * this.geo!.s) / this.cell)
        .setDepth(10);
      sp = { img, x, y, a, tx: x, ty: y, ta: a, wet: false };
      view.sprites.set(id, sp);
    }
    sp.tx = x;
    sp.ty = y;
    sp.ta = a;
    return sp;
  }

  private onState(gs: GameState) {
    if (gs.mini?.kind !== 'turm') return;
    const st = gs.mini.state;
    this.latest = st;
    if (!this.geo) this.build(st);
    const geo = this.geo!;
    st.lanes.forEach((lane, i) => {
      const view = this.views.get(lane.id);
      const lay = geo.lanes[i];
      if (!view || !lay) return;
      const seen = new Set<number>();
      const p = lane.pieces;
      for (let k = 0; k < p.length; k += 6) {
        this.sprite(view, p[k], p[k + 1], p[k + 2], p[k + 3], p[k + 4], p[k + 5] / 100);
        seen.add(p[k]);
      }
      const a = lane.active;
      // Landung: das vorher steuerbare Teil liegt jetzt im Turm
      const fx = this.laneFx.get(lane.id) ?? { active: null, place: lane.place, gust: lane.gust, frozen: lane.frozen };
      if (fx.active !== null && fx.active !== (a?.id ?? null) && st.sub === 'play') {
        const sp = view.sprites.get(fx.active);
        if (sp && p.some((_, k) => k % 6 === 0 && p[k] === fx.active)) {
          // Bahn-Koordinaten → Bildschirm (sonst flogen die Späne oben links aus dem Bild)
          const sx = lay.cx + sp.tx * geo.s;
          sfx('bonk', { x: sx, pitch: 1.1 + Math.random() * 0.3, vol: 0.45 });
          this.juice.burst(sx, lay.baseY - sp.ty * geo.s + 4, 'wood', 4);
        }
      }
      if (lane.place && !fx.place) {
        // Gipfel erreicht
        sfx('fanfare', { x: lay.cx });
        sfx('cheer', { x: lay.cx, delay: 0.2 });
        this.juice.burst(lay.cx, lay.baseY - 120, 'confetti', 36);
        this.juice.flash(0xfff1b0, 120);
      }
      if (lane.gust && !fx.gust) sfx('whoosh', { x: lay.cx, pitch: 0.6, vol: 0.6 });
      if (lane.frozen && !fx.frozen) sfx('lose', { x: lay.cx });
      this.laneFx.set(lane.id, { active: a?.id ?? null, place: lane.place, gust: lane.gust, frozen: lane.frozen });
      if (a) {
        this.sprite(view, a.id, a.shape, a.v, a.x, a.y, (a.rot * Math.PI) / 2);
        seen.add(a.id);
      }
      for (const [id, sp] of view.sprites) {
        if (seen.has(id)) continue;
        view.sprites.delete(id);
        // Vom Server entfernt, bevor es sichtbar eingetaucht ist → jetzt platschen
        if (!sp.wet && sp.ty < -B) {
          sp.wet = true;
          this.splash(view, lay, lay.cx + sp.tx * geo.s);
        }
        this.tweens.add({ targets: sp.img, alpha: 0, y: sp.img.y + 10, duration: 400, onComplete: () => sp.img.destroy() });
      }
      // Teil verloren → "-1" + Krachen (der Platsch kommt beim Eintauchen, sonst hier)
      if (lane.lostSeq !== view.lostSeq) {
        view.lostSeq = lane.lostSeq;
        const minus = txt(this, lay.cx, lay.baseY - 30, '-1', { color: C.red }).setDepth(40);
        this.tweens.add({ targets: minus, y: minus.y - 18, alpha: 0, duration: 900, onComplete: () => minus.destroy() });
        this.juice.shake(1);
        sfx('crack', { x: lay.cx, pitch: 0.8 });
        if (this.time.now - view.splashAt > 1500) this.splash(view, lay, lay.cx);
      }
      this.updateLabel(lane, view, lay, geo.s);
    });

    if (st.sub === 'countdown') this.banner.setText(String(Math.max(1, Math.ceil(st.endsIn / 1000))));
    else if (st.sub === 'play') this.banner.setText('');
    else this.banner.setText(st.lanes.some((l) => l.place) ? 'Gipfel!' : 'Zeit um!');
    if (st.sub === 'over' && this.lastSub === 'play') sfx(st.lanes.some((l) => l.place) ? 'win' : 'whistle');
    this.lastSub = st.sub;


    const key = `${Math.ceil(st.endsIn / 1000)}-${Math.ceil(st.gustIn / 1000)}-${st.sub}`;
    if (key !== this.hudKey) {
      this.hudKey = key;
      this.hud.removeAll(true);
      this.hud.add(panel(this, 110, 0, 260, 20));
      const sec = Math.ceil(st.endsIn / 1000);
      const time = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
      const gust = st.sub === 'play' && st.gustIn < 5000 ? `  Böe in ${Math.ceil(st.gustIn / 1000)}s!` : st.kurz ? '  Höhe zählt!' : `  Ziel ${TURM.GOAL} m`;
      this.hud.add(ink(this, WORLD.W / 2, 6, st.sub === 'countdown' ? (st.kurz ? 'Kurz: 90 s – die Höhe zählt!' : `Stapelt bis zum Gipfelkreuz!`) : `${time}${gust}`));
    }
  }

  private updateLabel(lane: TurmLane, view: LaneView, lay: LaneLayout, s: number) {
    const key = `${lane.lives}-${lane.height}-${lane.place}-${lane.frozen}`;
    if (key === view.key) return;
    view.key = key;
    for (const h of view.hearts) h.destroy();
    view.hearts = [];
    const small = lay.laneW < 90;
    // Sehr schmale Bahnen (ab 11 Spielern): Herzen enger, Höhe ohne Nachkommastelle rechtsbündig
    const tiny = lay.laneW < 60;
    const hk = ensureTex(this, 'heart9', heart);
    for (let k = 0; k < TURM.LIVES; k++) {
      const img = this.add
        .image(lay.cx - lay.laneW / 2 + (tiny ? 5 + k * 5 : 9 + k * (small ? 6 : 10)), lay.labelY + 15, hk)
        .setScale(small ? 0.67 : 1)
        .setAlpha(k < lane.lives ? 1 : 0.25)
        .setDepth(20);
      view.hearts.push(img);
    }
    const heartsW = small ? 20 : 30;
    if (tiny) view.info.setText(lane.place ? `${lane.place}.` : String(Math.round(lane.height / B))).setOrigin(1, 0).setX(lay.cx + lay.laneW / 2 - 2);
    else view.info.setText(lane.place ? `${lane.place}. Platz` : meters(lane.height)).setX(lay.cx - lay.laneW / 2 + 6 + heartsW + (lay.laneW - heartsW - 6) / 2);
    view.badge.setText(lane.place ? `${lane.place}.` : lane.frozen ? 'AUS' : '').setColor(lane.place ? GOLD : '#d6dde6');
    if (lane.frozen) for (const sp of view.sprites.values()) sp.img.setTint(0xb8c4d0);
    void s;
  }

  /**
   * Sprite setzen. Fast gerade Teile (Winkel bis ~1,5° neben einem Vielfachen von 90°) werden gerade
   * und mit der Ecke aufs Pixelraster gezeichnet – so liegen bündige Teile auch optisch ohne Spalt an.
   */
  private place(sp: Sprite, x: number, y: number) {
    const q = Math.round(sp.a / (Math.PI / 2));
    if (Math.abs(sp.a - (q * Math.PI) / 2) > 0.025) {
      sp.img.setPosition(x, y).setRotation(sp.a);
      return;
    }
    const rot = (q * Math.PI) / 2;
    const c = Math.round(Math.cos(rot));
    const sn = Math.round(Math.sin(rot));
    const ox = sp.img.originX * sp.img.displayWidth;
    const oy = sp.img.originY * sp.img.displayHeight;
    // Linke obere Ecke der Textur relativ zum Drehpunkt (gedreht)
    const dx = -ox * c + oy * sn;
    const dy = -ox * sn - oy * c;
    sp.img.setPosition(Math.round(x + dx) - dx, Math.round(y + dy) - dy).setRotation(rot);
  }

  private drawGuide(a: NonNullable<TurmLane['active']>, sp: Sprite, lay: LaneLayout, s: number) {
    const g = this.g;
    const offs = turmCellOffsets(a.shape, (a.rot * Math.PI) / 2);
    // Zellspalten des Teils (Bildschirm-Offsets, y nach unten)
    const cols = new Map<number, { top: number; bottom: number }>();
    for (const o of offs) {
      const k = Math.round(o.x);
      const c = cols.get(k) ?? { top: Infinity, bottom: -Infinity };
      c.top = Math.min(c.top, o.y);
      c.bottom = Math.max(c.bottom, o.y);
      cols.set(k, c);
    }
    const px = lay.cx + sp.x * s;
    const py = lay.baseY - sp.y * s;
    const gy = a.gy === null ? null : lay.baseY - a.gy * s;
    const sea = gy === null;
    const sx = (ox: number, edge: number) => Math.round(px + (ox + edge * (B / 2)) * s);
    for (const [ox, c] of cols) {
      const x0 = sx(ox, -1);
      const x1 = sx(ox, 1);
      const yTop = Math.round(py + (c.bottom + B / 2) * s);
      const yEnd = sea ? lay.labelY : Math.round(gy + (c.top - B / 2) * s);
      if (yEnd - yTop < 1) continue;
      g.fillStyle(sea ? 0xff6b5a : 0xffffff, sea ? 0.16 : 0.14);
      g.fillRect(x0, yTop, x1 - x0, yEnd - yTop);
      // Kanten der Spalte etwas kräftiger – zum Ausrichten an Nachbarn
      g.fillStyle(sea ? 0xff6b5a : 0xffffff, sea ? 0.3 : 0.24);
      g.fillRect(x0, yTop, 1, yEnd - yTop);
      g.fillRect(x1 - 1, yTop, 1, yEnd - yTop);
    }
    if (!sea && !a.rest && gy - py > B * s * 0.5) {
      for (const o of offs) {
        const x0 = sx(o.x, -1);
        const x1 = sx(o.x, 1);
        g.fillStyle(0xffffff, 0.28).fillRect(x0, Math.round(gy + (o.y - B / 2) * s), x1 - x0, Math.round(gy + (o.y + B / 2) * s) - Math.round(gy + (o.y - B / 2) * s));
      }
      this.outline(g, offs, (ox, e) => sx(ox, e), (oy, e) => Math.round(gy + (oy + (e * B) / 2) * s), 0.75);
    }
    // Aufgesetzt, aber noch steuerbar (Lock-Delay): pulsierender Umriss
    if (a.rest) {
      const alpha = 0.5 + 0.35 * Math.sin(this.time.now / 60);
      this.outline(this.fg, offs, (ox, e) => sx(ox, e), (oy, e) => Math.round(py + (oy + (e * B) / 2) * s), alpha);
    }
  }

  /** Außenkontur einer Form (nur Zellkanten ohne Nachbarzelle), 1 px breit */
  private outline(g: Phaser.GameObjects.Graphics, offs: { x: number; y: number }[], X: (ox: number, e: number) => number, Y: (oy: number, e: number) => number, alpha: number) {
    const has = (x: number, y: number) => offs.some((o) => Math.abs(o.x - x) < 1 && Math.abs(o.y - y) < 1);
    g.fillStyle(0xffffff, alpha);
    for (const o of offs) {
      const x0 = X(o.x, -1);
      const x1 = X(o.x, 1);
      const y0 = Y(o.y, -1);
      const y1 = Y(o.y, 1);
      if (!has(o.x, o.y - B)) g.fillRect(x0, y0, x1 - x0, 1);
      if (!has(o.x, o.y + B)) g.fillRect(x0, y1 - 1, x1 - x0, 1);
      if (!has(o.x - B, o.y)) g.fillRect(x0, y0, 1, y1 - y0);
      if (!has(o.x + B, o.y)) g.fillRect(x1 - 1, y0, 1, y1 - y0);
    }
  }

  update(_t: number, dtMs: number) {
    const st = this.latest;
    const geo = this.geo;
    if (!st || !geo) return;
    const s = geo.s;
    const k = 1 - Math.pow(0.0005, dtMs / 1000);
    const g = this.g;
    g.clear();
    this.fg.clear();
    this.rideGondola(dtMs);
    this.grazeCow(dtMs);
    st.lanes.forEach((lane, i) => {
      const view = this.views.get(lane.id);
      const lay = geo.lanes[i];
      if (!view || !lay) return;
      const water = lay.labelY - WATER_DROP;
      for (const sp of view.sprites.values()) {
        sp.x += (sp.tx - sp.x) * k;
        sp.y += (sp.ty - sp.y) * k;
        sp.a += Phaser.Math.Angle.Wrap(sp.ta - sp.a) * k;
        this.place(sp, lay.cx + sp.x * s, lay.baseY - sp.y * s);
        // Taucht in den See ein (Schwerpunkt unter der Wasserlinie)
        if (!sp.wet && lay.baseY - sp.y * s > water + 1) {
          sp.wet = true;
          this.splash(view, lay, lay.cx + sp.x * s);
        }
      }
      // Bestmarke
      const color = pcol(lane.id, i).num;
      if (lane.best > 0) {
        const by = Math.round(lay.baseY - lane.best * s);
        const half = (TURM.PLATFORM_W / 2 + 1) * B * s;
        g.fillStyle(color, 0.9);
        for (let x = lay.cx - half; x < lay.cx + half; x += 4) g.fillRect(Math.round(x), by, 2, 1);
      }
      // Fall-Vorschau (wie der Schatten bei Tricky Towers): blasse Spalten unter jeder Zellspalte bis zur
      // Landestelle + Umriss des Teils dort. Fällt es in den See, sind die Spalten rötlich.
      const a = lane.active;
      const sp = a && view.sprites.get(a.id);
      if (a && sp && st.sub === 'play') this.drawGuide(a, sp, lay, s);
      // "Halten!"-Balken
      if (lane.hold > 0 && !lane.place) {
        const w = Math.round((lay.laneW - 16) * lane.hold);
        g.fillStyle(0x2d1b12, 0.8).fillRect(lay.cx - (lay.laneW - 16) / 2 - 1, lay.top + 3, lay.laneW - 14, 5);
        g.fillStyle(0xffd25e, 1).fillRect(lay.cx - (lay.laneW - 16) / 2, lay.top + 4, w, 3);
      }
      // Windböe
      if (lane.gust && this.time.now - view.gustAt > 140) {
        view.gustAt = this.time.now;
        const y = lay.top + 10 + Math.random() * (lay.baseY - lay.top - 20);
        const x0 = lay.cx - (lane.gust * lay.laneW) / 2;
        const streak = this.add.image(x0, y, ensureTex(this, 'gustStreak', gustStreak)).setFlipX(lane.gust < 0).setDepth(25).setAlpha(0.9);
        this.tweens.add({ targets: streak, x: x0 + lane.gust * lay.laneW * 0.9, alpha: 0, duration: 650, onComplete: () => streak.destroy() });
      }
    });
  }
}
