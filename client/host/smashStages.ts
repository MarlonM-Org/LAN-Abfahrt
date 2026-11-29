/**
 * Smash-Arena: Bühnen am TV – Parallax-Kulisse (far/mid/near), Plattform-Grafik und Ambient je Bühne.
 *
 * - Strandbar: Wolken, Möwen
 * - Gewitterburg: Regen in zwei Ebenen, Blitze hinter der Burg (mit leisem Donner), flackernde Fackeln
 * - Raumstation: funkelnde Sterne, Satellit, blinkende Statuslichter, schwebender Schraubenschlüssel, Düsenglühen
 * - Expresszug: Landschaft zieht endlos vorbei (drei Geschwindigkeiten), Dampfwolken der Lok
 * - Vulkanschmiede: pulsierende Glut, flackernde Esse, aufsteigende Funken, Lavablasen
 *
 * Reine Darstellung: Geometrie und Bewegung der Plattformen kommen aus `SMASH_STAGES` (`shared/smash.ts`),
 * die Szene bewegt die zurückgegebenen Plattform-Bilder selbst (`platformPos`). Alles gehört der Szene und
 * verschwindet mit ihrem Neustart.
 */
import Phaser from 'phaser';
import { type SmashPlatform, type SmashStageId, mainPlatform, smashStage } from '../../shared/smash';
import * as A from '../art/smash';
import type { BgLayer, Pix } from '../art/pix';
import { ensureTex, txt } from './ui';
import { clouds, daylight, gulls } from './ambient';
import { sfx } from './sfx';

type Container = Phaser.GameObjects.Container;

/** Plattform-Bild samt Versatz zur Plattform-Oberkante (Ketten, Seile, Rumpf ragen über bzw. unter die Fläche) */
export interface StagePlat {
  p: SmashPlatform;
  img: Phaser.GameObjects.Image;
  ox: number;
  oy: number;
}

/** Parallax-Faktoren (Plattformen und Figuren laufen mit 1) */
const FAR = 0.25;
const MID = 0.5;

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

interface Ctx {
  scene: Phaser.Scene;
  L: Container;
  id: SmashStageId;
}

interface Look {
  /** Kulisse hinter den Plattformen */
  back(c: Ctx): void;
  /** Ambient vor den Plattformen (unter Figuren und HUD) */
  front?(c: Ctx): void;
  /** Stärke der raumweiten Tageszeit (0 = drinnen/im All: keine) */
  day: number;
}

/** Bühne aufbauen: Kulisse, Plattformen, Tageszeit, Ambient – in den Welt-Container `layer` */
export function buildSmashStage(scene: Phaser.Scene, id: SmashStageId, layer: Container): StagePlat[] {
  const c: Ctx = { scene, L: layer, id };
  const look = LOOKS[id];
  look.back(c);
  const plats = smashStage(id).platforms.map((p) => platform(c, p));
  // Tageszeit über Kulisse und Bühne (Kämpfer und HUD bleiben unberührt)
  if (look.day > 0) daylight(scene, { layer, strength: look.day });
  look.front?.(c);
  return plats;
}

// ---------------------------------------------------------------- Bausteine

const painter: Record<SmashStageId, (l: BgLayer) => Pix> = {
  beach: A.beachBackdrop,
  burg: A.burgBackdrop,
  orbit: A.orbitBackdrop,
  zug: A.zugBackdrop,
  schmiede: A.schmiedeBackdrop,
};

const bgKey = (c: Ctx, l: 'far' | 'mid' | 'near') => ensureTex(c.scene, `smash_bg_${c.id}_${l}`, () => painter[c.id](l));

/** Kulissen-Ebene als Bild */
function layerImg(c: Ctx, l: 'far' | 'mid' | 'near', f: number) {
  const img = c.scene.add.image(0, 0, bgKey(c, l)).setOrigin(0, 0).setScrollFactor(f);
  c.L.add(img);
  return img;
}

/** Endlos vorbeiziehende Kulissen-Ebene (Textur ist waagerecht kachelbar): `speed` in Welt-Pixeln pro Sekunde nach links */
function layerScroll(c: Ctx, l: 'far' | 'mid' | 'near', f: number, speed: number) {
  const ts = c.scene.add.tileSprite(0, 0, 480, 270, bgKey(c, l)).setOrigin(0, 0).setScrollFactor(f);
  c.L.add(ts);
  c.scene.tweens.add({ targets: ts, tilePositionX: 480, duration: (480 / speed) * 1000, repeat: -1 });
  return ts;
}

/** Textur und Versatz einer Plattform-Art */
function platTex(scene: Phaser.Scene, p: SmashPlatform): { key: string; ox: number; oy: number } {
  const k = `smash_${p.kind}_${p.w}_${p.h}`;
  const t = (make: () => Pix) => ensureTex(scene, k, make);
  switch (p.kind) {
    case 'deck':
      return { key: t(() => A.deckPix(p.w, p.h)), ox: 0, oy: 0 };
    case 'plank':
      return { key: t(() => A.plankPix(p.w)), ox: 0, oy: 0 };
    case 'surf':
      return { key: t(() => A.surfPix(p.w)), ox: 0, oy: -1 };
    case 'zinne':
      return { key: t(() => A.zinnePix(p.w, p.h)), ox: 0, oy: 0 };
    case 'balken':
      return { key: t(() => A.balkenPix(p.w)), ox: 0, oy: -A.BALKEN_ROPE };
    case 'lift':
      return { key: t(() => A.liftPix(p.w)), ox: 0, oy: -A.LIFT_CHAIN };
    case 'modul':
      return { key: t(() => A.modulPix(p.w, p.h)), ox: 0, oy: 0 };
    case 'steg':
      return { key: t(() => A.stegPix(p.w)), ox: 0, oy: -1 };
    case 'drohne':
      return { key: t(() => A.drohnePix(p.w)), ox: 0, oy: 0 };
    case 'waggon':
      return { key: t(() => A.waggonPix(p.w, p.h)), ox: 0, oy: 0 };
    case 'abnehmer':
      return { key: t(() => A.abnehmerPix(p.w)), ox: 0, oy: 0 };
    case 'flieger':
      return { key: t(() => A.fliegerPix(p.w)), ox: -14, oy: 0 };
    case 'basalt':
      return { key: t(() => A.basaltPix(p.w, p.h)), ox: 0, oy: 0 };
    case 'gitter':
      return { key: t(() => A.gitterPix(p.w)), ox: 0, oy: -A.GITTER_CHAIN };
    case 'tiegel':
      return { key: t(() => A.tiegelPix(p.w)), ox: 0, oy: -A.TIEGEL_CABLE };
  }
}

function platform(c: Ctx, p: SmashPlatform): StagePlat {
  const { key, ox, oy } = platTex(c.scene, p);
  const img = c.scene.add.image(p.x + ox, p.y + oy, key).setOrigin(0, 0);
  c.L.add(img);
  return { p, img, ox, oy };
}

/** Leuchtpunkt (additiv), der unruhig flackert – Fackeln, Düsen, Esse */
function flicker(c: Ctx, x: number, y: number, r: number, color: number, alpha: [number, number], o: { scroll?: number; sx?: number; ms?: [number, number] } = {}) {
  const g = c.scene.add.ellipse(x, y, r * 2 * (o.sx ?? 1), r * 2, color, alpha[1]).setBlendMode(Phaser.BlendModes.ADD);
  if (o.scroll !== undefined) g.setScrollFactor(o.scroll);
  c.L.add(g);
  const [m0, m1] = o.ms ?? [90, 220];
  const step = () => {
    if (!g.active) return;
    c.scene.tweens.add({ targets: g, alpha: rnd(alpha[0], alpha[1]), scale: rnd(0.85, 1.12), duration: rnd(m0, m1), onComplete: step });
  };
  step();
  return g;
}

/** Kleiner Lichtpunkt, der im Takt an- und ausgeht (Statuslampen) */
function blinker(c: Ctx, x: number, y: number, color: number, f: number, ms: number) {
  const r = c.scene.add.rectangle(x, y, 2, 2, color, 1).setScrollFactor(f);
  c.L.add(r);
  c.scene.time.addEvent({ delay: ms, loop: true, startAt: rnd(0, ms), callback: () => r.setAlpha(r.alpha > 0.5 ? 0.15 : 1) });
}

// ---------------------------------------------------------------- Bühnen

const LOOKS: Record<SmashStageId, Look> = {
  beach: {
    day: 0.6,
    back(c) {
      const { scene, L } = c;
      layerImg(c, 'far', FAR);
      clouds(scene, { n: 3, y: [20, 70], alpha: 0.9, scroll: 0.3, layer: L });
      layerImg(c, 'mid', MID);
      L.add(txt(scene, 240, 131, 'BAR', { color: '#a8342a', shadow: false }).setScrollFactor(MID));
      gulls(scene, { n: 2, y: [24, 80], scroll: 0.4, layer: L });
    },
  },

  burg: {
    day: 0,
    back(c) {
      const { scene, L } = c;
      layerImg(c, 'far', FAR);
      // Blitz und Wetterleuchten zwischen Himmel und Burg: die Türme stehen kurz als Silhouette da
      const bolt = scene.add.graphics().setScrollFactor(FAR).setAlpha(0);
      const flash = scene.add.rectangle(-120, -80, 720, 430, 0xe4e9ff, 0).setOrigin(0, 0).setScrollFactor(FAR);
      L.add([flash, bolt]);
      rain(c, 0.4, 931, 0.32, 1300);
      layerImg(c, 'mid', MID);
      const strike = () => {
        if (!bolt.active) return;
        const pts: Phaser.Types.Math.Vector2Like[] = [];
        let x = rnd(40, 440);
        const end = rnd(110, 160);
        for (let y = -10; y < end; y += rnd(8, 16)) {
          pts.push({ x, y });
          x += rnd(-9, 9);
        }
        const fork = pts.slice(Math.floor(pts.length / 2));
        const branch = fork.map((q, i) => ({ x: q.x + i * rnd(3, 6) * (Math.random() < 0.5 ? -1 : 1), y: q.y + i * 2 }));
        bolt.clear();
        for (const line of [pts, branch]) {
          bolt.lineStyle(4, 0x9fb0ff, 0.3).strokePoints(line, false);
          bolt.lineStyle(1, 0xffffff, 1).strokePoints(line, false);
        }
        scene.tweens.killTweensOf([bolt, flash]);
        bolt.setAlpha(1);
        flash.setFillStyle(0xe4e9ff, 0.5);
        scene.tweens.chain({
          targets: flash,
          tweens: [
            { fillAlpha: 0.05, duration: 70 },
            { fillAlpha: 0.35, duration: 50 },
            { fillAlpha: 0, duration: 420 },
          ],
        });
        scene.tweens.add({ targets: bolt, alpha: 0, delay: 140, duration: 260 });
        sfx('boom', { x, pitch: 0.3, vol: 0.18, delay: rnd(0.3, 0.9) });
        scene.time.delayedCall(rnd(6500, 13000), strike);
      };
      scene.time.delayedCall(rnd(2500, 5000), strike);
    },
    front(c) {
      const main = mainPlatform(smashStage(c.id));
      for (const tx of [main.x + 8.5, main.x + main.w - 8.5]) flicker(c, tx, main.y + 10, 6, 0xff7a1a, [0.12, 0.3]);
      rain(c, 1, 932, 0.5, 900);
    },
  },

  orbit: {
    day: 0,
    back(c) {
      const { scene, L } = c;
      layerImg(c, 'far', FAR);
      for (let i = 0; i < 16; i++) {
        const s = scene.add.rectangle(rnd(0, 480), rnd(4, 110), 1, 1, 0xffffff, 0).setScrollFactor(FAR);
        L.add(s);
        scene.tweens.add({ targets: s, alpha: rnd(0.6, 1), duration: rnd(500, 1100), yoyo: true, repeat: -1, delay: rnd(0, 3000), repeatDelay: rnd(600, 2600) });
      }
      // Satellit zieht langsam durchs Bild
      const sat = scene.add.image(-30, 60, ensureTex(scene, 'smash_satellit', A.satellitPix)).setScrollFactor(FAR);
      L.add(sat);
      const orbitSat = () => {
        if (!sat.active) return;
        const ltr = Math.random() < 0.5;
        sat.setPosition(ltr ? -30 : 510, rnd(40, 100)).setAngle(rnd(-15, 15));
        scene.tweens.add({ targets: sat, x: ltr ? 510 : -30, angle: sat.angle + rnd(-40, 40), duration: rnd(36000, 48000), delay: rnd(2000, 9000), onComplete: orbitSat });
      };
      orbitSat();
      layerImg(c, 'mid', MID);
      // Statuslampen an den Fensterstreben und an der Wand
      const panes = A.ORBIT_PANES;
      for (let i = 0; i < panes.length - 1; i++) {
        const gx = Math.round((panes[i][0] + panes[i][2] + panes[i + 1][0]) / 2);
        blinker(c, gx, 72, 0xe04a3f, MID, 900 + i * 130);
        blinker(c, gx, 168, 0x9ad65a, MID, 1400 + i * 170);
      }
      blinker(c, 14, 120, 0xffd25e, MID, 650);
      blinker(c, 466, 120, 0xffd25e, MID, 720);
      // Schwerelos: ein Schraubenschlüssel treibt vor den Fenstern vorbei
      const wr = scene.add.image(-20, 90, ensureTex(scene, 'smash_wrench', A.wrenchPix)).setScrollFactor(0.7);
      L.add(wr);
      const drift = () => {
        if (!wr.active) return;
        const ltr = Math.random() < 0.5;
        const y = rnd(64, 120);
        wr.setPosition(ltr ? -20 : 500, y);
        scene.tweens.add({ targets: wr, x: ltr ? 500 : -20, y: y + rnd(-25, 25), angle: wr.angle + rnd(200, 420) * (ltr ? 1 : -1), duration: rnd(26000, 34000), delay: rnd(4000, 15000), onComplete: drift });
      };
      drift();
    },
    front(c) {
      // Düsen unter dem Andockmodul glühen
      const main = mainPlatform(smashStage(c.id));
      for (const fx of [0.3, 0.7]) flicker(c, main.x + Math.round(main.w * fx), main.y + main.h + 27, 5, 0x7fd4ff, [0.25, 0.55], { sx: 0.8 });
    },
  },

  zug: {
    day: 0.5,
    back(c) {
      const { scene, L } = c;
      layerScroll(c, 'far', FAR, 9);
      layerScroll(c, 'mid', MID, 42);
      layerScroll(c, 'near', 1, 300);
      // Dampfwolken der Lok (vorn rechts, außerhalb des Bilds) ziehen nach hinten weg – hinter den Plattformen
      const key = ensureTex(scene, 'smash_dampf', A.steamPix);
      const at = L.length;
      const puff = () => {
        const img = scene.add.image(500, rnd(104, 124), key).setScrollFactor(0.9).setAlpha(0.6).setScale(rnd(0.8, 1.1));
        L.addAt(img, at);
        scene.tweens.add({
          targets: img,
          x: rnd(120, 220),
          y: img.y - rnd(30, 50),
          scale: rnd(2, 2.8),
          alpha: 0,
          duration: rnd(2600, 3400),
          ease: 'Sine.Out',
          onComplete: () => img.destroy(),
        });
      };
      scene.time.addEvent({ delay: 700, loop: true, callback: puff });
    },
  },

  schmiede: {
    day: 0,
    back(c) {
      const { scene, L } = c;
      layerImg(c, 'far', FAR);
      // Die ganze Höhle glüht im Takt der Lava
      const glow = scene.add.rectangle(-120, -80, 720, 430, 0xff5a10, 0).setOrigin(0, 0).setScrollFactor(FAR).setBlendMode(Phaser.BlendModes.ADD);
      L.add(glow);
      scene.tweens.add({ targets: glow, fillAlpha: 0.1, duration: 1900, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      layerImg(c, 'mid', MID);
      flicker(c, 240, 184, 46, 0xffa040, [0.08, 0.24], { scroll: MID, sx: 1.2, ms: [140, 320] });
      layerImg(c, 'near', 1);
      // Lavablasen neben der Bühne (der Rest des Sees liegt hinter Block und HUD)
      const main = mainPlatform(smashStage(c.id));
      scene.time.addEvent({
        delay: 420,
        loop: true,
        callback: () => {
          const left = Math.random() < 0.5;
          const x = left ? rnd(4, main.x - 6) : rnd(main.x + main.w + 6, 476);
          const y = rnd(218, 232);
          const b = scene.add.circle(x, y, 3, 0xffc34a, 1).setStrokeStyle(1, 0xa8361a).setScale(0.2);
          L.add(b);
          scene.tweens.add({
            targets: b,
            scale: 1,
            duration: rnd(300, 600),
            onComplete: () => {
              for (const dx of [-1, 1]) {
                const d = scene.add.rectangle(x, y - 2, 1, 1, 0xffe08a);
                L.add(d);
                scene.tweens.add({ targets: d, x: x + dx * rnd(3, 6), y: y - rnd(5, 9), alpha: 0, duration: 260, ease: 'Quad.Out', onComplete: () => d.destroy() });
              }
              b.destroy();
            },
          });
        },
      });
    },
    front(c) {
      const { scene, L } = c;
      // Funken steigen aus der Lava auf
      for (let i = 0; i < 22; i++) {
        const e = scene.add.rectangle(0, 0, Math.random() < 0.3 ? 2 : 1, 1, [0xffb347, 0xff7a2a, 0xffe08a][i % 3], 1).setScrollFactor(0.85);
        L.add(e);
        const rise = () => {
          if (!e.active) return;
          const x = rnd(0, 480);
          e.setPosition(x, rnd(236, 262)).setAlpha(1);
          scene.tweens.add({ targets: e, y: rnd(20, 140), x: x + rnd(-24, 24), alpha: 0, duration: rnd(3200, 6200), delay: rnd(0, 2500), ease: 'Sine.Out', onComplete: rise });
        };
        rise();
      }
    },
  },
};

/** Regen als zwei bewegte Kachel-Ebenen (fern dünn, nah dichter) – fällt schräg nach links unten */
function rain(c: Ctx, f: number, seed: number, alpha: number, ms: number) {
  const key = ensureTex(c.scene, `smash_rain_${seed}`, () => A.rainPix(seed, f < 1 ? 26 : 16, alpha));
  const ts = c.scene.add.tileSprite(-60, -40, 600, 350, key).setOrigin(0, 0).setScrollFactor(f);
  c.L.add(ts);
  // Kachel 96 px: 3 Kacheln runter, 1 nach links = nahtlose Schleife
  c.scene.tweens.add({ targets: ts, tilePositionY: -288, tilePositionX: 96, duration: ms, repeat: -1 });
}
