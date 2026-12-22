// Symbolic execution of the fork tree's language, as KLEE does it: inputs
// are symbolic, every branch on a symbolic value asks the solver which sides
// are feasible and forks the state when both are, and every division asks
// whether the divisor can be zero. The result is the fork tree itself, with
// each leaf's path condition, a concrete input the solver chose for it, and
// the exact number of inputs that reach it.

import { LOOP_BOUND, inputRange, isBug, type Decision, type Expr, type Outcome, type Program, type Stmt } from "./lang";
import { C, Space, evalSym, neg, not, op, truth, type Atom, type Sym, type Verdict } from "./solver";

/** Exploration stops after this many leaves; the rest of the tree is marked unexplored. */
export const MAX_LEAVES = 40;

export type Side = { node: TreeNode } | { pruned: Verdict };

export interface Branch {
  k: "branch";
  id: number;
  line: number;
  /** What was branched on, as written: the condition, or the divisor for a division check. */
  text: string;
  kind: "if" | "while" | "and" | "or" | "div" | "assert";
  /** The path condition on reaching the branch. */
  pc: Atom[];
  /** The true side first: condition holds, divisor is zero, assertion fails. */
  sides: [Side, Side];
}

export interface Leaf {
  k: "leaf";
  id: number;
  outcome: Outcome | { k: "unexplored" };
  /** For a return, the returned value as a symbolic expression. */
  value: Sym | null;
  pc: Atom[];
  decisions: Decision[];
  model: number[] | null;
  /** Inputs (out of the whole range) that reach this leaf; null if the solver ran out of budget. */
  count: number | null;
  bug: boolean;
}

export type TreeNode = Branch | Leaf;

export interface Result {
  root: TreeNode;
  leaves: Leaf[];
  branches: Branch[];
  queries: number;
  inputs: number;
  /** Size of the input space: 2^(bits * inputs). */
  domain: number;
  truncated: boolean;
}

interface State {
  env: Map<string, Sym>;
  space: Space;
  decisions: Decision[];
  iters: Map<number, number>;
  attach: (n: TreeNode) => void;
}

type K = (st: State, v: Sym) => void;

const OPS_TEXT: Record<string, string> = { "<=": "≤", ">=": "≥", "!=": "≠", "==": "=", "&&": "∧", "||": "∨" };
const PREC: Record<string, number> = { "||": 1, "&&": 2, "==": 3, "!=": 3, "<": 4, "<=": 4, ">": 4, ">=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6 };

/** Source text of an expression, as C. */
export function exprText(e: Expr, outer = 0): string {
  switch (e.k) {
    case "num":
      return String(e.v);
    case "var":
      return e.name;
    case "un":
      return `${e.op}${exprText(e.e, 7)}`;
    case "bin": {
      const p = PREC[e.op];
      const s = `${exprText(e.l, p)} ${e.op} ${exprText(e.r, p + 1)}`;
      return p < outer ? `(${s})` : s;
    }
  }
}

/** A symbolic value in mathematical notation over the input names. */
export function symText(s: Sym, names: string[], outer = 0): string {
  switch (s.k) {
    case "c":
      return s.v < 0 ? (outer > 5 ? `(−${-s.v})` : `−${-s.v}`) : String(s.v);
    case "in":
      return names[s.i];
    case "neg":
      return `−${symText(s.a, names, 7)}`;
    case "not":
      return `¬${symText(s.a, names, 7)}`;
    case "op": {
      const p = PREC[s.op];
      const o = OPS_TEXT[s.op] ?? (s.op === "-" ? "−" : s.op === "*" ? "·" : s.op === "%" ? "mod" : s.op);
      const t = `${symText(s.a, names, p)} ${o} ${symText(s.b, names, p + 1)}`;
      return p < outer ? `(${t})` : t;
    }
  }
}

const FLIP: Record<string, string> = { "==": "!=", "!=": "==", "<": ">=", "<=": ">", ">": "<=", ">=": "<" };

/** An atom as a constraint: comparisons are negated by flipping the operator. */
export function atomText(a: Atom, names: string[]): string {
  let s = a.s;
  let want = a.want;
  while (s.k === "not") {
    s = s.a;
    want = !want;
  }
  if (s.k === "op" && FLIP[s.op]) {
    const o = want ? s.op : FLIP[s.op];
    return symText({ k: "op", op: o as never, a: s.a, b: s.b }, names);
  }
  return `${symText(s, names, 3)} ${want ? "≠" : "="} 0`;
}

export function execute(prog: Program, bits = 16): Result {
  const [lo, hi] = inputRange(bits);
  const n = prog.params.length;
  const leaves: Leaf[] = [];
  const branches: Branch[] = [];
  let ids = 0;
  let queries = 0;
  let truncated = false;
  let root: TreeNode | null = null;

  const leaf = (st: State, outcome: Leaf["outcome"], value: Sym | null = null) => {
    if (outcome.k === "unexplored") truncated = true;
    const { verdict, model } = outcome.k === "unexplored" ? { verdict: "unknown", model: null } : st.space.solve();
    if (outcome.k === "return" && value && verdict === "sat") outcome = { ...outcome, v: evalSym(value, model!) ?? 0 };
    const node: Leaf = {
      k: "leaf",
      id: ids++,
      outcome,
      value,
      pc: st.space.atoms,
      decisions: st.decisions,
      model: verdict === "sat" ? model : null,
      count: outcome.k === "unexplored" ? null : st.space.count(),
      bug: isBug(outcome),
    };
    leaves.push(node);
    st.attach(node);
  };

  const full = () => leaves.filter((l) => l.outcome.k !== "unexplored").length >= MAX_LEAVES;

  /**
   * Branches on cond (true side first). A constant condition is followed
   * without a fork; otherwise both sides are checked with the solver and the
   * feasible ones explored.
   */
  const branch = (
    st: State,
    cond: Sym,
    site: number,
    line: number,
    text: string,
    kind: Branch["kind"],
    onTrue: (st: State) => void,
    onFalse: (st: State) => void,
  ) => {
    if (full()) return leaf(st, { k: "unexplored" });
    const c = truth(cond);
    if (c.k === "c") {
      const side = c.v !== 0;
      const next = { ...st, decisions: [...st.decisions, [site, side] as Decision] };
      return side ? onTrue(next) : onFalse(next);
    }
    const node: Branch = { k: "branch", id: ids++, line, text, kind, pc: st.space.atoms, sides: [{ pruned: "unsat" }, { pruned: "unsat" }] };
    branches.push(node);
    st.attach(node);
    const go: Array<[boolean, (s: State) => void]> = [
      [true, onTrue],
      [false, onFalse],
    ];
    const spaces = go.map(([want]) => st.space.with({ s: c, want }));
    const verdicts = spaces.map((sp) => {
      queries++;
      return sp.solve().verdict;
    });
    go.forEach(([want, then], i) => {
      if (verdicts[i] !== "sat") {
        node.sides[i] = { pruned: verdicts[i] };
        return;
      }
      if (full()) {
        node.sides[i] = { pruned: "unknown" };
        const stub: Leaf = { k: "leaf", id: ids++, outcome: { k: "unexplored" }, value: null, pc: spaces[i].atoms, decisions: [], model: null, count: null, bug: false };
        truncated = true;
        node.sides[i] = { node: stub };
        leaves.push(stub);
        return;
      }
      then({
        env: new Map(st.env),
        space: spaces[i],
        decisions: [...st.decisions, [site, want]],
        iters: new Map(st.iters),
        attach: (child) => (node.sides[i] = { node: child }),
      });
    });
  };

  const evalE = (e: Expr, st: State, k: K): void => {
    switch (e.k) {
      case "num":
        return k(st, C(e.v));
      case "var":
        return k(st, st.env.get(e.name)!);
      case "un":
        return evalE(e.e, st, (s1, v) => k(s1, e.op === "-" ? neg(v) : not(v)));
      case "bin": {
        if (e.op === "&&" || e.op === "||") {
          const and = e.op === "&&";
          return evalE(e.l, st, (s1, lv) =>
            branch(
              s1,
              lv,
              e.site,
              e.line,
              exprText(e.l),
              and ? "and" : "or",
              (s2) => (and ? evalE(e.r, s2, (s3, rv) => k(s3, truth(rv))) : k(s2, C(1))),
              (s2) => (and ? k(s2, C(0)) : evalE(e.r, s2, (s3, rv) => k(s3, truth(rv)))),
            ),
          );
        }
        return evalE(e.l, st, (s1, lv) =>
          evalE(e.r, s1, (s2, rv) => {
            if (e.op !== "/" && e.op !== "%") return k(s2, op(e.op, lv, rv));
            return branch(
              s2,
              op("==", rv, C(0)),
              e.site,
              e.line,
              exprText(e.r),
              "div",
              (s3) => leaf(s3, { k: "divzero", line: e.line }),
              (s3) => k(s3, op(e.op, lv, rv)),
            );
          }),
        );
      }
    }
  };

  /** Runs stmts from index i; next continues after the block, ret ends the function. */
  const block = (stmts: Stmt[], i: number, st: State, next: (st: State) => void): void => {
    if (i === stmts.length) return next(st);
    const s = stmts[i];
    const rest = (s2: State) => block(stmts, i + 1, s2, next);
    switch (s.k) {
      case "set":
        return evalE(s.e, st, (s1, v) => {
          const env = new Map(s1.env);
          env.set(s.name, v);
          rest({ ...s1, env });
        });
      case "if":
        return evalE(s.c, st, (s1, c) =>
          branch(s1, c, s.site, s.line, exprText(s.c), "if", (s2) => block(s.then, 0, s2, rest), (s2) => block(s.els ?? [], 0, s2, rest)),
        );
      case "while": {
        const loop = (s1: State): void =>
          evalE(s.c, s1, (s2, c) =>
            branch(
              s2,
              c,
              s.site,
              s.line,
              exprText(s.c),
              "while",
              (s3) => {
                const count = (s3.iters.get(s.site) ?? 0) + 1;
                const iters = new Map(s3.iters);
                iters.set(s.site, count);
                if (count > LOOP_BOUND) return leaf({ ...s3, iters }, { k: "loopbound", line: s.line });
                block(s.body, 0, { ...s3, iters }, loop);
              },
              (s3) => rest(s3),
            ),
          );
        return loop(st);
      }
      case "return":
        return evalE(s.e, st, (s1, v) => leaf(s1, { k: "return", v: 0, line: s.line }, v));
      case "abort":
        return leaf(st, { k: "abort", line: s.line });
      case "assert":
        return evalE(s.c, st, (s1, c) =>
          branch(s1, op("==", truth(c), C(0)), s.site, s.line, exprText(s.c), "assert", (s2) => leaf(s2, { k: "assert", line: s.line }), (s2) => rest(s2)),
        );
    }
  };

  const env = new Map<string, Sym>();
  prog.params.forEach((p, i) => env.set(p, { k: "in", i }));
  block(prog.body, 0, { env, space: new Space(n, lo, hi), decisions: [], iters: new Map(), attach: (r) => (root = r) }, (st) => leaf(st, { k: "end" }));
  return { root: root!, leaves, branches, queries, inputs: n, domain: (hi - lo + 1) ** n, truncated };
}
