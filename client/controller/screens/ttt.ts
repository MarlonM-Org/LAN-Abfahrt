import type { TttPrivate, TttShopItem, TttState } from '../../../shared/types';
import { ROOMS, TTT, TTT_ROLES, TTT_SHOP } from '../../../shared/games';
import { type Screen, app, el, escapeHtml, iconMessage, nameOf, overMsg, q, secondsLeft, send, store, tapButton, tvHint } from '../core';
import { stickZone } from '../stick';
import { haptic } from '../haptic';

const ttt = () => (store.state?.mini?.kind === 'ttt' ? store.state.mini.state : null);
const priv = (): TttPrivate | null => (store.priv?.kind === 'ttt' ? store.priv.state : null);

export function pickTtt(s: TttState): Screen {
  const p = priv();
  if (!p) return ['ttt-wait', iconMessage('⏳', '', '', false)];
  switch (s.sub) {
    case 'roles':
      return [`ttt-roles-${s.round}`, () => buildRoles(s)];
    case 'play':
      return p.alive
        ? [`ttt-play-${s.round}-${p.role}`, buildPlay]
        : [`ttt-dead-${s.round}`, iconMessage('💤', 'K.O.', '🤫')];
    case 'roundEnd':
      return [`ttt-end-${s.round}`, () => buildRoundEnd(s, p)];
    case 'over':
      return ['ttt-over', overMsg(`⭐ ${s.scores[store.playerId!] ?? 0}`)];
  }
}

function roleText(p: TttPrivate) {
  if (p.role === 'traitor') {
    return p.partners.length ? `🔪 VERRÄTER + ${p.partners.map(nameOf).join(', ')}` : '🔪 VERRÄTER';
  }
  return p.role === 'detective' ? '🎩 DETEKTIV' : '😇 UNSCHULDIG';
}

/** Rolle nur sichtbar, solange man den Knopf gedrückt hält – damit niemand mitliest (eine Geste für alle: „🃏 👆🤫“). */
function roleHold(container: HTMLElement, label = '🃏 Rolle 👆🤫', cls = '') {
  const btn = el(`<button class="secondary role-btn ${cls}">${label}</button>`).firstElementChild as HTMLButtonElement;
  const show = () => {
    const p = priv();
    if (!p) return;
    btn.textContent = roleText(p);
    btn.classList.toggle('danger', p.role === 'traitor');
    btn.classList.toggle('detective', p.role === 'detective');
  };
  const hide = () => {
    btn.textContent = label;
    btn.classList.remove('danger', 'detective');
  };
  btn.addEventListener('pointerdown', (e) => (e.preventDefault(), show()));
  btn.addEventListener('pointerup', hide);
  btn.addEventListener('pointerleave', hide);
  btn.addEventListener('pointercancel', hide);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  container.append(btn);
}

function buildRoles(s: TttState) {
  const det = s.detective ? `<p>🎩 ${escapeHtml(nameOf(s.detective))}</p>` : '';
  const root = el(`
    <div class="ttt-roles">
    <div class="ttt-roles-a">
      <h1>VERRÄTER IN<br/>DER VILLA</h1>
      <h2>Runde ${s.round}/${s.rounds}</h2>
      <div class="slot"></div>
    </div>
    <div class="panel ttt-chips">
      <p>🔪 ${s.traitorCount}× Verräter</p>
      ${det}
    </div>
    </div>
  `);
  roleHold(q(root, '.slot'));
  app.append(root);
  return null;
}

function buildPlay() {
  const p0 = priv()!;
  // Quer: Stick links, ANGRIFF groß rechts unten, BENUTZEN darüber; Rolle/Fach in der Mitte zwischen den Daumen.
  // Das Geheimfach öffnet als Blatt über der linken Hälfte und schließt, sobald der Stick berührt wird.
  const root = el(`
    <div class="lx ttt-lx">
      <div class="lx-head ttt-top"><span class="timer"></span><span class="hearts"></span><span class="lamp"></span><span class="weapon grow"></span></div>
      <div class="lx-left ttt-stick"><span class="st-label">LAUFEN</span></div>
      <div class="lx-mid">
        <p class="ttt-info"></p>
        <div class="slot"></div>
        <button class="secondary stash-btn">🔒 Geheimfach</button>
      </div>
      <div class="lx-right ttt-btns">
        <button class="big-btn ttt-use">BENUTZEN</button>
        <button class="big-btn ttt-attack">ANGRIFF</button>
      </div>
      <div class="panel ttt-stash hidden"></div>
    </div>
  `);
  stickZone(q(root, '.ttt-stick'), (x, y) => send('stick', { x, y }));
  q(root, '.ttt-stick').addEventListener('pointerdown', () => q(root, '.ttt-stash').classList.add('hidden'));
  const attack = q<HTMLButtonElement>(root, '.ttt-attack');
  const use = q<HTMLButtonElement>(root, '.ttt-use');
  tapButton(attack, () => {
    send('attack');
    haptic(15);
  });
  tapButton(use, () => {
    send('use');
    haptic(8);
  });
  roleHold(q(root, '.slot'), '🃏 👆🤫', 'small');

  // Geheimfach: sieht für alle gleich aus, nur der Inhalt hängt von der Rolle ab
  const stash = q(root, '.ttt-stash');
  const stashBtn = q<HTMLButtonElement>(root, '.stash-btn');
  stashBtn.addEventListener('click', () => stash.classList.toggle('hidden'));
  const shopBtns: { btn: HTMLButtonElement; item: TttShopItem }[] = [];
  const roomBtns: HTMLButtonElement[] = [];
  let pickFor: 'radio' | 'blackout' = 'radio';
  if (p0.role === 'traitor') {
    stash.append(el(`<h2>Verräter-Shop</h2><p class="credits"></p>`));
    for (const item of Object.keys(TTT_SHOP) as TttShopItem[]) {
      const def = TTT_SHOP[item];
      const cost = def.cost ? `(${def.cost})` : '(gratis)';
      const b = el(`<button class="small shop-btn">${def.title} <span class="cd">${cost}</span><br/><small>${def.text}</small></button>`).firstElementChild as HTMLButtonElement;
      b.addEventListener('click', () => {
        if (item === 'radio' || item === 'blackout') {
          // Funkspruch und „Licht aus“ brauchen einen Raum
          const rooms = q(stash, '.pick-rooms');
          const again = !rooms.classList.contains('hidden') && pickFor === item;
          pickFor = item;
          q(rooms, '.pick-title').textContent = 'Welcher Raum?';
          rooms.classList.toggle('hidden', again);
          return;
        }
        send('buy', { item });
        stash.classList.add('hidden');
      });
      stash.append(b);
      shopBtns.push({ btn: b, item });
    }
    const rooms = el(`<div class="rooms pick-rooms hidden"><p class="pick-title"></p></div>`);
    ROOMS.forEach((r, i) => {
      const b = el(`<button class="room-btn">${r.name}</button>`).firstElementChild as HTMLButtonElement;
      b.addEventListener('click', () => {
        send('buy', { item: pickFor, room: i });
        haptic(10);
        stash.classList.add('hidden');
        q(stash, '.pick-rooms').classList.add('hidden');
      });
      q(rooms, '.rooms').append(b);
      roomBtns.push(b);
    });
    stash.append(rooms);
  } else if (p0.role === 'detective') {
    stash.append(el(`<h2>🔍 Spuren</h2><p>💤 → 👕 Täter-Farbe${tvHint(' 📺')}</p>`));
  } else {
    stash.append(el(`<h2>Leer.</h2>`));
  }
  const close = el(`<button class="secondary small">Zu</button>`).firstElementChild as HTMLButtonElement;
  close.addEventListener('click', () => stash.classList.add('hidden'));
  stash.append(close);
  app.append(root);

  let lastInfo = p0.info?.seq ?? 0;
  let infoUntil = 0;
  return () => {
    const p = priv();
    if (!p) return;
    q(root, '.timer').textContent = `${Math.floor(secondsLeft() / 60)}:${String(secondsLeft() % 60).padStart(2, '0')}`;
    q(root, '.hearts').textContent = '♥'.repeat(p.hp) + '♡'.repeat(Math.max(0, TTT.HP - p.hp));
    q(root, '.weapon').textContent = p.weapon === 'pistol' ? `Pistole ${p.ammo}` : p.weapon === 'coconut' ? 'Kerzenleuchter' : 'Nudelholz';
    if (p.info && p.info.seq !== lastInfo) {
      lastInfo = p.info.seq;
      infoUntil = performance.now() + 3500;
      haptic(30);
    }
    const info = q(root, '.ttt-info');
    if (p.cloakLeft > 0) info.textContent = `Unsichtbar: noch ${Math.ceil(p.cloakLeft / 1000)} s`;
    else if (p.info && performance.now() < infoUntil) info.textContent = p.info.text;
    else info.textContent = p.near ?? (p.dark ? '💡 Schalter ↖' : '');
    const lamp = q(root, '.lamp');
    lamp.textContent = p.dark ? '🌑 dunkel' : '💡';
    lamp.classList.toggle('dark', p.dark);
    attack.classList.toggle('cooldown', !p.attackReady);
    attack.textContent = p.weapon === 'pistol' ? 'SCHIESSEN' : p.weapon === 'coconut' ? 'WERFEN' : 'ANGRIFF';
    use.disabled = !p.near;
    if (p.role === 'traitor') {
      q(stash, '.credits').textContent = `🪙 ${p.credits}`;
      for (const { btn, item } of shopBtns) {
        btn.disabled = p.credits < TTT_SHOP[item].cost || (item === 'trap' && !p.inDoor) || (item === 'cloak' && p.cloakLeft > 0) || (item === 'blackout' && p.blackoutIn > 0);
        if (item === 'blackout') q(btn, '.cd').textContent = p.blackoutIn > 0 ? `(noch ${Math.ceil(p.blackoutIn / 1000)} s)` : '(gratis)';
      }
      const lights = ttt()?.lights;
      roomBtns.forEach((b, i) => (b.disabled = pickFor === 'blackout' && (lights?.[i] === false || p.blackoutIn > 0)));
    }
  };
}

function buildRoundEnd(s: TttState, p: TttPrivate) {
  const last = s.last;
  if (!last) return iconMessage('🏁', '', '', false)();
  const myTeam = p.role === 'traitor' ? 'traitor' : 'innocent';
  const won = last.winner === myTeam;
  const pts = last.points[store.playerId!] ?? 0;
  const traitors = last.traitors.map(nameOf).join(', ');
  app.append(
    el(`
      <div class="center">
        <h1>${won ? 'GEWONNEN!' : 'VERLOREN!'}</h1>
        <h2>${escapeHtml(last.reason)}</h2>
        <p>Du warst: <b style="color:${TTT_ROLES[p.role].color}">${TTT_ROLES[p.role].name}</b></p>
        <p>Verräter: ${escapeHtml(traitors)}</p>
        <h2>⭐ ${pts >= 0 ? '+' : ''}${pts} · gesamt ${s.scores[store.playerId!] ?? 0}</h2>
      </div>
    `),
  );
  return null;
}
