import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { MAX_CORES, RECORDED, bill, tidy, type Job } from "./model.ts";
import { CROWDED, OPENING, headline, plate } from "./render.ts";

const near = (a: number, b: number, by = 1e-9) => assert.ok(Math.abs(a - b) <= by * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
const jobs: Job[] = [];
for (const cores of [1, 2, 3, 4, 13, 14, 19, 64]) for (const serial of [0, 0.5, 5, 50]) for (const each of [0, 0.1, 0.5]) for (const grow of ["work", "time"] as const) jobs.push({ cores, serial, each, grow });

test("the areas add up to cores times seconds", () => {
  for (const j of jobs) {
    const b = bill(j);
    near(b.work + b.idle + b.talking, b.total);
    near(b.total, j.cores * b.time);
  }
});

test("same work gives Amdahl's law and, with coordination, the Universal Scalability Law", () => {
  for (const j of jobs.filter((j) => j.grow === "work")) {
    const [s, k, n] = [j.serial / 100, j.each / 100, j.cores];
    if (!k) near(bill(j).speedup, 1 / (s + (1 - s) / n));
    near(bill(j).speedup, n / (1 + s * (n - 1) + k * n * (n - 1)));
  }
});

test("same time gives Gustafson's law, and Amdahl's with the grown job's own share", () => {
  for (const j of jobs.filter((j) => j.grow === "time" && !j.each)) {
    const [s, n] = [j.serial / 100, j.cores];
    const b = bill(j);
    near(b.speedup, n - s * (n - 1));
    const own = j.serial / b.work;
    near(b.speedup, 1 / (own + (1 - own) / n));
  }
});

test("the numbers in the text", () => {
  const at = (cores: number, serial = 5, grow: Job["grow"] = "work", each = 0) => bill({ cores, serial, each, grow });
  near(at(64).time, 6.484375);
  assert.equal(at(64).speedup.toFixed(1), "15.4");
  assert.equal(((100 * at(64).idle) / at(64).total).toFixed(0), "76");
  near(at(19).speedup, 10);
  assert.deepEqual([at(16), at(8, 2.5), at(8)].map((b) => b.speedup.toFixed(1)), ["9.1", "6.8", "5.9"]);
  assert.equal(at(64, 2.5).speedup.toFixed(1), "24.9");
  assert.equal(at(128).speedup.toFixed(1), "17.4");
  const more = at(64, 5, "time");
  assert.deepEqual([more.idle, more.work, more.total, more.speedup], [at(64).idle, 6085, 6400, 60.85]);
});

test("0.5 s for each other core: 14 cores are best, and 64 finish after 3", () => {
  const time = (cores: number) => bill({ ...CROWDED, cores }).time;
  const all = Array.from({ length: MAX_CORES }, (_, i) => time(i + 1));
  assert.equal(all.indexOf(Math.min(...all)) + 1, 14);
  assert.ok(time(64) > time(3) && time(64) < time(2));
  // One core-second for each of the 2,016 pairs.
  assert.equal(bill(CROWDED).talking, (64 * 63) / 2);
});

test("the recorded runs are the medians in raw.jsonl and lie near the law", () => {
  const runs = readFileSync("content/systems/performance/scaling-experiments/raw.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l));
  for (const [grow, workload] of [["work", "amdahl"], ["time", "weak"]] as const) {
    RECORDED[grow].forEach((t, i) => {
      const s = runs.filter((r) => r.workload === workload && r.n === i + 1).map((r) => r.seconds).sort((a, b) => a - b);
      assert.equal(s.length, 7);
      assert.equal(t, s[3]);
      near((t / RECORDED[grow][0]) * 100, bill({ ...OPENING, grow, cores: i + 1 }).time, 0.025);
    });
  }
});

test("any input ends inside the drawing", () => {
  assert.deepEqual(tidy({ cores: 1e9, serial: -3, each: NaN, grow: "x" as never }), { cores: 64, serial: 0, each: 0, grow: "work" });
  assert.equal(headline(tidy({ ...OPENING, cores: 0 })), "1.0 times as fast");
  assert.match(plate(OPENING), /315.*76%/);
});
