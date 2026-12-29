import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { N, pick, refused, type Data } from "./model.ts";
import { drawing } from "./render.ts";

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const data: Data = read("./data.json");
const settings = [1, 2, 3].flatMap((R) => [1, 2, 3].map((W) => [R, W]));

test("the page's data is what quorums.go wrote", () => {
  const full = read("../../../../../../../content/systems/distributed-systems/case-studies/dynamo-experiments/quorums.json");
  for (const k of ["times", "up", "down"] as const) assert.deepEqual(data[k], full[k]);
});

test("with every node up, overlapping quorums never miss and others do", () => {
  for (const [R, W] of settings) for (const c of pick(data, "up", R, W)) assert.equal(c.stale.every((p) => p === 0), R + W > N);
});

test("PBS (2012), Table 4 and section 5.3", () => {
  const [disk, ssd] = pick(data, "up", 1, 1);
  assert.ok(Math.abs(1 - disk.stale[0] - 0.439) < 0.006);
  assert.ok(Math.abs(1 - ssd.stale[0] - 0.974) < 0.002);
  assert.ok(Math.abs(disk.writeP999! - 10.99) < 0.2);
  assert.ok(Math.abs(pick(data, "up", 2, 2)[0].writeP999! - 20.97) < 0.4);
});

test("long after the write, misses follow the binomial count of nodes down", () => {
  // The write is on the three home nodes by then. With k of them down, the read asks
  // 3 - k that have it and k that don't, and misses if its first R answers are all from the k.
  const choose = (n: number, k: number): number => (k < 0 || k > n ? 0 : k === 0 ? 1 : (choose(n - 1, k - 1) * n) / k);
  for (const [R, W] of settings)
    for (const c of pick(data, "down", R, W)) {
      let p = 0;
      for (let k = R; k <= N; k++) p += (choose(N, k) * c.down ** k * (1 - c.down) ** (N - k) * choose(k, R)) / choose(N, R);
      const got = c.stale[c.stale.length - 1];
      assert.ok(Math.abs(got - p) < 6 * Math.sqrt(p / 6e6) + 0.004 * p, `R${R} W${W} ${c.down}: ${got} against ${p}`);
    }
});

test("refused, against every combination of nodes", () => {
  for (const f of [0.01, 0.05, 0.1])
    for (const k of [1, 2, 3]) {
      let p = 0;
      for (let m = 0; m < 8; m++) {
        const up = [0, 1, 2].filter((i) => m & (1 << i)).length;
        if (up < k) p += (1 - f) ** up * f ** (3 - up);
      }
      assert.ok(Math.abs(refused(f, k) - p) < 1e-12);
    }
});

test("every setting draws with numbers in range", () => {
  for (const [R, W] of settings) for (const mode of ["up", "down"] as const) {
    const svg = drawing(data, mode, R, W);
    assert.ok(!/NaN|Infinity|undefined/.test(svg), `${mode} ${R} ${W}`);
  }
});
