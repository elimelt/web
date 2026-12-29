import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { HI, LO, PICKS, dueFirst, furthestBehind, rule, why } from "./model.ts";

const EXP = new URL("../../../../../../../content/systems/operating-systems/kernels-and-processes/linux-scheduler-internals-experiments/", import.meta.url).pathname;

test("the figure's data is what export_picks.py writes from the log", () => {
  const out = execFileSync("python3", [`${EXP}export_picks.py`], { encoding: "utf8" });
  assert.deepEqual(PICKS, JSON.parse(out));
});
test("the rule names the task the kernel ran, eight times out of eight", () => {
  assert.equal(PICKS.length, 8);
  for (const p of PICKS) assert.equal(rule(p), p.run);
});
test("the two habits the page scores", () => {
  assert.equal(PICKS.filter((p) => furthestBehind(p) === p.run).length, 4);
  assert.equal(PICKS.filter((p) => dueFirst(p) === p.run).length, 5);
});
test("V is the plain mean, since the weights are equal", () => {
  for (const p of PICKS) {
    const v = Object.values(p.tasks).map((t) => t[0]);
    assert.ok(Math.abs(v.reduce((a, b) => a + b, 0) / v.length - p.V) < 0.002);
  }
});
test("everything fits the axis and every guess gets a reason", () => {
  for (const p of PICKS)
    for (const [n, [v, d]] of Object.entries(p.tasks)) {
      assert.ok(v > LO && d < HI);
      assert.match(why(p, n as never), /kernel/);
    }
});
test("the printed counts are those of the replay", () => {
  const text = readFileSync(`${EXP}replay.txt`, "utf8");
  const sum = (re: RegExp) => [...text.matchAll(re)].reduce((a, m) => a + Number(m[1]), 0);
  assert.equal(sum(/, (\d+) clear/g), 7922);
  assert.equal(sum(/clear, (\d+) of those/g), 7886);
  assert.equal(sum(/lowest v: (\d+)/g), 7325);
  assert.equal(sum(/earliest deadline: (\d+)/g), 6392);
});
