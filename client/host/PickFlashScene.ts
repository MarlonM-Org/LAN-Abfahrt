import Phaser from 'phaser';
import type { MiniKind } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { MINI_INFO, miniInspired } from '../../shared/games';
import { HALL, neonPanel } from '../art/arcadeHall';
import { sfx } from './sfx';
import { GOLD, ensureTex, fitText, txt } from './ui';

/** So lange steht die Kachel (ms), danach fliegt sie weg */
const HOLD_MS = 700;

/**
 * Arcade: Der VIP hat in der Lobby ein Spiel gestartet → die gewählte Kachel der TV-Spielauswahl kurz groß in der
 * Mitte, dann verschwindet sie. Läuft als Overlay ÜBER der Regelkarte bzw. Aufwärmrunde, die schon darunter startet
 * – der Ablauf wartet also nicht darauf (main.ts startet die Szene beim Wechsel Lobby → Spiel, sie beendet sich selbst).
 */
export class PickFlashScene extends Phaser.Scene {
  constructor() {
    super('pickflash');
  }

  create(data: { kind?: MiniKind }) {
    const info = data?.kind ? MINI_INFO[data.kind] : null;
    if (!info) return void this.scene.stop();
    const cx = WORLD.W / 2;
    const cy = WORLD.H / 2 - 6;
    const w = 300;
    const h = 64;
    const dim = this.add.rectangle(0, 0, WORLD.W, WORLD.H, 0x0c0918, 0.45).setOrigin(0).setAlpha(0);
    const card = this.add.container(cx, cy);
    card.add(this.add.image(0, 0, ensureTex(this, `neon_panel_${w}_${h}_pink`, () => neonPanel(w, h, HALL.neonPink))));
    card.add(txt(this, -w / 2 + 30, -1, info.icon, { size: 16, origin: [0.5, 0.5], shadow: false }).setScale(2));
    const insp = miniInspired(data.kind!);
    const title = txt(this, -w / 2 + 56, insp ? -8 : 0, info.title, { size: 16, origin: [0, 0.5], color: GOLD, align: 'left' });
    fitText(title, w - 66, 0.5);
    card.add(title);
    if (insp) card.add(fitText(txt(this, -w / 2 + 56, 12, insp, { origin: [0, 0.5], color: '#ffd6ea', align: 'left', shadow: false }), w - 66, 0.6));
    card.add(txt(this, 0, -h / 2 - 2, "LOS GEHT'S!", { origin: [0.5, 1], color: HALL.neonCyan }));
    card.setScale(0.4).setAlpha(0);
    sfx('whoosh', { vol: 0.5 });
    this.tweens.add({ targets: dim, alpha: 1, duration: 180 });
    this.tweens.add({ targets: card, scale: 1, alpha: 1, duration: 260, ease: 'Back.Out' });
    this.tweens.add({ targets: card, scale: 1.25, alpha: 0, delay: 260 + HOLD_MS, duration: 260, ease: 'Quad.In' });
    this.tweens.add({ targets: dim, alpha: 0, delay: 260 + HOLD_MS, duration: 300, onComplete: () => this.scene.stop() });
  }
}
