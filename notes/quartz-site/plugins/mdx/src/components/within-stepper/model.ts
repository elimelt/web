// The graph of Kleppmann's Figure 2-5 (DDIA, chapter 2) with three extra
// locations, and three evaluations of "who was born within the United States
// and lives within Europe": the recursive CTEs of the book's SQL evaluated
// from the target locations (PostgreSQL's working-table iteration), the same
// question evaluated upwards from every person, and a scan of denormalized
// person documents. No DOM access; render.ts and the tests use it.

export type Kind = "location" | "person";
export type Label = "within" | "born_in" | "lives_in";

export interface Vertex {
  /** Short label drawn in the graph. */
  label: string;
  /** The name stored in the vertex's properties. */
  name: string;
  kind: Kind;
  /** Centre in viewBox units. */
  x: number;
  row: number;
}

export interface Edge {
  tail: number;
  head: number;
  label: Label;
}

export const VERTICES: Vertex[] = [
  { label: "N. America", name: "North America", kind: "location", x: 192, row: 0 },
  { label: "Europe", name: "Europe", kind: "location", x: 480, row: 0 },
  { label: "USA", name: "United States", kind: "location", x: 128, row: 1 },
  { label: "Canada", name: "Canada", kind: "location", x: 256, row: 1 },
  { label: "UK", name: "United Kingdom", kind: "location", x: 384, row: 1 },
  { label: "France", name: "France", kind: "location", x: 576, row: 1 },
  { label: "Idaho", name: "Idaho", kind: "location", x: 64, row: 2 },
  { label: "Utah", name: "Utah", kind: "location", x: 192, row: 2 },
  { label: "England", name: "England", kind: "location", x: 320, row: 2 },
  { label: "Wales", name: "Wales", kind: "location", x: 448, row: 2 },
  { label: "Bourgogne", name: "Bourgogne", kind: "location", x: 576, row: 2 },
  { label: "London", name: "London", kind: "location", x: 320, row: 3 },
  { label: "Beaune", name: "Beaune", kind: "location", x: 576, row: 3 },
  { label: "Lucy", name: "Lucy", kind: "person", x: 192, row: 4 },
  { label: "Alain", name: "Alain", kind: "person", x: 448, row: 4 },
];

const W = (tail: number, head: number): Edge => ({ tail, head, label: "within" });

export const EDGES: Edge[] = [
  W(2, 0), // USA within North America
  W(3, 0),
  W(4, 1),
  W(5, 1),
  W(6, 2), // Idaho within USA
  W(7, 2),
  W(8, 4), // England within UK
  W(9, 4),
  W(10, 5), // Bourgogne within France
  W(11, 8), // London within England
  W(12, 10), // Beaune within Bourgogne
  { tail: 13, head: 6, label: "born_in" }, // Lucy born in Idaho
  { tail: 13, head: 11, label: "lives_in" }, // Lucy lives in London
  { tail: 14, head: 12, label: "born_in" }, // Alain born in Beaune
  { tail: 14, head: 11, label: "lives_in" }, // Alain lives in London
];

/** Vertices added to the book's Figure 2-5. */
export const ADDED = ["Canada", "Utah", "Wales"];

export const USA = 2;
export const EUROPE = 1;

export type Mode = "backward" | "forward" | "document";
export const MODES: Mode[] = ["backward", "forward", "document"];
export function modeKey(x: unknown): Mode {
  return MODES.includes(x as Mode) ? (x as Mode) : "backward";
}

const L = (v: number) => VERTICES[v].label;

function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Semi-naive evaluation of
 *   in_x(v) AS (SELECT root UNION SELECT tail FROM edges JOIN in_x ON head = v WHERE label = 'within')
 * Returns the working table of each iteration, the edges that produced it,
 * and the index searches made (one per working-table row).
 */
export function subtreeLayers(root: number): { layers: number[][]; via: number[][] } {
  const seen = new Set([root]);
  const layers = [[root]];
  const via: number[][] = [[]];
  let working = [root];
  for (;;) {
    const next: number[] = [];
    const used: number[] = [];
    for (const w of working) {
      EDGES.forEach((e, i) => {
        if (e.label === "within" && e.head === w && !seen.has(e.tail)) {
          seen.add(e.tail);
          next.push(e.tail);
          used.push(i);
        }
      });
    }
    layers.push(next);
    via.push(used);
    if (!next.length) return { layers, via };
    working = next;
  }
}

/** Edges with the given label whose head is in the set: the people found and the edges used. */
export function peopleInto(set: number[], label: Label): { people: number[]; via: number[] } {
  const people: number[] = [];
  const via: number[] = [];
  for (const v of set) {
    EDGES.forEach((e, i) => {
      if (e.label === label && e.head === v) {
        if (!people.includes(e.tail)) people.push(e.tail);
        via.push(i);
      }
    });
  }
  return { people, via };
}

export interface Row {
  person: number;
  loc: number;
  kind: Label;
}

/**
 * UNION ALL evaluation of
 *   up(person, loc, kind) AS (SELECT tail, head, label FROM edges WHERE label IN ('born_in', 'lives_in')
 *     UNION ALL SELECT person, e.head, kind FROM up JOIN edges e ON e.tail = up.loc WHERE e.label = 'within')
 */
export function upwardLayers(): { layers: Row[][]; via: number[][] } {
  const seed: Row[] = [];
  const seedVia: number[] = [];
  EDGES.forEach((e, i) => {
    if (e.label !== "within") {
      seed.push({ person: e.tail, loc: e.head, kind: e.label });
      seedVia.push(i);
    }
  });
  const layers = [seed];
  const via = [seedVia];
  let working = seed;
  for (;;) {
    const next: Row[] = [];
    const used: number[] = [];
    for (const r of working) {
      EDGES.forEach((e, i) => {
        if (e.label === "within" && e.tail === r.loc) {
          next.push({ person: r.person, loc: e.head, kind: r.kind });
          used.push(i);
        }
      });
    }
    layers.push(next);
    via.push(used);
    if (!next.length) return { layers, via };
    working = next;
  }
}

/** The chain of locations from v up to its root, as a document would store it. */
export function ancestors(v: number): number[] {
  const out = [v];
  for (;;) {
    const e = EDGES.find((x) => x.label === "within" && x.tail === out[out.length - 1]);
    if (!e) return out;
    out.push(e.head);
  }
}

export interface Doc {
  person: number;
  born_in: number[];
  lives_in: number[];
}

export function documents(): Doc[] {
  return VERTICES.flatMap((v, i) => {
    if (v.kind !== "person") return [];
    const born = EDGES.find((e) => e.tail === i && e.label === "born_in");
    const lives = EDGES.find((e) => e.tail === i && e.label === "lives_in");
    return [{ person: i, born_in: born ? ancestors(born.head) : [], lives_in: lives ? ancestors(lives.head) : [] }];
  });
}

export interface Step {
  /** Short name of what this step evaluates. */
  phase: string;
  /** Heading of the table under the graph, when it is not the working table of a recursion. */
  head: string;
  /** The working table (or the document read) as chips. */
  working: string[];
  /** One line naming the result so far. */
  result: string;
  /** Vertices in the current working table. */
  frontier: number[];
  /** Vertices already in a result table. */
  done: number[];
  /** Edges followed in this step. */
  edges: number[];
  /** Locations copied into the document read in this step. */
  chain: number[];
  matched: number[];
  rejected: number[];
  text: string;
  /** Cumulative counters. */
  rows: number;
  searches: number;
  docs: number;
}

function blank(): Step {
  return { phase: "", head: "", working: [], result: "", frontier: [], done: [], edges: [], chain: [], matched: [], rejected: [], text: "", rows: 0, searches: 0, docs: 0 };
}

const set = (xs: number[]) => `{${xs.map(L).join(", ")}}`;

function backwardSteps(): Step[] {
  const steps: Step[] = [];
  const s0 = blank();
  s0.phase = "not started";
  s0.result = "in_usa and in_europe are empty";
  s0.text = `The book's SQL first computes in_usa and in_europe, every location within United States and within Europe, by following within edges backwards. Each iteration joins the working table with edges through the index on head_vertex.`;
  steps.push(s0);
  let rows = 0;
  let searches = 0;
  const done: number[] = [];
  const subtree = (root: number, cte: string) => {
    const { layers, via } = subtreeLayers(root);
    const members: number[] = [];
    layers.forEach((layer, k) => {
      const s = blank();
      const prev = k > 0 ? layers[k - 1] : [];
      if (k > 0) searches += prev.length;
      rows += layer.length;
      members.push(...layer);
      s.phase = k === 0 ? `${cte}, seed` : `${cte}, iteration ${k}`;
      s.working = layer.map(L);
      s.frontier = layer;
      s.done = [...done, ...members.filter((v) => !layer.includes(v))];
      s.edges = via[k];
      s.result = `${cte} = ${set(members)}`;
      if (k === 0) {
        s.text = `${cte}, non-recursive term: the vertex named ${VERTICES[root].name} is the first row of ${cte} and the whole working table.`;
      } else if (layer.length) {
        s.text = `${cte}, iteration ${k}: ${plural(prev.length, "index search", "index searches")} for within edges whose head is in the working table ${set(prev)} ${prev.length === 1 ? "returns" : "return"} ${list(layer.map(L))}. They replace the working table and are added to ${cte}.`;
      } else {
        s.text = `${cte}, iteration ${k}: ${plural(prev.length, "index search", "index searches")} on ${set(prev)} ${prev.length === 1 ? "returns" : "return"} no within edges. The working table is empty, so ${cte} is complete: ${plural(members.length, "location")} after ${plural(k - 1, "iteration")} that added rows.`;
      }
      s.rows = rows;
      s.searches = searches;
      steps.push(s);
    });
    done.push(...members);
    return members;
  };
  const inUsa = subtree(USA, "in_usa");
  const inEurope = subtree(EUROPE, "in_europe");
  const born = peopleInto(inUsa, "born_in");
  const lives = peopleInto(inEurope, "lives_in");
  const sb = blank();
  searches += inUsa.length;
  rows += born.people.length;
  sb.phase = "born_in_usa";
  sb.head = "Join";
  sb.working = born.people.map(L);
  sb.frontier = born.people;
  sb.done = [...done];
  sb.edges = born.via;
  sb.result = `born_in_usa = ${set(born.people)}`;
  sb.text = `born_in_usa: one index search for born_in edges into each of the ${inUsa.length} vertices of in_usa finds ${list(born.people.map(L))}.`;
  sb.rows = rows;
  sb.searches = searches;
  steps.push(sb);
  const sl = blank();
  searches += inEurope.length;
  rows += lives.people.length;
  sl.phase = "lives_in_europe";
  sl.head = "Join";
  sl.working = lives.people.map(L);
  sl.frontier = lives.people;
  sl.done = [...done];
  sl.edges = lives.via;
  sl.result = `lives_in_europe = ${set(lives.people)}`;
  sl.text = `lives_in_europe: ${inEurope.length} index searches for lives_in edges into in_europe find ${list(lives.people.map(L))}.`;
  sl.rows = rows;
  sl.searches = searches;
  steps.push(sl);
  const match = born.people.filter((p) => lives.people.includes(p));
  const reject = [...born.people, ...lives.people].filter((p, i, a) => !match.includes(p) && a.indexOf(p) === i);
  const sf = blank();
  sf.phase = "final join";
  sf.result = `answer = ${set(match)}`;
  sf.working = match.map(L);
  sf.done = [...done];
  sf.matched = match;
  sf.rejected = reject;
  sf.text = `The final join keeps people in both sets: ${list(match.map(L))}. The ${searches} searches track the number of locations within United States and Europe; adding people who live elsewhere adds none.`;
  sf.rows = rows;
  sf.searches = searches;
  steps.push(sf);
  return steps;
}

const KIND = { born_in: "born", lives_in: "lives", within: "within" } as const;
const rowChip = (r: Row) => `(${L(r.person)}, ${KIND[r.kind]}, ${L(r.loc)})`;

function forwardSteps(): Step[] {
  const steps: Step[] = [];
  const s0 = blank();
  s0.phase = "not started";
  s0.result = "up is empty";
  s0.text = `The same question evaluated upwards: start from every born_in and lives_in edge and follow within edges toward the roots, carrying the person and edge type in each row, with one search of the index on tail_vertex per row.`;
  steps.push(s0);
  const { layers, via } = upwardLayers();
  let rows = 0;
  let searches = 0;
  const visited: number[] = [];
  layers.forEach((layer, k) => {
    const s = blank();
    const prev = k > 0 ? layers[k - 1] : [];
    if (k > 0) searches += prev.length;
    rows += layer.length;
    s.phase = k === 0 ? "up, seed" : `up, iteration ${k}`;
    s.working = layer.map(rowChip);
    s.frontier = [...new Set([...layer.map((r) => r.loc), ...(k === 0 ? layer.map((r) => r.person) : [])])];
    s.done = visited.filter((v) => !s.frontier.includes(v));
    s.edges = via[k];
    s.result = `up holds ${plural(rows, "row")}`;
    const locs = layer.map((r) => r.loc);
    const repeated = [...new Set(locs.filter((v, i) => locs.indexOf(v) !== i))];
    const stopped = prev.filter((r) => !EDGES.some((e) => e.label === "within" && e.tail === r.loc));
    if (k === 0) {
      s.text = `Non-recursive term: the ${layer.length} born_in and lives_in edges become ${plural(layer.length, "row")} (person, edge type, location). This scan reads every person's edges, however many people there are.`;
    } else if (layer.length) {
      const stop = stopped.length ? ` ${list(stopped.map(rowChip))} ${stopped.length === 1 ? "has" : "have"} reached a root and ${stopped.length === 1 ? "produces" : "produce"} nothing.` : "";
      const dup = repeated.length ? ` ${list(repeated.map(L))} ${repeated.length === 1 ? "is" : "are"} in more than one row; the rows differ in person or edge type, so even UNION would keep them.` : "";
      s.text = `Iteration ${k}: ${plural(prev.length, "index search", "index searches")}, one per row, move each row one level up: ${plural(layer.length, "row")}.${stop}${dup}`;
    } else {
      s.text = `Iteration ${k}: the ${plural(prev.length, "row")} sit at roots, so ${prev.length === 1 ? "its search returns" : "their searches return"} nothing and the recursion stops after ${plural(k - 1, "iteration")} that added rows.`;
    }
    s.rows = rows;
    s.searches = searches;
    for (const r of layer) for (const v of k === 0 ? [r.person, r.loc] : [r.loc]) if (!visited.includes(v)) visited.push(v);
    steps.push(s);
  });
  const all = layers.flat();
  const people = [...new Set(all.map((r) => r.person))];
  const match = people.filter((p) => all.some((r) => r.person === p && r.kind === "born_in" && r.loc === USA) && all.some((r) => r.person === p && r.kind === "lives_in" && r.loc === EUROPE));
  const sf = blank();
  sf.phase = "filter";
  sf.working = match.map(L);
  sf.result = `answer = ${set(match)}`;
  sf.done = visited;
  sf.matched = match;
  sf.rejected = people.filter((p) => !match.includes(p));
  sf.text = `The filter keeps each person with a born row at USA and a lives row at Europe: ${list(match.map(L))}. The ${searches} searches, one per row, grow with the number of born_in and lives_in edges times the depth of the hierarchy; adding locations nobody lives in adds none.`;
  sf.rows = rows;
  sf.searches = searches;
  steps.push(sf);
  return steps;
}

const docChips = (d: Doc) => [`born_in [${d.born_in.map(L).join(", ")}]`, `lives_in [${d.lives_in.map(L).join(", ")}]`];

function documentSteps(): Step[] {
  const steps: Step[] = [];
  const s0 = blank();
  s0.phase = "not started";
  s0.result = "no documents read";
  s0.text = `Each person is one document whose born_in and lives_in arrays hold the whole chain of locations, copied in when the document was written. The query reads every document and tests array membership; it needs no join and no recursion.`;
  steps.push(s0);
  const docs = documents();
  const matched: number[] = [];
  const rejected: number[] = [];
  docs.forEach((d, i) => {
    const s = blank();
    const bornOk = d.born_in.includes(USA);
    const livesOk = d.lives_in.includes(EUROPE);
    const ok = bornOk && livesOk;
    (ok ? matched : rejected).push(d.person);
    s.phase = `${L(d.person)}, ${i + 1} of ${docs.length}`;
    s.working = docChips(d);
    s.frontier = [d.person];
    s.chain = [...new Set([...d.born_in, ...d.lives_in])];
    s.matched = [...matched];
    s.rejected = [...rejected];
    s.result = `matches so far: ${matched.length ? matched.map(L).join(", ") : "none"}`;
    const why = ok
      ? `born_in contains USA and lives_in contains Europe, so ${L(d.person)} matches.`
      : !bornOk
        ? `born_in does not contain USA, so ${L(d.person)} does not match.`
        : `lives_in does not contain Europe, so ${L(d.person)} does not match.`;
    s.text = `Read ${L(d.person)}'s document: ${why}`;
    s.docs = i + 1;
    steps.push(s);
  });
  const sf = blank();
  sf.phase = "done";
  sf.working = matched.map(L);
  sf.result = `answer = ${set(matched)}`;
  sf.matched = matched;
  sf.rejected = rejected;
  sf.docs = docs.length;
  sf.text = `${plural(docs.length, "document")} read, one per person, and no edges. The cost has moved to writes: moving Idaho to another country, or renaming the UK, rewrites every document whose arrays contain it.`;
  steps.push(sf);
  return steps;
}

export function run(mode: Mode): Step[] {
  return mode === "forward" ? forwardSteps() : mode === "document" ? documentSteps() : backwardSteps();
}

/** How an evaluation used one edge: the iteration that followed it ("J" for the final joins) and how many rows crossed it. */
export interface Mark {
  iter: number | "J";
  rows: number;
}

/**
 * The edges each graph evaluation follows, read off the same layers the
 * evaluation computes. From the locations: a within edge is marked with the
 * iteration of in_usa or in_europe whose index search returned it, and a
 * born_in or lives_in edge with J, for the joins with the people. From the
 * people: a born_in or lives_in edge is read by the seed scan (iteration 0)
 * and a within edge by the iteration whose rows crossed it, as many times as
 * rows crossed it.
 */
export function edgeMarks(mode: "backward" | "forward"): Map<number, Mark> {
  const marks = new Map<number, Mark>();
  const add = (i: number, iter: number | "J") => {
    const m = marks.get(i);
    if (m) m.rows += 1;
    else marks.set(i, { iter, rows: 1 });
  };
  if (mode === "backward") {
    for (const root of [USA, EUROPE]) subtreeLayers(root).via.forEach((edges, k) => edges.forEach((i) => add(i, k)));
    const inUsa = subtreeLayers(USA).layers.flat();
    const inEurope = subtreeLayers(EUROPE).layers.flat();
    for (const i of [...peopleInto(inUsa, "born_in").via, ...peopleInto(inEurope, "lives_in").via]) add(i, "J");
  } else {
    upwardLayers().via.forEach((edges, k) => edges.forEach((i) => add(i, k)));
  }
  return marks;
}

/** The vertices an evaluation reaches: the subtrees' members and the people, or every vertex an upward row passes. */
export function reached(mode: "backward" | "forward"): number[] {
  const out = new Set<number>();
  for (const [i] of edgeMarks(mode)) {
    out.add(EDGES[i].tail);
    out.add(EDGES[i].head);
  }
  if (mode === "backward") {
    out.add(USA);
    out.add(EUROPE);
  }
  return [...out].sort((a, b) => a - b);
}

/** Layout of the drawing, in viewBox units. */
export const VIEW_W = 640;
export const VIEW_H = 360;
export const ROW_Y = [26, 90, 154, 218, 334];
export const BOX_W = 112;
export const BOX_H = 30;
