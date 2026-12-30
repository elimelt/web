import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { asksWinFrom, at, clamp, CORES, curve, TOP } from "./model.ts";
import { labels, lines, note, OPENING, render } from "./render.ts";

const NOTE = new URL("../../../../../../../content/systems/research/os-and-virtualization/", import.meta.url);
const read = (f: string): string => readFileSync(new URL(f, NOTE), "utf8");

const raw = read("barrelfish-experiments/runs.csv").trim().split("\n").slice(1).map((l) => l.split(","));
const costs = (way: string, cores: number, k: number): number[] =>
  raw.filter((r) => r[1] === way && +r[2] === cores && +r[3] === k).map((r) => +r[4]).sort((a, b) => a - b);
const mid = (way: string, cores: number, k: number): number => curve(way, cores).find((p) => p.lines === k)!.mid;

test("every point is the median of 13 recorded runs", () => {
  for (const cores of CORES) {
    for (const way of ["share", "call", "post"]) {
      const points = curve(way, cores);
      assert.deepEqual(points.map((p) => p.lines), [1, 2, 3, 4, 6, 8, 12, 16]);
      for (const p of points) {
        const all = costs(way, cores, p.lines);
        assert.equal(all.length, 13);
        assert.ok(Math.abs(all[6] - p.mid) <= 0.5);
        assert.ok(p.low <= p.mid && p.mid <= p.high && p.high < TOP);
      }
    }
  }
});

test("the crossing is where the medians say", () => {
  for (const cores of CORES) {
    const from = asksWinFrom(cores)!;
    for (const p of curve("share", cores)) assert.equal(p.mid > mid("call", cores, p.lines), p.lines >= from);
  }
  assert.equal(at([{ lines: 1, mid: 0, low: 0, high: 0 }, { lines: 3, mid: 10, low: 0, high: 0 }], 2), 5);
});

test("a guess stays on the axis", () => {
  assert.equal(clamp(-80), 0);
  assert.equal(clamp(1e9), TOP);
  assert.equal(clamp(1012), 1000);
});

test("the guess hides what was measured, in the drawing and in the words", () => {
  const s = { ...OPENING, shown: false };
  for (const text of [lines(s), labels(s)]) assert.ok(!/class="(call|post)"/.test(text));
  assert.ok(!/cheaper/.test(note(s)));
  assert.match(render(), /class="call"/);
});

test("the text beside the chart says what was measured", () => {
  const text = read("barrelfish.mdx");
  const says = (words: string, value: number, within: number, measured: number): void => {
    assert.ok(text.includes(words), words);
    assert.ok(Math.abs(measured - value) <= within, `${words}: measured ${measured}`);
  };
  for (const cores of CORES) assert.equal(asksWinFrom(cores), 4);
  says("over 3,000 cycles", 3100, 99, mid("share", 4, 16));
  says("itself needs 215", 215, 0, mid("share", 1, 16));
  says("about 90 cycles for an update of eight lines", 90, 3, mid("post", 4, 8));
  says("a seventh of what waiting costs", 7, 0.4, mid("call", 4, 8) / mid("post", 4, 8));
  says("all four change the lines | 400 cycles", 400, 3, mid("share", 4, 8) / 4);
  says("wait | 210 cycles", 210, 5, mid("call", 4, 8) / 3);
  says("don't | 30 cycles", 30, 1, mid("post", 4, 8) / 3);
  says("600 cycles for one line", 600, 3, mid("lock", 4, 1));
  says("1,040 cycles for sixteen lines", 1040, 3, mid("lock", 4, 16));
  says("costs 14 cycles", 14, 0, mid("split", 4, 1));
  says("against 168 shared", 168, 0, mid("share", 4, 1));
  for (const k of [2, 3, 4, 6, 8]) says("about 160 cycles", 160, 11, mid("share", 2, k) / k);
  for (const k of [4, 6, 8, 16]) says("about 200 cycles a line", 200, 9, mid("share", 4, k) / k);
  says("about 640 cycles, for one line or for sixteen", 640, 13, mid("call", 4, 1));
  says("about 640 cycles, for one line or for sixteen", 640, 13, mid("call", 4, 16));
  says("75 cycles with two cores", 75, 0, mid("share", 2, 1));
  // Asking and waiting is flat: 1 line and 16 are within 5% of each other.
  assert.ok(Math.abs(mid("call", 4, 16) / mid("call", 4, 1) - 1) < 0.05);
});

test("lines change hands as often as the text says", () => {
  const runs = read("barrelfish-experiments/count_trips_results.jsonl").trim().split("\n").map((l) => JSON.parse(l));
  const trips = (cores: number, k: number): number => {
    const all = runs.filter((r) => r.cores === cores && r.lines === k).map((r) => r.trips_per_line).sort((a, b) => a - b);
    assert.equal(all.length, 9);
    return all[4];
  };
  for (const k of [4, 8, 16]) {
    assert.ok(Math.abs(trips(4, k) - 0.9) < 0.05);
    assert.ok(Math.abs(trips(2, k) - 0.7) < 0.06);
  }
  // About three updates for each time a lone line is fetched.
  for (const cores of [2, 4]) assert.ok(Math.abs(1 / trips(cores, 1) - 3) < 0.5);
});
