// Finds the blocks of a note on its page, and the part of the source each was made from.
import { align, type Aligned } from "./align.ts";
import { read, tex } from "./read.ts";

export interface Block {
  el: HTMLElement;
  tag: string;
  start: number;
  length: number;
  /** What the source says there. */
  old: string;
  before: string;
  /** Only known to lie somewhere in these lines. */
  about: boolean;
  section?: { id: string; text: string };
  /** The Markdown the page shows now, tied to it sign by sign where it can be typed into. */
  base: string;
  tied: Aligned<Element> | null;
  /** The block as the site made it, for taking a change back. */
  first?: Node[];
  /** What is shown in its place. */
  box?: HTMLElement;
}

export const heading = (el: Element): string => {
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll(".anchor, .katex-html, .ed").forEach((a) => a.remove());
  return copy.textContent!.replace(/\s+/g, " ").trim();
};

/** The parts of a page that come from somewhere else than the note's text. */
const APART = ".trail, h1, .facts, .rest, .near, .turn, .onward, .about, .ed, script, style, .anchor";
const BLOCKY = "ul, ol, p, pre, div, table, blockquote, details, aside, .katex-display, .figure";

/** Ties a block to its source, and says whether it can be typed into. */
export function tie(b: Block): boolean {
  b.tied = null;
  if (["pre", "mermaid", "figure", "summary", "image"].includes(b.tag)) return false;
  // A line break in the source is a blank on the page.
  const w = document.createTreeWalker(b.el, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const t = w.currentNode as Text;
    if (t.data.includes("\n")) t.data = t.data.replace(/\n/g, " ");
  }
  const tied = align(b.base, read(b.el));
  if (!tied || !(tied.units.some((u) => !u.atom && u.ch !== " ") || b.base.trim() === "")) return false;
  b.tied = tied;
  return true;
}

export function collect(article: HTMLElement, source: string): Block[] {
  const list: Block[] = [];
  const before = (at: number) => source.slice(Math.max(0, at - 120), at);
  const add = (el: HTMLElement, tag: string, start: number, length: number, about = false): Block => {
    const old = source.slice(start, start + length);
    const b: Block = { el, tag, start, length, old, before: before(start), about, base: old, tied: null };
    list.push(b);
    return b;
  };

  const h1 = article.querySelector<HTMLElement>(":scope > h1");
  const title = /^title:[^\n]*/m.exec(/^---\n[\s\S]*?\n---/.exec(source)?.[0] ?? "");
  if (h1 && title) add(h1, "h1", source.indexOf(title[0]), title[0].length);

  // In the order of the page; what has no place of its own gets one from its neighbours.
  type Found = { el: HTMLElement; span?: [number, number] };
  const found: Found[] = [];
  const visit = (parent: Element) => {
    for (const el of [...parent.children] as HTMLElement[]) {
      if (el.matches(APART)) continue;
      const span = el.dataset.md?.split("+").map(Number) as [number, number] | undefined;
      if (span && span.length === 2 && span.every(Number.isFinite)) {
        if (el.localName === "li") {
          // The words of an item that has a list of its own under it.
          const inner = [...el.children].find((c) => c.matches(BLOCKY));
          let host = el;
          if (inner) {
            host = document.createElement("span");
            host.className = "ed-line";
            const words: Node[] = [];
            for (let n = el.firstChild; n && n !== inner; n = n.nextSibling) words.push(n);
            inner.before(host);
            host.append(...words);
          }
          found.push({ el: host, span });
          visit(el);
        } else {
          found.push({ el, span });
          if (!el.matches("p, h2, h3, h4, h5, h6, pre, td, th, summary")) visit(el);
        }
      } else if (el.querySelector("[data-md]")) visit(el);
      else if (parent.localName !== "li" && !["TR", "THEAD", "TBODY"].includes(parent.tagName) && el.localName !== "input" && (el.textContent?.trim() || el.querySelector("svg, img, canvas") || el.localName.includes("-") || el.localName === "img")) found.push({ el });
    }
  };
  visit(article);

  const kind = (el: HTMLElement): string => (el.matches(".katex-display") || el.matches("p:has(> .katex-display)") ? "math" : el.localName === "summary" ? "summary" : el.localName === "img" ? "image" : el.matches("pre.mermaid") ? "mermaid" : /^(p|h[1-6]|li|td|th|pre)$/.test(el.localName) ? el.localName : el.className === "ed-line" ? "li" : "figure");
  let last = /^---\n[\s\S]*?\n---[ \t]*\n/.exec(source)?.[0].length ?? 0;
  for (let i = 0; i < found.length; i++) {
    const { el, span } = found[i];
    if (span) {
      let [start, length] = span;
      const tag = kind(el);
      if (tag === "td" || tag === "th") {
        // Without the bars and blanks around it.
        const cell = source.slice(start, start + length);
        const lead = /^\|?[ \t]*/.exec(cell)![0].length, tail = /[ \t]*(?<!\\)\|?[ \t]*$/.exec(cell.slice(lead))![0].length;
        start += lead;
        length = Math.max(0, length - lead - tail);
      }
      add(el, tag, start, length);
      last = Math.max(last, start + length);
      continue;
    }
    let k = i;
    while (k < found.length && !found[k].span) k++;
    const next = found[k]?.span?.[0] ?? source.length;
    const run = found.slice(i, k).map((f) => f.el);
    const chunks = [...source.slice(last, Math.max(last, next)).matchAll(/[^\n]+(?:\n[^\n]+)*/g)]
      .map((m) => ({ start: last + m.index, text: m[0] }))
      .filter(({ text }) => !/^[\s>*+\-\d.|:]*$/.test(text) && !/^(?:\s*<\/?[a-z][^>]*>)+\s*$/.test(text) && !/^<\/[A-Z]\w*>$/.test(text.trim()) && !(/^<[A-Z]\w*(?:\s[^>]*)?[^/]>$/.test(text.trim()) && !text.includes("</")));
    run.forEach((e, n) => {
      if (chunks.length === run.length) {
        const { start, text } = chunks[n];
        const lead = /^\s*(?:<details[^>]*>\s*)?/.exec(text)![0].length;
        add(e, kind(e), start + lead, text.trimEnd().length - lead);
      } else if (chunks.length) add(e, kind(e), chunks[0].start, chunks.at(-1)!.start + chunks.at(-1)!.text.length - chunks[0].start, true);
      else add(e, kind(e), last, 0, true);
    });
    i = k - 1;
  }

  // Each block's section: the heading above it on the page.
  let section: Block["section"];
  for (const b of list) {
    if (/^h[23]$/.test(b.tag) && b.el.id) section = { id: b.el.id, text: heading(b.el) };
    b.section = section;
  }
  return list;
}

/** A selection's words, with formulas as they are written. */
export function wordsOf(range: Range): string {
  const part = range.cloneContents();
  part.querySelectorAll(".katex").forEach((k) => k.replaceWith(`$${tex(k)}$`));
  part.querySelectorAll(".anchor, .ed").forEach((e) => e.remove());
  return part.textContent!.replace(/\s+/g, " ").trim();
}
/** A block's words as they read now, for when its source can't be written. */
export function plain(el: Element): string {
  const range = document.createRange();
  range.selectNodeContents(el);
  return wordsOf(range);
}

/** Where words stand in a block. */
export function find(el: Element, words: string): Range | null {
  const at: [Text, number][] = [];
  let all = "";
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, (n) => (n instanceof Element && n.matches(".anchor, .ed, .katex-mathml") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT));
  while (w.nextNode()) {
    const n = w.currentNode;
    if (n instanceof Element) {
      if (n.matches(".katex")) {
        // Stands for its own text, so that words around a formula are still found.
        const first = document.createTreeWalker(n.querySelector(".katex-html") ?? n, NodeFilter.SHOW_TEXT).nextNode() as Text | null;
        const t = `$${tex(n)}$`;
        if (first) for (const _ of t.replace(/\s+/g, " ")) at.push([first, 0]);
        all += t.replace(/\s+/g, " ");
      }
      continue;
    }
    const t = n as Text;
    if (t.parentElement!.closest(".katex")) continue;
    for (let i = 0; i < t.data.length; i++) {
      const ch = /\s/.test(t.data[i]) ? " " : t.data[i];
      if (ch === " " && all.endsWith(" ")) continue;
      all += ch;
      at.push([t, i]);
    }
  }
  const i = all.indexOf(words);
  if (i < 0 || !words) return null;
  const range = document.createRange();
  range.setStart(at[i][0], at[i][1]);
  const [t, o] = at[i + words.length - 1];
  const end = t.parentElement!.closest(".katex");
  if (end) range.setEndAfter(end);
  else range.setEnd(t, o + 1);
  return range;
}
