import Phaser from 'phaser';
import type { GameState } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { BAND, BAND_INFO, BAND_INSTS, type BandInst, type BandPart, type BandState, bandBarMs, bandBeatMs, bandSong, bandStepMs } from '../../shared/band';
import {
  BAND_FOG, BAND_HANGING, BAND_LAMP, BAND_LAVA, BAND_NEIGHBORS, BAND_PROPS, BAND_PROP_AT, BAND_STAGE, BAND_WINDOWS, BAND_WORKLIGHTS,
  bandBulbSpots, fogPuff, glowDot, hangingBulbPix, lavaBlob, lightCone, noteGlyph, paintBandGarage, readyBadge, shutterPix,
} from '../art/band';
import { type BgLayer, Pix } from '../art/pix';
import { SongPlayer, midiHz } from '../music/player';
import { toLocalPerf } from '../timesync';
import { bus, getState, playerById } from './store';
import { avatarSprite, playAvatar } from './textures';
import { GOLD, NameTags, RED_INK, background, ensureTex, ink, panel, txt } from './ui';
import { Juice } from './juice';
import { sfx } from './sfx';
import { say } from './speech';
import { pcol } from './playerColor';
import { audioReady, audioSynth, duckMusic, getMusicVolume, onMusicChange } from './music';
import { randomLook } from '../../shared/avatar';

const S = BAND_STAGE;
const PARTS: BandPart[] = ['lead', 'bass', 'harmony', 'kick', 'snare', 'hat'];
/** Reihenfolge auf der Bühne: Rhythmusgruppe hinten, Melodie + Shaker vorne */
const STAGE_RANK: BandInst[] = ['drums', 'bass', 'chords', 'melody', 'shaker'];
/** Proberaum-Licht: Magenta, Gelb, Lila, Orange, Warmweiß */
const LIGHT_COLORS = [0xff4fae, 0xffd25e, 0xa77bff, 0xff8a3c, 0xfff1c8];
const HANG_COLORS = [0xff4fae, 0xffd25e, 0xa77bff, 0xff4fae];
const WORK_LIGHT = 0xfff0c8;

interface Member {
  id: string;
  inst: BandInst;
  x: number;
  /** Fußpunkt */
  y: number;
  sprite: Phaser.GameObjects.Sprite;
  prop: Phaser.GameObjects.Image;
  check: Phaser.GameObjects.Image;
  seq: number;
  fxAt: number;
}

interface BandAudio {
  player: SongPlayer;
  bus: GainNode;
  parts: Record<BandPart, { gain: GainNode; filter: BiquadFilterNode }>;
  seq: number;
}

/**
 * Wandelt eine performance.now()-Zeit in AudioContext-Zeit um – so, dass der Ton dann aus dem Lautsprecher
 * kommt: `getOutputTimestamp()` kennt die Ausgabe-Verzögerung des Browsers (Puffer, Bluetooth …). Was der
 * Fernseher selbst noch draufpackt (HDMI-Tonverarbeitung), kann keine Webseite messen – das fangen die
 * Handys mit ihrer Selbst-Kalibrierung auf.
 */
function perfToAudio(ctx: AudioContext, perf: number): number {
  const naive = ctx.currentTime + (perf - performance.now()) / 1000;
  try {
    const ts = ctx.getOutputTimestamp?.();
    if (ts && ts.performanceTime && ts.contextTime !== undefined) {
      const t = ts.contextTime + (perf - ts.performanceTime) / 1000;
      if (naive - t >= -0.01 && naive - t < 0.5) return t;
    }
  } catch {
    /* ältere Browser */
  }
  const lat = (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
  return naive - Math.min(0.3, Math.max(0, lat));
}

/**
 * Garagen-Band am TV: Proberaum in der Garage mit offenem Rolltor, bis zu 12 wippende Musiker, Groove der Band,
 * Stimmung bei den Freunden vorne und bei den Nachbarn draußen (wippen am Zaun mit oder lassen den Rollladen runter).
 * Lichtshow aus hängenden Glühbirnen, Lichterkette und zwei Baustrahlern – je besser der Groove, desto wilder.
 */
export class BandScene extends Phaser.Scene {
  private juice!: Juice;
  private tags!: NameTags;
  private members = new Map<string, Member>();
  private layoutKey = '';
  private latest: BandState | null = null;
  private playSeq = 0;
  private playStart = 0;
  private audio: BandAudio | null = null;
  private hud!: Phaser.GameObjects.Container;
  private hudKey = '';
  private meter!: Phaser.GameObjects.Graphics;
  private grooveText!: Phaser.GameObjects.Text;
  private bigText!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  private bulbs: { b: Phaser.GameObjects.Rectangle; g: Phaser.GameObjects.Image }[] = [];
  private hanging: { bulb: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image; cone: Phaser.GameObjects.Image; x: number; y: number; len: number; ph: number }[] = [];
  private work: { cone: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image; base: number }[] = [];
  private wash!: Phaser.GameObjects.Rectangle;
  private neighbors: { s: Phaser.GameObjects.Sprite; up: boolean; lift: number }[] = [];
  private shutters: { img: Phaser.GameObjects.Image; closed: boolean }[] = [];
  private hype = 0;
  private hangShift = 0;
  private crowd: { s: Phaser.GameObjects.Sprite; y: number; ph: number }[] = [];
  private lastBar = -1;
  private energyShown = 60;
  private lastBeat = -99;
  private finalDone = false;
  private overDone = false;
  private sub = '';
  private formKey = '';
  private offMusic: (() => void) | null = null;

  constructor() {
    super('band');
  }

  create() {
    this.members = new Map();
    this.layoutKey = '';
    this.latest = null;
    this.playSeq = 0;
    this.playStart = 0;
    this.audio = null;
    this.hudKey = '';
    this.bulbs = [];
    this.hanging = [];
    this.work = [];
    this.neighbors = [];
    this.shutters = [];
    this.hype = 0;
    this.hangShift = 0;
    this.crowd = [];
    this.lastBar = -1;
    this.energyShown = 60;
    this.lastBeat = -99;
    this.finalDone = false;
    this.overDone = false;
    this.sub = '';
    this.formKey = '';
    this.juice = new Juice(this, { depth: 3000 });
    this.tags = new NameTags(this, 1500);

    this.buildGarage();
    // Publikum: Silhouetten vorne im Bild
    for (let i = 0; i < 13; i++) {
      const x = 12 + i * 38 + (i % 2 ? 6 : -4);
      const y = WORLD.H + 26 + (i % 3) * 4;
      const s = avatarSprite(this, randomLook(), x, y).setScale(2).setTint(0x2a1d3d).setDepth(2000).setFlipX(i % 2 === 0);
      this.crowd.push({ s, y, ph: (i * 0.37) % 1 });
    }

    this.hud = this.add.container(0, 0).setDepth(2500);
    this.meter = this.add.graphics().setDepth(2501);
    this.grooveText = txt(this, 240, 17, '', { color: GOLD }).setOrigin(0.5, 0.5).setDepth(2502);
    this.bigText = txt(this, 240, 90, '', { size: 24, color: '#fff4d6' }).setDepth(2600).setOrigin(0.5, 0.5);
    this.hint = txt(this, 240, 248, '', { color: '#fff4d6' }).setDepth(2600);

    this.offMusic = onMusicChange((k) => {
      if (k === 'volume' && this.audio) this.audio.bus.gain.setTargetAtTime(Math.min(1.5, getMusicVolume() || 1), this.audio.bus.context.currentTime, 0.1);
    });
    const onState = (s: GameState) => this.onState(s);
    bus.on('state', onState);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      bus.off('state', onState);
      this.offMusic?.();
      this.offMusic = null;
      this.stopAudio(true);
      duckMusic(false);
      this.tags.clear();
    });
    const s = getState();
    if (s) this.onState(s);
  }

  // ---------------------------------------------------------------- Kulisse

  /**
   * Proberaum in Ebenen: draußen (Abendhimmel, Vorstadt, Laterne) → Rollläden und Nachbarn → Zaun → Garage mit
   * offenem Rolltor. Dazu alles, was sich bewegt: Lavalampe, Lichterkette, hängende Glühbirnen, Baustrahler, Nebel.
   */
  private buildGarage() {
    const ADD = Phaser.BlendModes.ADD;
    const layer = (l: BgLayer) => () => {
      const p = new Pix(WORLD.W, WORLD.H);
      paintBandGarage(p, l, WORLD.W, WORLD.H);
      return p;
    };
    const glowKey = ensureTex(this, 'bd_glow', glowDot);
    background(this, 'band_far', WORLD.W, WORLD.H, (p) => paintBandGarage(p, 'far', WORLD.W, WORLD.H));
    this.shutters = BAND_WINDOWS.map(([x, y, w, h]) => ({
      img: this.add.image(x - 1, y - 1, ensureTex(this, `bd_shutter_${w}x${h}`, () => shutterPix(w, h))).setOrigin(0, 0).setDepth(-995).setScale(1, 0.12),
      closed: false,
    }));
    const lamp = this.add.image(BAND_LAMP.x, BAND_LAMP.y + 2, glowKey).setDepth(-990).setBlendMode(ADD).setTint(0xffe2a0).setAlpha(0.6).setScale(1.2, 0.9);
    this.tweens.add({ targets: lamp, alpha: 0.45, duration: 1700, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    this.neighbors = BAND_NEIGHBORS.map((x, i) => ({
      s: avatarSprite(this, randomLook(), x, S.FENCE_FOOT).setDepth(-970).setTint(0xbcaedb).setFlipX(i === 1),
      up: true,
      lift: 1,
    }));
    this.add.image(0, 0, ensureTex(this, 'bg_band_mid', layer('mid'))).setOrigin(0, 0).setDepth(-960);
    this.add.image(0, 0, ensureTex(this, 'bg_band_near', layer('near'))).setOrigin(0, 0).setDepth(-950);
    // Bettlaken-Banner, mit Sprühfarbe beschriftet
    ink(this, 240, S.BEAM + 10, 'GARAGEN-BAND', { color: '#a81d68' }).setDepth(-500);

    // Lavalampe: Blasen steigen und sinken im Glas
    const L = BAND_LAVA;
    const blobKey = ensureTex(this, 'bd_lava', lavaBlob);
    for (let i = 0; i < 3; i++) {
      const b = this.add.image(L.x + 3.5 + (i - 1) * 0.6, L.y + L.h - 4, blobKey).setDepth(-940).setTint(i === 1 ? 0xff9a4a : 0xff4fae).setScale(i === 2 ? 0.7 : 1, 1);
      this.tweens.add({ targets: b, y: L.y + 4, duration: 2600 + i * 900, delay: i * 800, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      this.tweens.add({ targets: b, scaleY: 1.3, duration: 900 + i * 230, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    }
    const lava = this.add.image(L.x + 3.5, L.y + L.h / 2, glowKey).setDepth(-935).setBlendMode(ADD).setTint(0xff4fae).setAlpha(0.3).setScale(0.9, 1.2);
    this.tweens.add({ targets: lava, alpha: 0.18, duration: 2200, yoyo: true, repeat: -1, ease: 'Sine.inOut' });

    // Lichterkette unter der Decke
    this.bulbs = bandBulbSpots().map(([x, y], i) => ({
      b: this.add.rectangle(x, y, 3, 3, LIGHT_COLORS[i % LIGHT_COLORS.length]).setDepth(-400),
      g: this.add.image(x, y, glowKey).setDepth(-399).setBlendMode(ADD).setTint(LIGHT_COLORS[i % LIGHT_COLORS.length]).setAlpha(0.35).setScale(0.4),
    }));
    // Hängende bunte Glühbirnen mit Lichtkegel (pendeln, Stärke folgt der Stimmung)
    const coneKey = ensureTex(this, 'bd_cone', lightCone);
    this.hanging = BAND_HANGING.map((h, i) => ({
      bulb: this.add.image(h.x + 0.5, h.y, ensureTex(this, `bd_hang_${h.len}`, () => hangingBulbPix(h.len))).setOrigin(0.5, 0).setDepth(-380).setTint(HANG_COLORS[i]),
      glow: this.add.image(h.x, h.y + h.len + 5, glowKey).setDepth(-370).setBlendMode(ADD).setTint(HANG_COLORS[i]).setAlpha(0.5).setScale(0.8),
      cone: this.add.image(h.x, h.y + h.len + 8, coneKey).setOrigin(0.5, 0).setDepth(900).setBlendMode(ADD).setAlpha(0.12).setTint(HANG_COLORS[i]),
      ...h,
      ph: i * 1.7,
    }));
    // Baustrahler links und rechts: leuchten schräg auf die Band
    this.work = BAND_WORKLIGHTS.map((l) => {
      const dir = l.flip ? -1 : 1;
      const base = Math.atan2(64, 140 * dir) - Math.PI / 2;
      return {
        cone: this.add.image(l.x, l.y, coneKey).setOrigin(0.5, 0).setDepth(900).setBlendMode(ADD).setTint(WORK_LIGHT).setAlpha(0.1).setRotation(base).setScale(1.6, 1.3),
        glow: this.add.image(l.x, l.y, glowKey).setDepth(-930).setBlendMode(ADD).setTint(WORK_LIGHT).setAlpha(0.6).setScale(1.1),
        base,
      };
    });
    // Farbschimmer über allem, wenn die Band im Groove ist
    this.wash = this.add.rectangle(0, 0, WORLD.W, WORLD.H, LIGHT_COLORS[0]).setOrigin(0, 0).setDepth(950).setBlendMode(ADD).setAlpha(0);
    // Nebelmaschine pustet regelmäßig über den Boden
    this.time.addEvent({ delay: 1100, loop: true, callback: () => this.fog(1) });
    for (let i = 0; i < 4; i++) this.time.delayedCall(i * 250, () => this.fog(0.8));
  }

  /** Eine Nebelschwade aus der Nebelmaschine – zieht nach links über den Boden vor der Band */
  private fog(strength: number) {
    const e = this.energyShown / 100;
    const k = Phaser.Math.Between(0, 3);
    const key = ensureTex(this, `bd_fog${k}`, () => fogPuff(31 + k));
    const f = this.add.image(BAND_FOG.x - 4, BAND_FOG.y + Phaser.Math.Between(-2, 2), key).setDepth(345).setTint(0xcdb8f0).setAlpha(0).setScale(0.5, 0.6);
    const dur = Phaser.Math.Between(6500, 9500);
    const peak = Math.min(0.32, (0.1 + 0.1 * e) * strength);
    this.tweens.add({ targets: f, x: f.x - Phaser.Math.Between(150, 280), y: f.y + Phaser.Math.Between(-12, 6), scaleX: 2.8, scaleY: 1.9, duration: dur, ease: 'Sine.out', onComplete: () => f.destroy() });
    this.tweens.add({ targets: f, alpha: peak, duration: dur * 0.3, hold: dur * 0.3, yoyo: true, ease: 'Sine.inOut' });
  }

  /** Großer Nebelstoß (Groove-Meilenstein, Schlussakkord) */
  private fogBurst() {
    this.juice.burst(BAND_FOG.x - 2, BAND_FOG.y, 'smoke', 8);
    for (let i = 0; i < 4; i++) this.time.delayedCall(i * 120, () => this.fog(1.8));
  }

  // ---------------------------------------------------------------- Zustand

  private onState(s: GameState) {
    if (s.mini?.kind !== 'band') return;
    const st = s.mini.state;
    this.latest = st;
    this.layout(st);
    if (st.sub !== this.sub) {
      const prev = this.sub;
      this.sub = st.sub;
      if (st.sub === 'pick') sfx('select');
      if (st.sub === 'over' && prev === 'play') this.onOver(st);
    }
    if (st.sub === 'play' && st.playSeq !== this.playSeq) {
      this.playSeq = st.playSeq;
      this.playStart = toLocalPerf(st.startAt);
      this.finalDone = false;
      this.startAudio(st);
    }
    this.drawHud(st);
    this.hits(st);
    this.groove(st);
    this.dampen(st);
  }

  /** Musiker aufstellen: Rhythmusgruppe hinten auf dem Podest, ab 7 Spielern in zwei Reihen */
  private layout(st: BandState) {
    const sorted = [...st.order].sort((a, b) => STAGE_RANK.indexOf(st.players[a].inst) - STAGE_RANK.indexOf(st.players[b].inst) || st.order.indexOf(a) - st.order.indexOf(b));
    const key = sorted.map((id) => `${id}:${st.players[id].inst}`).join(',');
    if (key === this.layoutKey) {
      for (const m of this.members.values()) {
        const on = st.sub === 'pick' && !!st.players[m.id]?.ready;
        if (on && !m.check.visible) {
          sfx('pop', { x: m.x, pitch: 1.2 });
          this.tweens.add({ targets: m.check, scale: { from: 3, to: 2 }, duration: 220, ease: 'Back.out' });
        }
        m.check.setVisible(on);
      }
      return;
    }
    this.layoutKey = key;
    for (const m of this.members.values()) (m.sprite.destroy(), m.prop.destroy(), m.check.destroy());
    this.members.clear();
    const n = sorted.length;
    const rows: { ids: string[]; y: number }[] = n <= 6 ? [{ ids: sorted, y: S.FLOOR + 8 }] : [
      { ids: sorted.slice(0, Math.floor(n / 2)), y: S.RISER + 4 },
      { ids: sorted.slice(Math.floor(n / 2)), y: S.FLOOR + 10 },
    ];
    const spacing = n <= 4 ? 80 : n <= 6 ? 60 : 56;
    rows.forEach((row, ri) => {
      const k = row.ids.length;
      const shift = rows.length === 2 && rows[0].ids.length === rows[1].ids.length ? (ri === 0 ? -spacing / 4 : spacing / 4) : 0;
      row.ids.forEach((id, i) => {
        const p = playerById(id);
        const inst = st.players[id].inst;
        const x = Math.round(240 + (i - (k - 1) / 2) * spacing + shift);
        const y = row.y;
        const depth = 100 + y;
        const sprite = avatarSprite(this, p?.look ?? randomLook(), x, y).setScale(2).setDepth(depth);
        const [px, py] = BAND_PROP_AT[inst];
        const prop = this.add.image(x - 16 + px * 2, y - 54 + py * 2, ensureTex(this, `bd_prop_${inst}`, BAND_PROPS[inst])).setOrigin(0, 0).setScale(2).setDepth(depth + 1);
        if (inst === 'shaker') this.tweens.add({ targets: prop, angle: { from: -12, to: 12 }, duration: 140, yoyo: true, repeat: -1 });
        const check = this.add.image(x, y - 62, ensureTex(this, 'bd_ready', readyBadge)).setOrigin(0.5, 1).setScale(2).setDepth(depth + 2).setVisible(st.sub === 'pick' && st.players[id].ready);
        this.members.set(id, { id, inst, x, y, sprite, prop, check, seq: st.players[id].last?.seq ?? 0, fxAt: 0 });
      });
    });
  }

  private drawHud(st: BandState) {
    const ready = st.order.filter((id) => st.players[id].ready).length;
    const key = JSON.stringify([st.sub, st.title, ready, st.order.length, Math.ceil(st.endsIn / 1000), audioReady()]);
    if (key === this.hudKey) return;
    this.hudKey = key;
    this.hud.removeAll(true);
    if (st.sub === 'pick') {
      this.hud.add(panel(this, 40, 3, 400, 29));
      this.hud.add(ink(this, 240, 8, `Instrument am Handy wählen! · ${ready}/${st.order.length} bereit`, { color: RED_INK }));
      this.hud.add(ink(this, 240, 19, `„${st.title}“ · ${st.bpm} BPM${st.endsIn > 0 ? ` · ${Math.ceil(st.endsIn / 1000)} s` : ''}`, { color: '#7a5a3a' }));
    } else {
      this.hud.add(panel(this, 4, 4, 160, 26));
      this.hud.add(ink(this, 84, 9, st.title.length > 18 ? `${st.title.slice(0, 17)}.` : st.title));
      this.hud.add(panel(this, 172, 4, 136, 26, 'dark'));
      this.hud.add(panel(this, 316, 4, 160, 26));
      this.hud.add(ink(this, 396, 9, 'Stimmung'));
    }
    this.hint.setText(audioReady() ? '' : 'Kein Ton? Einmal ins TV-Bild klicken oder eine Taste drücken!');
  }

  // ---------------------------------------------------------------- Effekte

  /** Treffer der Musiker: Noten steigen auf, Patzer fallen grau herunter */
  private hits(st: BandState) {
    const now = performance.now();
    for (const m of this.members.values()) {
      const last = st.players[m.id]?.last;
      if (!last || last.seq === m.seq) continue;
      m.seq = last.seq;
      if (now - m.fxAt < 90) continue;
      m.fxAt = now;
      const headY = m.y - 58;
      if (last.q === 3) {
        this.juice.burst(m.x, headY, 'spark', 5);
        continue;
      }
      const key = ensureTex(this, 'bd_note', noteGlyph);
      const note = this.add.image(m.x + Phaser.Math.Between(-10, 10), headY, key).setDepth(1800).setScale(last.q === 2 ? 2 : 1.5);
      if (last.q > 0) {
        note.setTint(BAND_INFO[m.inst].color).setAlpha(last.q === 2 ? 1 : 0.75);
        this.tweens.add({ targets: note, y: headY - 26, x: note.x + Phaser.Math.Between(-6, 6), alpha: 0, duration: 800, ease: 'Quad.out', onComplete: () => note.destroy() });
      } else {
        note.setTint(0x8a857c).setAlpha(0.9);
        this.tweens.add({ targets: note, y: headY + 14, angle: 40, alpha: 0, duration: 600, ease: 'Quad.in', onComplete: () => note.destroy() });
      }
    }
  }

  /** Groove der Band: jeder genaue Takt zählt hoch, ein schwacher Takt reißt die Serie */
  private groove(st: BandState) {
    const lb = st.lastBar;
    if (!lb || lb.bar === this.lastBar) return;
    const fresh = this.lastBar >= 0 || lb.bar <= 1;
    this.lastBar = lb.bar;
    if (!fresh || st.sub !== 'play') return;
    if (lb.ok) {
      this.tweens.add({ targets: this.grooveText, scale: { from: 1.5, to: 1 }, duration: 260, ease: 'Back.out' });
      if (st.groove > 0 && st.groove % 8 === 0) {
        sfx('cheer', { vol: 0.5 });
        this.juice.burst(240, S.BEAM + 30, 'confetti', 26);
        this.juice.float(240, 96, `${st.groove} Takte im Groove!`, 'gold');
        this.crowdCheer();
        this.fogBurst();
      }
    } else if (st.groove === 0) {
      this.juice.float(240, 96, 'Groove verloren …', '#ff8a7a');
    }
  }

  /** Spur leiser und dumpfer, wenn die Musiker an diesem Instrument danebenhauen */
  private dampen(st: BandState) {
    const a = this.audio;
    if (!a) return;
    const forms = new Map<BandInst, number[]>();
    for (const id of st.order) {
      const p = st.players[id];
      forms.set(p.inst, [...(forms.get(p.inst) ?? []), p.form]);
    }
    const key = JSON.stringify([...forms]);
    if (key === this.formKey) return;
    this.formKey = key;
    const t = a.bus.context.currentTime;
    for (const inst of BAND_INSTS) {
      const list = forms.get(inst);
      const f = list?.length ? list.reduce((x, y) => x + y, 0) / list.length : 1;
      for (const part of BAND_INFO[inst].parts) {
        a.parts[part].gain.gain.setTargetAtTime(0.3 + 0.7 * f, t, 0.12);
        a.parts[part].filter.frequency.setTargetAtTime(400 * Math.pow(45, f), t, 0.12);
      }
    }
  }

  private crowdCheer() {
    for (const s of [...this.crowd.map((c) => c.s), ...this.neighbors.filter((n) => n.up).map((n) => n.s)]) {
      playAvatar(s, 'cheer');
      this.time.delayedCall(900, () => s.active && playAvatar(s, 'idle'));
    }
  }

  /**
   * Licht, Nachbarn und Rollläden folgen der Stimmung (`e`, 0–1); der Groove (`hype`) macht die Lichtshow wilder:
   * Glühbirnen pendeln stärker und wechseln jeden Takt die Farbe, Baustrahler blitzen im Takt und schwenken.
   */
  private lightShow(st: BandState, playing: boolean, now: number, beat: number, phase: number, e: number) {
    const live = playing && now >= 0;
    const hypeTo = st.sub === 'play' ? Math.min(1, st.groove / 8) : st.sub === 'over' && st.bandAcc >= 70 ? 0.5 : 0;
    this.hype += (hypeTo - this.hype) * 0.04;
    const h = this.hype;
    const hit = live ? Math.max(0, 1 - phase * 3) : 0;
    const t = this.time.now / 1000;
    if (playing && beat !== this.lastBeat) {
      this.lastBeat = beat;
      this.bulbs.forEach(({ b, g }, i) => {
        const c = LIGHT_COLORS[(i + beat) % LIGHT_COLORS.length];
        b.setFillStyle(c);
        g.setTint(c);
      });
      if (live && beat % 4 === 0 && st.groove >= 4) {
        this.hangShift++;
        this.hanging.forEach((b, i) => {
          const c = HANG_COLORS[(i + this.hangShift) % HANG_COLORS.length];
          b.bulb.setTint(c);
          b.glow.setTint(c);
          b.cone.setTint(c);
        });
        this.wash.setFillStyle(LIGHT_COLORS[this.hangShift % 3]);
      }
    }
    const dim = st.sub === 'over' && st.bandAcc < 70 ? 0.5 : 1;
    for (const { b, g } of this.bulbs) {
      b.setAlpha((0.55 + 0.45 * e) * dim);
      g.setAlpha((0.15 + 0.3 * e + 0.25 * hit * h) * dim);
    }
    // Hängende Birnen: pendeln (bei Groove weiter ausholend), Kegel hängt am Glas
    const swing = 0.05 + 0.13 * h;
    this.hanging.forEach((b, i) => {
      const th = swing * Math.sin(t * (1.5 + i * 0.17) + b.ph);
      b.bulb.setRotation(th);
      const g = b.len + 5;
      b.glow.setPosition(b.x - Math.sin(th) * g, b.y + Math.cos(th) * g).setAlpha((0.35 + 0.35 * e + 0.3 * hit * h) * dim);
      const c = b.len + 8;
      b.cone.setPosition(b.x - Math.sin(th) * c, b.y + Math.cos(th) * c).setRotation(th);
      b.cone.setAlpha(st.sub === 'pick' ? 0.12 : (0.06 + 0.26 * e + 0.14 * hit * e) * dim);
    });
    // Baustrahler: Grundlicht nach Stimmung, im Groove Blitze auf den Schlag (abwechselnd) und Schwenk
    this.work.forEach((w, i) => {
      w.cone.setRotation(w.base + Math.sin(t * 1.2 + i * Math.PI) * 0.16 * h);
      const flash = live && st.groove >= 4 ? hit * h * ((beat + i) % 2 === 0 ? 1 : 0.3) : 0;
      w.cone.setAlpha((st.sub === 'pick' ? 0.1 : 0.05 + 0.12 * e) * dim + 0.24 * flash);
      w.glow.setAlpha(0.45 + 0.25 * e + 0.3 * flash);
    });
    this.wash.setAlpha(live ? h * (0.02 + 0.05 * hit) : 0);

    // Nachbarn: bei guter Stimmung am Zaun (wippen mit), bei schlechter weg; Rollläden gehen nacheinander runter
    const good = st.sub === 'over' ? st.bandAcc >= 70 : st.sub === 'pick';
    this.neighbors.forEach((n, i) => {
      n.up = st.sub === 'play' ? e >= (n.up ? 0.4 : 0.5) : good;
      n.lift += ((n.up ? 1 : 0) - n.lift) * 0.06;
      const bob = live && n.up && e >= 0.6 && phase < 0.2 && (e > 0.8 || (beat + i) % 2 === 0) ? 1 + Math.round(h) : 0;
      n.s.setY(Math.round(S.FENCE_FOOT + (1 - n.lift) * 12 - bob)).setAlpha(Math.min(1, n.lift * 1.4));
    });
    this.shutters.forEach((w, i) => {
      const limit = [0.42, 0.34, 0.27][i] ?? 0.3;
      const close = st.sub === 'play' ? e < (w.closed ? limit + 0.1 : limit) : st.sub === 'over' && st.bandAcc < 70 && i < 2;
      if (close === w.closed) return;
      w.closed = close;
      this.tweens.killTweensOf(w.img);
      this.tweens.add({ targets: w.img, scaleY: close ? 1 : 0.12, duration: close ? 650 : 900, delay: close ? i * 180 : 0, ease: close ? 'Bounce.out' : 'Sine.inOut' });
    });
  }

  private onOver(st: BandState) {
    if (this.overDone) return;
    this.overDone = true;
    this.bigText.setText('');
    this.juice.banner('Applaus!', `${st.bandAcc} % getroffen · Groove-Serie ${st.bestGroove}`, 2200);
    this.juice.burst(240, 120, 'confetti', 40);
    sfx('cheer');
    say('Applaus für die Garagen-Band!');
    this.crowdCheer();
    if (st.bandAcc >= 70) this.fogBurst();
    // Ausklingen lassen, dann leise abräumen
    this.time.delayedCall(1200, () => {
      this.stopAudio(false);
      duckMusic(false);
    });
  }

  // ---------------------------------------------------------------- Ton

  private startAudio(st: BandState) {
    const synth = audioSynth();
    const song = bandSong(st.song);
    if (!synth || !song || synth.ctx.state !== 'running') return;
    this.stopAudio(true);
    const ctx = synth.ctx;
    const out = ctx.createGain();
    out.gain.value = Math.min(1.5, getMusicVolume() || 1);
    out.connect(synth.master);
    const parts = Object.fromEntries(
      PARTS.map((part) => {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 18000;
        filter.Q.value = 0.7;
        const gain = ctx.createGain();
        filter.connect(gain).connect(out);
        return [part, { gain, filter }];
      }),
    ) as BandAudio['parts'];
    const player = new SongPlayer(synth);
    const start = perfToAudio(ctx, toLocalPerf(st.startAt));
    const beat = bandBeatMs(song) / 1000;
    const step = bandStepMs(song) / 1000;
    const nodes = Object.fromEntries(PARTS.map((p) => [p, parts[p].filter]));
    if (start > ctx.currentTime + 0.05) {
      // Einzähler: vier Stick-Klicks vor Takt 1
      for (let k = BAND.COUNT_IN; k >= 1; k--) {
        const t = start - k * beat;
        if (t > ctx.currentTime) synth.tone(midiHz(k === BAND.COUNT_IN ? 91 : 86), t, 0.05, 'square', 0.07, out);
      }
      player.play(song, { loop: false, startAt: start, out: nodes });
    } else {
      // Später dazugekommen (Ton erst jetzt freigeschaltet): ab dem nächsten Schritt einsteigen
      const from = Math.ceil((ctx.currentTime + 0.12 - start) / step);
      if (from >= song.bars * 16) return;
      player.play(song, { loop: false, from, startAt: start + from * step, out: nodes });
    }
    duckMusic(true);
    this.audio = { player, bus: out, parts, seq: st.playSeq };
    this.formKey = '';
    this.dampen(st);
  }

  private stopAudio(hard: boolean) {
    const a = this.audio;
    if (!a) return;
    this.audio = null;
    a.player.stop();
    const ctx = a.bus.context;
    a.bus.gain.setTargetAtTime(0, ctx.currentTime, hard ? 0.02 : 0.4);
    window.setTimeout(() => a.bus.disconnect(), hard ? 120 : 2500);
  }

  // ---------------------------------------------------------------- Bild für Bild

  update() {
    const st = this.latest;
    if (!st) return;
    const song = bandSong(st.song);
    if (!song) return;
    const beatMs = bandBeatMs(song);
    const playing = st.sub === 'play' && this.playStart > 0;
    const now = playing ? performance.now() - this.playStart : -1e9;
    // Ton nachträglich freigeschaltet → mitten im Song einsteigen
    if (playing && !this.audio && audioSynth()?.ctx.state === 'running' && now < st.duration - 500) this.startAudio(st);

    // Stimmung weich nachziehen
    this.energyShown += (st.energy - this.energyShown) * 0.08;
    const e = this.energyShown / 100;
    const beatPos = playing ? now / beatMs : performance.now() / 600;
    const beat = Math.floor(beatPos);
    const phase = beatPos - beat;
    const onBeat = phase < 0.16;

    // Einzähler am TV (passend zu den Stick-Klicks)
    if (playing && now < 0) {
      const left = Math.ceil(-now / beatMs);
      this.bigText.setText(left <= BAND.COUNT_IN ? String(left) : '');
      this.bigText.setScale(1 + Math.max(0, 0.4 - phase));
    } else if (st.sub === 'play') this.bigText.setText('');

    // Musiker wippen im Takt (wer gut in Form ist, wippt jeden Schlag – wer patzt, sackt grau zusammen)
    for (const m of this.members.values()) {
      const p = st.players[m.id];
      if (!p) continue;
      const form = st.sub === 'pick' ? 1 : p.form;
      const bob = st.sub !== 'over' && (playing ? now >= -BAND.COUNT_IN * beatMs : false) && onBeat && (form >= 0.6 || (form >= 0.35 && beat % 2 === 0));
      const dy = bob ? 2 : 0;
      m.sprite.y = m.y + dy;
      const [px, py] = BAND_PROP_AT[m.inst];
      m.prop.y = m.y - 54 + py * 2 + dy;
      m.prop.x = m.x - 16 + px * 2;
      const grey = st.sub === 'play' && form < 0.35;
      if (grey) m.sprite.setTint(0x9a96a8);
      else m.sprite.clearTint();
    }
    this.tags.update(
      [...this.members.values()].map((m) => ({ id: m.id, x: m.x, y: m.y + 2, name: playerById(m.id)?.name ?? '?', color: pcol(m.id).hex, alpha: 1 })),
    );

    // Licht, Nachbarn, Rollläden und Freunde vorne folgen der Stimmung
    this.lightShow(st, playing, now, beat, phase, e);
    this.crowd.forEach((c, i) => {
      const jump = playing && now >= 0 && e > 0.55 && (e > 0.8 || (beat + i) % 2 === 0);
      const k = jump ? Math.max(0, Math.sin(Math.min(1, (phase + c.ph * 0.15) * 2) * Math.PI)) : 0;
      c.s.y = c.y - Math.round(k * 6 * e);
    });

    // Schlussakkord: alle hauen gemeinsam drauf
    const finalAt = (song.bars - 1) * bandBarMs(song);
    if (playing && !this.finalDone && now >= finalAt) {
      this.finalDone = true;
      this.juice.flash(0xfff4d6, 220);
      this.juice.shake(2);
      this.juice.burst(240, S.BEAM + 40, 'confetti', 30);
      this.fogBurst();
    }

    // HUD: Fortschritt, Groove, Stimmung
    this.meter.clear();
    if (st.sub !== 'pick') {
      const prog = Math.max(0, Math.min(1, now / st.duration));
      this.meter.fillStyle(0x2d1b12).fillRect(14, 20, 140, 5);
      this.meter.fillStyle(0xf0b13a).fillRect(15, 21, 138 * (st.sub === 'over' ? 1 : prog), 3);
      this.meter.fillStyle(0x2d1b12).fillRect(334, 20, 124, 5);
      const col = e > 0.7 ? 0x46b04a : e > 0.4 ? 0xf0b13a : 0xe0503f;
      this.meter.fillStyle(col).fillRect(335, 21, 122 * e, 3);
      const g = st.groove;
      this.grooveText.setText(g >= 2 ? `GROOVE x${g}` : st.sub === 'over' ? `BESTE SERIE ${st.bestGroove}` : 'GROOVE');
      this.grooveText.setColor(g >= 8 ? GOLD : g >= 2 ? '#fff4d6' : '#c9c3e6');
    } else this.grooveText.setText('');
  }
}
