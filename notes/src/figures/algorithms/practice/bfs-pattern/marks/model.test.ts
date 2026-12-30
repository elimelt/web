import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PUZZLES, best, enough, search } from "./model.ts";

const folder = new URL("../../../../../../content/algorithms/practice/bfs-pattern-experiments/", import.meta.url);
interface Reference {
  best: number;
  choices: { steps: number | null; cells: Record<string, number> }[];
}
const { puzzles } = JSON.parse(readFileSync(new URL("reference.json", folder), "utf8")) as { puzzles: Record<string, Reference> };

for (const p of PUZZLES) {
  test(`${p.id}: the answers and the marks of the Python file`, () => {
    assert.equal(best(p), puzzles[p.id].best);
    p.choices.forEach((_, i) => {
      const got = search(p, i);
      const want = puzzles[p.id].choices[i];
      assert.equal(got.steps, want.steps);
      assert.deepEqual(Object.fromEntries(got.made), want.cells);
      assert.equal(got.total, Object.values(want.cells).reduce((a, b) => a + b));
    });
  });
}

test("which choices the text calls right and wrong", () => {
  const verdicts = PUZZLES.map((p) => p.choices.map((_, i) => search(p, i).steps === best(p)));
  assert.deepEqual(verdicts, [[false, false, true], [false, true, true], [false, true, true]]);
  for (const p of PUZZLES) {
    const totals = p.choices.map((_, i) => search(p, i).total);
    assert.ok(totals.slice(enough(p) + 1).every((n) => n > totals[enough(p)]));
  }
});
