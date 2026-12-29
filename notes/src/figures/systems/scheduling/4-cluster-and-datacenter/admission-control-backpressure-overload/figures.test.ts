import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as guess from "./Guess/model.ts";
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
  const g: guess.Data = load("Guess");
  for (const c of guess.CHANGES) assert.deepEqual(g.answered[c.id], guess.run(c).map((x) => x.answered));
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
  const by = Object.fromEntries(guess.CHANGES.map((c) => [c.id, c.params]));
  for (const seed of seeds) {
    assert.ok(comesBack(by.backoff, seed, 36) < 0.05, "backoff");
    assert.ok(comesBack(by.queue, seed, 36) < 0.05, "a line of 1,000");
    const notices = comesBack(by.notices, seed, 36);
    assert.ok(notices > 0.4 && notices < 0.7, `noticing: ${notices}`);
    assert.ok(comesBack(by.budget, seed, 48) > 0.95, "a retry budget");
    assert.ok(comesBack(by.limit, seed, 8) > 0.95, "sixteen at a time");
  }
});

test("a limit on age needs no retuning, and a line of 100 does", () => {
  for (const seed of seeds)
    for (const cost of [1, 3]) {
      const useful = (change: Partial<Params>) => simulate({ rate: 3000, work: BASE.work * cost, duration: 16, ...change }, seed).seconds.slice(5, 15).reduce((a, s) => a + s.answered, 0) / 10 / (CAPACITY / cost);
      assert.ok(useful({ policy: "age" }) > 0.95, `by age, cost ${cost}`);
      const line = useful({ policy: "queue", queueMax: 100 });
      assert.ok(cost === 1 ? line > 0.95 : line < 0.05, `a line of 100, cost ${cost}: ${line}`);
    }
});
