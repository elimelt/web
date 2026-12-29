import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DECODE_MS, LONG, PREFILL_MS, SLICE, every, simulate, summarize } from "./model.ts";
import { FROM, PLACES, TO, view } from "./render.ts";
import saved from "./schedules.json" with { type: "json" };

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("pass times are the ones in the note's cost_model.json", () => {
  const path = "content/systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving/cost_model.json";
  const cost = JSON.parse(readFileSync(path, "utf8"));
  assert.deepEqual(Object.fromEntries(PREFILL_MS), cost.prefill_ms);
  assert.deepEqual(Object.fromEntries(DECODE_MS), cost.decode_ms);
});

test("schedules match chunk_cuts.py for 45 sets of cuts", () => {
  assert.ok(saved.cases.length >= 45);
  for (const c of saved.cases) {
    const r = simulate(c.cuts);
    c.first.forEach((t, i) => near(r.first[i], t!));
    c.finish.forEach((t, i) => near(r.finish[i], t!));
    assert.equal(r.gaps.length, c.gaps);
    near(summarize(c.cuts, r).maxGap, c.max_gap);
  }
});

test("everyone in a pass is in it once, and gets a token when it ends", () => {
  const r = simulate(every(512));
  for (const it of r.iterations) assert.equal(new Set(it.who.map(([i]) => i)).size, it.who.length);
  SLICE.forEach((q, i) => {
    const mine = r.iterations.flatMap((it) => it.who.filter(([w]) => w === i).map(([, n]) => n));
    assert.equal(mine.reduce((a, b) => a + b, 0), q.prompt);
    assert.equal(mine.filter((n) => n === 0).length, q.output - 1);
  });
});

test("the numbers in the text", () => {
  const at = (n: number) => {
    const v = view(n ? every(n) : []);
    return [v.gap, v.first];
  };
  assert.deepEqual(at(0), ["500 ms", "0.53 s"]);
  assert.deepEqual(at(1024), ["125 ms", "0.50 s"]);
  assert.deepEqual(at(512), ["75 ms", "0.57 s"]);
  assert.deepEqual(at(256), ["63 ms", "0.94 s"]);
  const r = simulate([]);
  const stall = r.iterations.find((it) => it.chunk > 0)!;
  assert.equal(stall.decodes, 8);
  assert.equal(PLACES.length, 15);
});

test("the long prompt's first token is in the picture at every setting", () => {
  for (const cuts of [[], PLACES, every(512)]) {
    const { ttft } = summarize(cuts);
    assert.ok(ttft < TO && FROM < 0);
  }
  assert.equal(LONG, 8);
});
