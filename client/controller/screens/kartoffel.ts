import { KF, KF_HEAT_NAMES, type KfPotato, type KfState, kfLeftDir, kfTarget } from '../../../shared/kartoffel';
import { drawPotato } from '../../art/kartoffel';
import { type Screen, app, colorOfId, el, escapeHtml, handyMode, nameOf, q, send, store, tvHint } from '../core';
import { standingsPanel } from '../handy';
import { haptic } from '../haptic';
import { swatchHtml } from '../farbsicht';

/**
 * Heiße Kartoffel am Handy (hochkant): Kopf mit Herzen und Runde, darunter die Bühne – links und rechts die Namen der
 * Nachbarn (◀ / ▶), oben in den Ecken die Ziele des Bogenwurfs (über den Nachbarn hinweg), in der Mitte die Kartoffel
 * groß (Pixel-Canvas, wird mit der Brenndauer heißer, dampft, wackelt; das Handy vibriert immer schneller).
 * Seitlich wischen = weitergeben, schräg nach oben = Bogenwurf; Antippen der Namen geht auch. Glüht sie, erst 3× auf
 * die Kartoffel tippen (pusten). Ein Screen fürs ganze Spiel (`kf-game`), danach nur Werte aktualisieren.
 *
 * Welche Wischrichtung welche Kreisrichtung ist, rechnet `kfLeftDir()` aus dem eigenen Sitzplatz am TV – so zeigt
 * links am Handy auf den Nachbarn, der am Fernseher links sitzt. Entscheiden tut der Server.
 */

const game = (): KfState | null => (store.state?.mini?.kind === 'kartoffel' ? store.state.mini.state : null);

export function pickKartoffel(s: KfState): Screen {
  ensureStyle();
  const id = store.playerId!;
  const me = s.players[id];
  // Handy-Modus (kein TV): Zuschauer und Verbrannte sehen den Sitzkreis am Handy – wer die Kartoffel hat, Leben, raus
  const h = handyMode() ? '-h' : '';
  if (!me) return [`spectate${h}`, () => withCircle(info('Du schaust zu', tvHint('Die Kartoffel kreist – schau auf den Fernseher!')))];
  if (s.sub === 'over') return [`kf-over${h}`, buildOver];
  if (!me.alive) return [`kf-out${h}`, () => withCircle(buildOut())];
  return ['kf-game', buildGame];
}

function info(title: string, sub: string) {
  app.append(el(`<div class="center"><h2>${escapeHtml(title)}</h2>${sub ? `<p>${escapeHtml(sub)}</p>` : ''}</div>`));
  return null;
}

function buildOut() {
  const s = game();
  const me = s?.players[store.playerId!];
  app.append(el(`<div class="center kf-outbox"><h2>🔥 VERBRANNT!</h2><p>Raus in Runde ${me?.out ?? '?'} · ${me?.passes ?? 0} Würfe</p><p class="kf-dim">Tipp unten, wer am Ende noch kühle Finger hat!</p></div>`));
  haptic('bad');
  return null;
}

/** Handy-Modus: Sitzkreis als Liste (Uhrzeigersinn) – 🥔 beim Halter, Leben, Verbrannte durchgestrichen */
function withCircle(upd: (() => void) | null): (() => void) | null {
  if (!handyMode()) return upd;
  const stand = standingsPanel('🥔 Im Kreis');
  app.append(stand.root);
  const sync = () => {
    const s = game();
    if (!s) return;
    const holders = new Set(s.potatoes.map((p) => p.holder));
    stand.update(
      s.order.map((id) => {
        const p = s.players[id];
        const hot = holders.has(id) && !!p?.alive && s.sub !== 'over';
        const text = !p ? '' : !p.alive ? '💀' : `${hot ? '🥔 · ' : ''}❤️ ${p.lives}`;
        return { id, text, out: !p?.alive, active: hot };
      }),
    );
  };
  sync();
  return () => {
    upd?.();
    sync();
  };
}

function buildOver() {
  const root = el(`<div class="center kf-outbox"><h2 class="kf-over-t"></h2><p class="kf-over-s"></p></div>`);
  app.append(root);
  return () => {
    const s = game();
    if (!s) return;
    const id = store.playerId!;
    const me = s.players[id];
    q(root, '.kf-over-t').textContent = s.winner === id ? '🥔 SIEG! 🥔' : me ? `Platz ${me.place ?? '?'}` : 'Vorbei!';
    q(root, '.kf-over-s').textContent = s.winner ? (s.winner === id ? 'Nur du hast noch kühle Finger!' : `${nameOf(s.winner)} gewinnt!`) : tvHint('Schau auf den Fernseher!', 'Gleich kommt das Ergebnis.');
  };
}

// ------------------------------------------------------------------ Spiel

/** Wer kann die Kartoffel gerade bekommen (wie am Server: lebt, nicht abwesend) */
const reachable = (s: KfState) => (id: string) => !!s.players[id]?.alive && !s.players[id]?.away;

/** Sitzt `other` (im Kreis gezählt) eher links (−1) oder rechts (1) von mir – so, wie das Handy die Nachbarn zeigt */
function sideOf(s: KfState, me: string, other: string): -1 | 1 {
  const n = s.order.length;
  const i = s.order.indexOf(me);
  const j = s.order.indexOf(other);
  const ld = kfLeftDir(i, n);
  const dl = ((((j - i) * ld) % n) + n) % n;
  return dl <= n - dl ? -1 : 1;
}

function chip(id: string | null, arrow: 'l' | 'r', arc: boolean) {
  if (!id) return '';
  const c = colorOfId(id);
  const color = store.state?.players.find((p) => p.id === id)?.color ?? 0;
  const name = escapeHtml(nameOf(id).replace(/^Bot\s+/, ''));
  const pre = arc ? (arrow === 'l' ? '↖ Bogen: ' : 'Bogen: ') : arrow === 'l' ? '◀ ' : '';
  const post = arc ? (arrow === 'r' ? ' ↗' : '') : arrow === 'r' ? ' ▶' : '';
  return `<span class="kf-dot" style="background:${c.hex}"></span>${swatchHtml(color)}<b>${pre}${name}${post}</b>`;
}

function buildGame() {
  const root = el(`
    <div class="kf">
      <div class="kf-head"><span class="kf-lives"></span><span class="kf-round"></span><span class="kf-pass"></span></div>
      <div class="kf-stage">
        <button class="kf-chip kf-arc kf-al" data-side="l" data-arc="1"></button>
        <button class="kf-chip kf-arc kf-ar" data-side="r" data-arc="1"></button>
        <button class="kf-chip kf-nb kf-l" data-side="l"></button>
        <button class="kf-chip kf-nb kf-r" data-side="r"></button>
        <canvas class="kf-cv" width="72" height="60"></canvas>
        <div class="kf-badge"></div>
        <div class="kf-flash"></div>
      </div>
      <div class="kf-say"><b></b><small></small></div>
    </div>
  `);
  app.append(root);
  const stage = q(root, '.kf-stage');
  const cv = q<HTMLCanvasElement>(root, '.kf-cv');
  const g = cv.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const livesEl = q(root, '.kf-lives');
  const roundEl = q(root, '.kf-round');
  const passEl = q(root, '.kf-pass');
  const sayB = q(root, '.kf-say b');
  const saySmall = q(root, '.kf-say small');
  const badge = q(root, '.kf-badge');
  const flashEl = q(root, '.kf-flash');
  const chips = {
    l: q<HTMLButtonElement>(root, '.kf-l'),
    r: q<HTMLButtonElement>(root, '.kf-r'),
    al: q<HTMLButtonElement>(root, '.kf-al'),
    ar: q<HTMLButtonElement>(root, '.kf-ar'),
  };

  const id = store.playerId!;
  /** Wurf geschickt: Kartoffel-Wurf-Zähler → Zeitpunkt (bis der Server antwortet, keine zweite Meldung) */
  let sent: { key: string; at: number; side: 'l' | 'r'; arc: boolean } | null = null;
  /** Wann der aktuelle Snapshot kam (Brenndauer weiterzählen) */
  let snapAt = performance.now();
  let lastBoom = 0;
  let lastHeld = '';
  let nextBuzz = 0;
  let puffs: { x: number; y: number; t: number }[] = [];
  let boomUntil = 0;
  let boomMine = false;

  const mine = (s: KfState): KfPotato[] => s.potatoes.filter((p) => p.holder === id);
  /** Die Kartoffel, die als Nächstes weiter kann (gelandet), sonst die erste gehaltene */
  const active = (s: KfState): KfPotato | null => {
    const m = mine(s);
    const landed = m.filter((p) => p.catchIn <= (performance.now() - snapAt));
    return landed[0] ?? m[0] ?? null;
  };
  const leftDir = (s: KfState) => kfLeftDir(s.order.indexOf(id), s.order.length);

  const throwIt = (side: 'l' | 'r', arc: boolean) => {
    const s = game();
    if (!s || s.sub !== 'play') return;
    const p = active(s);
    if (!p) return;
    const since = performance.now() - snapAt;
    if (p.catchIn > since + 40) return toast('Sie fliegt noch …');
    if (p.blow > 0) {
      haptic('tick');
      return toast('Erst pusten! Tippen!');
    }
    const key = `${p.id}-${p.seq}`;
    if (sent?.key === key && performance.now() - sent.at < 900) return;
    const ld = leftDir(s);
    const dir = side === 'l' ? ld : ld === 1 ? -1 : 1;
    sent = { key, at: performance.now(), side, arc };
    send('pass', { p: p.id, dir, arc });
    haptic('tap');
  };

  const blowIt = () => {
    const s = game();
    if (!s || s.sub !== 'play') return;
    const p = active(s);
    if (!p || p.blow <= 0) return;
    send('blow', { p: p.id });
    haptic('tap');
    puffs.push({ x: 36 + (Math.random() - 0.5) * 10, y: 12, t: performance.now() });
  };

  /** Kurzer Hinweis statt der kleinen Zeile („Erst pusten!“) – bis dahin überschreibt das Update ihn nicht */
  let toastUntil = 0;
  const toast = (t: string) => {
    saySmall.textContent = t;
    toastUntil = performance.now() + 900;
  };

  // ---- Eingabe: Wischen auf der Bühne, Tippen = pusten, Namen antippen = werfen
  let start: { x: number; y: number; t: number; pid: number } | null = null;
  let fired = false;
  stage.addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('.kf-chip')) return;
    e.preventDefault();
    start = { x: e.clientX, y: e.clientY, t: performance.now(), pid: e.pointerId };
    fired = false;
  });
  const judge = (dx: number, dy: number, final: boolean) => {
    const d = Math.hypot(dx, dy);
    if (d < KF.SWIPE_MIN) return false;
    // Senkrecht nach unten: kein Wurf
    if (Math.abs(dx) < Math.abs(dy) * 0.35) {
      if (final) toast('Zur Seite wischen!');
      return final;
    }
    const arc = dy < 0 && -dy > Math.abs(dx) * 0.6;
    throwIt(dx < 0 ? 'l' : 'r', arc);
    return true;
  };
  stage.addEventListener('pointermove', (e) => {
    if (!start || e.pointerId !== start.pid || fired) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    // Schon unterwegs werfen, sobald die Richtung klar ist (schneller als erst beim Loslassen)
    if (Math.hypot(dx, dy) > KF.SWIPE_MIN * 1.8) fired = judge(dx, dy, false);
  });
  const up = (e: PointerEvent) => {
    if (!start || e.pointerId !== start.pid) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (!fired) {
      if (Math.hypot(dx, dy) < 12) blowIt();
      else judge(dx, dy, true);
    }
    start = null;
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', () => (start = null));
  for (const b of Object.values(chips)) {
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      throwIt(b.dataset.side as 'l' | 'r', b.dataset.arc === '1');
    });
  }

  // ---- Zeichnen
  const draw = () => {
    if (!cv.isConnected) return;
    const s = game();
    const now = performance.now();
    g.clearRect(0, 0, cv.width, cv.height);
    if (s) {
      const p = mine(s)[0];
      const since = now - snapAt;
      const flying = p ? p.catchIn > since : false;
      const sentNow = !!p && sent?.key === `${p.id}-${p.seq}` && now - sent.at < 700;
      if (p && !sentNow && s.sub !== 'boom') {
        const heat = p.heat;
        const k = flying ? 1 - Math.max(0, p.catchIn - since) / Math.max(1, p.catchIn) : 1;
        const wob = Math.sin(now / (90 - heat * 15)) * (1 + heat);
        const hop = Math.abs(Math.sin(now / (160 - heat * 25))) * (2 + heat);
        // Glut-Schein
        if (heat > 0) {
          const grd = g.createRadialGradient(36, 34, 2, 36, 34, 34);
          grd.addColorStop(0, heat >= 3 ? 'rgba(255,220,120,0.7)' : heat === 2 ? 'rgba(255,120,60,0.5)' : 'rgba(255,160,80,0.3)');
          grd.addColorStop(1, 'rgba(255,120,60,0)');
          g.fillStyle = grd;
          g.fillRect(0, 0, cv.width, cv.height);
        }
        // Anflug von der Seite des Werfers (links/rechts wie am TV), aus dem Feuer von oben
        const side = p.from ? sideOf(s, id, p.from) : 0;
        const x = flying ? 36 + side * (1 - k) * 58 : 36 + wob * 0.6;
        const y = flying ? (side ? 34 - Math.sin(k * Math.PI) * 14 : -10 + 44 * k) : 34 - hop;
        drawPotato(g, x, y, 4, heat, now);
        // Dampf
        if (heat >= 1 && !flying && Math.random() < 0.08 * heat) puffs.push({ x: 24 + Math.random() * 22, y: y - 17, t: now });
      } else if (s.sub === 'play' || s.sub === 'ready') {
        // Leere Hände: blasse Kartoffel
        g.globalAlpha = 0.18;
        drawPotato(g, 36, 34, 4, 0, 0, false);
        g.globalAlpha = 1;
      }
      puffs = puffs.filter((f) => now - f.t < 900);
      // Dampfwölkchen steigen über der Kartoffel auf (Kreuzform statt Quadrat)
      for (const f of puffs) {
        const a = (now - f.t) / 900;
        g.fillStyle = `rgba(255,248,232,${(0.55 * (1 - a)).toFixed(2)})`;
        const r = Math.round(1 + a * 3);
        const x = Math.round(f.x + Math.sin(f.t + a * 6) * 2);
        const y = Math.round(f.y - a * 14);
        g.fillRect(x - r, y - r + 1, r * 2, r * 2 - 2);
        g.fillRect(x - r + 1, y - r, r * 2 - 2, r * 2);
      }
      // Vibration im Hitze-Takt, solange man sie hält
      if (p && !flying && s.sub === 'play' && now > nextBuzz) {
        nextBuzz = now + [1100, 700, 420, 220][p.heat];
        haptic(p.heat >= 2 ? 'tap' : 'tick');
      }
    }
    flashEl.classList.toggle('on', now < boomUntil);
    flashEl.classList.toggle('mine', boomMine);
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);

  // ---- Werte aktualisieren
  return () => {
    const s = game();
    if (!s) return;
    snapAt = performance.now();
    const me = s.players[id];
    if (!me) return;
    livesEl.innerHTML = s.practice ? '<i>ÜBUNG</i>' : Array.from({ length: s.lives }, (_, k) => `<span class="h${k < me.lives ? ' on' : ''}">♥</span>`).join('');
    roundEl.textContent = s.round ? `Runde ${s.round}` : '';
    passEl.textContent = s.practice ? '' : `${me.passes} Würfe`;

    const ok = reachable(s);
    const ld = leftDir(s);
    const rd: 1 | -1 = ld === 1 ? -1 : 1;
    const L = kfTarget(s.order, ok, id, ld);
    const R = kfTarget(s.order, ok, id, rd);
    const AL = kfTarget(s.order, ok, id, ld, 1);
    const AR = kfTarget(s.order, ok, id, rd, 1);
    const set = (b: HTMLButtonElement, html: string) => {
      if (b.dataset.html !== html) {
        b.dataset.html = html;
        b.innerHTML = html;
      }
      b.classList.toggle('hidden', !html);
    };
    set(chips.l, chip(L, 'l', false));
    set(chips.r, chip(R, 'r', false));
    set(chips.al, AL && AL !== L ? chip(AL, 'l', true) : '');
    set(chips.ar, AR && AR !== R ? chip(AR, 'r', true) : '');

    const held = mine(s);
    const p = held[0];
    const heldKey = held.map((x) => `${x.id}-${x.seq}`).join(',');
    if (heldKey !== lastHeld) {
      if (held.length && held.some((x) => !lastHeld.includes(`${x.id}-${x.seq}`))) haptic('hit');
      lastHeld = heldKey;
    }
    badge.textContent = held.length > 1 ? '×2' : '';
    root.classList.toggle('hold', !!p && s.sub === 'play');
    root.classList.toggle('glow', !!p && p.heat >= KF.GLOW);
    for (const b of Object.values(chips)) b.classList.toggle('live', !!p && s.sub === 'play' && p.catchIn === 0 && p.blow === 0);

    // BUMM
    if (s.boom && s.boom.seq !== lastBoom && s.sub === 'boom') {
      lastBoom = s.boom.seq;
      boomMine = s.boom.holder === id;
      boomUntil = performance.now() + (boomMine ? 900 : 350);
      haptic(boomMine ? 'bad' : 'tick');
    }

    // Ansage unten
    let big = '';
    let small = '';
    if (s.sub === 'countdown') {
      big = 'GLEICH HEISS!';
      small = 'Wisch sie zur Seite weiter';
    } else if (s.sub === 'boom' && s.boom) {
      const mineBoom = s.boom.holder === id;
      big = mineBoom ? (s.practice ? 'BUMM! (Übung)' : me.alive ? 'BUMM! −1 ♥' : 'BUMM! RAUS!') : 'BUMM!';
      small = mineBoom ? 'Autsch – verbrannt!' : `bei ${nameOf(s.boom.holder)}`;
    } else if (p && s.sub === 'play') {
      if (p.catchIn > 0) {
        big = 'SIE KOMMT!';
        small = p.from ? `von ${nameOf(p.from)}` : 'aus dem Feuer';
      } else if (p.blow > 0) {
        big = `PUSTEN! ${p.blow}×`;
        small = 'auf die Kartoffel tippen';
      } else {
        big = 'WISCH!';
        small = `${KF_HEAT_NAMES[p.heat]} – weg damit!`;
      }
    } else if (p && s.sub === 'ready') {
      big = 'SIE KOMMT!';
      small = 'frisch aus dem Feuer';
    } else if (s.potatoes.length) {
      // Wo ist sie? Kürzester Weg im Kreis
      const steps = (dir: 1 | -1, holder: string) => {
        let k = 0;
        let cur = id;
        for (let i = 0; i < s.order.length; i++) {
          const nx = kfTarget(s.order, ok, cur, dir);
          if (!nx || nx === id) return 99;
          k++;
          if (nx === holder) return k;
          cur = nx;
        }
        return 99;
      };
      const near = s.potatoes
        .map((x) => ({ x, l: steps(ld, x.holder), r: steps(rd, x.holder) }))
        .sort((a, b) => Math.min(a.l, a.r) - Math.min(b.l, b.r))[0];
      const k = Math.min(near.l, near.r);
      big = k === 1 ? 'GLEICH BEI DIR!' : 'AUFPASSEN!';
      small = `🥔 bei ${nameOf(near.x.holder)}${k < 99 ? ` · ${k} ${near.l <= near.r ? '◀' : '▶'}` : ''}`;
    }
    if (sayB.textContent !== big) sayB.textContent = big;
    if (performance.now() > toastUntil && saySmall.textContent !== small) saySmall.textContent = small;
  };
}

// ------------------------------------------------------------------ Stil

function ensureStyle() {
  if (document.getElementById('kf-style')) return;
  const st = document.createElement('style');
  st.id = 'kf-style';
  st.textContent = `
.kf { display: flex; flex-direction: column; gap: 6px; flex: 1; min-height: 0; user-select: none; -webkit-user-select: none; }
.kf-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 10px; color: var(--ink); min-height: 22px; }
.kf-lives { display: flex; gap: 3px; font-size: 18px; line-height: 1; }
.kf-lives i { font-style: normal; font-size: 9px; color: #fff4d6; background: #a8542a; padding: 4px 6px; border: 2px solid var(--outline); }
.kf-lives .h { color: #c9b8a0; text-shadow: 1px 1px 0 var(--outline); }
.kf-lives .h.on { color: #e8304a; }
.kf-round { font-size: 9px; color: var(--ink-soft); }
.kf-pass { font-size: 9px; color: #a06a08; }
.kf-stage { position: relative; flex: 1; min-height: 240px; border: 3px solid var(--outline); background: radial-gradient(ellipse at 50% 62%, #8a4a2a 0%, #5a2e1e 45%, #2e1a1e 100%); box-shadow: inset 0 0 0 2px #c8763a; touch-action: none; overflow: hidden; display: flex; align-items: center; justify-content: center; }
.kf.hold .kf-stage { background: radial-gradient(ellipse at 50% 58%, #d0703a 0%, #8a3a22 45%, #3a1a1a 100%); }
.kf.glow .kf-stage { animation: kf-glow 0.5s steps(2) infinite; }
@keyframes kf-glow { 50% { box-shadow: inset 0 0 0 2px #ffd25e, inset 0 0 24px #ffb040; } }
.kf-cv { width: min(74%, 330px); image-rendering: pixelated; image-rendering: crisp-edges; pointer-events: none; }
.kf-chip { position: absolute; display: flex; align-items: center; gap: 5px; max-width: 46%; min-height: 40px; padding: 6px 8px; font-size: 9px; line-height: 1.4; color: #fff4d6; background: rgba(28,15,28,0.78); border: 2px solid #c8763a; box-shadow: none; text-align: left; overflow: hidden; }
.kf-chip b { font-weight: normal; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kf-chip.live { border-color: #ffd25e; color: #ffd25e; }
.kf-chip.hidden { display: none; }
.kf-l { left: 6px; bottom: 10px; }
.kf-r { right: 6px; bottom: 10px; flex-direction: row-reverse; text-align: right; }
.kf-arc { top: 8px; font-size: 8px; min-height: 32px; opacity: 0.85; border-style: dashed; }
.kf-al { left: 6px; }
.kf-ar { right: 6px; flex-direction: row-reverse; text-align: right; }
.kf-dot { flex: none; width: 10px; height: 10px; border: 2px solid var(--outline); }
.kf-chip .pl-sym { flex: none; }
.kf-badge { position: absolute; right: 22%; top: 30%; font-size: 16px; color: #ffd25e; text-shadow: 2px 2px 0 #1c0f1c; pointer-events: none; }
.kf-flash { position: absolute; inset: 0; pointer-events: none; background: #fff2c8; opacity: 0; transition: opacity 0.25s; }
.kf-flash.on { opacity: 0.55; transition: none; }
.kf-flash.on.mine { background: #ff5a3a; opacity: 0.75; }
.kf-say { display: flex; flex-direction: column; align-items: center; gap: 6px; min-height: 52px; text-align: center; }
.kf-say b { font-size: clamp(14px, 6vw, 24px); font-weight: normal; color: #a8342a; text-shadow: 2px 2px 0 #f4c890; }
.kf.hold .kf-say b { color: #c8401c; animation: kf-pulse 0.4s steps(2) infinite; }
@keyframes kf-pulse { 50% { transform: scale(1.06); } }
.kf-say small { font-size: 9px; color: var(--ink-soft); min-height: 12px; }
.kf-outbox h2 { font-size: 16px; color: #a8342a; }
.kf-dim { font-size: 9px; color: var(--ink-soft); }
`;
  document.head.append(st);
}
