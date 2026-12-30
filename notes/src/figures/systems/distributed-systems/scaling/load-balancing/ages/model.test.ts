import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };
import { freshLimit, meanTime, simulate } from "./model.ts";
import { AGES, COMPARE, START, curves, least, lowest, servers, verdict } from "./render.ts";
import { ROWS, SPAN, look } from "./window.ts";

const GO = new URL("../../../../../../../content/systems/distributed-systems/scaling/load-balancing-experiments/sim/stale.json", import.meta.url);
const near = (got: number, want: number, share: number, what: string) => assert.ok(Math.abs(got - want) <= share * want, `${what}: ${got}, expected ${want}`);

test("the stored curves agree with the Go simulator of the experiments", () => {
  const rows = (JSON.parse(readFileSync(GO, "utf8")) as { D: number; Rho: number; T: number; MeanResponse: number }[]).filter((r) => r.Rho === data.load);
  let compared = 0;
  for (const [a, age] of data.ages.entries())
    for (const [c, d] of data.compare.entries()) {
      const same = rows.filter((r) => r.D === d && r.T === age).map((r) => r.MeanResponse);
      if (!same.length) continue;
      compared++;
      near(data.means[a][c][0], same.reduce((x, y) => x + y) / same.length, 0.03, `${d} compared, age ${age}`);
    }
  assert.equal(compared, 4 * 7);
});

test("current counts come close to the limit for many servers", () => {
  // The limit holds as n grows with d fixed, so only small d are near it at 100 servers.
  for (const d of [1, 2, 3, 4, 5]) near(data.means[0][data.compare.indexOf(d)][0], freshLimit(data.load, d), 0.06, `${d} compared`);
});

test("one server compared is the plain single queue, and data.json is what the model gives", () => {
  near(meanTime({ n: 100, load: 0.5, d: 1, age: 0 }, 60_000, 3), 2, 0.03, "load 0.5");
  near(meanTime({ n: 100, load: 0.9, d: 10, age: 10 }, 60_000, 9), data.means[AGES.indexOf(10)][COMPARE.indexOf(10)][0], 0.05, "10 compared, age 10");
});

test("a server never receives requests much faster than d times its even share", () => {
  // Between copies, the server that looks emptiest is drawn by d in n requests at most.
  for (const d of [2, 10]) {
    const age = 200;
    const start = new Array<number>(100).fill(0);
    const got = new Array<number>(100).fill(0);
    const last = new Array<number>(100).fill(0);
    let periods = 0;
    let most = 0;
    simulate({ n: 100, load: 0.9, d, age }, 5, (t) => t > 5 * age + 1, {
      change(_t, s, count) {
        if (count > last[s]) got[s]++;
        last[s] = count;
      },
      board() {
        if (periods++) most = Math.max(most, ...got.map((g, s) => (g - start[s]) / age));
        got.forEach((g, s) => (start[s] = g));
      },
    });
    assert.ok(most < d * 0.9 * 1.25, `${d}: ${most}`);
    // With ten compared several servers tie for emptiest and share the favour.
    assert.ok(most > d * 0.9 * (d === 2 ? 0.8 : 0.5), `${d}: ${most}`);
  }
});

test("the drawn window holds the work it should", () => {
  for (const [d, age] of [[1, 0], [100, 10], [2, 10]]) {
    const { pieces, copies } = look({ n: 100, load: 0.9, d, age });
    const perRow = new Array<number>(ROWS).fill(0);
    for (const p of pieces) {
      assert.ok(p.from >= 0 && p.to <= SPAN && p.to > p.from && p.held > 0);
      perRow[p.row] += p.to - p.from;
    }
    // Whatever the rule, servers are busy about 90% of the time.
    near(perRow.reduce((a, b) => a + b) / (ROWS * SPAN), 0.9, 0.09, `busy, ${d} compared, age ${age}`);
    if (age) assert.deepEqual(copies.map((t) => Math.round(t)), [0, 10, 20, 30, 40, 50]);
  }
});

test("the herd at time 30, as the text tells it", () => {
  const held = new Array<number>(100).fill(0);
  const copies = new Map<number, number[]>();
  const got = new Set<number>();
  simulate({ n: 100, load: 0.9, d: 100, age: 10 }, 4, (t) => t > 340, {
    change(t, s, count) {
      if (t > 330 && count > held[s]) got.add(s);
      held[s] = count;
    },
    board: (t, counts) => copies.set(t, Array.from(counts)),
  });
  const [before, after] = [copies.get(330)!, copies.get(340)!];
  const empty = before.flatMap((x, s) => (x ? [] : [s]));
  assert.equal(empty.length, 15);
  assert.ok([...got].every((s) => empty.includes(s)));
  assert.deepEqual([Math.min(...empty.map((s) => after[s])), Math.max(...empty.map((s) => after[s]))], [34, 57]);
  assert.equal(after.filter((x) => !x).length, 28);
  // The same run is the one drawn.
  const { pieces } = look({ n: 100, load: 0.9, d: 100, age: 10 });
  assert.equal(new Set(pieces.filter((p) => p.from < 40 && p.to >= 40 && p.held >= 34 && p.held <= 57 && p.row >= 30).map((p) => p.row)).size, 8);
});

test("the lowest points the text names", () => {
  assert.deepEqual(AGES.map((_, a) => COMPARE.filter((_, c) => lowest({ compare: c, age: a }))), [[100], [5, 7], [4], [3], [2], [2], [2], [1]]);
  assert.ok(AGES.every((_, a) => lowest({ compare: least(a), age: a })));
  assert.match(verdict({ compare: COMPARE.indexOf(2), age: AGES.indexOf(10) }), /No other number/);
  assert.doesNotMatch(verdict(START), /No other number/);
  for (let c = 0; c < COMPARE.length; c++) for (let a = 0; a < AGES.length; a++) assert.doesNotMatch(curves({ compare: c, age: a }) + servers({ compare: c, age: a }), /NaN|undefined/);
});

test("a queue served in turn is less even with more balancers, and one balancer's own count is the servers' own", () => {
  // One balancer going round gives each server every hundredth arrival: G/M/1 with nearly even gaps.
  // Its mean time is 1 / (1 - x), where x = E[exp(-(1 - x) gap)] and gap ~ Erlang(100) of mean 1/0.9.
  let x = 0.5;
  for (let i = 0; i < 2000; i++) x = (1 + (1 - x) / 90) ** -100;
  near(data.alone.turn[0][0], 1 / (1 - x), 0.03, "round robin");
  assert.equal(data.alone["inflight-100"][0][0], data.means[0].at(-1)![0]);
  assert.equal(data.alone["inflight-2"][0][0], data.means[0][1][0]);
  assert.ok(data.alone.turn.at(-1)![0] > data.alone.turn[0][0]);
  // A lone balancer that also subtracts what was answered knows every count.
  const lone = { n: 100, load: 0.9, d: 100, balancers: 1 };
  near(meanTime({ ...lone, age: 10, sees: "net" }, 40_000, 2), meanTime({ ...lone, age: 0, sees: "inflight" }, 40_000, 2), 0.02, "report less answered");
});
