import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };

const raw = new URL("../../../../../../../content/ml/training-systems/distributed/pipeline-schedules/raw/", import.meta.url);
type Rank = { t_start: number; t_end: number; events: [string, number, number, number, number][] };

test("the bars are the median step of each recording, averaged over the four processes", () => {
  assert.deepEqual(Object.keys(data), ["4", "8", "16"]);
  for (const [m, pair] of Object.entries(data)) {
    for (const [name, file] of [["1F1B", `run-1f1b-m${m}.json`], ["ZB-H1", `run-zb1p-m${m}.json`]] as const) {
      const { runs } = JSON.parse(readFileSync(new URL(file, raw), "utf8")) as { runs: Rank[][] };
      const steps = runs[0].map((_, k) => Math.max(...runs.map((r) => r[k].t_end)) - Math.min(...runs.map((r) => r[k].t_start)));
      const k = steps.indexOf([...steps].sort((a, b) => a - b)[steps.length >> 1]);
      const mean = (own: (job: string) => boolean) => runs.reduce((sum, r) => sum + r[k].events.filter((e) => own(e[0])).reduce((s, e) => s + e[4] - e[3], 0), 0) / runs.length;
      const forward = mean((j) => j === "F");
      const backward = mean((j) => j !== "F");
      for (const [part, ms] of Object.entries({ forward, backward, waiting: steps[k] - forward - backward })) {
        assert.ok(Math.abs(pair[name][part as "forward"] - ms) < 0.006, `${m} ${name} ${part} ${ms}`);
      }
    }
  }
});

test("what the text says of the recordings", () => {
  const total = (d: Record<string, number>) => d.forward + d.backward + d.waiting;
  const steps = Object.values(data).map((d) => [total(d["1F1B"]), total(d["ZB-H1"])].map(Math.round));
  assert.deepEqual(steps, [[352, 445], [648, 739], [710, 687]]);
  const longer = (part: "forward" | "backward") => Object.values(data).map((d) => Math.round((d["ZB-H1"][part] / d["1F1B"][part] - 1) * 100));
  assert.deepEqual(longer("forward"), [62, 31, 4]);
  assert.equal(longer("backward")[2], 17);
  for (const d of Object.values(data)) assert.ok(d["ZB-H1"].waiting < d["1F1B"].waiting);
});
