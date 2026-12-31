// Ties what a reader sees in a block to the Markdown it was made from, sign by
// sign, so that a change typed on the page becomes a change to the source.
// Nothing here touches the page: page.ts hands over what it read there.

/** What stands in a block, in order: words, a link, or a thing that can only be kept or removed whole. */
export type Piece<E = unknown> =
  | { text: string; in: E; code?: boolean }
  | { link: Piece<E>[]; el: E }
  | { atom: "math" | "image" | "break" | "other"; tex?: string; el: E };

/** One visible sign, and the part of the source that shows it. */
export interface Unit<E = unknown> {
  ch: string;
  start: number;
  end: number;
  /** The innermost element it is written in. */
  in: E;
  /** The element, when it stands for a formula, a picture or a link named by its target. */
  atom?: E;
}
export interface Aligned<E = unknown> {
  units: Unit<E>[];
  /** Markup between the signs: `**`, `[[note|`, `]]`, a tag. */
  marks: { start: number; end: number }[];
}

const ATOM = 0xe000;
export const isAtom = (ch: string): boolean => ch >= "\ue000" && ch <= "\uf8ff";
const SPACE = /[\s\u00a0]/;
const TAG = /<\/?[A-Za-z][^\s<>/]*(?:\s+(?:"[^"]*"|'[^']*'|\{[^{}]*\}|[^"'<>{}])*)?\/?>/y;
const MARKUP = [
  /\{\/\*[\s\S]*?\*\/\}/y,
  TAG,
  /!?\[\[[^[\]|]*\|/y,
  /\]\]/y,
  /\]\((?:[^()\s]|\([^()\s]*\))*(?:\s+"[^"]*")?\)/y,
  /\]\[[^\]]*\]/y,
  /\[/y,
  /\*\*|\*|__|_|~~/y,
  /`+/y,
  /<(?=https?:|mailto:)/y,
];
const PREFIX = /(?:[ \t]*(?:>[ \t]?|\|[ \t]*|#{1,6}[ \t]+|\[![a-zA-Z]+\][+-]?[ \t]*|title:[ \t]*["']?))*[ \t]*/y;
const BARE = /\[\[[^[\]|]*\]\]/y;
const MATH = /(\$\$?)((?:\\[\s\S]|[^$\\])+?)\1/y;
const THING = {
  image: /!\[[^\]]*\]\([^)]*\)|!\[\[[^\]]*\]\]|<img\s[^>]*>/y,
  break: / {2,}\n[ \t]*|\\\n[ \t]*|<br\s*\/?>\n?/y,
  other: /\[\^[^\]]+\]|<[A-Z]\w*(?:\s[^<>]*)?\/>/y,
};
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", ndash: "–", mdash: "—", hellip: "…", times: "×", rarr: "→", larr: "←", le: "≤", ge: "≥", middot: "·" };
const ENTITY = /&(?:#(\d+)|#x([0-9a-fA-F]+)|([a-zA-Z]+));/y;

const at = (re: RegExp, s: string, i: number): RegExpExecArray | null => {
  re.lastIndex = i;
  return re.exec(s);
};
const bare = (tex: string): string => tex.replace(/\s+/g, "");

/** Null when the two can't be tied with certainty: that block is then edited as Markdown. */
export function align<E>(source: string, pieces: Piece<E>[]): Aligned<E> | null {
  const units: Unit<E>[] = [];
  const marks: Aligned["marks"] = [];
  let i = at(PREFIX, source, 0)![0].length;
  let atoms = 0;
  // Whether blanks in the source can lie here without showing.
  let loose = true;

  const skip = (): boolean => {
    for (const re of MARKUP) {
      const m = at(re, source, i);
      if (!m) continue;
      marks.push({ start: i, end: i + m[0].length });
      i += m[0].length;
      loose = m[0][0] === "`" || m[0][0] === "<";
      return true;
    }
    if (loose && /[ \t\n]/.test(source[i] ?? "")) {
      i++;
      return true;
    }
    return false;
  };
  const put = (ch: string, to: number, el: E, atom?: E) => {
    units.push({ ch, start: i, end: to, in: el, ...(atom ? { atom } : {}) });
    i = to;
    loose = false;
  };

  const char = (ch: string, el: E, code: boolean): boolean => {
    for (;;) {
      const s = source[i];
      if (SPACE.test(ch)) {
        if (s === undefined) return units.push({ ch: " ", start: i, end: i, in: el }), true;
        if (s === "\n") {
          // The next line starts after its indent and the marks of the quote it is in.
          const lead = at(/\n[ \t]*(?:>[ \t]?)*[ \t]*/y, source, i)!;
          return put(" ", i + lead[0].length, el), (loose = true), true;
        }
        if (SPACE.test(s)) return put(" ", i + 1, el), true;
        const hard = s === "&" && at(/&(?:nbsp|#160|ensp|emsp|thinsp);/y, source, i);
        if (hard) return put(" ", i + hard[0].length, el), true;
        // A blank the page adds of its own, as at the end of a cell.
        if (!units.length || (loose && units.at(-1)!.ch === " ")) return units.push({ ch: " ", start: i, end: i, in: el }), true;
      } else if (s === ch) {
        return put(ch, i + 1, el), true;
      } else if (!code && s === "\\" && source[i + 1] === ch) {
        return put(ch, i + 2, el), true;
      } else if (code && s === "\\" && source[i + 1] === "|" && ch === "|") {
        return put(ch, i + 2, el), true;
      } else if (!code && s === "&") {
        const m = at(ENTITY, source, i);
        const is = m && (m[1] ? String.fromCodePoint(+m[1]) : m[2] ? String.fromCodePoint(parseInt(m[2], 16)) : NAMED[m[3]]);
        if (m && is === ch) return put(ch, i + m[0].length, el), true;
      }
      if (s === undefined || !skip()) return false;
    }
  };

  const walk = (list: Piece<E>[]): boolean => {
    for (const p of list) {
      if ("text" in p) {
        for (const ch of p.text) if (!char(ch, p.in, !!p.code)) return false;
        continue;
      }
      if ("link" in p) {
        const from = i, n = marks.length;
        let m: RegExpExecArray | null;
        while (!(m = at(BARE, source, i)) && source[i] !== "[" && skip());
        if (m) {
          put(String.fromCharCode(ATOM + atoms++), i + m[0].length, p.el, p.el);
          continue;
        }
        i = from;
        marks.length = n;
        if (!walk(p.link)) return false;
        continue;
      }
      const re = p.atom === "math" ? MATH : THING[p.atom];
      let m: RegExpExecArray | null;
      while (!(m = at(re, source, i))) if (!skip()) return false;
      if (p.atom === "math" && bare(m[2]) !== bare(p.tex ?? "")) return false;
      put(String.fromCharCode(ATOM + atoms++), i + m[0].length, p.el, p.el);
    }
    return true;
  };
  if (!walk(pieces)) return null;
  // Whatever is left of the source must be markup too.
  while (i < source.length) {
    if (/^[\s|"']*$/.test(source.slice(i))) break;
    if (!skip() && !(/\s/.test(source[i]) && ++i)) return null;
  }
  return { units, marks };
}

// ---- From the block as it reads now back to its source

export interface Seen<E = unknown> {
  ch: string;
  in: E;
  atom?: E;
}

/** What is there now, in the same signs: a formula keeps the one it had. */
export function seen<E>(pieces: Piece<E>[], before: Unit<E>[]): Seen<E>[] {
  const known = new Map<E, string>(before.flatMap((u) => (u.atom !== undefined ? [[u.atom, u.ch] as const] : [])));
  const out: Seen<E>[] = [];
  const walk = (list: Piece<E>[]) => {
    for (const p of list) {
      if ("text" in p) for (const ch of p.text) out.push({ ch: ch === "\n" ? ch : SPACE.test(ch) ? " " : ch, in: p.in });
      else if (known.has(p.el)) out.push({ ch: known.get(p.el)!, in: p.el, atom: p.el });
      else if ("link" in p) walk(p.link);
    }
  };
  walk(pieces);
  return out;
}

type Step = [kind: "keep" | "cut" | "add", from: number, to: number];
/** The shortest way from a to b, by longest common run of the parts that differ. */
export function steps(n: number, m: number, same: (i: number, j: number) => boolean): Step[] {
  let head = 0, tail = 0;
  while (head < n && head < m && same(head, head)) head++;
  while (tail < n - head && tail < m - head && same(n - 1 - tail, m - 1 - tail)) tail++;
  const out: Step[] = [];
  const push = (kind: Step[0], from: number, to: number) => {
    if (from === to) return;
    const last = out.at(-1);
    if (last && last[0] === kind) last[2] = to;
    else out.push([kind, from, to]);
  };
  push("keep", 0, head);
  const [a, b] = [n - head - tail, m - head - tail];
  if (a * b > 4e6) {
    push("cut", head, head + a);
    push("add", head, head + b);
  } else if (a || b) {
    const w = b + 1;
    const len = new Uint16Array((a + 1) * w);
    for (let i = a - 1; i >= 0; i--)
      for (let j = b - 1; j >= 0; j--) len[i * w + j] = same(head + i, head + j) ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
    let i = 0, j = 0;
    while (i < a || j < b) {
      if (i < a && j < b && same(head + i, head + j)) push("keep", head + i, head + ++i), j++;
      else if (i < a && (j === b || len[(i + 1) * w + j] >= len[i * w + j + 1])) push("cut", head + i, head + ++i);
      else push("add", head + j, head + ++j);
    }
  }
  push("keep", n - tail, n);
  return out;
}

/** Stands where words were cut, until what held only those words is gone too. */
const GONE = "\0";
/** Stands around what was typed, so that a mark in it is never taken for the end of one that was there. */
const TYPED = "\x01";
const HOLLOW = [/\*\*\0+\*\*/g, /__\0+__/g, /~~\0+~~/g, /\*\0+\*/g, /_\0+_/g, /(`+)\0+\1/g, /!?\[\[[^[\]|]*\|\0+\]\]/g, /\[\0+\]\((?:[^()\s]|\([^()\s]*\))*(?:\s+"[^"]*")?\)/g, /<([A-Za-z]\w*)(?:\s(?:"[^"]*"|[^"<>])*)?>\0+<\/\1>/g];

export interface Place<E = unknown> {
  /** How far out an element is from the block: 0 for the block itself. */
  depth: (el: E) => number;
  code: (el: E) => boolean;
  /** What each further line starts with: "> " in a quote, two blanks in a list. */
  lead?: string;
  mdx?: boolean;
  cell?: boolean;
}

/** The source of the block after what was typed in it. */
export function rewrite<E>(source: string, { units, marks }: Aligned<E>, now: Seen<E>[], place: Place<E>): string {
  const same = (i: number, j: number) => units[i].ch === now[j].ch && units[i].in === now[j].in;
  const cuts: { start: number; end: number; put: string }[] = [];
  const lead = place.lead ?? "";
  const typed = (list: Seen<E>[]): string => {
    let out = "";
    for (const { ch, in: el } of list) {
      if (isAtom(ch)) {
        const u = units.find((x) => x.ch === ch);
        if (u) out += source.slice(u.start, u.end);
      } else if (ch === "\n") out += `\n${lead}`;
      else if (place.code(el)) out += ch === "`" ? "" : place.cell && ch === "|" ? "\\|" : ch;
      else if ((place.mdx && /[<{}]/.test(ch)) || (place.cell && ch === "|")) out += `\\${ch}`;
      else out += ch;
    }
    // Inside a formula the braces are TeX's, and between backticks they are code.
    if (place.mdx) out = out.replace(/\$[^$\n]+\$|`[^`\n]+`/g, (m) => m.replace(/\\([<{}])/g, "$1"));
    return lead ? out.replace(/[ \t]+\n/g, "\n") : out;
  };
  /** Where words written in `el` go that come before sign k. */
  const spot = (k: number, el: E): number => {
    const prev = units[k - 1], next = units[k];
    if (prev && prev.in === el && !prev.atom) return prev.end;
    if (next && next.in === el && !next.atom && !prev) return next.start;
    const between = marks.filter((m) => m.start >= (prev?.end ?? 0) && m.end <= (next?.start ?? source.length));
    if (!prev) return next ? (next.in === el || !between.length ? next.start : between[0].start) : source.length;
    // Leaves as many elements as lie between the last sign and the new one.
    const out = Math.max(0, place.depth(prev.in) - (prev.atom ? 1 : 0) - place.depth(el));
    if (out > 0) return between[Math.min(out, between.length) - 1]?.end ?? prev.end;
    if (next && next.in === el && !next.atom) return next.start;
    return prev.end;
  };
  let k = 0;
  // From the last sign kept: where words went in place of others, the first of those written like them says where.
  let low = -1;
  for (const [kind, from, to] of steps(units.length, now.length, same)) {
    if (kind === "keep") {
      k = to;
      low = k - 1;
    }
    else if (kind === "cut") {
      for (let u = from; u < to; u++) cuts.push({ start: units[u].start, end: units[u].end, put: GONE });
      k = to;
    } else {
      // A run typed partly inside a link and partly after it goes to both places.
      let j = from;
      while (j < to) {
        let e = j;
        while (e < to && now[e].in === now[j].in) e++;
        const el = now[j].in;
        let q = Math.max(0, low);
        while (q < k && (units[q].in !== el || units[q].atom)) q++;
        if (q < k) low = q;
        const p = q < k ? units[q].end : spot(k, el);
        cuts.push({ start: p, end: p, put: TYPED + typed(now.slice(j, e)) + TYPED });
        j = e;
      }
    }
  }
  let out = "", i = 0;
  // Words put where others were cut stand in their place: what was put first comes first.
  const order = cuts.map((c, n) => ({ ...c, n })).sort((a, b) => a.start - b.start || a.end - a.start - (b.end - b.start) || a.n - b.n);
  for (const c of order) {
    if (c.start > i) out += source.slice(i, c.start);
    out += c.put;
    i = Math.max(i, c.end);
  }
  out += source.slice(i);
  // A link or bold with nothing left in it goes too.
  for (let old = ""; old !== out; ) {
    old = out;
    for (const re of HOLLOW) out = out.replace(re, GONE);
  }
  // Cut from the front, the rest starts without the blank that stood behind it.
  const front = at(PREFIX, source, 0)![0].length;
  if (out[front] === GONE) out = out.slice(0, front) + out.slice(front).replace(/^[\0 \t]+/, "");
  return out.replaceAll(GONE, "").replaceAll(TYPED, "");
}
