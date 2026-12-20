import type { MiniKind } from '../../shared/types';
import { MINI_HOWTO } from '../../shared/games';
import { HOWTO_CTRL_COUNT, drawHowTo, howToPicto, howToPlan, howToStep } from '../../shared/howto';
import { escapeHtml } from './core';

/**
 * Regelkarte am Handy als Bild (gleiche Zeichnung wie am TV, `shared/howto.ts`): Handy-Silhouette mit
 * Daumen-Animation als <canvas>, Ziel-Piktogramme und (nur im Handy-Modus, sonst stehen sie am TV) die Steuer-Zeilen
 * als Liste, deren aktive Zeile mitleuchtet.
 */

/** Ziel-Piktogramme „🏃 → 🚩 → 🏆“ als HTML */
export function pictoHtml(kind: MiniKind, cls = 'ht-picto'): string {
  return `<span class="${cls}" aria-hidden="true">${howToPicto(kind)
    .map((e) => `<b>${e}</b>`)
    .join('<i>→</i>')}</span>`;
}

/** Steuer-Zeilen als Liste (`li.on` = laufender Schritt der Animation) */
export function controlsHtml(kind: MiniKind, cls = 'ht-ctrls'): string {
  return `<ul class="${cls}">${(MINI_HOWTO[kind]?.controls ?? [])
    .slice(0, HOWTO_CTRL_COUNT)
    .map((c, i) => `<li${i === 0 ? ' class="on"' : ''}><span>${c.icon}</span><p>${escapeHtml(c.text)}</p></li>`)
    .join('')}</ul>`;
}

/**
 * Silhouette als <canvas>: Breite kommt aus dem CSS (`max-width` = natürliche Größe × `scale`), die Zeichenfläche
 * passt sich jedes Bild an (devicePixelRatio). Die Schleife endet von selbst, sobald der Canvas aus dem DOM ist.
 * `list` (optional): Liste aus `controlsHtml`, deren Zeilen mit dem Schritt umschalten.
 */
export function howToCanvas(kind: MiniKind, scale: number, list?: HTMLElement | null): HTMLCanvasElement {
  const plan = howToPlan(kind);
  const cv = document.createElement('canvas');
  cv.className = `ht-canvas ht-${plan.device === 'board' ? 'board' : plan.land ? 'land' : 'port'}`;
  cv.style.maxWidth = `${Math.round(plan.w * scale)}px`;
  cv.style.aspectRatio = `${plan.w} / ${plan.h}`;
  const ctx = cv.getContext('2d');
  const t0 = performance.now();
  let step = -1;
  let attached = false;
  let last = -Infinity;
  const frame = (now: number) => {
    if (cv.isConnected) attached = true;
    else if (attached || now - t0 > 3000) return;
    // ~30 Bilder/s reichen für die Daumen-Animation (Akku)
    if (ctx && cv.isConnected && now - last >= 30) {
      last = now;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      const w = Math.round(cv.clientWidth * dpr);
      const h = Math.round(cv.clientHeight * dpr);
      if (w > 0 && h > 0) {
        if (cv.width !== w || cv.height !== h) {
          cv.width = w;
          cv.height = h;
        }
        // Gleichmäßig skalieren und mittig setzen (falls CSS Breite und Höhe unabhängig begrenzt)
        const k = Math.min(w / plan.w, h / plan.h);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.setTransform(k, 0, 0, k, (w - plan.w * k) / 2, (h - plan.h * k) / 2);
        const t = now - t0;
        drawHowTo(ctx, plan, t);
        const s = howToStep(plan, t);
        if (s !== step && list) {
          step = s;
          list.querySelectorAll('li').forEach((li, i) => li.classList.toggle('on', i === s));
        }
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return cv;
}

// ------------------------------------------------------------------ Stil (eigenes <style>, damit style.css unberührt bleibt)

let cssDone = false;
export function injectHowToCss() {
  if (cssDone) return;
  cssDone = true;
  const css = document.createElement('style');
  css.textContent = CSS;
  document.head.append(css);
}

const CSS = `
.ht-canvas { display: block; width: 100%; height: auto; max-height: 34vh; margin: 0 auto; }
.ht-picto { display: inline-flex; align-items: center; gap: 4px; flex: none; white-space: nowrap; }
.ht-picto b { font-weight: normal; font-size: 22px; line-height: 1; }
.ht-picto i { font-style: normal; font-size: 10px; color: var(--ink-soft); }
.ht-ctrls { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.ht-ctrls li { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 5px 7px; background: var(--paper-light); border: 2px solid var(--paper-dark); opacity: 0.6; transition: opacity 0.2s, border-color 0.2s; }
.ht-ctrls li.on { opacity: 1; border-color: var(--gold); box-shadow: 0 0 0 1px var(--wood-dark); }
.ht-ctrls li span { font-size: 15px; line-height: 1; flex: none; width: 20px; text-align: center; }
.ht-ctrls li p { flex: 1; min-width: 0; margin: 0; font-size: 7px; line-height: 1.6; color: var(--ink); text-align: left; overflow-wrap: anywhere; }
`;
