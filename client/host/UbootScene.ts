import Phaser from 'phaser';
import type { GameState } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { UBOOT, type UbootFx, type UbootMap, type UbootState, ubootMap } from '../../shared/uboot';
import { paintUbootReefs, paintUbootSea, ubootHull, ubootWaveTile } from '../art/uboot';
import { bus, getState, playerById } from './store';
import { pcol } from './playerColor';
import { ensurePortrait } from './textures';
import { Countdown, backPlate, background, ensureTex, ink, nameTag, panel, txt } from './ui';
import { Juice } from './juice';
import { SnapBuffer, lerp } from './interp';
import { sfx } from './sfx';
import { say, spokenName } from './speech';
import { cloudShadows, daylight, gulls } from './ambient';

/** Bildbereich für die Karte (unter dem HUD) */
const AREA = { x: 10, y: 40, w: 460, h: 224 };

interface Surfaced {
  c: Phaser.GameObjects.Container;
  /** Namensschild (eigene Ebene über allen Booten; Mitte/Oberkante merken, damit sich Schilder nicht überdecken) */
  label: Phaser.GameObjects.Container;
  tag: { x: number; y: number };
  smoke?: Phaser.Time.TimerEvent;
}

/**
 * U-Boot-Jagd auf dem TV: nur die Meeresoberfläche von oben – die Boote selbst sind geheim. Zu sehen sind Riffe,
 * Wellenringe an ungefähren Stellen über schnellen Booten, der deutliche Ring eines Pings, schwache Blasen von
 * Abschüssen und Torpedos, Explosionen als Wasserfontäne und versenkte Boote, die kaputt auftauchen (Wrack in
 * Spielerfarbe mit Rauch und Namen). Am Ende tauchen auch die Überlebenden auf.
 */
export class UbootScene extends Phaser.Scene {
  private latest: UbootState | null = null;
  private buf = new SnapBuffer<UbootState>();
  private juice!: Juice;
  private mapKey = '';
  private map: UbootMap | null = null;
  private s = 1;
  private ox = 0;
  private oy = 0;
  private reefs: Phaser.GameObjects.GameObject[] = [];
  private waves: Phaser.GameObjects.TileSprite[] = [];
  private hud!: Phaser.GameObjects.Container;
  private banner!: Phaser.GameObjects.Text;
  private sub!: Phaser.GameObjects.Text;
  private hudKey = '';
  private phaseKey = '';
  private clock = new Countdown();
  private fxSeen = 0;
  private primed = false;
  private wrecks = new Map<string, Surfaced>();
  private reveals = new Map<string, Surfaced>();
  private bubbleAt = new Map<number, number>();
  private finalShown = false;
  private buoysSeen = 0;
  private overShown = false;

  constructor() {
    super('uboot');
  }

  create() {
    this.latest = null;
    this.buf = new SnapBuffer();
    this.juice = new Juice(this, { depth: 1650, clock: this.buf });
    this.mapKey = '';
    this.map = null;
    this.reefs = [];
    this.hudKey = '';
    this.phaseKey = '';
    this.fxSeen = 0;
    this.primed = false;
    this.wrecks.clear();
    this.reveals.clear();
    this.bubbleAt.clear();
    this.finalShown = false;
    this.buoysSeen = 0;
    this.overShown = false;

    background(this, 'uboot', WORLD.W, WORLD.H, (p) => paintUbootSea(p, WORLD.W, WORLD.H));
    // Zwei Wellen-Ebenen, die gegeneinander treiben (Dünung)
    this.waves = [
      this.add.tileSprite(0, 0, WORLD.W, WORLD.H, ensureTex(this, 'ub_wave1', () => ubootWaveTile(11, '#4f93c2'))).setOrigin(0, 0).setAlpha(0.45).setDepth(-800),
      this.add.tileSprite(0, 0, WORLD.W, WORLD.H, ensureTex(this, 'ub_wave2', () => ubootWaveTile(23, '#9fd2ee'))).setOrigin(0, 0).setAlpha(0.22).setDepth(-790),
    ];
    // Glitzern auf den Wellen
    for (let i = 0; i < 18; i++) {
      const x = 10 + ((i * 89) % 460);
      const y = 44 + ((i * 47) % 220);
      const w = this.add.rectangle(x, y, 4 + (i % 3) * 2, 1, 0xeaf8ff, 0.6).setDepth(-700);
      this.tweens.add({ targets: w, x: x + 5, alpha: 0.05, duration: 1500 + (i % 4) * 350, yoyo: true, repeat: -1, ease: 'Sine.inOut', delay: i * 140 });
    }
    gulls(this, { n: 2, y: [50, 240], depth: 1640 });
    cloudShadows(this, { n: 3, y: [50, 250], depth: -690, alpha: 0.08 });
    daylight(this, { depth: -950, strength: 0.6 });

    this.hud = this.add.container(0, 0).setDepth(2000);
    this.banner = txt(this, WORLD.W / 2, 112, '', { size: 16, color: '#ffd25e' }).setDepth(2001);
    this.sub = txt(this, WORLD.W / 2, 136, '', { size: 8 }).setDepth(2001);
    backPlate(this, [this.banner, this.sub], 2000);

    const fn = (s: GameState) => this.onState(s);
    bus.on('state', fn);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', fn));
    const s = getState();
    if (s) this.onState(s);
  }

  private X = (x: number) => this.ox + x * this.s;
  private Y = (y: number) => this.oy + y * this.s;

  update(_t: number, delta: number) {
    this.waves[0].tilePositionX += delta * 0.006;
    this.waves[0].tilePositionY += delta * 0.002;
    this.waves[1].tilePositionX -= delta * 0.004;
    this.waves[1].tilePositionY += delta * 0.003;
    const st = this.latest;
    if (!st) return;
    if (st.sub === 'countdown') this.banner.setText(String(Math.max(1, this.clock.seconds)));
    // Torpedos: nur eine schwache Blasenspur
    const s = this.buf.sample();
    if (!s) return;
    const now = this.time.now;
    for (const t of s.b.torps) {
      const a = s.a.torps.find((x) => x.id === t.id) ?? t;
      const x = this.X(lerp(a.x, t.x, Math.min(1, s.f)));
      const y = this.Y(lerp(a.y, t.y, Math.min(1, s.f)));
      if (now - (this.bubbleAt.get(t.id) ?? 0) < 70) continue;
      this.bubbleAt.set(t.id, now);
      const b = this.add.circle(x + Phaser.Math.Between(-1, 1), y + Phaser.Math.Between(-1, 1), Phaser.Math.FloatBetween(0.8, 1.6), 0xeaf8ff, 0.35).setDepth(40);
      this.tweens.add({ targets: b, alpha: 0, scale: 1.8, duration: 1500, onComplete: () => b.destroy() });
    }
    if (this.bubbleAt.size > 40) for (const id of [...this.bubbleAt.keys()]) if (!s.b.torps.some((t) => t.id === id)) this.bubbleAt.delete(id);
  }

  // ---------------------------------------------------------------- Zustand

  private onState(gs: GameState) {
    if (gs.mini?.kind !== 'uboot') return;
    const st = gs.mini.state;
    this.latest = st;
    this.buf.push(st.t, st);
    const key = `${st.seed}:${st.n}`;
    if (key !== this.mapKey) {
      this.mapKey = key;
      this.setupMap(ubootMap(st.seed, st.n));
    }
    const pk = `${st.sub}`;
    if (pk !== this.phaseKey) {
      this.phaseKey = pk;
      this.clock.set(st.endsIn);
      this.onPhase(st);
    }

    // Neue Oberflächen-Ereignisse (beim ersten Stand nach dem Laden nichts nachholen)
    const newest = st.fx.length ? st.fx[st.fx.length - 1].seq : this.fxSeen;
    if (!this.primed || newest < this.fxSeen) this.fxSeen = newest;
    for (const f of st.fx) {
      if (f.seq <= this.fxSeen) continue;
      this.fxSeen = f.seq;
      this.buf.after(st.t, () => this.playFx(f));
    }

    // Wracks: auftauchen bzw. (Aufwärmrunde: wieder abgetaucht) verschwinden
    for (const w of st.wrecks) if (!this.wrecks.has(w.id)) this.surfaceWreck(w, this.primed);
    for (const [id, w] of this.wrecks) {
      if (st.wrecks.some((x) => x.id === id)) continue;
      w.smoke?.remove();
      this.tweens.add({ targets: w.label, alpha: 0, duration: 300, onComplete: () => w.label.destroy() });
      this.tweens.add({ targets: w.c, alpha: 0, scale: 0.5, duration: 400, onComplete: () => w.c.destroy() });
      this.wrecks.delete(id);
    }
    for (const r of st.reveal ?? []) if (!this.reveals.has(r.id)) this.surfaceAlive(r, st.winner === r.id);

    if (st.final && !this.finalShown) {
      this.finalShown = true;
      this.flash('SUCHSCHIFF!', `Ab jetzt ortet es alle ${UBOOT.BUOY_EVERY_MS / 1000} s jedes Boot`);
      sfx('whistle', { pitch: 0.6, vol: 0.8 });
    }
    if (st.buoys > this.buoysSeen) {
      if (this.primed) this.sweep();
      this.buoysSeen = st.buoys;
    }
    this.primed = true;
    this.drawHud(st);
  }

  private setupMap(map: UbootMap) {
    this.map = map;
    this.s = Math.min(AREA.w / map.w, AREA.h / map.h);
    this.ox = Math.round(AREA.x + (AREA.w - map.w * this.s) / 2);
    this.oy = Math.round(AREA.y + (AREA.h - map.h * this.s) / 2);
    for (const r of this.reefs) r.destroy();
    this.reefs = [];
    for (const w of [...this.wrecks.values(), ...this.reveals.values()]) {
      w.smoke?.remove();
      w.c.destroy();
      w.label.destroy();
    }
    this.wrecks.clear();
    this.reveals.clear();
    const key = `ub_reef_${this.mapKey}`;
    this.reefs.push(this.add.image(0, 0, ensureTex(this, key, () => paintUbootReefs(map, this.s, this.ox, this.oy))).setOrigin(0, 0).setDepth(-600));
    // Sperrgebiet: Bojenkette am Kartenrand
    const g = this.add.graphics().setDepth(-590);
    g.lineStyle(1, 0xeaf8ff, 0.18);
    g.strokeRect(this.ox, this.oy, map.w * this.s, map.h * this.s);
    this.reefs.push(g);
    const buoy = ensureTex(this, 'ub_buoy', () => {
      const c = document.createElement('canvas');
      c.width = 5;
      c.height = 5;
      const x = c.getContext('2d')!;
      x.fillStyle = '#2d1b12';
      x.fillRect(1, 0, 3, 5);
      x.fillRect(0, 1, 5, 3);
      x.fillStyle = '#e0503f';
      x.fillRect(1, 1, 3, 3);
      x.fillStyle = '#fff4d6';
      x.fillRect(1, 2, 3, 1);
      return c;
    });
    const W = map.w * this.s;
    const H = map.h * this.s;
    const step = 46;
    const pts: [number, number][] = [];
    for (let x = 0; x <= W + 0.5; x += W / Math.round(W / step)) pts.push([x, 0], [x, H]);
    for (let y = H / Math.round(H / step); y < H - 0.5; y += H / Math.round(H / step)) pts.push([0, y], [W, y]);
    pts.forEach(([x, y], i) => {
      const b = this.add.image(this.ox + x, this.oy + y, buoy).setDepth(-580);
      this.tweens.add({ targets: b, y: b.y - 1, duration: 900 + (i % 5) * 140, yoyo: true, repeat: -1, ease: 'Sine.inOut', delay: (i * 97) % 700 });
      this.reefs.push(b);
    });
  }

  private onPhase(st: UbootState) {
    this.tweens.killTweensOf([this.banner, this.sub]);
    this.banner.setAlpha(1);
    this.sub.setAlpha(1);
    if (st.sub === 'countdown') {
      this.banner.setText('3');
      this.sub.setText('Alle tauchen ab! Hier oben seht ihr nur Wellen –\nlauscht am Handy-Sonar und versenkt die anderen.');
    } else if (st.sub === 'play') {
      this.flash('ABTAUCHEN!', 'Schnell fahren macht Wellen · PING verrät dich');
    } else if (st.sub === 'over') {
      const w = st.winner ? playerById(st.winner)?.name ?? '?' : null;
      const alive = Object.values(st.players).filter((p) => p.alive).length;
      this.banner.setText(w ? `${w} gewinnt!` : alive ? 'Zeit um!' : 'Alle versenkt!');
      this.sub.setText(alive > 1 ? (w ? 'Zeit um – mehr Rumpf und Treffer. Alle auftauchen!' : 'Zeit um – Gleichstand. Alle auftauchen!') : w ? 'Letztes Boot auf Tauchfahrt – auftauchen!' : 'Niemand ist mehr unter Wasser.');
      if (!this.overShown) {
        this.overShown = true;
        sfx(w ? 'win' : 'lose');
      }
    }
  }

  private flash(text: string, sub: string) {
    this.banner.setText(text).setAlpha(1);
    this.sub.setText(sub).setAlpha(1);
    this.tweens.add({
      targets: [this.banner, this.sub],
      alpha: 0,
      delay: 1400,
      duration: 400,
      onComplete: () => {
        this.banner.setText('').setAlpha(1);
        this.sub.setText('').setAlpha(1);
      },
    });
  }

  // ---------------------------------------------------------------- Effekte an der Oberfläche

  private ring(x: number, y: number, r0: number, r1: number, color: number, alpha: number, ms: number, width = 1, delay = 0) {
    if (delay > 0) return void this.time.delayedCall(delay, () => this.ring(x, y, r0, r1, color, alpha, ms, width));
    const c = this.add.circle(x, y, r0).setStrokeStyle(width, color, alpha).setDepth(60);
    this.tweens.add({ targets: c, radius: r1, alpha: 0, duration: ms, ease: 'Quad.out', onComplete: () => c.destroy() });
  }

  private playFx(f: UbootFx) {
    const x = this.X(f.x);
    const y = this.Y(f.y);
    const k = this.s;
    switch (f.k) {
      case 'wake': {
        // Schwingungen: aufgewühltes Wasser und zwei, drei Ringe – wo genau das Boot ist, weiß man nicht
        const big = (10 + f.s * 16) * k;
        const a = 0.55 + f.s * 0.4;
        const patch = this.add.circle(x, y, big * 0.45, 0x9fd2ee, 0.1 + f.s * 0.14).setDepth(55);
        this.tweens.add({ targets: patch, scale: 2, alpha: 0, duration: 1500, ease: 'Quad.out', onComplete: () => patch.destroy() });
        this.ring(x, y, 2, big, 0xeaf8ff, a, 1500, 1.5);
        this.ring(x, y, 2, big * 0.72, 0xeaf8ff, a * 0.85, 1400, 1.5, 200);
        this.ring(x, y, 2, big * 0.45, 0xcfeeff, a * 0.7, 1200, 1, 400);
        break;
      }
      case 'bump':
        this.ring(x, y, 1, 9 * k, 0xffe6b0, 0.6, 700);
        this.juice.burst(x, y, 'puff', 3);
        sfx('bonk', { x, vol: 0.25, pitch: 0.55 });
        break;
      case 'launch':
        // Abschuss: ein paar schwache Blasen
        for (let i = 0; i < 6; i++) {
          const b = this.add.circle(x + Phaser.Math.Between(-3, 3), y + Phaser.Math.Between(-3, 3), Phaser.Math.FloatBetween(1, 2), 0xeaf8ff, 0.45).setDepth(45);
          this.tweens.add({ targets: b, alpha: 0, scale: 2, y: b.y - 2, duration: 900 + i * 120, delay: i * 50, onComplete: () => b.destroy() });
        }
        sfx('whoosh', { x, vol: 0.3, pitch: 0.45 });
        break;
      case 'ping':
        // Deutlicher Ring: hier hat jemand gepingt
        this.ring(x, y, 3, 70 * k, 0x7df9ff, 0.95, 1100, 2);
        this.ring(x, y, 3, 50 * k, 0x7df9ff, 0.7, 1000, 1, 160);
        this.ring(x, y, 3, 32 * k, 0xc8fdff, 0.6, 900, 1, 320);
        this.juice.float(x, y - 10, 'PING!', '#7df9ff');
        sfx('select', { x, pitch: 1.7, vol: 0.7 });
        sfx('select', { x, pitch: 1.2, vol: 0.3, delay: 0.25 });
        break;
      case 'boom': {
        const hit = f.s > 0;
        this.juice.burst(x, y, 'splash', hit ? 30 : 20);
        this.juice.burst(x, y, 'foam', hit ? 16 : 10);
        this.ring(x, y, 3, 26 * k, 0xffffff, 0.9, 600, 2);
        this.ring(x, y, 3, 16 * k, 0xeaf8ff, 0.7, 800, 1, 150);
        if (hit) {
          this.juice.burst(x, y, 'fire', 8);
          this.juice.burst(x, y, 'smoke', 4);
          this.juice.float(x, y - 16, 'TREFFER!', 'dmg');
        }
        this.juice.shake(hit ? 2 : 1);
        sfx('boom', { x, vol: hit ? 1 : 0.7 });
        sfx('splash', { x, delay: 0.15 });
        break;
      }
      case 'sink':
        this.ring(x, y, 3, 30 * k, 0xeaf8ff, 0.8, 1200, 2);
        this.ring(x, y, 3, 20 * k, 0xeaf8ff, 0.6, 1100, 1, 250);
        break;
    }
  }

  /** Suchschiff ortet: ein großer Sonar-Ring fegt über das ganze Meer */
  private sweep() {
    const cx = this.X((this.map?.w ?? 460) / 2);
    const cy = this.Y((this.map?.h ?? 220) / 2);
    this.ring(cx, cy, 10, 300, 0xffd25e, 0.7, 1600, 2);
    this.ring(cx, cy, 10, 260, 0xffd25e, 0.4, 1500, 1, 200);
    this.juice.float(cx, 52, 'SUCHSCHIFF ORTET!', '#ffd25e');
    sfx('select', { pitch: 0.8, vol: 0.6 });
  }

  /** Namensschild ganz im Bild (Schild ≤ 64 px breit) */
  private tagX = (x: number) => Phaser.Math.Clamp(x, 36, WORLD.W - 36);

  /** Platz fürs Namensschild: unter dem Boot, sonst darunter/darüber, bis keins der anderen Schilder im Weg ist */
  private tagSlot(x: number, y: number) {
    x = this.tagX(x);
    const taken = [...this.wrecks.values(), ...this.reveals.values()].map((o) => o.tag);
    const free = (ty: number) => ty >= 36 && ty + 11 <= WORLD.H - 2 && !taken.some((t) => Math.abs(t.x - x) < 54 && Math.abs(t.y - ty) < 11);
    for (let k = 0; k < 8; k++) {
      for (const ty of [y + 9 + k * 11, y - 21 - k * 11]) if (free(ty)) return ty;
    }
    return y + 9;
  }

  /** Versenktes Boot taucht kaputt auf: Wrack in Spielerfarbe, Rauch, Name – bleibt liegen */
  private surfaceWreck(w: UbootState['wrecks'][number], loud: boolean) {
    const x = this.X(w.x);
    const y = this.Y(w.y);
    const color = pcol(w.id).hex;
    const name = playerById(w.id)?.name ?? '?';
    const c = this.add.container(x, y).setDepth(80);
    const hull = this.add.image(0, 0, ensureTex(this, `ub_wreck_${color}`, () => ubootHull(color, true))).setAngle(w.a);
    c.add(hull);
    // Liegen schon Wracks/Boote direkt daneben, kommt das Schild eine Zeile tiefer
    const ty = this.tagSlot(x, y);
    const label = nameTag(this, this.tagX(x), ty, name, undefined, 64).setDepth(90);
    const smoke = this.time.addEvent({ delay: 520, loop: true, callback: () => this.juice.burst(x + Phaser.Math.Between(-3, 3), y - 2, 'smoke', 1) });
    this.wrecks.set(w.id, { c, label, tag: { x: this.tagX(x), y: ty }, smoke });
    this.tweens.add({ targets: hull, angle: w.a + 3, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    if (!loud) return;
    c.setScale(0.3).setAlpha(0);
    label.setAlpha(0);
    this.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 800, ease: 'Back.out' });
    this.tweens.add({ targets: label, alpha: 1, duration: 400, delay: 400 });
    this.juice.burst(x, y, 'splash', 22);
    this.juice.burst(x, y, 'smoke', 6);
    this.juice.shake(3);
    sfx('ko', { x });
    sfx('splash', { x, vol: 0.8, delay: 0.2 });
    const killer = w.by ? playerById(w.by)?.name : null;
    this.flash('VERSENKT!', killer && w.by !== w.id ? `${name} – Treffer von ${killer}` : `${name} ist untergegangen`);
    say(killer && w.by !== w.id ? `${spokenName(name)} ist versenkt! Treffer von ${spokenName(killer)}.` : `${spokenName(name)} ist versenkt!`);
  }

  /** Ende: die Überlebenden tauchen heil auf (Sieger mit Konfetti) */
  private surfaceAlive(r: NonNullable<UbootState['reveal']>[number], winner: boolean) {
    const x = this.X(r.x);
    const y = this.Y(r.y);
    const color = pcol(r.id).hex;
    const c = this.add.container(x, y).setDepth(85).setScale(0.3).setAlpha(0);
    c.add(this.add.image(0, 0, ensureTex(this, `ub_hull_${color}`, () => ubootHull(color))).setAngle(r.a));
    const ty = this.tagSlot(x, y);
    const label = nameTag(this, this.tagX(x), ty, playerById(r.id)?.name ?? '?', undefined, 64).setDepth(90).setAlpha(0);
    this.reveals.set(r.id, { c, label, tag: { x: this.tagX(x), y: ty } });
    this.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 900, ease: 'Back.out', delay: 300 });
    this.tweens.add({ targets: label, alpha: 1, duration: 400, delay: 800 });
    this.ring(x, y, 3, 24 * this.s, 0xeaf8ff, 0.8, 1000, 2, 300);
    this.juice.burst(x, y, 'splash', 14);
    if (winner) this.time.delayedCall(700, () => this.juice.burst(x, y - 10, 'confetti', 36));
  }

  // ---------------------------------------------------------------- HUD

  private drawHud(st: UbootState) {
    const ids = Object.keys(st.players);
    const secs = st.sub === 'play' && st.endsIn > 0 ? Math.ceil(st.endsIn / 1000) : -1;
    const key = JSON.stringify([secs, st.sub, st.final, ids.map((id) => [st.players[id].alive, st.players[id].hp, st.players[id].away])]);
    if (key === this.hudKey) return;
    this.hudKey = key;
    this.hud.removeAll(true);
    this.hud.add(panel(this, 2, 1, 476, 32));
    const clock = secs >= 0 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : '--';
    const alive = ids.filter((id) => st.players[id].alive).length;
    this.hud.add(ink(this, 10, 6, clock, { origin: [0, 0], color: st.final ? '#a8342a' : undefined }));
    this.hud.add(ink(this, 10, 19, `${alive} tauchen`, { origin: [0, 0] }));
    const n = ids.length;
    const slot = Math.min(40, Math.floor(370 / Math.max(1, n)));
    const x0 = 100 + (370 - slot * n) / 2;
    ids.forEach((id, i) => {
      const pl = playerById(id);
      const p = st.players[id];
      if (!pl) return;
      const cx = x0 + i * slot + slot / 2;
      const a = p.alive ? (p.away ? 0.55 : 1) : 0.35;
      this.hud.add(this.add.rectangle(cx, 4, 18, 17, pcol(id).num).setOrigin(0.5, 0).setAlpha(a));
      this.hud.add(this.add.image(cx, 5, ensurePortrait(this, pl.look)).setOrigin(0.5, 0).setAlpha(a));
      if (!p.alive && st.sub !== 'countdown') this.hud.add(ink(this, cx, 8, 'x', { color: '#a8342a' }));
      // Rumpf-Punkte
      const hpMax = Math.max(2, p.hp);
      for (let k = 0; k < hpMax; k++) {
        this.hud.add(this.add.rectangle(cx - (hpMax - 1) * 3 + k * 6, 25, 4, 4, k < p.hp ? 0x3fd07a : 0x000000, k < p.hp ? 1 : 0.2));
      }
    });
  }
}
