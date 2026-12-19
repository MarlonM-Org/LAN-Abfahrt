import type { BouleState, BouleTrack, Point } from '../../../shared/types';
import { BOULE, bouleAim, boulePowerFor } from '../../../shared/boule';
import { type Screen, app, el, escapeHtml, handyMode, message, nameOf, q, send, store, tvHint } from '../core';
import type { BowlThrow } from '../bowlingThrow';
import { mountThrowInput } from '../throwInput';
import { failFeedback, feedbackCard, forgetFeedback, lastFeedback, rememberFeedback } from '../motionFeedback';
import { bouleFeedback } from '../throwFeedback';

const boule = () => (store.state?.mini?.kind === 'boule' ? store.state.mini.state : null);
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const pts = (n: number) => `${n} ${n === 1 ? 'Punkt' : 'Punkte'}`;

export function pickBoule(s: BouleState): Screen {
  const id = store.playerId!;
  if (!(id in s.ballsPer)) return ['spectate', message('Du schaust zu', 'Nächstes Spiel bist du dabei!')];
  if (s.sub === 'intro') {
    forgetFeedback('boule');
    const mine = mySide(s);
    const team = s.teams && mine ? `Du spielst für ${mine.name}. ` : '';
    return [
      'bo-intro',
      message(
        'Boule!',
        `${team}⚪ ${s.ballsPer[id]} pro Aufnahme · 🐷 nah ran · 🔙 hinten wirft · 🏆 ${s.target} Punkte (max. ${s.maxEnds} Aufnahmen)`,
      ),
    ];
  }
  if (s.sub === 'aim' && s.turn === id) return [`bo-aim-${s.aimSeq}`, () => buildAim(s)];
  return ['bo-watch', () => buildWatch()];
}

const mySide = (s: BouleState) => s.sides.find((x) => x.members.includes(store.playerId!));

// ------------------------------------------------------------------ Mini-Karte (hochkant: Kreis unten, nach oben werfen)

/**
 * Handy-Modus: was die Karte statt des Stands zeigen soll – Positionen aus der Wurf-Aufzeichnung (`null` = nicht
 * zeichnen), die fliegende Kugel (h = Höhe über dem Boden), goldene Ringe um gezählte Kugeln, Messkreis ums Schweinchen
 */
interface MapView {
  jack: Point | null;
  balls: (Point | null)[];
  flying?: { x: number; y: number; h: number } | null;
  ring?: number[];
  radius?: number;
  /** Lupe: nur der Ausschnitt ± r um diesen Punkt (Welt-px), sonst der ganze Platz */
  win?: { x: number; y: number; r: number };
}

function drawMap(c: HTMLCanvasElement, s: BouleState, v?: MapView) {
  const g = c.getContext('2d')!;
  const W = c.width;
  const H = c.height;
  // Weltausschnitt: Weite (x) 0 … 450 nach oben, seitlich (y) Y0 … Y1 nach rechts
  const lat0 = BOULE.Y0;
  const lat1 = BOULE.Y1;
  const win = v?.win;
  const sc = win ? Math.min(W, H) / (2 * win.r) : Math.min(W / (lat1 - lat0), H / (BOULE.X1 - BOULE.X0));
  const ox = (W - (lat1 - lat0) * sc) / 2;
  const P = win
    ? (x: number, y: number) => ({ u: W / 2 + (y - win.y) * sc, v: H / 2 - (x - win.x) * sc })
    : (x: number, y: number) => ({ u: ox + (y - lat0) * sc, v: H - (x - BOULE.X0) * sc });
  g.clearRect(0, 0, W, H);
  // Kiesplatz in der Steinmauer (wie am TV: Dorfplatz in der Provence)
  const fw = (lat1 - lat0) * sc;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const peb = ['#c7bba4', '#e4dccb', '#9f968a', '#cba982', '#f1ebdf'];
  if (win) {
    // Lupe: Kies überall, außerhalb des Platzes die Mauer
    g.fillStyle = '#80725d';
    g.fillRect(0, 0, W, H);
    const a = P(BOULE.X1, lat0);
    const b = P(BOULE.X0, lat1);
    g.fillStyle = '#d9cfbb';
    g.fillRect(a.u, a.v, b.u - a.u, b.v - a.v);
    for (let i = 0; i < (W * H) / 9; i++) {
      g.fillStyle = peb[i % peb.length];
      const px = Math.floor(rnd() * W);
      const py = Math.floor(rnd() * H);
      if (px >= a.u && px < b.u && py >= a.v && py < b.v) g.fillRect(px, py, 1, 1);
    }
  } else {
    g.fillStyle = '#d9cfbb';
    g.fillRect(ox, 0, fw, H);
    for (let i = 0; i < (fw * H) / 9; i++) {
      g.fillStyle = peb[i % peb.length];
      g.fillRect(Math.floor(ox + rnd() * fw), Math.floor(rnd() * H), 1, 1);
    }
    g.strokeStyle = '#ab9c7f';
    g.lineWidth = 3;
    g.strokeRect(ox + 1.5, 1.5, fw - 3, H - 3);
    g.strokeStyle = '#80725d';
    g.lineWidth = 1;
    g.strokeRect(ox + 3.5, 3.5, fw - 7, H - 7);
  }
  const ci = P(BOULE.CIRCLE.x, BOULE.CIRCLE.y);
  g.strokeStyle = '#d8473c';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(ci.u, ci.v, BOULE.CIRCLE_R * sc, 0, Math.PI * 2);
  g.stroke();
  const jack = v ? v.jack : s.jack;
  if (v?.radius && jack) {
    // Messkreis: so nah liegt die beste Kugel der anderen – was drin liegt, zählt
    const p = P(jack.x, jack.y);
    g.strokeStyle = 'rgba(45, 27, 18, 0.55)';
    g.lineWidth = 1;
    g.setLineDash([2, 2]);
    g.beginPath();
    g.arc(p.u, p.v, v.radius * sc, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
  }
  s.balls.forEach((b, i) => {
    const at = v ? v.balls[i] : b;
    const fly = v?.flying && i === s.balls.length - 1 ? v.flying : null;
    if (!at && !fly) return;
    const side = s.sides.find((x) => x.id === b.side);
    const r = Math.max(3, BOULE.BALL_R * sc);
    let p = at ? P(at.x, at.y) : P(fly!.x, fly!.y);
    let rr = r;
    if (fly) {
      // Schatten am Boden, die Kugel darüber (größer, je höher)
      const sh = P(fly.x, fly.y);
      g.fillStyle = 'rgba(45, 27, 18, 0.3)';
      g.beginPath();
      g.arc(sh.u, sh.v, r * 0.8, 0, Math.PI * 2);
      g.fill();
      p = { u: sh.u, v: sh.v - fly.h * sc };
      rr = r * (1 + fly.h / 70);
    }
    g.fillStyle = hex(side?.color ?? 0x888888);
    g.beginPath();
    g.arc(p.u, p.v, rr, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#2d1b12';
    g.lineWidth = 1;
    g.stroke();
    if (v?.ring?.includes(i)) {
      g.strokeStyle = '#f2c33a';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(p.u, p.v, rr + 2, 0, Math.PI * 2);
      g.stroke();
    }
  });
  if (jack) {
    const p = P(jack.x, jack.y);
    g.fillStyle = '#d6823a';
    g.beginPath();
    g.arc(p.u, p.v, win ? Math.max(3.5, BOULE.JACK_R * sc) : 3.5, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#2d1b12';
    g.lineWidth = 2;
    g.stroke();
  }
}

// ------------------------------------------------------------------ Werfen

function buildAim(s: BouleState) {
  const seq = s.aimSeq;
  const id = store.playerId!;
  const jackPow = s.jack ? Math.round(boulePowerFor(bouleAim(s.jack).dist) * 100) : 50;
  const jackAng = s.jack ? bouleAim(s.jack).angle / BOULE.ANGLE_MAX : 0;
  const dirTxt = Math.abs(jackAng) < 0.15 ? 'gerade' : jackAng > 0 ? 'etwas rechts' : 'etwas links';
  const lead = s.leader ? s.sides.find((x) => x.id === s.leader) : null;
  const root = el(`
    <h2>Du bist dran!</h2>
    <div class="top-row"><span>Aufnahme ${s.end}/${s.maxEnds}</span><span class="bo-left">noch ${s.left[id]} ${s.left[id] === 1 ? 'Kugel' : 'Kugeln'}</span></div>
    <div class="bo-head">
      <canvas class="bo-map" width="96" height="150"></canvas>
      <div class="bo-info">
        <p class="bo-lead">${lead ? `${escapeHtml(lead.name)} liegt vorn` : 'Noch keine Kugel im Spiel'}</p>
        <p>Schweinchen: <b>${jackPow} %</b> Kraft, ${dirTxt}</p>
        <div class="bo-style">
          <button class="small bo-legen on">Legen</button>
          <button class="small bo-schiessen">Schießen</button>
        </div>
        <p class="bo-style-hint">Hoher Bogen, rollt aus</p>
      </div>
    </div>
    <div class="bw-area bo-area"></div>
  `);
  app.append(root);
  drawMap(q<HTMLCanvasElement>(root, '.bo-map'), s);
  const area = q(root, '.bw-area');
  const card = feedbackCard(true);
  area.before(card.root);
  card.set(lastFeedback('boule'));

  let shoot = false;
  const legen = q(root, '.bo-legen');
  const schiessen = q(root, '.bo-schiessen');
  const hint = q(root, '.bo-style-hint');
  const setStyle = (v: boolean) => {
    shoot = v;
    legen.classList.toggle('on', !v);
    schiessen.classList.toggle('on', v);
    hint.textContent = v ? 'Flach & hart – Kugeln wegschießen!' : 'Hoher Bogen, rollt aus';
    send('style', { shoot: v });
  };
  legen.addEventListener('click', () => setStyle(false));
  schiessen.addEventListener('click', () => setStyle(true));

  const input = mountThrowInput(
    area,
    root,
    {
      ask: '📱 Wie echtes Boule: Knopf halten, von unten schwingen, loslassen.',
      motionHint: '📱 Halten · schwingen · loslassen · 💪 = Weite · ↔ = Richtung',
      padText: 'Kugel nach oben wischen!<br/>Schnell = weit · schräg = Richtung · im Bogen = Effet',
      padClass: 'bo-pad',
    },
    (t: BowlThrow, info) => {
      navigator.vibrate?.(40);
      send('throw', { seq, ...t, shoot });
      const fb = bouleFeedback(t, info, s.jack ? jackPow / 100 : null, jackAng, shoot);
      rememberFeedback('boule', fb);
      card.set(fb);
      q(root, '.bo-head').classList.add('hidden');
      area.innerHTML = '';
      area.append(el(`<div class="center"><h2>${shoot ? 'Schuss!' : 'Wurf!'}</h2><p>${tvHint('Schau auf den Fernseher!')}</p></div>`));
    },
    { onStart: () => card.dim(), onFail: (reason, info) => card.set(failFeedback(reason, info)) },
  );

  return () => {
    const st = boule();
    if (!st || st.sub !== 'aim' || st.aimSeq !== seq) input.stop();
  };
}

// ------------------------------------------------------------------ Handy-Modus: Karte beim Zuschauen

/** Positionen zur Zeit `t` (ms nach dem Wurf) – wie am TV (BouleScene): erst der Bogen, dann die Keyframes */
function trackView(tr: BouleTrack, t: number): MapView {
  const n = tr.paths.length;
  const at = (i: number, f: number): Point => {
    const arr = tr.paths[i];
    if (arr.length <= 2) return { x: arr[0], y: arr[1] };
    const m = arr.length / 2;
    const a = Math.min(m - 1, Math.floor(f));
    const b = Math.min(m - 1, a + 1);
    const k = f - a;
    return { x: arr[a * 2] + (arr[b * 2] - arr[a * 2]) * k, y: arr[a * 2 + 1] + (arr[b * 2 + 1] - arr[a * 2 + 1]) * k };
  };
  if (t < tr.flightMs) {
    const u = t / tr.flightMs;
    return {
      jack: at(0, 0),
      balls: Array.from({ length: n - 1 }, (_, i) => (i === n - 2 ? null : at(i + 1, 0))),
      flying: { x: tr.from.x + (tr.land.x - tr.from.x) * u, y: tr.from.y + (tr.land.y - tr.from.y) * u, h: 4 * tr.arc * u * (1 - u) },
    };
  }
  const f = Math.min(tr.frames - 1, (t - tr.flightMs) / 1000 / tr.dt);
  return { jack: at(0, f), balls: Array.from({ length: n - 1 }, (_, i) => at(i + 1, f)) };
}

/** Index der Kugel am nächsten am Schweinchen (die liegt) */
function nearestBall(s: BouleState): number[] {
  if (!s.jack || !s.leader) return [];
  let best = -1;
  let d = Infinity;
  s.balls.forEach((b, i) => {
    const di = Math.hypot(b.x - s.jack!.x, b.y - s.jack!.y);
    if (di < d) (d = di), (best = i);
  });
  return best < 0 ? [] : [best];
}

/**
 * Karte fürs Zuschauen ohne TV: spielt den Wurf aus der Aufzeichnung ab (eigene Bildrate), sonst der Stand mit
 * Ring um die Kugel, die liegt, bzw. beim Messen um alle, die zählen. `onDone` = Wurf fertig abgespielt.
 */
function watchMap(canvas: HTMLCanvasElement, zoom: HTMLCanvasElement, onDone: () => void) {
  let seq = -1;
  let t0 = 0;
  let raf = 0;
  let rolling = false;
  let key = '';
  /** ganzer Platz + Lupe ums Schweinchen (± 30 px – da sieht man, wer näher liegt) */
  const paint = (s: BouleState, v: MapView) => {
    drawMap(canvas, s, v);
    const j = v.jack ?? s.jack;
    zoom.classList.toggle('off', !j);
    if (j) drawMap(zoom, s, { ...v, win: { x: j.x, y: j.y, r: 30 } });
  };
  const still = (s: BouleState) => {
    const er = s.sub === 'measure' ? s.endResult : null;
    const k = JSON.stringify([s.balls, s.jack, s.sub, er]);
    if (k === key) return;
    key = k;
    paint(s, { jack: s.jack, balls: s.balls, ring: er ? er.counting : nearestBall(s), radius: er?.radius });
  };
  const loop = () => {
    raf = 0;
    const s = boule();
    if (!s || !canvas.isConnected) return;
    const tr = s.sub === 'roll' && s.last?.seq === seq ? s.last.track : null;
    const t = performance.now() - t0;
    if (!tr || t >= tr.flightMs + tr.frames * tr.dt * 1000) {
      rolling = false;
      key = '';
      still(s);
      onDone();
      return;
    }
    paint(s, trackView(tr, t));
    raf = requestAnimationFrame(loop);
  };
  return {
    rolling: () => rolling,
    update(s: BouleState) {
      if (s.sub === 'roll' && s.last?.track && s.last.seq !== seq) {
        seq = s.last.seq;
        t0 = performance.now();
        rolling = true;
      }
      if (rolling) {
        if (!raf) raf = requestAnimationFrame(loop);
        return;
      }
      still(s);
    },
  };
}

// ------------------------------------------------------------------ Zuschauen

function buildWatch() {
  // Handy-Modus (kein TV): Karte links, Stand rechts daneben
  const hm = handyMode();
  const root = el(`
    <div class="center bw-watch${hm ? ' bo-hwatch' : ''}">
      <h2 class="headline"></h2>
      <p class="sub"></p>
    </div>
    ${hm ? '<div class="bo-hrow"><canvas class="bo-map bo-wmap" width="64" height="150"></canvas><div class="bo-hside"><div class="panel bo-board"></div><canvas class="bo-zoom" width="88" height="88"></canvas><p class="bo-zcap">🔍 am Schweinchen</p></div></div>' : '<div class="panel bo-board"></div>'}
  `);
  app.append(root);
  const board = q(root, '.bo-board');
  const card = feedbackCard();
  (hm ? q(root, '.bo-hrow') : board).before(card.root);
  const map = hm ? watchMap(q<HTMLCanvasElement>(root, '.bo-wmap'), q<HTMLCanvasElement>(root, '.bo-zoom'), () => update()) : null;
  let boardKey = '';
  const update = () => {
    const s = boule();
    if (!s) return;
    map?.update(s);
    const id = store.playerId!;
    const mine = mySide(s);
    const lead = s.sides.find((x) => x.id === s.leader);
    const leadTxt = lead ? `${lead.id === mine?.id ? (s.teams ? 'Dein Team liegt' : 'Du liegst') : `${lead.name} liegt`} am Schweinchen.` : '';
    let head = '';
    let sub = '';
    if (s.sub === 'over') {
      const best = Math.max(...s.sides.map((x) => x.score));
      head = mine && mine.score === best ? (s.teams ? 'Dein Team gewinnt!' : 'Du hast gewonnen!') : 'Spiel vorbei!';
      sub = mine ? `${s.teams ? 'Dein Team hat' : 'Du hast'} ${pts(mine.score)}.` : '';
    } else if (s.sub === 'place') {
      head = `Aufnahme ${s.end}`;
      sub = 'Das Schweinchen fliegt …';
    } else if (s.sub === 'roll' && s.last) {
      head = s.last.playerId === id ? 'Deine Kugel rollt …' : `${nameOf(s.last.playerId)} ${s.last.shoot ? 'schießt' : 'legt'} …`;
      // Ohne TV rollt die Kugel auf der Karte – danach steht da, wer jetzt liegt
      sub = tvHint('Schau auf den Fernseher!', map?.rolling() ? '' : leadTxt);
    } else if (s.sub === 'measure' && s.endResult) {
      const r = s.endResult;
      const side = s.sides.find((x) => x.id === r.side);
      head = side ? `${side.id === mine?.id ? (s.teams ? 'Dein Team' : 'Du') : side.name}: +${pts(r.points)}` : 'Keiner punktet';
      sub = 'Es wird gemessen …';
    } else {
      head = s.turn ? `${nameOf(s.turn)} ist dran` : '';
      sub = leadTxt;
      if (s.turn && mine?.members.includes(s.turn) && s.turn !== id) sub += '\nDein Team ist dran – gebt Tipps!';
    }
    q(root, '.headline').textContent = head;
    q(root, '.sub').textContent = sub;
    const fb = lastFeedback('boule');
    if (fb !== card.current) card.set(fb);

    const key = JSON.stringify([s.sides.map((x) => x.score), s.left, s.turn, s.sub === 'over']);
    if (key === boardKey) return;
    boardKey = key;
    const rows = [...s.sides].sort((a, b) => b.score - a.score);
    board.innerHTML = rows
      .map((side) => {
        const left = side.members.reduce((a, m) => a + (s.left[m] ?? 0), 0);
        const dots = '●'.repeat(left);
        const label = s.teams ? side.name : side.name.replace(/^Bot\s+/, '');
        return `<div class="bo-row ${side.id === mine?.id ? 'me' : ''} ${s.turn && side.members.includes(s.turn) ? 'turn' : ''}"><i class="bo-sw" style="background:${hex(side.color)}"></i><span class="bw-name">${escapeHtml(label)}</span><span class="bo-dots" style="color:${hex(side.color)}">${dots}</span><b>${side.score}</b></div>`;
      })
      .join('');
  };
  return update;
}
