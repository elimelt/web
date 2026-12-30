import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { END_AT, STEPS, says, stops } from "./render.ts";
import { ENDS, NAMES, START, active, calls, move, read, run, type End, type Op } from "./model.ts";

const load = (p: string) => JSON.parse(readFileSync(`content/software/java/${p}`, "utf8"));
const log = (r: ReturnType<typeof run>) => r.arrivals.map((a) => `${a.stage} ${a.value}`);

test("all 48 settings run as Java ran them", () => {
  const recorded = load("lambdas-and-streams-experiments/stages.json");
  assert.equal(recorded.length, 48);
  for (const c of recorded) {
    const r = run(c.ops, c.end);
    assert.deepEqual(log(r), c.log, `${c.ops}:${c.end}`);
    assert.equal(r.result, c.result);
    assert.equal(calls(c.ops, r, "filter"), c.filter);
    assert.equal(calls(c.ops, r, "map"), c.map);
  }
});

test("so do longer chains over six other names", () => {
  const names = ["dee", "bo", "ana", "cy", "bo", "al"];
  const cases = load("lambdas-and-streams-stream-laziness-trace/fixtures.json").filter((c: { ops: string[]; terminal: string }) => c.terminal !== "none" && c.ops.every((o) => ["filter", "map", "sorted"].includes(o)));
  assert.ok(cases.length > 100, `${cases.length} cases`);
  for (const c of cases) {
    const r = run(c.ops, c.terminal, names);
    assert.deepEqual(log(r), c.log, `${c.ops}:${c.terminal}`);
    assert.equal(r.result, c.result);
  }
});

test("moving a line and reading a state", () => {
  assert.deepEqual(move(START, "sorted", 0).map((l) => l.op), ["sorted", "filter", "map"]);
  assert.deepEqual(move(START, "filter", 9).map((l) => l.op), ["map", "sorted", "filter"]);
  const s = read("sorted filter: count");
  assert.deepEqual([active(s.lines), s.lines.length, s.end], [["sorted", "filter"], 3, "count"]);
  assert.deepEqual(read("filter map -sorted: findFirst"), { lines: START, end: "findFirst" });
  assert.deepEqual(active(read("-filter map: toList").lines), ["map"]);
});

test("every setting fits the drawing, and no two stops share a place", () => {
  const all = load("lambdas-and-streams-experiments/stages.json") as { ops: Op[]; end: End }[];
  let widest = 0;
  for (const c of all) {
    const { lines } = read(`${c.ops.join(" ")}:${c.end}`);
    const s = stops(lines, c.end);
    const seen = s.flat().map((p) => `${p.t},${p.y}`);
    assert.equal(new Set(seen).size, seen.length);
    widest = Math.max(widest, ...s.flat().map((p) => p.t), 0);
    for (const p of s.flat()) assert.ok(p.y <= END_AT(c.end));
  }
  assert.ok(widest < STEPS, `${widest} steps`);
  assert.equal(ENDS.length, 3);
  assert.equal(NAMES.length, 4);
});

test("the sentence under the drawing", () => {
  assert.equal(says(START, "findFirst").replace(/<.?code>/g, ""), "Returns Optional[BO]. 2 of the 4 names were read. Lambda calls: filter 2, map 1.");
  assert.match(says(read("map: count").lines, "count"), /4.*no name was read/s);
});
