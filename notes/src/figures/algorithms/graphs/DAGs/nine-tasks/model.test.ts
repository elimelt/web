import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CHAIN_FIRST, IN_ORDER, SLOW, chain, named, run, slowest, toFront, type Setting } from "./model.ts";

interface Row {
  workers: 3 | 4;
  less: number;
  dropped: number;
  fastest: number;
  slowest: number;
  in_order: [Record<string, number>, number];
  chain_list: number[];
  chain: [Record<string, number>, number];
  slow: [Record<string, number>, number];
}
const rows: Row[] = JSON.parse(readFileSync(new URL("../../../../../../content/algorithms/graphs/DAGs-experiments/nine-tasks.json", import.meta.url), "utf8"));
const setting = (r: Row, list: number[]): Setting => ({ workers: r.workers, shorter: !!r.less, dropped: !!r.dropped, list });
const starts = (s: Setting) => {
  const { jobs, end } = run(s);
  return [Object.fromEntries(jobs.map((j) => [j.task, j.start])), end];
};

test("start times and ends match nine_tasks.py in all eight settings", () => {
  assert.equal(rows.length, 8);
  for (const r of rows) {
    assert.deepEqual(starts(setting(r, IN_ORDER)), r.in_order);
    assert.deepEqual(starts(setting(r, CHAIN_FIRST)), r.chain);
    assert.deepEqual(starts(setting(r, SLOW)), r.slow);
    assert.deepEqual(r.chain_list, CHAIN_FIRST);
  }
});

test("the fastest list ends with the chain, longest chain first is as fast, and the slowest is the recorded one", () => {
  for (const r of rows) {
    const s = setting(r, CHAIN_FIRST);
    assert.equal(chain(s), r.fastest);
    assert.equal(run(s).end, r.fastest);
    assert.equal(slowest(s), r.slowest);
  }
});

test("the hours the text gives", () => {
  const end = (words: string) => run(named(words)).end;
  assert.deepEqual(["3", "4", "shorter", "dropped"].map(end), [12, 15, 13, 16]);
  assert.deepEqual(["chain", "4 chain", "shorter chain", "dropped chain"].map(end), [12, 12, 10, 12]);
  assert.equal(end("slow"), 18);
  assert.equal(run({ ...named("4"), list: toFront(IN_ORDER, 9) }).end, 12);
});

test("no worker does two tasks at once, and no list takes more than the axis holds", () => {
  let list = IN_ORDER;
  for (let i = 0; i < 3000; i++) {
    list = toFront(list, 1 + ((i * i + 3 * i + (i >> 3)) % 9));
    for (const r of rows) {
      const s = setting(r, list);
      const { jobs, end } = run(s);
      assert.ok(end >= r.fastest && end <= r.slowest && end <= 18);
      for (const a of jobs) for (const b of jobs) assert.ok(a === b || a.worker !== b.worker || a.end <= b.start || b.end <= a.start);
    }
  }
});
