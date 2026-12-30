import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { noiseChance } from "../model.ts";
import { attack, noise, type Mode } from "./model.ts";

const root = new URL("../../../../../../", import.meta.url);
const reference = JSON.parse(readFileSync(new URL("content/math/probability/differential-privacy-experiments/reference.json", root), "utf8"));

test("the attack agrees with NumPy on every setting", () => {
  for (const r of reference.attack) {
    const a = attack(r.k, r.mode as Mode);
    assert.equal(a.found, r.found, `${r.mode} ${r.k}`);
    assert.equal(a.wrong, r.named, `${r.mode} ${r.k}`);
    if (r.k) assert.ok(Math.abs(a.eps - r.eps) < 1e-9);
    r.first.forEach((v: number, i: number) => assert.ok(Math.abs(a.estimate[i] - v) < 1e-7));
  }
});

test("noise from uniform numbers has the right chances", () => {
  const n = 200000;
  for (const eps of [0.5, 0.01]) {
    const seen = new Map<number, number>();
    for (let i = 0; i < n; i++) {
      const z = noise((i + 0.5) / n, eps);
      seen.set(z, (seen.get(z) ?? 0) + 1 / n);
    }
    for (const z of [-40, -2, -1, 0, 1, 2, 7]) assert.ok(Math.abs((seen.get(z) ?? 0) - noiseChance(z, eps)) < 2e-5, `${z} ${eps}`);
  }
});
