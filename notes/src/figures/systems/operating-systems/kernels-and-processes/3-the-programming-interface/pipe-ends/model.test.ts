import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { blocking } from "./render.ts";
import { fewest, NAMES, run, SPARES, type Pipeline, type Row, type Spare } from "./model.ts";

const dir = new URL("../../../../../../../content/systems/operating-systems/kernels-and-processes/3-the-programming-interface-experiments/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, dir), "utf8");

/** The line of pipeline_cut.c that closes each spare. */
const LINE: Record<Spare, number> = { "left-read": 1, "left-write": 2, "right-read": 4, "right-write": 5, "shell-read": 6, "shell-write": 7 };

interface Run { cut: number; cmd: Pipeline; end: string; left: [string, string, number][]; out: string }

test("the model ends as each of the 128 recorded runs did", () => {
  const runs: Run[] = JSON.parse(read("cuts.json"));
  assert.equal(runs.length, 128);
  assert.equal(new Set(runs.map((r) => `${r.cmd}${r.cut}`)).size, 128);
  for (const r of runs) {
    const open = new Set(SPARES.filter((s) => (r.cut >> LINE[s]) & 1));
    assert.equal(r.cut & ~SPARES.reduce((m, s) => m | (1 << LINE[s]), 0), 0);
    const o = run(r.cmd, open);
    const at = `${r.cmd} without lines ${r.cut.toString(2)}`;
    assert.equal(o.hung, r.end === "hung", at);
    assert.equal(o.out, r.out.trim(), at);
    const left = r.left.map(([name]) => (name === "pipeline_cut" ? "the shell" : name)).sort();
    const alive = (["shell", "left", "right"] as Row[]).filter((x) => !o.gone.includes(x)).map((x) => NAMES[r.cmd][x]);
    assert.deepEqual(alive.sort(), left, at);
    // The sleeper is in the call the figure names.
    for (const [name, call] of r.left) assert.equal(call, { wc: "read", yes: "write" }[name] ?? "wait4", at);
  }
});

test("one forgotten close: two hang each pipeline, two do no harm", () => {
  const hangs = (p: Pipeline) => SPARES.filter((s) => run(p, new Set([s])).hung);
  assert.deepEqual(hangs("ls"), ["shell-write", "right-write"]);
  assert.deepEqual(hangs("yes"), ["shell-read", "left-read"]);
  assert.equal(fewest(), 4);
  // The figure opens with every spare open and exactly those four marked.
  assert.deepEqual([...blocking(new Set(SPARES))].sort(), ["left-read", "right-write", "shell-read", "shell-write"]);
});

test("the printed pipeline is the recorded one", () => {
  const stmts = (s: string) => [...s.matchAll(/\b(pipe\(p\)|dup2\([^;]*\)|close\([^;]*\)|wait\(NULL\)|execlp\("(?:ls|wc)[^;]*\))(?=[;)])/g)].map((m) => m[1].replace(/\)\)$/, ")"));
  const printed = stmts(read("pipeline.c"));
  assert.equal(printed.length, 13);
  assert.deepEqual(printed, stmts(read("pipeline_cut.c")));
});
