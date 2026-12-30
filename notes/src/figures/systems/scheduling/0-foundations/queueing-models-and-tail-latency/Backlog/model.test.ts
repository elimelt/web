import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LONG } from "../Lanes/model.ts";
import { P99, SETTLE, SPAN, arrivals, trace, type Workers } from "./model.ts";

const here = "../../../../../../../content/systems/scheduling/0-foundations/queueing-lab/five_changes.json";
const python = JSON.parse(readFileSync(new URL(here, import.meta.url), "utf8"));
const SIZES: Workers[] = [16, 20, 32];

test("the p99 lines are the script's exact ones", () => {
  for (const w of SIZES) assert.equal(P99[w], python.buying[w].p99);
});

test("in the long run one request in 100 takes longer than the line", () => {
  for (const w of SIZES) {
    const all = [5, 6, 7].flatMap((seed) => arrivals(w, seed, 1_500_000));
    const over = all.filter((a) => a.found + (a.long ? LONG : 0.8) >= P99[w]).length / all.length;
    assert.ok(Math.abs(over - 0.01) < 0.002, `${w}: ${over}`);
  }
});

test("more workers get some of the same requests, and every step is 40 ms high", () => {
  const today = new Set(arrivals(16).map((a) => a.at));
  for (const w of SIZES) {
    assert.ok(arrivals(w).every((a) => today.has(a.at)));
    const { line, long } = trace(w);
    for (const [x, y] of long) {
      const k = line.findIndex((p) => p[0] === x && p[1] === y);
      assert.ok(Math.abs(line[k + 1][1] - y - LONG) < 1e-9);
    }
  }
});

test("what the text says of the stretch shown", () => {
  const top = (w: Workers): number => Math.max(...trace(w).line.map(([, y]) => y));
  assert.ok(top(16) > P99[16] && top(16) < 150);
  assert.ok(top(20) < top(16));
  // With 32 workers the long requests in it never meet.
  assert.ok(top(32) < LONG + 2);
  assert.equal(trace(16).long.length, 8);
  assert.equal(trace(32).long.length, 3);
  assert.ok(trace(16).line.every(([x]) => x >= 0 && x <= SPAN) && SETTLE > 0);
});
