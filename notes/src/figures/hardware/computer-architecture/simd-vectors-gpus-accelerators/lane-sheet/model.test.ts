import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MACHINES, parse, sheet, totals, type Op, type State } from "./model.ts";

const results = new URL("../../../../../../content/hardware/computer-architecture/simd-vectors-gpus-accelerators-experiments/results/", import.meta.url);
interface Run { loop: string; n: number; minus: number[]; plus_ops: number; minus_ops: number }
const runs = ["x86.json", "lanes.json"].flatMap((f) => JSON.parse(readFileSync(new URL(f, results), "utf8")) as Run[]);

test("every machine issues as many adds and subtracts as the recorded runs", () => {
  const seen = new Set<string>();
  for (const r of runs) {
    const id = r.loop.replace(/_(test|split)$/, "");
    const m = MACHINES.find((x) => x.id === id);
    assert.ok(m, r.loop);
    const rows = sheet(m, { n: r.n, minus: new Set(r.minus), test: r.loop.endsWith("_test") }).flat();
    const count = (op: Op) => rows.filter((x) => x.op === op).length;
    assert.deepEqual([count("+"), count("-")], [r.plus_ops, r.minus_ops], JSON.stringify(r));
    seen.add(r.loop);
  }
  assert.equal(seen.size, 9);
});

test("every element is used exactly once, by the side it takes", () => {
  for (const m of MACHINES)
    for (let n = 1; n <= 64; n++)
      for (const t of [false, true]) {
        const s: State = { n, minus: new Set([0, 5, 6, 7, 31, 32, 63].filter((i) => i < n)), test: t };
        const used = sheet(m, s).flat().flatMap((r) => r.slots.filter((x) => x.state === "used").map((x) => [x.i, r.op] as const));
        assert.equal(used.length, n);
        assert.deepEqual(new Set(used.map(([i]) => i)).size, n);
        for (const [i, op] of used) assert.equal(op, s.minus.has(i) ? "-" : "+");
      }
});

test("the numbers the text gives", () => {
  const all = (state: string) => Object.fromEntries(MACHINES.map((m) => {
    const t = totals(sheet(m, parse(state)));
    return [m.id, [t.rows, t.used, t.slots]];
  }));
  assert.deepEqual(all("n=40"), { avx2: [10, 40, 80], avx512: [6, 40, 96], rvv128: [20, 40, 80], rvv512: [6, 40, 96], warp32: [2, 40, 64] });
  assert.deepEqual(all("n=40; minus=12").warp32, [3, 40, 96]);
  assert.deepEqual(all("n=40; minus=12; test"), { avx2: [6, 40, 48], avx512: [4, 40, 64], rvv128: [11, 40, 44], rvv512: [4, 40, 64], warp32: [3, 40, 96] });
  const every4th = "n=40; minus=0,4,8,12,16,20,24,28,32,36";
  assert.deepEqual(all(every4th + "; test"), { avx2: [10, 40, 80], avx512: [6, 40, 96], rvv128: [20, 40, 80], rvv512: [6, 40, 96], warp32: [4, 40, 128] });
  assert.deepEqual(all("n=40; minus=0,1,2,3,4,5,6,7,8,9; test"), all("n=40; minus=12; test"));
  assert.deepEqual(all("n=43"), { avx2: [16, 43, 86], avx512: [6, 43, 96], rvv128: [22, 43, 88], rvv512: [6, 43, 96], warp32: [2, 43, 64] });
});

test("the fewest elements that make the test useless: one per group of the narrowest machine", () => {
  // A side is skipped wherever a whole group agrees, so every group of m needs one of each.
  const groups = (lanes: number) => Math.ceil(40 / lanes);
  assert.equal(groups(4), 10);
  assert.equal(groups(32), 2);
  const four = MACHINES.find((m) => m.id === "rvv128")!;
  const ten = Array.from({ length: 10 }, (_, k) => 4 * k);
  for (const left of ten) {
    const s: State = { n: 40, minus: new Set(ten.filter((i) => i !== left)), test: true };
    assert.equal(totals(sheet(four, s)).rows, 19);
  }
});
