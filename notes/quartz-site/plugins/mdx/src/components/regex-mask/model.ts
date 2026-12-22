// Token masks from a regular expression, as constrained decoding computes
// them. The regex is parsed, compiled to an NFA by Thompson's construction,
// turned into a DFA by subset construction over the alphabet's atoms (the
// maximal character ranges no class splits), pruned of states that cannot
// reach acceptance, and minimized by partition refinement. A token is
// allowed in a state when walking its characters from that state never
// leaves the live automaton.
//
// Supported syntax: literals, ., [...] and [^...] with ranges, \d \w \s and
// their negations (ASCII, as Python's re.ASCII), escapes \n \t \r \f \v
// \xhh \uhhhh and escaped punctuation, groups (...) and (?:...),
// alternation, and the quantifiers * + ? {n} {n,} {n,m} (lazy forms match
// the same language). The whole output must match: a leading ^ and a
// trailing $ are accepted and ignored.

export const MAX_CP = 0x10ffff;
export type Range = [number, number];
/** A set of code points as sorted, disjoint, non-adjacent inclusive ranges. */
export type CharSet = Range[];

export function normalize(rs: Range[]): CharSet {
  const s = rs.filter(([a, b]) => a <= b).sort((x, y) => x[0] - y[0]);
  const out: CharSet = [];
  for (const [a, b] of s) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

export function complement(s: CharSet): CharSet {
  const out: CharSet = [];
  let next = 0;
  for (const [a, b] of s) {
    if (a > next) out.push([next, a - 1]);
    next = b + 1;
  }
  if (next <= MAX_CP) out.push([next, MAX_CP]);
  return out;
}

const cp = (c: string): number => c.codePointAt(0)!;
const DIGIT: CharSet = [[48, 57]];
const WORD: CharSet = normalize([[48, 57], [65, 90], [95, 95], [97, 122]]);
const SPACE: CharSet = normalize([[9, 13], [32, 32]]);
const ANY_BUT_NEWLINE: CharSet = complement([[10, 10]]);

// ---- Parsing.

export type Node =
  | { t: "set"; set: CharSet }
  | { t: "eps" }
  | { t: "cat"; parts: Node[] }
  | { t: "alt"; parts: Node[] }
  | { t: "star"; body: Node }
  | { t: "opt"; body: Node }
  | { t: "plus"; body: Node };

export class RegexError extends Error {}

const MAX_COPIES = 64;

export function parse(src: string): Node {
  let s = src;
  if (s.startsWith("^")) s = s.slice(1);
  if (s.endsWith("$") && !s.endsWith("\\$")) s = s.slice(0, -1);
  const chars = [...s];
  let i = 0;
  const fail = (why: string): never => {
    throw new RegexError(`${why} at position ${i + 1}`);
  };
  const peek = () => chars[i];
  const eat = () => chars[i++];

  const escape = (inClass: boolean): CharSet => {
    const c = eat();
    if (c === undefined) return fail("a trailing backslash");
    switch (c) {
      case "d": return DIGIT;
      case "D": return complement(DIGIT);
      case "w": return WORD;
      case "W": return complement(WORD);
      case "s": return SPACE;
      case "S": return complement(SPACE);
      case "n": return [[10, 10]];
      case "t": return [[9, 9]];
      case "r": return [[13, 13]];
      case "f": return [[12, 12]];
      case "b":
        if (inClass) return [[8, 8]];
        return fail("the escape \\b is not supported");
      case "v": return [[11, 11]];
      case "x":
      case "u": {
        const n = c === "x" ? 2 : 4;
        const hex = chars.slice(i, i + n).join("");
        if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length !== n) fail(`\\${c} needs ${n} hex digits`);
        i += n;
        const v = parseInt(hex, 16);
        return [[v, v]];
      }
      default:
        if (/[A-Za-z0-9]/.test(c) && !(inClass && c === "b")) fail(`the escape \\${c} is not supported`);
        return [[cp(c), cp(c)]];
    }
  };

  const klass = (): CharSet => {
    // After '['.
    let negate = false;
    if (peek() === "^") {
      negate = true;
      i++;
    }
    const rs: Range[] = [];
    let first = true;
    while (true) {
      const c = peek();
      if (c === undefined) fail("an unclosed [");
      if (c === "]" && !first) {
        i++;
        break;
      }
      first = false;
      let lo: CharSet;
      if (c === "\\") {
        i++;
        lo = escape(true);
      } else {
        i++;
        lo = [[cp(c), cp(c)]];
      }
      if (peek() === "-" && chars[i + 1] !== undefined && chars[i + 1] !== "]" && lo.length === 1 && lo[0][0] === lo[0][1]) {
        i++;
        let hi: CharSet;
        const d = eat();
        if (d === "\\") hi = escape(true);
        else hi = [[cp(d), cp(d)]];
        if (hi.length !== 1 || hi[0][0] !== hi[0][1]) fail("a range must end in a single character");
        if (hi[0][0] < lo[0][0]) fail("a range out of order");
        rs.push([lo[0][0], hi[0][0]]);
      } else rs.push(...lo);
    }
    const set = normalize(rs);
    return negate ? complement(set) : set;
  };

  const atom = (): Node => {
    const c = eat();
    if (c === "(") {
      if (peek() === "?") {
        if (chars[i + 1] !== ":") fail("only (?: groups are supported");
        i += 2;
      }
      const inner = alt();
      if (eat() !== ")") fail("an unclosed (");
      return inner;
    }
    if (c === "[") return { t: "set", set: klass() };
    if (c === ".") return { t: "set", set: ANY_BUT_NEWLINE };
    if (c === "\\") return { t: "set", set: escape(false) };
    if (c === "^" || c === "$") return fail(`an anchor ${c} inside the pattern is not supported`);
    if (c === "*" || c === "+" || c === "?" || c === "{") return fail(`nothing to repeat before ${c}`);
    if (c === ")") return fail("an unmatched )");
    return { t: "set", set: [[cp(c), cp(c)]] };
  };

  const repeat = (body: Node, min: number, max: number | null): Node => {
    if ((max ?? min) > MAX_COPIES || min > MAX_COPIES) fail(`a repetition over ${MAX_COPIES}`);
    const parts: Node[] = [];
    for (let k = 0; k < min; k++) parts.push(body);
    if (max === null) parts.push({ t: "star", body });
    else for (let k = min; k < max; k++) parts.push({ t: "opt", body });
    return parts.length ? { t: "cat", parts } : { t: "eps" };
  };

  const piece = (): Node => {
    let node = atom();
    while (true) {
      const c = peek();
      if (c === "*") node = { t: "star", body: node };
      else if (c === "+") node = { t: "plus", body: node };
      else if (c === "?") node = { t: "opt", body: node };
      else if (c === "{") {
        const m = /^\{(\d+)(,(\d*))?\}/.exec(chars.slice(i).join(""));
        if (!m) return node; // a literal {, as in Python
        i += m[0].length;
        const min = Number(m[1]);
        const max = m[2] === undefined ? min : m[3] === "" ? null : Number(m[3]);
        if (max !== null && max < min) fail("a repetition {m,n} with n < m");
        node = repeat(node, min, max);
        if (peek() === "?") i++;
        continue;
      } else return node;
      i++;
      if (peek() === "?") i++; // lazy: same language
    }
  };

  const seq = (): Node => {
    const parts: Node[] = [];
    while (i < chars.length && peek() !== "|" && peek() !== ")") parts.push(piece());
    return parts.length === 0 ? { t: "eps" } : parts.length === 1 ? parts[0] : { t: "cat", parts };
  };

  const alt = (): Node => {
    const parts = [seq()];
    while (peek() === "|") {
      i++;
      parts.push(seq());
    }
    return parts.length === 1 ? parts[0] : { t: "alt", parts };
  };

  const tree = alt();
  if (i < chars.length) fail("an unmatched )");
  return tree;
}

// ---- Thompson's construction.

interface Nfa {
  eps: number[][];
  edges: { set: CharSet; to: number }[][];
  start: number;
  accept: number;
}

function thompson(tree: Node): Nfa {
  const eps: number[][] = [];
  const edges: { set: CharSet; to: number }[][] = [];
  const state = () => {
    eps.push([]);
    edges.push([]);
    return eps.length - 1;
  };
  const build = (n: Node): [number, number] => {
    const a = state();
    const b = state();
    switch (n.t) {
      case "eps":
        eps[a].push(b);
        break;
      case "set":
        if (n.set.length) edges[a].push({ set: n.set, to: b });
        break;
      case "cat": {
        let cur = a;
        for (const p of n.parts) {
          const [s, e] = build(p);
          eps[cur].push(s);
          cur = e;
        }
        eps[cur].push(b);
        break;
      }
      case "alt":
        for (const p of n.parts) {
          const [s, e] = build(p);
          eps[a].push(s);
          eps[e].push(b);
        }
        break;
      case "star":
      case "plus":
      case "opt": {
        const [s, e] = build(n.body);
        eps[a].push(s);
        eps[e].push(b);
        if (n.t !== "plus") eps[a].push(b);
        if (n.t !== "opt") eps[e].push(s);
        break;
      }
    }
    if (eps.length > 20000) throw new RegexError("the pattern is too large");
    return [a, b];
  };
  const [start, accept] = build(tree);
  return { eps, edges, start, accept };
}

// ---- Subset construction, pruning and minimization.

export interface Dfa {
  /** Atom k covers code points [bounds[k], bounds[k + 1] - 1]. */
  bounds: number[];
  /** trans[state][atom]: the next state, or -1 for the dead state. */
  trans: Int32Array[];
  accepting: boolean[];
  start: number;
  /** States of the subset construction before pruning and minimization, dead state excluded. */
  subsetStates: number;
}

export const MAX_STATES = 400;

export function compile(src: string): Dfa {
  const nfa = thompson(parse(src));
  // Atoms: cut the code-point line at every range boundary.
  const cuts = new Set<number>([0, MAX_CP + 1]);
  for (const es of nfa.edges) for (const e of es) for (const [a, b] of e.set) cuts.add(a).add(b + 1);
  const bounds = [...cuts].sort((x, y) => x - y);
  const atoms = bounds.length - 1;
  const atomsOf = (set: CharSet): number[] => {
    const out: number[] = [];
    for (const [a, b] of set) {
      let k = lowerBound(bounds, a);
      while (k < atoms && bounds[k] <= b) out.push(k++);
    }
    return out;
  };
  const edgeAtoms = nfa.edges.map((es) => es.map((e) => ({ atoms: atomsOf(e.set), to: e.to })));
  const closure = (seed: number[]): number[] => {
    const seen = new Set(seed);
    const stack = [...seed];
    while (stack.length) {
      const s = stack.pop()!;
      for (const t of nfa.eps[s]) if (!seen.has(t)) {
        seen.add(t);
        stack.push(t);
      }
    }
    return [...seen].sort((x, y) => x - y);
  };
  const ids = new Map<string, number>();
  const sets: number[][] = [];
  const raw: number[][] = [];
  const add = (set: number[]): number => {
    const key = set.join(",");
    let id = ids.get(key);
    if (id === undefined) {
      id = sets.length;
      ids.set(key, id);
      sets.push(set);
      if (sets.length > MAX_STATES) throw new RegexError(`the automaton has more than ${MAX_STATES} states`);
    }
    return id;
  };
  add(closure([nfa.start]));
  for (let d = 0; d < sets.length; d++) {
    const row = new Array<number>(atoms).fill(-1);
    const moves: number[][] = Array.from({ length: atoms }, () => []);
    for (const s of sets[d]) for (const e of edgeAtoms[s]) for (const k of e.atoms) moves[k].push(e.to);
    for (let k = 0; k < atoms; k++) if (moves[k].length) row[k] = add(closure(moves[k]));
    raw.push(row);
  }
  const acc = sets.map((s) => s.includes(nfa.accept));
  // Live states reach acceptance.
  const n = sets.length;
  const live = acc.slice();
  for (let changed = true; changed; ) {
    changed = false;
    for (let s = 0; s < n; s++) if (!live[s] && raw[s].some((t) => t >= 0 && live[t])) {
      live[s] = changed = true;
    }
  }
  if (!live[0]) return { bounds, trans: [], accepting: [], start: -1, subsetStates: n };
  // Moore refinement over live states; the dead state is block -1.
  let block = new Array<number>(n).fill(-1);
  for (let s = 0; s < n; s++) if (live[s]) block[s] = acc[s] ? 1 : 0;
  let count = new Set(block.filter((b) => b >= 0)).size;
  while (true) {
    const sig = new Map<string, number>();
    const next = new Array<number>(n).fill(-1);
    for (let s = 0; s < n; s++) {
      if (!live[s]) continue;
      const key = `${block[s]}|${raw[s].map((t) => (t >= 0 && live[t] ? block[t] : -1)).join(",")}`;
      let b = sig.get(key);
      if (b === undefined) {
        b = sig.size;
        sig.set(key, b);
      }
      next[s] = b;
    }
    block = next;
    if (sig.size === count) break;
    count = sig.size;
  }
  // Renumber blocks in breadth-first order from the start, trying atoms in code-point order.
  const order = new Map<number, number>([[block[0], 0]]);
  const rep = new Map<number, number>();
  for (let s = 0; s < n; s++) if (live[s] && !rep.has(block[s])) rep.set(block[s], s);
  const queue = [block[0]];
  while (queue.length) {
    const b = queue.shift()!;
    for (const t of raw[rep.get(b)!]) {
      if (t < 0 || !live[t]) continue;
      if (!order.has(block[t])) {
        order.set(block[t], order.size);
        queue.push(block[t]);
      }
    }
  }
  const m = order.size;
  const trans = Array.from({ length: m }, () => new Int32Array(atoms).fill(-1));
  const accepting = new Array<boolean>(m).fill(false);
  for (const [b, id] of order) {
    const s = rep.get(b)!;
    accepting[id] = acc[s];
    raw[s].forEach((t, k) => {
      if (t >= 0 && live[t]) trans[id][k] = order.get(block[t])!;
    });
  }
  return { bounds, trans, accepting, start: 0, subsetStates: n };
}

function lowerBound(a: number[], v: number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid] <= v) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

export const atomOf = (dfa: Dfa, c: number): number => lowerBound(dfa.bounds, c);

/** Walks text from a state. Returns the end state, or -1 and how many characters were consumed before dying. */
export function walk(dfa: Dfa, from: number, text: string): { state: number; consumed: number; path: number[] } {
  let s = from;
  let consumed = 0;
  const path = [s];
  for (const ch of text) {
    if (s < 0) break;
    s = dfa.trans[s][atomOf(dfa, ch.codePointAt(0)!)];
    if (s < 0) break;
    consumed++;
    path.push(s);
  }
  return { state: s, consumed, path };
}

export const fullMatch = (dfa: Dfa, text: string): boolean => {
  if (dfa.start < 0) return false;
  const w = walk(dfa, dfa.start, text);
  return w.state >= 0 && dfa.accepting[w.state];
};

// ---- Masks over a vocabulary.

export interface TokenInfo {
  id: number;
  /** End state. */
  to: number;
  /** Changes of state along the walk (a self-loop is not a change). */
  changes: number;
  /** Passes through an accepting state before its last character. */
  acceptsInside: boolean;
}

export interface Mask {
  state: number;
  allowed: TokenInfo[];
  dead: number;
  /** Tokens the automaton cannot consume at all: byte fragments (null) and empty strings. */
  skipped: number;
  /** Allowed tokens that change state more than once: they span several grammar transitions. */
  multi: number;
  acceptsInside: number;
}

export function mask(dfa: Dfa, state: number, vocab: (string | null)[]): Mask {
  const allowed: TokenInfo[] = [];
  let dead = 0;
  let skipped = 0;
  let multi = 0;
  let acceptsInside = 0;
  for (let id = 0; id < vocab.length; id++) {
    const tok = vocab[id];
    if (!tok) {
      skipped++;
      continue;
    }
    if (state < 0) {
      dead++;
      continue;
    }
    let s = state;
    let changes = 0;
    let inside = false;
    let first = true;
    for (const ch of tok) {
      if (!first && dfa.accepting[s]) inside = true;
      first = false;
      const t = dfa.trans[s][atomOf(dfa, ch.codePointAt(0)!)];
      if (t < 0) {
        s = -1;
        break;
      }
      if (t !== s) changes++;
      s = t;
    }
    if (s < 0) {
      dead++;
      continue;
    }
    allowed.push({ id, to: s, changes, acceptsInside: inside });
    if (changes > 1) multi++;
    if (inside) acceptsInside++;
  }
  return { state, allowed, dead, skipped, multi, acceptsInside };
}

// ---- Describing transitions.

/** For each pair of states joined by some character, the set of characters. */
export function edgeSets(dfa: Dfa): { from: number; to: number; set: CharSet }[] {
  const out: { from: number; to: number; set: CharSet }[] = [];
  dfa.trans.forEach((row, from) => {
    const by = new Map<number, Range[]>();
    row.forEach((to, k) => {
      if (to < 0) return;
      const r: Range = [dfa.bounds[k], dfa.bounds[k + 1] - 1];
      by.set(to, [...(by.get(to) ?? []), r]);
    });
    for (const [to, rs] of by) out.push({ from, to, set: normalize(rs) });
  });
  return out;
}

const show = (c: number): string => {
  const special: Record<number, string> = { 9: "\\t", 10: "\\n", 13: "\\r", 32: "␣", 92: "\\\\", 93: "\\]", 45: "\\-", 94: "\\^" };
  if (special[c]) return special[c];
  if (c < 32 || (c >= 127 && c < 160)) return `\\x${c.toString(16).padStart(2, "0")}`;
  if (c > 0xffff) return `\\u{${c.toString(16)}}`;
  return String.fromCodePoint(c);
};
const size = (s: CharSet): number => s.reduce((n, [a, b]) => n + b - a + 1, 0);

/** A short label for a set of characters, in regex class syntax. */
export function setLabel(s: CharSet): string {
  const body = (x: CharSet) => x.map(([a, b]) => (a === b ? show(a) : b === a + 1 ? show(a) + show(b) : `${show(a)}-${show(b)}`)).join("");
  if (size(s) === 1) {
    const c = s[0][0];
    return c === 32 ? "␣" : show(c).replace(/^\\([\]\-^])$/, "$1");
  }
  const comp = complement(s);
  if (size(comp) < size(s)) return comp.length === 0 ? "any" : comp.length === 1 && comp[0][0] === 10 && comp[0][1] === 10 ? "." : `[^${body(comp)}]`;
  return `[${body(s)}]`;
}
