import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FLOOR, GPUS, MICROBATCHES, byRule, oneForwardOneBackward, zbH1, zbH1Jobs, type Run } from "./model.ts";

const dir = new URL("../../../../../../../content/ml/training-systems/distributed/pipeline-schedules/", import.meta.url);
const json = (name: string) => JSON.parse(readFileSync(new URL(name, dir), "utf8"));

function valid(run: Run, whole = false) {
  const at = new Map(run.ops.map((o) => [`${o.job}${o.gpu}.${o.mb}`, o]));
  assert.equal(at.size, GPUS * MICROBATCHES * (whole ? 2 : 3));
  for (const o of run.ops) {
    const after = (key: string) => assert.ok(at.get(key)!.end <= o.start, `${o.job}${o.gpu}.${o.mb} before ${key}`);
    if (o.job === "F" && o.gpu) after(`F${o.gpu - 1}.${o.mb}`);
    if (o.job === "W") after(`I${o.gpu}.${o.mb}`);
    if (o.job === "I" || o.job === "B") {
      after(`F${o.gpu}.${o.mb}`);
      if (o.gpu < GPUS - 1) after(`${o.job}${o.gpu + 1}.${o.mb}`);
    }
    for (const q of run.ops) if (q !== o && q.gpu === o.gpu) assert.ok(q.end <= o.start || q.start >= o.end, "one job at a time");
  }
}

test("every rule and limit ends when rule.py says, holding as much", () => {
  for (const [key, [end, held]] of Object.entries(json("rule.json")) as [string, [number, number[]]][]) {
    const [order, limit] = key.split(" ");
    const run = key === "1f1b" ? oneForwardOneBackward() : byRule(order, Number(limit));
    valid(run, key === "1f1b");
    assert.equal(run.end, end, key);
    assert.deepEqual(run.held, held, key);
  }
});

test("ZB-H1 is the list PyTorch ran, and reaches the floor with four held", () => {
  const { actions } = json("raw/run-zb1p-m8.json");
  for (let g = 0; g < GPUS; g++) assert.deepEqual(zbH1Jobs(g).map(([j, mb]) => `${g}${j}${mb}`), actions[g]);
  const run = zbH1();
  valid(run);
  assert.equal(run.end, FLOOR);
  assert.deepEqual(run.held, [4, 4, 4, 4]);
});

test("what the text says of the rows", () => {
  const when = (run: Run, job: string, gpu: number, mb: number) => run.ops.find((o) => o.job === job && o.gpu === gpu - 1 && o.mb === mb - 1)!;
  const last = (run: Run) => [1, 2, 3, 4].map((g) => Math.max(...run.ops.filter((o) => o.gpu === g - 1).map((o) => o.end)));
  const best = byRule("IFW", 8);
  assert.equal(FLOOR, 27);
  assert.deepEqual(last(best), [24, 25, 26, 27]);
  assert.equal(when(best, "I", 4, 8).end, 19);
  assert.equal(when(best, "I", 1, 1).start, 7);
  assert.deepEqual(best.ops.filter((o) => o.gpu === 3 && o.start >= 19).map((o) => o.job).join(""), "W".repeat(8));
  assert.equal(when(byRule("IWF", 8), "I", 4, 8).end, 26);
  const forwardFirst = byRule("FIW", 8);
  assert.deepEqual([when(forwardFirst, "F", 1, 8).end, when(forwardFirst, "I", 1, 1).start], [8, 14]);
  assert.deepEqual(last(oneForwardOneBackward()), [33, 31, 29, 27]);
});
