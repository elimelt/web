import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { run } from "./model.ts";
import { render, says, traceHtml } from "./render.ts";

const file = new URL("../../../../../../../content/systems/operating-systems/ebpf/maps-experiments/pointer-replay.jsonl", import.meta.url);
const recorded = readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l) as { script: string; hash: number[]; grown: number[]; array: number[] });

test("the pointer reads what it read on Linux, after every update of 120 programs", () => {
  assert.equal(recorded.length, 120);
  for (const r of recorded) {
    const reads = run([...r.script].map(Number)).map((x) => x.reads);
    assert.deepEqual(reads, r.hash, r.script);
    assert.deepEqual(reads, r.grown, `${r.script}, without preallocation`);
  }
});

test("a pointer into an array always reads key 1's present value", () => {
  for (const r of recorded) {
    let now = 100;
    const want = [now, ...[...r.script].map((k, i) => (k === "1" ? (now = 101 + i) : now))];
    assert.deepEqual(r.array, want, r.script);
  }
});

test("three keys are in the map at every step, each once", () => {
  for (const r of recorded)
    for (const row of run([...r.script].map(Number)))
      assert.deepEqual(row.elements.filter((e) => e.live).map((e) => e.key).sort(), [1, 2, 3]);
});

test("what the text says of the figure", () => {
  const verdict = (s: number[]) => run(s).at(-1)!.verdict;
  assert.equal(verdict([1]), "old");
  assert.equal(verdict([1, 2]), "other");
  assert.equal(verdict([1, 1]), "right");
  assert.equal(verdict([2, 3, 2, 3]), "right");
  assert.equal(run([1, 2]).at(-1)!.reads, 202);
  assert.equal(says(run([1, 2]).at(-1)!), "key 2’s value");
  assert.equal(says(run([1, 2, 2]).at(-1)!), "key 2’s old value");
});

test("draws from none to eight updates, and no more", () => {
  assert.equal(run([1, 2, 3, 1, 2, 3, 1, 2, 3, 1]).length, 9);
  assert.match(render(), /reads 101|reads 100/);
  assert.match(traceHtml(run([])), /key 1/);
});
