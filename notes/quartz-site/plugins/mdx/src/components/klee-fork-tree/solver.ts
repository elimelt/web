// The fork tree's constraint solver. Symbolic values are expression trees
// over the inputs; a path condition is a list of atoms, each saying that one
// such expression is nonzero (true) or zero (false). The solver decides
// whether a path condition has a solution, picks one (the input closest to
// zero), and counts every solution exactly, over a bounded input range.
//
// It works in two stages, as small solvers do. Interval propagation: an atom
// that is linear in one input, with every other input fixed, gives that
// input's allowed values as a union of intervals in closed form (taking care
// that no intermediate value wraps around 32 bits). Enumeration: an atom that
// is not linear (x % 2, x * x, a wrapping sum) is checked value by value,
// within a work budget; past the budget the solver answers "unknown", as
// KLEE's solver does on a timeout.

import { apply, type BinOp } from "./lang";

export type Sym =
  | { k: "c"; v: number }
  | { k: "in"; i: number }
  | { k: "op"; op: BinOp; a: Sym; b: Sym }
  | { k: "neg"; a: Sym }
  | { k: "not"; a: Sym };

export const C = (v: number): Sym => ({ k: "c", v: v | 0 });
const isC = (s: Sym): s is { k: "c"; v: number } => s.k === "c";

const COMPARE = new Set(["==", "!=", "<", "<=", ">", ">="]);
export const isCompare = (s: Sym) => s.k === "op" && COMPARE.has(s.op);

/** Builds a node, folding constants and a few identities. Division by a constant zero is the caller's job to rule out. */
export function op(o: BinOp, a: Sym, b: Sym): Sym {
  if (isC(a) && isC(b)) {
    const v = apply(o, a.v, b.v);
    if (v !== null) return C(v);
  }
  if (o === "+" && isC(b) && b.v === 0) return a;
  if (o === "+" && isC(a) && a.v === 0) return b;
  if (o === "-" && isC(b) && b.v === 0) return a;
  if (o === "*" && ((isC(b) && b.v === 1) || (isC(a) && a.v === 1))) return isC(b) && b.v === 1 ? a : b;
  if (o === "*" && ((isC(b) && b.v === 0) || (isC(a) && a.v === 0))) return C(0);
  if (o === "/" && isC(b) && b.v === 1) return a;
  return { k: "op", op: o, a, b };
}

export const neg = (a: Sym): Sym => (isC(a) ? C(-a.v) : a.k === "neg" ? a.a : { k: "neg", a });
export const not = (a: Sym): Sym => (isC(a) ? C(a.v === 0 ? 1 : 0) : { k: "not", a });
/** The truth value of a as 0 or 1. */
export const truth = (a: Sym): Sym => (isCompare(a) || a.k === "not" || isC(a) ? (isC(a) ? C(a.v ? 1 : 0) : a) : op("!=", a, C(0)));

/** Evaluates under concrete inputs, with C int semantics; null if it divides by zero. */
export function evalSym(s: Sym, x: ArrayLike<number>): number | null {
  switch (s.k) {
    case "c":
      return s.v;
    case "in":
      return x[s.i];
    case "neg": {
      const v = evalSym(s.a, x);
      return v === null ? null : -v | 0;
    }
    case "not": {
      const v = evalSym(s.a, x);
      return v === null ? null : v === 0 ? 1 : 0;
    }
    case "op": {
      const a = evalSym(s.a, x);
      if (a === null) return null;
      const b = evalSym(s.b, x);
      if (b === null) return null;
      return apply(s.op, a, b);
    }
  }
}

export function inputsOf(s: Sym, out = new Set<number>()): Set<number> {
  if (s.k === "in") out.add(s.i);
  else if (s.k === "op") {
    inputsOf(s.a, out);
    inputsOf(s.b, out);
  } else if (s.k === "neg" || s.k === "not") inputsOf(s.a, out);
  return out;
}

export interface Atom {
  s: Sym;
  want: boolean;
}

/**
 * Whether the atom holds at a point; false where its value divides by zero.
 * This walks the expression tree on every call. A version that compiled each
 * atom to nested closures ran faster but gave nondeterministic answers under
 * Node 22, now and then accepting a value that fails the atom (the
 * brute-force test caught it); the tree walk has not done so in repeated runs.
 */
export const holds = (a: Atom, x: ArrayLike<number>): boolean => {
  const v = evalSym(a.s, x);
  return v !== null && (v !== 0) === a.want;
};

// ---- Unions of integer intervals, sorted and disjoint, ends inclusive.

export type Set1 = Array<[number, number]>;

export const size = (s: Set1): number => s.reduce((n, [lo, hi]) => n + hi - lo + 1, 0);

export function intersect(a: Set1, b: Set1): Set1 {
  const out: Set1 = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const lo = Math.max(a[i][0], b[j][0]);
    const hi = Math.min(a[i][1], b[j][1]);
    if (lo <= hi) out.push([lo, hi]);
    if (a[i][1] < b[j][1]) i++;
    else j++;
  }
  return out;
}

export function complement(a: Set1, lo: number, hi: number): Set1 {
  const out: Set1 = [];
  let at = lo;
  for (const [l, h] of a) {
    if (l > at) out.push([at, Math.min(l - 1, hi)]);
    at = Math.max(at, h + 1);
  }
  if (at <= hi) out.push([at, hi]);
  return out;
}

/** Values of a set in order of distance from zero, positive first on ties. */
export function* byDistance(s: Set1): Generator<number> {
  const pos: Set1 = [];
  const negs: Set1 = [];
  for (const [lo, hi] of s) {
    if (hi >= 0) pos.push([Math.max(lo, 0), hi]);
    if (lo < 0) negs.push([lo, Math.min(hi, -1)]);
  }
  negs.reverse();
  let pi = 0;
  let pv = pos.length ? pos[0][0] : Infinity;
  let ni = 0;
  let nv = negs.length ? negs[0][1] : -Infinity;
  while (pv !== Infinity || nv !== -Infinity) {
    if (pv <= -nv) {
      yield pv;
      if (++pv > pos[pi][1]) pv = ++pi < pos.length ? pos[pi][0] : Infinity;
    } else {
      yield nv;
      if (--nv < negs[ni][0]) nv = ++ni < negs.length ? negs[ni][1] : -Infinity;
    }
  }
}

// ---- Interval propagation for an atom linear in one input.

const I32_MIN = -2147483648;
const I32_MAX = 2147483647;

interface Affine {
  a: number;
  b: number;
}

/**
 * The expression as a*t + b, for input t over [lo, hi] with the other inputs
 * fixed; null if it is not linear in t or if any intermediate value could
 * leave the 32-bit range (where wrapping would break linearity), or if a
 * division by a fixed zero occurs ("zero").
 */
function affine(s: Sym, t: number, fixed: ArrayLike<number>, lo: number, hi: number): Affine | null | "zero" {
  const ok = (f: Affine): Affine | null => {
    const u = f.a * lo + f.b;
    const v = f.a * hi + f.b;
    return Math.min(u, v) >= I32_MIN && Math.max(u, v) <= I32_MAX ? f : null;
  };
  switch (s.k) {
    case "c":
      return { a: 0, b: s.v };
    case "in":
      return s.i === t ? ok({ a: 1, b: 0 }) : { a: 0, b: fixed[s.i] };
    case "neg": {
      const f = affine(s.a, t, fixed, lo, hi);
      if (f === null || f === "zero") return f;
      return ok({ a: -f.a, b: -f.b });
    }
    case "not": {
      const f = affine(s.a, t, fixed, lo, hi);
      if (f === null || f === "zero") return f;
      return f.a === 0 ? { a: 0, b: f.b === 0 ? 1 : 0 } : null;
    }
    case "op": {
      const f = affine(s.a, t, fixed, lo, hi);
      if (f === null || f === "zero") return f;
      const g = affine(s.b, t, fixed, lo, hi);
      if (g === null || g === "zero") return g;
      if (f.a === 0 && g.a === 0) {
        const v = apply(s.op, f.b, g.b);
        return v === null ? "zero" : { a: 0, b: v };
      }
      switch (s.op) {
        case "+":
          return ok({ a: f.a + g.a, b: f.b + g.b });
        case "-":
          return ok({ a: f.a - g.a, b: f.b - g.b });
        case "*":
          if (f.a === 0) return ok({ a: f.b * g.a, b: f.b * g.b });
          if (g.a === 0) return ok({ a: g.b * f.a, b: g.b * f.b });
          return null;
        default:
          return null;
      }
    }
  }
}

const fdiv = (p: number, q: number) => Math.floor(p / q);
const cdiv = (p: number, q: number) => Math.ceil(p / q);

/** Solutions in [lo, hi] of a*t + b (op) 0, for a != 0. */
function linear(o: string, a: number, b: number, lo: number, hi: number): Set1 {
  // Normalise to a > 0.
  if (a < 0) {
    a = -a;
    b = -b;
    o = { "<": ">", "<=": ">=", ">": "<", ">=": "<=", "==": "==", "!=": "!=" }[o]!;
  }
  const clip = (l: number, h: number): Set1 => {
    const L = Math.max(l, lo);
    const H = Math.min(h, hi);
    return L <= H ? [[L, H]] : [];
  };
  switch (o) {
    case "<": // a t < -b  <=>  t <= floor((-b - 1) / a)
      return clip(lo, fdiv(-b - 1, a));
    case "<=":
      return clip(lo, fdiv(-b, a));
    case ">":
      return clip(cdiv(-b + 1, a), hi);
    case ">=":
      return clip(cdiv(-b, a), hi);
    case "==":
      return -b % a === 0 ? clip(-b / a, -b / a) : [];
    default: {
      const eq = -b % a === 0 ? clip(-b / a, -b / a) : [];
      return complement(eq, lo, hi);
    }
  }
}

/**
 * The values of input t in [lo, hi] satisfying the atom, the other inputs
 * fixed, as intervals; null when the atom is not linear in t.
 */
export function propagate(atom: Atom, t: number, fixed: ArrayLike<number>, lo: number, hi: number): Set1 | null {
  let { s, want } = atom;
  while (s.k === "not") {
    s = s.a;
    want = !want;
  }
  let o: string;
  let f: Affine | null | "zero";
  if (s.k === "op" && COMPARE.has(s.op)) {
    o = s.op;
    // Compare the two sides' exact values: their difference is not taken in 32 bits.
    const fa = affine(s.a, t, fixed, lo, hi);
    const fb = affine(s.b, t, fixed, lo, hi);
    if (fa === "zero" || fb === "zero") return [];
    if (fa === null || fb === null) return null;
    f = { a: fa.a - fb.a, b: fa.b - fb.b };
  } else {
    o = "!=";
    f = affine(s, t, fixed, lo, hi);
    if (f === "zero") return [];
  }
  if (f === null || f === "zero") return null;
  let set: Set1;
  if (f.a === 0) {
    const v = apply(o as BinOp, f.b, 0)!;
    set = v ? [[lo, hi]] : [];
  } else set = linear(o, f.a, f.b, lo, hi);
  return want ? set : complement(set, lo, hi);
}

/** A linear form c[0]*x + c[1]*y + b, valid (no 32-bit wrap anywhere) over a box. */
interface Lin2 {
  c: [number, number];
  b: number;
}

function lin2(s: Sym, box: Array<[number, number]>): Lin2 | null {
  const ok = (f: Lin2): Lin2 | null => {
    let lo = f.b;
    let hi = f.b;
    f.c.forEach((c, i) => {
      lo += Math.min(c * box[i][0], c * box[i][1]);
      hi += Math.max(c * box[i][0], c * box[i][1]);
    });
    return lo >= I32_MIN && hi <= I32_MAX ? f : null;
  };
  switch (s.k) {
    case "c":
      return { c: [0, 0], b: s.v };
    case "in": {
      const c: [number, number] = [0, 0];
      c[s.i] = 1;
      return { c, b: 0 };
    }
    case "neg": {
      const f = lin2(s.a, box);
      return f && ok({ c: [-f.c[0], -f.c[1]], b: -f.b });
    }
    case "not":
      return null;
    case "op": {
      if (s.op !== "+" && s.op !== "-" && s.op !== "*") return null;
      const f = lin2(s.a, box);
      const g = lin2(s.b, box);
      if (!f || !g) return null;
      if (s.op === "+") return ok({ c: [f.c[0] + g.c[0], f.c[1] + g.c[1]], b: f.b + g.b });
      if (s.op === "-") return ok({ c: [f.c[0] - g.c[0], f.c[1] - g.c[1]], b: f.b - g.b });
      const fc = f.c[0] === 0 && f.c[1] === 0;
      const gc = g.c[0] === 0 && g.c[1] === 0;
      if (fc) return ok({ c: [f.b * g.c[0], f.b * g.c[1]], b: f.b * g.b });
      if (gc) return ok({ c: [g.b * f.c[0], g.b * f.c[1]], b: g.b * f.b });
      return null;
    }
  }
}

/** An atom over two inputs as a comparison of a linear form with zero, if it is one. */
function linearAtom(a: Atom, box: Array<[number, number]>): { o: string; f: Lin2; want: boolean } | null {
  let s = a.s;
  let want = a.want;
  while (s.k === "not") {
    s = s.a;
    want = !want;
  }
  if (s.k === "op" && COMPARE.has(s.op)) {
    const f = lin2(s.a, box);
    const g = lin2(s.b, box);
    if (!f || !g) return null;
    return { o: s.op, f: { c: [f.c[0] - g.c[0], f.c[1] - g.c[1]], b: f.b - g.b }, want };
  }
  const f = lin2(s, box);
  return f ? { o: "!=", f, want } : null;
}

// ---- The solution space of a path condition.

export type Verdict = "sat" | "unsat" | "unknown";

/** The most values the solver will test one by one for a single query before answering "unknown". */
export const BUDGET = 4_000_000;

export interface Solved {
  verdict: Verdict;
  model: number[] | null;
}

/**
 * The solutions of a path condition over inputs in [lo, hi]^n. With one
 * input the solution set is kept explicitly (intervals, or a list once
 * enumeration has begun), so each new atom only filters its parent's set.
 * With two inputs the space keeps its atoms and per-input intervals, and
 * search runs the outer input over its intervals and solves for the inner
 * one by propagation, enumerating only atoms that are not linear in it.
 */
export class Space {
  readonly n: number;
  readonly lo: number;
  readonly hi: number;
  /** Per-input allowed values from atoms in that input alone. */
  dom: Set1[];
  /** One input: the explicit solutions once enumeration was needed. */
  list: Int32Array | null = null;
  /** Two inputs: atoms that involve both inputs, or one input non-linearly. */
  rest: Atom[] = [];
  atoms: Atom[] = [];
  unknown = false;
  work = 0;
  private cache: { solved?: Solved; count?: number | null } = {};

  constructor(n: number, lo: number, hi: number) {
    this.n = n;
    this.lo = lo;
    this.hi = hi;
    this.dom = Array.from({ length: n }, () => [[lo, hi]] as Set1);
  }

  private clone(): Space {
    const s = new Space(this.n, this.lo, this.hi);
    s.dom = this.dom.map((d) => d.map((r) => [r[0], r[1]] as [number, number]));
    s.list = this.list;
    s.rest = [...this.rest];
    s.atoms = [...this.atoms];
    s.unknown = this.unknown;
    return s;
  }

  /** The space with one more atom. */
  with(atom: Atom): Space {
    const s = this.clone();
    s.atoms.push(atom);
    if (s.unknown) return s;
    const vars = [...inputsOf(atom.s)];
    if (vars.length === 0) {
      if (!holds(atom, [])) s.dom = s.dom.map(() => []);
      return s;
    }
    if (s.n === 1) {
      if (s.list) {
        s.list = s.list.filter((v) => holds(atom, [v]));
        s.work += this.list!.length;
        return s;
      }
      const hull = s.dom[0].length ? [s.dom[0][0][0], s.dom[0][s.dom[0].length - 1][1]] : [0, -1];
      const set = s.dom[0].length ? propagate(atom, 0, [], hull[0], hull[1]) : [];
      if (set) {
        s.dom[0] = intersect(s.dom[0], set);
        return s;
      }
      const total = size(s.dom[0]);
      if (total > BUDGET) {
        s.unknown = true;
        return s;
      }
      const out: number[] = [];
      for (const [lo, hi] of s.dom[0]) for (let v = lo; v <= hi; v++) if (holds(atom, [v])) out.push(v);
      s.work += total;
      s.list = Int32Array.from(out);
      return s;
    }
    if (vars.length === 1) {
      const t = vars[0];
      const d = s.dom[t];
      const set = d.length ? propagate(atom, t, [0, 0], d[0][0], d[d.length - 1][1]) : [];
      if (set) {
        s.dom[t] = intersect(d, set);
        return s;
      }
    }
    s.rest.push(atom);
    return s;
  }

  /** Runs the search; returns the first solution, or counts them all. */
  private search(all: boolean): { verdict: Verdict; model: number[] | null; count: number } {
    if (this.unknown) return { verdict: "unknown", model: null, count: 0 };
    if (this.n === 1) {
      if (this.list) {
        let best: number | null = null;
        for (const v of this.list) if (best === null || Math.abs(v) < Math.abs(best) || (Math.abs(v) === Math.abs(best) && v > best)) best = v;
        return { verdict: best === null ? "unsat" : "sat", model: best === null ? null : [best], count: this.list.length };
      }
      const count = size(this.dom[0]);
      if (!count) return { verdict: "unsat", model: null, count: 0 };
      return { verdict: "sat", model: [byDistance(this.dom[0]).next().value as number], count };
    }
    if (this.dom.some((d) => d.length === 0)) return { verdict: "unsat", model: null, count: 0 };
    // Outer input: the one with fewer allowed values.
    const outer = size(this.dom[0]) <= size(this.dom[1]) ? 0 : 1;
    const inner = 1 - outer;
    const di = this.dom[inner];
    const ilo = di[0][0];
    const ihi = di[di.length - 1][1];
    const box: Array<[number, number]> = this.dom.map((d) => [d[0][0], d[d.length - 1][1]] as [number, number]);
    const fast = this.rest.map((a) => linearAtom(a, box));
    const fixed = [0, 0];
    let count = 0;
    let model: number[] | null = null;
    let work = 0;
    const values = all ? (function* (d: Set1) { for (const [lo, hi] of d) for (let v = lo; v <= hi; v++) yield v; })(this.dom[outer]) : byDistance(this.dom[outer]);
    for (const v of values) {
      fixed[outer] = v;
      let set = di;
      const slow: Atom[] = [];
      for (let r = 0; r < this.rest.length; r++) {
        const a = this.rest[r];
        const la = fast[r];
        let p: Set1 | null;
        if (la) {
          const ca = la.f.c[inner];
          const cb = la.f.c[outer] * v + la.f.b;
          const raw: Set1 = ca === 0 ? (apply(la.o as BinOp, cb, 0) ? [[ilo, ihi]] : []) : linear(la.o, ca, cb, ilo, ihi);
          p = la.want ? raw : complement(raw, ilo, ihi);
        } else p = propagate(a, inner, fixed, ilo, ihi);
        if (p) set = intersect(set, p);
        else slow.push(a);
        if (!set.length) break;
      }
      work += 1;
      if (!set.length) continue;
      if (!slow.length) {
        count += size(set);
        if (!all) {
          fixed[inner] = byDistance(set).next().value as number;
          model = [...fixed];
          break;
        }
        continue;
      }
      const pt = [0, 0];
      pt[outer] = v;
      let found = false;
      for (const w of all ? (function* (d: Set1) { for (const [lo, hi] of d) for (let u = lo; u <= hi; u++) yield u; })(set) : byDistance(set)) {
        pt[inner] = w;
        work++;
        if (slow.every((a) => holds(a, pt))) {
          count++;
          if (!all) {
            model = [...pt];
            found = true;
            break;
          }
        }
        if (work > BUDGET) return { verdict: "unknown", model: null, count: 0 };
      }
      if (found) break;
      if (work > BUDGET) return { verdict: "unknown", model: null, count: 0 };
    }
    this.work += work;
    if (!all) return { verdict: model ? "sat" : "unsat", model, count };
    return { verdict: count ? "sat" : "unsat", model: null, count };
  }

  solve(): Solved {
    if (!this.cache.solved) {
      const r = this.search(false);
      this.cache.solved = { verdict: r.verdict, model: r.model };
    }
    return this.cache.solved;
  }

  /** The exact number of solutions, or null if the budget ran out. */
  count(): number | null {
    if (this.cache.count === undefined) {
      const r = this.search(true);
      this.cache.count = r.verdict === "unknown" ? null : r.count;
    }
    return this.cache.count;
  }
}
