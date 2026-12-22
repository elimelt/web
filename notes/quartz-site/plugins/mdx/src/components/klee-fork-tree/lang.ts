// The fork tree's little language: a C-like function of one or two int
// inputs with locals, if/else, while, return, abort() and assert(). This file
// parses it and runs it concretely; symbolic.ts runs it symbolically.
//
// Arithmetic is 32-bit two's complement, as for C ints on the machines KLEE
// targets. Inputs are drawn from a bounded range (16-bit by default), so a
// test can enumerate every input. Division or remainder by zero ends the run.

export type BinOp = "+" | "-" | "*" | "/" | "%" | "==" | "!=" | "<" | "<=" | ">" | ">=" | "&&" | "||";

export type Expr =
  | { k: "num"; v: number }
  | { k: "var"; name: string }
  | { k: "un"; op: "-" | "!"; e: Expr }
  | { k: "bin"; op: BinOp; l: Expr; r: Expr; site: number; line: number };

export type Stmt =
  | { k: "set"; name: string; e: Expr; line: number; decl: boolean }
  | { k: "if"; c: Expr; then: Stmt[]; els: Stmt[] | null; line: number; site: number }
  | { k: "while"; c: Expr; body: Stmt[]; line: number; site: number }
  | { k: "return"; e: Expr; line: number }
  | { k: "abort"; line: number }
  | { k: "assert"; c: Expr; line: number; site: number };

export interface Program {
  name: string;
  params: string[];
  body: Stmt[];
  /** One more than the largest site number: sites name every branch point. */
  sites: number;
}

export class ParseError extends Error {
  constructor(
    message: string,
    public line: number,
  ) {
    super(message);
  }
}

interface Tok {
  t: string;
  line: number;
}

const KEYWORDS = new Set(["int", "if", "else", "while", "return", "abort", "assert"]);

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let line = 1;
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "\n") {
      line++;
      i++;
    } else if (/\s/.test(c)) i++;
    else if (src.startsWith("//", i)) {
      while (i < src.length && src[i] !== "\n") i++;
    } else if (/[0-9]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9]/.test(src[j])) j++;
      out.push({ t: src.slice(i, j), line });
      i = j;
    } else if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      out.push({ t: src.slice(i, j), line });
      i = j;
    } else {
      const two = src.slice(i, i + 2);
      if (["==", "!=", "<=", ">=", "&&", "||"].includes(two)) {
        out.push({ t: two, line });
        i += 2;
      } else if ("(){};,=<>+-*/%!".includes(c)) {
        out.push({ t: c, line });
        i++;
      } else throw new ParseError(`unexpected character “${c}”`, line);
    }
  }
  out.push({ t: "<end>", line });
  return out;
}

export const MAX_INPUTS = 2;

export function parse(src: string): Program {
  const toks = lex(src);
  let p = 0;
  let sites = 0;
  const declared = new Set<string>();
  const peek = () => toks[p];
  const next = () => toks[p++];
  const fail = (msg: string, tok = peek()): never => {
    throw new ParseError(msg, tok.line);
  };
  const expect = (t: string) => {
    const tok = next();
    if (tok.t !== t) fail(`expected “${t}” but found “${tok.t === "<end>" ? "end of program" : tok.t}”`, tok);
    return tok;
  };
  const ident = () => {
    const tok = next();
    if (!/^[A-Za-z_]\w*$/.test(tok.t) || KEYWORDS.has(tok.t)) fail(`expected a name but found “${tok.t}”`, tok);
    return tok.t;
  };

  const LEVELS: BinOp[][] = [["||"], ["&&"], ["==", "!="], ["<", "<=", ">", ">="], ["+", "-"], ["*", "/", "%"]];
  const binary = (level: number): Expr => {
    if (level === LEVELS.length) return unary();
    let l = binary(level + 1);
    while (LEVELS[level].includes(peek().t as BinOp)) {
      const tok = next();
      const r = binary(level + 1);
      l = { k: "bin", op: tok.t as BinOp, l, r, site: sites++, line: tok.line };
    }
    return l;
  };
  const unary = (): Expr => {
    const t = peek().t;
    if (t === "-" || t === "!") {
      next();
      const e = unary();
      if (t === "-" && e.k === "num") return { k: "num", v: -e.v | 0 };
      return { k: "un", op: t, e };
    }
    return primary();
  };
  const primary = (): Expr => {
    const tok = next();
    if (/^[0-9]+$/.test(tok.t)) {
      const v = Number(tok.t);
      if (v > 2147483647) fail("number too large for an int", tok);
      return { k: "num", v };
    }
    if (tok.t === "(") {
      const e = binary(0);
      expect(")");
      return e;
    }
    if (/^[A-Za-z_]\w*$/.test(tok.t) && !KEYWORDS.has(tok.t)) {
      if (!declared.has(tok.t)) fail(`“${tok.t}” is not declared`, tok);
      return { k: "var", name: tok.t };
    }
    return fail(`unexpected “${tok.t === "<end>" ? "end of program" : tok.t}” in an expression`, tok);
  };
  const expr = () => binary(0);

  const block = (): Stmt[] => {
    if (peek().t === "{") {
      next();
      const out: Stmt[] = [];
      while (peek().t !== "}") {
        if (peek().t === "<end>") fail("missing “}”");
        out.push(stmt());
      }
      next();
      return out;
    }
    return [stmt()];
  };
  const stmt = (): Stmt => {
    const tok = peek();
    switch (tok.t) {
      case "int": {
        next();
        const name = ident();
        if (declared.has(name)) fail(`“${name}” is already declared`, tok);
        expect("=");
        const e = expr();
        expect(";");
        declared.add(name);
        return { k: "set", name, e, line: tok.line, decl: true };
      }
      case "if": {
        next();
        expect("(");
        const c = expr();
        expect(")");
        const site = sites++;
        const then = block();
        let els: Stmt[] | null = null;
        if (peek().t === "else") {
          next();
          els = block();
        }
        return { k: "if", c, then, els, line: tok.line, site };
      }
      case "while": {
        next();
        expect("(");
        const c = expr();
        expect(")");
        const site = sites++;
        return { k: "while", c, body: block(), line: tok.line, site };
      }
      case "return": {
        next();
        const e = expr();
        expect(";");
        return { k: "return", e, line: tok.line };
      }
      case "abort": {
        next();
        expect("(");
        expect(")");
        expect(";");
        return { k: "abort", line: tok.line };
      }
      case "assert": {
        next();
        expect("(");
        const c = expr();
        expect(")");
        expect(";");
        return { k: "assert", c, line: tok.line, site: sites++ };
      }
      default: {
        if (/^[A-Za-z_]\w*$/.test(tok.t) && !KEYWORDS.has(tok.t)) {
          const name = ident();
          if (!declared.has(name)) fail(`“${name}” is not declared`, tok);
          expect("=");
          const e = expr();
          expect(";");
          return { k: "set", name, e, line: tok.line, decl: false };
        }
        return fail(`unexpected “${tok.t === "<end>" ? "end of program" : tok.t}”`, tok);
      }
    }
  };

  expect("int");
  const name = ident();
  expect("(");
  const params: string[] = [];
  if (peek().t !== ")") {
    for (;;) {
      expect("int");
      const pn = ident();
      if (params.includes(pn)) fail(`“${pn}” is declared twice`);
      params.push(pn);
      declared.add(pn);
      if (peek().t !== ",") break;
      next();
    }
  }
  if (params.length < 1 || params.length > MAX_INPUTS) fail(`the function takes one or two int inputs`, toks[Math.max(0, p - 1)]);
  expect(")");
  if (peek().t !== "{") fail("expected “{”");
  const body = block();
  if (peek().t !== "<end>") fail(`unexpected “${peek().t}” after the function`);
  return { name, params, body, sites };
}

// ---- 32-bit arithmetic, shared by the concrete and the symbolic runs.

/** Applies a binary operator with C int semantics; null for division or remainder by zero. */
export function apply(op: BinOp, a: number, b: number): number | null {
  switch (op) {
    case "+":
      return (a + b) | 0;
    case "-":
      return (a - b) | 0;
    case "*":
      return Math.imul(a, b);
    case "/":
      return b === 0 ? null : Math.trunc(a / b) | 0;
    case "%":
      return b === 0 ? null : a % b | 0;
    case "==":
      return a === b ? 1 : 0;
    case "!=":
      return a !== b ? 1 : 0;
    case "<":
      return a < b ? 1 : 0;
    case "<=":
      return a <= b ? 1 : 0;
    case ">":
      return a > b ? 1 : 0;
    case ">=":
      return a >= b ? 1 : 0;
    case "&&":
      return a && b ? 1 : 0;
    case "||":
      return a || b ? 1 : 0;
  }
}

/** How a run ends. Bugs are abort, a failed assert and division by zero. */
export type Outcome =
  | { k: "return"; v: number; line: number }
  | { k: "end" }
  | { k: "abort"; line: number }
  | { k: "assert"; line: number }
  | { k: "divzero"; line: number }
  | { k: "loopbound"; line: number };

export const isBug = (o: { k: string }) => o.k === "abort" || o.k === "assert" || o.k === "divzero";

/** A while loop may run at most this many iterations on one path; the run then stops there. */
export const LOOP_BOUND = 16;

/** A branch decision: the branch point (site) and the side taken. */
export type Decision = [number, boolean];

export interface Run {
  outcome: Outcome;
  decisions: Decision[];
}

class Stop {
  constructor(public outcome: Outcome) {}
}

/** Runs the program on concrete inputs, recording every branch decision. */
export function runConcrete(prog: Program, inputs: number[]): Run {
  const env = new Map<string, number>();
  prog.params.forEach((n, i) => env.set(n, inputs[i] | 0));
  const decisions: Decision[] = [];
  const iters = new Map<number, number>();
  const ev = (e: Expr): number => {
    switch (e.k) {
      case "num":
        return e.v;
      case "var":
        return env.get(e.name)!;
      case "un": {
        const v = ev(e.e);
        return e.op === "-" ? -v | 0 : v === 0 ? 1 : 0;
      }
      case "bin": {
        if (e.op === "&&" || e.op === "||") {
          const l = ev(e.l) !== 0;
          decisions.push([e.site, l]);
          if (e.op === "&&") return l ? (ev(e.r) !== 0 ? 1 : 0) : 0;
          return l ? 1 : ev(e.r) !== 0 ? 1 : 0;
        }
        const l = ev(e.l);
        const r = ev(e.r);
        if (e.op === "/" || e.op === "%") {
          decisions.push([e.site, r === 0]);
          if (r === 0) throw new Stop({ k: "divzero", line: e.line });
        }
        return apply(e.op, l, r)!;
      }
    }
  };
  const exec = (stmts: Stmt[]): void => {
    for (const s of stmts) {
      switch (s.k) {
        case "set":
          env.set(s.name, ev(s.e));
          break;
        case "if": {
          const c = ev(s.c) !== 0;
          decisions.push([s.site, c]);
          exec(c ? s.then : (s.els ?? []));
          break;
        }
        case "while":
          for (;;) {
            const c = ev(s.c) !== 0;
            decisions.push([s.site, c]);
            if (!c) break;
            const n = (iters.get(s.site) ?? 0) + 1;
            iters.set(s.site, n);
            if (n > LOOP_BOUND) throw new Stop({ k: "loopbound", line: s.line });
            exec(s.body);
          }
          break;
        case "return":
          throw new Stop({ k: "return", v: ev(s.e), line: s.line });
        case "abort":
          throw new Stop({ k: "abort", line: s.line });
        case "assert": {
          const c = ev(s.c) !== 0;
          decisions.push([s.site, !c]);
          if (!c) throw new Stop({ k: "assert", line: s.line });
          break;
        }
      }
    }
  };
  try {
    exec(prog.body);
    return { outcome: { k: "end" }, decisions };
  } catch (x) {
    if (x instanceof Stop) return { outcome: x.outcome, decisions };
    throw x;
  }
}

/** The range of each input: bits-wide two's complement. */
export const inputRange = (bits: number): [number, number] => [-(2 ** (bits - 1)), 2 ** (bits - 1) - 1];
