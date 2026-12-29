import type { WolfPrivate, WolfState } from '../../../shared/werwolf';
import { WOLF_CAUSE_TEXT, WOLF_ROLES, type WolfRole } from '../../../shared/werwolf';
import { type Screen, app, avatarCanvas, el, escapeHtml, handyMode, me, message, nameOf, q, send, socket, store, timerText, toast, watchMsg } from '../core';
import { secretCard } from '../secretCard';

const wolfState = () => (store.state?.mini?.kind === 'werwolf' ? store.state.mini.state : null);
const priv = (): WolfPrivate | null => (store.priv?.kind === 'werwolf' ? store.priv.state : null);

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

/** Schäfchen pro Nacht – nur lokal, damit alle Handys gleich beschäftigt aussehen */
const sheep = { night: -1, n: 0 };

export function pickWerwolf(w: WolfState): Screen {
  // Handy-Modus (kein TV) baut andere Screens – Wechsel (TV kommt/geht) baut neu
  const [key, build, orient] = pickInner(w);
  return handyMode() ? [`${key}-h`, build, orient] : [key, build, orient];
}

function pickInner(w: WolfState): Screen {
  const id = store.playerId!;
  if (!(id in w.alive)) return ['ww-spectate', watchMsg()];
  const p = priv();
  if (!p) return ['ww-wait', message('Moment ...')];
  if (w.sub === 'over') return [`ww-over`, buildOver];
  // Der Jäger schießt nach seinem Tod noch einmal
  if (w.sub === 'hunter' && w.hunter === id && !w.shotDone) return [`ww-hunt-${w.phaseNo}`, buildHunter];
  if (!p.alive) return ['ww-dead', buildDead];
  switch (w.sub) {
    case 'roles':
      return ['ww-roles', buildRoles];
    case 'night':
    case 'witch':
      return [`ww-night-${w.phaseNo}`, buildNight];
    case 'dawn':
      return [`ww-dawn-${w.phaseNo}`, () => buildNews('Der Morgen graut ...')];
    case 'day':
      return [`ww-day-${w.phaseNo}-${!!me()?.isVip}`, buildDay];
    case 'vote':
      return [`ww-vote-${w.phaseNo}-${!!p.myVote}`, buildVote];
    case 'verdict':
      return [`ww-verdict-${w.phaseNo}`, buildVerdict];
    case 'hunter':
      return [`ww-hunter-${w.phaseNo}-${w.shotDone}`, () => buildNews('Der Jäger!')];
  }
  return ['ww-wait', message('Moment ...')];
}

// ---------------------------------------------------------------- Rollenkarte

function roleName(r: WolfRole) {
  return WOLF_ROLES[r].name.toUpperCase();
}

/** Verdeckte Rollenkarte – sieht für alle gleich aus; gedrückt halten = aufdecken (gemeinsamer Baustein) */
function roleCard(big = false) {
  const card = secretCard({
    cls: `ww-card${big ? ' big' : ''}`,
    label: 'DEINE ROLLE',
    render: (front) => {
      const p = priv();
      if (!p) return;
      const info = WOLF_ROLES[p.role];
      let extra = '';
      if (p.role === 'wolf') {
        extra = p.partners.length ? `<span>🐺 Rudel: <b class="ww-red">${p.partners.map((id) => escapeHtml(nameOf(id))).join(', ')}</b></span>` : '<span>🐺 allein</span>';
      } else if (p.role === 'seherin' && p.seen.length) {
        extra = `<span>${p.seen.map((s) => `${escapeHtml(nameOf(s.id))} <b class="${s.wolf ? 'ww-red' : 'ww-green'}">${s.wolf ? '🐺' : '✓'}</b>`).join(' · ')}</span>`;
      } else if (p.role === 'hexe') {
        extra = `<span>🧪 <b>${p.heal ? '✓' : '✗'}</b> · ☠️ <b>${p.poison ? '✓' : '✗'}</b></span>`;
      }
      front.innerHTML = `<b class="ww-role" style="color:${info.color}">${roleName(p.role)}</b><span>${escapeHtml(info.text)}</span>${extra}`;
    },
  });
  return { root: card.root, update: () => card.refresh() };
}

// ---------------------------------------------------------------- Spielerauswahl

/** Raster mit Spielern (Avatar + Name + optional Markierungen) */
function grid(ids: string[]) {
  const root = el(`<div class="player-grid ww-grid"></div>`);
  const inner = q(root, '.ww-grid');
  const many = ids.length > 8 || (ids.length > 4 && innerHeight < 700);
  if (many) inner.classList.add('many');
  const buttons = new Map<string, HTMLButtonElement>();
  for (const id of ids) {
    const p = store.state?.players.find((x) => x.id === id);
    const b = document.createElement('button');
    b.className = 'player-btn';
    if (p) b.append(avatarCanvas(many ? 2 : 3, p.look));
    const span = document.createElement('span');
    span.textContent = p?.name ?? '?';
    b.append(span);
    const mark = document.createElement('i');
    mark.className = 'ww-mark';
    b.append(mark);
    inner.append(b);
    buttons.set(id, b);
  }
  return { root, buttons };
}

const othersAlive = (w: WolfState) => Object.keys(w.alive).filter((id) => w.alive[id] && id !== store.playerId);

// ---------------------------------------------------------------- Rollen

function buildRoles() {
  const card = roleCard(true);
  app.append(
    el(`<div class="top-row"><span>Werwölfe im Dorf</span><span class="timer"></span></div>`),
    card.root,
  );
  return () => {
    q(app, '.timer').textContent = timerText();
    card.update();
  };
}

// ---------------------------------------------------------------- Nacht (für alle gleich aufgebaut)

function buildNight() {
  const w0 = wolfState()!;
  if (sheep.night !== w0.day) {
    sheep.night = w0.day;
    sheep.n = 0;
  }
  const card = roleCard();
  const box = el(`
    <div class="ww-night">
      <div class="top-row"><span>NACHT ${w0.day}</span><span class="timer"></span></div>
      <div class="ww-card-slot"></div>
      <div class="panel ww-prompt"><h2 class="ww-q"></h2><p class="ww-sub"></p></div>
      <div class="ww-grid-slot"></div>
      <div class="ww-actions"><button class="ww-a"></button><button class="ww-b"></button></div>
    </div>`);
  q(box, '.ww-card-slot').append(card.root);
  const ids = othersAlive(w0);
  const g = grid(ids);
  q(box, '.ww-grid-slot').append(g.root);
  const btnA = q<HTMLButtonElement>(box, '.ww-a');
  const btnB = q<HTMLButtonElement>(box, '.ww-b');
  app.append(box);

  const isHexeTurn = () => wolfState()?.sub === 'witch' && priv()?.role === 'hexe';

  for (const [id, b] of g.buttons) {
    b.addEventListener('click', () => {
      const w = wolfState();
      const p = priv();
      if (!w || !p) return;
      navigator.vibrate?.(15);
      if (w.sub === 'night') {
        if (p.role === 'wolf' && p.partners.includes(id)) return toast('🐺 Rudel!');
        if (p.role === 'seherin' && p.nightPick) return toast('1 Blick pro Nacht');
        send('night', { target: id });
      } else if (isHexeTurn()) {
        if (!p.poison) return toast('☠️ schon weg');
        if (p.witchDone) return;
        send('poison', { target: p.witchPoison === id ? 'none' : id });
      } else {
        toast('🧪 Hexe ist dran');
      }
    });
  }

  // Knopf A: Schäfchen zählen bzw. (Hexe) Heiltrank; Knopf B: gähnen bzw. (Hexe) fertig
  btnA.addEventListener('click', () => {
    const p = priv();
    if (isHexeTurn() && p) {
      if (p.witchDone) return;
      if (!p.heal) return toast('🧪 schon weg');
      if (!p.victim) return toast('Niemand gebissen');
      send('heal', { on: !p.witchHealed });
    } else {
      sheep.n += 1;
    }
    navigator.vibrate?.(10);
  });
  btnB.addEventListener('click', () => {
    const p = priv();
    if (isHexeTurn() && p && !p.witchDone) {
      send('witchDone');
    } else {
      toast(['Uaaah ...', 'Gääähn!', 'Noch fünf Minuten ...', 'Zzz ...'][Math.floor(Math.random() * 4)]);
    }
    navigator.vibrate?.(10);
  });

  return () => {
    const w = wolfState();
    const p = priv();
    if (!w || !p) return;
    card.update();
    q(box, '.timer').textContent = timerText(clock);
    const qEl = q(box, '.ww-q');
    const sub = q(box, '.ww-sub');
    const hexe = isHexeTurn();
    // Auswahl und Markierungen
    for (const [id, b] of g.buttons) {
      const dead = !w.alive[id];
      b.disabled = dead;
      let picked = false;
      let mark = '';
      if (w.sub === 'night' || !hexe) picked = p.nightPick === id;
      if (hexe) picked = p.witchPoison === id;
      if (p.role === 'wolf') {
        const n = Object.values(p.pack).filter((t) => t === id).length;
        if (n) mark = String(n);
        if (p.partners.includes(id)) mark = 'RUDEL';
      }
      b.classList.toggle('picked', picked);
      b.querySelector('.ww-mark')!.textContent = mark;
    }
    const pickName = p.nightPick ? escapeHtml(nameOf(p.nightPick)) : '';
    if (w.sub === 'night') {
      if (p.role === 'wolf') {
        qEl.textContent = 'Wen holt ihr euch?';
        const picks = Object.entries(p.pack);
        const agree = picks.length === p.partners.length + 1 && new Set(picks.map(([, t]) => t)).size === 1;
        sub.innerHTML = picks.length
          ? `${picks.map(([wid, t]) => `${wid === store.playerId ? 'Du' : escapeHtml(nameOf(wid))} → ${escapeHtml(nameOf(t))}`).join(' · ')}${p.partners.length ? (agree ? ' · <b class="ww-green">Einig!</b>' : ' · Einigt euch!') : ''}`
          : '';
      } else if (p.role === 'seherin') {
        qEl.textContent = 'Wen durchschaust du?';
        const last = p.seen[p.seen.length - 1];
        sub.innerHTML =
          p.nightPick && last?.id === p.nightPick
            ? `${pickName} ist <b class="${last.wolf ? 'ww-red' : 'ww-green'}">${last.wolf ? 'EIN WERWOLF!' : 'KEIN Werwolf.'}</b>`
            : '';
      } else {
        qEl.textContent = 'Wen verdächtigst du?';
        sub.innerHTML = p.nightPick ? `✓ ${pickName}` : '';
      }
      btnA.textContent = `SCHÄFCHEN: ${sheep.n}`;
      btnB.textContent = 'GÄHNEN';
      btnA.disabled = false;
      btnB.disabled = false;
    } else if (hexe) {
      qEl.textContent = p.victim ? `${nameOf(p.victim)} wurde gebissen!` : 'Niemand wurde gebissen.';
      sub.innerHTML = p.witchDone
        ? 'Erledigt. Schlaf gut!'
        : `${p.heal ? (p.witchHealed ? '<b class="ww-green">Wird geheilt.</b> ' : 'Heilen? ') : 'Heiltrank weg. '}${p.poison ? (p.witchPoison ? `Gift für <b class="ww-red">${escapeHtml(nameOf(p.witchPoison))}</b>.` : 'Gift: Namen antippen.') : 'Gifttrank weg.'}`;
      btnA.textContent = p.witchHealed ? 'NICHT HEILEN' : 'HEILEN';
      btnB.textContent = 'FERTIG';
      btnA.disabled = p.witchDone || !p.heal || !p.victim;
      btnB.disabled = p.witchDone;
    } else {
      qEl.textContent = '🧪 Hexe ist wach';
      sub.innerHTML = '🐑';
      btnA.textContent = `SCHÄFCHEN: ${sheep.n}`;
      btnB.textContent = 'GÄHNEN';
      btnA.disabled = false;
      btnB.disabled = false;
    }
  };
}

// ---------------------------------------------------------------- Morgen / Jäger (Nachrichten)

function deathsHtml(w: WolfState) {
  if (!w.deaths.length) return '<h2 class="ww-green">Niemand ist gestorben!</h2>';
  return w.deaths
    .map((d) => {
      const r = w.revealed[d.id] ?? 'dorf';
      const you = d.id === store.playerId;
      return `<div class="panel ww-death"><h2>${you ? 'DU' : escapeHtml(nameOf(d.id))}</h2><b style="color:${WOLF_ROLES[r].color}">${roleName(r)}</b><p>${WOLF_CAUSE_TEXT[d.cause]}</p></div>`;
    })
    .join('');
}

function buildNews(title: string) {
  const w = wolfState()!;
  const card = roleCard();
  let body = deathsHtml(w);
  if (w.sub === 'hunter') {
    body = !w.shotDone
      ? `<h2>${escapeHtml(nameOf(w.hunter))} war der Jäger und legt ein letztes Mal an ...</h2>`
      : w.shot
        ? `<h2>PENG! ${escapeHtml(nameOf(w.hunter))} nimmt ${escapeHtml(nameOf(w.shot))} mit.</h2>${deathsHtml(w)}`
        : `<h2>${escapeHtml(nameOf(w.hunter))} hat danebengeschossen!</h2>`;
  }
  if (w.sub === 'dawn' && w.suspect) body += `<p>🤔 Verdacht: <b>${escapeHtml(nameOf(w.suspect))}</b></p>`;
  app.append(el(`<div class="center"><h1>${escapeHtml(title)}</h1>${body}</div>`), card.root);
  // Handy-Modus (kein TV): wer noch im Dorf ist
  if (handyMode()) app.append(el(aliveDeadHtml(w)));
  return () => card.update();
}

// ---------------------------------------------------------------- Tag

function aliveDeadHtml(w: WolfState) {
  const ids = Object.keys(w.alive);
  const alive = ids.filter((id) => w.alive[id]);
  const dead = ids.filter((id) => !w.alive[id]);
  return `
    <div class="panel ww-list">
      <p class="label-left">Noch im Dorf (${alive.length}):</p>
      <p class="ww-names">${alive.map((id) => escapeHtml(nameOf(id))).join(', ')}</p>
      ${dead.length ? `<p class="label-left">Tot:</p><p class="ww-names">${dead.map((id) => `${escapeHtml(nameOf(id))} <b style="color:${WOLF_ROLES[w.revealed[id] ?? 'dorf'].color}">(${WOLF_ROLES[w.revealed[id] ?? 'dorf'].name})</b>`).join(', ')}</p>` : ''}
    </div>`;
}

function buildDay() {
  const w = wolfState()!;
  const card = roleCard();
  const vip = !!me()?.isVip;
  app.append(
    el(`<div class="top-row"><span>TAG ${w.day}</span><span class="timer"></span></div>`),
    el(`<h1>Diskutiert!</h1>`),
    card.root,
    el(aliveDeadHtml(w)),
  );
  if (vip) {
    const b = el(`<button class="danger">Jetzt abstimmen</button>`);
    b.firstElementChild!.addEventListener('click', () => socket.emit('vip:mini', 'skip'));
    app.append(b);
  }
  return () => {
    q(app, '.timer').textContent = timerText(clock);
    card.update();
  };
}

function buildVote() {
  const w = wolfState()!;
  const p = priv()!;
  app.append(el(`<div class="top-row"><span>ABSTIMMUNG</span><span class="timer"></span></div>`));
  if (p.myVote) {
    app.append(
      el(`<div class="center"><h1>Abgestimmt!</h1><h2>Deine Stimme: <span class="pink">${p.myVote === 'none' ? 'Niemand' : escapeHtml(nameOf(p.myVote))}</span></h2><p class="ww-count"></p></div>`),
    );
  } else {
    app.append(el(`<h2>🗳 Wer muss raus?</h2>`));
    const g = grid(othersAlive(w));
    let sent = false;
    for (const [id, b] of g.buttons) {
      b.addEventListener('click', () => {
        if (sent || !confirm(`${nameOf(id)} rauswählen?`)) return;
        sent = true;
        navigator.vibrate?.(20);
        send('vote', { target: id });
      });
    }
    const none = el(`<button class="secondary">Niemand</button>`);
    none.firstElementChild!.addEventListener('click', () => {
      if (sent) return;
      sent = true;
      send('vote', { target: 'none' });
    });
    app.append(g.root, none, el(`<p class="ww-count"></p>`));
  }
  return () => {
    const s = wolfState();
    if (!s) return;
    q(app, '.timer').textContent = timerText();
    const voters = Object.keys(s.alive).filter((id) => s.alive[id]).length;
    q(app, '.ww-count').textContent = `🗳 ${s.voted.length}/${voters}`;
  };
}

function buildVerdict() {
  const w = wolfState()!;
  const card = roleCard();
  let head: string;
  if (w.lynched) {
    const r = w.revealed[w.lynched] ?? 'dorf';
    const you = w.lynched === store.playerId;
    head = `<h1>${you ? 'Du musst' : `${escapeHtml(nameOf(w.lynched))} muss`} raus!</h1><h2>Rolle: <b style="color:${WOLF_ROLES[r].color}">${roleName(r)}</b></h2>`;
  } else {
    head = `<h1>${w.tie ? 'Gleichstand!' : 'Niemand muss raus.'}</h1>`;
  }
  app.append(el(`<div class="center">${head}</div>`), card.root);
  // Handy-Modus: wer wen gewählt hat (am TV nach der Abstimmung – öffentlich wie Handheben)
  if (handyMode()) app.append(el(votesHtml(w)));
  return () => card.update();
}

/** Stimmen nach Ziel, meiste zuerst: „Ben: 3 – Anna, Cem, Dana“ */
function votesHtml(w: WolfState) {
  const name = (id: string) => (id === 'none' ? 'Niemand' : nameOf(id));
  const tally = new Map<string, string[]>();
  for (const [voter, t] of Object.entries(w.votes ?? {})) tally.set(t, [...(tally.get(t) ?? []), voter]);
  const rows = [...tally.entries()].sort((a, b) => b[1].length - a[1].length);
  if (!rows.length) return '<div class="panel ww-votes"><p>🗳 Keine Stimmen abgegeben.</p></div>';
  return `<div class="panel ww-votes"><p class="hs-title">🗳 Stimmen</p>${rows
    .map(([t, voters]) => `<div class="ww-vrow${t === w.lynched ? ' hit' : ''}"><b>${escapeHtml(name(t))} · ${voters.length}</b><small>${voters.map((v) => escapeHtml(nameOf(v))).join(', ')}</small></div>`)
    .join('')}</div>`;
}

// ---------------------------------------------------------------- Jäger

function buildHunter() {
  const w = wolfState()!;
  app.append(
    el(`<div class="top-row"><span>DER JÄGER</span><span class="timer"></span></div>`),
    el(`<h1>🎯 Letzter Schuss – wen?</h1>`),
  );
  const g = grid(othersAlive(w));
  let sent = false;
  for (const [id, b] of g.buttons) {
    b.addEventListener('click', () => {
      if (sent || !confirm(`${nameOf(id)} mitnehmen?`)) return;
      sent = true;
      navigator.vibrate?.([30, 40, 80]);
      send('shoot', { target: id });
    });
  }
  app.append(g.root);
  return () => {
    q(app, '.timer').textContent = timerText();
  };
}

// ---------------------------------------------------------------- Tot / Ende

function allRolesHtml(roles: Record<string, WolfRole> | null) {
  if (!roles) return '';
  return Object.entries(roles)
    .map(([id, r]) => `<div class="ww-rolerow"><span>${escapeHtml(nameOf(id))}</span><b style="color:${WOLF_ROLES[r].color}">${WOLF_ROLES[r].name}</b></div>`)
    .join('');
}

function buildDead() {
  const root = el(`
    <div class="center">
      <h1>💀 Tot – 🤫</h1>
      <p class="ww-phase"></p>
      <div class="ww-allslot"></div>
      <button class="danger ww-skip hidden">Jetzt abstimmen lassen</button>
    </div>`);
  // Auch ein toter VIP darf die Diskussion abkürzen
  q(root, '.ww-skip').addEventListener('click', () => socket.emit('vip:mini', 'skip'));
  // Alle Rollen: gedrückt halten wie die eigene Karte
  const card = secretCard({
    cls: 'ww-card',
    label: 'ALLE ROLLEN',
    render: (front) => {
      front.classList.add('ww-allroles');
      const html = allRolesHtml(priv()?.allRoles ?? null);
      // Vergleich über data-html: emoji.ts wickelt Emojis ein, innerHTML weicht danach ab
      if (front.dataset.html !== html) {
        front.dataset.html = html;
        front.innerHTML = html;
      }
    },
  });
  q(root, '.ww-allslot').replaceWith(card.root);
  app.append(root);
  return () => {
    const w = wolfState();
    if (!w) return;
    const phase: Record<string, string> = {
      night: `🌙 Nacht ${w.day}`,
      witch: '🧪 Hexe',
      dawn: '🌅',
      day: `☀️ Tag ${w.day}`,
      vote: '🗳',
      verdict: '🗳',
      hunter: '🎯 Jäger',
    };
    q(root, '.ww-phase').textContent = phase[w.sub] ?? '';
    q(root, '.ww-skip').classList.toggle('hidden', !(w.sub === 'day' && me()?.isVip));
    card.refresh();
  };
}

function buildOver() {
  const w = wolfState()!;
  const p = priv();
  const mine = p ? p.role : 'dorf';
  const won = (mine === 'wolf') === (w.winner === 'wolf');
  app.append(
    el(`
      <div class="center">
        <h1>${w.winner === 'wolf' ? 'Die Werwölfe gewinnen!' : 'Das Dorf gewinnt!'}</h1>
        <h2 class="${won ? 'ww-green' : 'ww-red'}">${won ? 'Dein Team hat gewonnen!' : 'Dein Team hat verloren.'}</h2>
        <p>Du warst: <b style="color:${WOLF_ROLES[mine].color}">${WOLF_ROLES[mine].name}</b></p>
        <div class="panel">${allRolesHtml(w.roles)}</div>
      </div>`),
  );
  return null;
}
