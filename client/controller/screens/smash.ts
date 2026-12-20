import type { SmashPhone, SmashPrivate } from '../../../shared/types';
import { AV_H, AV_W, drawAvatar } from '../../../shared/avatar';
import { ITEM_INFO, type ItemKind, SPECIALS, type SmashCharId, pctColor } from '../../../shared/smash';
import { DIR_GLYPH, SMASH_CHARS, SMASH_CHAR_IDS, SMASH_MOVES, SPEC_DIRS } from '../../../shared/smashChars';
import { FIGURE_ART, drawFigure, drawFigurePortrait } from '../../../shared/smashFiguren';
import { type Screen, app, avatarCanvas, el, escapeHtml, me, message, myColor, q, send, store, tapButton, tvBild } from '../core';
import { onInputReset, stickZone } from '../stick';
import { haptic } from '../haptic';

/**
 * Schwebender Joystick für Smash/Bogen/Zauber – jetzt der gemeinsame aus stick.ts
 * (Deadzone, fester Ring, input-reset). Der alte Ring im Markup wird ersetzt.
 */
export function floatingStick(zone: HTMLElement, onMove: (x: number, y: number) => void) {
  zone.querySelector('.sm-ring')?.remove();
  return stickZone(zone, onMove);
}

/** Knopf mit Drücken/Loslassen (für SCHILD halten) – reagiert sofort beim Berühren */
export function holdButton(btn: HTMLElement, onDown: () => void, onUp?: () => void) {
  let pid: number | null = null;
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (pid !== null) return;
    pid = e.pointerId;
    btn.setPointerCapture(e.pointerId);
    btn.classList.add('pressed');
    haptic(8);
    onDown();
  });
  const up = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    pid = null;
    btn.classList.remove('pressed');
    onUp?.();
  };
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('lostpointercapture', up);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  // Handy gedreht / Ausrichtungs-Overlay: losgelassen
  onInputReset(btn, () => {
    if (pid === null) return;
    pid = null;
    btn.classList.remove('pressed');
    onUp?.();
  });
}

/** Hinweis zur gehaltenen Waffe: was es ist, wie viel Munition, was SCHLAG tut */
function holdHint(k: ItemKind, ammo = 0) {
  if (k === 'granate') return 'Granate – SCHLAG = werfen, sie zündet gleich!';
  const name = ITEM_INFO[k].name;
  if (!ammo) return `${name} leer – SCHLAG = wegwerfen`;
  const unit = k === 'werfer' ? (ammo === 1 ? 'Rakete' : 'Raketen') : 'Schuss';
  return `${name}: ${ammo} ${unit} – SCHLAG = schießen`;
}

/** Porträt (16 × 15, doppelt so groß) einer Figur in der eigenen Spielerfarbe – „Du“ = eigener Avatar */
function charPortrait(c: SmashCharId, color: string): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = 32;
  cv.height = 30;
  const ctx = cv.getContext('2d')!;
  if (c === 'self') {
    const pl = me();
    if (pl) {
      const full = document.createElement('canvas');
      full.width = AV_W;
      full.height = AV_H;
      drawAvatar(full.getContext('2d')!, pl.look);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(full, 0, 0, AV_W, 15, 0, 0, 32, 30);
    }
  } else drawFigurePortrait(ctx, c, color, 0, 0, 2);
  return cv;
}

/** Ganze Figur (oben am Controller) */
function charCanvas(c: SmashCharId, color: string): HTMLCanvasElement {
  if (c === 'self') {
    const pl = me();
    return pl ? avatarCanvas(2, pl.look) : document.createElement('canvas');
  }
  const art = FIGURE_ART[c];
  const cv = document.createElement('canvas');
  cv.width = art.w * 2;
  cv.height = art.h * 2;
  drawFigure(cv.getContext('2d')!, c, color, 0, 0, 2);
  return cv;
}

const bar = (n: number) => `<i>${'<u></u>'.repeat(n)}${'<s></s>'.repeat(5 - n)}</i>`;

/**
 * Figuren-Leiste (Aufwärmrunde und Countdown): Porträt, Name, Balken Tempo/Kraft/Gewicht, ein Satz zur Spezialität.
 * Tippen wählt sofort (Eingabe `char`, der Server übernimmt und merkt sich die Wahl für den Abend).
 */
function charStrip(current: SmashCharId, color: string): HTMLElement {
  const strip = el(`<div class="sm-chars" hidden></div>`).firstElementChild as HTMLElement;
  for (const c of SMASH_CHAR_IDS) {
    const info = SMASH_CHARS[c];
    const b = el(`
      <button class="sm-ch${c === current ? ' on' : ''}" data-c="${c}" style="--acc: ${info.accent}">
        <span class="sm-ch-pt"></span>
        <b>${escapeHtml(info.short)}</b>
        <span class="sm-ch-bars">
          <span title="Tempo">💨${bar(info.stats.tempo)}</span>
          <span title="Kraft">👊${bar(info.stats.kraft)}</span>
          <span title="Gewicht">⚖️${bar(info.stats.gewicht)}</span>
        </span>
        <small>${escapeHtml(info.tagline)}</small>
      </button>
    `).firstElementChild as HTMLElement;
    q(b, '.sm-ch-pt').append(charPortrait(c, color));
    tapButton(b, () => {
      if (c === current) return;
      haptic(15);
      strip.querySelectorAll('.sm-ch').forEach((x) => x.classList.toggle('on', x === b));
      send('char', { c });
    });
    strip.append(b);
  }
  return strip;
}

/** Eigener Kämpfer (Prozente, Leben, Abklingzeit …) – kommt per `private` */
const smashMine = (): SmashPrivate | null => (store.priv?.kind === 'smash' ? store.priv.state : null);

export function pickSmash(s: SmashPhone): Screen {
  const id = store.playerId!;
  const f = smashMine();
  if (!f) return ['spectate', message('Du schaust zu', tvBild('Smash-Arena läuft – schau auf den Fernseher!'))];
  if (s.sub === 'over') {
    const won = s.winner === id;
    return [`sm-over-${won}`, message(won ? 'Du hast gewonnen!' : 'SPIEL!', won ? 'Champion der Arena!' : tvBild('Schau auf den Fernseher!'))];
  }
  if (f.state === 'out') return ['sm-out', message('K.O. – du bist raus!', `${f.kos === 1 ? '1 K.O.' : `${f.kos} K.O.s`} verteilt. Feuer die anderen an!`)];

  // Figur im Key: Umwählen (Aufwärmrunde/Countdown) baut den Controller neu
  const char: SmashCharId = f.char ?? 'self';
  return [`sm-play-${char}`, () => {
    const info = SMASH_CHARS[char];
    const sp = SPECIALS[f.special];
    const title = char === 'self' ? `Du: ${sp.name}` : `${info.name} · ${info.title}`;
    const moves = info.moves ? SPEC_DIRS.map((d) => `${DIR_GLYPH[d]} ${SMASH_MOVES[info.moves![d]].short}`).join(' · ') : '';
    const color = myColor()?.hex ?? '#e0503f';
    const root = el(`
      <div class="smash char-${char}" style="--acc: ${info.accent}">
        <div class="sm-top">
          <span class="sm-av"></span>
          <span class="sm-pct">0%</span>
          <span class="sm-stocks"></span>
          <span class="sm-timer"></span>
        </div>
        <div class="sm-info"><b>${escapeHtml(title)}</b><span class="sm-hint"></span></div>
        <div class="sm-pad">
          <div class="sm-zone">
            <div class="sm-ring"><div class="sm-knob"></div></div>
            <span class="sm-zone-label">Bewegen · ▲ = springen · ▼ = ducken / durchfallen</span>
          </div>
          <div class="sm-btns">
            <button class="sm-btn b">SPEZIAL<i class="cd"></i></button>
            <button class="sm-btn jump">SPRUNG</button>
            <button class="sm-btn shield">SCHILD</button>
            <button class="sm-btn a">SCHLAG</button>
          </div>
        </div>
      </div>
    `);
    const sm = q(root, '.smash');
    q(root, '.sm-av').append(charCanvas(char, color));
    const strip = charStrip(char, color);
    q(root, '.sm-top').after(strip);
    const stick = floatingStick(q(root, '.sm-zone'), (x, y) => send('stick', { x, y }));
    const press = (b: string) => () => {
      const d = stick();
      send('btn', { b, down: true, x: d.x, y: d.y });
    };
    // SCHLAG und SPEZIAL schicken auch das Loslassen: gehalten = aufladen (Schlag am Boden, Sternkugel)
    holdButton(q(root, '.sm-btn.a'), press('a'), () => send('btn', { b: 'a', down: false }));
    holdButton(q(root, '.sm-btn.b'), press('b'), () => send('btn', { b: 'b', down: false }));
    holdButton(q(root, '.sm-btn.jump'), press('jump'));
    holdButton(q(root, '.sm-btn.shield'), press('shield'), () => send('btn', { b: 'shield', down: false }));
    app.append(root);

    let lastPct = f.pct;
    let lastStocks = f.stocks;
    let lastLoad = 0;
    let lastCharge = 0;
    return () => {
      const st = store.state?.mini?.kind === 'smash' ? store.state.mini.state : null;
      const me2 = smashMine();
      if (!st || !me2) return;
      const pct = q(root, '.sm-pct');
      pct.textContent = `${me2.pct}%`;
      pct.style.color = pctColor(me2.pct);
      q(root, '.sm-stocks').textContent = '●'.repeat(me2.stocks);
      const secs = Math.ceil(st.endsIn / 1000);
      q(root, '.sm-timer').textContent = st.sub === 'countdown' ? `Start in ${secs}` : st.endsIn > 0 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : '';
      strip.hidden = !st.pick;
      sm.classList.toggle('picking', !!st.pick);
      const cdFrac = Math.min(1, me2.cd / (me2.cdMax || sp.cooldown));
      (q(root, '.sm-btn.b .cd') as HTMLElement).style.height = `${cdFrac * 100}%`;
      q(root, '.sm-btn.b').classList.toggle('cooling', me2.cd > 0);
      const shieldBtn = q(root, '.sm-btn.shield');
      shieldBtn.style.setProperty('--shield', `${me2.shield}%`);
      // SCHLAG glüht beim Aufladen auf, SPEZIAL beim Laden der Sternkugel
      const aBtn = q(root, '.sm-btn.a');
      const load = me2.load ?? 0;
      aBtn.classList.toggle('loading', me2.load !== undefined);
      aBtn.style.setProperty('--load', String(load));
      if (load >= 1 && lastLoad < 1) haptic(25);
      lastLoad = me2.load === undefined ? 0 : load;
      const kugel = me2.move === 'kugel' && me2.charge !== undefined ? me2.charge : undefined;
      const bBtn = q(root, '.sm-btn.b');
      bBtn.classList.toggle('loading', kugel !== undefined);
      bBtn.style.setProperty('--load', String(kugel ?? 0));
      if ((kugel ?? 0) >= 1 && lastCharge < 1) haptic(25);
      lastCharge = kugel ?? 0;
      let hint = char === 'self' ? sp.text : `SPEZIAL + Richtung: ${moves}`;
      if (me2.held) hint = 'Gepackt! Gleich fliegst du …';
      else if (me2.load !== undefined) hint = `Aufladen ${'▮'.repeat(Math.round(load * 5))}${'▯'.repeat(5 - Math.round(load * 5))} – loslassen = zuschlagen!`;
      else if (kugel !== undefined) hint = `Sternkugel ${'▮'.repeat(Math.round(kugel * 5))}${'▯'.repeat(5 - Math.round(kugel * 5))} – loslassen = Schuss!`;
      else if (me2.move) hint = SMASH_MOVES[me2.move].text;
      else if (me2.state === 'respawn') hint = 'Autsch! Gleich bist du wieder da ...';
      else if (me2.hold) hint = holdHint(me2.hold, me2.ammo);
      else if (me2.anim === 'dizzy') hint = 'Schild kaputt – du bist benommen!';
      q(root, '.sm-hint').textContent = hint;
      if (me2.pct > lastPct) haptic(Math.min(60, 15 + (me2.pct - lastPct) * 3));
      if (me2.stocks < lastStocks) haptic([120, 60, 120]);
      lastPct = me2.pct;
      lastStocks = me2.stocks;
    };
  }];
}
