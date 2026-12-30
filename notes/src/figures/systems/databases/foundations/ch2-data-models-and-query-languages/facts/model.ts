// A triple store small enough to read: facts are three words, and a query is
// a few lines of the same shape in which a word starting with ? stands for
// anything. The middle word may be a path in SPARQL 1.1's notation: a/b, ^a,
// a*, a+ and a?.

export type Fact = [string, string, string];

export const FACTS: Fact[] = `
martin in_group devops
martin in_group dba
priya in_group devops
tom in_group dba
order_1 placed_by martin
order_2 placed_by martin
order_3 placed_by priya
order_4 placed_by tom
order_1 total 2500
order_2 total 900
order_3 total 4000
order_4 total 1200
martin born_in boise
martin lives_in montmartre
priya born_in seattle
priya lives_in london
tom born_in kent
tom lives_in lisbon
united_states within north_america
united_kingdom within europe
france within europe
portugal within europe
idaho within united_states
washington within united_states
england within united_kingdom
ile_de_france within france
lisbon within portugal
boise within idaho
seattle within washington
kent within england
london within england
paris within ile_de_france
montmartre within paris`.trim().split("\n").map((l) => l.split(" ") as Fact);

interface Step { name: string; back: boolean; times: "" | "*" | "+" | "?" }
interface Pattern { s: string; o: string; path: Step[] | string }

export class QueryError extends Error {}

const isVar = (w: string) => w.startsWith("?") && w.length > 1;

export function parse(text: string): Pattern[] {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (!lines.length) throw new QueryError("Write a line such as ?who in_group devops");
  if (lines.length > 6) throw new QueryError("Six lines at most.");
  return lines.map((line) => {
    const words = line.split(/\s+/);
    if (words.length !== 3) throw new QueryError(`“${line.slice(0, 60)}” has ${words.length} word${words.length === 1 ? "" : "s"}, and a line needs three.`);
    const [s, p, o] = words;
    if (isVar(p)) return { s, o, path: p };
    const path = p.split("/").map((part) => {
      const m = /^(\^?)([^*+?^()|!]+)([*+?]?)$/.exec(part);
      if (!m) throw new QueryError(`“${p.slice(0, 40)}” isn’t a path this store can follow.`);
      return { name: m[2], back: m[1] === "^", times: m[3] as Step["times"] };
    });
    return { s, o, path };
  });
}

/** Facts used on the way, as numbers. */
type Trail = readonly number[];

export class Store {
  facts: Fact[];
  private out = new Map<string, number[]>();
  private into = new Map<string, number[]>();
  words: string[];

  constructor(facts: Fact[]) {
    this.facts = facts;
    const add = (m: Map<string, number[]>, k: string, i: number) => (m.has(k) ? m.get(k)!.push(i) : m.set(k, [i]));
    facts.forEach(([s, , o], i) => {
      add(this.out, s, i);
      add(this.into, o, i);
    });
    this.words = [...new Set(facts.flatMap(([s, , o]) => [s, o]))];
  }

  private hop(from: string, step: Step): [string, number][] {
    return ((step.back ? this.into : this.out).get(from) ?? []).filter((i) => this.facts[i][1] === step.name).map((i) => [this.facts[i][step.back ? 0 : 2], i]);
  }

  /** Every word a path leads to, each with the facts of one shortest way there. */
  follow(from: string, path: Step[]): Map<string, Trail> {
    let here = new Map<string, Trail>([[from, []]]);
    for (const step of path) {
      const next = new Map<string, Trail>();
      if (step.times === "*" || step.times === "?") for (const [w, t] of here) next.set(w, t);
      let edge = [...here];
      const seen = new Set<string>();
      do {
        const more: [string, Trail][] = [];
        for (const [w, trail] of edge)
          for (const [to, fact] of this.hop(w, step)) {
            if (seen.has(to)) continue;
            seen.add(to);
            const t = [...trail, fact];
            if (!next.has(to)) next.set(to, t);
            more.push([to, t]);
          }
        edge = more;
      } while (edge.length && (step.times === "*" || step.times === "+"));
      here = next;
    }
    return here;
  }
}

export interface Answer { names: string[]; rows: { values: string[]; used: number[] }[]; capped: boolean }
const MOST = 200;

export function ask(facts: Fact[], text: string): Answer {
  const patterns = parse(text);
  const store = new Store(facts);
  const names = [...new Set(patterns.flatMap((p) => [p.s, typeof p.path === "string" ? p.path : "", p.o]).filter(isVar))];
  const rows = new Map<string, { values: string[]; used: number[] }>();
  const bound = new Map<string, string>();
  const used: Trail[] = [];
  let budget = 200_000;

  const value = (w: string): string | undefined => (isVar(w) ? bound.get(w) : w);
  /** Gives words their values, goes on to the next line, and takes them back. */
  const bind = (pairs: [string, string][], trail: Trail, i: number) => {
    const mine: string[] = [];
    let ok = true;
    for (const [w, v] of pairs) {
      const has = value(w);
      if (has === undefined) {
        bound.set(w, v);
        mine.push(w);
      } else if (has !== v) ok = false;
      if (!ok) break;
    }
    if (ok) {
      used.push(trail);
      solve(i + 1);
      used.pop();
    }
    for (const w of mine) bound.delete(w);
  };
  const solve = (i: number) => {
    if (--budget < 0) throw new QueryError("That query has too many combinations for this page.");
    if (rows.size > MOST) return;
    if (i === patterns.length) {
      const values = names.map((n) => bound.get(n)!);
      const key = values.join(" ");
      if (!rows.has(key)) rows.set(key, { values, used: [...new Set(used.flat())] });
      return;
    }
    const { s, o, path } = patterns[i];
    if (typeof path === "string") {
      facts.forEach((f, n) => bind([[s, f[0]], [path, f[1]], [o, f[2]]], [n], i));
      return;
    }
    const from = value(s);
    const to = value(o);
    if (from === undefined && to !== undefined) {
      // Only the end is known, so follow the path backwards from it.
      const back = [...path].reverse().map((x) => ({ ...x, back: !x.back }));
      for (const [w, trail] of store.follow(to, back)) bind([[s, w]], trail, i);
      return;
    }
    for (const start of from === undefined ? store.words : [from]) for (const [w, trail] of store.follow(start, path)) bind([[s, start], [o, w]], trail, i);
  };
  solve(0);
  const all = [...rows.values()];
  return { names, rows: all.slice(0, MOST), capped: all.length > MOST };
}
