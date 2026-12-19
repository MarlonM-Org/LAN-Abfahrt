import type { UbootPrivate, UbootPrivFx, UbootState } from '../../../shared/uboot';
import { UBOOT, ubootAim, ubootMap } from '../../../shared/uboot';
import { type Screen, app, avatarCanvas, el, escapeHtml, handyMode, me, message, myColor, nameOf, q, send, store, tapButton, timerText, tvHint } from '../core';
import { standingsPanel } from '../handy';
import { stickZone } from '../stick';
import { haptic } from '../haptic';

const priv = (): UbootPrivate | null => (store.priv?.kind === 'uboot' ? store.priv.state : null);
const game = (): UbootState | null => (store.state?.mini?.kind === 'uboot' ? store.state.mini.state : null);

/** U-Boot-Jagd (quer): Stick links = Kurs, Mitte der Sonar-Schirm, rechts TORPEDO + PING */
export function pickUboot(s: UbootState): Screen {
  const id = store.playerId!;
  const mine = s.players[id];
  // Handy-Modus (kein TV): Zuschauer, Versenkte und das Ende bekommen den Stand der Boote (sonst Kopfzeile am TV)
  const h = handyMode() ? '-h' : '';
  if (!mine) return [`spectate${h}`, () => withFleet(message('Du schaust zu', tvHint('U-Boot-Jagd läuft – schau auf den Fernseher!'))())];
  if (s.sub === 'over') {
    if (h) return ['ub-over-h', () => withFleet(message('Auftauchen!', overText(s))())];
    return ['ub-over', message('Auftauchen!', s.winner === id ? 'Du hast als Letzte(r) getaucht – Sieg!' : 'Die Jagd ist vorbei – schau auf den Fernseher!')];
  }
  if (!mine.alive) return [`ub-out${h}`, () => withFleet(buildSunk())];
  return ['ub-ctl', buildSonar];
}

/** Handy-Modus: Ende wie das Banner am TV – wer gewinnt und warum */
function overText(s: UbootState): string {
  const id = store.playerId!;
  const alive = Object.values(s.players).filter((p) => p.alive).length;
  if (s.winner === id) return 'Du hast als Letzte(r) getaucht – Sieg!';
  if (s.winner) return `🏆 ${nameOf(s.winner)} · ${alive > 1 ? '⏱ Zeit um · mehr ❤ und 🎯' : '⚓ letztes Boot'}`;
  return alive ? '⏱ Zeit um · Gleichstand' : '💀 Alle versenkt';
}

/** Handy-Modus: Boote mit Rumpf (❤) bzw. versenkt (💀) – am Ende mit Platz; Positionen nie */
function withFleet(upd: (() => void) | null): (() => void) | null {
  if (!handyMode()) return upd;
  const stand = standingsPanel('⚓ Boote');
  app.append(stand.root);
  const sync = () => {
    const s = game();
    if (!s) return;
    const over = s.sub === 'over';
    const ids = Object.keys(s.players);
    if (over) ids.sort((a, b) => (s.players[a].place ?? 99) - (s.players[b].place ?? 99));
    stand.update(
      ids.map((id) => {
        const p = s.players[id];
        const place = over && p.place ? `${p.place}. ` : '';
        return { id, text: `${place}${p.alive ? `❤️ ${p.hp}` : '💀'}${over && p.kills ? ` · 💥 ${p.kills}` : ''}`, out: !p.alive };
      }),
    );
  };
  sync();
  return () => {
    upd?.();
    sync();
  };
}

/** Versenkt: kurze Meldung, darunter kommt automatisch die Zuschauer-Leiste (Wetten, Emotes) */
function buildSunk() {
  const by = priv()?.sunkBy;
  const who = by && by !== store.playerId ? `Torpedo von ${escapeHtml(nameOf(by))}.` : 'Dein Boot ist untergegangen.';
  app.append(el(`<div class="center ub-sunk"><h2>💥 VERSENKT!</h2><p>${who} ${tvHint('Dein Wrack treibt jetzt oben auf dem Fernseher.', 'Dein Wrack treibt jetzt oben.')}</p></div>`));
  haptic([90, 50, 90, 50, 200]);
  return null;
}

const FX_TEXT: Record<UbootPrivFx, [string, string]> = {
  hit: ['GETROFFEN!', 'bad'],
  treffer: ['TREFFER!', 'good'],
  versenkt: ['VERSENKT! 💥', 'gold'],
  daneben: ['Daneben …', 'dim'],
  suchschiff: ['SUCHSCHIFF ORTET!', 'info'],
  geortet: ['GEORTET! Jemand pingt', 'warn'],
};

function buildSonar() {
  const look = me()?.look;
  const color = myColor()?.hex ?? '#f2c33a';
  const root = el(`
    <div class="lx ub-lx">
      <div class="lx-head"><span class="arena-av"></span><span class="ub-hull"></span><span>LÄRM</span><span class="meter ub-noise"><div></div></span><span class="timer ub-time"></span><span class="grow ub-left"></span></div>
      <div class="lx-left ub-stick"><span class="st-label">KURS · Daumen aufsetzen<br/>weit = schnell = laut</span></div>
      <div class="lx-mid"><div class="ub-scope"><canvas class="ub-canvas"></canvas><div class="ub-flash"></div><div class="ub-msg"></div></div></div>
      <div class="lx-right">
        <button class="big-btn ub-btn ub-torp">TORPEDO<small class="ub-torp-s"></small><i class="ub-cd"></i></button>
        <button class="big-btn ub-btn ub-ping">📡 PING<small class="ub-ping-s"></small><i class="ub-cd"></i></button>
      </div>
    </div>
  `);
  if (look) q(root, '.arena-av').append(avatarCanvas(1, look));
  const stick = stickZone(q(root, '.ub-stick'), (x, y) => send('stick', { x, y }), { step: 0.06 });
  const torp = q<HTMLButtonElement>(root, '.ub-torp');
  const ping = q<HTMLButtonElement>(root, '.ub-ping');
  tapButton(torp, () => {
    if (torp.disabled) return;
    send('torpedo');
    haptic('hit');
  });
  tapButton(ping, () => {
    if (ping.disabled) return;
    send('ping');
    haptic('tap');
  });
  app.append(root);

  const scope = q(root, '.ub-scope');
  const canvas = q<HTMLCanvasElement>(root, '.ub-canvas');
  const g = canvas.getContext('2d')!;
  const flash = q(root, '.ub-flash');
  const msg = q(root, '.ub-msg');
  let cw = 0;
  let ch = 0;
  const fit = () => {
    const r = scope.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cw = Math.max(50, Math.floor(r.width));
    ch = Math.max(50, Math.floor(r.height));
    canvas.width = Math.floor(cw * dpr);
    canvas.height = Math.floor(ch * dpr);
    canvas.style.width = `${cw}px`;
    canvas.style.height = `${ch}px`;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const ro = new ResizeObserver(fit);
  ro.observe(scope);
  fit();

  let last: UbootPrivate | null = null;
  let gotAt = performance.now();
  let fxSeen = -1;
  let flashTimer = 0;
  const show = (k: UbootPrivFx) => {
    const [text, cls] = FX_TEXT[k];
    flash.textContent = text;
    flash.className = `ub-flash on ${cls}`;
    clearTimeout(flashTimer);
    flashTimer = window.setTimeout(() => (flash.className = 'ub-flash'), 1400);
    if (k === 'hit') haptic([80, 40, 160]);
    else if (k === 'treffer') haptic('win');
    else if (k === 'versenkt') haptic([60, 40, 60, 40, 140]);
    else if (k === 'geortet') haptic('hit');
    else if (k === 'suchschiff') haptic('tap');
  };

  const draw = () => {
    const p = last;
    const st = game();
    const W = cw;
    const H = ch;
    g.clearRect(0, 0, W, H);
    const cx = W / 2;
    const cy = H / 2;
    const R = Math.min(W, H) / 2 - 4;
    // Röhre
    const bg = g.createRadialGradient(cx, cy, R * 0.1, cx, cy, R);
    bg.addColorStop(0, '#0d4a2a');
    bg.addColorStop(1, '#021208');
    g.fillStyle = bg;
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.fill();
    if (!p || !st) return;
    const k = R / UBOOT.VIEW;
    const now = performance.now();
    const since = now - gotAt;
    const SX = (x: number) => cx + (x - p.x) * k;
    const SY = (y: number) => cy + (y - p.y) * k;
    const map = ubootMap(st.seed, st.n);
    g.save();
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.clip();
    // Außerhalb der Karte: dunkel; Kartenrand gestrichelt
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.fillRect(0, 0, W, H);
    g.fillStyle = bg;
    g.fillRect(SX(0), SY(0), map.w * k, map.h * k);
    g.setLineDash([4, 4]);
    g.strokeStyle = 'rgba(90,240,150,0.45)';
    g.lineWidth = 1.5;
    g.strokeRect(SX(0), SY(0), map.w * k, map.h * k);
    g.setLineDash([]);
    // Entfernungsringe + Fadenkreuz
    g.strokeStyle = 'rgba(90,240,150,0.16)';
    g.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
      g.beginPath();
      g.arc(cx, cy, (R * i) / 3, 0, Math.PI * 2);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(cx - R, cy);
    g.lineTo(cx + R, cy);
    g.moveTo(cx, cy - R);
    g.lineTo(cx, cy + R);
    g.stroke();
    // Felsen
    for (const r of map.rocks) {
      const x = SX(r.x);
      const y = SY(r.y);
      if (Math.hypot(x - cx, y - cy) > R + r.r * k) continue;
      g.fillStyle = '#0f3f24';
      g.strokeStyle = 'rgba(110,255,160,0.75)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(x, y, r.r * k, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    // Sweep
    const sweep = ((now / 2600) % 1) * Math.PI * 2;
    for (let i = 0; i < 16; i++) {
      g.fillStyle = `rgba(90,255,150,${0.16 * (1 - i / 16)})`;
      g.beginPath();
      g.moveTo(cx, cy);
      g.arc(cx, cy, R, sweep - (i + 1) * 0.05, sweep - i * 0.05);
      g.closePath();
      g.fill();
    }
    g.strokeStyle = 'rgba(150,255,190,0.8)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(sweep) * R, cy + Math.sin(sweep) * R);
    g.stroke();
    // Eigener Ping: Welle läuft raus
    if (p.pingAge >= 0) {
      const age = p.pingAge + since;
      const rr = (age / 1300) * UBOOT.PING_RANGE * k;
      if (age < 1300) {
        g.strokeStyle = `rgba(125,249,255,${0.9 * (1 - age / 1300)})`;
        g.lineWidth = 3;
        g.beginPath();
        g.arc(cx, cy, rr, 0, Math.PI * 2);
        g.stroke();
      }
    }
    // Ziellinie des Torpedos (Kurs, per Stick bis ±35° daneben)
    const h = (p.h * Math.PI) / 180;
    const s = stick();
    const aim = ubootAim(h, s.x, s.y);
    const ready = p.torp <= 0 && st.sub === 'play';
    const len = Math.min(UBOOT.TORP_RANGE * k, R);
    g.setLineDash([6, 5]);
    g.strokeStyle = ready ? 'rgba(255,225,120,0.85)' : 'rgba(255,225,120,0.25)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(aim) * 10, cy + Math.sin(aim) * 10);
    g.lineTo(cx + Math.cos(aim) * len, cy + Math.sin(aim) * len);
    g.stroke();
    g.setLineDash([]);
    // Kontakte (verblassen; heller, wenn der Sweep drüberstreicht)
    for (const c of p.contacts) {
      const age = c.age + since;
      let a = 1 - age / c.life;
      if (a <= 0) continue;
      let x = SX(c.x);
      let y = SY(c.y);
      const bearing = Math.atan2(y - cy, x - cx);
      const behind = ((sweep - bearing) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      if (behind < 0.5) a = Math.min(1, a + 0.4 * (1 - behind / 0.5));
      const d = Math.hypot(x - cx, y - cy);
      const col = c.k === 'ping' ? '232,255,240' : c.k === 'pinger' ? '255,179,71' : c.k === 'buoy' ? '255,210,94' : c.k === 'boom' ? '255,107,74' : '125,255,154';
      if (d > R - 8) {
        // Weiter weg: Marke am Rand
        x = cx + Math.cos(bearing) * (R - 8);
        y = cy + Math.sin(bearing) * (R - 8);
        g.fillStyle = `rgba(${col},${a})`;
        g.beginPath();
        g.moveTo(x + Math.cos(bearing) * 7, y + Math.sin(bearing) * 7);
        g.lineTo(x + Math.cos(bearing + 2.4) * 6, y + Math.sin(bearing + 2.4) * 6);
        g.lineTo(x + Math.cos(bearing - 2.4) * 6, y + Math.sin(bearing - 2.4) * 6);
        g.closePath();
        g.fill();
        continue;
      }
      if (c.k === 'boom') {
        const rr = 4 + (age / c.life) * 14;
        g.strokeStyle = `rgba(${col},${a})`;
        g.lineWidth = 2;
        for (let i = 0; i < 8; i++) {
          const an = (i / 8) * Math.PI * 2;
          g.beginPath();
          g.moveTo(x + Math.cos(an) * rr * 0.4, y + Math.sin(an) * rr * 0.4);
          g.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr);
          g.stroke();
        }
        continue;
      }
      if (c.e > 3) {
        g.strokeStyle = `rgba(${col},${a * 0.35})`;
        g.lineWidth = 1;
        g.beginPath();
        g.arc(x, y, Math.max(4, c.e * k), 0, Math.PI * 2);
        g.stroke();
      }
      g.fillStyle = `rgba(${col},${a})`;
      g.shadowColor = `rgba(${col},${a})`;
      g.shadowBlur = 8;
      g.beginPath();
      g.arc(x, y, c.k === 'ping' ? 4.5 : c.k === 'near' ? 2.5 : 3.5, 0, Math.PI * 2);
      g.fill();
      g.shadowBlur = 0;
      if (c.k === 'ping' || c.k === 'pinger') {
        const pulse = 7 + Math.sin(now / 120) * 2;
        g.strokeStyle = `rgba(${col},${a * 0.8})`;
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(x, y, pulse, 0, Math.PI * 2);
        g.stroke();
      }
    }
    // Torpedos in Hörweite
    for (const t of p.torps) {
      const x = SX(t.x);
      const y = SY(t.y);
      const ta = (t.a * Math.PI) / 180;
      const enemy = !t.own;
      if (enemy && Math.floor(now / 160) % 2) continue;
      g.strokeStyle = enemy ? '#ff5a4a' : '#ffffff';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - Math.cos(ta) * 9, y - Math.sin(ta) * 9);
      g.stroke();
      g.fillStyle = enemy ? '#ff5a4a' : '#ffffff';
      g.beginPath();
      g.arc(x, y, 2.5, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    // Eigenes Boot in der Mitte (Bug in Kursrichtung)
    g.save();
    g.translate(cx, cy);
    g.rotate(h);
    g.fillStyle = color;
    g.strokeStyle = '#04140a';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(0, 0, 10, 4, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#04140a';
    g.fillRect(-3, -2, 5, 4);
    g.restore();
    // Rand der Röhre + Norden
    g.strokeStyle = '#2c7a4a';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = 'rgba(150,255,190,0.7)';
    g.font = '8px "Press Start 2P", monospace';
    g.textAlign = 'center';
    g.fillText('N', cx, cy - R + 12);
    g.textAlign = 'right';
    g.fillText(`${UBOOT.VIEW} m`, cx + R - 4, cy + R - 4);
  };
  const loop = () => {
    if (!canvas.isConnected) {
      ro.disconnect();
      return;
    }
    try {
      draw();
    } catch (e) {
      console.error(e);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  return () => {
    const st = game();
    const p = priv();
    if (!st || !p) return;
    if (p !== last) {
      last = p;
      gotAt = performance.now();
    }
    // Rückmeldungen (beim ersten Stand nichts nachholen)
    const newest = p.fx.length ? p.fx[p.fx.length - 1].seq : 0;
    if (fxSeen < 0) fxSeen = newest;
    for (const f of p.fx) {
      if (f.seq <= fxSeen) continue;
      fxSeen = f.seq;
      show(f.k);
    }
    q(root, '.ub-hull').innerHTML = `RUMPF ${'<b class="on">■</b>'.repeat(p.hp)}${'<b>□</b>'.repeat(Math.max(0, UBOOT.HP - p.hp))}`;
    const nm = q(root, '.ub-noise');
    (nm.firstElementChild as HTMLElement).style.width = `${Math.round(p.noise * 100)}%`;
    nm.classList.toggle('loud', p.noise > 0.45);
    q(root, '.ub-time').textContent = st.sub === 'play' ? timerText((sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`) : '';
    const alive = Object.values(st.players).filter((x) => x.alive).length;
    q(root, '.ub-left').textContent = st.final ? '📡 Suchschiff!' : `${alive} Boote tauchen`;
    msg.textContent = st.sub === 'countdown' ? `Gleich geht’s los … ${timerText((s) => String(s))}` : p.away ? 'Verbindung weg – Boot eingefroren' : '';
    const play = st.sub === 'play' && p.alive && !p.away;
    torp.disabled = !play || p.torp > 0;
    ping.disabled = !play || p.ping > 0;
    q(root, '.ub-torp-s').textContent = p.torp > 0 ? `lädt ${Math.ceil(p.torp / 1000)}s` : 'geradeaus';
    q(root, '.ub-ping-s').textContent = p.ping > 0 ? `in ${Math.ceil(p.ping / 1000)}s` : 'macht laut';
    (q(root, '.ub-torp .ub-cd') as HTMLElement).style.transform = `scaleY(${play ? Math.min(1, p.torp / UBOOT.TORP_RELOAD_MS) : 1})`;
    (q(root, '.ub-ping .ub-cd') as HTMLElement).style.transform = `scaleY(${play ? Math.min(1, p.ping / UBOOT.PING_CD_MS) : 1})`;
  };
}
