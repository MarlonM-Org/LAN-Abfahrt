/**
 * Farbsicht-Modus am TV: Symbole in Phaser-Szenen, Umschalten (Server-Modus aus `GameMeta.colorMode`),
 * Vorschau-Leiste in der Lobby und kurze Einblendung nach einem Wechsel (DOM über allen Szenen).
 *
 * Paletten, Symbole und Mathematik stehen in `shared/farbsicht.ts`. Hier nur die Anzeige:
 * - `symbolImage()`/`addSymbol()` – Spieler-Symbol als kleine Textur (nur sichtbar, wenn ein Modus aktiv ist)
 * - `checkImage()` – ✓ für „fertig/bereit“, damit Grün nie allein steht
 * - `syncTvColorMode()` – aus `main.ts` bei jedem `meta`; meldet, ob die Szene neu starten muss
 */
import Phaser from 'phaser';
import type { GameState } from '../../shared/types';
import { COLOR_MODE_INFO, PLAYER_SYMBOLS, activeColorMode, applyColorMode, asColorMode, drawSymbol, symbolSvg, symbolsOn } from '../../shared/farbsicht';
import { playerColor } from '../../shared/players';
import { TEAM_INFO } from '../../shared/flunky';
import { bus, getState, playerById } from './store';
import { hdFactor } from './hd';

const OUTLINE = '#2d1b12';

function canvasTex(scene: Phaser.Scene, key: string, px: number, paint: (ctx: CanvasRenderingContext2D, s: number) => void): string {
  if (scene.textures.exists(key)) return key;
  // In der Render-Auflösung zeichnen (×2 am TV), angezeigt wird in Welt-Pixeln
  const s = Math.max(1, Math.round(px * hdFactor()));
  const c = document.createElement('canvas');
  c.width = s + 2;
  c.height = s + 2;
  paint(c.getContext('2d')!, s);
  scene.textures.addCanvas(key, c);
  return key;
}

/**
 * Spieler-Symbol (Farb-Index) in der aktiven Spielerfarbe – `px` = Breite in Welt-Pixeln. Kontur dunkel bei hellen,
 * hell bei dunklen Farben (`ink`), damit das Symbol auf jedem Grund absticht (Tannengrün auf dem dunklen HUD …).
 */
export function symbolImage(scene: Phaser.Scene, colorIndex: number, x: number, y: number, px = 7): Phaser.GameObjects.Image {
  const col = playerColor(colorIndex);
  const key = canvasTex(scene, `psym_${col.index}_${px}_${col.hex}`, px, (ctx, s) => drawSymbol(ctx, col.index, s / 2 + 1, s / 2 + 1, s / 2 - 0.5, col.hex, col.ink));
  const k = hdFactor();
  return scene.add.image(x, y, key).setScale(1 / k).setData('base', 1 / k);
}

/**
 * Farbquadrat in der Spielerfarbe (mit dunkler Kontur) – zeigt die Spielerfarbe auch ohne Farbmodus, z. B. am
 * Namensschild in der Lobby; im Farbmodus steht dort stattdessen das Symbol (`symbolImage`).
 */
export function colorDotImage(scene: Phaser.Scene, colorIndex: number, x: number, y: number, px = 7): Phaser.GameObjects.Image {
  const col = playerColor(colorIndex);
  const key = canvasTex(scene, `pdot_${col.hex}_${px}`, px, (ctx, s) => {
    ctx.fillStyle = '#2d1b12';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = col.hex;
    ctx.fillRect(s / px, s / px, s - (2 * s) / px, s - (2 * s) / px);
  });
  const k = hdFactor();
  return scene.add.image(x, y, key).setScale(1 / k).setData('base', 1 / k);
}

/** Farb-Index eines Spielers (oder -1) */
export const colorIndexOf = (id: string | null | undefined): number => playerById(id)?.color ?? -1;

/**
 * Symbol des Spielers `id` in einen Container setzen – nur im Farbsicht-Modus (sonst nichts).
 * Gibt das Bild zurück (z. B. zum Ausblenden), sonst null.
 */
export function addSymbol(layer: Phaser.GameObjects.Container, scene: Phaser.Scene, id: string | null | undefined, x: number, y: number, px = 7): Phaser.GameObjects.Image | null {
  if (!symbolsOn()) return null;
  const i = colorIndexOf(id);
  if (i < 0) return null;
  const img = symbolImage(scene, i, x, y, px);
  layer.add(img);
  return img;
}

/** ✓ in Grün mit Kontur (Signal „fertig/bereit“) */
export function checkImage(scene: Phaser.Scene, x: number, y: number, px = 7): Phaser.GameObjects.Image {
  const key = canvasTex(scene, `pcheck_${px}`, px, (ctx, s) => {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(1 + s * 0.12, 1 + s * 0.55);
      ctx.lineTo(1 + s * 0.4, 1 + s * 0.82);
      ctx.lineTo(1 + s * 0.9, 1 + s * 0.18);
    };
    path();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = s * 0.38;
    ctx.stroke();
    path();
    ctx.strokeStyle = '#5fd35a';
    ctx.lineWidth = s * 0.2;
    ctx.stroke();
  });
  return scene.add.image(x, y, key).setScale(1 / hdFactor());
}

/** ◀ in Rot mit Kontur (Signal „der hier“: aktiver Spieler, Busfahrer, Funker …) – neben roter Schrift */
export function markImage(scene: Phaser.Scene, x: number, y: number, px = 7): Phaser.GameObjects.Image {
  const key = canvasTex(scene, `pmark_${px}`, px, (ctx, s) => {
    ctx.beginPath();
    ctx.moveTo(1 + s * 0.1, 1 + s / 2);
    ctx.lineTo(1 + s * 0.9, 1 + s * 0.1);
    ctx.lineTo(1 + s * 0.9, 1 + s * 0.9);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(1, s * 0.25);
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
    ctx.fillStyle = '#e04a3f';
    ctx.fill();
  });
  return scene.add.image(x, y, key).setScale(1 / hdFactor());
}

/** Team-Zeichen (Gelb ● · Blau ■) in der Teamfarbe – nur im Farbsicht-Modus, sonst null */
export function teamSymbol(scene: Phaser.Scene, team: 'A' | 'B', x: number, y: number, px = 7): Phaser.GameObjects.Image | null {
  if (!symbolsOn()) return null;
  const col = TEAM_INFO[team].color;
  const shape = team === 'A' ? 0 : 2;
  const key = canvasTex(scene, `tsym_${team}_${px}_${col}`, px, (ctx, s) => drawSymbol(ctx, shape, s / 2 + 1, s / 2 + 1, s / 2 - 0.5, col, OUTLINE));
  return scene.add.image(x, y, key).setScale(1 / hdFactor());
}

/**
 * Spieler zu einem (ggf. gekürzten) Namen auf einem Schild – für `nameTag()`, das nur den Namen kennt.
 * Erst exakt, dann eindeutiger Anfang; ohne eindeutigen Treffer -1.
 */
export function colorIndexByName(name: string): number {
  const players = getState()?.players.filter((p) => !p.removed) ?? [];
  const strip = (n: string) => n.replace(/^Bot\s+/, '').trim().toLowerCase();
  const want = strip(name).replace(/[.…]$/, '');
  if (!want) return -1;
  const exact = players.filter((p) => strip(p.name) === want);
  if (exact.length === 1) return exact[0].color;
  if (exact.length > 1) return -1;
  const pre = players.filter((p) => strip(p.name).startsWith(want));
  return pre.length === 1 ? pre[0].color : -1;
}

// ------------------------------------------------------------------ Umschalten + DOM-Anzeige

const CSS = `
#fs-tv { position: fixed; z-index: 6; pointer-events: none; font-family: 'Press Start 2P', monospace; color: #fff4d6; transition: opacity 0.4s; }
#fs-tv.off { opacity: 0; }
#fs-tv .fs-box { background: rgba(45, 27, 18, 0.86); border: 0.3vh solid #f7c948; box-shadow: 0 0 0 0.3vh #2d1b12; padding: 0.9vh 1.1vh 1vh; }
#fs-tv .fs-title { font-size: 1.15vh; color: #f7c948; margin-bottom: 0.8vh; white-space: nowrap; }
#fs-tv .fs-title small { color: #fff4d6; opacity: 0.8; font-size: 0.95vh; margin-left: 0.6vh; }
#fs-tv .fs-row { display: grid; grid-template-columns: repeat(6, auto); gap: 0.5vh 0.6vh; }
#fs-tv .fs-chip { display: flex; flex-direction: column; align-items: center; gap: 0.35vh; }
#fs-tv:not(.big) .fs-name, #fs-tv:not(.big) .fs-title small { display: none; }
#fs-tv .fs-sw { width: 3.4vh; height: 3.4vh; display: grid; place-items: center; border: 0.25vh solid #2d1b12; border-radius: 0.6vh; }
#fs-tv .fs-sw svg { width: 2.6vh; height: 2.6vh; }
#fs-tv .fs-name { font-size: 0.75vh; white-space: nowrap; }
#fs-tv.big { left: 50%; top: 50%; transform: translate(-50%, -50%); }
#fs-tv.big .fs-box { padding: 1.6vh 2vh; }
#fs-tv.big .fs-title { font-size: 1.8vh; margin-bottom: 1.4vh; }
#fs-tv.big .fs-title small { font-size: 1.2vh; }
#fs-tv.big .fs-sw { width: 6vh; height: 6vh; }
#fs-tv.big .fs-sw svg { width: 4.4vh; height: 4.4vh; }
#fs-tv.big .fs-chip { min-width: 9vh; gap: 0.7vh; }
#fs-tv.big .fs-name { font-size: 1.1vh; }
#fs-tv.big .fs-row { gap: 1.2vh 1vh; }
`;

let box: HTMLElement | null = null;
let bigUntil = 0;
let hideTimer: number | undefined;
let canvasOf: () => HTMLCanvasElement | null = () => null;

function render() {
  if (!box) return;
  const mode = activeColorMode();
  const info = COLOR_MODE_INFO[mode];
  const chips = PLAYER_SYMBOLS.map((_, i) => {
    const c = playerColor(i);
    return `<div class="fs-chip"><div class="fs-sw" style="background:${c.hex}">${symbolSvg(i, { fill: c.ink, stroke: c.ink === '#2d1b12' ? '#fff4d6' : '#2d1b12' })}</div><div class="fs-name">${c.name}</div></div>`;
  }).join('');
  box.innerHTML = `<div class="fs-box"><div class="fs-title">FARBMODUS: ${info.label.toUpperCase()}<small>${mode === 'normal' ? 'Standardfarben, ohne Symbole' : info.desc}</small></div><div class="fs-row">${chips}</div></div>`;
}

/** Lage: groß in der Mitte (nach einem Wechsel) oder klein oben rechts auf der Leinwand (Lobby) */
function place(s: GameState | null = getState()) {
  if (!box) return;
  const big = performance.now() < bigUntil;
  const lobby = s?.phase === 'lobby' && !s.showBoard;
  const show = big || (lobby && activeColorMode() !== 'normal');
  box.classList.toggle('big', big);
  box.classList.toggle('off', !show);
  if (big) {
    box.style.left = box.style.top = box.style.right = box.style.transform = '';
    return;
  }
  // Klein: rechts neben dem Neon-Schild (480 × 270-Welt: x ≥ 372, y ≤ 40), an der Leinwand ausgerichtet
  const r = canvasOf()?.getBoundingClientRect();
  if (!r) return;
  box.style.left = 'auto';
  box.style.top = `${r.top + r.height * 0.008}px`;
  box.style.right = `${window.innerWidth - r.right + r.width * 0.006}px`;
  // Höchstens 15 % der Höhe und 22 % der Breite (Platz rechts neben dem Neon-Schild)
  box.style.transform = `scale(${Math.min(1, (r.height * 0.15) / Math.max(1, box.offsetHeight), (r.width * 0.22) / Math.max(1, box.offsetWidth))})`;
  box.style.transformOrigin = 'top right';
}

/** Einmal beim Start: DOM-Anzeige anlegen (`canvas` = Phaser-Leinwand für die Ausrichtung) */
export function initFarbsichtTv(canvas: () => HTMLCanvasElement | null) {
  canvasOf = canvas;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  box = document.createElement('div');
  box.id = 'fs-tv';
  box.className = 'off';
  document.body.append(box);
  render();
  bus.on('state', (s: GameState) => place(s));
  window.addEventListener('resize', () => place());
}

/**
 * Modus aus `meta` übernehmen. Gibt true zurück, wenn sich die Anzeige geändert hat (dann startet `main.ts`
 * die laufende Szene neu, damit Ringe, Schilder und Texturen in den neuen Farben entstehen).
 */
export function syncTvColorMode(mode: unknown, opts: { announce: boolean }): boolean {
  const changed = applyColorMode(asColorMode(mode));
  if (!changed) return false;
  render();
  if (opts.announce) {
    bigUntil = performance.now() + 5000;
    clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => place(), 5050);
  }
  place();
  return true;
}
