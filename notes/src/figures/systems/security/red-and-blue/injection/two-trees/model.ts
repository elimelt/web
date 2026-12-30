// The toy query language of recipes.py, parsed a second way: the tokens are
// checked by a small state table and then cut at "or" and at "and". Every part
// of the tree remembers where in the query it stood, so that the figure can
// show which characters the reader typed.

export interface Token { kind: "text" | "number" | "word" | "sign"; text: string; at: number; from: number }
export interface Test { field: Token; op: Token; value: Token }
export interface Join { by: "or" | "and"; joins: Token[]; parts: Node[] }
export type Node = Test | Join;
export interface Stop { at: number }
export type Parsed = { tree: Node } | Stop;

export const isJoin = (n: Node): n is Join => "by" in n;

export const RECIPES: [owner: string, title: string, year: number][] = [
  ["mira", "Leek soup", 2019],
  ["mira", "Bean soup [old]", 2017],
  ["mira", "Plum cake", 2023],
  ["tove", "Fish soup", 2022],
  ["tove", "Rye bread", 2018],
  ["runa", "Onion tart", 2024],
];

/** `at` is where a token starts, `from` where its own characters do: one later inside brackets. */
function lex(query: string): Token[] | Stop {
  const out: Token[] = [];
  const letter = (c: string) => c >= "a" && c <= "z" && c.length === 1;
  const digit = (c: string) => c >= "0" && c <= "9" && c.length === 1;
  const end = query.length;
  for (let i = 0; i < end; ) {
    const c = query[i];
    if (c === " ") { i++; continue; }
    if (c === "[") {
      const close = query.indexOf("]", i);
      if (close < 0) return { at: i };
      out.push({ kind: "text", text: query.slice(i + 1, close), at: i, from: i + 1 });
      i = close + 1;
    } else if (letter(c) || digit(c)) {
      const same = letter(c) ? letter : digit;
      let j = i;
      while (j < end && same(query[j])) j++;
      if (j < end && (letter(query[j]) || digit(query[j]))) return { at: i };
      out.push({ kind: letter(c) ? "word" : "number", text: query.slice(i, j), at: i, from: i });
      i = j;
    } else if ("<>?".includes(c)) {
      out.push({ kind: "sign", text: c, at: i, from: i });
      i++;
    } else return { at: i };
  }
  return out;
}

type State = "field" | "text op" | "year op" | "text" | "number" | "join";
function step(state: State, t: Token, placeholders: boolean): State | null {
  const word = t.kind === "word" ? t.text : "";
  const sign = t.kind === "sign" ? t.text : "";
  switch (state) {
    case "field": return word === "year" ? "year op" : word === "owner" || word === "title" ? "text op" : null;
    case "text op": return word === "is" || word === "has" ? "text" : null;
    case "year op": return word === "is" || sign === ">" || sign === "<" ? "number" : null;
    case "text": return t.kind === "text" || (placeholders && sign === "?") ? "join" : null;
    case "number": return t.kind === "number" || (placeholders && sign === "?") ? "join" : null;
    case "join": return word === "or" || word === "and" ? "field" : null;
  }
}

function cut(tokens: Token[], by: "or" | "and"): { parts: Token[][]; joins: Token[] } {
  const parts: Token[][] = [[]];
  const joins: Token[] = [];
  for (const t of tokens) {
    if (t.kind === "word" && t.text === by) { joins.push(t); parts.push([]); }
    else parts[parts.length - 1].push(t);
  }
  return { parts, joins };
}

function build(tokens: Token[], by: "or" | "and"): Node {
  const { parts, joins } = cut(tokens, by);
  const nodes = parts.map((p): Node => (by === "or" ? build(p, "and") : { field: p[0], op: p[1], value: p[2] }));
  return nodes.length === 1 ? nodes[0] : { by, joins, parts: nodes };
}

export function parse(query: string, placeholders = false): Parsed {
  const tokens = lex(query);
  if (!Array.isArray(tokens)) return tokens;
  let state: State = "field";
  for (const t of tokens) {
    const next = step(state, t, placeholders);
    if (!next) return { at: t.at };
    state = next;
  }
  return state === "join" ? { tree: build(tokens, "or") } : { at: query.replace(/ +$/, "").length };
}

function holds(n: Node, r: (typeof RECIPES)[number], value: string): boolean {
  if (isJoin(n)) return n.by === "or" ? n.parts.some((p) => holds(p, r, value)) : n.parts.every((p) => holds(p, r, value));
  const want = n.value.kind === "sign" ? value : n.value.text;
  if (n.field.text === "year") {
    const d = r[2] - Number(want);
    return n.op.text === "is" ? d === 0 : n.op.text === ">" ? d > 0 : d < 0;
  }
  const have = r[n.field.text === "owner" ? 0 : 1].toLowerCase();
  return n.op.text === "is" ? have === want.toLowerCase() : have.includes(want.toLowerCase());
}
export const run = (tree: Node, value = ""): number[] => RECIPES.flatMap((r, i) => (holds(tree, r, value) ? [i] : []));

/** The outline of a tree: how it branches and what each branch asks about, without the values. */
export const outline = (n: Node): string => (isJoin(n) ? `(${n.parts.map(outline).join(` ${n.by} `)})` : `${n.field.text} ${n.op.text}`);

// ---- the two searches of the figure

export type Place = "title" | "year";
export interface Ask { place: Place; clean: boolean; typed: string }

const START = "owner is [mira] and ";
const AROUND: Record<Place, [string, string, string]> = {
  title: ["title has [", "]", "title has ?"],
  year: ["year > ", "", "year > ?"],
};
export const PLANS: Record<Place, string> = { title: START + AROUND.title[2], year: START + AROUND.year[2] };

export interface Joined {
  query: string;
  /** The reader's characters are those from `from` up to `to`. */
  from: number;
  to: number;
  /** How many characters the filter took out. */
  taken: number;
  parsed: Parsed;
  /** Whether the tree is the one the programmer had in mind. */
  planned: boolean;
  found: number[];
}

export function joined({ place, clean, typed }: Ask): Joined {
  const word = clean ? typed.replace(/[[\]]/g, "") : typed;
  const [before, after] = AROUND[place];
  const query = START + before + word + after;
  const from = START.length + before.length;
  const parsed = parse(query);
  const tree = "tree" in parsed ? parsed.tree : null;
  return { query, from, to: from + word.length, taken: typed.length - word.length, parsed, planned: !!tree && outline(tree) === outline(plan(place)), found: tree ? run(tree) : [] };
}

export function plan(place: Place): Node {
  const p = parse(PLANS[place], true);
  if (!("tree" in p)) throw new Error("the plan does not parse");
  return p.tree;
}

export interface Bound { tree: Node; value: string; refused: boolean; found: number[] }
export function bound({ place, typed }: Ask): Bound {
  const tree = plan(place);
  const refused = place === "year" && !/^ *[+-]?[0-9]+ *$/.test(typed);
  return { tree, value: typed, refused, found: refused ? [] : run(tree, typed) };
}

/** A state in words: "title joined soup" or, with the brackets taken out, "title cleaned soup". */
export function read(s: string): Ask | null {
  const m = /^(title|year) (joined|cleaned) (.*)$/.exec(s);
  return m && { place: m[1] as Place, clean: m[2] === "cleaned", typed: m[3] };
}
