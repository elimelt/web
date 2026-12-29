// Reads a recurrence as people type it: 2T(n/2) + n log n, T(n/5) + T(7n/10) + n,
// T(√n) + 1, T(n-1) + n². Everything is a sum of products of numbers, powers
// of n and of log n, and calls T(...).

export class ReadError extends Error {}

/** One product: coef · n^k · log^j n, and perhaps a call. `upper`: it stood in an O, so it is at most this. */
interface Product { coef: number; k: number; j: number; call?: Call; upper?: boolean }

/** What T is called on: a share of n, n less a constant, or √n. */
export type Call = { kind: "share"; c: number } | { kind: "less"; d: number } | { kind: "root" };

export interface Recurrence {
  calls: { a: number; call: Call }[];
  /** The work done in the call itself, as its largest term n^k log^j n. */
  k: number;
  j: number;
  /** What is only known to be at most this: the work, for + O(n), or all of T, for T(n) ≤. */
  upper?: "work" | "all";
}

const SUPER: Record<string, string> = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "·": "*", "×": "*", "−": "-", "–": "-", "√": "sqrt ", "½": "(1/2)" };

/** The T(n) = that people type in front. */
const LEFT = /^\s*T\s*\(\s*n\s*\)\s*(=|≤|<=)/i;

function tokenize(source: string): string[] {
  const text = source
    .replace(/[⁰¹²³⁴-⁹]+/g, (s) => `^${[...s].map((c) => SUPER[c]).join("")}`)
    .replace(/[·×−–√½]/g, (c) => SUPER[c])
    .replace(/[⌈⌊]/g, "(")
    .replace(/[⌉⌋]/g, ")")
    .replace(LEFT, "");
  const out: string[] = [];
  const pattern = /\s*(\d+\.?\d*|\.\d+|sqrt|log(?:_?2|₂)?(?![a-z])|lg|ln|[ΘO](?=\s*\()|[Tt](?=\s*\()|n|[()^*/+-])/y;
  let at = 0;
  while (at < text.trimEnd().length) {
    pattern.lastIndex = at;
    const m = pattern.exec(text);
    if (!m) throw new ReadError(`I can’t read “${text.slice(at).trim().slice(0, 12)}”`);
    at = pattern.lastIndex;
    out.push(/^(log|lg|ln)/.test(m[1]) ? "log" : m[1] === "t" ? "T" : m[1]);
  }
  return out;
}

const times = (x: Product, y: Product, sign: 1 | -1): Product => {
  if (y.call && sign < 0) throw new ReadError("T can’t be in a denominator");
  if (x.call && y.call) throw new ReadError("calls can be added, not multiplied");
  if (sign < 0 && y.coef === 0) throw new ReadError("that divides by zero");
  if (sign < 0 && y.upper) throw new ReadError("O can’t be in a denominator");
  return { coef: x.coef * y.coef ** sign, k: x.k + sign * y.k, j: x.j + sign * y.j, call: x.call ?? y.call, upper: x.upper || y.upper };
};

const near = (x: number, y: number): boolean => Math.abs(x - y) < 1e-9;

export function read(source: string): Recurrence {
  const tokens = tokenize(source);
  let at = 0;
  let depth = 0;
  const eat = (t: string) => {
    if (tokens[at] !== t) throw new ReadError(at < tokens.length ? `I expected “${t}” before “${tokens[at]}”` : `a “${t}” is missing at the end`);
    at++;
  };
  const value = (): number => {
    if (tokens[at] === "-") {
      at++;
      return -value();
    }
    if (tokens[at] === "(") {
      at++;
      const v = product();
      eat(")");
      if (v.call || v.k || v.j) throw new ReadError("an exponent has to be a number");
      return v.coef;
    }
    if (!/^[\d.]/.test(tokens[at] ?? "")) throw new ReadError("an exponent has to be a number");
    return Number(tokens[at++]);
  };
  const raise = (p: Product): Product => {
    if (tokens[at] !== "^") return p;
    at++;
    const e = value();
    if (p.call) throw new ReadError("calls can be added, not raised to a power");
    if (p.upper && e < 0) throw new ReadError("O can’t be in a denominator");
    return { coef: p.coef ** e, k: p.k * e, j: p.j * e, upper: p.upper };
  };
  const one = (terms: Product[]): Product => {
    if (terms.length !== 1) throw new ReadError("write brackets out as separate terms");
    return terms[0];
  };
  const factor = (): Product => {
    const t = tokens[at++];
    if (t === undefined) throw new ReadError("the line is unfinished");
    if (/^[\d.]/.test(t)) return raise({ coef: Number(t), k: 0, j: 0 });
    if (t === "n") return raise({ coef: 1, k: 1, j: 0 });
    if (t === "(") {
      const inner = one(sum());
      eat(")");
      return raise(inner);
    }
    if (t === "Θ" || t === "O") {
      eat("(");
      const inner = sum();
      eat(")");
      return raise(t === "O" ? { ...largest(inner), upper: true } : largest(inner));
    }
    if (t === "sqrt" || t === "log") {
      const power = t === "log" && tokens[at] === "^" ? (at++, value()) : 1;
      const x = factor();
      const { upper } = x;
      if (x.call) throw new ReadError(`T can’t be inside ${t}`);
      if (t === "sqrt") return { coef: Math.sqrt(x.coef), k: x.k / 2, j: x.j / 2, upper };
      if (upper && power < 0) throw new ReadError("O can’t be in a denominator");
      if (x.j) throw new ReadError("log log n is more than this can take");
      // log of a constant is a constant, and log of c·n^k is about k log n
      if (!x.k) return { coef: Math.log2(x.coef) ** power, k: 0, j: 0, upper };
      return { coef: x.k ** power, k: 0, j: power, upper };
    }
    if (t === "T") {
      if (depth) throw new ReadError("T can’t be inside T");
      eat("(");
      depth++;
      const inside = sum();
      depth--;
      eat(")");
      return { coef: 1, k: 0, j: 0, call: callOn(inside) };
    }
    throw new ReadError(`I didn’t expect “${t}”`);
  };
  const product = (): Product => {
    let p = factor();
    while (at < tokens.length && !["+", "-", ")"].includes(tokens[at])) {
      const over = tokens[at] === "/";
      if (over || tokens[at] === "*") at++;
      p = times(p, factor(), over ? -1 : 1);
    }
    return p;
  };
  const sum = (): Product[] => {
    const terms = [product()];
    while (tokens[at] === "+" || tokens[at] === "-") {
      const sign = tokens[at++] === "-" ? -1 : 1;
      const p = product();
      if (sign < 0 && p.upper) throw new ReadError("O can’t be subtracted");
      terms.push({ ...p, coef: sign * p.coef });
    }
    return terms;
  };

  if (!tokens.length) throw new ReadError("type a recurrence, such as 2T(n/2) + n");
  const terms = sum();
  if (at < tokens.length) throw new ReadError(`I didn’t expect “${tokens[at]}”`);
  const calls = terms.filter((t) => t.call);
  const work = terms.filter((t) => !t.call);
  if (!calls.length) throw new ReadError("there is no call yet, such as 2T(n/2)");
  for (const t of calls) {
    if (t.k || t.j || t.upper) throw new ReadError("the number of calls has to be a constant");
    if (!(t.coef > 0)) throw new ReadError("the number of calls has to be positive");
  }
  if (!work.length) throw new ReadError("add the work done in the call itself, + 1 at least");
  const top = largest(work);
  if (!(top.coef > 0)) throw new ReadError("the work has to be positive");
  if (top.k < 0) throw new ReadError("the work may not shrink as n grows");
  const upper = /≤|<=/.test(LEFT.exec(source)?.[1] ?? "") ? "all" : top.upper ? "work" : undefined;
  return { calls: calls.map((t) => ({ a: t.coef, call: t.call! })), k: top.k, j: top.j, upper };
}

const largest = (terms: Product[]): Product => {
  if (terms.some((t) => t.call)) throw new ReadError("T can’t be inside Θ or O");
  // Of two that grow alike, the one that isn't only an upper bound says more.
  const over = (x: Product, y: Product) => y.k > x.k + 1e-9 || (near(y.k, x.k) && (y.j > x.j || (y.j === x.j && !!x.upper && !y.upper)));
  return terms.reduce((x, y) => (over(x, y) ? y : x));
};

function callOn(terms: Product[]): Call {
  let c = 0;
  let constant = 0;
  let root = 0;
  for (const t of terms) {
    if (t.upper) throw new ReadError("T can’t be called on an O");
    if (t.j) throw new ReadError("T(log n) is more than this can take");
    if (near(t.k, 1)) c += t.coef;
    else if (t.k === 0) constant += t.coef;
    else if (near(t.k, 0.5)) root += t.coef;
    else throw new ReadError("T takes a share of n, n less a constant, or √n");
  }
  if (root) {
    if (c || !near(root, 1)) throw new ReadError("T takes a share of n, n less a constant, or √n");
    return { kind: "root" };
  }
  if (c > 0 && c < 1 - 1e-12) return { kind: "share", c }; // a constant added to it changes nothing
  if (near(c, 1) && constant < 0) return { kind: "less", d: -constant };
  if (c >= 1) throw new ReadError("that call isn’t smaller than n, so it never ends");
  throw new ReadError("T takes a share of n, n less a constant, or √n");
}
