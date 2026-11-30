import Phaser from 'phaser';
import { GARDEN_ARCHES, GARDEN_FLY_SPOTS, GARDEN_FOUNTAIN, GARDEN_LANTERNS, GARDEN_WINDOWS, fountainJet, roseArch } from '../art/schlossgarten';
import { ensureTex } from './ui';

/**
 * Dezentes Nacht-Ambiente für den Schlossgarten der Phantom-Jagd (TV): flackernde Laternen und Fenster,
 * plätschernder Springbrunnen mit Wellenringen, Glühwürmchen über den Hecken, Bodennebel – plus die
 * Rosenbögen als Sprites mit Tiefe (wer dahinter steht, verschwindet halb darunter).
 * Alles nur Optik: liegt unter den Figuren (Nebel/Licht) bzw. ist nach y sortiert (Bögen, Fontäne).
 * Pro `create()` neu anlegen – hält keinen Zustand über einen Szenen-Neustart.
 */
export class GardenAmbient {
  private lamps: { head: Phaser.GameObjects.Arc; pool: Phaser.GameObjects.Ellipse; phase: number; speed: number }[] = [];
  private windows: { r: Phaser.GameObjects.Rectangle; phase: number }[] = [];
  private flies: { dot: Phaser.GameObjects.Rectangle; glow: Phaser.GameObjects.Arc; x: number; y: number; phase: number; sx: number; sy: number }[] = [];
  private fog: { img: Phaser.GameObjects.Image; vx: number }[] = [];
  private jet: Phaser.GameObjects.Image;
  private jetFrame = 0;
  private nextJet = 0;
  private nextRipple = 0;
  private last = 0;

  constructor(private scene: Phaser.Scene) {
    const add = scene.add;
    // Bodennebel: große, sehr blasse Schwaden, ziehen langsam nach rechts
    const fogKey = ensureTex(scene, 'fg_fog', fogTexture);
    for (let i = 0; i < 7; i++) {
      const img = add
        .image(Phaser.Math.Between(-40, 500), 40 + i * 33 + Phaser.Math.Between(-8, 8), fogKey)
        .setScale(Phaser.Math.FloatBetween(1.6, 2.4), Phaser.Math.FloatBetween(1.1, 1.5))
        .setAlpha(Phaser.Math.FloatBetween(0.08, 0.13))
        .setTint(0xc4d4ff)
        .setDepth(-950);
      this.fog.push({ img, vx: Phaser.Math.FloatBetween(2.5, 6) });
    }
    // Laternen: Lichtkegel am Boden + Schein ums Glas (additiv, flackern)
    for (const l of GARDEN_LANTERNS) {
      const pool = add.ellipse(l.bx, l.by + 2, 54, 30, 0xffb860, 0.07).setBlendMode(Phaser.BlendModes.ADD).setDepth(-940);
      const head = add.circle(l.x, l.y, 6, 0xffd27a, 0.3).setBlendMode(Phaser.BlendModes.ADD).setDepth(-920);
      this.lamps.push({ head, pool, phase: Math.random() * 10, speed: Phaser.Math.FloatBetween(0.8, 1.3) });
    }
    // Erleuchtete Fenster der Schlossfassade
    for (const [x, y, w, h, on] of GARDEN_WINDOWS) {
      if (!on) continue;
      const r = add.rectangle(x + w / 2, y + h / 2, w + 4, h + 4, 0xffb050, 0.15).setBlendMode(Phaser.BlendModes.ADD).setDepth(-920);
      this.windows.push({ r, phase: Math.random() * 10 });
    }
    // Glühwürmchen über den Hecken (nicht auf den Wegen – keine Verwechslung mit Fußspuren)
    GARDEN_FLY_SPOTS.forEach((s, i) => {
      const glow = add.circle(s.x, s.y, 3, 0xd8ff6a, 0.25).setBlendMode(Phaser.BlendModes.ADD).setDepth(800);
      const dot = add.rectangle(s.x, s.y, 1, 1, 0xf2ffb0).setDepth(801);
      this.flies.push({ dot, glow, x: s.x, y: s.y, phase: i * 1.7 + Math.random(), sx: Phaser.Math.FloatBetween(5, 9), sy: Phaser.Math.FloatBetween(3, 6) });
    });
    // Rosenbögen mit Tiefe (Unterkante = Bezugspunkt)
    const archKey = ensureTex(scene, 'fg_arch', roseArch);
    for (const a of GARDEN_ARCHES) add.image(a.x, a.y, archKey).setOrigin(0.5, 1).setDepth(a.y);
    // Fontäne (drei Bilder im Wechsel), Tiefe = Oberkante der Schale
    const f = GARDEN_FOUNTAIN;
    for (let i = 0; i < 3; i++) ensureTex(scene, `fg_jet${i}`, () => fountainJet(i));
    this.jet = add.image(f.cx, f.cy - 4, 'fg_jet0').setOrigin(0.5, 1).setDepth(f.cy - 6);
  }

  update(now: number) {
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    const t = now / 1000;
    for (const f of this.fog) {
      f.img.x += f.vx * dt;
      if (f.img.x - f.img.displayWidth / 2 > 490) f.img.x = -f.img.displayWidth / 2 - 10;
    }
    for (const l of this.lamps) {
      const k = 0.86 + 0.08 * Math.sin(t * 7.3 * l.speed + l.phase) + 0.06 * Math.sin(t * 17.1 * l.speed + l.phase * 2.3);
      l.head.setAlpha(0.3 * k).setScale(0.95 + 0.1 * k);
      l.pool.setAlpha(0.07 * k);
    }
    for (const w of this.windows) w.r.setAlpha(0.12 + 0.05 * Math.sin(t * 2.1 + w.phase) + 0.02 * Math.sin(t * 9.7 + w.phase));
    for (const fl of this.flies) {
      const x = fl.x + Math.sin(t * 0.7 + fl.phase) * fl.sx + Math.sin(t * 1.9 + fl.phase * 2) * 2;
      const y = fl.y - 4 + Math.cos(t * 0.9 + fl.phase) * fl.sy;
      const blink = Math.max(0, Math.sin(t * 1.6 + fl.phase * 3));
      const a = blink * blink;
      fl.dot.setPosition(Math.round(x), Math.round(y)).setAlpha(0.25 + 0.75 * a);
      fl.glow.setPosition(x, y).setAlpha(0.28 * a);
    }
    if (now > this.nextJet) {
      this.nextJet = now + 110;
      this.jetFrame = (this.jetFrame + 1) % 3;
      this.jet.setTexture(`fg_jet${this.jetFrame}`);
    }
    if (now > this.nextRipple) {
      this.nextRipple = now + Phaser.Math.Between(380, 700);
      this.ripple();
    }
  }

  /** Wellenring im Becken, wo die Tropfen auftreffen */
  private ripple() {
    const f = GARDEN_FOUNTAIN;
    const ang = Math.random() * Math.PI * 2;
    const x = f.cx + Math.cos(ang) * Phaser.Math.Between(13, 26);
    const y = f.cy + 4 + Math.sin(ang) * Phaser.Math.Between(6, 11);
    if (x < f.x0 + 9 || x > f.x0 + f.w - 9 || y < f.y0 + 9 || y > f.y0 + f.h - 9) return;
    const ring = this.scene.add.ellipse(x, y, 6, 2.5).setStrokeStyle(1, 0xc4dcec, 0.55).setDepth(-930);
    this.scene.tweens.add({ targets: ring, scaleX: 2.8, scaleY: 2.4, alpha: 0, duration: 1000, ease: 'Quad.Out', onComplete: () => ring.destroy() });
  }
}

/** Weiche Nebelschwade (weiß, wird eingefärbt) */
function fogTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 24;
  const g = c.getContext('2d')!;
  // Kreis-Verlauf, durch scale(1, 0.4) zur flachen Ellipse gestaucht
  const grad = g.createRadialGradient(32, 30, 2, 32, 30, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.save();
  g.scale(1, 0.4);
  g.fillRect(0, 0, 64, 60);
  g.restore();
  return c;
}
