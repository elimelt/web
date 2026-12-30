import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import data from "./data.json" with { type: "json" };
import { HIGH, LOW, ROWS, label, place, result } from "./model.ts";

const here = "../../../../../../../content/systems/scheduling/0-foundations/queueing-lab/five_changes.json";
const python = JSON.parse(readFileSync(new URL(here, import.meta.url), "utf8"));

test("the drawn numbers are the script's", () => {
  const at = { p50: 0.5, p99: 0.99, p999: 0.999 };
  const workers = { today: 16, more: 20 };
  for (const kind of ["rare", "smooth"] as const)
    for (const [c] of ROWS)
      for (const k of ["p50", "p99", "p999"] as const) {
        const simulated = python.changes[kind][c][k];
        let want = simulated.mean;
        if (c === "today" || c === "more") {
          // Own queues have exact answers, and the simulation should be near them.
          const w = workers[c];
          want = kind === "rare" ? python.buying[w][k] : (-Math.log(1 - at[k]) * python.mean_ms) / (1 - 12.8 / w);
          assert.ok(Math.abs(simulated.mean - want) < 2 * simulated.ci95 + 0.01, `${kind} ${c} ${k}`);
        }
        assert.ok(Math.abs(data[kind][c][k] - want) < 0.006, `${kind} ${c} ${k}`);
      }
});

test("the scale runs from 0 to 100% and holds every result", () => {
  assert.deepEqual([place(LOW), place(HIGH), place(LOW / 2), place(HIGH * 2)], [0, 100, 0, 100]);
  for (const kind of ["rare", "smooth"] as const) for (const [c] of ROWS) assert.ok(result(kind, c).p50 > LOW && result(kind, c).p999 < HIGH);
});

test("without the long requests only round robin has a higher p99", () => {
  assert.deepEqual(ROWS.filter(([c]) => result("smooth", c).p99 > result("rare", c).p99).map(([c]) => c), ["turns"]);
});

test("labels keep two digits", () => {
  assert.equal(label(5.09), "5.1");
  assert.equal(label(123.6), "124");
});
