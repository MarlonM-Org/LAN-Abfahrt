import Phaser from 'phaser';
import type { GameState, Look } from '../../shared/types';
import { AV_W } from '../../shared/avatar';
import { WORLD } from '../../shared/flunky';
import { cardLabel } from '../../shared/games';
import {
  BUS, BUS_TIPP_TEXT, type BusCard, type BusLay, type BusPyr, type BusState, busCardSpoken, busFrageText, busPyrPos, busPyrSips, busRankArtikel,
  busRankEine, busRed, busSchluecke, sipText,
} from '../../shared/busfahrer';
import { C } from '../art/palette';
import { Pix, rng } from '../art/pix';
import { bus as stateBus, getState, playerById } from './store';
import { type Figure, avatarSprite, figure, playAvatar } from './textures';
import { pcol } from './playerColor';
import { GOLD, GREEN_INK, INK, RED_INK, background, ensureTex, fitText, ink, nameTag, panel, tagName, txt } from './ui';
import { Juice } from './juice';
import { sfx } from './sfx';
import { say, spokenName } from './speech';

/*
 * Busfahrer (MiniKind `hilo`) am TV: Oben links die Kartenreihe (vier verdeckte Karten) bzw. die Pyramide, oben
 * rechts Frage/Auflösung, darunter fährt ein Doppeldecker durch die Landschaft – alle Spieler sitzen an den Fenstern
 * (oben/unten je 6 Plätze), vorne der Busfahrer. Straße und Kulisse scrollen, der Bus ruckelt.
 * Pyramide: Handkarten sieht der TV nie – nur die Anzahl pro Spieler (Schild am Fenster). Abgelegte Karten fliegen
 * vom Fenster auf die Pyramide, wer die Schlücke bekommt, hebt den Krug.
 * Endstation: der Bus fährt raus, kommt an der Haltestelle wieder rein, bremst, wippt nach, die Tür geht auf und
 * alle steigen einzeln aus – der Busfahrer (meiste Karten übrig) zuletzt.
 */

// ------------------------------------------------------------------ Maße

const BUS_X = 30;
const BUS_Y = 116;
const BW = 420;
const BH = 124;
const COLS = 6;
const WIN_X0 = 10;
const PITCH = 56;
const WIN_W = 46;
const WIN_H = 36;
const UP_Y = 14;
const LOW_Y = 66;
/** Fahrerfenster vorne unten, Panoramafenster vorne oben */
const DRV = { x: 368, w: 44 };
/** Falttür direkt hinter dem Fahrer, vor dem Vorderrad */
const DOOR = { x: 340, y: LOW_Y, w: 24, h: 50 };
const WHEEL_X = [78, 314];
const ROAD_Y = 232;

const CARD_W = 44;
const CARD_H = 62;
const CARD_Y = 61;
const cardX = (i: number, n: number) => 107 + (i - (n - 1) / 2) * (CARD_W + 8);

/** Pyramide im linken Feld: kleine Karten, Reihen überlappen (untere Reihe liegt vorn) */
const PW = 26;
const PH = 36;
const PSTEP = 21;
const PCX = 107;
const PBOT = 89;

const PANEL = { x: 214, y: 4, w: 262, h: 106 };
const PX = PANEL.x + PANEL.w / 2;

/** Endstation: hier hält der Bus, davor der Bordstein, rechts das Haltestellenschild */
const STOP_X = 0;
const CURB_Y = 266;
const SIGN_X = 458;

/** Der Busfahrer selbst: Schnauzer, Mütze, Hemd mit Krawatte */
const DRIVER_LOOK: Look = { skin: 1, hair: 6, hairStyle: 3, shirt: 1, beard: 3, jewel: 6, outfit: 2 };

const winX = (col: number) => WIN_X0 + col * PITCH;

/** Plätze im Bus: oben ceil(n/2), unten der Rest – jeweils gleichmäßig über die 6 Fenster verteilt */
function seatSlots(n: number): { deck: 0 | 1; col: number }[] {
  const up = Math.ceil(n / 2);
  const spread = (k: number) => Array.from({ length: k }, (_, j) => Math.min(COLS - 1, Math.floor(((j + 0.5) * COLS) / k)));
  return [...spread(up).map((col) => ({ deck: 0 as const, col })), ...spread(n - up).map((col) => ({ deck: 1 as const, col }))];
}

/** Mitte einer Pyramidenkarte (Welt) */
function pyrXY(idx: number, rows: number[]) {
  const { row, col } = busPyrPos(idx, rows);
  const k = rows[row] ?? 1;
  return { x: PCX + (col - (k - 1) / 2) * (PW + 4), y: PBOT - row * PSTEP };
}

// ------------------------------------------------------------------ Pixel-Art

function paintSky(p: Pix) {
  const sky = ['#5fb4ea', '#6cbcec', '#7ac4ef', '#89ccf1', '#99d4f3', '#aadcf4', '#bce3f4', '#cfe9f1', '#e2eee9'];
  const band = Math.ceil(170 / sky.length);
  sky.forEach((c, i) => p.rect(0, i * band, WORLD.W, band, c));
  p.rect(0, 170, WORLD.W, WORLD.H - 170, '#e2eee9');
  // Sonne + ein paar Wolken
  p.disc(452, 128, 14, '#fff1b0');
  p.disc(452, 128, 11, '#ffe27a');
  const cloud = (x: number, y: number, w: number) => {
    p.ellipse(x, y, w, 5, '#ffffff').ellipse(x - w / 3, y - 3, w / 2, 5, '#ffffff').ellipse(x + w / 4, y - 4, w / 2.5, 5, '#ffffff');
  };
  cloud(26, 112, 18);
  cloud(470, 104, 14);
}

/** Ferne Hügel mit Dörfern (kachelbar, 480 breit) */
function paintFar(p: Pix) {
  const r = rng(5150);
  const h = p.h;
  for (let x = 0; x < p.w; x++) {
    const y = 30 + Math.round(Math.sin((x / p.w) * Math.PI * 4) * 8 + Math.sin((x / p.w) * Math.PI * 10) * 3);
    p.vline(x, y, h - y, '#8fc56a');
    const y2 = 48 + Math.round(Math.sin((x / p.w) * Math.PI * 6 + 1) * 6);
    p.vline(x, y2, h - y2, '#79b356');
  }
  for (let i = 0; i < 9; i++) {
    const x = 20 + i * 52 + Math.floor(r() * 18);
    const y = 52 + Math.floor(r() * 6);
    const col = ['#e8d8c0', '#f4efe2', '#e0c8a8'][i % 3];
    p.rect(x, y, 10, 7, col).rect(x - 1, y - 3, 12, 3, C.roof).px(x + 3, y + 3, '#6b7a99').px(x + 6, y + 3, '#6b7a99');
  }
}

/** Kulisse direkt hinter dem Bus: Palmen, Büsche, Laternen (kachelbar) */
function paintMid(p: Pix) {
  const r = rng(5151);
  const base = p.h - 2;
  const palm = (x: number, hgt: number) => {
    for (let y = 0; y < hgt; y++) p.rect(x + Math.round(Math.sin(y / 9) * 2), base - y, 3, 1, y % 4 ? C.trunk : C.trunkDark);
    const tx = x + Math.round(Math.sin(hgt / 9) * 2) + 1;
    const ty = base - hgt;
    for (let k = -14; k <= 14; k++) {
      const yy = ty + Math.round((k * k) / 22);
      p.rect(tx + k, yy, 1, 2, Math.abs(k) % 5 ? C.leaf : C.leafDark);
    }
    for (let k = -8; k <= 8; k++) p.rect(tx + k, ty - 2 + Math.round((k * k) / 14) - 2, 1, 2, C.leafLight);
    p.disc(tx - 1, ty + 1, 2, '#7a4a26').disc(tx + 2, ty + 2, 2, '#7a4a26');
  };
  const bush = (x: number, w: number) => {
    p.ellipse(x, base - 4, w, 7, C.leafDark).ellipse(x - w / 3, base - 7, w / 2, 6, C.leaf).ellipse(x + w / 4, base - 8, w / 2.4, 6, C.leafLight);
  };
  const lamp = (x: number) => {
    p.rect(x, base - 52, 2, 52, '#4a4a58').rect(x - 6, base - 53, 8, 2, '#4a4a58').rect(x - 7, base - 51, 4, 2, '#fff1b0');
  };
  for (const [x, hgt] of [[40, 62], [190, 74], [330, 58], [440, 68]] as const) palm(x, hgt);
  for (const x of [100, 260, 400]) lamp(x);
  for (let i = 0; i < 8; i++) bush(20 + i * 60 + Math.floor(r() * 16), 9 + Math.floor(r() * 5));
}

/** Gehweg + Straße mit Mittelstreifen (kachelbar, Periode 40 px) */
function paintRoad(p: Pix) {
  const r = rng(5152);
  p.rect(0, 0, p.w, 4, '#c9c4b8').rect(0, 4, p.w, 2, '#9a958a');
  p.rect(0, 6, p.w, p.h - 6, '#4b4b57');
  p.overlayOn(() => p.speckle(0, 6, p.w, p.h - 6, '#56566a', 600, r).speckle(0, 6, p.w, p.h - 6, '#42424c', 400, r));
  for (let x = 0; x < p.w; x += 40) p.rect(x, 28, 20, 2, '#f4efe2');
  for (let x = 0; x < p.w; x += 8) p.vline(x, 0, 4, '#b4afa3');
}

/** Doppeldecker von der Seite (Fahrtrichtung rechts) – Fenster und Tür sind Löcher, dahinter sitzen die Spieler */
function paintBus(): Pix {
  const p = new Pix(BW, BH);
  const body = '#f2c33a';
  const bodyDark = '#d9a520';
  const bodyLight = '#ffe08a';
  p.rect(2, 2, BW - 4, BH - 6, body);
  p.rect(1, 4, 1, BH - 10, body).rect(BW - 2, 4, 1, BH - 10, body);
  // Dach, Lichtkante, Mittelstreifen (dort stehen die Namen der unteren Reihe), Schürze
  p.rect(2, 2, BW - 4, 2, '#fff4d6');
  p.rect(2, 4, BW - 4, 1, bodyLight);
  p.rect(2, 52, BW - 4, 13, '#e04a3f').rect(2, 52, BW - 4, 1, '#f27a6f').rect(2, 64, BW - 4, 1, '#a8342a');
  p.rect(2, 104, BW - 4, 14, bodyDark).rect(2, 104, BW - 4, 1, body);
  p.rect(2, 116, BW - 4, 2, '#5a4a2a');
  // Türrahmen
  p.rect(DOOR.x - 2, DOOR.y - 2, DOOR.w + 4, DOOR.h + 2, '#8a6a1a');
  // Fenster + Tür ausstanzen
  const hole = (x: number, y: number, w: number, h: number) => p.g.clearRect(x, y, w, h);
  for (let c = 0; c < COLS; c++) {
    hole(winX(c), UP_Y, WIN_W, WIN_H);
    hole(winX(c), LOW_Y, WIN_W, WIN_H);
  }
  hole(DRV.x - 4, UP_Y, DRV.w + 4, WIN_H);
  hole(DRV.x, LOW_Y, DRV.w, WIN_H - 4);
  hole(DOOR.x, DOOR.y, DOOR.w, DOOR.h);
  // Radkästen
  for (const wx of WHEEL_X) {
    p.g.save();
    p.g.globalCompositeOperation = 'destination-out';
    p.ellipse(wx, BH, 17, 17, '#000');
    p.g.restore();
  }
  // Lichter, Stoßstange, Zierleisten
  p.rect(BW - 6, 98, 4, 5, '#fff4b0').rect(BW - 6, 106, 4, 3, C.orange);
  p.rect(2, 96, 3, 6, C.red);
  p.rect(BW - 14, 112, 12, 5, '#6e6e7e');
  p.rect(2, 112, 10, 5, '#6e6e7e');
  for (let c = 0; c <= COLS; c++) {
    const x = winX(c) - 5;
    if (x > 2 && x < DOOR.x - 4) p.vline(x, 104, 12, '#c4951a');
  }
  // Ziel-Anzeige oben vorn
  p.rect(DRV.x - 2, 5, DRV.w + 2, 7, '#2d2d3a');
  p.outline(C.outline);
  return p;
}

/** Innenraum: dunkel, mit Deckenlicht – sieht man nur durch Fenster und offene Tür */
function paintInside(): Pix {
  const p = new Pix(BW, BH);
  p.rect(0, 0, BW, BH, '#2e2840');
  for (const y of [UP_Y, LOW_Y]) {
    p.rect(0, y, BW, 2, '#fff1b0').rect(0, y + 2, BW, 1, '#8a7a5a');
    p.rect(0, y + WIN_H - 3, BW, 3, '#3d3552');
  }
  // Haltestangen zwischen den Fenstern
  for (let c = 1; c < COLS; c++) p.vline(winX(c) - 5, 0, BH, '#7f7b8a');
  // Einstieg: Stufe, Haltegriff, Licht
  p.rect(DOOR.x, DOOR.y + DOOR.h - 7, DOOR.w, 7, '#5a5068').rect(DOOR.x, DOOR.y + DOOR.h - 7, DOOR.w, 1, '#8a8098');
  p.rect(DOOR.x, DOOR.y + 30, DOOR.w, 13, '#3a3450');
  p.vline(DOOR.x + DOOR.w - 4, DOOR.y + 6, DOOR.h - 14, '#c9c4d8');
  return p;
}

/** Spiegelungen auf den Scheiben + Lenkrad */
function paintGlass(): Pix {
  const p = new Pix(BW, BH);
  const shine = 'rgba(255,255,255,0.22)';
  const streak = (x: number, y: number, h: number) => {
    for (let k = 0; k < h - 4; k++) p.px(x + 6 + k * 0.6, y + h - 2 - k, shine).px(x + 9 + k * 0.6, y + h - 2 - k, shine);
  };
  for (let c = 0; c < COLS; c++) {
    streak(winX(c) + WIN_W - 26, UP_Y, WIN_H);
    streak(winX(c) + WIN_W - 26, LOW_Y, WIN_H);
  }
  streak(DRV.x + 10, UP_Y, WIN_H);
  // Lenkrad vor dem Fahrer
  p.ellipse(DRV.x + DRV.w - 8, LOW_Y + WIN_H - 10, 4, 7, '#2d2d3a');
  p.ellipse(DRV.x + DRV.w - 8, LOW_Y + WIN_H - 10, 2, 5, 'rgba(0,0,0,0)');
  p.rect(DRV.x + DRV.w - 7, LOW_Y + WIN_H - 6, 2, 6, '#2d2d3a');
  return p;
}

/** Ein Flügel der Falttür (Glas oben, Blech unten, Gummikante innen) */
function doorPix(): Pix {
  const w = DOOR.w / 2;
  const p = new Pix(w, DOOR.h);
  p.rect(0, 0, w, DOOR.h, '#d9a520');
  p.rect(2, 3, w - 4, 28, '#41567a').rect(2, 3, w - 4, 2, '#7d93b8');
  for (let k = 0; k < 10; k++) p.px(3 + Math.floor(k * 0.6), 26 - k, 'rgba(255,255,255,0.35)');
  p.rect(2, 34, w - 4, 12, '#f2c33a').rect(2, 34, w - 4, 1, '#ffe08a');
  p.vline(w - 1, 0, DOOR.h, '#2d2d3a');
  p.rect(0, DOOR.h - 2, w, 2, '#5a4a2a');
  return p;
}

/** Rad, zwei Bilder für die Drehung (Schrauben versetzt) */
function wheelPix(frame: number): Pix {
  const p = new Pix(28, 28);
  p.disc(14, 14, 13, '#2d2d3a');
  p.disc(14, 14, 8, '#b9b9c6');
  p.disc(14, 14, 7, '#9a9aa8');
  p.disc(14, 14, 3, '#5a5a6a');
  const a0 = frame ? Math.PI / 4 : 0;
  for (let k = 0; k < 4; k++) {
    const a = a0 + (k * Math.PI) / 2;
    p.rect(14 + Math.round(Math.cos(a) * 5) - 1, 14 + Math.round(Math.sin(a) * 5) - 1, 2, 2, '#e8e8f0');
  }
  p.outline(C.outline);
  return p;
}

/** Haltestelle: Mast mit grünem „H“ auf gelbem Kreis und Schild „ENDSTATION“ (Text kommt drüber) */
function signPix(): Pix {
  const p = new Pix(92, 236);
  const mx = 66;
  p.rect(mx - 1, 30, 3, 206, '#8a8a98').rect(mx - 1, 30, 1, 206, '#b9b9c6');
  p.rect(mx - 4, 232, 9, 4, '#5a5a6a');
  // H-Schild
  p.disc(mx, 15, 14, '#2f7d32');
  p.disc(mx, 15, 12, '#f2c33a');
  for (const [x, y, w, h] of [[mx - 6, 7, 3, 17], [mx + 4, 7, 3, 17], [mx - 4, 14, 9, 3]] as const) p.rect(x, y, w, h, '#2f7d32');
  // Fahrplan-Kasten und Namensschild
  p.rect(2, 32, 88, 15, '#fff6dc').rect(2, 32, 88, 2, '#ffffff').rect(2, 45, 88, 2, '#e6dcc5');
  p.rect(mx - 9, 70, 19, 26, '#fff6dc').rect(mx - 7, 73, 15, 2, '#c9c4b8').rect(mx - 7, 78, 15, 2, '#c9c4b8').rect(mx - 7, 83, 11, 2, '#c9c4b8');
  p.outline(C.outline);
  return p;
}

/** Bordstein der Haltestelle vorn (Bus hält davor) */
function curbPix(): Pix {
  const p = new Pix(WORLD.W, WORLD.H - 254);
  p.rect(0, 0, p.w, 3, '#e8e4da').rect(0, 3, p.w, 2, '#9a958a').rect(0, 5, p.w, p.h - 5, '#c9c4b8');
  for (let x = 0; x < p.w; x += 16) p.vline(x, 5, p.h - 5, '#b4afa3');
  // Wartelinie
  for (let x = 6; x < p.w - 60; x += 10) p.rect(x, 8, 6, 1, '#f2f0e8');
  return p;
}

const SUITS = [
  ['.rr.rr.', 'rrrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'],
  ['...r...', '..rrr..', '.rrrrr.', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'],
  ['..rrr..', '..rrr..', 'rr.r.rr', 'rrrrrrr', 'rr.r.rr', '...r...', '..rrr..'],
  ['...r...', '..rrr..', '.rrrrr.', 'rrrrrrr', 'rrrrrrr', '.r.r.r.', '..rrr..'],
];

function suitAt(p: Pix, suit: number, x: number, y: number, s: number, col: string) {
  SUITS[suit].forEach((row, j) => [...row].forEach((ch, i) => ch === 'r' && p.rect(x + i * s, y + j * s, s, s, col)));
}

function cardFace(suit: number): Pix {
  const p = new Pix(CARD_W, CARD_H);
  p.rect(0, 0, CARD_W, CARD_H, C.white);
  p.rect(1, CARD_H - 2, CARD_W - 2, 1, '#e6dcc5');
  const col = suit < 2 ? '#c0392b' : '#2d2d3a';
  suitAt(p, suit, 11, 28, 3, col);
  suitAt(p, suit, CARD_W - 11, CARD_H - 11, 1, col);
  p.outline(C.outline);
  return p;
}

function cardBack(): Pix {
  const p = new Pix(CARD_W, CARD_H);
  p.rect(0, 0, CARD_W, CARD_H, '#3f62a8');
  p.rect(2, 2, CARD_W - 4, CARD_H - 4, '#fdf7ea').rect(3, 3, CARD_W - 6, CARD_H - 6, '#3f62a8');
  for (let y = 6; y < CARD_H - 5; y += 4) for (let x = 6 + ((y / 4) % 2) * 2; x < CARD_W - 5; x += 4) p.px(x, y, '#7fa0e0');
  p.outline(C.outline);
  return p;
}

/** Kleine Pyramidenkarte (Vorderseite, Wert kommt als Text drüber) */
function smallFace(suit: number): Pix {
  const p = new Pix(PW, PH);
  p.rect(0, 0, PW, PH, C.white);
  p.rect(1, PH - 2, PW - 2, 1, '#e6dcc5');
  const col = suit < 2 ? '#c0392b' : '#2d2d3a';
  suitAt(p, suit, 6, 17, 2, col);
  suitAt(p, suit, PW - 9, 3, 1, col);
  p.outline(C.outline);
  return p;
}

function smallBack(): Pix {
  const p = new Pix(PW, PH);
  p.rect(0, 0, PW, PH, '#3f62a8');
  p.rect(2, 2, PW - 4, PH - 4, '#fdf7ea').rect(3, 3, PW - 6, PH - 6, '#3f62a8');
  for (let y = 5; y < PH - 4; y += 3) for (let x = 5 + ((y / 3) % 2); x < PW - 4; x += 3) p.px(x, y, '#7fa0e0');
  p.outline(C.outline);
  return p;
}

/** Mini-Kartenrücken fürs Handkarten-Schild am Fenster */
function tinyBack(): Pix {
  const p = new Pix(7, 10);
  p.rect(0, 0, 7, 10, '#fdf7ea').rect(1, 1, 5, 8, '#3f62a8').px(3, 3, '#7fa0e0').px(2, 6, '#7fa0e0').px(4, 5, '#7fa0e0');
  p.outline(C.outline);
  return p;
}

/** Kleines Symbol (♥ ♦ ♣ ♠) für Textzeilen */
function suitPix(suit: number): Pix {
  const p = new Pix(9, 9);
  suitAt(p, suit, 1, 1, 1, suit < 2 ? '#c0392b' : '#2d2d3a');
  p.outline('#fff6dc');
  return p;
}

function mugPix(): Pix {
  const p = new Pix(10, 11);
  p.rect(1, 2, 6, 8, C.gold).rect(1, 2, 6, 2, '#fff8e0').rect(7, 4, 2, 4, '#d9a520').px(8, 5, 'rgba(0,0,0,0)').px(8, 6, 'rgba(0,0,0,0)');
  p.px(1, 1, '#fff8e0').px(4, 1, '#fff8e0');
  p.vline(2, 4, 5, '#ffe9a0');
  p.outline(C.outline);
  return p;
}

// ------------------------------------------------------------------ Szene

interface Seat {
  id: string;
  /** Fenster-Mitte und Oberkante (Bus-Koordinaten) */
  x: number;
  top: number;
  spr: Phaser.GameObjects.Sprite;
  phase: number;
}

export class BusfahrerScene extends Phaser.Scene {
  private juice!: Juice;
  private far!: Phaser.GameObjects.TileSprite;
  private mid!: Phaser.GameObjects.TileSprite;
  private road!: Phaser.GameObjects.TileSprite;
  private shadow!: Phaser.GameObjects.Ellipse;
  private busC!: Phaser.GameObjects.Container;
  private seatLayer!: Phaser.GameObjects.Container;
  private tagLayer!: Phaser.GameObjects.Container;
  /** Kurze Effekte im Bus (Krüge beim Trinken in der Pyramide) – wird nicht mit den Schildern neu gezeichnet */
  private fxLayer!: Phaser.GameObjects.Container;
  private cardLayer!: Phaser.GameObjects.Container;
  private panelLayer!: Phaser.GameObjects.Container;
  /** Endstation: Schild, Bordstein, ausgestiegene Spieler */
  private stopLayer!: Phaser.GameObjects.Container;
  private rightPanel!: Phaser.GameObjects.Image;
  private doors: Phaser.GameObjects.Image[] = [];
  private wheels: Phaser.GameObjects.Image[] = [];
  private driver!: Phaser.GameObjects.Sprite;
  private seats = new Map<string, Seat>();
  private keys = { seats: '', cards: '', tags: '', panel: '' };
  private prev: BusState | null = null;
  /** Fahrtempo: 1 = normal, 0 = steht (Endstation) */
  private speed = 1;
  private targetSpeed = 1;
  private dist = 0;
  /** Bus-Position (Endstation: raus- und wieder reinfahren), Nicken beim Bremsen, gefahrene Strecke der Räder */
  private busX = BUS_X;
  private lastBusX = BUS_X;
  private pitch = 0;
  private wheelDist = 0;
  private nextBump = 0;
  /** Schlagloch-Federung (eigenes Tween-Ziel, damit es die Fahrt-Tweens auf `this` nicht abbricht) */
  private bumpState = { y: 0 };
  private nextSmoke = 0;
  private wheelFrame = -1;
  /** Zählt Neuzeichnungen der Schilder – verspätete Auflösungs-Schilder alter Zeichnungen verfallen */
  private tagSeq = 0;
  /** Endstation läuft (bzw. ist fertig aufgebaut) */
  private arrived = false;
  /** Ausgestiegene Spieler auf dem Bordstein */
  private standing = new Map<string, Figure>();

  constructor() {
    super('hilo');
  }

  create() {
    this.seats = new Map();
    this.keys = { seats: '', cards: '', tags: '', panel: '' };
    this.prev = null;
    this.speed = 1;
    this.targetSpeed = 1;
    this.dist = 0;
    this.busX = BUS_X;
    this.lastBusX = BUS_X;
    this.pitch = 0;
    this.wheelDist = 0;
    this.nextBump = 0;
    this.bumpState = { y: 0 };
    this.standing = new Map();
    this.nextSmoke = 0;
    this.wheelFrame = -1;
    this.tagSeq = 0;
    this.arrived = false;
    this.wheels = [];
    this.doors = [];

    background(this, 'busfahrer_sky', WORLD.W, WORLD.H, paintSky);
    this.far = this.add.tileSprite(0, 112, WORLD.W, 120, ensureTex(this, 'bf_far', () => {
      const p = new Pix(WORLD.W, 120);
      paintFar(p);
      return p;
    })).setOrigin(0, 0).setDepth(-900);
    this.mid = this.add.tileSprite(0, 140, WORLD.W, 92, ensureTex(this, 'bf_mid', () => {
      const p = new Pix(WORLD.W, 92);
      paintMid(p);
      return p;
    })).setOrigin(0, 0).setDepth(-800);
    this.road = this.add.tileSprite(0, ROAD_Y, WORLD.W, WORLD.H - ROAD_Y, ensureTex(this, 'bf_road', () => {
      const p = new Pix(WORLD.W, WORLD.H - ROAD_Y);
      paintRoad(p);
      return p;
    })).setOrigin(0, 0).setDepth(-700);

    // Schatten, Bus (Innenraum, Sitze + Spieler, Karosserie, Glas, Tür, Namen), Räder
    this.shadow = this.add.ellipse(BUS_X + BW / 2, BUS_Y + BH + 12, BW + 10, 10, 0x000000, 0.25).setDepth(-600);
    this.busC = this.add.container(BUS_X, BUS_Y).setDepth(10);
    this.busC.add(this.add.image(0, 0, ensureTex(this, 'bf_inside', paintInside)).setOrigin(0, 0));
    this.seatLayer = this.add.container(0, 0);
    this.busC.add(this.seatLayer);
    this.driver = avatarSprite(this, DRIVER_LOOK).setOrigin(0.5, 0).setScale(2).setCrop(0, 0, AV_W, 20);
    this.driver.setPosition(DRV.x + 16, LOW_Y + 2);
    this.busC.add(this.driver);
    this.busC.add(this.add.image(0, 0, ensureTex(this, 'bf_body', paintBus)).setOrigin(0, 0));
    this.busC.add(this.add.image(0, 0, ensureTex(this, 'bf_glass', paintGlass)).setOrigin(0, 0));
    const door = ensureTex(this, 'bf_door', doorPix);
    this.doors = [
      this.add.image(DOOR.x, DOOR.y, door).setOrigin(0, 0),
      this.add.image(DOOR.x + DOOR.w, DOOR.y, door).setOrigin(1, 0).setFlipX(true),
    ];
    this.busC.add(this.doors);
    this.busC.add(ink(this, 190, 106, 'B U S F A H R E R', { color: '#8a5a10' }));
    this.busC.add(txt(this, DRV.x + DRV.w / 2 - 1, 5, 'PARTY', { color: C.orange, shadow: false }).setScale(0.75));
    this.tagLayer = this.add.container(0, 0);
    this.busC.add(this.tagLayer);
    this.fxLayer = this.add.container(0, 0);
    this.busC.add(this.fxLayer);
    const w0 = ensureTex(this, 'bf_wheel0', () => wheelPix(0));
    ensureTex(this, 'bf_wheel1', () => wheelPix(1));
    for (const wx of WHEEL_X) this.wheels.push(this.add.image(BUS_X + wx, BUS_Y + BH, w0).setDepth(20));

    this.stopLayer = this.add.container(0, 0).setDepth(40);
    this.cardLayer = this.add.container(0, 0).setDepth(30);
    this.panelLayer = this.add.container(0, 0).setDepth(30);
    panel(this, 4, 4, 206, 106, 'dark').setDepth(25);
    this.rightPanel = panel(this, PANEL.x, PANEL.y, PANEL.w, PANEL.h).setDepth(25);
    this.juice = new Juice(this, { depth: 500 });

    const fn = (s: GameState) => this.onState(s);
    stateBus.on('state', fn);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => stateBus.off('state', fn));
    const s = getState();
    if (s) this.onState(s);
  }

  update(time: number, delta: number) {
    const dt = Math.min(0.05, delta / 1000);
    this.speed += (this.targetSpeed - this.speed) * Math.min(1, dt * 0.9);
    if (this.targetSpeed === 0 && this.speed < 0.02) this.speed = 0;
    const v = 150 * this.speed;
    this.dist += v * dt;
    this.road.tilePositionX = Math.round(this.dist);
    this.mid.tilePositionX = Math.round(this.dist * 0.4);
    this.far.tilePositionX = Math.round(this.dist * 0.08);
    // Bus selbst (Endstation: raus und wieder rein) – Räder drehen mit Straße + eigener Bewegung
    const bx = Math.round(this.busX);
    const moved = this.busX - this.lastBusX;
    this.lastBusX = this.busX;
    this.wheelDist += v * dt + moved;
    this.busC.x = bx;
    this.shadow.x = bx + BW / 2;
    this.wheels.forEach((w, i) => (w.x = bx + WHEEL_X[i]));
    this.busC.angle = this.pitch;
    const wf = Math.floor(this.wheelDist / 6) % 2;
    if (wf !== this.wheelFrame) {
      this.wheelFrame = wf;
      for (const w of this.wheels) w.setTexture(`bf_wheel${Math.abs(wf)}`);
    }
    // Ruckeln: Motor-Zittern + ab und zu ein Schlagloch
    const driving = this.speed > 0.1 || Math.abs(moved) > 0.2;
    if (this.speed > 0.1 && time > this.nextBump) {
      this.nextBump = time + 1400 + Math.random() * 2600;
      this.bump(Math.random() < 0.3 ? 2 : 1);
    }
    const shake = driving && Math.floor(time / 90) % 7 === 0 ? 1 : 0;
    this.busC.y = BUS_Y + Math.round(this.bumpState.y) - shake;
    // Köpfe wippen mit, jeder etwas versetzt
    for (const seat of this.seats.values()) {
      const off = this.speed > 0.1 ? Math.round(Math.max(0, Math.sin(time / 260 + seat.phase)) * 1.2 * this.speed) : 0;
      seat.spr.y = seat.top + 2 + off;
    }
    this.driver.y = LOW_Y + 2 + (this.speed > 0.1 && Math.sin(time / 300) > 0.6 ? 1 : 0);
    // Auspuff
    if (driving && time > this.nextSmoke) {
      this.nextSmoke = time + 380;
      this.juice.burst(bx - 2, BUS_Y + BH - 8, 'smoke', 1);
    }
  }

  /** Schlagloch: Karosserie springt kurz hoch und federt nach */
  private bump(level: 1 | 2) {
    this.tweens.killTweensOf(this.bumpState);
    this.bumpState.y = -level * 1.5;
    this.tweens.add({ targets: this.bumpState, y: 0, duration: 260 + level * 80, ease: 'Bounce.Out' });
  }

  private name(id: string | null | undefined) {
    return tagName(playerById(id)?.name ?? '?');
  }

  private clear(layer: Phaser.GameObjects.Container) {
    const kill = (o: Phaser.GameObjects.GameObject) => {
      this.tweens.killTweensOf(o);
      if (o instanceof Phaser.GameObjects.Container) o.list.forEach(kill);
    };
    layer.list.forEach(kill);
    layer.removeAll(true);
  }

  // ---------------------------------------------------------------- Zustand

  private onState(gs: GameState) {
    if (gs.mini?.kind !== 'hilo') return;
    const s = gs.mini.state;
    const ids = Object.keys(s.sips);
    const seatKey = JSON.stringify(ids.map((id) => {
      const p = playerById(id);
      return [id, p?.look, p?.color];
    }));
    if (seatKey !== this.keys.seats && !this.arrived) {
      this.keys.seats = seatKey;
      this.buildSeats(ids);
      // Schilder hängen an den Plätzen – neu setzen
      this.keys.tags = '';
    }
    const prev = this.prev;
    const flip = !!prev && prev.round === s.round && prev.sub === 'guess' && s.sub === 'reveal';
    const pyrFlip = !!prev && s.sub === 'pyr' && (prev.sub === 'deal' || (prev.sub === 'pyr' && prev.pyr?.idx !== s.pyr?.idx));
    const deal = !!prev && s.sub === 'deal' && prev.sub !== 'deal';
    const p = s.pyr;
    const cardKey = JSON.stringify(s.sub === 'over' ? ['over', s.sips, s.driver] : p ? [s.sub, p.idx, p.lays.length] : [s.pass, s.step, s.sub, s.cards.length]);
    if (cardKey !== this.keys.cards) {
      this.keys.cards = cardKey;
      if (s.sub === 'over') this.drawSummary(s, ids);
      else if (p) this.drawPyramid(s, p, pyrFlip, deal);
      else this.drawCards(s, flip);
    }
    const tagKey = JSON.stringify([s.round, s.sub, s.chosen, s.roundSips, s.out, p?.hand, ids.map((id) => [playerById(id)?.name, playerById(id)?.connected])]);
    if (tagKey !== this.keys.tags) {
      this.keys.tags = tagKey;
      this.drawTags(s, ids, flip, deal);
    }
    const missing = ids.filter((id) => playerById(id)?.connected && !s.chosen.includes(id));
    const panelKey = JSON.stringify([s.round, s.sub, s.chosen.length, missing.map((id) => this.name(id)), p?.lays.length, p?.waiting, p?.next]);
    if (panelKey !== this.keys.panel) {
      this.keys.panel = panelKey;
      this.drawPanel(s, ids, missing, flip);
    }
    if (prev) this.transition(prev, s, ids);
    else if (s.sub === 'guess') this.announce(s);
    if (s.sub === 'over' && !this.arrived) this.arrive(s, ids, !prev || prev.sub === 'over');
    else if (s.sub !== 'over') this.targetSpeed = 1;
    this.prev = s;
  }

  // ---------------------------------------------------------------- Plätze im Bus

  private buildSeats(ids: string[]) {
    this.clear(this.seatLayer);
    this.seats.clear();
    const slots = seatSlots(ids.length);
    const taken = new Map<string, string>();
    ids.forEach((id, i) => taken.set(`${slots[i].deck}-${slots[i].col}`, id));
    for (let deck = 0; deck < 2; deck++) {
      for (let col = 0; col < COLS; col++) {
        const id = taken.get(`${deck}-${col}`);
        const top = deck ? LOW_Y : UP_Y;
        const x = winX(col) + WIN_W / 2;
        const color = id ? pcol(id).num : 0x4a5470;
        const light = Phaser.Display.Color.ValueToColor(color).lighten(18).color;
        // Sitz in der Spielerfarbe (leere Plätze grau-blau): Kopfstütze + Lehne
        this.seatLayer.add(this.add.rectangle(x, top + 12, 20, 9, light).setStrokeStyle(1, 0x2d1b12));
        this.seatLayer.add(this.add.rectangle(x, top + WIN_H - 10, 34, 20, color).setStrokeStyle(1, 0x2d1b12));
        this.seatLayer.add(this.add.rectangle(x, top + WIN_H - 19, 32, 2, light));
        if (!id) continue;
        const p = playerById(id);
        if (!p) continue;
        const spr = avatarSprite(this, p.look).setOrigin(0.5, 0).setScale(2).setCrop(0, 0, AV_W, 20);
        spr.setPosition(x, top + 2);
        this.seatLayer.add(spr);
        this.seats.set(id, { id, x, top, spr, phase: Math.random() * Math.PI * 2 });
      }
    }
  }

  /** Namen über den Fenstern, Status-Schilder, Krüge */
  private drawTags(s: BusState, ids: string[], flip: boolean, deal = false) {
    this.clear(this.tagLayer);
    // Endstation: alle steigen aus – die Schilder kommen an die Leute auf dem Bordstein
    if (s.sub === 'over') return;
    const seq = ++this.tagSeq;
    const delay = flip ? 520 : 0;
    ids.forEach((id, i) => {
      const seat = this.seats.get(id);
      if (!seat) return;
      const p = playerById(id);
      const online = !!p?.connected;
      seat.spr.setAlpha(online || s.sub !== 'guess' ? 1 : 0.4);
      const tagY = seat.top === UP_Y ? 1 : 53;
      this.tagLayer.add(nameTag(this, seat.x, tagY, p?.name ?? '?', INK, WIN_W + 6));
      const corner = { x: seat.x + WIN_W / 2 - 8, y: seat.top + 7 };
      if (s.sub === 'guess') {
        if (s.chosen.includes(id)) this.badge(corner.x, corner.y, 'OK', 0x46b04a, '#fff4d6');
        else if (online) this.badge(corner.x, corner.y, '...', 0xfff4d6, INK);
        else this.badge(corner.x, corner.y, 'zz', 0x9a958a, '#fff4d6');
        return;
      }
      if (s.sub === 'deal' || s.sub === 'pyr') {
        // Handkarten: nur die Anzahl (welche Karten, weiß nur das Handy)
        const n = s.pyr?.hand[id] ?? 0;
        const b = this.handBadge(corner.x - 2, corner.y, n);
        if (deal) {
          b.setScale(0);
          this.tweens.add({ targets: b, scale: 1, duration: 240, delay: 700 + i * 70, ease: 'Back.Out' });
        }
        return;
      }
      const n = s.roundSips?.[id] ?? 0;
      const out = s.out.includes(id);
      const show = () => {
        if (seq !== this.tagSeq || !this.tagLayer.active) return;
        if (out) this.badge(corner.x, corner.y, '–', 0x9a958a, '#fff4d6');
        else if (n) {
          this.badge(corner.x, corner.y, `+${n}`, 0xc0392b, '#fff4d6', flip);
          if (flip) this.drink(seat, n);
        } else {
          this.badge(corner.x, corner.y, 'OK', 0x46b04a, '#fff4d6', flip);
          if (flip) this.cheer(seat);
        }
      };
      if (delay) this.time.delayedCall(delay, show);
      else show();
    });
  }

  private badge(x: number, y: number, text: string, fill: number, color: string, pop = false) {
    const c = this.add.container(x, y);
    const t = txt(this, 0, -4, text, { color, shadow: false });
    const w = Math.max(14, t.width + 6);
    c.add(this.add.rectangle(0, 0, w, 12, fill).setStrokeStyle(1, 0x2d1b12));
    c.add(t);
    this.tagLayer.add(c);
    if (pop) {
      c.setScale(0.2);
      this.tweens.add({ targets: c, scale: 1, duration: 260, ease: 'Back.Out' });
    }
    return c;
  }

  /** Schild am Fenster: Kartenrücken + Anzahl der Handkarten (0 = grün, alle los) */
  private handBadge(x: number, y: number, n: number) {
    const c = this.add.container(x, y);
    const t = txt(this, 5, -4, String(n), { color: '#fff4d6', shadow: false });
    c.add(this.add.rectangle(2, 0, 22, 13, n ? 0x3f62a8 : 0x46b04a).setStrokeStyle(1, 0x2d1b12));
    c.add(this.add.image(-4, 0, ensureTex(this, 'bf_tiny', tinyBack)));
    c.add(t);
    this.tagLayer.add(c);
    return c;
  }

  private cheer(seat: Seat) {
    playAvatar(seat.spr, 'cheer');
    this.time.delayedCall(1600, () => seat.spr.active && playAvatar(seat.spr, 'idle'));
  }

  /** Krug am Fenster heben – so oft wie Schlücke (höchstens 4) */
  private drink(seat: Seat, n: number, layer = this.tagLayer) {
    playAvatar(seat.spr, 'hit');
    this.time.delayedCall(1400, () => seat.spr.active && playAvatar(seat.spr, 'idle'));
    const mug = this.add.image(seat.x - 13, seat.top + 24, ensureTex(this, 'bf_mug', mugPix)).setOrigin(0.3, 0.9);
    layer.add(mug);
    this.tweens.add({
      targets: mug, angle: -55, y: seat.top + 18, duration: 320, yoyo: true, hold: 180, repeat: Math.min(4, n) - 1, ease: 'Sine.InOut',
      onComplete: () => layer === this.fxLayer && mug.destroy(),
    });
  }

  // ---------------------------------------------------------------- Kartenreihe

  private drawCards(s: BusState, flip: boolean) {
    this.clear(this.cardLayer);
    const L = this.cardLayer;
    L.add(txt(this, 107, 9, 'BUSFAHRER', { size: 16, color: GOLD }));
    const n = s.fragen.length;
    for (let i = 0; i < n; i++) {
      const x = cardX(i, n);
      const card = s.cards[i] ?? null;
      const cur = i === s.step && s.sub !== 'over';
      const c = this.add.container(x, CARD_Y);
      L.add(c);
      if (cur && s.sub === 'guess') {
        const glow = this.add.rectangle(0, 0, CARD_W + 8, CARD_H + 8, 0xffd25e, 0.7);
        c.add(glow);
        this.tweens.add({ targets: glow, alpha: 0.15, duration: 600, yoyo: true, repeat: -1 });
        this.tweens.add({ targets: c, y: CARD_Y - 2, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
      }
      const face = this.add.container(0, 0);
      c.add(face);
      const showFace = (k: BusCard) => {
        face.removeAll(true);
        face.add(this.add.image(0, 0, ensureTex(this, `bf_face_${k.suit}`, () => cardFace(k.suit))));
        face.add(ink(this, -CARD_W / 2 + 4, -CARD_H / 2 + 4, cardLabel(k.rank), { size: 16, origin: [0, 0], color: busRed(k) ? '#c0392b' : '#2d2d3a' }));
      };
      const showBack = () => {
        face.removeAll(true);
        face.add(this.add.image(0, 0, ensureTex(this, 'bf_back', cardBack)));
        face.add(txt(this, 0, -8, '?', { size: 16, color: cur ? GOLD : '#c9d8f5' }));
      };
      if (card && cur && flip) {
        // Umdrehen: zuklappen, Vorderseite, aufklappen
        showBack();
        this.tweens.add({
          targets: face, scaleX: 0, duration: 140, delay: 120, ease: 'Quad.In',
          onComplete: () => {
            showFace(card);
            this.juice.burst(x, CARD_Y, 'spark', 12);
            this.tweens.add({ targets: face, scaleX: 1, duration: 180, ease: 'Back.Out' });
          },
        });
        this.tweens.add({ targets: c, y: CARD_Y - 6, duration: 160, yoyo: true, ease: 'Quad.Out' });
      } else if (card) showFace(card);
      else showBack();
      // Einsatz unter der Karte
      const sx = x - 8;
      L.add(this.add.image(sx, 99, ensureTex(this, 'bf_mug', mugPix)));
      L.add(txt(this, sx + 8, 95, `${busSchluecke(i)}`, { origin: [0, 0], color: i === s.step && s.sub !== 'over' ? GOLD : '#fff4d6' }));
    }
  }

  // ---------------------------------------------------------------- Pyramide

  /** Kleine Karte (Vorder- oder Rückseite) als Container, Mitte = (x, y) */
  private smallCard(x: number, y: number, card: BusCard | null, cur = false) {
    const c = this.add.container(x, y);
    const face = this.add.container(0, 0);
    c.add(face);
    const showFace = (k: BusCard) => {
      face.removeAll(true);
      face.add(this.add.image(0, 0, ensureTex(this, `bf_sface_${k.suit}`, () => smallFace(k.suit))));
      face.add(ink(this, -PW / 2 + 3, -PH / 2 + 4, cardLabel(k.rank), { origin: [0, 0], color: busRed(k) ? '#c0392b' : '#2d2d3a' }));
    };
    const showBack = () => {
      face.removeAll(true);
      face.add(this.add.image(0, 0, ensureTex(this, 'bf_sback', smallBack)));
      if (cur) face.add(txt(this, 0, -4, '?', { color: GOLD }));
    };
    if (card) showFace(card);
    else showBack();
    return { c, face, showFace, showBack };
  }

  private drawPyramid(s: BusState, p: BusPyr, flip: boolean, deal: boolean) {
    this.clear(this.cardLayer);
    const L = this.cardLayer;
    L.add(txt(this, 198, 9, 'PYRAMIDE', { origin: [1, 0], color: GOLD }));
    // Reihen-Einsatz links neben jeder Reihe (Krug + Zahl)
    p.rows.forEach((k, row) => {
      const y = PBOT - row * PSTEP;
      const lx = PCX - (k / 2) * (PW + 4) - 14;
      L.add(this.add.image(lx - 4, y - 4, ensureTex(this, 'bf_mug', mugPix)));
      L.add(txt(this, lx + 4, y - 8, String(row + 1), { origin: [0, 0], color: row === busPyrPos(Math.max(0, p.idx), p.rows).row && s.sub === 'pyr' ? GOLD : '#fff4d6' }));
    });
    // Oberste Reihe zuerst: die unteren liegen vorn (wie am Tisch) – die aufgedeckte Karte liegt obenauf
    const curIdx = s.sub === 'pyr' ? p.idx : -1;
    const order = p.cards.map((_, i) => i).sort((a, b) => busPyrPos(b, p.rows).row - busPyrPos(a, p.rows).row);
    const counts: Phaser.GameObjects.Container[] = [];
    for (const i of [...order.filter((i) => i !== curIdx), ...(curIdx >= 0 ? [curIdx] : [])]) {
      const { x, y } = pyrXY(i, p.rows);
      const card = p.cards[i];
      const cur = i === curIdx;
      const k = this.smallCard(x, y, cur && flip ? null : card, cur);
      L.add(k.c);
      if (cur) {
        const ring = this.add.rectangle(0, 0, PW + 4, PH + 4).setStrokeStyle(2, 0xffd25e);
        k.c.add(ring);
        k.c.setScale(1.12);
        this.tweens.add({ targets: ring, alpha: 0.35, duration: 500, yoyo: true, repeat: -1 });
      }
      if (card && cur && flip) {
        this.tweens.add({
          targets: k.face, scaleX: 0, duration: 130, delay: 100, ease: 'Quad.In',
          onComplete: () => {
            k.showFace(card);
            this.juice.burst(x, y, 'spark', 10);
            this.tweens.add({ targets: k.face, scaleX: 1, duration: 170, ease: 'Back.Out' });
          },
        });
        this.tweens.add({ targets: k.c, y: y - 5, duration: 150, yoyo: true, ease: 'Quad.Out' });
      }
      if (deal) {
        // Austeilen: Karten fliegen nacheinander von oben in die Pyramide
        k.c.setPosition(PCX, -30).setAngle(-20);
        this.tweens.add({ targets: k.c, x, y, angle: 0, duration: 320, delay: 80 + i * 70, ease: 'Quad.Out', onStart: () => sfx('tick', { pitch: 0.9 + i * 0.05, vol: 0.5 }) });
      }
      // Abgelegte Karten: Zähler unten rechts an der Karte (kommt nach allen Karten, damit nichts ihn verdeckt)
      const laid = p.lays.filter((l) => l.idx === i).length;
      if (laid) {
        const b = this.add.container(x + PW / 2 - 2, y + PH / 2 - 4);
        b.add(this.add.rectangle(0, 0, 11, 11, 0xc0392b).setStrokeStyle(1, 0x2d1b12));
        b.add(txt(this, 1, -4, String(laid), { color: '#fff4d6', shadow: false }));
        counts.push(b);
      }
    }
    for (const b of counts) L.add(b);
  }

  /** Abgelegt: Karte fliegt vom Fenster auf die Pyramide, der Empfänger hebt den Krug */
  private animateLay(l: BusLay, rows: number[], k: number) {
    const from = this.seats.get(l.by);
    const to = this.seats.get(l.to);
    const delay = k * 380;
    const target = pyrXY(l.idx, rows);
    this.time.delayedCall(delay, () => {
      if (!this.sys.isActive()) return;
      sfx('throw', { pitch: 1.2 });
      const sx = from ? this.busX + from.x : PCX;
      const sy = from ? BUS_Y + from.top + 18 : 140;
      const card = this.smallCard(sx, sy, l.card).c.setDepth(60).setScale(0.6);
      if (from) this.cheer(from);
      this.tweens.add({
        targets: card, x: target.x, y: target.y, scale: 1, angle: 360, duration: 480, ease: 'Quad.InOut',
        onComplete: () => {
          card.destroy();
          sfx('catch', { pitch: 1.3 });
          this.juice.burst(target.x, target.y, 'spark', 8);
          if (to) {
            this.drink(to, l.sips, this.fxLayer);
            this.juice.float(this.busX + to.x, BUS_Y + to.top - 2, `+${l.sips}`, 'dmg');
          }
        },
      });
    });
  }

  // ---------------------------------------------------------------- Frage / Auflösung / Pyramide

  private drawPanel(s: BusState, ids: string[], missing: string[], flip: boolean) {
    this.clear(this.panelLayer);
    this.rightPanel.setVisible(s.sub !== 'over');
    const L = this.panelLayer;
    const top = PANEL.y + 9;
    const wrap = PANEL.w - 22;
    const muted = '#7a5a3a';
    const line = (y: number, text: string, opts: { size?: 8 | 16; color?: string } = {}) => {
      const t = ink(this, PX, y, text, { ...opts, wrap });
      L.add(t);
      return t;
    };
    if (s.sub === 'over') return;
    if (s.sub === 'deal') {
      const one = (y: number, text: string, color = INK, size: 8 | 16 = 8) => L.add(fitText(ink(this, PX, y, text, { size, color }), wrap, 0.6));
      one(top, 'PYRAMIDE!', RED_INK, 16);
      one(top + 22, `Jeder hat ${BUS.HAND} Karten – nur am Handy`);
      one(top + 37, 'Gleicher Wert aufgedeckt?', GREEN_INK);
      one(top + 49, 'Ablegen und Schlücke verteilen');
      one(top + 61, 'unten 1 … Spitze 4', muted);
      one(top + 80, 'Meiste Karten am Ende = BUSFAHRER', RED_INK);
      return;
    }
    if (s.sub === 'pyr' && s.pyr) {
      const p = s.pyr;
      const card = p.cards[p.idx];
      const row = busPyrPos(p.idx, p.rows).row + 1;
      const n = busPyrSips(p.idx, p.rows);
      line(top, `Reihe ${row} · Karte ${p.idx + 1} von ${p.cards.length}`, { color: RED_INK });
      if (card) L.add(fitText(ink(this, PX, top + 13, `Wer hat ${busRankEine(card.rank)}?`, { size: 16 }), wrap, 0.6));
      line(top + 33, `Ablegen = ${sipText(n)} verteilen`, { color: muted });
      const now = p.lays.filter((l) => l.idx === p.idx);
      const shown = now.length > 3 ? now.slice(-2) : now;
      shown.forEach((l, i) => {
        const y = top + 47 + i * 11;
        L.add(fitText(ink(this, PANEL.x + 16, y, `${this.name(l.by)} → ${this.name(l.to)}`, { origin: [0, 0], color: INK }), 196, 0.6));
        L.add(this.add.image(PANEL.x + PANEL.w - 34, y + 4, ensureTex(this, 'bf_mug', mugPix)));
        L.add(ink(this, PANEL.x + PANEL.w - 26, y, String(l.sips), { origin: [0, 0], color: RED_INK }));
      });
      if (now.length > 3) line(top + 47 + 2 * 11, `+${now.length - 2} weitere`, { color: muted });
      const wait = p.next
        ? p.idx + 1 < p.cards.length ? 'Gleich die nächste Karte …' : 'Gleich: Endstation!'
        : p.waiting ? `${p.waiting === 1 ? 'Einer überlegt' : `${p.waiting} überlegen`} noch …` : '';
      if (wait) line(top + 84, wait, { color: p.next ? GREEN_INK : muted });
      return;
    }
    const head = `Karte ${s.step + 1} von ${s.fragen.length}${s.passes > 1 ? ` · Durchgang ${s.pass}/${s.passes}` : ''}`;
    if (s.sub === 'guess') {
      line(top, head, { color: RED_INK });
      // Frage groß (kurz), darunter klein die Bezugskarten
      const q = ink(this, PX, 0, this.frageKurz(s), { size: 16, wrap: PANEL.w - 14 });
      if (q.height > 40) q.setFontSize(8);
      q.setY(top + 13 + Math.round((38 - q.height) / 2));
      L.add(q);
      this.frageDetail(s, top + 55);
      line(top + 68, `Falsch = ${sipText(busSchluecke(s.step))}`, { color: RED_INK });
      const wait = missing.length && missing.length <= 3 ? `Warte auf ${missing.map((id) => this.name(id)).join(', ')}` : `Getippt: ${s.chosen.length}/${ids.length}`;
      L.add(fitText(ink(this, PX, top + 81, wait, { color: muted }), wrap, 0.6));
      return;
    }
    // Auflösung
    const objs: Phaser.GameObjects.GameObject[] = [];
    const ans = line(top, `${s.answer ? BUS_TIPP_TEXT[s.answer] : ''}!`, { size: 16, color: GREEN_INK });
    const why = line(top + 20, s.answerText);
    objs.push(ans, why);
    const sips = busSchluecke(s.step);
    const drinkers = ids.filter((id) => (s.roundSips?.[id] ?? 0) > 0);
    const safe = ids.filter((id) => !drinkers.includes(id) && !s.out.includes(id));
    const names = (list: string[]) => list.map((id) => this.name(id)).join(', ');
    let y = top + 36;
    if (!drinkers.length) {
      objs.push(line(y, 'Alle sicher – keiner trinkt!', { color: GREEN_INK }));
    } else {
      const t1 = line(y, drinkers.length === ids.length ? `ALLE trinken ${sipText(sips)}!` : `Trinken ${sips === 1 ? '1 Schluck' : `je ${sipText(sips)}`}:`, { color: RED_INK });
      objs.push(t1);
      y += 12;
      if (drinkers.length < ids.length) {
        const t2 = line(y, names(drinkers));
        objs.push(t2);
        y += t2.height + 6;
        if (safe.length && y < PANEL.y + PANEL.h - 14) {
          const t3 = fitText(ink(this, PX, y, `Sicher: ${names(safe)}`, { color: GREEN_INK }), wrap, 0.5);
          L.add(t3);
          objs.push(t3);
        }
      }
    }
    if (flip) {
      for (const o of objs) (o as Phaser.GameObjects.Text).setAlpha(0);
      this.tweens.add({ targets: objs, alpha: 1, duration: 200, delay: 480 });
      (ans as Phaser.GameObjects.Text).setScale(1.6);
      this.tweens.add({ targets: ans, scale: 1, duration: 300, delay: 480, ease: 'Back.Out' });
    }
  }

  /** Endstation (linkes Feld): wer fährt, alle Schlücke */
  private drawSummary(s: BusState, ids: string[]) {
    this.clear(this.cardLayer);
    const L = this.cardLayer;
    L.add(txt(this, 107, 8, 'ENDSTATION!', { size: 16, color: GOLD }));
    const d = s.driver;
    const driverText = !d
      ? s.pyr ? 'Alle Karten los – keiner fährt!' : 'Keiner musste trinken!'
      : d.ids.length === 1 ? `${this.name(d.ids[0])} fährt den Bus!` : `Busfahrer: ${d.ids.map((id) => this.name(id)).join(', ')}`;
    L.add(fitText(txt(this, 107, 27, driverText, { color: d ? '#ff9a8a' : '#9be29b' }), 196, 0.6));
    let y = 39;
    if (d?.cards) {
      L.add(fitText(txt(this, 107, y, `${d.cards === 1 ? '1 Karte' : `${d.cards} Karten`} übrig: +${sipText(d.sips)}`, { color: '#fff4d6' }), 196, 0.6));
      y += 12;
    }
    const sorted = [...ids].sort((a, b) => (s.sips[b] ?? 0) - (s.sips[a] ?? 0));
    const perCol = Math.ceil(sorted.length / 2);
    const rowH = Math.min(10, Math.floor((106 - y) / Math.max(1, perCol)));
    sorted.forEach((id, i) => {
      const col = i < perCol ? 0 : 1;
      const row = col ? i - perCol : i;
      const x = 12 + col * 100;
      const yy = y + 2 + row * rowH;
      const n = s.sips[id] ?? 0;
      const isDriver = !!d?.ids.includes(id);
      L.add(fitText(txt(this, x, yy, this.name(id), { origin: [0, 0], color: isDriver ? '#ff9a8a' : '#fff4d6' }), 70, 0.6));
      L.add(txt(this, x + 90, yy, String(n), { origin: [1, 0], color: n ? '#ff9a8a' : '#9be29b' }));
    });
  }

  /** Kurze Frage für die große Schrift am TV (passt in zwei Zeilen) */
  private frageKurz(s: BusState) {
    const frage = s.fragen[s.step];
    if (frage === 'farbe') return 'Rot oder Schwarz?';
    if (frage === 'hoehe') {
      const ref = s.cards[s.cards.length - 1]?.rank ?? 8;
      return ref >= 14 ? 'Tiefer oder gleich?' : ref <= 2 ? 'Höher oder gleich?' : 'Höher, tiefer oder gleich?';
    }
    if (frage === 'zwischen') {
      if (!s.options.includes('zwischen')) return 'Außerhalb oder gleich?';
      if (!s.options.includes('ausserhalb')) return 'Dazwischen oder gleich?';
      return 'Dazwischen oder außerhalb?';
    }
    return 'Symbol schon dabei?';
  }

  /** Kleine Zeile unter der Frage: wogegen verglichen wird (Symbole als Pixel-Icons) */
  private frageDetail(s: BusState, y: number) {
    const L = this.panelLayer;
    const frage = s.fragen[s.step];
    const muted = '#7a5a3a';
    if (frage === 'farbe') {
      this.suitLine(y, [['Rot', [0, 1]], ['Schwarz', [2, 3]]]);
      return;
    }
    if (frage === 'hoehe') {
      const ref = s.cards[s.cards.length - 1];
      if (ref) L.add(fitText(ink(this, PX, y, `als ${busRankArtikel(ref.rank)} · Ass ist hoch`, { color: muted }), PANEL.w - 22, 0.6));
      return;
    }
    if (frage === 'zwischen') {
      const a = s.cards[s.cards.length - 2]?.rank ?? 2;
      const b = s.cards[s.cards.length - 1]?.rank ?? 14;
      const [lo, hi] = [Math.min(a, b), Math.max(a, b)];
      const text = lo === hi ? `Grenze ${cardLabel(lo)} · gleich = noch eine ${cardLabel(lo)}` : `Grenzen ${cardLabel(lo)} und ${cardLabel(hi)} · gleich = ${cardLabel(lo)} oder ${cardLabel(hi)}`;
      L.add(fitText(ink(this, PX, y, text, { color: muted }), PANEL.w - 22, 0.6));
      return;
    }
    const seen = [...new Set(s.cards.map((c) => c.suit))].sort();
    this.suitLine(y, [['Schon da:', seen]]);
  }

  /** Text + Symbol-Icons in einer zentrierten Zeile, z. B. „Rot ♥♦   Schwarz ♣♠“ */
  private suitLine(y: number, parts: [string, number[]][]) {
    const row: { o: Phaser.GameObjects.Image | Phaser.GameObjects.Text | null; w: number }[] = [];
    parts.forEach(([label, suits], i) => {
      if (i) row.push({ o: null, w: 14 });
      const t = ink(this, 0, y, label, { origin: [0, 0], color: '#7a5a3a' });
      row.push({ o: t, w: t.width + 4 });
      for (const su of suits) row.push({ o: this.add.image(0, y + 4, ensureTex(this, `bf_suit_${su}`, () => suitPix(su))).setOrigin(0, 0.5), w: 11 });
    });
    let x = PX - row.reduce((sum, r) => sum + r.w, 0) / 2;
    for (const r of row) {
      if (r.o) this.panelLayer.add(r.o.setX(Math.round(x)));
      x += r.w;
    }
  }

  // ---------------------------------------------------------------- Endstation: Bus hält, alle steigen aus

  /**
   * Ankunft: raus nach rechts, Schnitt zur Haltestelle, von links rein und bremsen (Nachwippen), Tür auf,
   * dann steigen alle einzeln aus – der Busfahrer zuletzt. `instant`: TV kommt erst jetzt dazu → Endbild sofort.
   * Die Taktung richtet sich nach der Restzeit des Servers (`endsIn`), damit alles vor dem Ergebnis fertig ist.
   */
  private arrive(s: BusState, ids: string[], instant: boolean) {
    this.arrived = true;
    const drivers = s.driver?.ids ?? [];
    // Erst die anderen (wenig Schlücke zuerst), der Busfahrer zuletzt
    const order = [...ids.filter((id) => !drivers.includes(id)).sort((a, b) => (s.sips[a] ?? 0) - (s.sips[b] ?? 0)), ...ids.filter((id) => drivers.includes(id))];
    const n = order.length;
    const span = Math.min(46, 348 / Math.max(1, n - 1));
    const start = 34 + (348 - (n - 1) * span) / 2;
    const slots = order.map((_, i) => Math.round(start + i * span));
    const showStop = () => {
      this.stopLayer.add(this.add.image(0, 254, ensureTex(this, 'bf_curb', curbPix)).setOrigin(0, 0));
      this.stopLayer.add(this.add.image(SIGN_X - 66, 266, ensureTex(this, 'bf_sign', signPix)).setOrigin(0, 1));
      this.stopLayer.add(ink(this, SIGN_X - 20, 66, 'ENDSTATION', { color: '#2f7d32' }));
    };
    if (instant) {
      this.speed = 0;
      this.targetSpeed = 0;
      this.busX = STOP_X;
      this.lastBusX = STOP_X;
      showStop();
      for (const d of this.doors) d.setScale(0.2, 1);
      for (const seat of this.seats.values()) seat.spr.setVisible(false);
      order.forEach((id, i) => this.standAt(id, slots[i], drivers.includes(id), s, false, span));
      return;
    }
    const total = Math.max(6000, s.endsIn || 10000);
    const OUT = 900;
    const IN = 2300;
    const WOBBLE = 700;
    const DOOR_T = OUT + IN + WOBBLE;
    const exitStart = DOOR_T + 450;
    const gap = Phaser.Math.Clamp((total - exitStart - 3200) / Math.max(1, n), 280, 650);

    // Raus nach rechts (Gas geben)
    this.targetSpeed = 1.6;
    sfx('whoosh', { pitch: 0.7 });
    this.tweens.add({ targets: this, busX: WORLD.W + 40, duration: OUT, ease: 'Quad.In' });
    // Schnitt: Haltestelle, Bus von links rein und bremsen
    this.time.delayedCall(OUT, () => {
      this.speed = 0;
      this.targetSpeed = 0;
      this.busX = -BW - 40;
      this.lastBusX = this.busX;
      this.tweens.killTweensOf(this);
      this.tweens.killTweensOf(this.bumpState);
      this.bumpState.y = 0;
      showStop();
      this.stopLayer.list.forEach((o) => {
        (o as Phaser.GameObjects.Image).setAlpha(0);
        this.tweens.add({ targets: o, alpha: 1, duration: 250 });
      });
      say('Endstation! Alle aussteigen!');
      this.tweens.add({ targets: this, busX: STOP_X, duration: IN, ease: 'Cubic.Out' });
      this.time.delayedCall(IN * 0.55, () => sfx('whoosh', { pitch: 0.45, vol: 0.6 }));
    });
    // Bremsen: nach vorn nicken, zurückwippen
    this.time.delayedCall(OUT + IN, () => {
      sfx('bonk', { pitch: 0.6, vol: 0.5 });
      this.tweens.chain({
        targets: this,
        tweens: [
          { pitch: 0.7, duration: 160, ease: 'Quad.Out' },
          { pitch: -0.35, duration: 240, ease: 'Sine.InOut' },
          { pitch: 0, duration: 280, ease: 'Sine.Out' },
        ],
      });
    });
    // Tür auf (Falttür: beide Flügel klappen nach außen)
    this.time.delayedCall(DOOR_T, () => {
      sfx('whoosh', { pitch: 1.6, vol: 0.5 });
      this.tweens.add({ targets: this.doors, scaleX: 0.2, duration: 320, ease: 'Quad.Out' });
      this.juice.burst(STOP_X + DOOR.x + DOOR.w / 2, BUS_Y + DOOR.y + DOOR.h, 'puff', 6);
    });
    order.forEach((id, i) => {
      const isDriver = drivers.includes(id);
      const extra = isDriver ? 500 + drivers.indexOf(id) * 200 : 0;
      this.time.delayedCall(exitStart + i * gap + extra, () => this.exitOne(id, slots[i], isDriver, s, span));
    });
  }

  /** Einer steigt aus: verschwindet vom Fensterplatz, hüpft aus der Tür auf den Bordstein, läuft zu seinem Platz */
  private exitOne(id: string, slotX: number, isDriver: boolean, s: BusState, span: number) {
    const seat = this.seats.get(id);
    if (seat) this.tweens.add({ targets: seat.spr, alpha: 0, duration: 140 });
    const look = playerById(id)?.look;
    if (!look) return;
    const doorX = this.busX + DOOR.x + DOOR.w / 2;
    const doorY = BUS_Y + DOOR.y + DOOR.h - 1;
    const fig = figure(this, look, doorX, doorY, 2);
    this.stopLayer.add(fig);
    this.standing.set(id, fig);
    fig.setAlpha(0);
    this.tweens.add({ targets: fig, alpha: 1, duration: 90 });
    fig.play('jump');
    sfx('jump', { pitch: 1 + Math.random() * 0.3, vol: 0.5, x: doorX });
    const land = { x: doorX - 4, y: CURB_Y };
    this.tweens.addCounter({
      from: 0, to: 1, duration: 340,
      onUpdate: (tw) => {
        const t = tw.getValue() ?? 0;
        fig.x = doorX + (land.x - doorX) * t;
        fig.y = doorY + (land.y - doorY) * t - Math.sin(t * Math.PI) * 16;
      },
      onComplete: () => {
        this.juice.burst(land.x, land.y, 'puff', 4);
        const dist = Math.abs(slotX - land.x);
        const img = fig.getData('img') as Phaser.GameObjects.Sprite;
        img.setFlipX(slotX < land.x);
        fig.play('walk');
        this.tweens.add({
          targets: fig, x: slotX, duration: Math.max(150, (dist / 150) * 1000), ease: 'Linear',
          onComplete: () => {
            img.setFlipX(false);
            this.settle(fig, id, slotX, isDriver, s, span);
          },
        });
      },
    });
  }

  /** Angekommen: kleiner Hüpfer, Namensschild – der Busfahrer bekommt seinen Hinweis */
  private settle(fig: Figure, id: string, x: number, isDriver: boolean, s: BusState, span: number) {
    fig.play('jump');
    this.tweens.add({
      targets: fig, y: CURB_Y - 6, duration: 130, yoyo: true, ease: 'Quad.Out',
      onComplete: () => {
        fig.play(isDriver ? 'hit' : 'idle');
        this.standLabel(id, x, isDriver, s, true, span);
      },
    });
  }

  /** Endbild ohne Animation (TV kommt erst an der Endstation dazu) bzw. Schild nach dem Aussteigen */
  private standAt(id: string, x: number, isDriver: boolean, s: BusState, animate: boolean, span: number) {
    const look = playerById(id)?.look;
    if (!look) return;
    const fig = figure(this, look, x, CURB_Y, 2);
    this.stopLayer.add(fig);
    this.standing.set(id, fig);
    fig.play(isDriver ? 'hit' : 'idle');
    this.standLabel(id, x, isDriver, s, animate, span);
  }

  private standLabel(id: string, x: number, isDriver: boolean, s: BusState, animate: boolean, span: number) {
    const L = this.stopLayer;
    const tag = nameTag(this, x, CURB_Y - 66, playerById(id)?.name ?? '?', isDriver ? RED_INK : INK, Math.min(isDriver ? 70 : 44, span - 2));
    L.add(tag);
    if (animate) {
      tag.setAlpha(0);
      this.tweens.add({ targets: tag, alpha: 1, duration: 200 });
    }
    if (!isDriver) return;
    // Busfahrer: Pfeil + seine Schlücke
    const d = s.driver!;
    const arrow = this.add.triangle(x, CURB_Y - 72, 0, 0, 10, 0, 5, 6, 0xffd25e).setStrokeStyle(1, 0x2d1b12);
    L.add(arrow);
    this.tweens.add({ targets: arrow, y: arrow.y + 3, duration: 400, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    if (animate && d.sips) this.juice.float(x, CURB_Y - 86, `+${d.sips}`, 'dmg');
    // Erst beim letzten Busfahrer: ein großes Schild über allen (Gleichstand), Fanfare, Ansage, die anderen jubeln
    if (d.ids[d.ids.length - 1] !== id) return;
    const xs = d.ids.map((p) => (p === id ? x : (this.standing.get(p)?.x ?? x)));
    const cx = Phaser.Math.Clamp((Math.min(...xs) + Math.max(...xs)) / 2, 50, 430);
    const label = this.add.container(cx, CURB_Y - 92);
    const t = txt(this, 0, -5, 'BUSFAHRER!', { color: '#fff4d6' });
    label.add(this.add.rectangle(0, 0, t.width + 10, 14, 0xc0392b).setStrokeStyle(1, 0x2d1b12));
    label.add(t);
    L.add(label);
    if (!animate) return;
    label.setScale(0.2);
    this.tweens.add({ targets: label, scale: 1, duration: 320, ease: 'Back.Out' });
    this.tweens.add({ targets: label, angle: { from: -4, to: 4 }, duration: 500, yoyo: true, repeat: -1, ease: 'Sine.InOut', delay: 320 });
    this.juice.burst(cx, CURB_Y - 40, 'confetti', 24 + 8 * d.ids.length);
    sfx('fanfare');
    sfx('cheer', { delay: 0.3, vol: 0.7 });
    const names = d.ids.map((p) => spokenName(playerById(p)?.name));
    const who = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} und ${names[names.length - 1]}`;
    const amount = ['', 'einen Schluck', 'zwei Schlücke', 'drei Schlücke', 'vier Schlücke'][d.sips] ?? `${d.sips} Schlücke`;
    say(`${who} ${names.length > 1 ? 'fahren' : 'fährt'} den Bus!${d.sips ? ` ${names.length > 1 ? 'Je ' : ''}${amount}!` : ''}`);
    for (const [pid, f] of this.standing) if (!d.ids.includes(pid)) f.play('cheer');
  }

  // ---------------------------------------------------------------- Übergänge: Ton, Sprecher, Juice

  private announce(s: BusState) {
    const frage = s.fragen[s.step];
    const text = frage === 'farbe' || frage === 'symbol' ? busFrageText(frage, s.cards) : busFrageText(frage, s.cards).replace(' – ', ', ').replace(/[()]/g, '');
    say(`Karte ${s.step + 1}. ${text}`);
  }

  private transition(prev: BusState, s: BusState, ids: string[]) {
    if (s.sub === 'guess' && (prev.round !== s.round || prev.sub !== 'guess')) {
      sfx('select');
      if (s.step === 0 && s.pass > 1) sfx('whistle');
      this.announce(s);
      return;
    }
    if (s.sub === 'guess' && s.chosen.length > prev.chosen.length) {
      sfx('tick', { pitch: 1 + s.chosen.length * 0.05 });
      return;
    }
    if (s.sub === 'reveal' && prev.sub === 'guess') {
      const card = s.cards[s.step];
      sfx('whoosh', { pitch: 1.4 });
      const drinkers = ids.filter((id) => (s.roundSips?.[id] ?? 0) > 0);
      const n = busSchluecke(s.step);
      this.time.delayedCall(450, () => {
        if (!drinkers.length) {
          sfx('coin');
          this.juice.burst(BUS_X + BW / 2, BUS_Y + 40, 'confetti', 30);
        } else {
          sfx('pop', { pitch: 0.8 });
          this.bump(2);
          if (drinkers.length >= Math.max(2, ids.length / 2)) sfx('cheer', { delay: 0.15, vol: 0.7 });
        }
      });
      if (card) say(`${busCardSpoken(card)}! ${this.drinkSpeech(drinkers, ids, n)}`);
      return;
    }
    if (s.sub === 'deal' && prev.sub !== 'deal') {
      sfx('whistle');
      this.juice.banner('PYRAMIDE!', `Jeder bekommt ${BUS.HAND} Karten`, 1400);
      say(`Pyramide! Jeder bekommt ${BUS.HAND} Karten.`);
      return;
    }
    if (s.sub === 'pyr' && s.pyr && (prev.sub !== 'pyr' || prev.pyr?.idx !== s.pyr.idx)) {
      const card = s.pyr.cards[s.pyr.idx];
      sfx('whoosh', { pitch: 1.4 });
      const n = busPyrSips(s.pyr.idx, s.pyr.rows);
      if (card) say(`${busCardSpoken(card)}! ${n === 1 ? 'Ein Schluck.' : `${n} Schlücke.`}`);
      return;
    }
    if (s.sub === 'pyr' && s.pyr && prev.pyr && s.pyr.lays.length > prev.pyr.lays.length) {
      const fresh = s.pyr.lays.slice(prev.pyr.lays.length);
      fresh.forEach((l, k) => this.animateLay(l, s.pyr!.rows, k));
      const l = fresh[fresh.length - 1];
      const amount = ['', 'einen Schluck', 'zwei Schlücke', 'drei Schlücke', 'vier Schlücke'][l.sips] ?? `${l.sips} Schlücke`;
      say(`${spokenName(playerById(l.by)?.name)} gibt ${spokenName(playerById(l.to)?.name)} ${amount}.`);
    }
  }

  private drinkSpeech(drinkers: string[], ids: string[], n: number) {
    const amount = ['', 'einen Schluck', 'zwei Schlücke', 'drei Schlücke', 'vier Schlücke', 'fünf Schlücke'][n] ?? `${n} Schlücke`;
    if (!drinkers.length) return 'Alle sicher!';
    if (drinkers.length === ids.length) return `Alle trinken ${amount}!`;
    if (drinkers.length > 3) return `${drinkers.length} von euch trinken ${amount}.`;
    const names = drinkers.map((id) => spokenName(playerById(id)?.name));
    const who = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} und ${names[names.length - 1]}`;
    return `${who} ${names.length === 1 ? 'trinkt' : 'trinken'} ${amount}.`;
  }
}
