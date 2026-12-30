import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { LOG } from "../flights.ts";
import { run } from "./model.ts";

const COMMANDS = (field: number) => [`awk '{print $${field}}'`, "sort", "uniq -c", "sort -r -n", "head -n 5"];
const shell = (stages: string[], log: string[]): string[] =>
  execFileSync("bash", ["-c", stages.join(" | ")], { input: log.join("\n") + "\n", env: { ...process.env, LC_ALL: "C" } })
    .toString()
    .split("\n")
    .slice(0, -1)
    .map((l) => l.trimStart());

test("the pipeline prints what the real tools print, for every field and every set of stages", () => {
  for (const field of [3, 6, 7])
    for (let mask = 0; mask < 16; mask++) {
      const out = [1, 2, 3, 4].filter((i) => mask & (1 << (i - 1)));
      const text = run(LOG, { field, out });
      const stages = COMMANDS(field).filter((_, i) => !out.includes(i));
      assert.deepEqual(text[4], shell(stages, LOG), `field ${field} without ${out}`);
    }
});

test("the claims in the text", () => {
  assert.equal(run(LOG, { field: 7, out: [] })[4][0], "3 ATL");
  const wrong = run(LOG, { field: 7, out: [1] });
  assert.equal(wrong[4][0], "2 IAH");
  assert.equal(wrong[2].filter((l) => l === "1 ATL").length, 3);
});
