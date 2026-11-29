/**
 * U-Boot-Jagd: Bot-Verhalten – nur mit der eigenen privaten Sicht (`bot.priv`, wie das Handy eines Menschen) und
 * der öffentlichen Karte (Seed). Der Bot schleicht meist (leise), fährt Wegpunkte ab und weicht Felsen und dem Rand
 * aus. Hört oder ortet er etwas, dreht er auf den Kontakt zu und schießt, sobald der ungefähr vor ihm liegt (bei
 * genauen Ping-Kontakten mit etwas Vorhalt). Ab und zu pingt er, wenn er lange nichts gehört hat. Wird er geortet
 * oder getroffen, dreht er ab und gibt kurz Gas. In der Aufwärmrunde steht er still (der Bot-Client ruft das nur in
 * Phase `mini` auf).
 */
import type { PrivateState } from '../shared/types';
import { UBOOT, type UbootContact, type UbootMap, type UbootState, ubootMap, ubootRockAt, wrapAngle } from '../shared/uboot';

export interface UbootBotHost {
  id: string;
  priv: PrivateState;
  send(action: string, payload?: unknown): void;
}

interface Mem {
  nextAt: number;
  /** Zuletzt gesendeter Stick */
  sx: number;
  sy: number;
  goal: { x: number; y: number } | null;
  /** Letzter brauchbarer Kontakt (Position, Zeitpunkt, Genauigkeit) */
  lead: { x: number; y: number; at: number; k: UbootContact['k']; px?: number; py?: number; pat?: number } | null;
  heardAt: number;
  lastPing: number;
  fleeUntil: number;
  fleeDir: number;
  fxSeq: number;
  /** Charakter: wie schnell er fährt, wie gern er pingt, wie genau er schießt */
  cruise: number;
  pingEvery: number;
  slop: number;
  map: UbootMap | null;
  key: string;
}

const mems = new WeakMap<UbootBotHost, Mem>();
const rand = (a: number, b: number) => a + Math.random() * (b - a);

export function ubootBot(bot: UbootBotHost, st: UbootState) {
  let mem = mems.get(bot);
  if (!mem) {
    mem = {
      nextAt: 0, sx: 0, sy: 0, goal: null, lead: null, heardAt: 0, lastPing: Date.now(), fleeUntil: 0, fleeDir: 0, fxSeq: 0,
      cruise: rand(0.42, 0.62), pingEvery: rand(10000, 18000), slop: rand(0.04, 0.16), map: null, key: '',
    };
    mems.set(bot, mem);
  }
  const p = bot.priv?.kind === 'uboot' ? bot.priv.state : null;
  const stop = () => {
    if (mem.sx || mem.sy) {
      mem.sx = mem.sy = 0;
      bot.send('stick', { x: 0, y: 0 });
    }
  };
  if (st.sub !== 'play' || !p || !p.alive || p.away) return stop();
  const now = Date.now();
  if (now < mem.nextAt) return;
  mem.nextAt = now + rand(140, 220);
  const key = `${st.seed}:${st.n}`;
  if (mem.key !== key) {
    mem.key = key;
    mem.map = ubootMap(st.seed, st.n);
    mem.goal = null;
    mem.lead = null;
  }
  const map = mem.map!;
  const h = (p.h * Math.PI) / 180;

  // Rückmeldungen: getroffen oder geortet → abdrehen und kurz Gas geben
  for (const f of p.fx) {
    if (f.seq <= mem.fxSeq) continue;
    mem.fxSeq = f.seq;
    if (f.k === 'hit' || f.k === 'geortet') {
      mem.fleeUntil = now + rand(2500, 4500);
      mem.fleeDir = h + (Math.random() < 0.5 ? 1 : -1) * rand(1.2, 2);
    }
  }

  // Bester Kontakt: genaue zuerst, sonst der frischeste
  const rank = (c: UbootContact) => (c.k === 'ping' ? 0 : c.k === 'pinger' || c.k === 'buoy' ? 1 : 2) * 1000 + c.age;
  const useful = p.contacts.filter((c) => c.k !== 'boom' && c.age < 2600).sort((a, b) => rank(a) - rank(b))[0];
  if (useful) {
    const prev = mem.lead;
    const at = now - useful.age;
    // Zwei genaue Pings hintereinander → Richtung und Tempo grob schätzen (Vorhalt)
    const keepPrev = prev && prev.k === 'ping' && useful.k === 'ping' && at - prev.at > 500 && Math.hypot(useful.x - prev.x, useful.y - prev.y) < 40;
    mem.lead = { x: useful.x, y: useful.y, at, k: useful.k, ...(keepPrev ? { px: prev!.x, py: prev!.y, pat: prev!.at } : {}) };
    mem.heardAt = now;
  } else if (mem.lead && now - mem.lead.at > 7000) mem.lead = null;

  // Lange nichts gehört → pingen
  if (p.ping <= 0 && now - mem.heardAt > mem.pingEvery && now - mem.lastPing > mem.pingEvery) {
    mem.lastPing = now;
    bot.send('ping');
  }

  let want = Math.atan2(map.h / 2 - p.y, map.w / 2 - p.x);
  let speed = mem.cruise;
  let fire = false;
  if (now < mem.fleeUntil) {
    want = mem.fleeDir;
    speed = 0.95;
  } else if (mem.lead) {
    let tx = mem.lead.x;
    let ty = mem.lead.y;
    const dist = Math.hypot(tx - p.x, ty - p.y);
    if (mem.lead.pat !== undefined) {
      // Vorhalt: Weg des Gegners während der Torpedo-Laufzeit
      const dt = (mem.lead.at - mem.lead.pat) / 1000;
      const travel = dist / UBOOT.TORP_SPEED + (now - mem.lead.at) / 1000;
      if (dt > 0.3) {
        tx += ((mem.lead.x - mem.lead.px!) / dt) * travel;
        ty += ((mem.lead.y - mem.lead.py!) / dt) * travel;
      }
    }
    const bearing = Math.atan2(ty - p.y, tx - p.x);
    want = bearing;
    // Weiter weg: langsam ran. Nah dran: nicht rammen – seitlich abdrehen, aber das Ziel im Schusskegel halten
    speed = dist < 45 ? 0.34 : mem.cruise;
    if (dist < 28) want = bearing + (wrapAngle(h - bearing) >= 0 ? 1 : -1) * UBOOT.AIM_MAX * 0.9;
    const off = Math.abs(wrapAngle(bearing - h));
    const fresh = now - mem.lead.at < (mem.lead.k === 'ping' ? 3500 : mem.lead.k === 'buoy' || mem.lead.k === 'pinger' ? 2600 : 1800);
    if (p.torp <= 0 && fresh && dist < UBOOT.TORP_RANGE * 0.9 && off < UBOOT.AIM_MAX + 0.1) {
      fire = true;
      // Stick genau aufs Ziel (Torpedo bis ±35° neben dem Kurs), Fahrt dabei beibehalten
      want = bearing;
    }
    if (mem.lead.k !== 'ping' && dist < 20) mem.lead = null;
  } else {
    // Wegpunkte abfahren
    if (!mem.goal || Math.hypot(mem.goal.x - p.x, mem.goal.y - p.y) < 25) {
      for (let k = 0; k < 20; k++) {
        const g = { x: rand(30, map.w - 30), y: rand(25, map.h - 25) };
        if (!ubootRockAt(map, g.x, g.y, 14)) {
          mem.goal = g;
          break;
        }
      }
    }
    if (mem.goal) want = Math.atan2(mem.goal.y - p.y, mem.goal.x - p.x);
  }

  // Felsen und Rand voraus? Dann zur freien Seite ausweichen (Blick nach vorn, das Boot ist träge)
  const look = 14 + p.v * 46;
  const blocked = (a: number) => {
    for (const d of [look * 0.4, look * 0.7, look]) {
      const x = p.x + Math.cos(a) * d;
      const y = p.y + Math.sin(a) * d;
      if (x < 10 || y < 10 || x > map.w - 10 || y > map.h - 10 || ubootRockAt(map, x, y, UBOOT.R + 4)) return true;
    }
    return false;
  };
  if (blocked(h) || blocked(want)) {
    for (const da of [0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4]) {
      if (!blocked(want + da)) {
        want += da;
        break;
      }
    }
    speed = Math.min(speed, 0.5);
  }

  const a = want + rand(-mem.slop, mem.slop);
  const sx = Math.round(Math.cos(a) * speed * 100) / 100;
  const sy = Math.round(Math.sin(a) * speed * 100) / 100;
  if (Math.hypot(sx - mem.sx, sy - mem.sy) > 0.05 || Math.random() < 0.2) {
    mem.sx = sx;
    mem.sy = sy;
    bot.send('stick', { x: sx, y: sy });
  }
  if (fire) bot.send('torpedo');
}
