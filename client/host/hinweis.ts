import Phaser from 'phaser';
import type { MiniKind } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { Pix } from '../art/pix';
import { C } from '../art/palette';
import { pictoRow } from './howto';
import { GOLD, LIGHT, ensureTex, txt } from './ui';

/**
 * Text-Diät im Spiel (Marlon: „Visuelle Erklärungen sind viel besser als Texte, die liest keiner“):
 * Hinweise als Symbol + Zahl/Stichwort statt Satz und Pfeile an die Stelle im Bild – Vorbild sind die
 * Schilder der Wasserbomben-Schlacht (#107). Gleiche Optik wie die Steuer-Zeilen der Regelkarte
 * (dunkle Leiste, Rand), damit Regelkarte, Spiel und Handy dasselbe Vokabular sprechen.
 */

/** Ein Fakt: Symbol (Emoji) + kurzes Stichwort/Zahl (≤ 16 Zeichen) */
export type Fact = readonly [icon: string, text?: string];

const CHIP_H = 18;
const CHIP_GAP = 5;
const FILL = 0x3b2a22;
const EDGE = 0x8d5629;

/** Ein dunkler Chip „Symbol + Stichwort“ (linke Kante bei 0, Mitte bei 0) */
function chip(scene: Phaser.Scene, f: Fact, edge: number) {
  const icon = txt(scene, 0, 0, f[0], { size: 16, origin: [0.5, 0.5], shadow: false }).setScale(0.62);
  const label = f[1] ? txt(scene, 0, 0, f[1], { color: LIGHT, origin: [0, 0.5] }) : null;
  const iw = Math.max(12, icon.displayWidth);
  const w = Math.ceil(4 + iw + (label ? 3 + label.width : 0) + 5);
  const bg = scene.add.rectangle(0, -CHIP_H / 2, w, CHIP_H, FILL, 0.94).setOrigin(0, 0).setStrokeStyle(1, edge);
  icon.setPosition(4 + iw / 2, 1);
  label?.setPosition(4 + iw + 3, 0.5);
  return { parts: [bg, icon, ...(label ? [label] : [])] as Phaser.GameObjects.GameObject[], w };
}

/**
 * Reihe(n) dunkler Chips „Symbol + Stichwort“, waagerecht mittig um `cx`, erste Zeile mittig bei `y`.
 * Passt eine Reihe nicht in `maxW`, bricht sie um. Liefert die Objekte (für Container/Layer) und die Höhe.
 */
export function factChips(scene: Phaser.Scene, facts: readonly Fact[], cx: number, y: number, opts: { maxW?: number; edge?: number } = {}) {
  const maxW = opts.maxW ?? 440;
  const edge = opts.edge ?? EDGE;
  const chips = facts.map((f) => chip(scene, f, edge));
  const rows: (typeof chips)[] = [[]];
  let rw = 0;
  for (const c of chips) {
    const row = rows[rows.length - 1];
    if (row.length && rw + CHIP_GAP + c.w > maxW) {
      rows.push([c]);
      rw = c.w;
    } else {
      row.push(c);
      rw += (row.length > 1 ? CHIP_GAP : 0) + c.w;
    }
  }
  const objs: Phaser.GameObjects.GameObject[] = [];
  rows.forEach((row, ri) => {
    const width = row.reduce((a, c) => a + c.w, 0) + CHIP_GAP * (row.length - 1);
    let x = Math.round(cx - width / 2);
    const ry = y + ri * (CHIP_H + 4);
    for (const c of row) {
      for (const p of c.parts) {
        const o = p as Phaser.GameObjects.Components.Transform & Phaser.GameObjects.GameObject;
        o.x += x;
        o.y += ry;
        objs.push(p);
      }
      x += c.w + CHIP_GAP;
    }
  });
  return { objs, height: rows.length * CHIP_H + (rows.length - 1) * 4 };
}

/**
 * Kompakte Spielkarte statt Erklärsätzen (z. B. in der Intro-Phase eines Spiels, nach der Regelkarte):
 * Ziel-Piktogramme der Regelkarte (`MINI_HOWTO.picto`, „🎳 → 💥 → 🏆“) und darunter die Fakten dieser Partie.
 * Mitte bei `cx`, oberer Rand bei `y`; liefert Objekte + Höhe.
 */
export function introFacts(scene: Phaser.Scene, kind: MiniKind, cx: number, y: number, facts: readonly Fact[], opts: { maxW?: number; arrow?: number } = {}) {
  const row = pictoRow(scene, kind, 0, y + 9, 16, opts.arrow);
  for (const o of row.objs) (o as unknown as Phaser.GameObjects.Components.Transform).x += Math.round(cx - row.width / 2);
  const chips = factChips(scene, facts, cx, y + 18 + 8 + 9, { maxW: opts.maxW });
  return { objs: [...row.objs, ...chips.objs], height: 18 + 8 + chips.height };
}

// ---------------------------------------------------------------- Runden-Spiele (Arena, Sumo, Zauber …)

/** So viele Pokale, wie Rundensiege zum Gesamtsieg nötig sind („🏆🏆“) – bei mehr als 4 als „🏆 ×5“ */
export const roundGoal = (winRounds: number) => (winRounds <= 4 ? '🏆'.repeat(Math.max(1, winRounds)) : `🏆 ×${winRounds}`);

/** Unterzeile nach einer Runde: „🏆 1/2“ für den Rundensieger (Stand seiner Siege), sonst „🤝 zählt nicht“ */
export const roundScore = (wins: number | null | undefined, winRounds: number) => (wins == null ? '🤝 Runde zählt nicht' : `🏆 ${wins}/${winRounds}`);

// ---------------------------------------------------------------- Pfeile + Schilder im Bild

export type ArrowDir = 'down' | 'up' | 'left' | 'right';
const ANGLE: Record<ArrowDir, number> = { down: 0, left: 90, up: 180, right: 270 };
const STEP: Record<ArrowDir, [number, number]> = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] };

/** Pixel-Pfeil (zeigt nach unten), Kontur dunkel */
function arrowPix(color: string) {
  const p = new Pix(9, 8);
  p.map(1, 1, ['..aaa..', '..aaa..', 'aaaaaaa', '.aaaaa.', '..aaa..', '...a...'], { a: color });
  p.outline(C.outline);
  return p;
}

/**
 * Wippender Pixel-Pfeil, der auf eine Stelle im Bild zeigt (Spitze bei x/y). `scale` 1–2.
 * Zerstören wie jedes Bild (der Wipp-Tween hängt am Bild und endet mit ihm).
 */
export function hintArrow(scene: Phaser.Scene, x: number, y: number, dir: ArrowDir = 'down', color = GOLD, scale = 1) {
  const key = ensureTex(scene, `hint_arrow_${color}`, () => arrowPix(color));
  const [dx, dy] = STEP[dir];
  const img = scene.add.image(x - dx * 5 * scale, y - dy * 5 * scale, key).setAngle(ANGLE[dir]).setScale(scale);
  scene.tweens.add({ targets: img, x: img.x - dx * 3 * scale, y: img.y - dy * 3 * scale, duration: 380, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  return img;
}

/**
 * Schwebendes Schild „Symbol + Stichwort“ an einer Stelle im Bild (Mitte bei x/y), wippt leicht.
 * Liefert einen Container (Tiefe/Sichtbarkeit wie gewohnt setzen).
 */
export function hintSign(scene: Phaser.Scene, x: number, y: number, f: Fact, edge = Phaser.Display.Color.HexStringToColor(GOLD).color) {
  const c = chip(scene, f, edge);
  // Am Bildrand nach innen schieben, damit das Schild ganz zu sehen ist
  const left = Phaser.Math.Clamp(x - c.w / 2, 2, WORLD.W - c.w - 2);
  const box = scene.add.container(Math.round(left), Math.round(y), c.parts);
  scene.tweens.add({ targets: box, y: box.y - 2, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  return box;
}
