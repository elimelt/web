import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PLANS, Z, low, stop } from "./peek/model.ts";
import { view as peek } from "./peek/render.ts";
import { clean, gamblers, wait } from "./pattern/model.ts";
import { table } from "./pattern/render.ts";
import { AT, LIMIT, SHARES, paths } from "./wealth/model.ts";
import { view as wealth, y } from "./wealth/render.ts";
import { eachSale } from "./walk.ts";

const root = new URL("../../../../../", import.meta.url);
const reference = JSON.parse(readFileSync(new URL("content/math/probability/martingales-experiments/figure.json", root), "utf8"));
const near = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} against ${b}`);

test("the printed chances of finding a winner are check.py's", () => {
  for (const p of PLANS) near(p.chance, reference.peek[p.every], 0.00006, `every ${p.every}`);
});

test("and a walk followed sale by sale here gives the same", () => {
  for (const p of PLANS) {
    // alive[i] is the chance of a lead of i - 201 with no p < 0.05 at a look so far.
    const size = 1200;
    let alive = new Float64Array(2 * size + 1);
    alive[size] = 1;
    let found = 0;
    for (let n = 1; n <= 10_000; n++) {
      const next = new Float64Array(2 * size + 1);
      for (let i = 1; i < 2 * size; i++) if (alive[i]) { next[i - 1] += alive[i] / 2; next[i + 1] += alive[i] / 2; }
      if (n % p.every === 0) for (let i = 0; i <= 2 * size; i++) if (Math.abs(i - size) >= Z * Math.sqrt(n)) { found += next[i]; next[i] = 0; }
      for (let i = 0; i <= 2 * size; i++) if (next[i] < 1e-18) next[i] = 0;
      alive = next;
    }
    near(p.chance, found, 0.0001, `every ${p.every}`);
  }
});

test("the drawn experiments are typical, and more looks never find less", () => {
  let last = 0;
  for (const p of PLANS) {
    const n = low.filter((row) => stop(row, p.every) >= 0).length;
    near(n, 100 * p.chance, 10, `every ${p.every}`);
    assert.ok(n >= last);
    assert.equal(peek(p.every).stopped, n);
    last = n;
  }
});

test("the gamblers hold the mean wait", () => {
  for (const [pattern, mean] of Object.entries(reference.patterns)) assert.equal(wait(pattern), mean, pattern);
  assert.equal(wait(""), 0);
  assert.equal(clean("1a0 2" + "1".repeat(50)), "10" + "1".repeat(10));
  assert.deepEqual(gamblers("101").map((g) => g.lost), [0, 1, 0]);
  assert.match(table(""), /Type a pattern/);
  assert.match(table("01111110"), /<b>258<\/b>/);
});

test("wealth is 2^n over (n+1) times n choose a, and stops at 20", () => {
  const lg = [0];
  for (let i = 1; i <= 10_001; i++) lg[i] = lg[i - 1] + Math.log10(i);
  paths(0.525).slice(0, 10).forEach((p, run) => {
    let k = 0;
    let first = 0;
    eachSale(run, 0.525, (n, a) => {
      const log = n * Math.log10(2) - lg[n + 1] + lg[a] + lg[n - a];
      if (!first && log >= Math.log10(LIMIT)) first = n;
      if (!first && n === AT[k]) near(p.points[k++], log, 1e-8, `run ${run} at ${n}`);
    });
    assert.equal(p.stop, first);
  });
});

test("the numbers under the paths are check.py's, and the paths agree", () => {
  for (const s of SHARES) {
    const r = reference.watch[String(s.share)];
    near(s.reach, r.by10000, 0.00006, "reach");
    assert.equal(s.half, s.share === 0.5 ? null : r.median);
    near(s.fixed, r.fixed3140, 0.00006, "fixed");
    near(Number(wealth(s.share).stopped), 100 * s.reach, 6, "stopped");
    for (const p of paths(s.share)) for (const v of p.points) assert.ok(y(v) >= 0 && y(v) <= 300, `${v}`);
  }
});
