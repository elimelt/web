import assert from "node:assert/strict";
import test from "node:test";
import { again, beginning, GRAPH, JOBS, machineOf, MACHINES, type Stage } from "./model.ts";

/** Independent check: throw away what the machine held, then rerun until every input of `now` exists. */
function brute(plan: Stage[], now: number, lost: number): Set<string> {
  const have = new Set<string>();
  for (let s = 0; s < now; s++) for (let t = 0; t < plan[s].tasks; t++) if (plan[s].file || machineOf(t) !== lost) have.add(`${s}:${t}`);
  const inputs = (s: number, t: number) => (s === 0 ? [] : plan[s].shuffle ? [...Array(plan[s - 1].tasks).keys()].map((i) => `${s - 1}:${i}`) : [`${s - 1}:${t}`]);
  const wanted = new Set(Array.from({ length: plan[now].tasks }, (_, t) => inputs(now, t)).flat());
  // Walk back: what a missing wanted output itself reads is wanted too.
  for (const id of wanted) {
    if (have.has(id)) continue;
    const [s, t] = id.split(":").map(Number);
    inputs(s, t).forEach((i) => wanted.add(i));
  }
  return new Set([...wanted].filter((id) => !have.has(id)));
}

test("what runs again is what a direct search finds", () => {
  for (const plan of [JOBS, GRAPH]) for (let now = 1; now < plan.length; now++) for (let m = 0; m < MACHINES.length; m++) assert.deepEqual([...again(plan, now, m)].sort(), [...brute(plan, now, m)].sort());
});

test("the numbers in the text, the same for every machine", () => {
  for (let m = 0; m < 4; m++) {
    assert.deepEqual([0, 1, 2].map((s) => again(JOBS, beginning(JOBS, s), m).size), [2, 1, 1]);
    assert.deepEqual([0, 1, 2].map((s) => again(GRAPH, beginning(GRAPH, s), m).size), [2, 3, 4]);
  }
});
