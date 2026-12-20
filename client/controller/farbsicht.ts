/**
 * Farbsicht-Modus am Handy: folgt dem TV (`GameMeta.colorMode`, VIP/Laptop) oder einer eigenen Wahl nur für dieses
 * Handy (localStorage). Die Spielerfarben rechnet `applyColorMode()` aus `shared/farbsicht.ts` um – der Server bleibt
 * unberührt. Dazu das Panel für die ⚙️ Einstellungen (jeder: eigenes Handy, VIP zusätzlich: TV für alle) und
 * `symbolHtml()` für Listen (Farbe nie allein).
 */
import { COLOR_MODES, COLOR_MODE_INFO, type ColorMode, PLAYER_SYMBOLS, activeColorMode, applyColorMode, asColorMode, symbolSvg, symbolsOn } from '../../shared/farbsicht';
import { playerColor } from '../../shared/players';
import { app, el, me, q, socket } from './core';

const LS_KEY = 'lanabfahrt.farbsicht';
type Pref = 'tv' | ColorMode;

function readPref(): Pref {
  try {
    const v = localStorage.getItem(LS_KEY);
    return v === 'tv' || v === null ? 'tv' : asColorMode(v);
  } catch {
    return 'tv';
  }
}
function writePref(v: Pref) {
  try {
    localStorage.setItem(LS_KEY, v);
  } catch {
    /* privater Modus – gilt dann bis zum Neuladen */
  }
}

let pref: Pref = readPref();
let tvMode: ColorMode = 'normal';

const CSS = `
.psym { display: inline-block; vertical-align: -2px; flex: none; }
.me-color .psym { margin-right: 4px; vertical-align: -3px; }
.fs-panel .fs-tabs { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; margin-bottom: 8px; }
.fs-panel .fs-tabs .mode-tab { font-size: 8px; padding-left: 2px; padding-right: 2px; line-height: 1.4; }
.fs-panel .fs-tabs .mode-tab.active::before { content: '✓ '; }
.fs-panel .fs-note { font-size: 8px; line-height: 1.6; color: var(--ink-soft); margin: 2px 0 4px; text-align: left; }
.fs-panel .fs-preview { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px 4px; margin-top: 4px; }
.fs-panel .fs-preview[hidden] { display: none; }
.fs-panel .fs-chip { display: flex; flex-direction: column; align-items: center; gap: 2px; font-size: 6px; line-height: 1.2; color: var(--ink); text-align: center; word-break: break-word; }
.fs-panel .fs-sw { width: 30px; height: 30px; display: grid; place-items: center; border: 2px solid var(--outline); border-radius: 6px; }
.pl-sym { display: inline-grid; place-items: center; width: 18px; height: 18px; border: 2px solid var(--outline); border-radius: 4px; margin-right: 6px; vertical-align: middle; }
`;
let styled = false;
function ensureStyle() {
  if (styled) return;
  styled = true;
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.append(st);
}

/** Wirksamer Modus dieses Handys */
const wanted = (): ColorMode => (pref === 'tv' ? tvMode : pref);

/** Nach jedem `meta`: TV-Modus merken, Anzeige umstellen – true, wenn sich die Farben geändert haben */
export function syncPhoneColorMode(fromTv: unknown): boolean {
  tvMode = asColorMode(fromTv);
  return applyWanted();
}

function applyWanted(): boolean {
  ensureStyle();
  const changed = applyColorMode(wanted());
  if (changed) {
    const m = me();
    if (m) app.style.setProperty('--me-color', playerColor(m.color).hex);
    window.dispatchEvent(new Event('farbsicht'));
  }
  return changed;
}

/**
 * Spieler-Symbol als kleines Inline-SVG (leer ohne Farbsicht-Modus, außer `always`): in der Spielerfarbe – oder mit
 * `onColor` für Flächen, die schon die Spielerfarbe haben („Du bist ROT“), in deren Schriftfarbe.
 */
export function symbolHtml(colorIndex: number, opts: { size?: number; always?: boolean; onColor?: boolean } = {}): string {
  if (!opts.always && !symbolsOn()) return '';
  const c = playerColor(colorIndex);
  const fill = opts.onColor ? c.ink : c.hex;
  const stroke = opts.onColor ? c.hex : '#2d1b12';
  return symbolSvg(c.index, { size: opts.size ?? 14, fill, stroke, title: `${PLAYER_SYMBOLS[c.index].name}, ${c.name}` });
}

/** Farbfeld mit Symbol für Spielerlisten (nur im Farbsicht-Modus) */
export function swatchHtml(colorIndex: number): string {
  if (!symbolsOn()) return '';
  const c = playerColor(colorIndex);
  return `<span class="pl-sym" style="background:${c.hex}">${symbolSvg(c.index, { size: 12, fill: c.ink, stroke: c.ink === '#2d1b12' ? '#fff4d6' : '#2d1b12' })}</span>`;
}

/** 🎨-Kasten auf/zu (nur ohne `fixed`) – bleibt bis zum Neuladen */
let fsOpen = false;

/**
 * Panel „Farbmodus“ für die ⚙️ Einstellungen (`fixed`: immer offen, Marlon 20.12.: nicht auf der Startseite), sonst
 * zugeklappt hinter „▶ 🎨 Farbmodus“: eigenes Handy (Wie TV / Modi) und – für den VIP – der Modus des Fernsehers
 * für alle. Die Farb-Chips erst, wenn ein Modus aktiv ist. Gibt Element + Updater zurück (Knöpfe bleiben bestehen, nur
 * die Markierung wandert).
 */
export function farbsichtPanel(vip: boolean, opts: { fixed?: boolean } = {}) {
  ensureStyle();
  const root = el(`
    <div class="panel fold-panel fs-panel">
      <button class="secondary small fold-toggle"></button>
      <div class="fold-body">
        <div class="fs-tv${vip ? '' : ' hidden'}">
          <p class="fs-note">📺 TV</p>
          <div class="fs-tabs fs-tvtabs"></div>
        </div>
        <p class="fs-note">📱 Handy</p>
        <div class="fs-tabs fs-mytabs"></div>
        <div class="fs-preview"></div>
      </div>
    </div>
  `).firstElementChild as HTMLElement;
  const toggle = q<HTMLButtonElement>(root, '.fold-toggle');
  const body = q(root, '.fold-body');
  // In den ⚙️ Einstellungen immer offen: Überschrift statt Klapp-Knopf
  if (opts.fixed) {
    // flach wie die anderen Abschnitte des Blatts (kein Kasten im Kasten)
    root.classList.remove('panel');
    root.classList.add('fs-fixed');
    toggle.replaceWith(el(`<p class="label-left">🎨 Farbmodus</p>`));
  }
  toggle.addEventListener('click', () => {
    fsOpen = !fsOpen;
    update();
  });
  const label = (m: ColorMode) => (m === 'normal' ? 'Normal' : COLOR_MODE_INFO[m].short);
  const tvBtns = new Map<ColorMode, HTMLButtonElement>();
  if (vip) {
    for (const m of COLOR_MODES) {
      const b = el(`<button class="mode-tab small secondary">${label(m)}</button>`).firstElementChild as HTMLButtonElement;
      b.addEventListener('click', () => socket.emit('vip:colorMode', m));
      tvBtns.set(m, b);
      q(root, '.fs-tvtabs').append(b);
    }
  }
  const myBtns = new Map<Pref, HTMLButtonElement>();
  for (const m of ['tv', ...COLOR_MODES] as Pref[]) {
    const b = el(`<button class="mode-tab small secondary">${m === 'tv' ? 'Wie TV' : label(m)}</button>`).firstElementChild as HTMLButtonElement;
    b.addEventListener('click', () => {
      pref = m;
      writePref(m);
      applyWanted();
      update();
    });
    myBtns.set(m, b);
    q(root, '.fs-mytabs').append(b);
  }
  const preview = q(root, '.fs-preview');
  let shown = '';
  const update = () => {
    const active = activeColorMode();
    toggle.textContent = `${fsOpen ? '▼' : '▶'} 🎨 Farbmodus${active === 'normal' ? '' : ` · ${label(active)}`}`;
    body.hidden = !fsOpen && !opts.fixed;
    // Gewählter Knopf: aktiv (Styleguide wie die Modus-Tabs) + ✓ davor – Farbe nie allein
    const mark = (b: HTMLButtonElement, on: boolean) => (b.classList.toggle('active', on), b.classList.toggle('secondary', !on));
    for (const [m, b] of tvBtns) mark(b, m === tvMode);
    for (const [m, b] of myBtns) mark(b, m === pref);
    const key = `${active}`;
    if (key === shown) return;
    shown = key;
    // Chips erst nach der Wahl eines Modus – im Normalmodus zeigen sie nichts Neues
    preview.hidden = active === 'normal';
    preview.innerHTML = PLAYER_SYMBOLS.map((_, i) => {
      const c = playerColor(i);
      return `<div class="fs-chip"><span class="fs-sw" style="background:${c.hex}">${symbolSvg(i, { size: 18, fill: c.ink, stroke: c.ink === '#2d1b12' ? '#fff4d6' : '#2d1b12' })}</span>${c.name}</div>`;
    }).join('');
  };
  update();
  return { root, update };
}
