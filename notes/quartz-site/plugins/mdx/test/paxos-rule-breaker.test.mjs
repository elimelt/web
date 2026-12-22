// Checks the Paxos rule breaker's model checker against an independent one:
// check.py, a separate Python implementation of the same configuration (in
// content/.../paxos-made-simple-paxos-rule-breaker/), whose output is the
// fixture. For every rule setting the two must agree on the number of states
// within the shortest violation (or all reachable states) and on the length
// of the shortest run that chooses two values, and every Python run must
// replay step by step in the TypeScript model and end with two values chosen.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/paxos-rule-breaker/model.ts");
const fixture = JSON.parse(
  readFileSync(new URL("../../../../content/systems/distributed-systems/consensus-and-commit/paxos-made-simple-paxos-rule-breaker/fixture.json", import.meta.url), "utf8"),
);

const rulesFor = (off) => Object.fromEntries(m.RULES.map((r) => [r.id, !off.includes(r.id)]));
const toAction = ([kind, x, b, v]) => (kind === "1b" ? { kind, a: x, b } : kind === "2a" ? { kind, p: x, b, v } : { kind, a: x, b, v });

for (const row of fixture) {
  const name = row.off.length ? `without ${row.off.join(", ")}` : "with every rule";
  test(`${name}: state count and shortest violation match check.py`, () => {
    const r = m.search(rulesFor(row.off));
    assert.equal(r.states, row.states);
    assert.equal(r.depth, row.shortest);
    assert.equal(r.violation, row.shortest !== null);
    if (r.violation) {
      assert.equal(r.trace.length, row.shortest);
      const steps = m.replay(r.trace, r.rules);
      assert.ok(m.twoValues(steps.at(-1).after, r.rules));
      // Some step breaks the rule that was switched off.
      for (const off of row.off) assert.ok(steps.some((s) => s.broken.includes(off)), `no step breaks ${off}`);
    }
  });
  if (row.trace) {
    test(`${name}: check.py's run replays in the TypeScript model`, () => {
      const rules = rulesFor(row.off);
      const steps = m.replay(row.trace.map(toAction), rules);
      assert.ok(m.twoValues(steps.at(-1).after, rules));
      assert.ok(!steps.slice(0, -1).some((s) => m.twoValues(s.after, rules)));
      // The same run is refused by the full protocol at some step.
      assert.throws(() => m.replay(row.trace.map(toAction), m.ALL_ON));
    });
  }
}

test("with every rule on, no reachable state has two values chosen, and the witness run chooses one value twice", () => {
  const r = m.search(m.ALL_ON);
  assert.equal(r.violation, false);
  const steps = m.replay(r.trace, m.ALL_ON);
  const chosen = m.chosen(steps.at(-1).after, m.ALL_ON);
  assert.ok(new Set(chosen.map((c) => c.b)).size > 1);
  assert.equal(new Set(chosen.map((c) => c.v)).size, 1);
  assert.ok(steps.some((s) => s.forced));
});

test("switching off more rules never lengthens the shortest violation", () => {
  const single = Object.fromEntries(fixture.filter((r) => r.off.length === 1).map((r) => [r.off[0], r.shortest]));
  for (const [x, y] of [["promise", "p2c"], ["majority", "unique"], ["highest", "promise"]]) {
    const r = m.search(rulesFor([x, y]));
    assert.ok(r.violation);
    assert.ok(r.depth <= Math.min(single[x], single[y]));
  }
});

test("render returns the finished figure with its controls disabled", async () => {
  const { render } = await load("components/paxos-rule-breaker/render.ts");
  const html = render({});
  assert.match(html, /^<figure class="paxos-rule-breaker"/);
  assert.equal((html.match(/<input type="checkbox"/g) || []).length, 5);
  assert.equal((html.match(/ disabled>/g) || []).length, 5);
  assert.match(html, /173,824 reachable states/);
  assert.equal((html.match(/<svg class="paxos-rule-breaker-svg /g) || []).length, 2);
  const initial = JSON.parse(html.match(/data-initial="([^"]*)"/)[1].replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"));
  assert.equal(initial.states, 173824);
});
