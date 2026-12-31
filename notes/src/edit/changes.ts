// The changes a reader has made to a note: finding their places in the source
// again after it has changed, and turning them into a patch. No page here.
import { steps } from "./align.ts";

export interface Item {
  id: string;
  kind: "edit" | "insert" | "delete" | "comment";
  /** The place in the source: of the block changed, or the one something is added next to. */
  start: number;
  length: number;
  /** What the source said there, and what came before it. */
  old: string;
  before: string;
  /** What it should say, or what is added. */
  new?: string;
  /** Added in front of the block, after it, or as the next item of its list. */
  side?: "before" | "after" | "item";
  /** What each line added in a quote starts with. */
  lead?: string;
  /** Added after all that the block stands in: past its list, its quote, its fold. */
  out?: boolean;
  /** A comment, and the words it is on. */
  note?: string;
  quote?: string;
  /** What was changed: "p", "h2", "figure"… */
  tag: string;
  section?: { id: string; text: string };
  /** The place is only known to lie within these lines. */
  about?: boolean;
  /** The page's words could not be put back into the source with certainty. */
  rough?: string;
  made: number;
}

export interface Page {
  path: string;
  title: string;
  /** The file, from the repository's root, and the address its source is served at. */
  file: string;
  source: string;
  /** The mark of the source the places are counted in (mark.ts). */
  mark: string;
  items: Item[];
}

/** What became of the place of a change: "changed" when someone else has rewritten it, "done" when the change is in. */
export type State = "here" | "changed" | "done" | "lost";
export type Placed = Item & { state: State; now?: string };

const flat = (s: string): string => s.replace(/\s+/g, " ").trim();
const words = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** How much two texts share, from 0 to 1. */
export function likeness(a: string, b: string): number {
  const count = new Map<string, number>();
  const [x, y] = [words(a), words(b)];
  if (!x.length || !y.length) return flat(a) === flat(b) ? 1 : 0;
  for (const w of x) count.set(w, (count.get(w) ?? 0) + 1);
  let both = 0;
  for (const w of y) if (count.get(w)) both++, count.set(w, count.get(w)! - 1);
  return (2 * both) / (x.length + y.length);
}

/** The pieces of a source between blank lines, each line of those that have several, and each block of code whole. */
function blocks(source: string): { start: number; text: string; part?: boolean }[] {
  const out: { start: number; text: string; part?: boolean }[] = [];
  for (const m of source.matchAll(/^([ \t>]*)(`{3,}|~{3,})[^\n]*\n(?:[\s\S]*?\n)?[ \t>]*\2[`~]*[ \t]*$|[^\n]+(?:\n(?![ \t>]*(?:`{3}|~{3}))[^\n]+)*/gm)) {
    out.push({ start: m.index, text: m[0] });
    if (!m[2] && m[0].includes("\n")) for (const l of m[0].matchAll(/[^\n]+/g)) out.push({ start: m.index + l.index, text: l[0], part: true });
  }
  return out;
}

const shared = (a: string, b: string): number => {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
  return n;
};

/** Finds where a change belongs in the source as it is now. */
export function place(item: Item, source: string): Placed {
  if (source.slice(item.start, item.start + item.length) === item.old && source.slice(0, item.start).endsWith(item.before.slice(-24))) return { ...item, state: "here" };
  const added = item.kind === "insert" || item.kind === "edit" ? flat(item.new ?? "") : "";
  if (added && flat(source).includes(added) && (item.kind === "insert" || !source.includes(item.old))) return { ...item, state: "done" };
  // The same words elsewhere: where the text before them is most like it was, and then the nearest.
  let best = -1, score = -1;
  if (item.old) {
    for (let i = source.indexOf(item.old); i >= 0; i = source.indexOf(item.old, i + 1)) {
      const s = shared(source.slice(Math.max(0, i - 120), i), item.before) - Math.abs(i - item.start) / 1e6;
      if (s > score) (best = i), (score = s);
    }
  }
  if (best >= 0) return { ...item, start: best, before: source.slice(Math.max(0, best - 120), best), state: "here" };
  // To be removed and gone is done, unless it only reads a little differently now.
  let like = item.kind === "delete" ? 0.7 : 0.5, found: { start: number; text: string } | undefined;
  for (const b of blocks(source)) {
    if (b.part && item.old.includes("\n")) continue;
    const l = Math.max(likeness(item.old, b.text), added ? likeness(added, b.text) : 0);
    if (l > like) (like = l), (found = b);
  }
  if (!found) return { ...item, state: item.kind === "delete" ? "done" : "lost" };
  // Marks at the start of the line belong to the list or quote, not to the words.
  const lead = /^[ \t]*(?:>[ \t]?)*(?:[-*+][ \t]+|\d+[.)][ \t]+)?/.exec(found.text)![0].length;
  const skip = /^(?:[ \t]|>|[-*+][ \t]|\d+[.)])/.test(item.old) ? 0 : lead;
  const now = found.text.slice(skip);
  return { ...item, start: found.start + skip, length: now.length, before: source.slice(Math.max(0, found.start + skip - 120), found.start + skip), state: "changed", now };
}

// ---- Lines

export const lineOf = (source: string, at: number): number => {
  let n = 1;
  for (let i = source.indexOf("\n"); i >= 0 && i < at; i = source.indexOf("\n", i + 1)) n++;
  return n;
};
export const linesOf = (source: string, p: Pick<Item, "start" | "length">): [number, number] => [lineOf(source, p.start), lineOf(source, Math.max(p.start, p.start + p.length - 1))];

const lineStart = (s: string, i: number): number => s.lastIndexOf("\n", i - 1) + 1;
const lineEnd = (s: string, i: number): number => {
  const n = s.indexOf("\n", i);
  return n < 0 ? s.length : n;
};

const ITEM = /^([ \t]*(?:>[ \t]?)*[ \t]*)([-*+]|\d+[.)])([ \t]+)/;

/** Where a list item ends: with all that is indented under it. */
function itemEnd(s: string, start: number, end: number): number {
  const m = ITEM.exec(s.slice(lineStart(s, start)));
  let to = lineEnd(s, end);
  if (!m) return to;
  const deep = m[1].length + 1;
  for (;;) {
    const next = /^\n(?:[ \t]*\n)?([ \t]*)[^\s]/.exec(s.slice(to));
    if (!next || next[1].length < deep) return to;
    to = lineEnd(s, to + next[0].length - 1);
  }
}

export interface Cut { start: number; end: number; put: string }

/** What a change does to the source, or nothing for a comment. */
export function cut(item: Item, s: string): Cut | null {
  const end = item.start + item.length;
  if (item.kind === "edit") return { start: item.start, end, put: item.new ?? "" };
  if (item.kind === "delete") {
    const from = lineStart(s, item.start);
    const to = item.tag === "li" ? itemEnd(s, item.start, end) : lineEnd(s, end);
    // With the blank line after it, or before it at the end of the file.
    const gap = item.tag === "li" ? /^\n/.exec(s.slice(to)) : /^\n(?:[ \t>]*\n)?/.exec(s.slice(to));
    return { start: from, end: to + (gap?.[0].length ?? 0), put: "" };
  }
  if (item.kind !== "insert" || !item.new?.trim()) return null;
  const text = item.new.replace(/\s+$/, "").replace(/^\n+/, "");
  const lead = item.lead ?? "";
  const led = (t: string, by: string): string => t.split("\n").map((l) => (by + l).replace(/[ \t]+$/, (b) => (l ? b : ""))).join("\n");
  if (item.side === "before") {
    const at = lineStart(s, item.start);
    return { start: at, end: at, put: `${led(text, lead)}\n${lead.trimEnd()}\n` };
  }
  if (item.side === "item") {
    const m = ITEM.exec(s.slice(lineStart(s, item.start)));
    const at = itemEnd(s, item.start, end);
    const mark = m ? m[2].replace(/\d+/, (n) => String(+n + 1)) : "-";
    const [head, ...rest] = text.replace(/^(?:[-*+]|\d+[.)])[ \t]+/, "").split("\n");
    const under = `${m?.[1] ?? ""}${" ".repeat(mark.length + (m?.[3].length ?? 1))}`;
    return { start: at, end: at, put: `\n${m?.[1] ?? ""}${mark}${m?.[3] ?? " "}${[head, ...rest.map((l) => (l ? under + l : l))].join("\n")}` };
  }
  let at = item.tag === "li" ? itemEnd(s, item.start, end) : lineEnd(s, end);
  if (item.out) {
    // Past the rest of its table, list or quote, and the closing tags after that.
    for (let m; (m = /^\n[ \t]*[^\s<][^\n]*/.exec(s.slice(at)) ?? /^\s*<\/[A-Za-z][^>]*>[ \t]*/.exec(s.slice(at))); ) at += m[0].length;
  }
  return { start: at, end: at, put: `\n${lead.trimEnd()}\n${led(text, lead)}` };
}

/** What a note's changes do to its source, together. */
export function cuts(items: Item[], s: string): Cut[] {
  const gone = items.filter((i) => i.kind === "delete");
  const out: Cut[] = [];
  for (const i of items) {
    const over = i.kind === "insert" && i.side === "after" ? gone.find((d) => d.start === i.start) : undefined;
    const c = cut(i, s);
    if (!c || over) continue;
    // What was added after a block that is gone stands in its place.
    const heirs = i.kind === "delete" && i.tag !== "li" ? items.filter((o) => o.kind === "insert" && o.side === "after" && o.start === i.start && o.new?.trim()) : [];
    if (heirs.length) c.put = heirs.map((h) => `${h.new!.trim()}\n\n`).join("");
    out.push(c);
  }
  return out;
}

// ---- A unified diff

interface Hunk { from: number; old: string[]; now: string[] }

/** The runs of lines that change. Cuts that touch one line become one run. */
export function runs(source: string, cuts: Cut[]): Hunk[] {
  const inside = (c: Cut) => c.end > c.start && cuts.some((o) => o !== c && o.start <= c.start && o.end >= c.end && o.end - o.start > c.end - c.start);
  const list = cuts.filter((c) => !inside(c)).map((c, n) => ({ ...c, n })).sort((a, b) => a.start - b.start || a.end - b.end || a.n - b.n);
  const out: Hunk[] = [];
  for (let i = 0; i < list.length; ) {
    const from = lineStart(source, list[i].start);
    let to = lineEnd(source, Math.max(list[i].start, list[i].end)), k = i + 1;
    while (k < list.length && list[k].start <= to) to = Math.max(to, lineEnd(source, list[k++].end));
    let now = "", at = from;
    for (const c of list.slice(i, k)) {
      now += source.slice(at, Math.max(at, c.start)) + c.put;
      at = Math.max(at, c.end);
    }
    now += source.slice(at, to);
    const a = source.slice(from, to).split("\n"), b = now.split("\n");
    let line = lineOf(source, from) - 1;
    while (a.length && b.length && a[0] === b[0]) a.shift(), b.shift(), line++;
    while (a.length && b.length && a.at(-1) === b.at(-1)) a.pop(), b.pop();
    if (a.length || b.length) out.push({ from: line, old: a, now: b });
    i = k;
  }
  return out;
}

export function patched(source: string, cuts: Cut[]): string {
  const lines = source.split("\n");
  for (const r of runs(source, cuts).reverse()) lines.splice(r.from, r.old.length, ...r.now);
  return lines.join("\n");
}

/** A patch of one file, as `git apply` reads it. */
export function diff(file: string, source: string, cuts: Cut[]): string {
  const all = source.split("\n");
  const last = all.at(-1) === "" ? all.length - 1 : all.length;
  const NONE = "\\ No newline at end of file";
  const list = runs(source, cuts);
  if (!list.length) return "";
  const out = [`--- a/${file}`, `+++ b/${file}`];
  let shift = 0;
  for (let i = 0; i < list.length; ) {
    let k = i + 1;
    while (k < list.length && list[k].from - (list[k - 1].from + list[k - 1].old.length) <= 6) k++;
    const from = Math.max(0, list[i].from - 3), to = Math.min(last, list[k - 1].from + list[k - 1].old.length + 3);
    const body: string[] = [];
    let at = from, less = 0, more = 0;
    const put = (sign: string, l: string, end: boolean) => {
      body.push(sign + l);
      if (sign !== "+") less++;
      if (sign !== "-") more++;
      if (end && last === all.length) body.push(NONE);
    };
    for (const r of list.slice(i, k)) {
      while (at < r.from) put(" ", all[at], ++at === last);
      const ends = r.from + r.old.length === last;
      r.old.forEach((l, n) => put("-", l, ends && n === r.old.length - 1));
      r.now.forEach((l, n) => put("+", l, ends && n === r.now.length - 1));
      at = r.from + r.old.length;
    }
    while (at < to) put(" ", all[at], ++at === last);
    out.push(`@@ -${less ? from + 1 : from},${less} +${more ? from + shift + 1 : from + shift},${more} @@`, ...body);
    shift += more - less;
    i = k;
  }
  return out.join("\n");
}

// ---- What changed, word by word

export type Part = [kind: "same" | "gone" | "new", text: string];

export function compare(old: string, now: string): Part[] {
  const split = (s: string): string[] => s.match(/\s+|\\[a-zA-Z]+|[\p{L}\p{N}_]+(?:['’][\p{L}]+)?|[^\s\p{L}\p{N}_]/gu) ?? [];
  const [a, b] = [split(old), split(now)];
  const raw: Part[] = steps(a.length, b.length, (i, j) => a[i] === b[j]).map(([kind, x, y]) => (kind === "keep" ? ["same", a.slice(x, y).join("")] : kind === "cut" ? ["gone", a.slice(x, y).join("")] : ["new", b.slice(x, y).join("")]));
  // A lone blank or comma between two changes belongs to them: "one two" for "three four" is one change.
  const out: Part[] = [];
  let gone = "", put = "";
  const flush = () => {
    if (gone) out.push(["gone", gone]);
    if (put) out.push(["new", put]);
    gone = put = "";
  };
  raw.forEach(([kind, text], i) => {
    if (kind === "gone") gone += text;
    else if (kind === "new") put += text;
    else if ((gone || put) && i < raw.length - 1 && /^[\s,;'"-]{1,2}$/.test(text)) (gone += text), (put += text);
    else flush(), out.push(["same", text]);
  });
  flush();
  return out;
}
