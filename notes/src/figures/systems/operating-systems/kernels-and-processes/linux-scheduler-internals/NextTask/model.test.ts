import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { HI, LO, NAMES, PICKS, SLICE, dueFirst, furthestBehind, rule, turn, why } from "./model.ts";
import { rowsHtml } from "./render.ts";

const EXP = new URL("../../../../../../../content/systems/operating-systems/kernels-and-processes/linux-scheduler-internals-experiments/", import.meta.url).pathname;

test("the figure's data is what export_picks.py writes from the log", () => {
  const out = execFileSync("python3", [`${EXP}export_picks.py`], { encoding: "utf8" });
  assert.deepEqual(PICKS, JSON.parse(out));
});
test("the rule names the task the kernel ran, eight times out of eight", () => {
  assert.equal(PICKS.length, 8);
  for (const p of PICKS) assert.equal(rule(p), p.run);
});
test("two simpler rules match fewer of the eight", () => {
  assert.equal(PICKS.filter((p) => furthestBehind(p) === p.run).length, 4);
  assert.equal(PICKS.filter((p) => dueFirst(p) === p.run).length, 5);
});
test("V is the plain mean, since the weights are equal", () => {
  for (const p of PICKS) {
    const v = Object.values(p.tasks).map((t) => t[0]);
    assert.ok(Math.abs(v.reduce((a, b) => a + b, 0) / v.length - p.V) < 0.002);
  }
});
test("everything fits the axis and every choice gets a reason", () => {
  for (const p of PICKS) {
    for (const [v, d] of Object.values(p.tasks)) assert.ok(v > LO && d < HI);
    assert.match(why(p), /^The kernel ran .*eligible/);
  }
  assert.equal(why(PICKS[0]), "The kernel ran encode. Build is also eligible but has a later deadline. The editor has the earliest deadline but is ahead of its share.");
});
test("a deadline that has passed is printed as passed", () => {
  const passed = PICKS.flatMap((p, k) => NAMES.filter((n) => p.tasks[n] && p.tasks[n]![1] < p.V).map((n) => `${k + 1} ${n}`));
  assert.deepEqual(passed, ["2 editor", "4 editor", "6 editor", "8 editor"]);
  PICKS.forEach((p, k) => assert.equal((rowsHtml(p).match(/deadline at −/g) ?? []).length, passed.some((x) => x.startsWith(`${k + 1} `)) ? 1 : 0));
});
test("a line is as long as the request, or shorter once part of it is used", () => {
  for (const p of PICKS) for (const n of NAMES) if (p.tasks[n]) assert.ok(p.tasks[n]![1] - p.tasks[n]![0] <= SLICE[n] + 0.002);
});
test("every turn ends in one of the ways the page names", () => {
  assert.deepEqual(PICKS.map((p) => p.end), ["used", "slept", "woke", "used", "cut", "used", "cut", "slept"]);
  assert.equal(turn(PICKS[1]), "The editor ran for 0.52 ms and then went to sleep.");
  assert.equal(turn(PICKS[0]), "Encode ran for 3.48 ms. Its request was for 2.1 ms, but the kernel detected the end only at a clock tick.");
  assert.equal(turn(PICKS[3]), "The editor ran for 0.99 ms: after the first 0.5 ms it was still eligible, so it continued.");
  assert.equal(turn(PICKS[5]), "The editor ran for 0.50 ms, across the end of one request and most of the next.");
});
test("the printed counts are those of the replay", () => {
  const text = readFileSync(`${EXP}replay.txt`, "utf8");
  const sum = (re: RegExp) => [...text.matchAll(re)].reduce((a, m) => a + Number(m[1]), 0);
  assert.equal(sum(/, (\d+) clear/g), 7922);
  assert.equal(sum(/clear, (\d+) of those/g), 7886);
  assert.equal(sum(/lowest v: (\d+)/g), 7325);
  assert.equal(sum(/earliest deadline: (\d+)/g), 6392);
});
