import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { shapes } from "./draw.ts";
import * as nodes from "./nodes/model.ts";
import * as span from "./span/model.ts";
import { mulberry32, rangeTree, run, size, type Tree } from "./steal.ts";
import * as thief from "./thief/model.ts";

const LAB = new URL("../../../../../../content/systems/scheduling/2-parallel-and-multiprocessor/work-stealing-lab/", import.meta.url);
const read = (name: string) => JSON.parse(readFileSync(new URL(name, LAB), "utf8"));

/** fib(k) goes on with fib(k-2) and offers fib(k-1), as in ws_sim.py. */
function fibTree(k: number): Tree & { k: number[] } {
  const t = { lo: [] as number[], hi: [] as number[], depth: [] as number[], parent: [] as number[], first: [] as number[], second: [] as number[], k: [] as number[] };
  const add = (n: number, parent: number, depth: number, lo: number): number => {
    const id = t.lo.length;
    t.lo.push(lo); t.hi.push(lo + 1); t.depth.push(depth); t.parent.push(parent); t.first.push(-1); t.second.push(-1); t.k.push(n);
    if (n >= 2) {
      t.first[id] = add(n - 2, id, depth + 1, lo);
      t.second[id] = add(n - 1, id, depth + 1, t.hi[t.first[id]]);
      t.hi[id] = t.hi[t.second[id]];
    }
    return id;
  };
  add(k, -1, 0, 0);
  return t;
}

test("fib runs as the Python simulator recorded them", () => {
  for (const f of read("ws-sim-fixtures.json")) {
    const tree = fibTree(f.n);
    const r = run({ tree, workers: f.P, seed: f.seed });
    assert.deepEqual([r.ticks, r.work, r.attempts, r.steals.length, r.peak], [f.T, f.work, f.attempts, f.steals, f.peak_deque], `fib(${f.n}) on ${f.P}, seed ${f.seed}`);
    if (!f.cells) continue;
    const cells = f.cells as string[];
    const stole = cells.flatMap((row, t) => [...row].flatMap((c, w) => (c === "s" ? [`${t + 1} ${w}`] : [])));
    assert.deepEqual(r.steals.map((s) => `${s.tick} ${s.thief}`), stole);
  }
});

test("every call runs once, after its parent, and each tick is work or a try", () => {
  for (const cut of [0.03, 0.3, 0.5, 0.9]) {
    for (const workers of [1, 2, 4, 7]) {
      for (const pick of [undefined, (d: number[]) => d.length - 1]) {
        const tree = rangeTree(300, cut);
        const s = size(tree);
        const r = run({ tree, workers, seed: 5, pick });
        assert.equal(r.work, s.work);
        assert.equal(workers * r.ticks, s.work + r.attempts);
        assert.ok(r.ticks >= Math.max(s.work / workers, s.span));
        assert.equal(tree.lo.length, 599);
        r.at.forEach((t, c) => {
          assert.ok(t > 0);
          if (tree.parent[c] >= 0) assert.ok(t > r.at[tree.parent[c]] && r.joined[c] < r.joined[tree.parent[c]]);
        });
      }
    }
  }
});

test("the span is the run time of a crowd", () => {
  for (const cut of [0.5, 0.8]) {
    const tree = rangeTree(16, cut);
    // Far more workers than calls: a waiting task is found at once, but costs a tick of stealing.
    const r = run({ tree, workers: 64, seed: 1 });
    assert.ok(r.ticks >= size(tree).span && r.ticks < 3 * size(tree).span);
  }
});

test("the drawing covers each row of the tree and nothing twice", () => {
  const tree = rangeTree(97, 0.7);
  const svg = shapes(tree, 97, 10, () => "x");
  const area = [...svg.matchAll(/h([\d.]+)v/g)].reduce((a, m) => a + Number(m[1]), 0);
  assert.ok(Math.abs(area - tree.lo.reduce((a, lo, c) => a + tree.hi[c] - lo, 0)) < 1);
});

test("the text on the thief", () => {
  const oldest = thief.play(thief.auto("oldest"));
  const newest = thief.play(thief.auto("newest"));
  assert.equal(oldest.steals.length, 3);
  assert.equal(newest.steals.length, 12);
  const first = thief.play([]);
  assert.equal(first.waiting, 0);
  assert.equal(first.deques[1].length, 4);
  // By hand for the newest, a task of two pieces: its three calls, its join, and the two joins above that waited for it.
  assert.deepEqual([1, 2, 3].map((i) => thief.kept(thief.play([i]), 0)), [41, 11, 6]);
  const small = thief.play([3]);
  const own = small.steals.at(-1)!;
  assert.deepEqual([small.ticks - own.tick - 1, thief.TREE.hi[own.call] - thief.TREE.lo[own.call]], [6, 2]);
  const mean = [0, 0];
  for (let k = 1; k <= 200; k++) {
    const tree = rangeTree(64, (lo, hi) => {
      const random = mulberry32(k * 1e6 + lo * 1009 + hi);
      random();
      return 0.15 + 0.7 * random();
    });
    mean[0] += run({ tree, workers: 2 }).steals.length / 200;
    mean[1] += run({ tree, workers: 2, pick: (d) => d.length - 1 }).steals.length / 200;
  }
  assert.deepEqual(mean.map((m) => m.toFixed(1)), ["4.0", "6.3"]);
  // Any choices at all end in a finished run.
  let choices: number[] = [];
  for (let i = 0; ; i++) {
    const r = thief.play(choices);
    if (r.waiting < 0) break;
    choices = [...choices, (i * 7) % r.deques[1 - r.waiting].length];
  }
});

test("the text on size and span", () => {
  const tries = (pieces: number, cut: number) => span.mean(pieces, cut).attempts;
  assert.ok(Math.abs(tries(4096, 0.5) / tries(64, 0.5) - 4 / 3) < 0.04);
  assert.ok(Math.abs(tries(4096, 0.97) / tries(4096, 0.5) - 11.8) < 0.3);
  const thin = size(span.tree(64, 0.97));
  assert.deepEqual([thin.work, thin.span, span.WORKERS * thin.span - thin.work, Math.round(tries(64, 0.97))], [190, 113, 262, 293]);
  assert.ok(Math.abs(span.mean(4096, 0.9).steals - 50) < 3);
  assert.ok(span.mean(4096, 0.9, "newest").steals > 1100);
  const all = span.sweep();
  const c = all.map((p) => p.attempts / (span.WORKERS * p.span));
  assert.ok(Math.min(...c) > 0.2 && Math.max(...c) < 0.7);
  // The widest gaps: between programs of one size, and between programs of nearly one span.
  const gap = (near: (a: span.Point, b: span.Point) => boolean) => Math.max(...all.flatMap((a) => all.filter((b) => near(a, b)).map((b) => a.attempts / b.attempts)));
  assert.equal(Math.round(gap((a, b) => a.work === b.work)), 12);
  assert.ok(Math.abs(gap((a, b) => Math.abs(Math.log(a.span / b.span)) < 0.1) - 2.6) < 0.05);
  for (const cut of [0.3, 0.1, 0.03]) {
    for (const pieces of [64, 1024, 4096]) {
      const larger = span.mean(pieces, cut);
      const share = larger.attempts / (span.WORKERS * larger.span);
      assert.ok(share > 0.75 && share < 1, `${pieces} ${cut}: ${share}`);
    }
  }
});

test("the text on two nodes", () => {
  const share = (near: boolean, start: boolean) => Math.round(nodes.mean({ near, start }, 200).across * 100);
  assert.deepEqual([share(false, false), share(true, false), share(false, true), share(true, true)], [40, 50, 40, 20]);
  const ticks = (near: boolean, start: boolean) => nodes.mean({ near, start }, 200).ticks;
  assert.equal(Math.round(100 * (1 - ticks(true, true) / ticks(false, false))), 11);
  assert.equal(Math.round(100 * (ticks(true, false) / ticks(false, false) - 1)), 5);
  const rare = nodes.mean({ near: true, start: true }, 200, 16);
  assert.ok(rare.across < 0.005);
  assert.equal(Math.round(100 * (1 - rare.ticks / ticks(false, false))), 24);
  let newest = 0;
  for (let s = 1; s <= 200; s++) newest += nodes.across(run({ tree: nodes.TREE, workers: 8, seed: s, pick: (d) => d.length - 1, cost: (c, w) => (nodes.home(c) === nodes.node(w) ? nodes.NEAR : nodes.FAR) })) / 200;
  assert.equal(Math.round(100 * newest), 41);
  let kept = 0;
  for (let s = 1; s <= 200; s++) {
    const r = nodes.once({ near: true, start: false }, s);
    if (nodes.node(r.steals.find((x) => x.call === nodes.TREE.second[0])!.thief) === 0) kept++;
  }
  assert.ok(kept >= 196);
});

test("the text on a second run over the same array", () => {
  const again = (workers: number) => {
    let same = 0, before: number[] | null = null;
    for (let s = 1; s <= 200; s++) {
      const r = run({ tree: nodes.TREE, workers, seed: s, cost: () => 6 });
      const by = nodes.LEAVES.map((c) => r.by[c]);
      if (before) by.forEach((w, i) => (same += w === before![i] ? 1 : 0));
      before = by;
    }
    return Math.round((100 * same) / 199 / nodes.PIECES);
  };
  assert.equal(again(8), 15);
});

test("the text on the machine", () => {
  const rows = read("bench-summary.json");
  const ms = (mode: string, workers: number, n = 32, cutoff = 2) => rows.find((r: Record<string, unknown>) => r.workload === "fib" && r.mode === mode && r.workers === workers && r.n === n && r.cutoff === cutoff);
  assert.equal(ms("ws", 2).spawns, 3524577);
  assert.equal(ms("ws", 2).steals_median, 15);
  assert.deepEqual([ms("central", 1), ms("central", 2), ms("ws", 1), ms("ws", 2)].map((r) => Math.round(r.median_s * 1000)), [106, 913, 52, 26]);
  assert.equal(ms("ws", 2, 42, 16).steals_median, 17);
  assert.equal(ms("ws", 2, 42, 16).median_s.toFixed(2), "0.18");
  assert.equal(ms("seq", 1, 42, 0).median_s.toFixed(2), "0.36");
});
