/**
 * Bogen-Arena: Ambient je Arena – reine Tweens, ohne Server, alles hinter den Figuren.
 *
 * - Burgruine im Nebel: Wolkenfetzen ziehen vor dem Mond, ab und zu eine Fledermaus, Nebelschwaden über dem
 *   Burggraben, flackernde Fackeln mit Funken
 * - Baumhaus-Dorf: Lichtstrahlen durchs Laub, schaukelnde Laternen, Glühwürmchen, fallende Blätter
 *
 * Die Szene legt drei Container in ihre Hintergrund-Ebene (hinter der Kulisse, zwischen Kulisse und Kacheln,
 * vor den Kacheln) und ruft `show(stage)` bei jedem Arenawechsel – dabei wird das alte Ambient abgeräumt.
 */
import Phaser from 'phaser';
import { BOGEN, BOGEN_STAGES } from '../../shared/bogen';
import { batPix, bogenLights, fireflyPix, fogPix, lanternPix, leafPix, rayPix, torchFlamePix, wispPix } from '../art/bogenKulisse';
import { ensureTex } from './ui';

type Container = Phaser.GameObjects.Container;
const AY = BOGEN.AY;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class BogenAmbient {
  private timers: Phaser.Time.TimerEvent[] = [];
  private counters: Phaser.Tweens.Tween[] = [];

  /**
   * @param far  zwischen Himmel und Kulisse
   * @param mid  zwischen Kulisse und Kacheln
   * @param near vor den Kacheln (über der Tageszeit, unter den Figuren)
   * @param day  Tageszeit-Overlay der Szene: nur im Baumhaus-Dorf (die Burgruine ist immer Nacht)
   */
  constructor(
    private scene: Phaser.Scene,
    private far: Container,
    private mid: Container,
    private near: Container,
    private day?: Phaser.GameObjects.Rectangle,
  ) {}

  show(stage: number) {
    this.clear();
    const burg = BOGEN_STAGES[stage]?.id === 'pool';
    this.day?.setVisible(!burg);
    if (burg) this.burg(stage);
    else this.baum(stage);
  }

  clear() {
    for (const t of this.timers) t.remove(false);
    for (const t of this.counters) t.stop();
    this.timers = [];
    this.counters = [];
    for (const L of [this.far, this.mid, this.near]) {
      for (const o of L.list) this.scene.tweens.killTweensOf(o);
      L.removeAll(true);
    }
  }

  // ---------------------------------------------------------------- Burgruine im Nebel

  private burg(stage: number) {
    const { scene } = this;
    // Wolkenfetzen (einer zieht immer wieder vor dem Mond vorbei)
    [[58, 1.3], [36, 1], [92, 1.1]].forEach(([y, s], i) => {
      const img = this.add(this.far, scene.add.image(rnd(0, 480), y, ensureTex(scene, `bogen_wisp${i}`, () => wispPix(5400 + i))).setScale(s).setAlpha(0.8));
      this.drift(img, rnd(3, 6), y, 4);
    });
    // Fledermäuse
    for (let i = 0; i < 2; i++) this.bat(i);
    // Nebelschwaden über dem Burggraben, ein dünner Schleier auf halber Höhe
    for (let i = 0; i < 6; i++) {
      const y = i < 4 ? rnd(AY + 196, AY + 238) : rnd(AY + 110, AY + 150);
      const img = this.add(this.mid, scene.add.image(rnd(-40, 520), y, ensureTex(scene, `bogen_fog${i % 3}`, () => fogPix(150, 26, 5500 + (i % 3)))).setAlpha(i < 4 ? rnd(0.7, 1) : 0.4).setScale(rnd(1, 1.5), 1));
      this.drift(img, rnd(4, 9), y, 3);
      scene.tweens.add({ targets: img, alpha: img.alpha * 0.55, duration: rnd(3000, 5000), yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    }
    // Bodennebel auch vor dem Mauerwerk (ganz unten, schwach)
    for (let i = 0; i < 3; i++) {
      const y = rnd(AY + 232, AY + 246);
      const img = this.add(this.near, scene.add.image(rnd(0, 480), y, ensureTex(scene, 'bogen_fogn', () => fogPix(150, 20, 5510))).setAlpha(0.45).setScale(1.4, 1));
      this.drift(img, rnd(5, 8), y, 2);
    }
    // Fackeln
    const frames = [0, 1, 2].map((f) => ensureTex(scene, `bogen_flame${f}`, () => torchFlamePix(f)));
    for (const lt of bogenLights(stage)) {
      const outer = this.add(this.near, scene.add.ellipse(lt.x, lt.y - 4, 34, 30, 0xff8a30, 0.16).setBlendMode(Phaser.BlendModes.ADD));
      const inner = this.add(this.near, scene.add.ellipse(lt.x, lt.y - 4, 13, 13, 0xffc060, 0.3).setBlendMode(Phaser.BlendModes.ADD));
      this.flicker(outer, [0.1, 0.22]);
      this.flicker(inner, [0.2, 0.38]);
      const flame = this.add(this.near, scene.add.image(lt.x, lt.y + 1, frames[0]).setOrigin(0.5, 1));
      let f = 0;
      this.timers.push(scene.time.addEvent({ delay: Math.round(rnd(95, 140)), loop: true, callback: () => flame.setTexture(frames[(f = (f + 1 + (Math.random() < 0.3 ? 1 : 0)) % 3)]) }));
      // Funken steigen auf
      this.timers.push(scene.time.addEvent({
        delay: Math.round(rnd(500, 1100)), loop: true, startAt: rnd(0, 500),
        callback: () => {
          if (Math.random() < 0.4) return;
          const sp = this.add(this.near, scene.add.rectangle(lt.x + rnd(-2, 2), lt.y - 8, 1, 1, Math.random() < 0.5 ? 0xffd27a : 0xff9a40, 1));
          scene.tweens.add({ targets: sp, x: sp.x + rnd(-5, 5), y: sp.y - rnd(10, 22), alpha: 0, duration: rnd(600, 1000), onComplete: () => sp.destroy() });
        },
      }));
    }
  }

  /** Fledermaus: flattert in Abständen quer übers Bild */
  private bat(i: number) {
    const { scene } = this;
    const keys = [0, 1].map((f) => ensureTex(scene, `bogen_bat${f}`, () => batPix(f)));
    const img = this.add(this.far, scene.add.image(-20, 60, keys[0]).setAlpha(0.9));
    let f = 0;
    this.timers.push(scene.time.addEvent({ delay: 90 + i * 15, loop: true, callback: () => img.setTexture(keys[(f = 1 - f)]) }));
    const fly = () => {
      if (!img.active) return;
      const ltr = Math.random() < 0.5;
      const y = rnd(AY + 18, AY + 90);
      img.setPosition(ltr ? -20 : 500, y).setFlipX(!ltr);
      scene.tweens.add({ targets: img, x: ltr ? 500 : -20, duration: rnd(5000, 8000), delay: rnd(4000, 14000), onComplete: fly });
      scene.tweens.add({ targets: img, y: y + rnd(-14, 14), duration: rnd(500, 900), yoyo: true, repeat: 8, ease: 'Sine.inOut' });
    };
    fly();
  }

  // ---------------------------------------------------------------- Baumhaus-Dorf

  private baum(stage: number) {
    const { scene } = this;
    // Lichtstrahlen durchs Laub (langsam pulsierend)
    const ray = ensureTex(scene, 'bogen_ray', rayPix);
    [[118, 0.9], [226, 1.2], [338, 0.8], [440, 1]].forEach(([x, s], i) => {
      const img = this.add(this.mid, scene.add.image(x, AY + 4, ray).setOrigin(0.5, 0).setAngle(-24).setScale(s, 1).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.5));
      scene.tweens.add({ targets: img, alpha: { from: 0.25, to: 0.75 }, duration: rnd(3500, 6000), yoyo: true, repeat: -1, ease: 'Sine.inOut', delay: i * 900 });
    });
    // Laternen: schaukeln leicht, warmes Licht
    const lantern = ensureTex(scene, 'bogen_lantern', lanternPix);
    bogenLights(stage).forEach((lt, i) => {
      const glow = this.add(this.near, scene.add.ellipse(lt.x, lt.y + 8, 30, 26, 0xffb850, 0.18).setBlendMode(Phaser.BlendModes.ADD));
      const core = this.add(this.near, scene.add.ellipse(lt.x, lt.y + 8, 11, 11, 0xffe090, 0.3).setBlendMode(Phaser.BlendModes.ADD));
      this.flicker(glow, [0.12, 0.22], [300, 700]);
      this.flicker(core, [0.22, 0.36], [300, 700]);
      const img = this.add(this.near, scene.add.image(lt.x, lt.y + 1, lantern).setOrigin(0.5, 0));
      scene.tweens.add({ targets: img, angle: { from: -5, to: 5 }, duration: rnd(1700, 2500), yoyo: true, repeat: -1, ease: 'Sine.inOut', delay: i * 280 });
    });
    // Glühwürmchen (vor allem unten, wo es dunkler wird)
    const ff = ensureTex(scene, 'bogen_firefly', fireflyPix);
    for (let i = 0; i < 14; i++) {
      const img = this.add(this.near, scene.add.image(rnd(24, 456), i < 10 ? rnd(AY + 120, AY + 236) : rnd(AY + 40, AY + 120), ff).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0));
      const wander = () => {
        if (!img.active) return;
        scene.tweens.add({
          targets: img, x: Phaser.Math.Clamp(img.x + rnd(-26, 26), 12, 468), y: Phaser.Math.Clamp(img.y + rnd(-16, 16), AY + 30, AY + 244),
          duration: rnd(1800, 3400), ease: 'Sine.inOut', onComplete: wander,
        });
      };
      wander();
      scene.tweens.add({ targets: img, alpha: { from: 0.1, to: 1 }, duration: rnd(700, 1400), yoyo: true, repeat: -1, delay: rnd(0, 3000), repeatDelay: rnd(300, 2200) });
    }
    // Fallende Blätter
    for (let i = 0; i < 7; i++) this.leaf(i);
  }

  /** Blatt segelt von oben herab (pendelnd und drehend), dann wieder von vorn */
  private leaf(i: number) {
    const { scene } = this;
    const img = this.add(this.near, scene.add.image(-10, -10, ensureTex(scene, `bogen_leaf${i % 4}`, () => leafPix(i % 4))).setAlpha(0.9));
    const fall = (first: boolean) => {
      if (!img.active) return;
      const x0 = rnd(30, 450);
      const amp = rnd(8, 18);
      const k = rnd(5, 9);
      const y0 = first ? rnd(AY + 12, AY + 200) : AY + 12;
      const tw = scene.tweens.addCounter({
        from: 0, to: 1, duration: rnd(9000, 15000) * ((272 - y0) / 250), delay: first ? 0 : rnd(500, 6000),
        onUpdate: (t) => {
          const v = t.getValue() ?? 0;
          img.setPosition(x0 + Math.sin(v * k) * amp, y0 + v * (272 - y0)).setAngle(Math.sin(v * k + 1) * 50);
        },
        onComplete: () => {
          this.counters = this.counters.filter((c) => c !== tw);
          fall(false);
        },
      });
      this.counters.push(tw);
    };
    fall(true);
  }

  // ---------------------------------------------------------------- Bausteine

  private add<T extends Phaser.GameObjects.GameObject>(L: Container, go: T): T {
    L.add(go);
    return go;
  }

  /** Langsam waagerecht ziehen (rechts raus, links wieder rein), dabei leicht auf und ab */
  private drift(img: Phaser.GameObjects.Image, speed: number, y: number, bob: number) {
    const { scene } = this;
    const w = img.displayWidth / 2 + 10;
    const go = () => {
      if (!img.active) return;
      scene.tweens.add({ targets: img, x: 480 + w, duration: ((480 + w - img.x) / speed) * 1000, onComplete: () => (img.setX(-w), go()) });
    };
    go();
    scene.tweens.add({ targets: img, y: y + bob, duration: rnd(2500, 4500), yoyo: true, repeat: -1, ease: 'Sine.inOut' });
  }

  /** Unruhiges Flackern (Alpha + Größe) */
  private flicker(go: Phaser.GameObjects.Ellipse, alpha: [number, number], ms: [number, number] = [90, 220]) {
    const step = () => {
      if (!go.active) return;
      this.scene.tweens.add({ targets: go, alpha: rnd(alpha[0], alpha[1]), scale: rnd(0.88, 1.1), duration: rnd(ms[0], ms[1]), onComplete: step });
    };
    step();
  }
}
