/**
 * Emojis und Symbole neben der Pixelschrift optisch mittig.
 *
 * „Press Start 2P“ zeichnet Großbuchstaben 0,12–1,0 em über der Grundlinie (Mitte 0,56 em), Emojis (Noto/Apple) sitzen
 * dagegen −0,22–0,89 em (Mitte 0,34 em) und Text-Symbole aus Ersatzschriften (✓ ✕ ★ ▶ ← ●) sind nur halb so hoch mit
 * Mitte 0,27 em – neben der Pixelschrift wirkten sie deshalb zu tief und zu klein. Statt hunderte Texte anzufassen,
 * wickelt ein MutationObserver jedes Emoji bzw. Symbol im Handy-DOM in ein eigenes Element:
 *   <x-emo> Farb-Emoji (Emoji-Darstellung, FE0F, ZWJ-Folgen, Hautfarben, Flaggen, Tasten-Kappen)
 *   <x-sym> Text-Symbol aus einer Ersatzschrift (Pfeile, Formen, Dingbats ohne Emoji-Darstellung)
 * Das Aussehen (Anheben, Größe) steht in style.css („Emojis & Symbole“). Eigene Elementnamen statt <span>, damit
 * Regeln wie `.sc-card span` oder `querySelector('span')` sie nicht treffen. `textContent` bleibt gleich.
 * Ausgenommen: Eingabefelder, <select>/<option>, SVG, das Spielbild (#mtv) und alles unter `[data-noemo]`.
 */

/** Zeichen, die die Pixelschrift selbst hat (Latin-1, allgemeine Satzzeichen, ™ ↑ ↓ − ∕): nicht anfassen */
const PIXEL_FONT = (cp: number) => cp < 0x2100 || cp === 0x2122 || cp === 0x2191 || cp === 0x2193 || cp === 0x2212 || cp === 0x2215;

/** Ein Emoji/Symbol samt Varianten-Wähler, Hautfarbe und ZWJ-Folge, Flaggen und Tasten-Kappen */
const RE =
  /(?:[0-9#*]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|[\p{Extended_Pictographic}\u2190-\u21FF\u2300-\u23FF\u25A0-\u27BF\u2900-\u297F\u2B00-\u2BFF][\uFE0E\uFE0F]?\p{Emoji_Modifier}?(?:\u200D[\p{Extended_Pictographic}\u2640\u2642\u2695\u2696\u2708\u2764][\uFE0F]?\p{Emoji_Modifier}?)*)/gu;
const QUICK = /[\u2190-\u2BFF\u{1F000}-\u{1FAFF}\u20E3]/u;
const EMOJI_PRES = /^\p{Emoji_Presentation}/u;

export type EmoKind = 'emo' | 'sym';

/** Art eines Treffers: Farb-Emoji, Text-Symbol oder null (zeichnet die Pixelschrift selbst) */
export function emoKind(m: string): EmoKind | null {
  const cp = m.codePointAt(0)!;
  if (m.length === 1 && PIXEL_FONT(cp)) return null;
  if (/\u20E3/.test(m) || /\p{Regional_Indicator}/u.test(m)) return 'emo';
  if (PIXEL_FONT(cp)) return m.includes('\uFE0F') ? 'emo' : null;
  if (m.includes('\uFE0E')) return 'sym';
  if (m.includes('\uFE0F') || m.includes('\u200D') || /\p{Emoji_Modifier}/u.test(m) || EMOJI_PRES.test(m)) return 'emo';
  return 'sym';
}

/** Text in Stücke zerlegen: [Text, Art | null]; benachbarte Treffer gleicher Art landen in einem Stück („⭐⭐⭐“) */
export function splitEmoji(text: string): [string, EmoKind | null][] {
  const out: [string, EmoKind | null][] = [];
  let last = 0;
  RE.lastIndex = 0;
  for (let m = RE.exec(text); m; m = RE.exec(text)) {
    const kind = emoKind(m[0]);
    if (!kind) continue;
    if (m.index > last) out.push([text.slice(last, m.index), null]);
    const prev = out[out.length - 1];
    if (prev && prev[1] === kind && m.index === last) prev[0] += m[0];
    else out.push([m[0], kind]);
    last = m.index + m[0].length;
  }
  if (!out.length) return [[text, null]];
  if (last < text.length) out.push([text.slice(last), null]);
  return out;
}

const SKIP_TAGS = new Set(['X-EMO', 'X-SYM', 'SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION', 'OPTGROUP', 'TITLE', 'CANVAS', 'svg', 'SVG', 'text']);
const PIXEL_FAMILY = /Press Start 2P/i;

function skip(parent: Element | null) {
  for (let e = parent; e; e = e.parentElement) {
    if (SKIP_TAGS.has(e.tagName) || e.id === 'mtv' || e.hasAttribute('data-noemo') || (e as HTMLElement).isContentEditable) return true;
    if (e === document.body) return false;
  }
  return false;
}

function wrapText(t: Text) {
  const parts = splitEmoji(t.data);
  if (parts.length === 1 && !parts[0][1]) return;
  const frag = document.createDocumentFragment();
  for (const [txt, kind] of parts) {
    if (!kind) frag.append(txt);
    else {
      const x = document.createElement(kind === 'emo' ? 'x-emo' : 'x-sym');
      x.textContent = txt;
      frag.append(x);
    }
  }
  t.replaceWith(frag);
}

/** Textknoten mit möglichem Emoji unter `n` sammeln */
function collect(n: Node, out: Text[]) {
  if (n.nodeType === Node.TEXT_NODE) {
    if (QUICK.test((n as Text).data)) out.push(n as Text);
    return;
  }
  if (n.nodeType !== Node.ELEMENT_NODE && n.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
  const e = n as Element;
  if (n.nodeType === Node.ELEMENT_NODE && (SKIP_TAGS.has(e.tagName) || e.id === 'mtv')) return;
  // Schnelltest: ohne Emoji im ganzen Teilbaum nichts tun (die meisten Werte-Updates)
  if (!QUICK.test(n.textContent ?? '')) return;
  const tw = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
  for (let t = tw.nextNode(); t; t = tw.nextNode()) if (QUICK.test((t as Text).data)) out.push(t as Text);
}

/** Erst alle Schriften lesen (eine Stil-Berechnung), dann einwickeln – nur wo die Pixelschrift gilt; Stellen mit
 *  eigener Schrift (system-ui für Emotes, Emoji-Schrift der Spielkacheln) sind schon so gebaut, wie sie aussehen sollen */
function flush(texts: Text[]) {
  if (!texts.length) return;
  const ok = new Map<Element, boolean>();
  const todo = texts.filter((t) => {
    const p = t.parentElement;
    if (!p || !t.isConnected) return false;
    let v = ok.get(p);
    if (v === undefined) {
      v = !skip(p) && PIXEL_FAMILY.test(getComputedStyle(p).fontFamily);
      ok.set(p, v);
    }
    return v;
  });
  for (const t of todo) wrapText(t);
}

let observer: MutationObserver | null = null;

/** Einmal beim Start: alles unter `root` sofort und danach jede Änderung (vor dem nächsten Bild) einwickeln */
export function initEmojiAlign(root: HTMLElement = document.body) {
  if (observer) return;
  const first: Text[] = [];
  collect(root, first);
  flush(first);
  observer = new MutationObserver((recs) => {
    const texts: Text[] = [];
    for (const r of recs) {
      if (r.type === 'characterData') {
        if (QUICK.test((r.target as Text).data)) texts.push(r.target as Text);
      } else for (const n of r.addedNodes) collect(n, texts);
    }
    flush(texts);
  });
  observer.observe(root, { childList: true, subtree: true, characterData: true });
}
