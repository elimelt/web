import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AFTER, KERNEL, STOPS, WORK, lateness, rows, score, simulate, type Spec } from "./model.ts";

interface Fixture { tasks: Spec[]; horizon: number; tick0: number; polls: boolean; runs: number[][]; lat: number[][]; fin: number[][] }

const EXP = new URL("../../../../../../../content/systems/operating-systems/kernels-and-processes/linux-scheduler-internals-experiments/", import.meta.url).pathname;

test("80 random schedules match the independent Python simulator, run by run", () => {
  const file = join(mkdtempSync(join(tmpdir(), "linux-scheduler-")), "f.json");
  execFileSync("python3", [`${EXP}gen_fixtures.py`, file]);
  for (const [k, f] of (JSON.parse(readFileSync(file, "utf8")) as Fixture[]).entries()) {
    const r = simulate(f.tasks, f.horizon, f.tick0, f.polls);
    assert.equal(r.runs.length, f.runs.length, `schedule ${k}`);
    r.runs.forEach((x, i) => x.forEach((n, j) => assert.ok(Math.abs(n - f.runs[i][j]) < 0.01, `schedule ${k} run ${i}: ${x} vs ${f.runs[i]}`)));
    for (const [mine, theirs] of [[r.waits, f.lat], [r.finishes, f.fin]])
      mine.forEach((w, i) => {
        assert.equal(w.length, theirs[i].length);
        w.forEach((x, j) => assert.ok(Math.abs(x - theirs[i][j]) < 0.01));
      });
  }
});
test("two tasks that always want the CPU split it by weight, whatever they ask for", () => {
  for (const [nice, share] of [[0, 0.5], [5, 335 / 1359]])
    for (const slice of [100, 20000]) {
      const r = simulate([{ nice: 0, slice: 0, kind: "hog" }, { nice, slice, kind: "hog" }], 20e6);
      const got = r.runs.filter((x) => x[0] === 1).reduce((a, x) => a + x[2] - x[1], 0) / 20e6;
      assert.ok(Math.abs(got - share) < 0.003, `${got} ${share}`);
    }
});
test("the measured numbers are those of summary.json", () => {
  const s = JSON.parse(readFileSync(`${EXP}summary.json`, "utf8")).slicelat;
  for (const [slice, k] of Object.entries(KERNEL)) {
    const m = s[`h2-s${slice === "2100" ? 0 : slice}-w500`];
    assert.equal(k.atOnce, m.fast);
    assert.ok(Math.abs(k.p99 - m.p99 / 1000) < 0.006);
  }
});
test("the model starts as many wakeups at once as the kernel, within two points", () => {
  for (const [slice, k] of Object.entries(KERNEL)) {
    const a = score(Number(slice), true).atOnce;
    assert.ok(Math.abs(a - k.atOnce) < 0.02, `${slice}: ${a} vs ${k.atOnce}`);
  }
});
test("rows show the same wakeups for every slice", () => {
  for (const s of [...STOPS, ...STOPS.map((x) => -x)]) {
    const r = rows(Math.abs(s), s < 0);
    assert.equal(r.length, 20);
    for (const x of r) assert.ok(x.runs.at(-1)![2] > AFTER - 1 && x.done < AFTER);
  }
});
test("an early finish is what the editor owes when it falls asleep, times the three tasks", () => {
  for (const onTime of [false, true])
    for (const s of STOPS) {
      const r = score(s, onTime);
      assert.ok(Math.abs(r.done - 3 * (WORK / 1000 - r.debt)) < 0.01, `${s}: ${r.done} and ${r.debt}`);
    }
  assert.equal(Math.round(score(100, false).ahead * 100), 63);
  assert.equal(Math.round(score(2100, false).ahead * 100), 1);
});
test("the wakeups the page follows: a wait in the fourth row, five quick starts, a wait in the tenth", () => {
  const r = rows(2100, false);
  assert.equal((r[3].wait / 1000).toFixed(1), "3.5");
  assert.deepEqual(r.slice(3, 10).map((x) => x.wait > 1), [true, false, false, false, false, false, true]);
});
test("asking for 0.1 ms, one wakeup in seven waits or is cut off, for 3.4 ms on average", () => {
  const late = lateness(100);
  assert.equal(Math.round(1 / late.share), 7);
  assert.equal(late.mean.toFixed(1), "3.4");
});
test("the table for other amounts of work", () => {
  const got = [520, 1020, 1520, 2020].map((w) => [[2100, false], [w + 100, false], [100, false], [100, true]].map(([s, t]) => score(s as number, t as boolean, 4800, w).done.toFixed(2)));
  assert.deepEqual(got, [["1.56", "1.08", "1.00", "1.56"], ["2.98", "2.23", "1.93", "3.06"], ["4.27", "3.72", "2.90", "4.56"], ["5.45", "5.46", "4.13", "6.06"]]);
});
test("what the page says about when the work is done", () => {
  const done = (s: number, onTime = false) => score(s, onTime).done;
  const share = (3 * WORK) / 1000;
  assert.equal(share.toFixed(2), "1.56");
  for (const s of [2100, 4000, 8000]) assert.ok(Math.abs(done(s) - share) < 0.01, "the default takes a fair share");
  assert.equal(done(600).toFixed(2), "1.05");
  assert.equal(done(1000).toFixed(2), "1.31");
  for (const s of [100, 200, 300, 400, 500]) {
    assert.ok(done(s) > 0.95 && done(s) < 1.01, "less than the work gains next to nothing more");
    assert.ok(Math.abs(done(s, true) - share) < 0.04, "and falls back to the fair share if requests end on time");
  }
  assert.equal(done(100, true).toFixed(2), "1.56");
  for (const s of STOPS.filter((x) => x > WORK)) assert.equal(done(s), done(s, true));
});
