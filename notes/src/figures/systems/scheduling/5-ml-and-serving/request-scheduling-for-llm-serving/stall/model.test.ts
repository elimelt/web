import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DECODE_MS, LONG, PREFILL_MS, SLICE, every, iterationTime, simulate, summarize } from "./model.ts";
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

test("four pieces of 1,024 take as long as the prompt whole, by itself", () => {
  const four = [0, 1, 2, 3].reduce((ms, i) => ms + iterationTime(1024, 0, 1024 * i * 1024), 0);
  near(four, iterationTime(4096, 0));
});

test("the numbers in the text", () => {
  const at = (n: number) => {
    const v = view(n ? every(n) : []);
    return [v.gap, v.first, v.tenth];
  };
  assert.deepEqual(at(0), ["500 ms", "0.53 s", "0.51 s"]);
  assert.deepEqual(at(512), ["77 ms", "0.62 s", "0.10 s"]);
  assert.deepEqual(at(256).slice(0, 2), ["63 ms", "0.99 s"]);
  const r = simulate([]);
  assert.equal(r.iterations.find((it) => it.chunk > 0)!.decodes, 8);
  // Request 8's TPOT, and its one long gap.
  assert.equal((((r.finish[7] - r.first[7]) / (SLICE[7].output - 1)) * 1000).toFixed(1), "33.5");
  assert.ok(r.gaps.some((g) => g.req === 7 && g.gap > 0.49));
  // Writing for 32, alone and beside 128 prompt tokens.
  assert.equal((iterationTime(0, 32) * 1000).toFixed(0), "37");
  assert.equal((iterationTime(128, 32) * 1000).toFixed(0), "55");
  assert.equal((iterationTime(128, 1) * 1000).toFixed(0), "54");
  assert.equal((iterationTime(511, 1) * 1000).toFixed(0), "66");
  assert.equal(Math.floor(128 / iterationTime(128, 32) / 100), 23);
  assert.equal(PLACES.length, 15);
});

test("the frame ends at the last request with the longest gap, and only request 9 can be in it without one", () => {
  assert.equal(view([]).frozen, 8);
  for (const cuts of [[], [2048], PLACES, every(512)]) {
    const r = simulate(cuts);
    const { maxGap, maxGapAt } = summarize(cuts, r);
    const rows = r.gaps.filter((g) => g.t === maxGapAt && g.gap > maxGap - 1e-9).map((g) => g.req);
    const framed = Array.from({ length: view(cuts).frozen }, (_, i) => i);
    assert.deepEqual(framed.filter((i) => !rows.includes(i) && i !== LONG), []);
    assert.equal(framed.at(-1), Math.max(...rows));
  }
});

test("the long prompt's first token is in the picture at every setting", () => {
  for (const cuts of [[], PLACES, every(512)]) {
    const { ttft } = summarize(cuts);
    assert.ok(ttft < TO && FROM < 0);
  }
  assert.equal(LONG, 8);
});
