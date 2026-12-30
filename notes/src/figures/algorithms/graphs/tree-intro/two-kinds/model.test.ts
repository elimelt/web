import assert from "node:assert/strict";
import { test } from "node:test";
import { DOTS, START, ledger, parse, toggle, totals, type Line } from "./model.ts";
import { AT, render } from "./render.ts";

const PAIRS: Line[] = [...DOTS].flatMap((u, i) => [...DOTS.slice(i + 1)].map((v) => u + v));
const graph = (mask: number) => PAIRS.filter((_, k) => (mask >> k) & 1);

/** Pieces by flood fill, and a loop by peeling off dots with one line: neither looks at the order. */
function reference(lines: Line[]) {
  const seen = new Set<string>();
  let pieces = 0;
  for (const d of DOTS) {
    if (seen.has(d)) continue;
    pieces += 1;
    const todo = [d];
    while (todo.length) {
      const u = todo.pop()!;
      if (seen.has(u)) continue;
      seen.add(u);
      for (const l of lines) if (l.includes(u)) todo.push(l.replace(u, ""));
    }
  }
  let rest = lines;
  for (;;) {
    const kept = rest.filter((l) => [...l].every((d) => rest.filter((x) => x.includes(d)).length > 1));
    if (kept.length === rest.length) return { pieces, loop: rest.length > 0 };
    rest = kept;
  }
}

test("all 32,768 graphs on six dots: pieces, loops and the count agree with the reference", () => {
  let trees = 0;
  let neither = 0;
  for (let mask = 0; mask < 1 << PAIRS.length; mask++) {
    const lines = graph(mask);
    const { pieces, closers } = totals(lines);
    const ref = reference(lines);
    assert.equal(pieces, ref.pieces);
    assert.equal(closers > 0, ref.loop);
    assert.equal(DOTS.length - lines.length, pieces - closers);
    if (lines.length !== 5) continue;
    if (pieces === 1 && !ref.loop) trees += 1;
    else if (pieces > 1 && ref.loop) neither += 1;
    else assert.fail(`${lines} fails at only one`);
  }
  assert.deepEqual([trees, neither], [1296, 1707]);
});

test("the order changes which lines are closers, not how many", () => {
  const back = [...START].reverse();
  assert.deepEqual([totals(back).pieces, totals(back).closers], [2, 1]);
  assert.equal(ledger(START).find((s) => !s.joins)!.line, "ac");
  assert.equal(ledger(back).find((s) => !s.joins)!.line, "ab");
  for (let mask = 1; mask < 1 << PAIRS.length; mask += 37) {
    const [one, other] = [totals(graph(mask)), totals(graph(mask).reverse())];
    assert.deepEqual([one.pieces, one.closers], [other.pieces, other.closers]);
  };
});

test("the joiners alone leave the same pieces and no loop", () => {
  for (let mask = 0; mask < 1 << PAIRS.length; mask++) {
    const joiners = ledger(graph(mask)).filter((x) => x.joins).map((x) => x.line);
    assert.deepEqual(reference(joiners), { pieces: totals(graph(mask)).pieces, loop: false });
  }
});

test("two closers can make three cycles", () => {
  const lines = parse("ab bc ac cd ad");
  assert.equal(totals(lines).closers, 2);
  // A set of lines is one cycle if it is connected and every dot on it has two.
  let cycles = 0;
  for (let mask = 1; mask < 1 << 5; mask++) {
    const some = lines.filter((_, k) => (mask >> k) & 1);
    const on = [...new Set(some.join(""))];
    if (on.every((d) => some.filter((l) => l.includes(d)).length === 2) && totals(some).pieces === DOTS.length - on.length + 1) cycles += 1;
  }
  assert.equal(cycles, 3);
});

test("lines toggle, and a state is read from text", () => {
  assert.deepEqual(toggle(toggle(START, "bf"), "bf"), START);
  assert.deepEqual(parse("ba bc ab aa xz"), ["ab", "bc"]);
  assert.deepEqual(parse(""), []);
  assert.deepEqual(totals([]), { pieces: 6, closers: 0 });
});

test("no line runs closer than 25 units to a third dot, so any two can be told apart", () => {
  for (const [u, v] of PAIRS) {
    const [a, b] = [AT[u], AT[v]];
    for (const w of DOTS) {
      if (w === u || w === v) continue;
      const p = AT[w];
      const d = [b[0] - a[0], b[1] - a[1]];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2)));
      assert.ok(Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]) > 25, `${w} on ${u}${v}`);
    }
  }
});

test("the page opens on one loop and two pieces", () => {
  const html = render();
  assert.match(html, /The graph has a cycle and 2 components, so it is not a tree\./);
  assert.equal(html.match(/class="tk-line/g)!.length, 5);
});
