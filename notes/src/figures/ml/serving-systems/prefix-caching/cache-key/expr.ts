// A small, safe evaluator for the one line of Python the reader can edit:
// names, strings, integers, tuples, lists, slices, + and the functions len,
// hash, str, sorted, sum, min and max. Nothing else runs.

export type Value = number | string | Value[];
export class KeyError extends Error {}

type Token = { kind: "name" | "int" | "str" | "op" | "end"; text: string };

function tokenize(source: string): Token[] {
  const out: Token[] = [];
  const pattern = /\s*(?:([A-Za-z_]\w*)|(\d+)|("[^"]*"|'[^']*')|([()[\],:+\-]))/y;
  let at = 0;
  const text = source.replace(/\s+$/, "");
  while (at < text.length) {
    pattern.lastIndex = at;
    const m = pattern.exec(text);
    if (!m) throw new KeyError(`can't read “${text.slice(at).trim().slice(0, 12)}”`);
    at = pattern.lastIndex;
    if (m[1]) out.push({ kind: "name", text: m[1] });
    else if (m[2]) out.push({ kind: "int", text: m[2] });
    else if (m[3]) out.push({ kind: "str", text: m[3].slice(1, -1) });
    else out.push({ kind: "op", text: m[4] });
  }
  out.push({ kind: "end", text: "" });
  return out;
}

export type Env = Record<string, Value>;
type Node = (env: Env) => Value;

const order = (a: Value, b: Value): number => {
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "string" && typeof b === "string") return a < b ? -1 : a > b ? 1 : 0;
  throw new KeyError("sorted() needs items of one kind");
};
const items = (v: Value, name: string): Value[] => {
  if (Array.isArray(v)) return v;
  if (typeof v === "string") return [...v];
  throw new KeyError(`${name}() needs something with a length`);
};
const numbers = (v: Value, name: string): number[] =>
  items(v, name).map((x) => {
    if (typeof x !== "number") throw new KeyError(`${name}() needs numbers`);
    return x;
  });
const FUNCTIONS: Record<string, (v: Value) => Value> = {
  len: (v) => items(v, "len").length,
  hash: (v) => `#${JSON.stringify(v)}`, // equal exactly when the values are
  str: (v) => (typeof v === "string" ? v : JSON.stringify(v)),
  sorted: (v) => [...items(v, "sorted")].sort(order),
  tuple: (v) => items(v, "tuple"),
  sum: (v) => numbers(v, "sum").reduce((a, b) => a + b, 0),
  min: (v) => Math.min(...numbers(v, "min")),
  max: (v) => Math.max(...numbers(v, "max")),
};

/** Parses the expression after `return` once; the result evaluates it for any arguments. */
export function compile(source: string, names: readonly string[]): Node {
  const tokens = tokenize(source);
  let at = 0;
  const peek = () => tokens[at];
  const is = (op: string) => peek().kind === "op" && peek().text === op;
  const eat = (op: string) => {
    if (!is(op)) throw new KeyError(peek().kind === "end" ? `the line ends before a “${op}”` : `expected “${op}” at “${peek().text}”`);
    at++;
  };
  const list = (close: string): { nodes: Node[]; comma: boolean } => {
    const nodes: Node[] = [];
    let comma = false;
    while (!is(close) && peek().kind !== "end") {
      nodes.push(sum());
      if (!is(",")) break;
      comma = true;
      at++;
    }
    return { nodes, comma };
  };
  const primary = (): Node => {
    const t = tokens[at++];
    if (t.kind === "int") return () => Number(t.text);
    if (t.kind === "str") return () => t.text;
    if (t.kind === "name") {
      if (is("(")) {
        const f = Object.hasOwn(FUNCTIONS, t.text) ? FUNCTIONS[t.text] : null;
        if (!f) throw new KeyError(`there is no function ${t.text}() here`);
        at++;
        const arg = sum();
        eat(")");
        return (env) => f(arg(env));
      }
      if (!names.includes(t.text)) throw new KeyError(`“${t.text}” isn't one of ${names.join(", ")}`);
      return (env) => env[t.text];
    }
    if (t.text === "-") {
      const inner = primary();
      return (env) => {
        const v = inner(env);
        if (typeof v !== "number") throw new KeyError("only a number can be negative");
        return -v;
      };
    }
    if (t.text === "(" || t.text === "[") {
      const close = t.text === "(" ? ")" : "]";
      const { nodes, comma } = list(close);
      eat(close);
      if (t.text === "(" && nodes.length === 1 && !comma) return nodes[0];
      return (env) => nodes.map((n) => n(env));
    }
    throw new KeyError(t.kind === "end" ? "the line is unfinished" : `didn't expect “${t.text}”`);
  };
  const postfix = (): Node => {
    let node = primary();
    while (is("[")) {
      at++;
      const base = node;
      const from = is(":") ? null : sum();
      if (is(":")) {
        at++;
        const to = is("]") ? null : sum();
        eat("]");
        node = (env) => {
          const v = base(env);
          if (typeof v === "number") throw new KeyError("a number can't be sliced");
          const index = (n: Node | null) => (n ? Number(n(env)) : undefined);
          return v.slice(index(from) ?? 0, index(to));
        };
      } else {
        eat("]");
        node = (env) => {
          const v = base(env);
          if (typeof v === "number") throw new KeyError("a number can't be indexed");
          const i = Number(from!(env));
          const x = v.at(i);
          if (x === undefined) throw new KeyError(`index ${i} fails on the first block; try a slice such as [${i}:]`);
          return x;
        };
      }
    }
    return node;
  };
  const sum = (): Node => {
    let node = postfix();
    while (is("+") || is("-")) {
      const minus = tokens[at++].text === "-";
      const left = node;
      const right = postfix();
      node = (env) => {
        const a = left(env);
        const b = right(env);
        if (typeof a === "number" && typeof b === "number") return minus ? a - b : a + b;
        if (!minus && typeof a === "string" && typeof b === "string") return a + b;
        if (!minus && Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
        throw new KeyError(`can't ${minus ? "subtract" : "add"} those`);
      };
    }
    return node;
  };
  const { nodes, comma } = list("");
  if (peek().kind !== "end") throw new KeyError(`didn't expect “${peek().text}”`);
  if (!nodes.length) throw new KeyError("the line is empty");
  return nodes.length === 1 && !comma ? nodes[0] : (env) => nodes.map((n) => n(env));
}
