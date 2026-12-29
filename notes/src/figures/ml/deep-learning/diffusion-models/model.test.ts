import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CORNERS, SIGMAS, WIDTH, average, corner, flat, gaussians, guided, levels, network, noise, predictNoise, radius, shares, walk } from "./model.ts";

const dir = new URL("../../../../../content/ml/deep-learning/diffusion-2d/", import.meta.url);
const json = (name: string) => JSON.parse(readFileSync(new URL(name, dir), "utf8"));
const near = (a: ArrayLike<number>, b: ArrayLike<number>, tol: number) => {
  assert.equal(a.length, b.length);
  for (let i = 0; i < a.length; i++) assert.ok(Math.abs(a[i] - b[i]) <= tol, `${i}: ${a[i]} against ${b[i]}`);
};
const fixtures = json("fixtures.json");
const eight = flat(json("points-eight.json").points, 200);

test("the noise levels are the harness's", () => {
  for (const [t, ab] of Object.entries<number>(fixtures.alpha_bars_linear)) near([SIGMAS[+t]], [Math.sqrt((1 - ab) / ab)], 1e-9 * SIGMAS[+t]);
  for (const [k, ts] of Object.entries<number[]>(fixtures.timesteps)) assert.deepEqual(levels(+k), ts.map((t) => SIGMAS[t]));
});

test("network and walk repeat the harness's DDIM runs", () => {
  for (const name of ["moons", "eight", "spiral"]) {
    const f = fixtures.datasets[name];
    const w = json(`weights-${name}.json`);
    f.t.forEach((t: number, i: number) => near(predictNoise(w)(Float64Array.from(f.x[i]), t), f.eps[i], 1e-9));
    const big = Math.sqrt(1 + SIGMAS[999] ** 2);
    const run = walk(network(w), levels(10), flat(f.start).map((v) => v * big));
    near(run.states.at(-1)!, flat(f.ddim10.at(-1)), 1e-7);
    near(run.guesses[4], flat(f.ddim10_x0[4]), 1e-7);
  }
});

test("the average is the clean point that minimises the expected squared error", () => {
  // Brute force: throw noise at the data, keep what lands near the noisy point, average its origins.
  const sigma = 0.8;
  const [x, y] = [0.9, 0.5];
  const z = gaussians(2 * 400_000, 5);
  let n = 0;
  const mean = [0, 0];
  for (let i = 0; i < 400_000; i++) {
    const d = i % (eight.length / 2);
    const [cx, cy] = [eight[2 * d], eight[2 * d + 1]];
    if (Math.hypot(cx + sigma * z[2 * i] - x, cy + sigma * z[2 * i + 1] - y) > 0.12) continue;
    n++;
    mean[0] += cx;
    mean[1] += cy;
  }
  near(average(eight)(Float64Array.of(x, y), sigma), mean.map((m) => m / n), 0.04);
});

test("guess = noisy + sigma^2 * slope of the log density, with and without a width", () => {
  for (const [data, width] of [[eight, 0], [CORNERS, WIDTH]] as const)
    for (const sigma of [0.3, 1, 4]) {
      const v = sigma ** 2 + width ** 2;
      const log = (x: number, y: number) => {
        let s = 0;
        for (let i = 0; i < data.length; i += 2) s += Math.exp(-((x - data[i]) ** 2 + (y - data[i + 1]) ** 2) / (2 * v));
        return Math.log(s);
      };
      const [x, y, h] = [1.1, -0.4, 1e-4];
      const slope = [(log(x + h, y) - log(x - h, y)) / (2 * h), (log(x, y + h) - log(x, y - h)) / (2 * h)];
      near(average(data, width)(Float64Array.of(x, y), sigma), [x + sigma ** 2 * slope[0], y + sigma ** 2 * slope[1]], 1e-5 * v);
    }
});

test("extremes: no noise gives the nearest point, endless noise the mean", () => {
  const p = average(eight)(Float64Array.of(eight[0], eight[1]), 1e-6);
  near(p, eight.slice(0, 2), 1e-9);
  const mean = [0, 1].map((c) => eight.filter((_, i) => i % 2 === c).reduce((a, b) => a + b) / (eight.length / 2));
  near(average(eight)(Float64Array.of(3, 3), 1e5), mean, 1e-3);
  near([shares(9, 9, 1e-3, eight).reduce((a, b) => a + b)], [1], 1e-9);
});

test("the listing in the note gives the same walk", (t) => {
  let out = "";
  const code = `
import json, sys, numpy as np
sys.path.insert(0, ${JSON.stringify(dir.pathname)}); sys.dont_write_bytecode = True
from tiny_diffusion import best_guess, walk
q = json.load(sys.stdin); start = np.array(q["start"]).reshape(-1, 2); data = np.array(q["data"]).reshape(-1, 2)
class Rng:
    def __init__(self): self.first = True
    def standard_normal(self, shape):
        z = start if self.first else np.zeros(shape); self.first = False; return z
print(json.dumps(walk(lambda x, s: best_guess(x, s, data), q["sigmas"], len(start), Rng()).ravel().tolist()))`;
  const start = gaussians(40, 9);
  try {
    out = execFileSync("python3", ["-c", code], { input: JSON.stringify({ start: [...start], data: [...eight], sigmas: levels(12) }), encoding: "utf8", stdio: ["pipe", "pipe", "ignore"] });
  } catch {
    return t.skip("no python3 with numpy here");
  }
  near(walk(average(eight), levels(12), start.map((z) => z * SIGMAS[999])).states.at(-1)!, JSON.parse(out), 1e-9);
});

test("what the text says about the figures", () => {
  const start = noise(300, 1);
  const exact = average(CORNERS, WIDTH);
  const net = network(json("weights-eight.json"));
  const end = (g: typeof exact, k: number) => radius(walk(g, levels(k), start).states.at(-1)!);
  assert.ok(end(exact, 1) < 0.02 && end(net, 1) > 2.5);
  assert.ok(end(exact, 3) < 0.5 && end(net, 3) < 0.65);
  assert.ok(end(exact, 20) > 1.35 && end(net, 20) > 1.35);
  const all = flat(json("points-eight.json").points);
  const wanted = all.filter((_, i) => [1, 2, 3].includes(corner(all[i & ~1], all[i | 1])));
  const middle = (w: number) => {
    const x = walk(guided(average(wanted), average(all), w), levels(50), start).states.at(-1)!;
    return Array.from({ length: 300 }, (_, i) => corner(x[2 * i], x[2 * i + 1])).filter((c) => c === 2).length / 300;
  };
  console.log("share in the middle cluster", middle(0), middle(1), middle(3));
  assert.ok(middle(0) < 0.42 && middle(3) > 0.65);
});
