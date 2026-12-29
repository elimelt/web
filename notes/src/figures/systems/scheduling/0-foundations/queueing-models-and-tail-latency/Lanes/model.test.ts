import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { BUSY, LONG, MEAN, P_LONG, SEED, SHORT, WORKERS, heldUp, quantile, requests, response, scene, serve, waits, type Requests, type Rule } from "./model.ts";

const here = "../../../../../../../content/systems/scheduling/0-foundations/queueing-lab/five_changes.json";
const python = JSON.parse(readFileSync(new URL(here, import.meta.url), "utf8"));
const mean = (v: Float64Array): number => v.reduce((a, b) => a + b, 0) / v.length;
const RULES: [Rule, string][] = [["own", "today"], ["two", "two"], ["one", "one"], ["turns", "turns"]];

const byHand = (arrive: number[], size: number[], first: number[], other = first.map((w) => 1 - w)): Requests => ({
  arrive: Float64Array.from(arrive), size: Float64Array.from(size), first: Int32Array.from(first), other: Int32Array.from(other),
});

test("three requests, two workers, worked by hand", () => {
  // A (40) and B (1) are sent to worker 0, C (1) as well, a moment later.
  const r = byHand([0, 1, 2], [40, 1, 1], [0, 0, 0]);
  assert.deepEqual([...serve("own", r, 2).done], [40, 41, 42]);
  assert.deepEqual([...serve("two", r, 2).done], [40, 2, 3]);
  assert.deepEqual([...serve("one", r, 2).done], [40, 2, 3]);
  // Turns of 1 ms: A, B, A, C, then A alone.
  assert.deepEqual([...serve("turns", r, 2).done], [42, 2, 4]);
});

test("two counts requests, not work", () => {
  // Worker 0 holds one long request, worker 1 two short ones: the newcomer joins the long one.
  const r = byHand([0, 0.1, 0.2, 0.3], [40, 1, 1, 1], [0, 1, 1, 1], [1, 1, 1, 0]);
  assert.equal(serve("two", r, 2).done[3], 41);
});

test("every rule does all the work, one request per worker at a time", () => {
  const r = requests(20000, 5);
  const work = r.size.reduce((a, b) => a + b, 0);
  for (const [rule] of RULES) {
    const { done, runs } = serve(rule, r);
    const last = new Map<number, number>();
    let sum = 0;
    for (const x of [...runs].sort((a, b) => a.from - b.from)) {
      assert.ok(x.from >= (last.get(x.worker) ?? 0) - 1e-6, rule);
      assert.ok(x.from >= r.arrive[x.request] - 1e-9 && x.to <= done[x.request] + 1e-9);
      last.set(x.worker, x.to);
      sum += x.to - x.from;
    }
    assert.ok(Math.abs(sum - work) < 1e-3, rule);
  }
});

test("with one queue nobody waits while a worker is idle", () => {
  const r = requests(20000, 6);
  const { done } = serve("one", r);
  const starts = done.map((d, i) => d - r.size[i]);
  for (let i = 0; i < 20000; i += 37) {
    if (starts[i] <= r.arrive[i] + 1e-9) continue;
    const t = starts[i] - 1e-6;
    let busy = 0;
    for (let j = Math.max(0, i - 3000); j <= i; j++) if (starts[j] <= t && done[j] > t) busy++;
    assert.equal(busy, WORKERS);
  }
});

test("own queues match the Pollaczek-Khinchine mean", () => {
  const r = requests(3_000_000, 11);
  const load = BUSY / WORKERS;
  const second = (1 - P_LONG) * SHORT ** 2 + P_LONG * LONG ** 2;
  const wait = ((load / MEAN) * second) / (2 * (1 - load));
  const got = mean(waits(r, serve("own", r, WORKERS, false)));
  assert.ok(Math.abs(got / wait - 1) < 0.04, `${got} against ${wait}`);
  // Processor sharing would have mean MEAN / (1 - load); turns of 1 ms come close.
  const turns = mean(response(r, serve("turns", r, WORKERS, false)));
  assert.ok(Math.abs(turns / (MEAN / (1 - load)) - 1) < 0.15, String(turns));
});

test("agrees with the Python simulator", () => {
  for (const kind of ["rare", "smooth"] as const) {
    const runs = [21, 22, 23].map((seed) => requests(1_000_000, seed, WORKERS, kind));
    for (const [rule, name] of RULES) {
      const p = python.changes[kind][name];
      const mine = runs.map((r) => response(r, serve(rule, r, WORKERS, false)));
      for (const [key, q] of [["p50", 0.5], ["p99", 0.99]] as const) {
        const got = mine.reduce((a, t) => a + quantile(t, q), 0) / mine.length;
        const room = 2.5 * p[key].ci95 + 0.02 * p[key].mean;
        assert.ok(Math.abs(got - p[key].mean) < room, `${kind} ${rule} ${key}: ${got} against ${p[key].mean} ± ${p[key].ci95}`);
      }
    }
  }
});

test("the stretch drawn is an ordinary one", () => {
  const s = scene(SEED);
  const share = (rule: Rule): number => heldUp(s, rule).held / heldUp(s, rule).of;
  // Long-run shares of short requests held up for more than 5 ms.
  const r = requests(1_000_000, 3);
  for (const [rule] of RULES) {
    const w = waits(r, serve(rule, r, WORKERS, false)).filter((_, i) => r.size[i] === SHORT);
    const usual = w.filter((x) => x > 5).length / w.length;
    assert.ok(Math.abs(share(rule) - usual) < 0.03, `${rule}: ${share(rule)} against ${usual}`);
  }
});
