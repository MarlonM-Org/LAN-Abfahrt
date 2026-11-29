/**
 * Boule (TV): bewegte Kulisse des Dorfplatzes – Platanenkronen, die leise rascheln, fallende Blätter,
 * wandernde Laubschatten, plätschernder Brunnen, Gäste im Café, Mauersegler, eine Taube auf der Mauer
 * und abends Lichterkette, Laterne und warmes Licht aus dem Café. Reine Tweens, ohne Server.
 *
 * Tiefen: Hintergrund −1000 · Kulisse −975 … −958 (unter dem Tageszeit-Overlay bei −950, wird also
 * mit abgedunkelt) · Lampenlicht −945 (additiv darüber) · Spielgeschehen ab 1.
 */
import Phaser from 'phaser';
import type { GameState } from '../../shared/types';
import { randomLook } from '../../shared/avatar';
import {
  BOULE_CAFE,
  BOULE_CROWN_Y,
  BOULE_FOUNTAIN,
  BOULE_LANTERN,
  BOULE_TREES,
  bouleLeaf,
  cafeBulbs,
  cafeFront,
  dappleShadow,
  fountainJet,
  glow,
  pigeon,
  platane,
  swift,
} from '../art/boule';
import { ensureTex } from './ui';
import { ensureAvatar } from './textures';
import { timeOfDay, twinkle } from './ambient';
import { bus } from './store';

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];

const D = { dapple: -975, fountain: -972, pigeon: -970, guests: -968, cafe: -966, swifts: -964, crowns: -962, sparkle: -961, leaves: -958, light: -945 };

/** Kulisse aufbauen (in `create()`); `cheer()` lässt die Café-Gäste jubeln */
export function bouleKulisse(scene: Phaser.Scene) {
  crowns(scene);
  dapples(scene);
  fountainWater(scene);
  const guests = cafe(scene);
  leaves(scene);
  swifts(scene);
  pigeonOnWall(scene);
  nightLights(scene);
  return { cheer: guests.cheer };
}

// ---------------------------------------------------------------- Platanen

function crowns(scene: Phaser.Scene) {
  for (const t of BOULE_TREES) {
    const key = ensureTex(scene, `boule_platane_${t.seed}_${t.w}`, () => platane(t.seed, t.w));
    const img = scene.add.image(t.x, BOULE_CROWN_Y, key).setOrigin(0.5, 1).setDepth(D.crowns);
    // Rascheln: die Krone wiegt sich ein halbes Pixel hin und her
    scene.tweens.add({ targets: img, x: t.x + 0.5, duration: rnd(1600, 2400), yoyo: true, repeat: -1, ease: 'Sine.inOut', delay: rnd(0, 1200) });
    scene.tweens.add({ targets: img, scaleY: 1.015, duration: rnd(2600, 3400), yoyo: true, repeat: -1, ease: 'Sine.inOut', delay: rnd(0, 1500) });
    // Sonnenlicht blitzt zwischen den Blättern
    twinkle(scene, { n: 4, x: [t.x - t.w * 0.32, t.x + t.w * 0.2], y: [4, 22], color: 0xe4ec8a, depth: D.sparkle });
  }
}

/** Laubschatten auf Pflaster und Kies, die sich im Abendwind leicht verschieben */
function dapples(scene: Phaser.Scene) {
  // In einem Container, damit sie abends (ohne Sonne) ausblenden – siehe nightLights()
  const layer = scene.add.container(0, 0).setDepth(D.dapple).setName('boule_dapples');
  const spots: [number, number][] = [];
  for (const t of BOULE_TREES) spots.push([t.x + 4, 64], [t.x + 26, 78]);
  spots.push([20, 258], [460, 262]);
  spots.forEach(([x, y], i) => {
    const key = ensureTex(scene, `boule_dapple_${i % 4}`, () => dappleShadow(40 + (i % 4)));
    const img = scene.add.image(x, y, key).setAlpha(0.09).setFlipX(i % 2 === 1);
    layer.add(img);
    scene.tweens.add({ targets: img, x: x + rnd(2, 4), y: y + rnd(-1, 1), duration: rnd(2800, 4600), yoyo: true, repeat: -1, ease: 'Sine.inOut', delay: rnd(0, 2000) });
    scene.tweens.add({ targets: img, alpha: 0.05, duration: rnd(1800, 3000), yoyo: true, repeat: -1, ease: 'Sine.inOut', delay: rnd(0, 2000) });
  });
}

// ---------------------------------------------------------------- Brunnen

function fountainWater(scene: Phaser.Scene) {
  const keys = [0, 1, 2].map((f) => ensureTex(scene, `boule_jet${f}`, () => fountainJet(f)));
  const { x } = BOULE_FOUNTAIN;
  const img = scene.add.image(x - 17, 38, keys[0]).setOrigin(0, 0).setDepth(D.fountain);
  let f = 0;
  scene.time.addEvent({ delay: 150, loop: true, callback: () => img.setTexture(keys[(f = (f + 1) % 3)]) });
  twinkle(scene, { n: 5, x: [x - 13, x + 13], y: [49, 52], color: 0xeafaff, depth: D.fountain + 1 });
}

// ---------------------------------------------------------------- Café

function cafe(scene: Phaser.Scene) {
  const front = cafeFront();
  scene.add.image(front.x, front.y, ensureTex(scene, 'boule_cafe_front', () => front.pix)).setOrigin(0, 0).setDepth(D.cafe);
  // Gäste sitzen hinter den Tischen: nur Kopf und Oberkörper (Avatar oben abgeschnitten)
  const seats = BOULE_CAFE.tables.map((tx, i) => tx + (i % 2 ? 5 : -5));
  const guests = seats.map((sx, i) => {
    const img = scene.add.image(sx, BOULE_CAFE.tableTop - 14, ensureAvatar(scene, randomLook())).setOrigin(0.5, 0).setDepth(D.guests);
    img.setCrop(0, 0, 16, 17).setFlipX(i % 2 === 1);
    // Ab und zu ein Schluck (kurz nach vorn beugen)
    scene.time.addEvent({
      delay: rnd(3500, 6500), loop: true,
      callback: () => {
        if (Math.random() < 0.5) scene.tweens.add({ targets: img, y: img.getData('y0') + 1, duration: 260, yoyo: true, hold: 500, ease: 'Sine.inOut' });
      },
    });
    img.setData('y0', img.y);
    return img;
  });
  return {
    cheer() {
      guests.forEach((img, i) => {
        const y0 = img.getData('y0') as number;
        scene.tweens.killTweensOf(img);
        img.setY(y0);
        scene.tweens.add({ targets: img, y: y0 - 3, duration: 150, yoyo: true, repeat: 1, delay: i * 70, ease: 'Quad.Out', onComplete: () => img.setY(y0) });
      });
    },
  };
}

// ---------------------------------------------------------------- Blätter, Vögel

/** Platanenblätter segeln von den Kronen herunter, bleiben kurz liegen und verblassen */
function leaves(scene: Phaser.Scene) {
  const keys = [0, 1, 2].map((k) => ensureTex(scene, `boule_leaf${k}`, () => bouleLeaf(k)));
  let alive = 0;
  const drop = () => {
    if (alive < 7) {
      alive++;
      const t = pick(BOULE_TREES);
      const x0 = t.x + rnd(-t.w * 0.35, t.w * 0.35);
      const y0 = rnd(16, 34);
      const y1 = rnd(56, 128);
      const dx = rnd(6, 28);
      const ph = rnd(0, Math.PI * 2);
      const leaf = scene.add.image(x0, y0, pick(keys)).setDepth(D.leaves);
      const v = { u: 0 };
      scene.tweens.add({
        targets: v, u: 1, duration: (y1 - y0) * rnd(55, 80), ease: 'Sine.in',
        onUpdate: () => {
          const w = Math.sin(v.u * Math.PI * 4 + ph);
          leaf.setPosition(x0 + dx * v.u + w * 3, y0 + (y1 - y0) * v.u).setAngle(w * 35);
        },
        onComplete: () => {
          leaf.setAngle(rnd(-40, 40));
          scene.tweens.add({ targets: leaf, alpha: 0, delay: rnd(2500, 5000), duration: 700, onComplete: () => (leaf.destroy(), alive--) });
        },
      });
    }
    scene.time.delayedCall(rnd(1400, 3200), drop);
  };
  scene.time.delayedCall(rnd(300, 1200), drop);
}

/** Mauersegler: kleine Schwärme schießen über den Abendhimmel (hinter den Kronen) */
function swifts(scene: Phaser.Scene) {
  const keys = [0, 1].map((f) => ensureTex(scene, `boule_swift${f}`, () => swift(f)));
  const flock = () => {
    const ltr = Math.random() < 0.5;
    const n = 2 + Math.floor(Math.random() * 2);
    const yBase = rnd(2, 12);
    for (let i = 0; i < n; i++) {
      const img = scene.add.image(ltr ? -12 - i * 14 : 492 + i * 14, yBase + rnd(-2, 4), keys[0]).setDepth(D.swifts);
      let f = 0;
      const flap = scene.time.addEvent({ delay: 80 + i * 10, loop: true, callback: () => img.setTexture(keys[(f = 1 - f)]) });
      const y = img.y;
      const v = { u: 0 };
      const ph = rnd(0, Math.PI * 2);
      const x0 = img.x;
      const x1 = ltr ? 500 + i * 14 : -20 - i * 14;
      scene.tweens.add({
        targets: v, u: 1, duration: rnd(3200, 4200), delay: i * rnd(80, 200),
        onUpdate: () => img.setPosition(x0 + (x1 - x0) * v.u, y + Math.sin(v.u * Math.PI * 3 + ph) * 5),
        onComplete: () => (flap.remove(), img.destroy()),
      });
    }
    scene.time.delayedCall(rnd(7000, 16000), flock);
  };
  scene.time.delayedCall(rnd(1500, 5000), flock);
}

/** Taube auf der Feldmauer: pickt, trippelt, fliegt ab und zu weg und kommt wieder */
function pigeonOnWall(scene: Phaser.Scene) {
  const keys = [0, 1, 2, 3].map((f) => ensureTex(scene, `boule_pigeon${f}`, () => pigeon(f)));
  const wallY = 63;
  const img = scene.add.image(rnd(40, 150), wallY, keys[0]).setOrigin(0.5, 1).setDepth(D.pigeon);
  let flapEv: Phaser.Time.TimerEvent | null = null;
  const flapping = (on: boolean) => {
    flapEv?.remove();
    flapEv = null;
    if (!on) return img.setTexture(keys[0]);
    let f = 0;
    flapEv = scene.time.addEvent({ delay: 90, loop: true, callback: () => img.setTexture(keys[2 + (f = 1 - f)]) });
    return img;
  };
  const step = () => {
    if (!img.active) return;
    const roll = Math.random();
    if (roll < 0.45) {
      // picken
      img.setTexture(keys[1]);
      scene.time.delayedCall(rnd(180, 320), () => img.active && img.setTexture(keys[0]));
      scene.time.delayedCall(rnd(700, 1600), step);
    } else if (roll < 0.9) {
      // ein paar Schritte trippeln
      const dir = img.x < 40 ? 1 : img.x > 300 ? -1 : Math.random() < 0.5 ? -1 : 1;
      img.setFlipX(dir < 0);
      const n = 2 + Math.floor(Math.random() * 4);
      scene.tweens.add({ targets: img, x: img.x + dir * n * 2, duration: n * 160, ease: 'Linear', onComplete: step });
      scene.tweens.add({ targets: img, y: wallY - 1, duration: 80, yoyo: true, repeat: n - 1 });
    } else {
      // wegfliegen (unter die Kronen) und später woanders landen
      const dir = img.x < 160 ? -1 : 1;
      img.setFlipX(dir < 0);
      flapping(true);
      scene.tweens.add({
        targets: img, x: img.x + dir * 140, y: -10, duration: 1600, ease: 'Quad.In',
        onComplete: () => {
          scene.time.delayedCall(rnd(6000, 14000), () => {
            if (!img.active) return;
            const land = rnd(30, 310);
            img.setPosition(land + (land < 160 ? -120 : 120), -10).setFlipX(land >= 160);
            scene.tweens.add({ targets: img, x: land, y: wallY, duration: 1500, ease: 'Quad.Out', onComplete: () => (flapping(false), step()) });
          });
        },
      });
    }
  };
  scene.time.delayedCall(rnd(500, 1500), step);
}

// ---------------------------------------------------------------- Abendlicht

/** Lichterkette an der Markise, Laterne, Licht aus dem Café – blenden mit der Tageszeit ein */
function nightLights(scene: Phaser.Scene) {
  const add = <T extends Phaser.GameObjects.Components.BlendMode & Phaser.GameObjects.Components.Depth & Phaser.GameObjects.Components.AlphaSingle>(o: T) =>
    o.setBlendMode(Phaser.BlendModes.ADD).setDepth(D.light).setAlpha(0);
  const bulb = ensureTex(scene, 'boule_glow4', () => glow(4));
  const lamp = ensureTex(scene, 'boule_glow12', () => glow(12, '#ffcf7a'));
  const lights: { o: Phaser.GameObjects.Components.AlphaSingle; a: number }[] = [];
  for (const bx of cafeBulbs()) lights.push({ o: add(scene.add.image(bx + 0.5, BOULE_CAFE.valanceY + 4.5, bulb)), a: 0.95 });
  lights.push({ o: add(scene.add.image(BOULE_LANTERN.x + 0.5, BOULE_LANTERN.y, lamp)), a: 0.9 });
  const w = BOULE_CAFE.x1 - BOULE_CAFE.x0 - 6;
  lights.push({ o: add(scene.add.rectangle(BOULE_CAFE.x0 + 3, BOULE_CAFE.valanceY + 1, w, 43 - BOULE_CAFE.valanceY, 0xff9a40).setOrigin(0, 0)), a: 0.35 });
  lights.push({ o: add(scene.add.ellipse((BOULE_CAFE.x0 + BOULE_CAFE.x1) / 2, 53, w + 20, 14, 0xffb860)), a: 0.16 });
  // Laternenlicht auf dem Platz: der Kies bleibt abends warm statt grau
  const pool = ensureTex(scene, 'boule_lightpool', () => {
    const c = document.createElement('canvas');
    c.width = 480;
    c.height = 230;
    const g = c.getContext('2d')!;
    g.translate(240, 115);
    g.scale(1, 230 / 480);
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, 240);
    grad.addColorStop(0, 'rgba(255,194,122,1)');
    grad.addColorStop(0.5, 'rgba(255,194,122,0.6)');
    grad.addColorStop(1, 'rgba(255,194,122,0)');
    g.fillStyle = grad;
    g.fillRect(-240, -240, 480, 480);
    return c;
  });
  lights.push({ o: add(scene.add.image(241, 162, pool)), a: 0.17 });
  // Glühbirnen flackern ganz leicht
  lights.slice(0, cafeBulbs().length).forEach((l, i) => {
    scene.time.addEvent({ delay: 1400 + i * 170, loop: true, callback: () => (l.a = rnd(0.8, 1)) });
  });

  const night = { k: 0 };
  const shadows = scene.children.getByName('boule_dapples') as Phaser.GameObjects.Container | null;
  const apply = () => {
    lights.forEach((l) => l.o.setAlpha(night.k * l.a));
    shadows?.setAlpha(1 - night.k * 0.8);
  };
  scene.events.on(Phaser.Scenes.Events.UPDATE, apply);
  let target = -1;
  let tween: Phaser.Tweens.Tween | null = null;
  const set = (t: number) => {
    const k = Phaser.Math.Clamp((t - 0.78) / 0.17, 0, 1);
    if (k === target) return;
    const first = target < 0;
    target = k;
    tween?.stop();
    if (first) night.k = k;
    else tween = scene.tweens.add({ targets: night, k, duration: 2500, ease: 'Sine.inOut' });
  };
  const onState = (s: GameState) => set(s.timeOfDay ?? 0.35);
  bus.on('state', onState);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    bus.off('state', onState);
    scene.events.off(Phaser.Scenes.Events.UPDATE, apply);
  });
  set(timeOfDay());
}
