import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BINS, GAINS, ROWS, SAMPLES, gain } from "./model.ts";
import { render } from "./render.ts";

const raw = (name: string) => readFileSync(new URL(`../../../../../../content/systems/performance/microbenchmarks/${name}`, import.meta.url), "utf8");

/** Medians straight from the rows, written independently of two_passes.py. */
function medians(text: string): Map<string, number[]> {
  const all = new Map<string, number[]>();
  for (const part of text.split(/^process=\d+ /m).slice(1)) {
    const pages = part.match(/^pages=(\w+)/)![1];
    for (const m of part.matchAll(/^\d+,(\d+),\d+,([\d.]+)$/gm)) {
      const key = `${pages} ${m[1]}`;
      all.set(key, [...(all.get(key) ?? []), Number(m[2])]);
    }
  }
  return all;
}
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
};

test("every median matches the raw rows of both passes", () => {
  [raw("mlp_bench-results-pass1.txt"), raw("mlp_bench-results.txt")].forEach((text, i) => {
    const all = medians(text);
    assert.equal(all.size, 44);
    for (const r of ROWS) {
      const xs = all.get(`${r.pages} ${r.chains}`)!;
      assert.equal(xs.length, SAMPLES[i]);
      assert.ok(Math.abs(median(xs) - (i ? r.second : r.first)) < 1e-4);
    }
  });
});

test("what the text says about them", () => {
  assert.equal(GAINS.length, 44);
  assert.ok(GAINS.every((g) => g > 0));
  assert.equal(GAINS[0].toFixed(1), "2.0");
  assert.equal(GAINS[43].toFixed(1), "16.1");
  assert.equal(median(GAINS).toFixed(1), "7.1");
  assert.equal(BINS.reduce((a, b) => a + b), 44);
  const one = ROWS.find((r) => r.pages === "2m" && r.chains === 1)!;
  assert.ok(gain(one) > 14 && gain(one) < 16);
  assert.equal(render().match(/<i>/g)?.length, 44);
});

test("what the two records say differed", () => {
  const field = (text: string, name: string) => text.match(new RegExp(`^${name}=(.*)$`, "m"))![1];
  const [a, b] = [raw("mlp_bench-results-pass1.txt"), raw("mlp_bench-results.txt")];
  assert.deepEqual([field(a, "measured_at_utc"), field(b, "measured_at_utc")], ["2026-11-15T10:49:17Z", "2026-11-15T10:53:28Z"]);
  assert.deepEqual([field(a, "affinity_cpu"), field(b, "affinity_cpu")], ["2", "1"]);
  assert.deepEqual([field(a, "loadavg_before").slice(0, 4), field(b, "loadavg_before").slice(0, 4)], ["1.07", "0.72"]);
  for (const same of ["source_sha256", "cpu_model", "kernel", "compiler", "build_flags"]) assert.equal(field(a, same), field(b, same));
});
