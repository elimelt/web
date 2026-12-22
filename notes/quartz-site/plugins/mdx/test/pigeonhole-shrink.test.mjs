// Checks the pigeonhole shrink model exhaustively: for every placement of
// n + 1 balls into n bins with n <= 6, and for every sequence of set-aside
// choices, the bin the recursion returns holds at least 2 balls in the
// original placement, each level keeps m balls in m bins (the instance of
// P(m)), and the levels follow the case the proof prescribes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/pigeonhole-shrink/model.ts");
const r = await load("components/pigeonhole-shrink/render.ts");

/** Every way to write `total` as an ordered sum of `parts` non-negative integers. */
function* compositions(total, parts) {
  if (parts === 1) {
    yield [total];
    return;
  }
  for (let first = 0; first <= total; first++) for (const rest of compositions(total - first, parts - 1)) yield [first, ...rest];
}

const binomial = (n, k) => {
  let x = 1;
  for (let i = 1; i <= k; i++) x = (x * (n - k + i)) / i;
  return Math.round(x);
};

function checkTrace(placement, trace) {
  const n = placement.length;
  // Reference: the returned bin is one that holds two or more balls.
  assert.ok(placement[trace.found] >= 2, `bin ${trace.found} of ${placement} holds ${placement[trace.found]}`);
  assert.ok(trace.levels.length >= 1 && trace.levels.length <= n);
  trace.levels.forEach((l, d) => {
    const balls = l.counts.reduce((a, b) => a + b, 0);
    assert.equal(l.bins.length, n - d, "each level drops exactly one bin");
    assert.equal(balls, l.bins.length + 1, "each level is an instance of P(m): m + 1 balls in m bins");
    assert.deepEqual(l.bins, placement.map((_, i) => i).slice(d));
    const c = l.counts[0];
    const expected = l.bins.length === 1 ? "base" : c >= 2 ? "two" : c === 1 ? "one" : "empty";
    assert.equal(l.kind, expected);
    if (l.kind === "empty") assert.ok(l.bins.slice(1).includes(l.setAside));
  });
  const last = trace.levels.at(-1);
  assert.equal(last.bins[0], trace.found);
  assert.ok(last.counts[0] >= 2, "the returned bin holds two balls in the last instance");
}

test("every placement for n <= 6 returns a bin with at least two balls", () => {
  for (let n = 1; n <= 6; n++) {
    let count = 0;
    for (const placement of compositions(n + 1, n)) {
      checkTrace(placement, m.shrink(placement));
      count++;
    }
    assert.equal(count, binomial(2 * n, n - 1), `C(2n, n-1) placements for n = ${n}`);
  }
});

test("any choice of set-aside ball still ends on a crowded bin", () => {
  // Enumerate every choice sequence: at each empty level, any bin that still has a ball.
  let runs = 0;
  for (let n = 1; n <= 5; n++) {
    for (const placement of compositions(n + 1, n)) {
      const explore = (choices) => {
        const trace = m.shrink(placement, choices);
        checkTrace(placement, trace);
        runs++;
        const d = trace.levels.findIndex((l, i) => l.kind === "empty" && i >= choices.length);
        if (d < 0) return;
        // Counts at level d do not depend on the choice made there.
        const l = trace.levels[d];
        const prefix = trace.levels.slice(0, d).map((x) => x.setAside);
        for (let k = 1; k < l.bins.length; k++) {
          if (l.counts[k] === 0) continue;
          const next = [...prefix, l.bins[k]];
          explore(next);
        }
      };
      explore([]);
    }
  }
  assert.ok(runs > 1000, `explored ${runs} runs`);
});

test("a move keeps n + 1 balls and the default placements are valid", () => {
  for (let n = 1; n <= 6; n++) {
    const p = m.defaultPlacement(n);
    assert.equal(p.length, n);
    assert.equal(p.reduce((a, b) => a + b, 0), n + 1);
  }
  assert.deepEqual(m.move([1, 0, 2], 2, 1), [1, 1, 1]);
  assert.deepEqual(m.move([1, 0, 3], 1, 0), [1, 0, 3], "an empty bin gives nothing");
  assert.throws(() => m.shrink([1, 1]));
  // The opening placement for n = 5 passes through all three cases.
  const kinds = m.shrink(m.defaultPlacement(5)).levels.map((l) => l.kind);
  assert.deepEqual(kinds, ["one", "empty", "two"]);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="pigeonhole-shrink"/);
  const controls = html.match(/<(button|select)\b[^>]*>/g);
  assert.ok(controls.length >= 6 + 5);
  for (const c of controls) assert.match(c, /\bdisabled\b/, c);
  assert.equal((html.match(/class="pigeonhole-shrink-level"/g) || []).length, 3);
  assert.match(html, /returns b3: 2 balls/);
  assert.doesNotMatch(html, /undefined|NaN/);
  // A prop picks the number of bins.
  assert.match(r.render({ bins: 3 }), /data-bins="3"/);
});
