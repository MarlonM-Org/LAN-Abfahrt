import Phaser from 'phaser';
import type { GameState } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import {
  ENT,
  ENT_DIM,
  ENT_HEX,
  ENT_LAMPS,
  ENT_MODS,
  type EntLamp,
  type EntModView,
  type EntState,
  entClock,
  entFlashAt,
  entGlyphPixels,
  entHoldCount,
  entMorseRx,
} from '../../shared/entschaerfer';
import { CASE, NEON, TABLE_Y, battery, benchProps, bombCase, caseH, dynamite, modulePlate, moduleSlots, neonFixture, paintLabor, scorch } from '../art/entschaerfer';
import { bus, getState, playerById } from './store';
import { ensurePortrait } from './textures';
import { GOLD, LIGHT, background, backPlate, ensureTex, fitText, ink, panel, tagName, txt } from './ui';
import { Juice } from './juice';
import { sfx } from './sfx';
import { say, spokenName } from './speech';

const hex = (s: string) => parseInt(s.slice(1), 16);
const nameOf = (id: string | null | undefined) => tagName(playerById(id)?.name ?? '?');

interface ModVis {
  c: Phaser.GameObjects.Container;
  g: Phaser.GameObjects.Graphics;
  led: Phaser.GameObjects.Rectangle;
  key: string;
  /** Leuchtende Teile (Lampen, Funk-Lämpchen) – Sichtbarkeit pro Bild */
  lit: Phaser.GameObjects.Arc[];
  counter?: Phaser.GameObjects.Text;
  label?: Phaser.GameObjects.Text;
  flashSeq: number;
  flashT0: number;
  echo: { c: EntLamp; until: number } | null;
  /** Funkgerät: Fortschrittsbalken des Empfangs und wann (performance.now()) der letzte Empfang `rx` begann */
  bar?: Phaser.GameObjects.Rectangle;
  rx: number;
  rxT0: number;
}

/**
 * Bombenentschärfer auf dem TV: Kellerlabor unter einer Neonröhre, die Bombe auf der Werkbank – für alle sichtbar
 * (die Regeln haben nur die Experten am Handy). Uhr, Strike-Lämpchen, Seriennummer und Batterien im Gehäusekopf,
 * darunter 3–5 Module. Das Modul, an dem der Entschärfer gerade ist, blinkt gelb. Unten: wer entschärft, wer welche
 * Handbuch-Seite hat, Zurufe der Bot-Experten. BUMM = Blitz, Feuer, Rauch, Ruß; ENTSCHÄRFT = Konfetti + Fanfare.
 */
export class EntschaerferScene extends Phaser.Scene {
  private juice!: Juice;
  private st: EntState | null = null;
  /** performance.now() beim letzten Zustand (Uhr/Halten hochrechnen) */
  private rx = 0;
  private bomb!: Phaser.GameObjects.Container;
  private bombKey = '';
  private mods: ModVis[] = [];
  private clockText!: Phaser.GameObjects.Text;
  private strikes: Phaser.GameObjects.Arc[] = [];
  private serial!: Phaser.GameObjects.Text;
  private selFrame!: Phaser.GameObjects.Rectangle;
  private soot: Phaser.GameObjects.Image | null = null;
  private cone!: Phaser.GameObjects.Graphics;
  private tube!: Phaser.GameObjects.Image;
  private hud!: Phaser.GameObjects.Container;
  private hudKey = '';
  private tipLine!: Phaser.GameObjects.Text;
  private banner!: Phaser.GameObjects.Text;
  private sub!: Phaser.GameObjects.Text;
  private phaseKey = '';
  private fxSeen = -1;
  private tipSeen = 0;
  private tipUntil = 0;
  private lastSec = -1;
  private warned = false;

  constructor() {
    super('entschaerfer');
  }

  create() {
    this.st = null;
    this.rx = 0;
    this.bombKey = '';
    this.mods = [];
    this.strikes = [];
    this.soot = null;
    this.hudKey = '';
    this.phaseKey = '';
    this.fxSeen = -1;
    this.tipSeen = 0;
    this.tipUntil = 0;
    this.lastSec = -1;
    this.warned = false;

    background(this, 'entschaerfer', WORLD.W, WORLD.H, paintLabor);
    this.add.image(0, TABLE_Y - 12, ensureTex(this, 'ent_bench', benchProps)).setOrigin(0, 0).setDepth(-500);
    // Neonröhre mit Lichtkegel (flackert ab und zu)
    this.cone = this.add.graphics().setDepth(-400).setBlendMode(Phaser.BlendModes.ADD);
    this.cone.fillStyle(0xd8fff0, 0.06);
    this.cone.fillPoints([new Phaser.Geom.Point(NEON.x - NEON.w / 2, 17), new Phaser.Geom.Point(NEON.x + NEON.w / 2, 17), new Phaser.Geom.Point(NEON.x + 190, TABLE_Y + 4), new Phaser.Geom.Point(NEON.x - 190, TABLE_Y + 4)], true);
    this.cone.fillStyle(0xd8fff0, 0.05);
    this.cone.fillPoints([new Phaser.Geom.Point(NEON.x - NEON.w / 2 + 20, 17), new Phaser.Geom.Point(NEON.x + NEON.w / 2 - 20, 17), new Phaser.Geom.Point(NEON.x + 120, TABLE_Y + 4), new Phaser.Geom.Point(NEON.x - 120, TABLE_Y + 4)], true);
    this.tube = this.add.image(NEON.x, NEON.y, ensureTex(this, 'ent_neon', () => neonFixture(NEON.w))).setDepth(-390);
    this.time.addEvent({ delay: 2600, loop: true, callback: () => Math.random() < 0.45 && this.flicker() });

    this.bomb = this.add.container(0, 0).setDepth(100);
    this.selFrame = this.add.rectangle(0, 0, CASE.modW + 4, CASE.modH + 4).setStrokeStyle(2, 0xffd25e).setOrigin(0, 0).setDepth(150).setVisible(false);

    this.hud = this.add.container(0, 0).setDepth(900);
    // Zuruf eines Bot-Experten: Sprechblase oben (über der Bombe)
    this.tipLine = txt(this, WORLD.W / 2, 4, '', { color: GOLD }).setDepth(1901);
    backPlate(this, [this.tipLine], 1900, 4);
    this.banner = txt(this, WORLD.W / 2, 96, '', { size: 24, color: GOLD }).setDepth(2001);
    this.sub = txt(this, WORLD.W / 2, 128, '', { size: 8 }).setDepth(2001);
    backPlate(this, [this.banner, this.sub], 2000);
    this.juice = new Juice(this, { depth: 1600 });

    const fn = (s: GameState) => this.onState(s);
    bus.on('state', fn);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', fn));
    const s = getState();
    if (s) this.onState(s);
  }

  private flicker() {
    this.tweens.add({ targets: [this.cone, this.tube], alpha: { from: 1, to: 0.25 }, duration: 50, yoyo: true, repeat: Phaser.Math.Between(1, 3) });
  }

  // ---------------------------------------------------------------- Zustand

  private onState(gs: GameState) {
    if (gs.mini?.kind !== 'entschaerfer') return;
    const s = gs.mini.state;
    const prev = this.st;
    this.st = s;
    this.rx = performance.now();
    const key = `${s.bomb}-${s.mods.map((m) => m.kind).join(',')}`;
    if (key !== this.bombKey) {
      this.bombKey = key;
      this.buildBomb(s);
      this.fxSeen = Math.max(this.fxSeen, ...s.fx.map((f) => f.seq), 0);
    }
    if (this.fxSeen < 0) this.fxSeen = Math.max(0, ...s.fx.map((f) => f.seq));
    this.mods.forEach((v, i) => this.drawMod(v, s.mods[i], i, s));
    for (const [i, l] of this.strikes.entries()) l.setFillStyle(i < s.strikes ? 0xff3a2a : 0x3a1410);
    this.serial.setText(`SN ${s.serial}`);
    const slot = moduleSlots(s.mods.length)[s.sel];
    this.selFrame.setVisible(!!slot && (s.sub === 'defuse' || s.sub === 'countdown' || s.sub === 'brief') && !s.mods[s.sel]?.done);
    if (slot) this.selFrame.setPosition(this.bomb.x + slot.x - 2, this.bomb.y + slot.y - 2);
    this.runFx(s);
    this.renderHud(s);
    this.renderPhase(s, prev);
  }

  private buildBomb(s: EntState) {
    this.bomb.removeAll(true);
    this.soot = null;
    const n = s.mods.length;
    const h = caseH(n);
    this.bomb.setPosition(Math.round(WORLD.W / 2 - CASE.w / 2), TABLE_Y + 3 - h);
    // Dynamit links und rechts, Zündkabel laufen ins Gehäuse
    const dyn = ensureTex(this, 'ent_dynamite', dynamite);
    const cab = this.add.graphics();
    cab.lineStyle(2, 0x1b1b1f).lineBetween(-12, h - 46, 4, h - 52).lineBetween(CASE.w + 12, h - 46, CASE.w - 4, h - 52);
    cab.lineStyle(2, 0xc43a2a).lineBetween(-6, h - 46, 4, h - 58).lineBetween(CASE.w + 6, h - 46, CASE.w - 4, h - 58);
    this.bomb.add([this.add.image(-24, h - 46, dyn).setOrigin(0, 0), this.add.image(CASE.w + 2, h - 46, dyn).setOrigin(0, 0), cab]);
    this.bomb.add(this.add.image(0, 0, ensureTex(this, `ent_case_${n}`, () => bombCase(n))).setOrigin(0, 0));
    // Kopf: Uhr, Strike-Lämpchen, Seriennummer, Batterien
    const g = this.add.graphics();
    g.fillStyle(0x0b0f0c).fillRect(9, 6, 66, 20);
    g.lineStyle(1, 0x5f704a).strokeRect(8.5, 5.5, 67, 21);
    g.fillStyle(0xe9e4d6).fillRect(124, 9, 98, 14);
    g.fillStyle(0x1f2327).fillRect(236, 6, 4 * 9 + 6, 19);
    this.bomb.add(g);
    this.clockText = txt(this, 42, 9, '0:00', { size: 16, color: '#ff4a3a', shadow: false });
    this.bomb.add(this.clockText);
    this.strikes = [0, 1, 2].map((i) => this.add.circle(90 + i * 11, 16, 4, 0x3a1410).setStrokeStyle(1, 0x14171a));
    this.bomb.add(this.strikes);
    this.serial = ink(this, 173, 12, '', { color: '#2b2b33' });
    this.bomb.add(this.serial);
    for (let i = 0; i < s.batteries; i++) this.bomb.add(this.add.image(240 + i * 9, 8, ensureTex(this, 'ent_battery', battery)).setOrigin(0, 0));
    if (!s.batteries) this.bomb.add(txt(this, 259, 12, '–', { color: '#6c7479', shadow: false }));

    const plate = ensureTex(this, 'ent_plate', modulePlate);
    this.mods = moduleSlots(n).map((slot, i) => {
      const c = this.add.container(slot.x, slot.y);
      c.add(this.add.image(0, 0, plate).setOrigin(0, 0));
      c.add(txt(this, 5, 4, ENT_MODS[s.mods[i].kind].tv, { origin: [0, 0], color: '#b9c3c9', shadow: false }));
      const g2 = this.add.graphics();
      c.add(g2);
      const led = this.add.rectangle(85, 5, 7, 6, 0xb02a20).setOrigin(0, 0).setStrokeStyle(1, 0x0d0f11);
      c.add(led);
      this.bomb.add(c);
      const v: ModVis = { c, g: g2, led, key: '', lit: [], flashSeq: -1, flashT0: 0, echo: null, rx: 0, rxT0: 0 };
      this.setupMod(v, s.mods[i]);
      return v;
    });
  }

  /** Dauerhafte Spielobjekte eines Moduls (Leuchtteile, Zähler, Aufschrift) */
  private setupMod(v: ModVis, m: EntModView) {
    if (m.kind === 'lampen') {
      v.lit = ENT_LAMPS.map((c, i) => {
        const glow = this.add.circle(15 + i * 22, 36, 12, hex(ENT_HEX[c]), 0.35).setVisible(false);
        const core = this.add.circle(15 + i * 22, 36, 8, hex(ENT_HEX[c])).setStrokeStyle(1, 0xffffff).setVisible(false);
        v.c.add([glow, core]);
        return core;
      });
    } else if (m.kind === 'morse') {
      const core = this.add.circle(20, 36, 8, 0xffe27a).setStrokeStyle(1, 0xffffff).setVisible(false);
      v.bar = this.add.rectangle(9, 52, 0, 3, 0xffe27a).setOrigin(0, 0);
      v.c.add([core, v.bar]);
      v.lit = [core];
      v.counter = txt(this, 66, 20, '', { size: 16, color: '#7dff8a', shadow: false });
      v.c.add(v.counter);
      v.c.add(txt(this, 66, 42, 'KANAL', { color: '#6f8f78', shadow: false }));
    } else if (m.kind === 'knopf') {
      v.counter = txt(this, 76, 24, '', { size: 16, color: '#ffb347', shadow: false });
      v.label = ink(this, 32, 56, m.label, { color: '#2b2b33' });
      v.c.add([v.counter, v.label]);
    }
  }

  /** Modul neu zeichnen, wenn sich sein Aussehen geändert hat */
  private drawMod(v: ModVis, m: EntModView, i: number, s: EntState) {
    v.led.setFillStyle(m.done ? 0x45e04f : 0xb02a20);
    const key = JSON.stringify(m.kind === 'knopf' ? { ...m, heldMs: 0 } : m.kind === 'morse' ? { ...m, rxAge: 0 } : m) + (s.sub === 'boom' ? 'x' : '');
    if (key === v.key) return;
    v.key = key;
    const g = v.g;
    g.clear();
    switch (m.kind) {
      case 'draehte': {
        g.fillStyle(0x4a5056).fillRect(5, 16, 8, 50).fillRect(83, 16, 8, 50);
        g.fillStyle(0x6c747b).fillRect(5, 16, 8, 1).fillRect(83, 16, 8, 1);
        const n = m.wires.length;
        const step = n > 1 ? 44 / (n - 1) : 0;
        const thick = n <= 4 ? 4 : 3;
        m.wires.forEach((w, k) => {
          const y = Math.round(20 + k * step);
          const col = hex(ENT_HEX[w]);
          const sag = (x: number) => Math.round(Math.sin(((x - 13) / 70) * Math.PI) * (1.5 + (k % 2)));
          for (let x = 13; x < 83; x++) {
            if (m.cut[k] && x >= 42 && x <= 53) continue;
            const yy = y + sag(x) + (m.cut[k] ? (x < 48 ? Math.max(0, x - 36) / 3 : Math.max(0, 59 - x) / 3) : 0);
            g.fillStyle(0x0d0f11).fillRect(x, yy - 2, 1, thick + 2);
            g.fillStyle(col).fillRect(x, yy - 1, 1, thick);
            g.fillStyle(w === 'schwarz' ? 0x5c5f68 : 0xffffff, w === 'schwarz' ? 1 : 0.35).fillRect(x, yy - 1, 1, 1);
          }
          if (m.cut[k]) g.fillStyle(0xd08a4a).fillRect(40, y + sag(40) + 1, 2, 2).fillRect(54, y + sag(54) + 1, 2, 2);
          g.fillStyle(0xb4bbc1).fillRect(7, y - 1, 3, 3).fillRect(86, y - 1, 3, 3);
        });
        break;
      }
      case 'knopf': {
        const col = hex(ENT_HEX[m.color]);
        if (m.held && m.ring) {
          g.fillStyle(hex(ENT_HEX[m.ring]), 0.35).fillCircle(32, 34, 23);
          g.lineStyle(3, hex(ENT_HEX[m.ring])).strokeCircle(32, 34, 20);
        } else g.lineStyle(3, 0x15181b).strokeCircle(32, 34, 20);
        g.fillStyle(0x15181b).fillCircle(32, 35, 17);
        g.fillStyle(col).fillCircle(32, m.held ? 35 : 33, 15);
        g.fillStyle(0xffffff, 0.35).fillCircle(27, m.held ? 30 : 28, 4);
        g.fillStyle(0xe9e4d6).fillRect(6, 54, 52, 11);
        g.fillStyle(0x0b0f0c).fillRect(66, 20, 22, 26);
        g.lineStyle(1, 0x4a5056).strokeRect(65.5, 19.5, 23, 27);
        break;
      }
      case 'symbole': {
        m.syms.forEach((sym, k) => {
          const x = 6 + (k % 2) * 44;
          const y = 15 + Math.floor(k / 2) * 26;
          g.fillStyle(0x0d0f11).fillRect(x, y, 40, 25);
          g.fillStyle(m.pressed[k] ? 0xa9a28e : 0xe9e4d6).fillRect(x + 1, y + 1, 38, 22);
          g.fillStyle(m.pressed[k] ? 0x8b846f : 0xc9c2b0).fillRect(x + 1, y + 22, 38, 2);
          entGlyphPixels(sym, (px, py) => g.fillStyle(0x23262b).fillRect(x + 5 + px * 2, y + 1 + py * 2, 2, 2));
          g.fillStyle(m.pressed[k] ? 0x45e04f : 0x2a3a2a).fillRect(x + 32, y + 4, 4, 4);
        });
        break;
      }
      case 'lampen': {
        ENT_LAMPS.forEach((c, k) => {
          g.fillStyle(0x0d0f11).fillCircle(15 + k * 22, 36, 10);
          g.fillStyle(hex(ENT_DIM[c])).fillCircle(15 + k * 22, 36, 8);
          g.fillStyle(0xffffff, 0.15).fillCircle(12 + k * 22, 33, 2);
        });
        const n = m.stages;
        for (let k = 0; k < n; k++) {
          const x = 48 - n * 6 + k * 12;
          const done = m.done || k < m.stage;
          g.fillStyle(done ? 0x45e04f : k === m.stage ? 0xffd25e : 0x3b4248).fillRect(x, 56, 8, 4);
        }
        if (m.flashSeq !== v.flashSeq) {
          v.flashSeq = m.flashSeq;
          v.flashT0 = performance.now() + 500;
        }
        break;
      }
      case 'morse': {
        g.fillStyle(0x0d0f11).fillCircle(20, 36, 11);
        g.fillStyle(0x5e4a14).fillCircle(20, 36, 8);
        g.fillStyle(0xffffff, 0.15).fillCircle(17, 33, 2);
        // Empfangs-Balken unter dem Lämpchen
        g.fillStyle(0x0c1a10).fillRect(8, 51, 24, 5);
        g.lineStyle(1, 0x3d5a44).strokeRect(7.5, 50.5, 25, 6);
        if (m.rx !== v.rx) {
          v.rx = m.rx;
          v.rxT0 = performance.now() - m.rxAge;
        }
        g.fillStyle(0x0c1a10).fillRect(42, 17, 48, 22);
        g.lineStyle(1, 0x3d5a44).strokeRect(41.5, 16.5, 49, 23);
        g.lineStyle(1, 0x6c747b).lineBetween(42, 59, 90, 59);
        for (let k = 0; k <= 15; k += 3) g.fillStyle(0x6c747b).fillRect(42 + k * 3.2, 56, 1, 3);
        const nx = 42 + (m.dial - ENT.DIAL_MIN) * 3.2;
        g.fillStyle(0xff4a3a).fillRect(nx, 52, 2, 9);
        v.counter?.setText(String(m.dial).padStart(2, '0'));
        break;
      }
      case 'schacht': {
        g.fillStyle(0x0d0f11).fillRect(21, 13, 54, 54);
        g.fillStyle(0x16241c).fillRect(23, 15, 50, 50);
        const x0 = 24;
        const y0 = 16;
        for (let y = 0; y < ENT.MAZE; y++) for (let x = 0; x < ENT.MAZE; x++) g.fillStyle(0x2f4a3a).fillRect(x0 + x * 8 + 3, y0 + y * 8 + 3, 2, 2);
        g.lineStyle(1, 0x6fe07a);
        for (const [mx, my] of m.marks) g.strokeCircle(x0 + mx * 8 + 4, y0 + my * 8 + 4, 3);
        const [gx, gy] = m.goal;
        g.fillStyle(0xff5a48).fillTriangle(x0 + gx * 8 + 4, y0 + gy * 8 + 1, x0 + gx * 8 + 7, y0 + gy * 8 + 7, x0 + gx * 8 + 1, y0 + gy * 8 + 7);
        const [px, py] = m.pos;
        g.fillStyle(0xffffff).fillRect(x0 + px * 8 + 2, y0 + py * 8 + 2, 4, 4);
        break;
      }
    }
    if (m.done) g.fillStyle(0x0b0f0c, 0.35).fillRect(3, 14, 90, 53);
    void i;
  }

  // ---------------------------------------------------------------- Effekte

  private modCenter(i: number) {
    const slot = moduleSlots(this.st?.mods.length ?? 3)[i] ?? { x: CASE.w / 2, y: CASE.header };
    return { x: this.bomb.x + slot.x + CASE.modW / 2, y: this.bomb.y + slot.y + CASE.modH / 2 };
  }

  private runFx(s: EntState) {
    for (const f of s.fx) {
      if (f.seq <= this.fxSeen) continue;
      this.fxSeen = f.seq;
      const { x, y } = this.modCenter(f.m);
      switch (f.t) {
        case 'strike':
          sfx('error', { x });
          sfx('hitHard', { x, vol: 0.6 });
          this.juice.shake(2);
          this.juice.flash(0xff2a1a, 160, 0.45);
          this.juice.float(x, y - 20, 'FEHLER!', 'dmg');
          this.juice.burst(x, y, 'spark', 14);
          break;
        case 'solved':
          sfx('powerup', { x });
          this.juice.burst(x, y - 10, 'spark', 10);
          this.juice.float(x, y - 24, '✓', 'heal');
          break;
        case 'cut':
          sfx('crack', { x });
          this.juice.burst(x, y, 'spark', 6);
          break;
        case 'press':
          sfx('select', { x });
          break;
        case 'lamp': {
          const v = this.mods[f.m];
          if (v && f.c) v.echo = { c: f.c as EntLamp, until: performance.now() + 220 };
          sfx('pop', { x, pitch: 0.8 + ENT_LAMPS.indexOf(f.c as EntLamp) * 0.15 });
          break;
        }
        case 'step':
        case 'dial':
          sfx('tick', { x, pitch: 1.3, vol: 0.5 });
          break;
        case 'tx':
          sfx('whoosh', { x });
          break;
        case 'rx':
          sfx('zisch', { x, vol: 0.5 });
          break;
        case 'release':
          break;
      }
    }
  }

  private renderHud(s: EntState) {
    const cols = s.mods.map((m) => ({ kind: m.kind, done: m.done, names: (s.holders[m.kind] ?? []).map(nameOf) }));
    const key = JSON.stringify([s.defuser, nameOf(s.defuser), s.bomb, s.bombs, s.results, cols]);
    if (key !== this.hudKey) {
      this.hudKey = key;
      this.hud.removeAll(true);
      this.hud.add(panel(this, 6, 224, 468, 44, 'dark'));
      const p = playerById(s.defuser);
      if (p) this.hud.add(this.add.image(25, 246, ensurePortrait(this, p.look)));
      this.hud.add(txt(this, 42, 231, 'ENTSCHÄRFT', { origin: [0, 0], color: '#9aa6ab' }));
      this.hud.add(fitText(txt(this, 42, 245, nameOf(s.defuser), { origin: [0, 0], color: GOLD }), 92));
      // Handbuch: je Modul eine Spalte mit den Namen, die diese Seite haben
      const x0 = 142;
      const w = (466 - x0) / Math.max(1, cols.length);
      cols.forEach((c, i) => {
        const cx = Math.round(x0 + w * i + w / 2);
        this.hud.add(fitText(txt(this, cx, 231, ENT_MODS[c.kind].tv, { color: c.done ? '#7dff8a' : '#9aa6ab' }), w - 4, 0.75));
        const names = c.names.length > 2 ? `${c.names[0]} +${c.names.length - 1}` : c.names.join(', ') || '–';
        this.hud.add(fitText(txt(this, cx, 245, names, { color: c.done ? '#7a8a7e' : LIGHT }), w - 4, 0.5));
      });
      // Bomben der Partie oben links: ✓ entschärft, ✗ BUMM, ● aktuell, ○ kommt noch
      const pips = Array.from({ length: s.bombs }, (_, k) => (k < s.results.length ? (s.results[k] === 'safe' ? '✓' : '✗') : k === s.bomb ? '●' : '○')).join(' ');
      this.hud.add(panel(this, 4, 18, 74, 32, 'dark'));
      this.hud.add(txt(this, 41, 23, `BOMBE ${s.bomb + 1}`, { color: LIGHT }));
      this.hud.add(txt(this, 41, 36, pips, { color: '#c9d4d8' }));
    }
    if (s.tip && s.tip.seq !== this.tipSeen) {
      this.tipSeen = s.tip.seq;
      this.tipUntil = performance.now() + 9000;
      this.tipLine.setPosition(WORLD.W / 2, 4).setText(`${nameOf(s.tip.by)}: „${s.tip.text}“`);
      fitText(this.tipLine, 380, 0.6);
      sfx('select', { pitch: 1.3 });
      const words: Record<string, string> = { '↑': 'hoch', '→': 'rechts', '↓': 'runter', '←': 'links' };
      const spoken = s.tip.text.replace(/[↑→↓←]/g, (a) => ` ${words[a]},`);
      say(`${spokenName(playerById(s.tip.by)?.name)}: ${spoken}`, { rate: 1.15 });
    }
  }

  private renderPhase(s: EntState, prev: EntState | null) {
    const key = `${s.bomb}-${s.sub}-${s.paused}-${s.defuser}`;
    if (key === this.phaseKey) return;
    const was = this.phaseKey;
    this.phaseKey = key;
    const fresh = !was;
    const def = nameOf(s.defuser);
    this.banner.setColor(GOLD).setScale(1);
    switch (s.sub) {
      case 'brief':
        this.banner.setText(`BOMBE ${s.bomb + 1}/${s.bombs}`);
        this.sub.setText(`${def} entschärft – Experten: Handbuch auf!`);
        if (!prev || prev.sub !== 'brief' || prev.bomb !== s.bomb || prev.defuser !== s.defuser) {
          sfx('drumroll');
          say(`Bombe ${s.bomb + 1}. ${spokenName(playerById(s.defuser)?.name)} entschärft.`);
        }
        this.lastSec = -1;
        this.warned = false;
        break;
      case 'countdown':
        this.banner.setText('');
        this.sub.setText('');
        break;
      case 'defuse':
        if (s.paused) {
          this.banner.setText('UHR STEHT').setColor('#ff9a5a');
          this.sub.setText(`${def}s Handy ist weg – der VIP kann neu bestimmen`);
        } else {
          this.banner.setText('');
          this.sub.setText('');
        }
        break;
      case 'boom':
        this.banner.setText('BUMM!').setColor('#ff5a3a');
        this.sub.setText(s.why === 'zeit' ? 'Die Zeit ist abgelaufen.' : 'Drei Fehler – das war einer zu viel.');
        if (!fresh) this.explode();
        else this.addSoot();
        break;
      case 'safe':
        this.banner.setText('ENTSCHÄRFT!').setColor('#7dff8a');
        this.sub.setText(`Noch ${entClock(s.clock)} auf der Uhr – gut geredet!`);
        if (!fresh) {
          sfx('fanfare');
          this.juice.burst(WORLD.W / 2, 90, 'confetti', 50);
          say('Entschärft!');
        }
        break;
      case 'over': {
        const safe = s.results.filter((r) => r === 'safe').length;
        this.banner.setText(`${safe} VON ${s.bombs}`).setColor(safe ? '#7dff8a' : '#ff5a3a');
        this.sub.setText(safe === s.bombs ? 'Alles entschärft – das Labor steht noch!' : safe ? 'Bomben entschärft – nicht schlecht!' : 'Vom Labor ist nicht viel übrig ...');
        break;
      }
    }
    if (this.banner.text) this.tweens.add({ targets: this.banner, scale: { from: 1.5, to: 1 }, duration: 260, ease: 'Back.Out' });
  }

  private addSoot() {
    if (this.soot) return;
    const h = caseH(this.st?.mods.length ?? 3);
    this.soot = this.add.image(0, 0, ensureTex(this, `ent_soot_${h}`, () => scorch(CASE.w, h))).setOrigin(0, 0).setAlpha(0.9);
    this.bomb.add(this.soot);
  }

  private explode() {
    const cx = WORLD.W / 2;
    const cy = this.bomb.y + caseH(this.st?.mods.length ?? 3) / 2;
    this.juice.flash(0xffffff, 260);
    this.juice.shake(3);
    this.juice.hitStop(90);
    sfx('boom');
    sfx('boom', { delay: 0.12, pitch: 0.7 });
    this.juice.burst(cx, cy, 'fire', 46);
    this.juice.burst(cx, cy, 'smoke', 36);
    this.juice.burst(cx - 60, cy + 10, 'spark', 20);
    this.juice.burst(cx + 60, cy + 10, 'spark', 20);
    this.addSoot();
    this.selFrame.setVisible(false);
    // Feuerball + Druckwelle, danach kurz Dunkelheit (Neonröhre fällt aus) und Rauch, der noch ein paar Sekunden aufsteigt
    const ball = this.add.circle(cx, cy, 14, 0xff8a2a).setDepth(1550);
    const core = this.add.circle(cx, cy, 9, 0xffe27a).setDepth(1551);
    this.tweens.add({ targets: ball, scale: 10, alpha: { from: 0.95, to: 0 }, duration: 900, ease: 'Cubic.Out', onComplete: () => ball.destroy() });
    this.tweens.add({ targets: core, scale: 7, alpha: { from: 1, to: 0 }, duration: 600, ease: 'Cubic.Out', onComplete: () => core.destroy() });
    const ring = this.add.circle(cx, cy, 20).setStrokeStyle(4, 0xfff1c0).setDepth(1552);
    this.tweens.add({ targets: ring, scale: 14, alpha: 0, duration: 650, ease: 'Quad.Out', onComplete: () => ring.destroy() });
    const dark = this.add.rectangle(0, 0, WORLD.W, WORLD.H, 0x050304).setOrigin(0, 0).setDepth(1540).setAlpha(0.7);
    this.tweens.add({ targets: dark, alpha: 0, delay: 500, duration: 2200, onComplete: () => dark.destroy() });
    this.tweens.add({ targets: [this.cone, this.tube], alpha: { from: 0, to: 1 }, delay: 400, duration: 1400, ease: 'Bounce.Out' });
    this.juice.burst(cx, cy, 'wood', 24);
    this.time.addEvent({ delay: 220, repeat: 14, callback: () => this.juice.burst(cx + Phaser.Math.Between(-110, 110), cy + Phaser.Math.Between(-30, 20), 'smoke', 5) });
    say('Bumm.', { interrupt: true, pitch: 0.7 });
  }

  // ---------------------------------------------------------------- pro Bild

  update() {
    const s = this.st;
    if (!s) return;
    const now = performance.now();
    const since = now - this.rx;
    // Uhr
    const running = s.sub === 'defuse' && !s.paused;
    const left = running ? Math.max(0, s.clock - since) : s.clock;
    if (this.clockText) {
      this.clockText.setText(entClock(left));
      const urgent = running && left < 10_000;
      const won = s.sub === 'safe' || (s.sub === 'over' && s.results[s.results.length - 1] === 'safe');
      this.clockText.setColor(won ? '#7dff8a' : s.paused ? '#ff9a5a' : urgent && Math.floor(now / 250) % 2 ? '#ffd0c8' : '#ff4a3a');
    }
    if (running) {
      const sec = Math.ceil(left / 1000);
      if (sec !== this.lastSec) {
        if (this.lastSec >= 0) sfx('tick', { vol: sec <= 10 ? 0.55 : 0.18, pitch: sec <= 10 ? 1.4 : sec % 2 ? 1 : 0.85 });
        this.lastSec = sec;
        if (sec === 30 && !this.warned && s.clockTotal > 45_000) {
          this.warned = true;
          say('Noch dreißig Sekunden!');
        }
      }
    }
    if (s.sub === 'countdown') this.banner.setText(String(Math.max(1, Math.ceil((s.endsIn - since) / 1000))));
    // Auswahlrahmen blinkt
    if (this.selFrame.visible) this.selFrame.setAlpha(0.55 + 0.45 * Math.sin(now / 140));
    // Leuchtteile
    this.mods.forEach((v, i) => {
      const m = s.mods[i];
      if (!m) return;
      if (m.kind === 'lampen') {
        const on = !m.done && (s.sub === 'defuse' || s.sub === 'countdown') ? entFlashAt(m.flash, now - v.flashT0) : null;
        const echo = v.echo && v.echo.until > now ? v.echo.c : null;
        v.lit.forEach((core, k) => {
          const lit = (now >= v.flashT0 && on === ENT_LAMPS[k]) || echo === ENT_LAMPS[k];
          core.setVisible(lit);
          (v.c.list[v.c.list.indexOf(core) - 1] as Phaser.GameObjects.Arc).setVisible(lit);
        });
      } else if (m.kind === 'morse') {
        const r = v.rx && !m.done && s.sub === 'defuse' ? entMorseRx(m.code, now - v.rxT0) : null;
        v.lit[0]?.setVisible(!!r?.lit);
        v.bar?.setSize(r?.playing ? Math.round(22 * r.progress) : 0, 3);
      } else if (m.kind === 'knopf' && v.counter) {
        v.counter.setText(m.held ? String(Math.min(9, entHoldCount(m.heldMs + since))) : '-');
      }
    });
    if (this.tipLine.text && now > this.tipUntil) this.tipLine.setText('');
    this.tipLine.setVisible(now <= this.tipUntil);
  }
}
