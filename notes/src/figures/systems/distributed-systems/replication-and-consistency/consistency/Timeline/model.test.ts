import assert from "node:assert/strict";
import { test } from "node:test";
import { GAP, SPAN, boards, links, opening, order, place, range, recorded, run, solved, story, type Board, type Rule, type RunName } from "./model.ts";
import { render, ONE_LINE } from "./render.ts";

const RUNS: RunName[] = ["checked", "local", "anywhere"];
const RULES: Rule[] = ["clock", "own", "each"];

function* permutations<T>(xs: T[]): Generator<T[]> {
  if (!xs.length) yield [];
  for (let i = 0; i < xs.length; i++) for (const rest of permutations([...xs.slice(0, i), ...xs.slice(i + 1)])) yield [xs[i], ...rest];
}

/** The fewest wrong reads any allowed arrangement leaves, over all orders. */
function fewest(b: Board, rule: Rule): number {
  let best = Infinity;
  for (const seq of permutations(b.ops)) {
    const at: Board["at"] = {};
    let ok = true;
    if (rule === "clock") {
      let t = -1;
      for (const o of seq) {
        t = Math.max(t + 1e-6, o.start);
        if (t > o.end) ok = false;
        at[o.id] = t;
      }
    } else {
      seq.forEach((o, i) => (at[o.id] = i + 1));
      ok = links(b.ops, rule).every(([x, y]) => at[x] < at[y]);
    }
    if (ok) best = Math.min(best, story({ ...b, at }).wrong.length);
  }
  return best;
}

test("an arrangement exists exactly when explain.py finds an order", () => {
  for (const name of RUNS)
    for (const rule of RULES) {
      const left = boards(name, rule).map((b) => fewest(b, rule));
      assert.equal(left.every((n) => n === 0), recorded(name)[rule], `${name} ${rule}`);
    }
});

test("one wrong read is the best that can be done where no order exists", () => {
  assert.equal(fewest(boards("local", "clock")[0], "clock"), 1);
  assert.equal(fewest(boards("anywhere", "own")[0], "own"), 1);
});

test("the middle of the bars leaves exactly one wrong read", () => {
  for (const [name, rule] of [["checked", "clock"], ["local", "clock"], ["anywhere", "own"], ["anywhere", "each"]] as const)
    assert.equal(boards(name, rule).reduce((n, b) => n + story(b).wrong.length, 0), 1, `${name} ${rule}`);
});

test("a figure opens with every read right wherever that is possible", () => {
  const wrong = (n: RunName, r: Rule) => opening(n, r).reduce((k, b) => k + story(b).wrong.length, 0);
  assert.deepEqual([wrong("checked", "clock"), wrong("local", "clock"), wrong("local", "own"), wrong("anywhere", "own"), wrong("anywhere", "each")], [0, 1, 0, 1, 0]);
});

test("the arrangements the text shows are allowed and right", () => {
  let n = 0;
  for (const name of RUNS)
    for (const rule of RULES) {
      const bs = solved(name, rule);
      if (!bs) continue;
      n++;
      for (const b of bs) {
        assert.equal(story(b).wrong.length, 0, `${name} ${rule}`);
        for (const o of b.ops) {
          const [lo, hi] = range(b, o, rule);
          assert.ok(b.at[o.id] >= lo && b.at[o.id] <= hi, `${name} ${rule} ${o.who} ${o.kind} ${o.place}`);
        }
      }
    }
  assert.equal(n, 3);
});

test("the run that asks the leader has two explanations: either write first", () => {
  const b = boards("checked", "clock")[0];
  const late = place(b, 3, 45, "clock");
  assert.deepEqual(order(late).map((o) => o.place), ["café", "park", "park", "pier"]);
  assert.equal(story(late).wrong.length, 0);
  const early = place(b, 3, 17, "clock");
  assert.deepEqual(order(early).map((o) => o.place), ["café", "pier", "park", "park"]);
  assert.equal(story(early).wrong.length, 0);
});

test("only Ana's read has to leave its bar in the local run", () => {
  const [b] = solved("local", "own")!;
  const out = b.ops.filter((o) => b.at[o.id] < o.start || b.at[o.id] > o.end);
  assert.deepEqual(out.map((o) => `${o.who} ${o.kind}`), ["Ana saw"]);
});

test("from the log order in the local run, only Ana's read can be moved to put it right", () => {
  const [b] = boards("local", "own");
  const works = new Set<string>();
  for (const o of b.ops)
    for (let t = 0; t <= SPAN; t += 0.25) {
      const c = place(b, o.id, t, "own");
      if (!story(c).wrong.length) {
        works.add(`${o.who} ${o.kind}`);
        assert.ok(c.at[o.id] <= c.at[2]);
      }
    }
  assert.deepEqual([...works], ["Ana saw"]);
  const [d] = solved("local", "own")!;
  assert.deepEqual(b.ops.filter((o) => Math.abs(b.at[o.id] - d.at[o.id]) > 0.2).map((o) => o.id), [1]);
});

test("the shared runs start from the order of the bars or the log", () => {
  const opens = (n: RunName, r: Rule) => order(boards(n, r)[0]).map((o) => `${o.who} ${o.kind}`);
  assert.deepEqual(opens("checked", "clock"), ["Ben saw", "Ana set", "Cleo set", "Ben saw"]);
  assert.deepEqual(opens("local", "clock"), opens("local", "own"));
});

test("a client of its own ends at another place", () => {
  const ends = solved("anywhere", "each")!.map((b) => [b.whose, story(b).spells.at(-1)!.place]);
  assert.deepEqual(ends, [["Ben", "pier"], ["Cleo", "park"]]);
});

test("random drags never leave the allowed range or break an order", () => {
  let seed = 5;
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (const name of RUNS)
    for (const rule of RULES)
      for (let b of boards(name, rule))
        for (let i = 0; i < 400; i++) {
          const o = b.ops[Math.floor(rand() * b.ops.length)];
          b = place(b, o.id, rand() * 80 - 10, rule);
          for (const x of b.ops) assert.ok(b.at[x.id] >= 0 && b.at[x.id] <= SPAN);
          if (rule === "clock") for (const x of b.ops) assert.ok(b.at[x.id] >= x.start && b.at[x.id] <= x.end);
          for (const [p, q] of links(b.ops, rule)) assert.ok(b.at[p] + GAP <= b.at[q] + 1e-9, `${name} ${rule}`);
        }
});

test("links repeat own_order and causes from explain.py on these runs", () => {
  for (const name of RUNS) {
    const ops = run(name);
    for (const [a, b] of links(ops, "own")) assert.ok(ops[a].who === ops[b].who && ops[a].end < ops[b].start);
  }
  assert.equal(links(run("anywhere"), "each").length, 4);
});

test("markup is built for every opening state", () => {
  for (const name of RUNS) assert.match(render(name, name === "anywhere" ? ["own", "each"] : name === "local" ? ["clock", "own"] : ["clock"]), new RegExp(ONE_LINE));
});
