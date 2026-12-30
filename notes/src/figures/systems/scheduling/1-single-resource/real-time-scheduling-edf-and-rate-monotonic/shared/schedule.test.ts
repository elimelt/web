import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bound, estimates, fits, load, simulate } from "./schedule.ts";
import { FIRST, LONGEST, START, add, lightest, remove, room, set, view } from "../FullWindow/model.ts";

// 250 random sets scheduled by tick_sim.py, a separate Python simulator.
const cases = JSON.parse(readFileSync(new URL("./fixture.json", import.meta.url), "utf8"));

test("schedules match the Python simulator", () => {
  for (const { tasks, rm, edf, rta } of cases) {
    const order = tasks.map((_: unknown, i: number) => i).sort((a: number, b: number) => tasks[a][1] - tasks[b][1] || a - b);
    const mine = order.map((i: number) => ({ c: tasks[i][0], t: tasks[i][1] }));
    for (const [policy, want] of [["fixed", rm], ["edf", edf]] as const) {
      const got = new Array(want.schedule.length).fill(-1);
      const blocks = simulate(mine, policy, got.length);
      for (const b of blocks) for (let t = b.start; t < b.end; t++) got[t] = order[b.task];
      const late = blocks.some((b) => b.end > b.deadline);
      if (policy === "fixed") assert.deepEqual(got, want.schedule);
      else if (load(mine) <= 1) assert.ok(!late && !want.misses.length);
      // Ties between equal deadlines may be broken either way; the busy time may not differ.
      assert.deepEqual(got.map((x) => x < 0), want.schedule.map((x: number) => x < 0));
    }
    order.forEach((i: number, k: number) => {
      assert.equal(estimates(mine, k).ok, rta[i][1]);
      if (rta[i][1]) assert.equal(estimates(mine, k).steps.at(-1), rta[i][0].at(-1));
    });
  }
});

const random = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

test("room is the largest cost that fits, by trying every cost", () => {
  const r = random(7);
  for (let k = 0; k < 400; k++) {
    const ts = Array.from({ length: 1 + Math.floor(r() * 3) }, () => 4 + Math.floor(r() * 20)).sort((a, b) => a - b);
    const others = ts.map((t) => ({ t, c: 1 + Math.floor((r() * t) / 3) }));
    if (!fits(others)) continue;
    const t = ts[ts.length - 1] + Math.floor(r() * 20);
    let c = 0;
    while (fits([...others, { c: c + 1, t }])) c++;
    assert.equal(room(others, t), c);
  }
});

test("no full window has a load below the bound, and the window is never idle", () => {
  const r = random(11);
  for (let k = 0; k < 3000; k++) {
    let tasks = START;
    for (let n = Math.floor(r() * 5); n > 0; n--) tasks = add(tasks);
    for (let m = 0; m < 6; m++) {
      const i = Math.floor(r() * tasks.length);
      const what = i === tasks.length - 1 || (i && r() < 0.5) ? "t" : "c";
      tasks = set(tasks, i, what, what === "t" ? FIRST + Math.floor(r() * (LONGEST - FIRST)) : 1 + Math.floor(r() * 90));
    }
    const v = view(tasks);
    assert.ok(fits(tasks));
    assert.ok(v.load >= bound(tasks.length) - 1e-9, JSON.stringify(tasks));
    assert.equal(v.blocks.reduce((s, b) => s + b.end - b.start, 0), v.end);
  }
});

test("the lightest sets reach the bound to rounding", () => {
  for (const n of [2, 3, 4, 5, 10]) {
    const v = view(lightest(n));
    assert.equal(v.tasks.length, n);
    assert.ok(fits(v.tasks));
    assert.ok(v.load >= bound(n) && v.load < bound(n) + 0.002, `${n}: ${v.load}`);
    assert.ok(v.floor);
  }
});

test("adding and removing keeps a legal set", () => {
  let t = START;
  for (let i = 0; i < 12; i++) t = add(t);
  assert.equal(t.length, 5);
  assert.ok(fits(t));
  for (let i = 0; i < 12; i++) t = remove(t);
  assert.equal(t.length, 2);
});
