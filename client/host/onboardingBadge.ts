import Phaser from 'phaser';
import { AV_H } from '../../shared/avatar';
import { Pix } from '../art/pix';
import { C } from '../art/palette';
import { ensureTex, txt } from './ui';

/**
 * „🎓 übt noch“ am TV: Wer am Handy gerade die Handy-Übung für neue Gäste macht (`PlayerPublic.onboarding`,
 * client/controller/onboarding.ts), bekommt in der Lobby eine kleine Sprechblase mit Doktorhut neben dem Kopf.
 * Die Blase hängt an der Figur (Container) und wandert mit ihr; dazu `onboardingLabel()` unter dem Namensschild.
 */

/** Farbe des Hinweises unter dem Namen (hell auf dem dunklen Hallenboden) */
export const ONBOARDING_INK = '#9fe39a';

function bubble(): Pix {
  // 1 px Rand rundum frei, damit die Kontur Platz hat
  const p = new Pix(21, 18);
  // Blase mit abgerundeten Ecken + Zipfel unten links (zeigt zum Kopf)
  p.rect(2, 1, 17, 13, C.paper).rect(1, 2, 19, 11, C.paper);
  p.rect(3, 14, 3, 1, C.paper).px(3, 15, C.paper);
  // Doktorhut: flaches Brett, Knopf, Kappe, goldene Quaste
  p.map(5, 3, ['....kkk....', '..kkkkkkk..', 'kkkkkGkkkkk', '..kkkkkkk.g', '...bbbbb..g', '...bbbbb.gg'], {
    k: '#2b2b38',
    b: '#454559',
    g: C.gold,
    G: C.gold,
  });
  p.outline(C.outline);
  return p;
}

/** Blase an die Figur hängen (`scale` = Maßstab der Figur, Füße bei y = 0) */
export function addOnboardingBadge(scene: Phaser.Scene, fig: Phaser.GameObjects.Container, scale: number) {
  const key = ensureTex(scene, 'onb_bubble', bubble);
  const y = -AV_H * scale + 4 * scale;
  const img = scene.add.image(5 * scale, y, key).setOrigin(0, 1);
  fig.add(img);
  scene.tweens.add({ targets: img, y: y - 2, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
  return img;
}

/** „übt noch“ unter dem Namensschild (kurz: „übt“, wo es eng ist) */
export function onboardingLabel(scene: Phaser.Scene, x: number, y: number, short = false) {
  return txt(scene, x, y, short ? 'übt' : 'übt noch', { color: ONBOARDING_INK });
}
