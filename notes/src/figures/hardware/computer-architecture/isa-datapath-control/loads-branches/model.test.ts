import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PATHS, time } from "../clock-paths/model.ts";
import { PROGRAMS, cpi, even, shortWins, single } from "./model.ts";

const file = new URL("../../../../../../content/hardware/computer-architecture/isa-datapath-control-experiments/results/rv32im-O2.jsonl", import.meta.url);

test("the mix is the recorded one", () => {
  const rows = readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(rows.length, 18);
  rows.forEach((r, i) => {
    const p = PROGRAMS[i];
    assert.equal(p.name, r.elf);
    assert.ok(Math.abs(p.loads - r.mix.load / r.instructions) < 1e-5);
    assert.ok(Math.abs(p.branches - r.mix.branch / r.instructions) < 1e-5);
    // The class counts give the same cycles as the short formula.
    const cycles = Object.entries(r.mix as Record<string, number>).reduce((n, [k, v]) => n + v * (k === "load" ? 5 : k === "branch" ? 3 : 4), 0);
    assert.ok(Math.abs(cycles / r.instructions - cpi(p)) < 1e-4);
  });
});

test("what the text says", () => {
  assert.deepEqual(PATHS.map(([, p]) => time(p)), [500, 600, 700, 800]);
  assert.equal(single(100), 800);
  assert.equal(even(100), 0);
  const wins = (r: number) => PROGRAMS.filter((p) => shortWins(p, r)).map((p) => p.name);
  assert.deepEqual(wins(100), ["aha-mont64", "huffbench", "md5sum", "tarfind"]);
  assert.equal(wins(80).length, 0);
  assert.equal(wins(125).length, 18);
  const c = PROGRAMS.map(cpi).sort((a, b) => a - b);
  assert.equal(c[0].toFixed(2), "3.84");
  assert.equal(c[17].toFixed(2), "4.23");
  assert.equal(((c[8] + c[9]) / 2).toFixed(2), "4.04");
});
