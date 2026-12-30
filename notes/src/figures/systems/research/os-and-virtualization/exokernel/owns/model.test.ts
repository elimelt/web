import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { play } from "./model.ts";
import { PROGRAMS } from "./programs.ts";
import { questions, render, result } from "./render.ts";

const verdicts = (source: string): boolean[] => play(source).steps.map((s) => s.ok);

test("what the text says of each program", () => {
  assert.deepEqual(verdicts(PROGRAMS.always), [false]);
  assert.deepEqual(verdicts(PROGRAMS.later), [true, false]);
  assert.deepEqual(verdicts(PROGRAMS.honest), [true, true, false]);
  assert.deepEqual(verdicts(PROGRAMS.counts), [true, true, true]);
  assert.match(result(play(PROGRAMS.counts)), /The program can read block 7/);
  assert.deepEqual(play(PROGRAMS.later).steps[1].answers, [[], [9, 7]]);
});

test("a second run starts afresh", () => {
  assert.deepEqual(play(PROGRAMS.counts), play(PROGRAMS.counts));
});

test("changing the argument or an earlier answer gains nothing", () => {
  assert.deepEqual(verdicts("function owns(m) { m[1] = 7; return m.slice(0, 1).filter(Boolean); }"), [true, true, false]);
  assert.deepEqual(verdicts("const a = []; function owns(m) { a.length = 0; if (m[0]) a.push(9); setTimeout(() => a.push(7)); return a; }"), [true, true, false]);
});

test("bad programs get a sentence, not a crash", () => {
  for (const [source, says] of [
    ["", /function called owns/],
    ["const owns = 3", /function called owns/],
    ["function owns(m) { return", /SyntaxError/],
    ["function owns(m) { return 7 }", /list of block numbers/],
    ["function owns(m) { return ['7'] }", /"7"/],
    ["function owns(m) { return [undefined] }", /undefined/],
    ["function owns(m) { return Array(300).fill(1) }", /300/],
    ["function owns(m) { return m.x.y }", /TypeError/],
    ["function owns(m) { throw null }", /null/],
  ] as const) assert.match(result(play(source)), says, source);
});

test("the finished picture has all three checks", () => {
  assert.equal(render().match(/<li /g)?.length, 3);
  assert.match(questions(play(PROGRAMS.always)), /it must own nothing/);
});

test("the kernel printed in the text", () => {
  const cwd = fileURLToPath(new URL("../../../../../../../content/systems/research/os-and-virtualization/exokernel-experiments/", import.meta.url));
  execFileSync(process.execPath, ["--test", "kernel.test.js"], { cwd, env: { ...process.env, NODE_TEST_CONTEXT: undefined } });
});
