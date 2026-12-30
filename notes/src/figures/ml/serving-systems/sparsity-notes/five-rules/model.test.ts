import assert from "node:assert/strict";
import { test } from "node:test";
import masks from "../../../../../../content/ml/serving-systems/sparsity-notes-experiments/masks.json" with { type: "json" };
import { computed, held, METHODS, returns, T } from "./model.ts";
import { render } from "./render.ts";

const by = (id: string) => METHODS.find((m) => m.id === id)!;

test("every rule reads what the NumPy replay reads", () => {
  for (const [id, rows] of Object.entries(masks)) {
    const mine = by(id).reads.map((r) => Array.from({ length: T }, (_, i) => (r.includes(i) ? "1" : "0")).join(""));
    assert.deepEqual(mine, rows, id);
  }
});

test("keys are dropped only where no later query reads them again", () => {
  for (const m of METHODS) if (!m.keeps) assert.equal(returns(m.reads), false, m.id);
  // The two that look at the query do come back to a key they skipped.
  assert.ok(returns(by("scfa").reads) && returns(by("quest").reads));
});

test("counts match the closed forms", () => {
  assert.equal(computed(by("full")), (T * (T + 1)) / 2);
  const capped = Array.from({ length: T }, (_, t) => Math.min(t + 1, 8)).reduce((a, b) => a + b, 0);
  for (const id of ["sparsek", "moa", "h2o"]) assert.equal(computed(by(id)), capped, id);
  for (const id of ["sparsek", "moa", "h2o"]) assert.equal(held(by(id)), 8);
  assert.ok(by("quest").reads.every((r) => r.length <= 8));
});

test("the drawing hatches every skipped cell of the three that drop keys, and no other", () => {
  const panels = render().split("<strong>").slice(1);
  METHODS.forEach((m, i) => {
    const hatched = panels[i]!.match(/class="hatch" d="([^"]*)"/)?.[1]!.match(/M/g)?.length ?? 0;
    assert.equal(hatched, m.keeps ? 0 : (T * (T + 1)) / 2 - computed(m), m.id);
  });
});
