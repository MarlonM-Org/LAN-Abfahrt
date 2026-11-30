import Phaser from 'phaser';
import type { GameState, Team } from '../../shared/types';
import { TEAM_INFO } from '../../shared/flunky';
import { DRACHE, DRACHE_CMD_TEXT, type DracheBeat, type DracheState, drClock, drSeconds } from '../../shared/drache';
import {
  BOAT,
  DR_BANK_H,
  DR_QUAY_H,
  DR_SKY_H,
  DR_WATER_TOP,
  STEERER_FEET,
  drBoatIcon,
  drBuoy,
  drCity,
  drDrum,
  drDrummer,
  drFinishLine,
  drFinishPole,
  drHead,
  drHull,
  drNearBank,
  drPaddle,
  drQuay,
  drReflect,
  drRipples,
  drSky,
  drStartPost,
  drSteerer,
  drTail,
  drWater,
} from '../art/drache';
import { bus, getState, playerById } from './store';
import { avatarSprite, playAvatar } from './textures';
import { GOLD, backPlate, ensureTex, tagName, txt } from './ui';
import { Juice } from './juice';
import { SnapBuffer, lerp } from './interp';
import { sfx } from './sfx';
import { say } from './speech';
import { duckMusic } from './music';
import { toLocalPerf } from '../timesync';

const TEAMS: Team[] = ['A', 'B'];
/** Pixel pro Meter Strecke */
const PXM = 6;
/** Wasserlinie der beiden Bahnen (Gelb hinten, Blau vorn) */
const LANE_Y: Record<Team, number> = { A: 174, B: 230 };
/** Bahn-Markierungen (Lampion-Bojen): am fernen Ufer und zwischen den Bahnen */
const BUOY_Y = [146, 202];
const BUOY_EVERY = 10;
/** Takt-Leiste: Trefferlinie und Pixel pro ms */
const BEAT_X0 = 150;
const BEAT_X1 = 330;
const BEAT_HIT = 176;
const BEAT_PX = 0.05;
/** Dauer einer Paddel-Animation (Zug + Zurückholen) in ms */
const STROKE_MS = 620;
const LANTERNS = ['#e8453c', '#f59a3c', '#ffd25e', '#f07aa8'];
/** Hände der Paddler (Drehpunkt des Paddels) relativ zur Wasserlinie */
const PADDLE_Y = -14;

interface Paddler {
  id: string;
  seat: number;
  sprite: Phaser.GameObjects.Sprite;
  paddle: Phaser.GameObjects.Image;
  mark: Phaser.GameObjects.Text;
  name: Phaser.GameObjects.Text;
  n: number;
  strokeAt: number;
  x: number;
}

interface BoatView {
  root: Phaser.GameObjects.Container;
  key: string;
  len: number;
  paddlers: Map<string, Paddler>;
  drummer: Phaser.GameObjects.Image;
  wake: Phaser.GameObjects.Graphics;
}

/**
 * Drachenboot auf dem TV: Seitenansicht eines Stadtflusses am Abend. Hinten Altstadt, Kaimauer mit Zuschauern und
 * Lampion-Ketten (Spiegelungen im Wasser), vorn das nahe Ufer – alles als Parallax-Ebenen, die mit der Kamera
 * vorbeiziehen. Zwei Drachenboote (Gelb hinten, Blau vorn) mit Trommler am Bug, Steuermann am Heck und den
 * Spielerfiguren als Paddler: Jeder Paddelschlag (Zähler `n` im Snapshot) zieht das Paddel sichtbar durchs Wasser.
 * Die Trommel schlägt zu den Server-Zeiten der Schläge (Uhrabgleich, `sfx('taiko')` genau geplant); oben die
 * Takt-Leiste (kommende Schläge, SPURT orange, RUHE hohl), Fortschritt, Uhr und Sync-Balken je Team.
 * Zieleinlauf mit Feuerwerk, am Ende das Fotofinish-Bild (Bug-Positionen beim ersten Zieleinlauf).
 */
export class DracheScene extends Phaser.Scene {
  private buf = new SnapBuffer<DracheState>();
  private latest: DracheState | null = null;
  private juice!: Juice;
  private camX = -14;
  private boats: Record<Team, BoatView | null> = { A: null, B: null };
  private tiles: { go: Phaser.GameObjects.TileSprite; f: number }[] = [];
  private quay: Phaser.GameObjects.TileSprite[] = [];
  private bank: Phaser.GameObjects.TileSprite[] = [];
  private buoys: Phaser.GameObjects.Image[][] = [];
  private markers: Phaser.GameObjects.Text[] = [];
  private finishPole!: Phaser.GameObjects.Image;
  private finishLine!: Phaser.GameObjects.Image;
  private finishText!: Phaser.GameObjects.Text;
  private startPosts: Phaser.GameObjects.Image[] = [];
  private hudG!: Phaser.GameObjects.Graphics;
  private beatG!: Phaser.GameObjects.Graphics;
  private drumIcon!: Phaser.GameObjects.Image;
  private icons: Record<Team, Phaser.GameObjects.Image> = {} as Record<Team, Phaser.GameObjects.Image>;
  private teamText: Record<Team, Phaser.GameObjects.Text> = {} as Record<Team, Phaser.GameObjects.Text>;
  private syncText: Record<Team, Phaser.GameObjects.Text> = {} as Record<Team, Phaser.GameObjects.Text>;
  private edge: Record<Team, Phaser.GameObjects.Text> = {} as Record<Team, Phaser.GameObjects.Text>;
  private clockText!: Phaser.GameObjects.Text;
  private cmdText!: Phaser.GameObjects.Text;
  private center!: Phaser.GameObjects.Text;
  private centerSub!: Phaser.GameObjects.Text;
  private photoG!: Phaser.GameObjects.Graphics;
  private photoTitle!: Phaser.GameObjects.Text;
  private scheduled = new Set<number>();
  private lastBeatLocal = -Infinity;
  private sub = '';
  private t0 = 0;
  private cmdSeen = 0;
  private cmdStarted = 0;
  private bi: Record<Team, number> = { A: -1, B: -1 };
  private fin: Record<Team, boolean> = { A: false, B: false };
  private overShown = false;
  private cheerUntil = 0;
  private crowdFrame = 0;
  private crowdAt = 0;
  private namesUntil = 0;
  private raceStartLocal = 0;
  private endTitle = '';
  private endSub = '';
  private syncFloatAt: Record<Team, number> = { A: 0, B: 0 };

  constructor() {
    super('drache');
  }

  create() {
    this.buf = new SnapBuffer();
    this.latest = null;
    this.camX = -14;
    this.boats = { A: null, B: null };
    this.tiles = [];
    this.quay = [];
    this.bank = [];
    this.buoys = [];
    this.markers = [];
    this.startPosts = [];
    this.scheduled = new Set();
    this.lastBeatLocal = -Infinity;
    this.sub = '';
    this.t0 = 0;
    this.cmdSeen = 0;
    this.cmdStarted = 0;
    this.bi = { A: -1, B: -1 };
    this.fin = { A: false, B: false };
    this.overShown = false;
    this.cheerUntil = 0;
    this.crowdFrame = 0;
    this.crowdAt = 0;
    this.namesUntil = 0;
    this.raceStartLocal = 0;
    this.endTitle = '';
    this.endSub = '';
    this.syncFloatAt = { A: 0, B: 0 };
    this.juice = new Juice(this, { depth: 1500 });

    // ---- Kulisse (Parallax-Ebenen)
    this.add.image(0, 0, ensureTex(this, 'dr_sky', drSky)).setOrigin(0, 0).setDepth(-100);
    this.tile('dr_city', drCity, 0, DR_SKY_H - 74 + 4, 74, 0.06, -90);
    this.add.image(0, DR_WATER_TOP, ensureTex(this, 'dr_water', drWater)).setOrigin(0, 0).setDepth(-80);
    const refl = this.tile('dr_reflect', drReflect, 0, DR_WATER_TOP + 2, 44, 0.25, -75);
    refl.setAlpha(0.8);
    this.tweens.add({ targets: refl, alpha: 0.45, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    this.tile('dr_ripples', drRipples, 0, DR_WATER_TOP, 270 - DR_WATER_TOP, 1, -70);
    for (const f of [0, 1] as const) {
      const q = this.tile(`dr_quay${f}`, () => drQuay(f), 0, DR_WATER_TOP - DR_QUAY_H + 4, DR_QUAY_H, 0.25, -85);
      q.setVisible(f === 0);
      this.quay.push(q);
      const b = this.tile(`dr_bank${f}`, () => drNearBank(f), 0, 270 - DR_BANK_H, DR_BANK_H, 1.35, 900);
      b.setVisible(f === 0);
      this.bank.push(b);
    }

    // ---- Strecke: Lampion-Bojen, Meter-Schilder, Start, Ziel
    BUOY_Y.forEach((y, li) => {
      const row: Phaser.GameObjects.Image[] = [];
      for (let k = 0; k < 11; k++) row.push(this.add.image(0, y, ensureTex(this, `dr_buoy${k % LANTERNS.length}`, () => drBuoy(LANTERNS[k % LANTERNS.length]))).setOrigin(0.5, 0.8).setDepth(li ? 400 : 250));
      this.buoys.push(row);
    });
    for (let k = 0; k < 3; k++) this.markers.push(txt(this, 0, BUOY_Y[1] - 18, '', { color: '#d8d0f0' }).setDepth(401).setScale(0.75));
    this.finishLine = this.add.image(0, 138, ensureTex(this, 'dr_finline', drFinishLine)).setOrigin(0.5, 0).setDepth(280).setAlpha(0.85);
    this.finishPole = this.add.image(0, 146, ensureTex(this, 'dr_finpole', drFinishPole)).setOrigin(3 / 30, 1).setDepth(260);
    this.finishText = txt(this, 0, 146 - 80 - 12, 'ZIEL', { color: GOLD }).setDepth(261);
    for (const y of BUOY_Y) this.startPosts.push(this.add.image(0, y + 4, ensureTex(this, 'dr_start', drStartPost)).setOrigin(0.5, 1).setDepth(y > 160 ? 401 : 251));

    // ---- HUD
    this.add.rectangle(0, 0, 480, 30, 0x120d22, 0.72).setOrigin(0, 0).setDepth(1000);
    this.add.rectangle(0, 30, 480, 1, 0xffd25e, 0.5).setOrigin(0, 0).setDepth(1000);
    this.hudG = this.add.graphics().setDepth(1001);
    this.beatG = this.add.graphics().setDepth(1001);
    this.drumIcon = this.add.image(BEAT_X0 - 10, 44, ensureTex(this, 'dr_drum', drDrum)).setDepth(1002);
    for (const t of TEAMS) {
      const left = t === 'A';
      this.teamText[t] = txt(this, left ? 6 : 474, 4, '', { color: TEAM_INFO[t].color, origin: [left ? 0 : 1, 0] }).setDepth(1002);
      this.syncText[t] = txt(this, left ? 6 : 474, 17, 'SYNC', { color: '#bfb4d8', origin: [left ? 0 : 1, 0] }).setDepth(1002).setScale(0.75);
      this.icons[t] = this.add.image(0, t === 'A' ? 8 : 15, ensureTex(this, `dr_icon${t}`, () => drBoatIcon(t))).setDepth(1003);
      this.edge[t] = txt(this, 6, LANE_Y[t] - 30, '', { color: TEAM_INFO[t].color, origin: [0, 0.5] }).setDepth(1004);
    }
    this.clockText = txt(this, 240, 19, '', { color: '#fff4d6' }).setDepth(1002).setScale(0.85);
    this.cmdText = txt(this, 240, 56, '', { color: '#f0973a' }).setDepth(1002);
    this.center = txt(this, 240, 70, '', { size: 24, color: GOLD }).setDepth(1400);
    this.centerSub = txt(this, 240, 100, '', { size: 8, wrap: 360 }).setDepth(1400);
    backPlate(this, [this.center, this.centerSub], 1399, 8);
    this.photoG = this.add.graphics().setDepth(1300);
    this.photoTitle = txt(this, 102, 118, '', { color: '#1a1424', shadow: false }).setDepth(1301).setScale(0.8);

    const fn = (s: GameState) => this.onState(s);
    bus.on('state', fn);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      bus.off('state', fn);
      duckMusic(false);
    });
    const s = getState();
    if (s) this.onState(s);
  }

  private tile(key: string, make: () => import('../art/pix').Pix, x: number, y: number, h: number, f: number, depth: number) {
    const go = this.add.tileSprite(x, y, 480, h, ensureTex(this, key, make)).setOrigin(0, 0).setDepth(depth);
    this.tiles.push({ go, f });
    return go;
  }

  /** Bildschirm-x eines Streckenpunkts (m) */
  private sx(m: number) {
    return 240 + (m - this.camX) * PXM;
  }

  // ---------------------------------------------------------------- Zustand

  private onState(s: GameState) {
    const m = s.mini;
    if (!m || m.kind !== 'drache') return;
    const st = m.state;
    if (st.t0 !== this.t0) {
      // Neue Instanz (Aufwärmrunde → Rennen): Ton und Effekte zurücksetzen
      this.t0 = st.t0;
      this.scheduled.clear();
      this.cmdSeen = 0;
      this.cmdStarted = 0;
      this.bi = { A: -1, B: -1 };
      this.fin = { A: false, B: false };
      this.overShown = false;
      this.cheerUntil = 0;
      this.camX = -14;
      this.namesUntil = performance.now() + (st.practice ? 6000 : 999_999);
      this.photoG.clear();
      this.photoTitle.setText('');
      this.endTitle = '';
      this.endSub = '';
      this.buf = new SnapBuffer();
    }
    this.buf.push(st.t, st);
    this.latest = st;
    this.ensureBoats(st);
    this.events_(st);
  }

  /** Boote (neu) bauen, wenn sich die Besetzung ändert */
  private ensureBoats(st: DracheState) {
    for (const t of TEAMS) {
      const ids = Object.entries(st.players)
        .filter(([, p]) => p.t === t)
        .sort((a, b) => a[1].seat - b[1].seat)
        .map(([id]) => id);
      const key = ids.join(',');
      if (this.boats[t]?.key === key) continue;
      this.boats[t]?.root.destroy();
      this.boats[t]?.wake.destroy();
      this.boats[t] = this.buildBoat(t, ids, key);
    }
  }

  private buildBoat(t: Team, ids: string[], key: string): BoatView {
    const seats = Math.max(2, ids.length);
    const len = BOAT.len(seats);
    const root = this.add.container(0, LANE_Y[t]).setDepth(t === 'A' ? 300 : 500);
    const wake = this.add.graphics().setDepth(t === 'A' ? 290 : 490);
    const T = BOAT.TOP;
    root.add(this.add.image(-len + 14, T + 2, ensureTex(this, 'dr_steerer', drSteerer)).setOrigin(14 / 26, STEERER_FEET / 46));
    root.add(this.add.image(BOAT.DRUM_X, T + 3, ensureTex(this, 'dr_drumbig', drDrum)).setOrigin(0.5, 1));
    const drummer = this.add.image(BOAT.DRUMMER_X, T + 4, ensureTex(this, 'dr_drummer1', () => drDrummer(1))).setOrigin(0.5, 1);
    root.add(drummer);
    const paddlers = new Map<string, Paddler>();
    const sprites: Paddler[] = [];
    ids.forEach((id, seat) => {
      const look = playerById(id)?.look;
      const x = BOAT.SEAT0 - seat * BOAT.SEAT;
      const sprite = look ? avatarSprite(this, look, x, T + 10) : this.add.sprite(x, T + 10, '__WHITE').setVisible(false);
      root.add(sprite);
      const paddle = this.add.image(x + 4, PADDLE_Y, ensureTex(this, `dr_paddle${t}`, () => drPaddle(t))).setOrigin(0.5, 0.06).setRotation(-0.25);
      const mark = txt(this, x, -39, '', { color: GOLD }).setScale(0.75).setAlpha(0);
      const name = txt(this, x, -40, tagName(playerById(id)?.name ?? ''), { color: '#fff4d6' }).setScale(0.6);
      const pd: Paddler = { id, seat, sprite, paddle, mark, name, n: -1, strokeAt: -Infinity, x };
      sprites.push(pd);
      paddlers.set(id, pd);
    });
    root.add(this.add.image(-len - 1, T - 2, ensureTex(this, `dr_hull${t}${seats}`, () => drHull(t, seats))).setOrigin(0, 0));
    root.add(this.add.image(-len + 4, T + 3, ensureTex(this, `dr_tail${t}`, () => drTail(t))).setOrigin(1, 1));
    for (const pd of sprites) root.add(pd.paddle);
    root.add(this.add.image(-8, T + 3, ensureTex(this, `dr_head${t}`, () => drHead(t))).setOrigin(0, 1));
    // Wasser schwappt über die Unterkante des Rumpfs
    root.add(this.add.rectangle(-len - 4, 0, len + 24, 4, 0x2a2650, 0.6).setOrigin(0, 0));
    // Namen abwechselnd hoch/tief, damit sie sich bei 6 Paddlern nicht überlappen
    for (const pd of sprites) {
      pd.name.setY(pd.seat % 2 ? -37 : -46);
      root.add(pd.name);
      root.add(pd.mark);
    }
    return { root, key, len, paddlers, drummer, wake };
  }

  /** Ereignisse aus dem neuen Stand: Start, Kommandos, Paddelschläge, Gleichschlag, Zieleinlauf, Ende */
  private events_(st: DracheState) {
    const now = performance.now();
    if (st.sub !== this.sub) {
      const prev = this.sub;
      this.sub = st.sub;
      duckMusic(st.sub === 'race');
      if (st.sub === 'race') {
        this.raceStartLocal = toLocalPerf(st.t0);
        if (prev === 'countdown') {
          this.juice.banner('LOS!', '🥁 im Takt paddeln!', 900);
          this.namesUntil = now + 2500;
        }
      }
      if (st.sub === 'over') this.showEnd(st);
    }
    // Paddelschläge → Animation + Bewertung über dem Kopf
    for (const t of TEAMS) {
      const bv = this.boats[t];
      if (!bv) continue;
      for (const [id, pd] of bv.paddlers) {
        const p = st.players[id];
        if (!p) continue;
        if (pd.n >= 0 && p.n > pd.n) {
          pd.strokeAt = now;
          const mark = p.g === 'perfekt' ? '★' : p.g === 'gut' ? '✓' : p.g === 'hektisch' || p.g === 'psst' || p.g === 'daneben' ? '✗' : '';
          if (mark) {
            pd.mark.setText(mark).setColor(p.g === 'perfekt' ? GOLD : p.g === 'gut' ? '#9ad65a' : '#ff8a7a').setAlpha(1).setY(-39);
            this.tweens.add({ targets: pd.mark, y: -45, alpha: 0, delay: 250, duration: 450 });
          }
        }
        pd.n = p.n;
        pd.sprite.setAlpha(p.off ? 0.45 : 1);
      }
      // Gleichschlag: ein ganzer Takt im Team synchron
      const b = st.boats[t];
      if (b.bi !== this.bi[t]) {
        if (this.bi[t] >= 0 && b.bs >= 80 && b.n > 1 && st.sub === 'race' && b.fin === null) {
          const bx = this.sx(this.shownX(t));
          for (const pd of bv.paddlers.values()) this.juice.burst(bx + pd.x - 4, LANE_Y[t] + 2, 'splash', 3);
          // Schriftzug höchstens alle 2,5 s pro Boot (sonst stapeln sich die Texte)
          if (now - this.syncFloatAt[t] > 2500) {
            this.syncFloatAt[t] = now;
            const x = Phaser.Math.Clamp(bx - bv.len / 2, 70, 410);
            this.juice.float(x, LANE_Y[t] - 48, 'GLEICHSCHLAG!', GOLD);
            sfx('splash', { vol: 0.35, x });
          }
        }
        this.bi[t] = b.bi;
      }
      // Zieleinlauf
      if (b.fin !== null && !this.fin[t]) {
        this.fin[t] = true;
        const first = !TEAMS.some((o) => o !== t && this.fin[o] && st.boats[o].fin !== null && st.boats[o].fin! <= b.fin!);
        if (first && st.len) {
          this.juice.banner(`${TEAM_INFO[t].short.toUpperCase()} IM ZIEL!`, `${TEAM_INFO[t].name} nach ${drClock(b.fin)}`, 1400);
          this.juice.flash(0xffffff, 160, 0.6);
          sfx('fanfare');
          sfx('cheer', { vol: 0.8 });
          this.fireworks(5);
          this.cheerUntil = now + 8000;
        } else sfx('cheer', { vol: 0.5 });
      }
    }
    // Kommandos: Ansage beim Erscheinen, Banner + Stimme beim ersten Schlag
    const c = st.cmd;
    if (c && c.seq !== this.cmdSeen) {
      this.cmdSeen = c.seq;
      if (c.k === 'end') this.cheerUntil = now + 999_999;
    }
  }

  /** Ende: Titel oben (eigene Texte, bleiben stehen), darunter das Zielfoto im Rahmen – Bug-Positionen beim ersten Zieleinlauf */
  private showEnd(st: DracheState) {
    if (this.overShown) return;
    this.overShown = true;
    const w = st.winner;
    const timeUp = st.boats.A.fin === null && st.boats.B.fin === null;
    let title = '';
    let sub = '';
    if (w === 'draw') {
      title = 'TOTES RENNEN!';
      sub = 'Beide Boote gleichauf';
    } else if (w) {
      const l: Team = w === 'A' ? 'B' : 'A';
      title = timeUp ? 'ZEIT UM!' : `${TEAM_INFO[w].short.toUpperCase()} GEWINNT!`;
      const ph = st.photo;
      const gap = ph ? Math.abs(ph.A - ph.B) : Math.abs(st.boats.A.x - st.boats.B.x);
      const m = gap < 10 ? gap.toFixed(1).replace('.', ',') : String(Math.round(gap));
      sub = timeUp
        ? `⏱ ${TEAM_INFO[w].name} ${m} m vor ${TEAM_INFO[l].short}`
        : ph && ph.ms >= 0
          ? `📸 ${TEAM_INFO[w].name} vorn · ${drSeconds(ph.ms)}`
          : `🏁 ${TEAM_INFO[w].name} · ${m} m vor ${TEAM_INFO[l].short}`;
    }
    this.endTitle = title;
    this.endSub = sub;
    if (st.photo) {
      // Kamera-Blitz, dann das Zielfoto mit weißem Rahmen und Beschriftung
      this.juice.flash(0xffffff, 260);
      sfx('pop', { vol: 0.8 });
      const g = this.photoG;
      g.clear();
      g.fillStyle(0x6a4a2a, 0.16).fillRect(56, 116, 368, 140);
      g.lineStyle(4, 0xfdf7ea, 1).strokeRect(56, 116, 368, 140);
      g.lineStyle(1, 0x1a1424, 1).strokeRect(59, 119, 362, 134);
      g.fillStyle(0xfdf7ea, 1).fillRect(56, 116, 92, 12);
      const close = st.photo.ms >= 0 && st.photo.ms <= DRACHE.PHOTO_MS;
      this.photoTitle.setText(close || w === 'draw' ? 'FOTOFINISH' : 'ZIELFOTO');
    }
    if (w === 'draw') say('Totes Rennen!');
    else if (w) {
      say(`${TEAM_INFO[w].name} gewinnt!`);
      const bv = this.boats[w];
      if (bv) for (const pd of bv.paddlers.values()) playAvatar(pd.sprite, 'cheer');
      this.juice.burst(240, 40, 'confetti', 50);
      if (timeUp) sfx('whistle');
      this.fireworks(4);
    }
    this.cheerUntil = performance.now() + 999_999;
  }

  private fireworks(n: number) {
    for (let k = 0; k < n; k++) {
      this.time.delayedCall(k * 420 + Math.random() * 200, () => {
        const x = 50 + Math.random() * 380;
        const y = 36 + Math.random() * 50;
        this.juice.burst(x, y, 'spark', 26);
        this.juice.burst(x, y, 'fire', 8);
        sfx('boom', { vol: 0.25, x, pitch: 1.4 });
      });
    }
  }

  /** Angezeigte Bug-Position (interpoliert; am Ende das Fotofinish-Bild) */
  private shownX(t: Team): number {
    const st = this.latest;
    if (!st) return 0;
    if (st.sub === 'over' && st.photo) return st.photo[t];
    const s = this.buf.sample();
    if (!s) return st.boats[t].x;
    return lerp(s.a.boats[t].x, s.b.boats[t].x, Math.min(1.2, s.f));
  }

  // ---------------------------------------------------------------- Bild

  update(_time: number, delta: number) {
    const st = this.latest;
    if (!st) return;
    const now = performance.now();
    const dt = Math.min(0.1, delta / 1000);
    const xs = { A: this.shownX('A'), B: this.shownX('B') };

    // ---- Kamera: beide Bugs im Bild, sonst der Führende; am Ende die Ziellinie
    const lead = Math.max(xs.A, xs.B);
    let target = (xs.A + xs.B) / 2 - 7;
    target = Math.max(target, lead - 160 / PXM);
    if (st.sub === 'over' && st.photo && st.len) target = st.len - 12;
    if (st.sub === 'countdown') target = -14;
    this.camX += (target - this.camX) * Math.min(1, dt * 2.5);
    for (const { go, f } of this.tiles) go.tilePositionX = this.camX * PXM * f;

    // ---- Zuschauer jubeln (Endspurt, Zieleinlauf)
    if (now < this.cheerUntil && now - this.crowdAt > 280) {
      this.crowdAt = now;
      this.crowdFrame = 1 - this.crowdFrame;
    } else if (now >= this.cheerUntil) this.crowdFrame = 0;
    this.quay.forEach((q, i) => q.setVisible(i === this.crowdFrame));
    this.bank.forEach((q, i) => q.setVisible(i === this.crowdFrame));

    // ---- Strecke
    const m0 = this.camX - 240 / PXM;
    BUOY_Y.forEach((_, li) => {
      const row = this.buoys[li];
      const first = Math.floor(m0 / BUOY_EVERY) * BUOY_EVERY;
      row.forEach((img, k) => {
        const m = first + k * BUOY_EVERY;
        const x = this.sx(m);
        img.setVisible(x > -8 && x < 488 && m >= -20 && (!st.len || m <= st.len + 40));
        img.setPosition(x, BUOY_Y[li] + Math.sin(now / 500 + m * 0.7) * 1);
      });
    });
    const firstMark = Math.ceil(m0 / 50) * 50;
    this.markers.forEach((t, k) => {
      const m = firstMark + k * 50;
      const ok = m > 0 && (!st.len || m < st.len);
      t.setVisible(ok).setText(`${m} m`).setX(this.sx(m));
    });
    const fx = this.sx(st.len);
    const showFin = !!st.len && fx > -20 && fx < 500;
    this.finishLine.setVisible(showFin).setX(fx);
    this.finishPole.setVisible(showFin).setX(fx);
    this.finishText.setVisible(showFin).setX(fx + 13);
    for (const p of this.startPosts) p.setX(this.sx(0)).setVisible(this.sx(0) > -10 && this.sx(0) < 490);

    // ---- Boote
    const beat = this.beatInfo(st, now);
    for (const t of TEAMS) {
      const bv = this.boats[t];
      if (!bv) continue;
      const bx = this.sx(xs[t]);
      const bob = Math.sin(now / 420 + (t === 'A' ? 0 : 1.7)) * 0.8;
      bv.root.setPosition(Math.round(bx), Math.round(LANE_Y[t] + bob));
      // Trommler: Schlag / ausholen / RUHE
      const pose = beat.rest ? 2 : now - beat.last < 120 ? 0 : 1;
      bv.drummer.setTexture(ensureTex(this, `dr_drummer${pose}`, () => drDrummer(pose as 0 | 1 | 2)));
      // Paddler
      const showNames = now < this.namesUntil || !!st.practice;
      for (const pd of bv.paddlers.values()) {
        const f = (now - pd.strokeAt) / STROKE_MS;
        let rot = -0.25;
        let lift = 0;
        let lean = 0;
        if (f >= 0 && f < 1) {
          if (f < 0.42) {
            const e = Phaser.Math.Easing.Sine.InOut(f / 0.42);
            rot = lerp(-0.75, 0.6, e);
            lean = lerp(0.14, -0.08, e);
          } else {
            const e = (f - 0.42) / 0.58;
            rot = lerp(0.6, -0.25, Phaser.Math.Easing.Sine.InOut(e));
            lift = -Math.sin(e * Math.PI) * 5;
            lean = lerp(-0.08, 0, e);
          }
        }
        pd.paddle.setRotation(rot).setY(PADDLE_Y + lift);
        pd.sprite.setRotation(lean);
        pd.name.setVisible(showNames);
      }
      // Bugwelle und Kielwasser
      const v = st.boats[t].v;
      const g = bv.wake;
      g.clear();
      if (v > 0.3) {
        const y = LANE_Y[t] + bob + 1;
        const k = Math.min(1, v / 7);
        g.fillStyle(0xeaf8ff, 0.75);
        for (let i = 0; i < 6; i++) g.fillRect(bx + 16 - i * 3, y - 2 + (i % 2), 3, 1);
        g.fillStyle(0xeaf8ff, 0.45 * k);
        const tail = bx - bv.len;
        const L = 30 + v * 10;
        for (let i = 0; i < L; i += 4) {
          const a = 1 - i / L;
          g.fillStyle(0xcfe6ff, 0.5 * a * k);
          g.fillRect(tail - i, y + 1 + Math.round(i / 14), 3, 1);
          g.fillRect(tail - i - 2, y - 1 - Math.round(i / 22), 2, 1);
        }
      }
      // Boot außerhalb des Bilds: Randmarke mit Abstand
      const other = t === 'A' ? 'B' : 'A';
      const behind = xs[other] - xs[t];
      this.edge[t].setVisible(bx < 40 && st.sub !== 'countdown').setText(`◀ ${TEAM_INFO[t].short.toUpperCase()} −${Math.round(behind)} m`);
    }

    // ---- Trommel-Ton genau zum Schlag planen
    for (const b of st.beats) {
      if (this.scheduled.has(b.i) || b.k === 'r') continue;
      const local = toLocalPerf(b.at);
      const ms = local - now;
      if (ms > 260) continue;
      this.scheduled.add(b.i);
      if (ms < -60 || st.sub === 'over') continue;
      sfx('taiko', { delay: Math.max(0, ms / 1000), pitch: b.k === 'f' ? 1.12 : 1, vol: 0.95 });
    }

    this.drawHud(st, xs, now, beat);
  }

  /** Letzter Trommelschlag (lokale Zeit) und ob gerade RUHE ist */
  private beatInfo(st: DracheState, now: number) {
    let last = -Infinity;
    let cur: DracheBeat | null = null;
    for (const b of st.beats) {
      const local = toLocalPerf(b.at);
      if (local <= now) {
        cur = b;
        if (b.k !== 'r') last = local;
      }
    }
    const next = st.beats.find((b) => toLocalPerf(b.at) > now);
    const rest = st.sub === 'race' && (cur?.k === 'r' || (next?.k === 'r' && !!cur && toLocalPerf(next.at) - now < 300));
    if (last > this.lastBeatLocal) this.lastBeatLocal = last;
    return { last: this.lastBeatLocal, rest, cur };
  }

  private drawHud(st: DracheState, xs: Record<Team, number>, now: number, beat: { last: number; rest: boolean; cur: DracheBeat | null }) {
    const g = this.hudG;
    g.clear();
    // Sync-Balken je Team (links Gelb, rechts Blau)
    for (const t of TEAMS) {
      const left = t === 'A';
      const b = st.boats[t];
      const dist = st.len ? `${Math.min(st.len, Math.round(xs[t]))} m` : `${Math.round(xs[t])} m`;
      this.teamText[t].setText(left ? `${TEAM_INFO[t].short.toUpperCase()} ${dist}` : `${dist} ${TEAM_INFO[t].short.toUpperCase()}`);
      const bw = 80;
      const x0 = left ? 34 : 446 - bw;
      g.fillStyle(0x2a2244, 1).fillRect(x0, 18, bw, 6);
      const fw = Math.round((bw * Phaser.Math.Clamp(b.sync, 0, 100)) / 100);
      g.fillStyle(TEAM_INFO[t].colorNum, 1).fillRect(left ? x0 : x0 + bw - fw, 18, fw, 6);
      if (b.sync >= 80) g.fillStyle(0xffffff, 0.35 + 0.25 * Math.sin(now / 120)).fillRect(left ? x0 : x0 + bw - fw, 18, fw, 2);
      g.lineStyle(1, 0x6a5a8a, 1).strokeRect(x0 - 0.5, 17.5, bw + 1, 7);
      this.syncText[t].setX(left ? 6 : 474);
    }
    // Fortschritt + Uhr
    const tx0 = 170;
    const tx1 = 310;
    if (st.len) {
      g.fillStyle(0x3a2f5a, 1).fillRect(tx0, 11, tx1 - tx0, 2);
      g.fillStyle(0xffd25e, 1).fillRect(tx1, 4, 2, 11);
      for (let k = 1; k < 4; k++) g.fillStyle(0x6a5a8a, 1).fillRect(tx0 + ((tx1 - tx0) * k) / 4, 10, 1, 4);
      for (const t of TEAMS) this.icons[t].setVisible(true).setPosition(tx0 + (tx1 - tx0) * Phaser.Math.Clamp(xs[t] / st.len, 0, 1), t === 'A' ? 8 : 15);
    } else for (const t of TEAMS) this.icons[t].setVisible(false);
    const el = st.sub === 'race' ? Math.max(0, now - this.raceStartLocal) : st.sub === 'over' ? Math.min(st.limit, Math.max(...TEAMS.map((t) => st.boats[t].fin ?? 0)) || st.limit) : 0;
    const left = st.limit ? st.limit - el : 0;
    this.clockText
      .setText(st.practice ? 'ÜBUNG' : left <= 15_000 && st.sub === 'race' ? `noch ${drClock(left)}` : drClock(el))
      .setColor(left <= 15_000 && st.sub === 'race' && !st.practice ? '#ff8a7a' : '#fff4d6');

    // Takt-Leiste: kommende Schläge laufen auf die Trefferlinie zu (am Ende weg – dort steht das Ergebnis)
    const bg = this.beatG;
    bg.clear();
    this.drumIcon.setVisible(st.sub !== 'over');
    if (st.sub === 'over') {
      this.cmdText.setText('');
      return this.updateCenter(st, now);
    }
    bg.fillStyle(0x120d22, 0.72).fillRoundedRect(BEAT_X0 - 22, 35, BEAT_X1 - BEAT_X0 + 30, 18, 4);
    bg.fillStyle(0xffd25e, 0.9).fillRect(BEAT_HIT - 1, 37, 2, 14);
    const since = now - beat.last;
    for (const b of st.beats) {
      const x = BEAT_HIT + (toLocalPerf(b.at) - now) * BEAT_PX;
      if (x < BEAT_X0 - 4 || x > BEAT_X1) continue;
      const fade = x < BEAT_HIT ? Math.max(0, 1 - (BEAT_HIT - x) / 22) : 1;
      if (b.k === 'r') bg.lineStyle(1, 0x7fd4ff, 0.9 * fade).strokeCircle(x, 44, 4);
      else bg.fillStyle(b.k === 'f' ? 0xf0973a : 0xffd25e, fade).fillCircle(x, 44, b.k === 'f' ? 3.5 : 4);
    }
    if (since < 140) bg.lineStyle(2, 0xffffff, 1 - since / 140).strokeCircle(BEAT_HIT, 44, 6 + since / 18);
    this.drumIcon.setScale(1 + 0.35 * Math.max(0, 1 - since / 160)).setAlpha(beat.rest ? 0.45 : 1);

    // Kommando-Zeile + Banner beim ersten Schlag des Kommandos
    const c = st.cmd;
    let cmd = '';
    let col = '#f0973a';
    if (c && st.sub === 'race') {
      const from = st.beats.find((b) => b.i === c.from);
      const startsIn = from ? toLocalPerf(from.at) - now : -1;
      const cur = beat.cur?.i ?? -1;
      const active = cur >= c.from && (c.to < 0 || cur <= c.to);
      if (startsIn > 0) {
        cmd = `GLEICH: ${DRACHE_CMD_TEXT[c.k]}`;
        if (Math.floor(now / 250) % 2) cmd = '';
      } else if (active) {
        cmd = c.k === 'ruhe' ? `RUHE – NICHT PADDELN! ${Math.max(1, c.to - cur + 1)}` : DRACHE_CMD_TEXT[c.k];
        if (this.cmdStarted !== c.seq) {
          this.cmdStarted = c.seq;
          if (c.k === 'ruhe') {
            // Kommandos ruft der Sprecher – die Unterzeile nur als Symbol + Stichwort
            this.juice.banner('RUHE!', '✋ Paddel hoch – paddeln bremst', 1200);
            say('Ruhe!', { interrupt: true, rate: 1.2 });
          } else if (c.k === 'spurt') {
            this.juice.banner('SPURT!', '⚡ schneller paddeln', 1000);
            say('Spurt!', { interrupt: true, rate: 1.2 });
          } else {
            this.juice.banner('ENDSPURT!', '🏁 alles geben!', 1200);
            say('Endspurt!', { interrupt: true, rate: 1.2 });
          }
        }
      } else if (c.k === 'ruhe' && cur === c.to + 1 && this.cmdStarted === c.seq) {
        this.cmdStarted = -c.seq;
        this.juice.float(240, 62, 'UND LOS!', GOLD);
      }
      col = c.k === 'ruhe' ? '#7fd4ff' : c.k === 'end' ? '#ff6a5a' : '#f0973a';
    }
    this.cmdText.setText(cmd).setColor(col);
    this.updateCenter(st, now);
  }

  private updateCenter(st: DracheState, now: number) {
    // Mitte: Countdown bzw. Ergebnis
    if (st.sub === 'countdown') {
      const sec = Math.max(1, Math.ceil((this.raceStartLocalFor(st) - now) / 1000));
      this.center.setText(String(sec)).setY(70);
      this.centerSub.setText('🚣 bereit · los beim ersten 🥁').setY(100);
    } else if (st.sub === 'over') {
      this.center.setText(this.endTitle).setY(48);
      this.centerSub.setText(this.endSub).setY(80);
    } else {
      this.center.setText('');
      this.centerSub.setText('');
    }
  }

  private raceStartLocalFor(st: DracheState) {
    return toLocalPerf(st.t0);
  }
}
