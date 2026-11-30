import Phaser from 'phaser';
import type { GameState, MiniKind, PlayerPublic } from '../../shared/types';
import { ARCADE_SORT_KEY, MINI_INFO, arcadeSections, arcadeSortOf, fitsPlayers } from '../../shared/games';
import { CABINET_ACCENTS, HALL, neonPanel } from '../art/arcadeHall';
import { heart } from '../art/objects';
import { loadFavorites } from '../favorites';
import { joinUrlOf } from './store';
import { ensurePortrait } from './textures';
import { lookKey } from '../../shared/avatar';
import { sfx } from './sfx';
import type { Juice } from './juice';
import { GOLD, LIGHT, ensureTex, fitText, txt } from './ui';

/**
 * Spielauswahl auf dem TV (Arcade-Lobby, nur Anzeige): eine Neon-Tafel unter der Halle mit allen Arcade-Spielen als
 * Kacheln (Icon + Titel), gruppiert und sortiert wie am Handy bzw. in der Laptop-Auswahl (`arcadeSections`, gleiche
 * gemerkte Sortierung und Favoriten wie die A-Auswahl dieses Browsers). ~60 Spiele passen nicht lesbar auf einen
 * Fernseher – deshalb Seiten à 12 Kacheln (Schrift 8 px, lange Titel auf zwei Zeilen), die langsam weiterblättern.
 *
 * Abstimmung („Alle dürfen wählen“): eigene erste Seite „Wünsche“ mit den gewählten Spielen (meiste Stimmen oben,
 * Porträts der Wählenden), auf den Kacheln Herz + Zähler. Neue Stimme → Tafel springt auf die Wünsche, die Zeile
 * pulsiert, `onVote` lässt die Figur in der Halle hüpfen. Danach geht es auf der Katalogseite weiter, auf der sie war.
 * Spiele, die nicht zur Spielerzahl passen, sind ausgegraut (rechts „ab 4“ bzw. „max 8“). Starten tut nur der VIP.
 */

export interface PanelRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const COLS = 3;
const ROWS = 4;
const PER_PAGE = COLS * ROWS;
const TILE_H = 23;
const GAP_X = 4;
const GAP_Y = 2;
/** So lange bleibt eine Katalogseite stehen bzw. die Wunschseite */
const PAGE_MS = 7000;
const WISH_MS = 9000;
/** Linker Rand der Fußzeile: unten links liegt am TV der Knopf „♪ Musik“ (DOM, nur in der Lobby) */
const FOOT_LEFT = 48;

const PINK = HALL.neonPink;
const GREY = '#5c5878';
const DIM_INK = '#8a86a8';
const col = (hex: string) => Phaser.Display.Color.HexStringToColor(hex).color;

interface Page {
  id: string;
  wish: boolean;
  title: string;
  icon: string;
  accent: string;
  kinds: MiniKind[];
  /** „1/2“, wenn ein Abschnitt mehrere Seiten hat */
  part: string;
}

/** Gemerkte Sortierung der Laptop-Auswahl (gleicher Browser) – ohne Speicher Standard „Getestet zuerst“ */
function readSort() {
  try {
    return arcadeSortOf(localStorage.getItem(ARCADE_SORT_KEY));
  } catch {
    return arcadeSortOf(null);
  }
}

/** „✅ Schon getestet (14)“ → Icon + „SCHON GETESTET“ (Emoji in 8 px wären unlesbar, die Anzahl zeigen die Seiten) */
function splitTitle(title: string): { icon: string; text: string } {
  const m = /^([^\p{L}\p{N}]+)\s+(.*)$/u.exec(title);
  const text = (m ? m[2] : title).replace(/\s*\(\d+\)\s*$/, '');
  return { icon: m ? m[1] : '', text: text.toUpperCase() };
}

/**
 * Titel in eine Breite bringen: eine Zeile, sonst zwei (Umbruch an Leerzeichen oder nach Bindestrich, möglichst
 * gleich lange Zeilen), erst danach etwas kleiner – 8-px-Pixelschrift bleibt so auf dem TV scharf und lesbar.
 */
export function layoutTitle(t: Phaser.GameObjects.Text, title: string, maxW: number, lines = 2) {
  t.setScale(1);
  const per = 8;
  if (title.length * per <= maxW || lines < 2) {
    t.setText(title);
    return fitText(t, maxW, 0.6);
  }
  let best: [string, string] | null = null;
  for (let i = 1; i < title.length; i++) {
    let a: string;
    let b: string;
    if (title[i] === ' ') [a, b] = [title.slice(0, i), title.slice(i + 1)];
    else if (title[i - 1] === '-') [a, b] = [title.slice(0, i), title.slice(i)];
    else continue;
    if (!best || Math.max(a.length, b.length) < Math.max(best[0].length, best[1].length)) best = [a.trimEnd(), b.trimStart()];
  }
  if (!best) {
    t.setText(title);
    return fitText(t, maxW, 0.6);
  }
  t.setText(best.join('\n'));
  const longest = Math.max(best[0].length, best[1].length) * per;
  if (longest > maxW) t.setScale(Math.max(0.6, maxW / longest));
  return t;
}

export class SelectionPanel {
  private readonly root: Phaser.GameObjects.Container;
  private readonly headIcon: Phaser.GameObjects.Text;
  private readonly headHeart: Phaser.GameObjects.Image;
  private readonly headText: Phaser.GameObjects.Text;
  private readonly dots: Phaser.GameObjects.Graphics;
  private readonly footUrl: Phaser.GameObjects.Text;
  private readonly footIcon: Phaser.GameObjects.Text;
  private readonly footStatus: Phaser.GameObjects.Text;
  private readonly progress: Phaser.GameObjects.Rectangle;
  private pageLayer: Phaser.GameObjects.Container | null = null;
  private pages: Page[] = [];
  private pageId = '';
  /** Nach einem Sprung auf die Wünsche: mit dieser (unterbrochenen) Katalogseite weitermachen */
  private resumeAt = '';
  private shownKey = '';
  private pageStart = 0;
  private pageMs = PAGE_MS;
  /** Stimmen beim letzten Zustand (neue Stimmen → hervorheben); erst ab dem zweiten Zustand */
  private votes: Record<string, MiniKind> | null = null;
  private tiles = new Map<MiniKind, Phaser.GameObjects.Container>();
  private state: GameState | null = null;
  private readonly inner: PanelRect;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly r: PanelRect,
    private readonly juice: Juice,
    private readonly onVote: (playerId: string, kind: MiniKind) => void,
    depth = 450,
  ) {
    const { x, y, w, h } = r;
    this.inner = { x: x + 4, y: y + 3, w: w - 8, h: h - 6 };
    this.root = scene.add.container(0, 0).setDepth(depth);
    this.root.add(scene.add.image(x, y, ensureTex(scene, `neon_panel_${w}_${h}`, () => neonPanel(w, h))).setOrigin(0, 0));
    const hy = this.inner.y + 2;
    this.headIcon = txt(scene, this.inner.x + 6, hy + 4, '', { size: 16, origin: [0.5, 0.5], shadow: false }).setScale(0.625);
    this.headHeart = scene.add.image(this.inner.x + 6, hy + 4, ensureTex(scene, 'heart_icon', heart)).setVisible(false);
    this.headText = txt(scene, this.inner.x + 14, hy, '', { origin: [0, 0], shadow: false });
    this.dots = scene.add.graphics();
    const fy = y + h - 14;
    this.footIcon = txt(scene, x + FOOT_LEFT + 5, fy + 4, '📱', { size: 16, origin: [0.5, 0.5], shadow: false }).setScale(0.625);
    this.footUrl = txt(scene, x + FOOT_LEFT + 13, fy, '', { origin: [0, 0], color: LIGHT, shadow: false });
    this.footStatus = txt(scene, x + w - 8, fy, '', { origin: [1, 0], color: HALL.neonCyan, shadow: false });
    this.progress = scene.add.rectangle(this.inner.x, y + h - 4, 0, 1, col(HALL.neonCyan), 0.55).setOrigin(0, 0);
    this.root.add([this.headIcon, this.headHeart, this.headText, this.dots, this.footIcon, this.footUrl, this.footStatus, this.progress]);

    const tick = () => this.tick();
    scene.events.on(Phaser.Scenes.Events.UPDATE, tick);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.UPDATE, tick));
  }

  update(s: GameState) {
    this.state = s;
    const votes = s.mode === 'arcade' && s.arcadeVote ? s.arcadeVote.votes : {};
    const fresh: [string, MiniKind][] = [];
    if (this.votes) for (const [id, k] of Object.entries(votes)) if (this.votes[id] !== k) fresh.push([id, k]);
    this.votes = { ...votes };

    this.pages = this.buildPages(s);
    const prev = this.pageId;
    if (fresh.length && this.pages[0]?.wish) {
      // Neue Stimme: sofort auf die Wünsche (jede neue Stimme verlängert sie), danach weiter, wo der Katalog war
      if (prev !== 'wish') this.resumeAt = prev;
      this.show('wish', prev !== 'wish');
      this.pageStart = this.scene.time.now;
    } else if (!this.pages.some((p) => p.id === prev)) {
      // Seite gibt es nicht mehr (Wünsche leer, Sortierung/Getestet geändert) → nächste passende
      const resume = this.pages.findIndex((p) => p.id === this.resumeAt);
      this.resumeAt = '';
      this.show(this.pages[resume >= 0 ? resume : 0]?.id ?? '', !!prev);
    } else this.show(prev, false);

    for (const [id, k] of fresh) {
      this.pulse(k, id);
      this.onVote(id, k);
    }
    if (fresh.length) sfx('select', { vol: 0.45, pitch: 1.15 });
    this.renderFooter(s);
  }

  /** Seiten: (Wünsche) + Abschnitte aus `arcadeSections`, je höchstens 12 Spiele */
  private buildPages(s: GameState): Page[] {
    const pages: Page[] = [];
    if (s.mode === 'arcade' && s.arcadeVote) {
      const counts = this.voteCounts();
      if (counts.size) {
        const kinds = [...counts.keys()].sort((a, b) => counts.get(b)!.length - counts.get(a)!.length || MINI_INFO[a].title.localeCompare(MINI_INFO[b].title, 'de'));
        pages.push({ id: 'wish', wish: true, title: 'WÜNSCHE', icon: '', accent: PINK, kinds, part: '' });
      }
    }
    arcadeSections(readSort(), s.reviewed ?? [], loadFavorites()).forEach((sec, i) => {
      const { icon, text } = splitTitle(sec.title);
      const parts = Math.ceil(sec.kinds.length / PER_PAGE);
      for (let j = 0; j < parts; j++) {
        pages.push({
          id: `${text}#${j}`,
          wish: false,
          title: text,
          icon,
          accent: CABINET_ACCENTS[(i + 1) % CABINET_ACCENTS.length],
          kinds: sec.kinds.slice(j * PER_PAGE, (j + 1) * PER_PAGE),
          part: parts > 1 ? `${j + 1}/${parts}` : '',
        });
      }
    });
    return pages;
  }

  /** Spiel → Spieler, die es sich wünschen (nur Verbundene schickt der Server ohnehin) */
  private voteCounts() {
    const by = new Map<MiniKind, PlayerPublic[]>();
    const players = this.state?.players ?? [];
    for (const [id, k] of Object.entries(this.votes ?? {})) {
      const p = players.find((pl) => pl.id === id);
      if (p) by.set(k, [...(by.get(k) ?? []), p]);
    }
    return by;
  }

  private connected() {
    return this.state?.players.filter((p) => p.connected && !p.removed).length ?? 0;
  }

  private tick() {
    const n = this.pages.length;
    const t = (this.scene.time.now - this.pageStart) / this.pageMs;
    this.progress.width = n > 1 ? Math.max(0, Math.min(1, t)) * this.inner.w : 0;
    if (n < 2 || t < 1) return;
    // Sortierung/Favoriten der Laptop-Auswahl (A) können sich ohne neuen Zustand geändert haben
    if (this.state) this.pages = this.buildPages(this.state);
    const i = this.pages.findIndex((p) => p.id === this.pageId);
    const resume = this.pages[i]?.wish && this.pages.some((p) => p.id === this.resumeAt) ? this.resumeAt : '';
    this.resumeAt = '';
    this.show(resume || this.pages[(i + 1) % this.pages.length].id, true);
  }

  /** Seite zeigen (neu aufbauen, wenn sich Kacheln/Stimmen/Spielerzahl geändert haben); `slide` = mit Blättern */
  private show(id: string, slide: boolean) {
    const page = this.pages.find((p) => p.id === id) ?? this.pages[0];
    if (!page) return;
    const n = this.connected();
    const counts = this.voteCounts();
    const key = `${page.id}|${page.kinds.map((k) => `${k}${fitsPlayers(k, n) ? 1 : 0}:${(counts.get(k) ?? []).map((p) => p.id + lookKey(p.look)).join(',')}`).join('|')}`;
    if (page.id !== this.pageId) {
      this.pageId = page.id;
      this.pageStart = this.scene.time.now;
      this.pageMs = page.wish ? WISH_MS : PAGE_MS;
    } else if (key === this.shownKey) return this.renderHead(page);
    this.shownKey = key;
    this.renderPage(page, slide, n, counts);
    this.renderHead(page);
  }

  private renderHead(page: Page) {
    const total = page.wish ? Object.keys(this.votes ?? {}).length : 0;
    this.headIcon.setText(page.icon).setVisible(!page.wish && !!page.icon);
    this.headHeart.setVisible(page.wish);
    const x0 = page.icon || page.wish ? this.inner.x + 14 : this.inner.x + 4;
    this.headText.setX(x0).setColor(page.accent);
    this.headText.setText(page.wish ? `WÜNSCHE · ${total} ${total === 1 ? 'STIMME' : 'STIMMEN'}` : `${page.title}${page.part ? `  ${page.part}` : ''}`);
    // Seiten-Punkte rechts: einer pro Seite, die aktuelle leuchtet in ihrer Farbe
    const g = this.dots.clear();
    const n = this.pages.length;
    const step = n > 14 ? 5 : 7;
    const right = this.inner.x + this.inner.w - 4;
    const y = this.inner.y + 3;
    this.pages.forEach((p, i) => {
      const x = right - (n - 1 - i) * step - 4;
      const on = p.id === page.id;
      g.fillStyle(col(HALL.outline)).fillRect(x - 1, y - 1, 6, 6);
      g.fillStyle(col(on ? p.accent : GREY), on ? 1 : 0.8).fillRect(x, y, 4, 4);
    });
    fitText(this.headText, right - (n - 1) * step - 12 - x0, 0.6);
    this.progress.setFillStyle(col(page.accent), 0.55);
  }

  private renderFooter(s: GameState) {
    const vip = s.players.find((p) => p.isVip && !p.removed);
    const n = this.connected();
    const name = vip ? vip.name.replace(/^Bot\s+/, '') : '';
    // Der VIP trägt in der Halle die Krone – bei offener Abstimmung reicht „<Name> startet“
    const status = n < 2 ? 'QR-Code scannen – ab 2 Spielern!' : !vip ? 'Der VIP wählt am Handy' : s.arcadeVote ? `Alle wünschen · ${name} startet` : `VIP ${name} wählt am Handy`;
    const url = joinUrlOf(s).replace(/^https?:\/\//, '').replace(/\/$/, '');
    // Beides in 8 px, wenn es passt (Heimnetz-Adresse bis 19 Zeichen + Hinweis); sonst wird erst die Adresse
    // (lange Tunnel-Adresse) bis ×0,6 kleiner, dann der Hinweis – abgeschnitten wird die Adresse nie
    const total = this.r.w - 8 - FOOT_LEFT - 13 - 10;
    const urlNat = url.length * 8;
    const statNat = status.length * 8;
    const urlW = urlNat + statNat <= total ? urlNat : Math.min(urlNat, Math.max(152, total - statNat, Math.ceil(urlNat * 0.6) + 2));
    fitText(this.footUrl.setText(url), urlW, 0.6);
    fitText(this.footStatus.setText(status), total - this.footUrl.displayWidth, 0.5);
  }

  private renderPage(page: Page, slide: boolean, n: number, counts: Map<MiniKind, PlayerPublic[]>) {
    const scene = this.scene;
    const old = this.pageLayer;
    const layer = scene.add.container(0, 0);
    this.root.add(layer);
    this.pageLayer = layer;
    this.tiles.clear();
    const top = this.inner.y + 12;
    if (page.wish) {
      // Bis zu 4 Zeilen; mehr Wünsche → die letzte Zeile fasst den Rest als Icons mit Stimmen zusammen.
      // Höchstens 2 Wünsche: doppelt so groß (16-px-Schrift) – das, worum es gerade geht, soll man von weitem lesen.
      const full = page.kinds.length > ROWS ? ROWS - 1 : ROWS;
      const shown = page.kinds.slice(0, full);
      const k = shown.length <= 2 ? 2 : 1;
      const rowH = k * TILE_H + (k - 1) * GAP_Y;
      const votesOf = (kd: MiniKind | undefined) => (kd ? (counts.get(kd)?.length ?? 0) : 0);
      shown.forEach((kind, i) => {
        const c = this.wishRow(kind, this.inner.x, top + i * (rowH + GAP_Y), this.inner.w, k, i === 0 && votesOf(kind) > votesOf(page.kinds[1]), fitsPlayers(kind, n), counts.get(kind) ?? []);
        layer.add(c);
        this.tiles.set(kind, c);
      });
      const rest = page.kinds.slice(full);
      if (rest.length) {
        const c = this.restRow(rest, this.inner.x, top + full * (TILE_H + GAP_Y), this.inner.w, counts);
        layer.add(c);
        for (const k of rest) this.tiles.set(k, c);
      }
    } else {
      const tw = Math.floor((this.inner.w - (COLS - 1) * GAP_X) / COLS);
      page.kinds.forEach((kind, i) => {
        // Spaltenweise füllen (wie eine Liste lesen: erst links runter, dann die nächste Spalte)
        const cx = Math.floor(i / ROWS);
        const cy = i % ROWS;
        const c = this.tile(kind, this.inner.x + cx * (tw + GAP_X), top + cy * (TILE_H + GAP_Y), tw, page.accent, fitsPlayers(kind, n), counts.get(kind)?.length ?? 0);
        layer.add(c);
        this.tiles.set(kind, c);
      });
    }
    if (!old) return;
    scene.tweens.killTweensOf(old);
    if (!slide) return void old.destroy();
    scene.tweens.add({ targets: old, x: -16, alpha: 0, duration: 170, ease: 'Quad.In', onComplete: () => old.destroy() });
    layer.setX(16).setAlpha(0);
    scene.tweens.add({ targets: layer, x: 0, alpha: 1, duration: 240, delay: 90, ease: 'Quad.Out' });
  }

  /**
   * Spiel-Icon (Emoji) mittig im 22-px-Feld links: ein 16-px-Emoji ist 20 × 19 px groß und sitzt unter der Mitte –
   * deshalb ×0,8 (wie auf den Automaten) und etwas höher.
   */
  private icon(emoji: string, x: number, k: 1 | 2 = 1) {
    return txt(this.scene, x, -k, emoji, { size: 16, origin: [0.5, 0.5], shadow: false }).setScale(k === 2 ? 1.5 : 0.8);
  }

  /** Kachelrahmen: dunkle Kontur, 1 px Neonrand, dunkle Füllung (Mitte = Ursprung, damit Pulsieren um die Mitte skaliert) */
  private frame(w: number, h: number, border: string, fill: string) {
    const g = this.scene.add.graphics();
    g.fillStyle(col(HALL.outline)).fillRect(-w / 2, -h / 2, w, h);
    g.fillStyle(col(border)).fillRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
    g.fillStyle(col(fill)).fillRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4);
    g.fillStyle(0xffffff, 0.06).fillRect(-w / 2 + 2, -h / 2 + 2, w - 4, 1);
    return g;
  }

  /** Katalog-Kachel: Icon, Titel (1–2 Zeilen), rechts Herz + Stimmen bzw. „ab 4“/„max 8“ */
  private tile(kind: MiniKind, x: number, y: number, w: number, accent: string, fits: boolean, votes: number) {
    const scene = this.scene;
    const info = MINI_INFO[kind];
    const h = TILE_H;
    const c = scene.add.container(x + w / 2, y + h / 2);
    c.add(this.frame(w, h, votes ? PINK : fits ? accent : GREY, votes ? '#2c1438' : fits ? '#1d1838' : '#120e20'));
    const icon = this.icon(info.icon, -w / 2 + 11);
    const side = votes || !fits ? 15 : 0;
    const title = txt(scene, -w / 2 + 22, 1, '', { origin: [0, 0.5], align: 'left', color: fits ? LIGHT : DIM_INK, shadow: false }).setLineSpacing(1);
    layoutTitle(title, info.title, w - 25 - side);
    c.add([icon, title]);
    c.setData('w', w).setData('h', h);
    if (votes) {
      c.add(scene.add.image(w / 2 - 9, -4, ensureTex(scene, 'heart_icon', heart)));
      c.add(txt(scene, w / 2 - 9, 5, String(votes), { origin: [0.5, 0.5], color: '#ffd6ea', shadow: false }).setScale(votes > 9 ? 0.75 : 1));
    } else if (!fits) {
      const tooMany = info.maxPlayers !== undefined && this.connected() > info.maxPlayers;
      c.add(txt(scene, w / 2 - 9, -4, tooMany ? 'max' : 'ab', { origin: [0.5, 0.5], color: DIM_INK, shadow: false }).setScale(0.625));
      c.add(txt(scene, w / 2 - 9, 5, String(tooMany ? info.maxPlayers : info.minPlayers), { origin: [0.5, 0.5], color: DIM_INK, shadow: false }));
      icon.setAlpha(0.35);
    }
    return c;
  }

  /** Zeile der Wunschseite: Icon, Titel, Porträts der Wählenden, Herz + Anzahl; der klare Favorit golden */
  private wishRow(kind: MiniKind, x: number, y: number, w: number, k: 1 | 2, lead: boolean, fits: boolean, voters: PlayerPublic[]) {
    const scene = this.scene;
    const info = MINI_INFO[kind];
    const h = k * TILE_H + (k - 1) * GAP_Y;
    const c = scene.add.container(x + w / 2, y + h / 2);
    c.add(this.frame(w, h, !fits ? GREY : lead ? GOLD : PINK, fits ? '#2c1438' : '#120e20'));
    c.add(this.icon(info.icon, -w / 2 + 11 * k, k).setAlpha(fits ? 1 : 0.35));
    // Rechts: Herz + Zahl, davor die Porträts (je 16 px, leicht überlappend bei vielen); große Zeile alles ×2
    const countX = w / 2 - 12 * k;
    c.add(txt(scene, countX, k, String(voters.length), { size: k === 2 ? 16 : 8, origin: [0.5, 0.5], color: lead ? GOLD : '#ffd6ea', shadow: false }));
    c.add(scene.add.image(countX - 14 * k, 0, ensureTex(scene, 'heart_icon', heart)).setScale(k));
    const step = (voters.length > 8 ? 12 : 17) * k;
    let px = countX - 30 * k;
    for (const p of [...voters].reverse()) {
      const img = scene.add.image(px, 0, ensurePortrait(scene, p.look)).setOrigin(1, 0.5).setScale(k);
      img.setData('pid', p.id);
      c.add(img);
      px -= step;
    }
    // Linke Kante des vordersten Porträts = px + step - 16·k
    const tx = -w / 2 + 22 * k;
    const title = txt(scene, tx, k, '', { size: k === 2 ? 16 : 8, origin: [0, 0.5], align: 'left', color: fits ? LIGHT : DIM_INK, shadow: false });
    layoutTitle(title, info.title, px + step - 16 * k - tx - 6 * k, 1);
    c.add(title);
    c.setData('w', w).setData('h', h);
    return c;
  }

  /** Letzte Zeile der Wunschseite bei vielen Wünschen: „+3 weitere“ und dahinter Icon + Stimmen je Spiel */
  private restRow(kinds: MiniKind[], x: number, y: number, w: number, counts: Map<MiniKind, PlayerPublic[]>) {
    const scene = this.scene;
    const h = TILE_H;
    const c = scene.add.container(x + w / 2, y + h / 2);
    c.add(this.frame(w, h, PINK, '#1d1838'));
    c.add(txt(scene, -w / 2 + 8, 1, `+${kinds.length} weitere:`, { origin: [0, 0.5], color: '#ffd6ea', shadow: false }));
    let px = -w / 2 + 8 + (kinds.length > 9 ? 13 : 12) * 8 + 4;
    for (const k of kinds) {
      if (px > w / 2 - 30) break;
      c.add(this.icon(MINI_INFO[k].icon, px + 8));
      c.add(txt(scene, px + 18, 1, String(counts.get(k)?.length ?? 0), { origin: [0, 0.5], color: '#ffd6ea', shadow: false }));
      px += 36;
    }
    c.setData('w', w).setData('h', h);
    return c;
  }

  /** Neue Stimme: Kachel/Zeile pulsiert kurz, ein paar Funken; das Porträt der Wählenden hüpft herein */
  private pulse(kind: MiniKind, playerId: string) {
    const c = this.tiles.get(kind);
    if (!c) return;
    const scene = this.scene;
    const face = c.list.find((o) => o.getData('pid') === playerId) as Phaser.GameObjects.Image | undefined;
    if (face) {
      const s = face.scaleX;
      face.setScale(0);
      scene.tweens.add({ targets: face, scale: s, duration: 280, delay: 60, ease: 'Back.Out' });
    }
    const w = c.getData('w') as number;
    const h = c.getData('h') as number;
    scene.tweens.killTweensOf(c);
    c.setScale(1);
    // Breite Zeilen (Wunschseite) weniger stark, sonst ragen sie über den Bildrand
    scene.tweens.add({ targets: c, scale: 1 + Math.min(0.06, 12 / w), duration: 120, yoyo: true, repeat: 1, ease: 'Quad.Out' });
    // Aufblitzen als Teil der Kachel (die Seite kann gerade noch hereingleiten)
    const flash = scene.add.rectangle(0, 0, w, h, 0xffffff, 0.4);
    c.add(flash);
    scene.tweens.add({ targets: flash, alpha: 0, duration: 420, onComplete: () => flash.destroy() });
    // Funken rechts an der Kachel (Seiten-Ebene liegt am Ende bei x = 0, die Tafel bei 0/0)
    this.juice.burst(c.x + w / 2 - 12, c.y, 'spark', 6);
  }
}
