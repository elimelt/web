import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };

const raw = new URL("../../../../../../../content/ml/training-systems/distributed/pipeline-schedules/raw/", import.meta.url);
type Rank = { t_start: number; t_end: number; events: [string, number, number, number, number][] };

test("the bars are the median step of each recording, averaged over the four processes", () => {
  for (const [name, file] of [["1F1B", "run-1f1b-m16.json"], ["ZB-H1", "run-zb1p-m16.json"]] as const) {
    const { runs } = JSON.parse(readFileSync(new URL(file, raw), "utf8")) as { runs: Rank[][] };
    const steps = runs[0].map((_, k) => Math.max(...runs.map((r) => r[k].t_end)) - Math.min(...runs.map((r) => r[k].t_start)));
    const k = steps.indexOf([...steps].sort((a, b) => a - b)[steps.length >> 1]);
    const mean = (own: (job: string) => boolean) => runs.reduce((sum, r) => sum + r[k].events.filter((e) => own(e[0])).reduce((s, e) => s + e[4] - e[3], 0), 0) / runs.length;
    const forward = mean((j) => j === "F");
    const backward = mean((j) => j !== "F");
    for (const [part, ms] of Object.entries({ forward, backward, waiting: steps[k] - forward - backward })) {
      assert.ok(Math.abs(data[name][part as "forward"] - ms) < 0.06, `${name} ${part} ${ms}`);
    }
  }
});
