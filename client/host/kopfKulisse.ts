import Phaser from 'phaser';
import type { Team } from '../../shared/types';
import type { KbMode, KbState } from '../../shared/kopfball';
import { TEAM_INFO } from '../../shared/flunky';
import {
  COURT, STADION, STADION_AD_VARIANTS, coneBeam, courtRailing, courtShoeY, courtShoes, courtTrain, glowPix, ledText,
  paintKopfBackdrop, stadiumBoards, stadiumFans, stadiumFlag, stadiumMasts,
} from '../art/kopfball';
import { Pix } from '../art/pix';
import { ensureTex } from './ui';
import { clouds, sway, twinkle } from './ambient';

/**
 * Kulissen von Kopfball-Duell und Kopf-Korb am TV – alles hinter dem Spielgeschehen (Tiefe −1000 … −985),
 * reine Optik ohne Server:
 *
 * - Flutlicht-Stadion bei Nacht: Fanblöcke (links Gelb, rechts Blau) wippen, Fahnen wehen, Blitzlichter in der
 *   Tribüne, Flutlicht mit Lichtkegeln und Motten, Werbebanden wechseln, Anzeigetafel unterm Dach zeigt Stand
 *   und Lauftext. Tor: der Block des Teams springt, Blitzlichtgewitter, „TOR!“ blinkt auf der Tafel.
 * - Streetball-Court unter der Hochbahn: ab und zu fährt eine Bahn übers Viadukt, die Laterne flackert,
 *   Turnschuhe baumeln am Kabel, rosa Wolken ziehen. Korb: Laterne blitzt auf, die Schuhe schaukeln.
 *
 * Pro Szene in `create()` neu anlegen (Szenen werden wiederverwendet).
 */
export interface KopfKulisse {
  /** Neuer Snapshot (Anzeigetafel) */
  state(st: KbState): void;
  /** Tor bzw. Korb für `team`: Jubel */
  goal(team: Team): void;
}

const ADD = Phaser.BlendModes.ADD;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export function buildKopfKulisse(scene: Phaser.Scene, mode: KbMode): KopfKulisse {
  scene.add.image(0, 0, ensureTex(scene, `kb_bg_${mode}`, () => {
    const p = new Pix(480, 270);
    paintKopfBackdrop(p, mode);
    return p;
  })).setOrigin(0, 0).setDepth(-1000);
  return mode === 'fuss' ? stadion(scene) : court(scene);
}

/** Motten, die um eine Lampe kreisen */
function moths(scene: Phaser.Scene, x: number, y: number, n: number, depth: number) {
  for (let k = 0; k < n; k++) {
    const m = scene.add.rectangle(x, y, 1, 1, 0xfff4d0, 0.9).setDepth(depth);
    const a0 = rnd(0, Math.PI * 2);
    const rx = rnd(9, 16);
    const ry = rnd(4, 8);
    scene.tweens.addCounter({
      from: 0, to: Math.PI * 2, duration: rnd(1400, 2600), repeat: -1,
      onUpdate: (tw) => {
        const a = (tw.getValue() ?? 0) + a0;
        m.setPosition(Math.round(x + Math.cos(a) * rx), Math.round(y + Math.sin(a * 2) * ry));
      },
    });
  }
}

// ---------------------------------------------------------------- Flutlicht-Stadion

function stadion(scene: Phaser.Scene): KopfKulisse {
  const S = STADION;
  const fanY = S.RANKS - 4;
  twinkle(scene, { n: 18, y: [3, S.TRUSS - 3], depth: -999, color: 0xdfe6ff });

  // Fans: je Team zwei Ebenen (jeder zweite Sitz), damit sie versetzt wippen können
  const fans: Record<Team, Phaser.GameObjects.Image[]> = { A: [], B: [] };
  for (const t of ['A', 'B'] as Team[]) {
    for (const par of [0, 1]) {
      fans[t].push(scene.add.image(0, fanY, ensureTex(scene, `kb_fans_${t}${par}`, () => stadiumFans(t, par))).setOrigin(0, 0).setDepth(-998));
    }
  }
  const all = [...fans.A, ...fans.B];
  scene.time.addEvent({
    delay: 700, loop: true,
    callback: () => {
      const img = Phaser.Utils.Array.GetRandom(all) as Phaser.GameObjects.Image;
      if (Math.random() < 0.6 && !scene.tweens.isTweening(img)) scene.tweens.add({ targets: img, y: fanY - 1, duration: 120, yoyo: true, ease: 'Quad.Out' });
    },
  });

  // Fahnen: drei Stellungen im Wechsel und leichtes Schwenken um den Stangenfuß
  const flags = S.FLAGS.map(([x, row, t], i) => {
    for (let k = 0; k < 3; k++) ensureTex(scene, `kb_flag_${t}${k}`, () => stadiumFlag(t, k));
    const img = scene.add.image(x, S.RANKS + row * S.ROW + 4, `kb_flag_${t}0`).setOrigin(1.5 / 19, 1).setDepth(-997);
    return { img, t, ph: i };
  });
  sway(scene, flags.map((f) => f.img), { angle: 5, ms: 1300 });
  let tick = 0;
  let fastUntil = 0;
  let fastTeam: Team = 'A';
  scene.time.addEvent({
    delay: 75, loop: true,
    callback: () => {
      tick++;
      const now = scene.time.now;
      for (const f of flags) {
        const fast = now < fastUntil && f.t === fastTeam;
        if (!fast && tick % 2) continue;
        f.img.setTexture(`kb_flag_${f.t}${(Math.floor(tick / (fast ? 1 : 2)) + f.ph) % 3}`);
      }
    },
  });

  // Masten mit Lampenfeld, Werbebanden (wechseln alle paar Sekunden)
  scene.add.image(0, 0, ensureTex(scene, 'kb_masts', stadiumMasts)).setOrigin(0, 0).setDepth(-996);
  let ad = 0;
  const boards = scene.add.image(0, S.BOARD_Y, ensureTex(scene, 'kb_boards_0', () => stadiumBoards(0))).setOrigin(0, 0).setDepth(-996);
  scene.time.addEvent({
    delay: 9000, loop: true,
    callback: () => {
      ad = (ad + 1) % STADION_AD_VARIANTS;
      const key = ensureTex(scene, `kb_boards_${ad}`, () => stadiumBoards(ad));
      scene.tweens.add({ targets: boards, alpha: 0.25, duration: 80, yoyo: true, onYoyo: () => boards.setTexture(key) });
    },
  });

  // Flutlicht: Schein ums Lampenfeld, Lichtkegel schräg aufs Feld, Motten
  const glowKey = ensureTex(scene, 'kb_glow', () => glowPix(26));
  const coneKey = ensureTex(scene, 'kb_cone', () => coneBeam(170, 160));
  const cones: Phaser.GameObjects.Image[] = [];
  S.MASTS.forEach((mx, i) => {
    const cy = S.LAMP.y + S.LAMP.h / 2;
    const g = scene.add.image(mx, cy, glowKey).setDepth(-989).setBlendMode(ADD).setTint(0xfff0c0).setAlpha(0.75);
    scene.tweens.add({ targets: g, alpha: 0.55, duration: 1700 + i * 300, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    const c = scene.add.image(mx, S.LAMP.y + S.LAMP.h, coneKey).setOrigin(0.5, 0).setDepth(-991).setBlendMode(ADD)
      .setTint(0xfff6dc).setAlpha(0.2).setAngle(i ? 24 : -24);
    cones.push(c);
    moths(scene, mx, cy, 3, -988);
  });
  scene.time.addEvent({
    delay: 5200, loop: true,
    callback: () => {
      const c = Phaser.Utils.Array.GetRandom(cones) as Phaser.GameObjects.Image;
      if (Math.random() < 0.5) scene.tweens.add({ targets: c, alpha: 0.1, duration: 50, yoyo: true, repeat: 1 });
    },
  });

  // Blitzlichter in der Tribüne
  const flashKey = ensureTex(scene, 'kb_flash', () => {
    const p = new Pix(5, 5);
    p.hline(0, 2, 5, '#ffffff').vline(2, 0, 5, '#ffffff').rect(1, 1, 3, 3, '#ffffff');
    return p;
  });
  const flash = (side?: Team) => {
    const x = side === 'A' ? rnd(4, 236) : side === 'B' ? rnd(244, 476) : rnd(4, 476);
    const y = rnd(S.RANKS + 1, S.BOARD_Y - 6);
    const f = scene.add.image(Math.round(x), Math.round(y), flashKey).setDepth(-994).setBlendMode(ADD).setScale(0.6);
    scene.tweens.add({ targets: f, alpha: 0, scale: 1.3, duration: 170, onComplete: () => f.destroy() });
  };
  const flashLoop = () => scene.time.delayedCall(rnd(250, 1100), () => (flash(), flashLoop()));
  flashLoop();

  // Anzeigetafel unterm Dach: Stand und Lauftext (lange Texte laufen durch, `setCrop` hält sie im Rahmen)
  const T = S.SCREEN;
  const ledY = T.y + T.h / 2;
  const led = scene.add.image(T.x, ledY, ensureTex(scene, 'kb_led_blank', () => new Pix(1, 1))).setOrigin(0, 0.5).setDepth(-995);
  let scroll: Phaser.Tweens.Tween | null = null;
  const setLed = (parts: { t: string; c: string }[]) => {
    const key = `kb_led_${parts.map((q) => `${q.t}${q.c}`).join('_')}`;
    led.setTexture(ensureTex(scene, key, () => ledText(parts, 2))).setVisible(true);
    scroll?.stop();
    scroll = null;
    const w = led.width;
    const x0 = T.x + 2;
    const x1 = T.x + T.w - 2;
    if (w <= x1 - x0) {
      led.setPosition(T.x + Math.round((T.w - w) / 2), ledY).setCrop();
      return;
    }
    const v = { x: x1 };
    scroll = scene.tweens.add({
      targets: v, x: x0 - w, duration: (x1 - x0 + w) * 26, repeat: -1,
      onUpdate: () => {
        const x = Math.round(v.x);
        const c0 = Math.max(0, x0 - x);
        const c1 = Math.min(w, x1 - x);
        led.setPosition(x, ledY).setVisible(c1 > c0);
        if (c1 > c0) led.setCrop(c0, 0, c1 - c0, led.height);
      },
    });
  };
  const score = { A: 0, B: 0 };
  let goalUntil = 0;
  const showScore = () => setLed([{ t: String(score.A), c: TEAM_INFO.A.color }, { t: ':', c: '#dfe6f5' }, { t: String(score.B), c: TEAM_INFO.B.color }]);
  const texts = ['LAN-ABFAHRT', 'KOPF HOCH!', 'BOLZ-FM', 'ALLE AUFSTEHEN!', 'TOR-KIOSK'];
  let cycle = 0;
  showScore();
  scene.time.addEvent({
    delay: 4800, loop: true,
    callback: () => {
      if (scene.time.now < goalUntil) return;
      cycle++;
      if (cycle % 2) setLed([{ t: texts[Math.floor(cycle / 2) % texts.length], c: '#ffcf5a' }]);
      else showScore();
    },
  });

  return {
    state(st) {
      if (st.score.A === score.A && st.score.B === score.B) return;
      score.A = st.score.A;
      score.B = st.score.B;
      if (scene.time.now >= goalUntil) showScore();
    },
    goal(team) {
      const now = scene.time.now;
      goalUntil = now + 2800;
      cycle = 0;
      const col = TEAM_INFO[team].color;
      for (let i = 0; i < 12; i++) scene.time.delayedCall(i * 220, () => setLed([{ t: 'TOR!', c: i % 2 ? '#ffffff' : col }]));
      scene.time.delayedCall(2850, showScore);
      fans[team].forEach((img, i) => {
        scene.tweens.killTweensOf(img);
        img.setY(fanY);
        scene.tweens.add({ targets: img, y: fanY - 3, duration: 150, yoyo: true, repeat: 4, delay: i * 75, ease: 'Quad.Out', onComplete: () => img.setY(fanY) });
      });
      for (let i = 0; i < 20; i++) scene.time.delayedCall(i * 55 + rnd(0, 300), () => flash(team));
      fastUntil = now + 3200;
      fastTeam = team;
    },
  };
}

// ---------------------------------------------------------------- Streetball-Court unter der Hochbahn

function court(scene: Phaser.Scene): KopfKulisse {
  const K = COURT;
  clouds(scene, { n: 3, y: [8, 44], depth: -999, alpha: 0.4, tint: 0xf4a6c0 });

  // Hochbahn: fährt ab und zu übers Viadukt (hinter dem Geländer)
  const train = scene.add.image(-400, K.RAIL + 1, ensureTex(scene, 'kb_train', courtTrain)).setOrigin(0, 1).setDepth(-998);
  scene.add.image(0, K.RAIL - 7, ensureTex(scene, 'kb_railing', courtRailing)).setOrigin(0, 0).setDepth(-997);
  const ride = (wait: number) => {
    scene.time.delayedCall(wait, () => {
      const ltr = Math.random() < 0.5;
      const w = train.width;
      train.setFlipX(!ltr).setX(ltr ? -w - 10 : 490);
      scene.tweens.add({ targets: train, x: ltr ? 490 : -w - 10, duration: rnd(5600, 7200), onComplete: () => ride(rnd(16000, 32000)) });
    });
  };
  ride(rnd(3000, 9000));

  // Turnschuhe am Kabel
  const shoes = scene.add.image(K.SHOES, Math.round(courtShoeY()), ensureTex(scene, 'kb_shoes', courtShoes)).setOrigin(7.5 / 16, 0).setDepth(-996);
  sway(scene, [shoes], { angle: 5, ms: 2300 });

  // Laterne: Schein, Lichtfleck auf dem Asphalt, ab und zu Flackern; Motten
  const [hx, hy] = K.LAMP.head;
  const glow = scene.add.image(hx, hy + 2, ensureTex(scene, 'kb_glow', () => glowPix(26))).setDepth(-990).setBlendMode(ADD).setTint(0xffd890).setAlpha(0.6);
  const pool = scene.add.ellipse(hx, K.BACK + 9, 84, 12, 0xffc870, 0.13).setDepth(-990).setBlendMode(ADD);
  const flicker = () => {
    scene.time.delayedCall(rnd(5000, 14000), () => {
      scene.tweens.add({ targets: [glow, pool], alpha: 0.15, duration: 45, yoyo: true, repeat: Math.floor(rnd(1, 4)), onComplete: () => (glow.setAlpha(0.6), pool.setAlpha(0.13), flicker()) });
    });
  };
  flicker();
  moths(scene, hx, hy + 3, 3, -989);

  return {
    state() {},
    goal() {
      scene.tweens.killTweensOf(shoes);
      scene.tweens.add({ targets: glow, scale: 1.35, duration: 120, yoyo: true, repeat: 1, ease: 'Quad.Out' });
      scene.tweens.add({ targets: shoes, angle: { from: -16, to: 16 }, duration: 260, yoyo: true, repeat: 2, ease: 'Sine.inOut', onComplete: () => sway(scene, [shoes], { angle: 5, ms: 2300 }) });
    },
  };
}
