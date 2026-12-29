import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { type Rule, SLOTS, play } from "./model.ts";
import { SEED, render, score } from "./render.ts";

const file = new URL("../../../../../../../content/systems/networks/2-direct-links/multiple-access-harness/slotted.json", import.meta.url);
const ref = JSON.parse(readFileSync(file, "utf8"));

test("the figure and the note's Python listing give the same slots", () => {
  assert.equal(ref.traces.length, 40);
  for (const t of ref.traces) {
    const c = play(t.rule as Rule, t.seed);
    assert.equal(c.sounds.join(""), t.sounds, `${t.rule} ${t.seed}`);
    assert.deepEqual(c.waiting, t.waiting);
  }
});

test("told the count n, a slot delivers with chance (1 - 1/n)^(n-1)", () => {
  let got = 0;
  let want = 0;
  let slots = 0;
  for (let s = 1; s <= 2000; s++) {
    const c = play("told", s);
    c.waiting.forEach((n, i) => {
      if (n < 10) return;
      slots++;
      got += c.sounds[i] === 1 ? 1 : 0;
      want += (1 - 1 / n) ** (n - 1);
    });
  }
  assert.ok(slots > 50000);
  assert.ok(Math.abs(got - want) / slots < 0.008, `${got / slots} ${want / slots}`);
});

test("the crowd on the page is a typical one", () => {
  for (const r of ["fixed", "estimate", "backoff"] as const) {
    const left = play(r, SEED).stations.length;
    assert.ok(Math.abs(left - ref.averages[r].left_median) <= 2, `${r} ${left}`);
  }
});

test("every slot and station is accounted for", () => {
  for (const r of ["fixed", "estimate", "backoff", "told"] as const)
    for (let s = 1; s < 50; s++) {
      const c = play(r, s);
      assert.equal(c.sounds.length, SLOTS);
      assert.equal(c.delivered + c.stations.length, c.arrived);
    }
});

test("the built markup states the run it draws", () => {
  assert.ok(render().includes(score(play("fixed", SEED), false)));
});
