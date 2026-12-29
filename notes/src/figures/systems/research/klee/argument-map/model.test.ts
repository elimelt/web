// The symbolic model against the compiled C: two-characters.txt and lines.json
// were written by klee-experiments/check.py from runs of expand.c itself.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { N, PATHS, chars, expected, explore, kind, pathOf, text, trace } from "./model.ts";

const data = (name: string) => readFileSync(new URL(`../../../../../../content/systems/research/klee-experiments/${name}`, import.meta.url), "utf8");
const grid = data("two-characters.txt").trimEnd().split("\n");
const crashes = (letter: string) => letter < "a";

test("13 paths split the 16,384 arguments as the compiled program does", () => {
  assert.equal(PATHS.length, 13);
  assert.equal(PATHS.reduce((n, p) => n + p.size, 0), N * N);
  const letter = new Map<number, string>();
  for (let first = 0; first < N; first++)
    for (let second = 0; second < N; second++) {
      const inside = PATHS.filter((p) => p.sets[0][first] && p.sets[1][second]);
      assert.equal(inside.length, 1);
      const p = pathOf(first, second);
      const real = grid[second][first];
      assert.equal(letter.get(p) ?? real, real, `${first},${second}`);
      letter.set(p, real);
      assert.equal(PATHS[p].crash !== null, crashes(real));
    }
  assert.equal(new Set(letter.values()).size, 13);
});

test("every argument really runs the lines and the crash of its path", () => {
  for (let first = 0; first < N; first++)
    for (let second = 0; second < N; second++) {
      const p = PATHS[pathOf(first, second)];
      const t = trace([first, second]);
      assert.equal(t.crash, p.crash);
      assert.deepEqual(t.lines, p.lines);
    }
});

test("lines of safe arguments match gcov", () => {
  for (const [arg, lines] of Object.entries(JSON.parse(data("lines.json")) as Record<string, number[]>)) {
    const ours = trace(chars(arg)).lines.sort((a, b) => a - b);
    // gcov also counts octal() itself, the function's head and its last brace.
    assert.deepEqual(ours, lines.filter((l) => l !== 1 && l !== 4 && l !== 30), arg);
  }
});

test("numbers the page prints", () => {
  assert.deepEqual([1, 2, 3].map((n) => explore(n).length), [4, 13, 43]);
  assert.equal(explore(3).filter((p) => p.crash !== null).reduce((n, p) => n + p.size, 0), 16384);
  assert.equal(PATHS[0].size, 125 * 125);
  assert.equal(PATHS.filter((p) => p.size === 1).length, 4);
  assert.equal(PATHS.filter((p) => p.crash).reduce((n, p) => n + p.size, 0), 127);
  assert.equal(PATHS.filter((p) => p.lines.includes(18)).reduce((n, p) => n + p.size, 0), 253);
  assert.ok(PATHS.every((p) => p.crash === null || p.crash === 18));
  assert.equal(expected(1000).toFixed(1), "8.6");
  assert.equal(expected(16384).toFixed(1), "11.5");
  assert.equal(kind(PATHS[pathOf(...(chars("\\[") as [number, number]))]), "escape");
});

test("each pick satisfies its own conditions", () => {
  for (const p of PATHS) {
    const a = chars(p.pick);
    assert.equal(PATHS[pathOf(a[0] ?? 0, a[1] ?? 0)], p);
    assert.equal(text([a[0] ?? 0, a[1] ?? 0]), p.pick);
  }
});
