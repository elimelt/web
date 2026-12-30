import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as changes from "./Changes/model.ts";
import * as line from "./Line/model.ts";
import * as outage from "./Outage/model.ts";
import { BASE, CAPACITY, simulate, type Params } from "./sim.ts";

const load = (name: string) => JSON.parse(readFileSync(new URL(`./${name}/data.json`, import.meta.url), "utf8"));
const seeds = [1, 2, 3];

test("the stored runs are what the model gives", () => {
  const data: outage.Data = load("Outage");
  for (const a of [{ letIn: 1400, double: false, restart: false }, { letIn: 200, double: false, restart: false }, { letIn: 500, double: true, restart: true }]) {
    const s = outage.run(a).seconds;
    const v = outage.view(data, a);
    assert.deepEqual(v.answered, s.map((x) => x.answered));
    assert.deepEqual(v.inside, s.map((x) => x.inside));
    assert.deepEqual(v.late, s.map((x) => x.late));
  }
  const g: changes.Data = load("Changes");
  for (const c of changes.CHANGES) assert.deepEqual(g.answered[c.id], changes.run(c).map((x) => x.answered));
  const l: line.Data = load("Line");
  for (const [i, n] of line.LENGTHS.entries()) if (i % 5 === 0) assert.deepEqual(l[0][1][i], line.run(n, 1, 3000));
});

// What the text says of the outage has to hold for other callers than those drawn.
const comesBack = (change: Partial<Params>, seed: number, by: number) => {
  const s = simulate({ ...outage.SPIKE, duration: by + 4, ...change }, seed).seconds.slice(by, by + 3);
  const [got, came] = [s.reduce((a, x) => a + x.answered, 0), s.reduce((a, x) => a + x.callers, 0)];
  return got / came;
};

test("what frees the server, whoever the callers are", () => {
  for (const seed of seeds) {
    const act = (c: Partial<Params>) => ({ actAt: 10, ...c });
    assert.ok(comesBack({}, seed, 40) < 0.05, "left alone");
    assert.ok(comesBack(act({ letIn: 500 }), seed, 40) < 0.05, "500 let in");
    assert.ok(comesBack(act({ letIn: 200 }), seed, 36) > 0.95, "200 let in");
    assert.ok(comesBack(act({ letIn: 0 }), seed, 28) > 0.95, "nobody let in");
    assert.ok(comesBack(act({ coresAfter: 4 }), seed, 40) < 0.05, "doubled");
    assert.ok(comesBack(act({ restart: true }), seed, 40) < 0.05, "restarted");
    assert.ok(comesBack(act({ restart: true, letIn: 500 }), seed, 13) > 0.95, "restarted, 500 let in");
    assert.ok(comesBack(act({ restart: true, coresAfter: 4 }), seed, 12) > 0.95, "restarted and doubled");
  }
});

test("which change beforehand brings it back, whoever the callers are", () => {
  const by = Object.fromEntries(changes.CHANGES.map((c) => [c.id, c.params]));
  for (const seed of seeds) {
    assert.ok(comesBack(by.backoff, seed, 36) < 0.05, "backoff");
    assert.ok(comesBack(by.queue, seed, 36) < 0.05, "a line of 1,000");
    const notices = comesBack(by.notices, seed, 36);
    assert.ok(notices > 0.4 && notices < 0.7, `noticing: ${notices}`);
    assert.ok(comesBack(by.budget, seed, 48) > 0.95, "a retry budget");
    assert.ok(comesBack(by.limit, seed, 8) > 0.95, "sixteen at a time");
  }
});

// The small table under the listing: 3,000 callers/s, answered in time per second.
test("a limit on age survives ten times the work, and a limit on number doesn't", () => {
  const answered = (change: Partial<Params>, cost: number, seed: number) =>
    simulate({ rate: 3000, work: BASE.work * cost, duration: 26, ...change }, seed).seconds.slice(5, 25).reduce((a, s) => a + s.answered, 0) / 20;
  const rules: [string, Partial<Params>, number][] = [
    ["a line of 20", { policy: "queue", queueMax: 20 }, 21],
    ["sixteen at a time", { policy: "limit" }, 121],
    ["by age", { policy: "age" }, 175],
  ];
  for (const seed of seeds)
    for (const [name, rule, printed] of rules) {
      assert.ok(answered(rule, 1, seed) > 0.97 * CAPACITY, `${name}, usual work`);
      const got = answered(rule, 10, seed);
      if (seed === 1) assert.equal(Math.round(got), printed);
      assert.ok(Math.abs(got - printed) < 10, `${name}, ten times the work: ${got}`);
    }
});

test("at twenty times the work, one answer in eight comes too late under the rule on age", () => {
  for (const seed of seeds) {
    const s = simulate({ rate: 3000, work: BASE.work * 20, duration: 106, policy: "age" }, seed).seconds.slice(5, 105);
    const [late, inTime] = [s.reduce((a, x) => a + x.late, 0), s.reduce((a, x) => a + x.inTime, 0)];
    assert.ok(Math.abs(late / (late + inTime) - 1 / 8) < 0.025, `${late} late, ${inTime} in time`);
  }
});

test("the numbers the text gives for the outage", () => {
  const data: outage.Data = load("Outage");
  const at = (letIn: number, double: boolean, restart: boolean) => outage.view(data, { letIn, double, restart });
  const sum = (xs: number[]) => xs.slice(0, 16).reduce((a, b) => a + b, 0);
  const alone = at(1400, false, false);
  assert.equal(Math.round((sum(alone.inTime) + sum(alone.late)) / 1000), 26);
  assert.equal(Math.round(sum(alone.late) / 1000), 20);
  assert.equal(Math.round(alone.inside[9] / 1000), 26);
  assert.equal(at(0, false, false).back - outage.ACT, 15);
  assert.equal(at(0, false, true).lost, 253);
  assert.equal(at(1400, true, true).lost, 1);
  // A server that notices departures: about 220 requests inside, so 0.9 ms of
  // a core for each in 100 ms, and the share that needs no more than that.
  const noticing = simulate({ ...outage.SPIKE, notices: true, duration: 41 }).seconds.slice(25, 40);
  const inside = noticing.reduce((a, s) => a + s.inside, 0) / 15;
  assert.ok(Math.abs(inside - 220) < 10, `${inside} inside`);
  const share = (0.1 * BASE.cores) / inside;
  assert.ok(Math.abs(1 - Math.exp(-share / BASE.work) - 0.55) < 0.03);
});
