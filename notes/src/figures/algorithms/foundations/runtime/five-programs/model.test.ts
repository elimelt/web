import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { GUESSES, PROGRAMS, length, nearest, sizeOf } from "./model.ts";
import { render } from "./render.ts";

const folder = new URL("../../../../../../content/algorithms/foundations/runtime-experiments/", import.meta.url);
const python = readFileSync(new URL("five_programs.py", folder), "utf8");
const recorded = JSON.parse(readFileSync(new URL("counts.json", folder), "utf8"));

test("the page prints the Python that was counted", () => {
  for (const p of PROGRAMS) assert.ok(python.includes(`\n\n${p.code}\n\n`), p.name);
});

test("counts agree with the Python originals", () => {
  assert.deepEqual(Object.keys(recorded), PROGRAMS.map((p) => p.name));
  for (const p of PROGRAMS) {
    const n = sizeOf(p);
    assert.deepEqual(recorded[p.name], { n, at_n: p.count(n), at_2n: p.count(2 * n) });
  }
});

test("counts agree with closed forms", () => {
  const lg = (n: number) => 31 - Math.clz32(n);
  const closed: Record<string, (n: number) => number> = {
    halve: lg,
    pairs: (n) => (n * (n - 1)) / 2,
    grow: (n) => 2 ** (lg(n) + 1) - 1,
    strides: (n) => Array.from({ length: n }, (_, i) => Math.ceil(n / (i + 1))).reduce((a, b) => a + b),
    calls: (n) => 2 ** (n + 1) - 1,
  };
  for (const p of PROGRAMS) for (let n = 1; n <= (p.name === "calls" ? 12 : 130); n++) assert.equal(p.count(n), closed[p.name](n), `${p.name} ${n}`);
});

test("the answer called right is the nearest, and each is right once", () => {
  for (const p of PROGRAMS) assert.equal(nearest(p.count(sizeOf(p)), p.count(2 * sizeOf(p))), p.right, p.name);
  assert.deepEqual(new Set(PROGRAMS.map((p) => p.right)), new Set(GUESSES.map((g) => g.id)));
});

test("equal factors draw equal bars, and only the last runs off", () => {
  assert.equal(length(4) / length(2), 2);
  const html = render();
  assert.equal(html.match(/fp-off/g)?.length, 1);
  assert.ok(html.includes("2,097,151") && html.includes("×2.17"));
});
