import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { STRIDES, THREADS, layout, timing } from "./model.ts";
import { answer, render } from "./render.ts";

test("two threads are drawn in one line exactly when their bytes share one", () => {
  for (const stride of STRIDES) for (let start = 0; start < 64; start += 8) {
    const rows = layout(stride, start);
    assert.equal(rows.length, 4);
    // Reference: walk memory byte by byte, starting a new line at every 64th.
    const owner: number[] = [];
    for (let byte = 0, line = -1; byte < 1024; byte++) {
      if (byte % 64 === 0) line++;
      for (let t = 0; t < THREADS; t++) if (byte >= start + t * stride && byte < start + t * stride + 8) owner[t] = line;
    }
    for (let t = 0; t < THREADS; t++) assert.equal(rows.find((r) => r.at.includes(t))!.line, owner[t]);
    for (const r of rows) assert.equal(r.writers, owner.filter((l) => l === r.line).length);
  }
});

test("the layouts the text talks about", () => {
  const split = (stride: number, start: number) => layout(stride, start).map((r) => r.writers);
  assert.deepEqual(split(32, 0), [2, 2, 0, 0]);
  assert.deepEqual(split(8, 48), [2, 2, 0, 0]);
  assert.deepEqual(split(8, 0), [4, 0, 0, 0]);
  assert.deepEqual(split(64, 56), [1, 1, 1, 1]);
});

test("times are the recorded ones, and only for a start of 0", () => {
  const raw = JSON.parse(readFileSync("content/systems/performance/microbenchmarks/false_sharing_results.json", "utf8"));
  for (const s of STRIDES) {
    const { runs, ...rest } = raw.sweep[`atomic/4/${s}`].wall;
    assert.deepEqual(timing(s, 0), rest);
    assert.equal(rest.median, [...runs].sort((a: number, b: number) => a - b)[2]);
    assert.equal(timing(s, 8), null);
  }
});

test("the figure states the recorded time, and none for a layout that wasn't timed", () => {
  assert.match(answer(8, 0).text, /136 ns/);
  assert.match(answer(32, 0).text, /57 ns/);
  assert.match(answer(64, 0).text, /6\.3 ns/);
  assert.equal(answer(8, 48).mark, null);
  assert.match(render(), /136 ns/);
});
