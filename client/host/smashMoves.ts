import Phaser from 'phaser';
import type { SmashFighter } from '../../shared/types';
import { SMASH } from '../../shared/smash';
import * as F from '../art/smashFiguren';
import type { Juice } from './juice';
import { sfx } from './sfx';
import { ensureTex } from './ui';

/**
 * Smash-Arena am TV: Haltung und Effekte der Spezialmoves von Flitz, Mira, Bolzen und Kniff sowie der Gadgets des
 * eigenen Avatars (der Finsterfürst hat seine eigenen in `SmashScene.drawFuerstMove`). Koordinaten relativ zu den
 * Füßen der Figur, Blick nach `f.face`. Partikel über `Juice`, Töne über `sfx`.
 */

/** Was die Zeichenfunktionen von der Szene brauchen */
export interface MoveScene {
  scene: Phaser.Scene;
  juice: Juice;
  /** Effekt-Ebene (Weltkoordinaten) */
  fxL: Phaser.GameObjects.Container;
}

/** Teil der Figur-Darstellung (`Fig` in SmashScene) */
export interface FigView {
  img: Phaser.GameObjects.Sprite;
  prop: Phaser.GameObjects.Image;
  swoosh: Phaser.GameObjects.Graphics;
  color: number;
  x: number;
  y: number;
  /** Takt für Spuren/Partikel */
  trailAt: number;
  /** Beginn des laufenden Moves (Szenen-Zeit) */
  atkAt: number;
}

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

/** Leuchtpunkt (Kugel, Glut) */
function glow(s: Phaser.GameObjects.Graphics, x: number, y: number, r: number, outer: number, inner: number, a = 1) {
  s.fillStyle(outer, 0.4 * a).fillCircle(x, y, r + 3);
  s.fillStyle(outer, 0.9 * a).fillCircle(x, y, r);
  s.fillStyle(inner, a).fillCircle(x, y, r * 0.45);
}

/** Alle paar ms ein Partikel – gibt true zurück, wenn es Zeit für das nächste ist */
function every(g: FigView, time: number, ms: number) {
  if (time - g.trailAt < ms) return false;
  g.trailAt = time;
  return true;
}

/** Haltung + Effekte des laufenden Spezialmoves (anim `spec`) */
export function drawCharMove(v: MoveScene, g: FigView, f: SmashFighter, time: number, H: number) {
  const img = g.img;
  const s = g.swoosh;
  const face = f.face;
  const since = time - g.atkAt;
  const S = SMASH.SCALE;
  switch (f.move) {
    // ------------------------------------------------ Flitz
    case 'schnitt': {
      // Tief nach vorn gelehnt, Windstreifen hinter ihm, Schnitt-Sichel vorn
      img.setAngle(face * 22).setX(face * 2);
      s.lineStyle(2, 0xdff6ff, 0.75);
      for (const [dy, len] of [[-0.3, 26], [-0.55, 34], [-0.8, 22]] as const) s.lineBetween(-face * 6, H * dy, -face * (6 + len), H * dy);
      s.lineStyle(3, 0xffffff, 0.9);
      s.beginPath();
      s.arc(face * 8, -H * 0.55, 13, Phaser.Math.DegToRad(face > 0 ? -60 : 120), Phaser.Math.DegToRad(face > 0 ? 60 : 240), false);
      s.strokePath();
      if (every(g, time, 45)) v.juice.burst(g.x - face * 8, g.y - H * 0.5, 'puff', 2);
      break;
    }
    case 'blink':
      // Auftauchen: kurzer Windwirbel um ihn (Verschwinden blendet die Szene über `vanish` aus)
      img.setAngle(Math.sin(time / 30) * 6);
      s.lineStyle(2, 0xdff6ff, Math.max(0, 0.9 - since / 400));
      s.strokeEllipse(0, -H / 2, 30, 38);
      break;
    case 'wirbel': {
      // Dreht sich um die eigene Achse, Windbögen kreisen um ihn
      const k = Math.cos(time / 35);
      img.setScale(S * Math.max(0.2, Math.abs(k)), S).setFlipX(k < 0 ? face > 0 : face < 0);
      const a0 = (time / 2.2) % 360;
      for (const off of [0, 180]) {
        s.lineStyle(3, 0xdff6ff, 0.8);
        s.beginPath();
        s.arc(0, -H / 2, 17, Phaser.Math.DegToRad(a0 + off), Phaser.Math.DegToRad(a0 + off + 110), false);
        s.strokePath();
        s.lineStyle(1, g.color, 0.9);
        s.beginPath();
        s.arc(0, -H / 2, 15, Phaser.Math.DegToRad(a0 + off + 20), Phaser.Math.DegToRad(a0 + off + 90), false);
        s.strokePath();
      }
      if (every(g, time, 70)) v.juice.burst(g.x, g.y - H / 2, 'puff', 2);
      break;
    }

    // ------------------------------------------------ Mira
    case 'kugel': {
      const tx = face * 12;
      const ty = -H * 0.66;
      if (f.charge !== undefined) {
        // Aufladen: Stab nach vorn, Kugel wächst, Funken werden angesogen
        const c = f.charge;
        img.setX(-face).setAngle(-face * 4);
        glow(s, tx, ty, 2 + c * 6 + Math.sin(time / 50) * 0.8, c >= 1 ? 0xffffff : 0xffd25e, 0xffffff);
        if (every(g, time, 60 - c * 25)) {
          const a = Math.random() * Math.PI * 2;
          const d = v.scene.add.rectangle(g.x + tx + Math.cos(a) * 20, g.y + ty + Math.sin(a) * 16, 2, 2, 0xffd25e, 1).setBlendMode(Phaser.BlendModes.ADD);
          v.fxL.add(d);
          v.scene.tweens.add({ targets: d, x: g.x + tx, y: g.y + ty, alpha: 0.3, duration: 200, onComplete: () => d.destroy() });
        }
        if (c >= 1 && Math.floor(time / 70) % 2) img.setTint(0xfff1b0);
      } else img.setX(-face * 2).setAngle(-face * 8);
      break;
    }
    case 'besen': {
      // Sitzt auf dem Besen, Sternenspur
      img.setY(-4).setAngle(face * -6);
      g.prop.setTexture(ensureTex(v.scene, 'smf_besen', F.besenPix)).setVisible(true).setOrigin(0.6, 0.5).setPosition(-face * 3, -5).setFlipX(face < 0).setAngle(face * -8);
      if (every(g, time, 50)) v.juice.burst(g.x - face * 16, g.y - 4, 'spark', 2);
      break;
    }
    case 'bann': {
      // Sternenring breitet sich aus
      const k = Math.min(1, since / 380);
      img.setAngle(0).setY(-1);
      s.lineStyle(3, 0xffd25e, 1 - k);
      s.strokeCircle(0, -H / 2, 8 + k * 26);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + time / 300;
        const r = 8 + k * 26;
        s.fillStyle(i % 2 ? 0xffffff : 0xfff1b0, 1 - k).fillRect(Math.cos(a) * r - 1.5, -H / 2 + Math.sin(a) * r - 1.5, 3, 3);
      }
      break;
    }

    // ------------------------------------------------ Bolzen
    case 'rfaust':
      if (since < 240) {
        // Ausholen: Arm zurück, Dampf
        img.setX(-face * 2).setAngle(-face * 7);
        if (every(g, time, 60)) v.juice.burst(g.x - face * 10, g.y - H * 0.6, 'smoke', 1);
      } else img.setX(face * 2).setAngle(face * 5);
      break;
    case 'ramme':
      if (since < 180) {
        // Anlauf: duckt sich, Dampf aus dem Rücken
        img.setScale(S * 1.06, S * 0.9).setX(-face * 2);
        if (every(g, time, 50)) v.juice.burst(g.x - face * 12, g.y - H * 0.8, 'smoke', 2);
      } else {
        img.setAngle(face * 14).setX(face * 2);
        s.lineStyle(2, 0xf4efe2, 0.7);
        for (const dy of [-0.25, -0.5, -0.75]) s.lineBetween(-face * 12, H * dy, -face * 30, H * dy);
        if (every(g, time, 40)) v.juice.burst(g.x - face * 12, g.y - 4, 'smoke', 1);
      }
      break;
    case 'duese': {
      // Fußdüsen: Flammen unter den Füßen
      const fl = 6 + Math.sin(time / 25) * 2 + Math.random() * 2;
      for (const dx of [-5, 5]) {
        s.fillStyle(0xf0973a, 0.9).fillTriangle(dx - 3, 0, dx + 3, 0, dx, fl + 4);
        s.fillStyle(0xffd25e, 1).fillTriangle(dx - 1.5, 0, dx + 1.5, 0, dx, fl);
      }
      if (every(g, time, 40)) v.juice.burst(g.x, g.y + 4, 'fire', 2);
      break;
    }
    case 'stampf':
      if (!f.ground) {
        // Sturzstampfer: Geschwindigkeitslinien über ihm
        img.setScale(S * 0.95, S * 1.05);
        s.lineStyle(2, 0xf4efe2, 0.7);
        for (const dx of [-8, 0, 8]) s.lineBetween(dx, -H - 4, dx, -H - 18);
      } else if (since < 220) img.setScale(S * 1.04, S * 0.94).setAngle(face * -4);
      else img.setScale(S * 1.12, S * 0.86);
      break;

    // ------------------------------------------------ Kniff
    case 'konter': {
      // Abwehrhaltung: pulsierender Schild-Bogen vorn, er glänzt
      const p = 0.5 + Math.sin(time / 45) * 0.3;
      img.setX(-face).setAngle(-face * 5);
      s.lineStyle(3, 0xffd0ea, p);
      s.beginPath();
      s.arc(face * 4, -H / 2, 16, Phaser.Math.DegToRad(face > 0 ? -70 : 110), Phaser.Math.DegToRad(face > 0 ? 70 : 250), false);
      s.strokePath();
      if (Math.floor(time / 60) % 2) img.setTint(0xfff6fb);
      break;
    }
    case 'ballon': {
      // Ballon in der Spielerfarbe zieht ihn hoch
      img.setAngle(Math.sin(time / 120) * 5);
      const key = ensureTex(v.scene, `smf_ballon_${g.color}`, () => F.ballonPix(hex(g.color)));
      g.prop.setTexture(key).setVisible(true).setOrigin(0.5, 1).setPosition(face * 3, -H + 2).setFlipX(false).setAngle(Math.sin(time / 160) * 6);
      break;
    }
    default:
      img.setX(face * 3).setAngle(face * 10);
  }
}

/** Ton beim Start eines Spezialmoves (Geschosse haben ihren eigenen beim Abfeuern) */
export function charMoveSound(f: SmashFighter, x: number) {
  switch (f.move) {
    case 'schnitt':
      sfx('whoosh', { x, pitch: 1.5 });
      break;
    case 'wirbel':
      sfx('whoosh', { x, pitch: 1.2 });
      sfx('whoosh', { x, pitch: 1.35, delay: 0.12 });
      break;
    case 'kugel':
      sfx('powerup', { x, pitch: 1.3, vol: 0.5 });
      break;
    case 'besen':
      sfx('jump', { x, pitch: 1.1 });
      sfx('whoosh', { x, pitch: 1, delay: 0.05 });
      break;
    case 'bann':
      sfx('powerup', { x, pitch: 1.7, vol: 0.7 });
      sfx('pop', { x, pitch: 0.8, delay: 0.08 });
      break;
    case 'rfaust':
      sfx('crack', { x, pitch: 0.6, vol: 0.6 });
      break;
    case 'ramme':
      sfx('whoosh', { x, pitch: 0.55 });
      sfx('crack', { x, pitch: 0.5, vol: 0.5, delay: 0.15 });
      break;
    case 'duese':
      sfx('whoosh', { x, pitch: 0.75 });
      sfx('boom', { x, pitch: 1.6, vol: 0.3 });
      break;
    case 'stampf':
      sfx('jump', { x, pitch: 0.5 });
      break;
    case 'konter':
      sfx('select', { x, pitch: 1.3, vol: 0.7 });
      break;
    case 'ballon':
      sfx('pop', { x, pitch: 1.8, vol: 0.6 });
      sfx('jump', { x, pitch: 1.3, delay: 0.05 });
      break;
  }
}

/** Gadget des eigenen Avatars (anim `spec`, Figur „Du“) */
export function drawGadget(v: MoveScene, g: FigView, f: SmashFighter, time: number, H: number) {
  const p = g.prop;
  const face = f.face;
  switch (f.special) {
    case 'rucksack':
      // Raketenrucksack auf dem Rücken: beim Steigen Flammen, beim Gleiten Rauchwölkchen
      p.setTexture(ensureTex(v.scene, 'smf_rucksack', F.rucksackPix)).setVisible(true).setOrigin(0.5, 0.5).setPosition(-face * 7, -H * 0.55).setFlipX(face < 0).setAngle(0);
      if (f.vy < -60) {
        const fl = 5 + Math.random() * 4;
        g.swoosh.fillStyle(0xf0973a, 0.9).fillTriangle(-face * 7 - 4, -H * 0.3, -face * 7 + 4, -H * 0.3, -face * 7, -H * 0.3 + fl + 4);
        g.swoosh.fillStyle(0xffd25e, 1).fillTriangle(-face * 7 - 2, -H * 0.3, -face * 7 + 2, -H * 0.3, -face * 7, -H * 0.3 + fl);
        if (every(g, time, 40)) v.juice.burst(g.x - face * 7, g.y - H * 0.2, 'fire', 2);
      } else if (every(g, time, 120)) v.juice.burst(g.x - face * 7, g.y - H * 0.25, 'smoke', 1);
      break;
    case 'amboss':
      // Amboss unter den Füßen, die Figur in Sprunghaltung
      p.setTexture(ensureTex(v.scene, 'smf_amboss', F.ambossPix)).setVisible(true).setOrigin(0.5, 0).setPosition(0, -2).setFlipX(face < 0).setAngle(0);
      g.img.setY(-8);
      if (f.vy > 300) {
        g.swoosh.lineStyle(2, 0xf4efe2, 0.6);
        for (const dx of [-7, 0, 7]) g.swoosh.lineBetween(dx, -H - 2, dx, -H - 16);
      }
      break;
    case 'blaeser':
      p.setTexture(ensureTex(v.scene, 'smf_blaeser', F.blaeserPix)).setVisible(true).setOrigin(0.3, 0.5).setPosition(face * 5, -H * 0.5).setFlipX(face < 0).setAngle(0);
      g.img.setX(-face).setAngle(-face * 4);
      break;
    case 'blitz':
      p.setTexture(ensureTex(v.scene, 'smf_kamera', F.kameraPix)).setVisible(true).setOrigin(0.5, 0.5).setPosition(face * 9, -H * 0.64).setFlipX(face < 0).setAngle(0);
      break;
    default:
      g.img.setX(face * 3).setAngle(face * 10);
  }
}

/** Strahl-Angriffe des eigenen Avatars: Laubbläser (Windstrahl mit Blättern) und Blitzlicht (greller Lichtkegel) */
export function drawBeam(gfx: Phaser.GameObjects.Graphics, b: { type: 'blaeser' | 'blitz'; x: number; y: number; w: number; face: 1 | -1 }, time: number) {
  const x0 = b.face > 0 ? b.x : b.x - b.w;
  if (b.type === 'blaeser') {
    for (let i = 0; i < 3; i++) {
      const y = b.y - 4 + i * 4;
      const off = ((time / 4 + i * 13) % 14) * b.face;
      for (let x = 0; x < b.w; x += 14) gfx.fillStyle(0xf4efe2, 0.75).fillRect(x0 + ((x + off + b.w) % b.w), y, 8, 1.5);
    }
    for (let i = 0; i < 5; i++) gfx.fillStyle([0x9ad65a, 0xf0973a, 0xe8b84a][i % 3], 1).fillRect(x0 + Math.random() * b.w, b.y - 6 + Math.random() * 12, 2, 2);
  } else {
    const xs = b.face > 0 ? x0 : x0 + b.w;
    const xe = b.face > 0 ? x0 + b.w : x0;
    gfx.fillStyle(0xfff6c8, 0.55).fillTriangle(xs, b.y - 2, xe, b.y - 14, xe, b.y + 14);
    gfx.fillStyle(0xffffff, 0.85).fillTriangle(xs, b.y - 1, xe, b.y - 7, xe, b.y + 7);
    for (let i = 0; i < 4; i++) gfx.fillStyle(0xffffff, 1).fillRect(x0 + Math.random() * b.w, b.y - 8 + Math.random() * 16, 2, 2);
  }
}
