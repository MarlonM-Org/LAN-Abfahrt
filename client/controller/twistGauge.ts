/**
 * Bowling: Live-Anzeige der Handgelenk-Drehung am Handy (Bogen-Pfeil) + Mini-Bahn mit der Kugelbahn, die der Drall
 * gerade ergeben würde. Erklärt nebenbei die Zuordnung: ↺ gegen den Uhrzeigersinn = Linksdrall (Kugel biegt nach
 * links), ↻ im Uhrzeigersinn = Rechtsdrall. Ein Element, nur Werte werden aktualisiert (kein Neubau pro Messwert).
 */
import { BOWL, ballPath } from '../../shared/bowling';
import { TWIST_DEAD_DEG, TWIST_FULL_DEG } from './bowlingThrow';

export interface TwistGauge {
  root: HTMLElement;
  /** Drehwinkel (°, + = im Uhrzeigersinn) und Drall (−1 … 1); `live` = Knopf wird gerade gehalten */
  set(deg: number, spin: number, live: boolean): void;
  /** Startposition (−1 … 1) für die Mini-Bahn */
  setStart(start: number): void;
}

const NS = 'http://www.w3.org/2000/svg';
/** Anzeigebereich des Bogens (°) */
const RANGE = 130;
const CX = 54;
const CY = 52;
const R = 40;
const LEFT = '#2fb5a5';
const RIGHT = '#f08a3a';
/** Mini-Bahn */
const LX = 122;
const LW = 26;
const LY0 = 6;
const LY1 = 62;

/** Drehwinkel → Winkel auf dem Bogen (rad, π/2 = oben, links = gegen den Uhrzeigersinn) */
const theta = (deg: number) => Math.PI / 2 - (Math.max(-RANGE, Math.min(RANGE, deg)) / RANGE) * (Math.PI / 2) * 0.92;
const pt = (th: number, r = R) => ({ x: CX + r * Math.cos(th), y: CY - r * Math.sin(th) });
const f1 = (v: number) => v.toFixed(1);
function arc(d0: number, d1: number, r = R) {
  const a = pt(theta(d0), r);
  const b = pt(theta(d1), r);
  return `M${f1(a.x)} ${f1(a.y)} A${r} ${r} 0 0 ${d1 > d0 ? 1 : 0} ${f1(b.x)} ${f1(b.y)}`;
}

/** Kleiner Bogenpfeil als Pfad (für die Legende an den Enden) */
function curlArrow(x: number, y: number, ccw: boolean, color: string) {
  const s = ccw ? -1 : 1;
  const p = document.createElementNS(NS, 'path');
  // Dreiviertel-Kreis mit Spitze
  const r = 6;
  const a0 = s < 0 ? -0.2 : Math.PI + 0.2;
  const a1 = s < 0 ? Math.PI * 1.45 : -Math.PI * 0.45;
  const P = (a: number) => `${f1(x + r * Math.cos(a))} ${f1(y - r * Math.sin(a))}`;
  const end = { x: x + r * Math.cos(a1), y: y - r * Math.sin(a1) };
  // Tangente am Ende (Drehsinn)
  const tx = -Math.sin(a1) * (s < 0 ? 1 : -1);
  const ty = -Math.cos(a1) * (s < 0 ? 1 : -1);
  const head = `M${f1(end.x + tx * 4)} ${f1(end.y + ty * 4)} L${f1(end.x - ty * 3.5)} ${f1(end.y + tx * 3.5)} L${f1(end.x + ty * 3.5)} ${f1(end.y - tx * 3.5)} Z`;
  p.setAttribute('d', `M${P(a0)} A${r} ${r} 0 1 ${s < 0 ? 0 : 1} ${f1(end.x)} ${f1(end.y)} ${head}`);
  p.setAttribute('fill', 'none');
  p.setAttribute('stroke', color);
  p.setAttribute('stroke-width', '2.4');
  p.setAttribute('stroke-linejoin', 'round');
  return p;
}

function node<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent: Element) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  parent.append(n);
  return n;
}

export function twistGauge(ballColor = '#e46e98'): TwistGauge {
  const root = document.createElement('div');
  root.className = 'tg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 156 68');
  svg.setAttribute('aria-hidden', 'true');
  root.append(svg);
  const label = document.createElement('div');
  label.className = 'tg-label';
  root.append(label);

  // Bogen: Spur, Totzone, Markierung „voll“
  node('path', { d: arc(-RANGE, 0), stroke: LEFT, 'stroke-width': 7, fill: 'none', opacity: 0.28 }, svg);
  node('path', { d: arc(0, RANGE), stroke: RIGHT, 'stroke-width': 7, fill: 'none', opacity: 0.28 }, svg);
  node('path', { d: arc(-TWIST_DEAD_DEG, TWIST_DEAD_DEG), stroke: '#8a7a6a', 'stroke-width': 7, fill: 'none', opacity: 0.55 }, svg);
  for (const d of [-TWIST_FULL_DEG, TWIST_FULL_DEG]) {
    const a = pt(theta(d), R - 6);
    const b = pt(theta(d), R + 6);
    node('line', { x1: f1(a.x), y1: f1(a.y), x2: f1(b.x), y2: f1(b.y), stroke: '#3d2414', 'stroke-width': 1.5 }, svg);
  }
  svg.append(curlArrow(10, 58, true, LEFT));
  svg.append(curlArrow(98, 58, false, RIGHT));
  // Hand in der Mitte: Kugel, die sich mitdreht (Fingerlöcher)
  const hub = node('g', {}, svg);
  node('circle', { cx: CX, cy: CY, r: 11, fill: ballColor, stroke: '#3d2414', 'stroke-width': 1.5 }, hub);
  for (const [dx, dy] of [[-3, -4], [3, -4], [0, 3]]) node('circle', { cx: CX + dx, cy: CY + dy, r: 1.8, fill: '#3d2414' }, hub);
  // Bogen-Pfeil: vom „gerade“ zur aktuellen Drehung
  const fill = node('path', { d: '', stroke: RIGHT, 'stroke-width': 7, fill: 'none', 'stroke-linecap': 'round' }, svg);
  const head = node('path', { d: '', fill: RIGHT, stroke: '#3d2414', 'stroke-width': 1 }, svg);

  // Mini-Bahn: Rinnen, Bahn, Pins, Kugelbahn
  node('rect', { x: LX - 4, y: LY0, width: LW + 8, height: LY1 - LY0, fill: '#4a3a40', rx: 2 }, svg);
  node('rect', { x: LX, y: LY0, width: LW, height: LY1 - LY0, fill: '#eab676' }, svg);
  for (const [px, py] of [[0, 0], [-3, -3], [3, -3], [-6, -6], [0, -6], [6, -6]]) node('circle', { cx: LX + LW / 2 + px, cy: LY0 + 10 + py, r: 1.3, fill: '#fff8ec', stroke: '#3d2414', 'stroke-width': 0.6 }, svg);
  const path = node('polyline', { points: '', fill: 'none', stroke: ballColor, 'stroke-width': 2.2, 'stroke-linejoin': 'round' }, svg);
  const ball = node('circle', { cx: 0, cy: 0, r: 2.6, fill: ballColor, stroke: '#3d2414', 'stroke-width': 0.8 }, svg);

  let start = 0;
  let spinNow = 0;
  const laneX = (x: number) => LX + LW / 2 + (x / (BOWL.LANE_HALF + 4)) * (LW / 2 + 4);
  const laneY = (y: number) => LY1 - 3 - (y / BOWL.PIN_Y) * (LY1 - LY0 - 12);
  const drawPath = () => {
    const p = ballPath({ start, speed: 0.65, angle: 0, spin: spinNow }, 120);
    const pts = p.pts.filter((q) => p.gutter === null || q.y <= p.gutter + 60);
    path.setAttribute('points', pts.map((q) => `${f1(laneX(q.x))},${f1(laneY(q.y))}`).join(' '));
    ball.setAttribute('cx', f1(laneX(pts[0].x)));
    ball.setAttribute('cy', f1(laneY(0)));
  };

  const set = (deg: number, spin: number, live: boolean) => {
    root.classList.toggle('live', live);
    const shown = Math.max(-RANGE, Math.min(RANGE, deg));
    const col = deg < 0 ? LEFT : RIGHT;
    if (Math.abs(shown) < 2) {
      fill.setAttribute('d', '');
      head.setAttribute('d', '');
    } else {
      fill.setAttribute('d', arc(0, shown));
      fill.setAttribute('stroke', col);
      fill.setAttribute('opacity', spin ? '1' : '0.5');
      // Pfeilspitze in Drehrichtung
      const th = theta(shown);
      const p = pt(th);
      const dir = deg > 0 ? { x: Math.sin(th), y: Math.cos(th) } : { x: -Math.sin(th), y: -Math.cos(th) };
      const nx = -dir.y;
      const ny = dir.x;
      head.setAttribute('d', `M${f1(p.x + dir.x * 7)} ${f1(p.y + dir.y * 7)} L${f1(p.x + nx * 6)} ${f1(p.y + ny * 6)} L${f1(p.x - nx * 6)} ${f1(p.y - ny * 6)} Z`);
      head.setAttribute('fill', col);
      head.setAttribute('opacity', spin ? '1' : '0.5');
    }
    hub.setAttribute('transform', `rotate(${f1(shown)} ${CX} ${CY})`);
    const a = Math.abs(spin);
    // Zwei Zeilen: Zustand groß, darunter Stärke bzw. Hinweis (die Drehpfeile stehen am Bogen)
    const [big, small] = a >= 0.05 ? [spin < 0 ? 'Linksdrall' : 'Rechtsdrall', `${Math.round(a * 100)} %`] : live ? ['gerade', 'kein Drall'] : ['Drall', 'Handgelenk drehen'];
    label.innerHTML = `<b>${big}</b><small>${small}</small>`;
    label.style.color = a < 0.05 ? '' : col;
    if (spin !== spinNow) {
      spinNow = spin;
      drawPath();
    }
  };

  set(0, 0, false);
  drawPath();
  return {
    root,
    set,
    setStart(v: number) {
      start = v;
      drawPath();
    },
  };
}
