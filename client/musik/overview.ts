/**
 * Startseite der Werkstatt: „Wo läuft was?“ – jede Szene (Standard, Phasen, Kategorien, Minispiele in
 * Arcade-Reihenfolge) mit aktivem Song, Anhören, Song wechseln, Kopie anlegen und Bearbeiten.
 * Darunter die eigenen Songs. Zeichnet nur DOM; Laden/Speichern/Navigation macht main.ts.
 */
import { ARCADE_GROUPS, MINI_INFO } from '../../shared/games';
import type { MiniKind } from '../../shared/types';
import {
  ASSIGN_SCENES, type Assignment, CATEGORY_PREFIX, MUSIC_CATEGORIES, STYLES, type SceneSource, type SongInfo, applyOverride, categoryKey, categoryName,
  defaultSongForScene, isActiveOverride, isCategoryKey, libraryEntries, sceneChoice, sceneSource, songLabel, styleName, styleSongIds,
} from '../../shared/music';

export interface SceneRow {
  id: string;
  name: string;
  icon: string;
  group: string;
  /** Kategorie-Zeile: die Spiele, die von ihr erben */
  kinds?: string[];
}

/** Bildchen der Kategorien (Zeilen im Abschnitt „Kategorien“) */
const CATEGORY_ICONS: Record<string, string> = { action: '⚡', zielen: '🎯', gemeinsam: '🤝', rollen: '🕵️', balance: '⚖️', klassiker: '🎉' };

/** Alle Szenen in Anzeige-Reihenfolge: Standard + Phasen, die Kategorien, dann die Minispiele wie in der Arcade */
export function sceneRows(): SceneRow[] {
  const rows: SceneRow[] = [
    { id: 'standard', name: 'Standard', icon: '⭐', group: 'Allgemein' },
    { id: 'lobby', name: 'Lobby', icon: '🏠', group: 'Allgemein' },
    { id: 'board', name: 'Spielbrett', icon: '🎲', group: 'Allgemein' },
    { id: 'results', name: 'Ergebnisse', icon: '🏆', group: 'Allgemein' },
    { id: 'story', name: 'Date Night – Geschichte', icon: '💕', group: 'Allgemein' },
    ...MUSIC_CATEGORIES.map((c) => ({ id: categoryKey(c.id), name: c.name, icon: CATEGORY_ICONS[c.id] ?? '🗂️', group: 'Kategorien', kinds: c.kinds })),
  ];
  const seen = new Set(rows.map((r) => r.id));
  const add = (k: string, group: string) => {
    if (seen.has(k) || !(k in MINI_INFO)) return;
    seen.add(k);
    const info = MINI_INFO[k as MiniKind];
    rows.push({ id: k, name: info.title, icon: info.icon, group });
  };
  for (const g of ARCADE_GROUPS) for (const k of g.kinds) add(k, g.title);
  for (const sc of ASSIGN_SCENES) add(sc.id, 'Weitere');
  return rows;
}

export const sceneName = (id: string) =>
  isCategoryKey(id) ? `Kategorie ${categoryName(id.slice(CATEGORY_PREFIX.length))}` : (sceneRows().find((r) => r.id === id)?.name ?? ASSIGN_SCENES.find((s) => s.id === id)?.name ?? id);

/** Echte Szenen (ohne „standard“ und Kategorien) */
const realScenes = () => sceneRows().filter((r) => r.id !== 'standard' && !isCategoryKey(r.id));

/** Szenen (ohne „standard“), in denen ein Song gerade fest läuft */
export function scenesPlaying(songId: string, assign: Assignment, songs: SongInfo[]): string[] {
  return realScenes()
    .filter((r) => {
      const src = sceneSource(r.id, assign, songs);
      return src.kind === 'song' && src.id === songId;
    })
    .map((r) => r.id);
}

/** Szenen (ohne „standard“), in denen ein Song über eine Stil-Zuordnung reihum läuft */
export function scenesRotating(songId: string, assign: Assignment, songs: SongInfo[]): string[] {
  return realScenes()
    .filter((r) => {
      const src = sceneSource(r.id, assign, songs);
      return src.kind === 'style' && src.ids.includes(songId);
    })
    .map((r) => r.id);
}

/** „läuft in Kart-Rennen, reihum (Stil Party) in Lobby und 3 weiteren Szenen“ – leer, wenn nirgends */
export function whereText(songId: string, assign: Assignment, songs: SongInfo[], first?: string): string {
  const fixed = scenesPlaying(songId, assign, songs);
  const rot = scenesRotating(songId, assign, songs);
  const parts: string[] = [];
  if (fixed.length) parts.push(`in ${sceneList(fixed, first)}`);
  if (rot.length) parts.push(`reihum (Stil ${styleName(songs.find((s) => s.id === songId)?.style ?? '')}) in ${sceneList(rot, first)}`);
  return parts.length ? `läuft ${parts.join(', ')}` : '';
}

/** „Kart-Rennen“, „Kart-Rennen und Auto-Fußball“, „Kart-Rennen und 3 weiteren Szenen“ */
export function sceneList(ids: string[], first?: string): string {
  const order = first && ids.includes(first) ? [first, ...ids.filter((x) => x !== first)] : ids;
  const names = order.map(sceneName);
  if (names.length <= 2) return names.join(' und ');
  return `${names[0]} und ${names.length - 1} weiteren Szenen`;
}

export interface OverviewHandlers {
  listen(scene: string, src: SceneSource, btn: HTMLButtonElement): void;
  listenSong(id: string, btn: HTMLButtonElement): void;
  assign(scene: string, value: string | null): void;
  /** Kopie des laufenden Songs – bei Stil-Szenen `from` = gewählter Song aus dem Stil */
  copy(scene: string, from?: string): void;
  /** Laufenden Song bearbeiten – bei Stil-Szenen `id` = gewählter Song aus dem Stil */
  edit(scene: string, id?: string): void;
  editSong(id: string): void;
  deleteSong(id: string): void;
  restore(id: string): void;
  filter(text: string): void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

function btn(label: string, cls: string, title = '') {
  const b = el('button', `btn ${cls}`, label);
  if (title) b.title = title;
  return b;
}

export class Overview {
  songs: SongInfo[] = [];
  assign: Assignment = {};
  query = '';

  constructor(
    private list: HTMLElement,
    private own: HTMLElement,
    private h: OverviewHandlers,
  ) {}

  private info(id: string) {
    return this.songs.find((s) => s.id === id);
  }
  private title(id: string) {
    return this.info(id)?.title ?? id;
  }

  /** Herkunft eines Songs als kurzes Etikett */
  origin(id: string): { label: string; cls: string } {
    const s = this.info(id);
    if (!s) return { label: '?', cls: '' };
    if (s.builtin) return s.paket ? { label: 'aus dem Paket', cls: 'tag-paket' } : { label: 'eingebaut', cls: 'tag-builtin' };
    if (isActiveOverride(s, this.songs)) return { label: `${this.fromPaket(s.overrides) ? 'Paket' : 'eingebaut'} · angepasst`, cls: 'tag-override' };
    return { label: 'eigen', cls: 'tag-own' };
  }

  /** Steht dieser eingebaute Song im Musik-Paket (aus der Werkstatt übernommen)? */
  fromPaket(id: string | undefined) {
    return !!id && !!this.info(id)?.paket;
  }

  /** Zuordnungswert als Text: „Titel“, „Stil Party“, „Stille“ */
  private valueText(v: string) {
    return v === 'none' ? 'Stille' : v.startsWith('style:') ? `Stil ${styleName(v.slice(6))}` : this.title(v);
  }

  private usage(id: string) {
    return scenesPlaying(id, this.assign, this.songs).length;
  }

  render() {
    const q = this.query.trim().toLowerCase();
    this.list.replaceChildren();
    let group = '';
    let shown = 0;
    for (const row of sceneRows()) {
      const src = sceneSource(row.id, this.assign, this.songs);
      const songTitle = src.kind === 'song' ? this.title(src.id) : src.kind === 'style' ? styleName(src.style) : '';
      if (q && !`${row.name} ${row.id} ${songTitle}`.toLowerCase().includes(q)) continue;
      if (row.group !== group) {
        group = row.group;
        this.list.append(el('h3', 'ov-group', group));
      }
      this.list.append(this.sceneRow(row, src));
      shown++;
    }
    if (!shown) this.list.append(el('div', 'ov-empty', `Nichts gefunden für „${this.query}“.`));
    this.renderOwn(q);
  }

  private sceneRow(row: SceneRow, src: SceneSource) {
    const r = el('div', 'ov-row');
    r.dataset.scene = row.id;
    const icon = el('span', 'ov-icon', row.icon);
    const name = el('div', 'ov-name');
    name.append(el('b', '', row.name));
    if (row.id === 'standard') name.append(el('small', '', 'gilt für alle Szenen ohne eigene Wahl'));
    if (row.kinds) {
      r.classList.add('cat');
      const games = el('small', 'ov-kinds', row.kinds.map((k) => MINI_INFO[k as MiniKind]?.icon ?? '').join(' '));
      games.title = `Für alle Spiele ohne eigene Wahl: ${row.kinds.map((k) => MINI_INFO[k as MiniKind]?.title ?? k).join(', ')}`;
      // Wie viele Spiele erben gerade wirklich (die übrigen haben eine eigene Wahl)?
      const catId = row.id.slice(CATEGORY_PREFIX.length);
      const n = row.kinds.length;
      const inherit = row.kinds.filter((k) => {
        const s = sceneSource(k, this.assign, this.songs);
        return s.kind !== 'perScene' && s.kat === catId;
      }).length;
      const count = src.kind === 'perScene' || inherit === n ? `${n} Spiele` : `${n} Spiele · ${n - inherit} mit eigener Wahl`;
      name.append(el('small', '', count), games);
    }

    // Was läuft?
    const now = el('div', 'ov-now');
    if (src.kind === 'song') {
      const o = this.origin(src.id);
      now.append(el('span', 'ov-song', `♪ ${this.title(src.id)}`), el('span', `tag ${o.cls}`, o.label));
      const n = this.usage(src.id);
      if (n > 1) {
        const c = el('button', 'ov-count', `läuft in ${n} Szenen`);
        c.title = 'Alle Szenen mit diesem Song zeigen';
        c.addEventListener('click', () => this.h.filter(this.title(src.id)));
        now.append(c);
      }
    } else if (src.kind === 'style') {
      const st = STYLES.find((x) => x.id === src.style);
      const tag = el('span', 'tag tag-style', `Stil: ${st?.name ?? src.style}`);
      tag.style.background = st?.color ?? '';
      now.append(tag, el('span', 'ov-sub', src.ids.length === 1 ? 'nur 1 Song in diesem Stil' : `wechselt reihum (${src.ids.length} Songs)`));
    } else if (src.kind === 'none') {
      now.append(el('span', 'ov-song quiet', '🔇 Stille'));
    } else {
      now.append(el('span', 'ov-song quiet', row.kinds ? 'jedes Spiel sein eigener' : 'eingebauter Song je Szene'));
    }
    const kat = src.kind !== 'perScene' && src.kat ? categoryName(src.kat) : '';
    if (src.via === 'kategorie') now.append(el('span', 'ov-sub ov-inherit', `(aus Kategorie ${kat})`));
    else if (src.via === 'standard') now.append(el('span', 'ov-sub', '(von Standard)'));
    else if (src.via === 'paket') now.append(el('span', 'ov-sub', kat ? `(aus dem Paket · Kategorie ${kat})` : '(Zuordnung aus dem Paket)'));

    // Knöpfe
    const listen = btn('▶', 'ov-play', 'Anhören');
    listen.disabled = src.kind === 'none' || src.kind === 'perScene';
    listen.addEventListener('click', () => this.h.listen(row.id, src, listen));
    const sel = this.switcher(row.id);
    const copy = btn('Kopie & bearbeiten', '', 'Kopie des laufenden Songs anlegen, bearbeiten und hier abspielen');
    const edit = btn('Direkt bearbeiten', 'primary', 'Den laufenden Song direkt bearbeiten');
    if (src.kind === 'song') {
      copy.addEventListener('click', () => this.h.copy(row.id));
      edit.addEventListener('click', () => this.h.edit(row.id));
    } else if (src.kind === 'style') {
      // Stil-Zuordnung: Song aus dem Stil gleich hier wählen, statt erst einen festen Song zuzuordnen
      const name = styleName(src.style);
      copy.textContent = 'Kopie & bearbeiten ▾';
      edit.textContent = 'Direkt bearbeiten ▾';
      copy.title = `Kopie eines Songs aus dem Stil ${name} anlegen – sie wechselt danach hier reihum mit`;
      edit.title = `Einen Song aus dem Stil ${name} bearbeiten`;
      copy.addEventListener('click', () => this.pickSong(copy, `Welchen Song aus „${name}“ kopieren?`, 'Die Kopie läuft danach im Stil reihum mit.', src.ids, (id) => this.h.copy(row.id, id)));
      edit.addEventListener('click', () => this.pickSong(edit, `Welchen Song aus „${name}“ bearbeiten?`, 'Eingebaute Songs: Speichern ersetzt das Original überall.', src.ids, (id) => this.h.edit(row.id, id)));
    } else if (src.kind === 'none' && row.id !== 'standard' && !row.kinds) {
      // Stille: eine Kopie des eingebauten Songs der Szene wird nach dem Speichern hier zugeordnet
      copy.title = `Kopie von „${this.title(applyOverride(defaultSongForScene(row.id), this.songs))}“ (eingebauter Song der Szene) anlegen – läuft nach dem Speichern hier statt Stille`;
      copy.addEventListener('click', () => this.h.copy(row.id));
      edit.disabled = true;
      edit.title = 'Hier läuft gerade nichts – „Kopie & bearbeiten“ baut eigene Musik für diese Szene';
    } else {
      copy.disabled = edit.disabled = true;
      copy.title = edit.title = 'Erst einen bestimmten Song wählen';
    }
    const acts = el('div', 'ov-acts');
    acts.append(listen, sel, copy, edit);
    r.append(icon, name, now, acts);
    return r;
  }

  /** Aufklapp-Liste „Welchen Song aus diesem Stil …?“ unter einem Knopf */
  private pickSong(anchor: HTMLElement, heading: string, hint: string, ids: string[], onPick: (id: string) => void) {
    document.querySelector('.menu')?.remove();
    const m = el('div', 'menu pick');
    m.append(el('div', 'menu-h', heading));
    for (const id of ids) {
      const o = this.origin(id);
      const b = el('button');
      b.dataset.song = id;
      b.append(el('span', '', `♪ ${this.title(id)}`), el('span', `tag ${o.cls}`, o.label));
      b.addEventListener('click', () => {
        m.remove();
        onPick(id);
      });
      m.append(b);
    }
    m.append(el('div', 'menu-hint', hint));
    document.body.append(m);
    const r = anchor.getBoundingClientRect();
    const w = m.offsetWidth, hgt = m.offsetHeight;
    m.style.left = `${Math.max(8, Math.min(r.right - w, innerWidth - w - 8))}px`;
    m.style.top = `${r.bottom + 4 + hgt > innerHeight - 8 ? Math.max(8, r.top - 4 - hgt) : r.bottom + 4}px`;
    const close = () => m.remove();
    setTimeout(() => document.addEventListener('click', close, { once: true }), 0);
    this.list.closest('.ov-body')?.addEventListener('scroll', close, { once: true });
  }

  /** „Song wechseln“: eingebaute, eigene, Stile, Stille, zurück auf Standard */
  private switcher(scene: string) {
    const sel = el('select', 'ov-switch');
    sel.title = 'Song wechseln';
    // Zuordnung auf eine Überschreibung = Zuordnung auf ihr Original (ein Eintrag pro Song)
    const raw = this.assign[scene] ?? '';
    const cur = this.songs.find((s) => s.id === raw && isActiveOverride(s, this.songs))?.overrides ?? raw;
    const opt = (parent: HTMLElement, value: string, label: string) => {
      const o = new Option(`${value === cur ? '✓ ' : ''}${label}`, value);
      parent.append(o);
      return o;
    };
    const head = new Option('Song wechseln …', '__head__');
    head.disabled = true;
    head.selected = true;
    sel.append(head);
    // Was ohne eigenen Eintrag gilt: Kategorie, Standard, Zuordnung aus dem Musik-Paket oder der eingebaute Song
    const rest = { ...this.assign };
    delete rest[scene];
    const fb = sceneChoice(scene, rest);
    if (isCategoryKey(scene)) opt(sel, '', fb.via === 'paket' ? `Aus dem Paket: ${this.valueText(fb.raw)}` : 'Jedes Spiel sein eigener');
    else if (fb.via === 'kategorie') opt(sel, '', `Wie Kategorie ${categoryName(fb.kat ?? '')}`);
    else if (fb.via === 'standard') opt(sel, '', 'Wie Standard');
    else if (fb.via === 'paket') opt(sel, '', `Aus dem Paket: ${this.valueText(fb.raw)}`);
    else if (scene === 'standard') opt(sel, '', 'Eingebaute Songs je Szene');
    else opt(sel, '', `Eingebaut: ${this.title(defaultSongForScene(scene))}`);
    const gB = el('optgroup') as HTMLOptGroupElement;
    gB.label = 'Eingebaute Songs';
    const entries = libraryEntries(this.songs);
    for (const e of entries.filter((x) => x.play.builtin || x.original)) opt(gB, e.id, songLabel(e.play, this.songs));
    const gO = el('optgroup') as HTMLOptGroupElement;
    gO.label = 'Eigene Songs';
    for (const e of entries.filter((x) => !x.play.builtin && !x.original)) opt(gO, e.id, e.play.title);
    const gS = el('optgroup') as HTMLOptGroupElement;
    gS.label = 'Stil (wechselt reihum)';
    for (const st of STYLES) {
      const n = styleSongIds(st.id, this.songs).length;
      if (n) opt(gS, `style:${st.id}`, `${st.name} (${n})`);
    }
    sel.append(gB);
    if (gO.childElementCount) sel.append(gO);
    sel.append(gS);
    opt(sel, 'none', '🔇 Stille');
    sel.addEventListener('change', () => {
      const v = sel.value;
      sel.value = '__head__';
      this.h.assign(scene, v || null);
    });
    return sel;
  }

  private renderOwn(q: string) {
    this.own.replaceChildren();
    const mine = this.songs.filter((s) => !s.builtin && (!q || s.title.toLowerCase().includes(q)));
    if (!mine.length) {
      this.own.append(el('div', 'ov-empty', q ? 'Keine eigenen Songs passen zur Suche.' : 'Noch keine eigenen Songs – „Kopie & bearbeiten“ bei einer Szene legt den ersten an.'));
      return;
    }
    for (const s of mine) {
      const r = el('div', 'ov-row own');
      r.dataset.song = s.id;
      const name = el('div', 'ov-name');
      name.append(el('b', '', s.title));
      const pk = this.fromPaket(s.overrides);
      if (s.overrides) name.append(el('span', 'tag tag-override', pk ? 'ersetzt die Fassung aus dem Paket' : 'ersetzt das eingebaute Original'));
      name.append(el('small', '', `${styleName(s.style)} · ${s.bpm} BPM · ${s.bars} Takte${s.author ? ` · von ${s.author}` : ''}`));
      const now = el('div', 'ov-now');
      now.append(el('span', 'ov-sub', whereText(s.id, this.assign, this.songs) || 'läuft gerade nirgends'));
      const listen = btn('▶', 'ov-play', 'Anhören');
      listen.addEventListener('click', () => this.h.listenSong(s.id, listen));
      const edit = btn('Bearbeiten', 'primary');
      edit.addEventListener('click', () => this.h.editSong(s.id));
      const del = s.overrides ? btn(pk ? '↺ Paket-Fassung' : '↺ Original', '', pk ? 'Deine Änderungen verwerfen – wieder die Fassung aus dem Paket' : 'Original wiederherstellen') : btn('Löschen', 'danger');
      del.addEventListener('click', () => (s.overrides ? this.h.restore(s.id) : this.h.deleteSong(s.id)));
      const acts = el('div', 'ov-acts');
      acts.append(listen, edit, del);
      r.append(el('span', 'ov-icon', '♪'), name, now, acts);
      this.own.append(r);
    }
  }
}
