import assert from "node:assert/strict";
import { test } from "node:test";
import { mulberry32 } from "../random.ts";
import { OPENING, share, type Task } from "./model.ts";

/** Steps to a percent. */
const PER = 50;
/** Independent reference: give out the processor in tiny steps, always to the unsatisfied task with the least per weight. */
function bySteps(tasks: Task[]): number[] {
  const gets = tasks.map(() => 0);
  for (let given = 0; given < 100 * PER; given++) {
    let pick = -1;
    tasks.forEach((t, i) => {
      if (gets[i] < t.wants * PER && (pick < 0 || gets[i] / t.weight < gets[pick] / tasks[pick].weight)) pick = i;
    });
    if (pick < 0) break;
    gets[pick]++;
  }
  return gets.map((g) => g / PER);
}

test("agrees with always running the one that has had least", () => {
  const rand = mulberry32(5);
  for (let n = 0; n < 300; n++) {
    const tasks = Array.from({ length: 2 + (n % 4) }, () => ({ name: "", weight: 1 + Math.floor(rand() * 3), wants: Math.floor(rand() * 101) }));
    const want = bySteps(tasks);
    share(tasks).gets.forEach((g, i) => assert.ok(Math.abs(g - want[i]) < 0.2, JSON.stringify({ tasks, want, g })));
  }
});

test("the shares the text names", () => {
  const w = (weight: number, call = 40) => share([OPENING[0], { ...OPENING[1], wants: call }, { ...OPENING[2], weight }]).gets;
  assert.deepEqual(w(1), [10, 40, 50]);
  assert.deepEqual(w(2), [10, 30, 60]);
  assert.deepEqual(w(1, 100), [10, 45, 45]);
});
