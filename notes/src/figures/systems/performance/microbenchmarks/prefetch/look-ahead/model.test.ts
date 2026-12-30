import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { AHEAD, build, WORK } from "./data.ts";
import { CORE, moment, nsPerElement, unroll } from "./model.ts";
import { cells, data, render, said } from "./render.ts";

const NOTE = new URL("../../../../../../../content/systems/performance/microbenchmarks/", import.meta.url);
const read = (f: string) => readFileSync(new URL(f, NOTE), "utf8");
const sim = JSON.parse(read("prefetch-experiments/window_sim.json"));
const near = (a: number, b: number, share: number, what: string) => assert.ok(Math.abs(a - b) <= share * b, `${what}: ${a} against ${b}`);

test("the model agrees with the cycle-by-cycle one", () => {
  for (const work of WORK) for (const ahead of AHEAD) near(nsPerElement({ work, ahead }), sim.ahead[work][ahead], 0.07, `${work} rounds, ${ahead} ahead`);
  const many = { ...CORE, scheduler: 1e9, registers: 1e9 };
  const limits = { "reorder buffer": many, "and scheduler": { ...many, scheduler: 98 }, "and registers": CORE };
  for (const [name, core] of Object.entries(limits)) {
    for (const work of [4, 16, 64]) {
      const [load, counter] = sim.limits[name][work];
      near(nsPerElement({ work, ahead: 0 }, core), load, 0.03, `${name}, ${work}, load`);
      near(nsPerElement({ work, ahead: 0, counter: true }, core), counter, 0.03, `${name}, ${work}, counter`);
    }
  }
});

test("without limits but one miss at a time, an element costs a miss", () => {
  const core = { ...CORE, misses: 1 };
  near(nsPerElement({ work: 0, ahead: 0 }, core), CORE.missNs, 0.01, "one buffer");
});

test("an element is 8 instructions and 7 a round, of which 3 a round and the sum wait", () => {
  assert.equal(unroll({ work: 0, ahead: 0 }, 1).length, 8);
  assert.equal(unroll({ work: 16, ahead: 0 }, 1).length, 120);
  assert.deepEqual(moment({ work: 16, ahead: 0 }).places, [[0, 49], [1, 49]]);
});

test("data.json is what the model and the recorded runs give", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(build())), data);
});

test("no moment has more than the core can hold", () => {
  for (const work of WORK) {
    for (const ahead of AHEAD) {
      const m = data.model[`${work},${ahead}`];
      assert.ok(m.underWay <= CORE.misses);
      assert.equal(cells(work, ahead).length, CORE.scheduler);
      assert.equal(m.lines.filter((l) => l === "loop" || l === "prefetch").length, m.underWay, `${work},${ahead} all in view`);
      assert.ok(!said(work, ahead).includes("undefined"));
    }
  }
  assert.match(render(), /97|96\.8 ns/);
});

test("the note's table of the two loops is the summary's and the model's", () => {
  const text = read("prefetch.mdx");
  const runs = JSON.parse(read("prefetch-experiments/window_bench-summary.json"));
  const row = (name: string) => text.split("\n").find((l) => l.startsWith(`| ${name}`))!.match(/\d+(\.\d)?/g)!.map(Number);
  assert.deepEqual(row("**Measured**"), [runs.dep[16].median, runs.indep[16].median]);
  assert.deepEqual(row("Model, reorder"), sim.limits["reorder buffer"][16].map(Math.round));
  assert.deepEqual(row("Model, with the scheduler"), sim.limits["and scheduler"][16].map(Math.round));
  assert.deepEqual(row("Model, with registers"), sim.limits["and registers"][16].map(Math.round));
});

test("the printed loop gives the same sums as the plain one", (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "gather-"));
  try {
    execFileSync("gcc", ["-O2", "-Wall", "-Wextra", "-Werror", "-o", path.join(dir, "gather"), new URL("prefetch-experiments/gather.c", NOTE).pathname]);
    assert.equal(execFileSync(path.join(dir, "gather"), { encoding: "utf8" }), "same sums\n");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") t.skip("no gcc here");
    else throw e;
  } finally {
    rmSync(dir, { recursive: true });
  }
});
