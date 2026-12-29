import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PROBLEMS, parse, run, type Item } from "./model.ts";

// Written by conditions.py, which has its own loop and its own brute force.
const file = new URL("../../../../../../content/algorithms/practice/sliding-window-experiments/conditions.json", import.meta.url);
const python: Record<string, { works: boolean; tried: number; cases: [Item[], number | null, number | null][] }> = JSON.parse(readFileSync(file, "utf8"));

test("the nine rulings and the answers agree with the Python reference", () => {
  assert.deepEqual(PROBLEMS.map((p) => p.id).sort(), Object.keys(python).sort());
  for (const p of PROBLEMS) {
    assert.equal(p.works, python[p.id].works, p.id);
    for (const [items, found, best] of python[p.id].cases) {
      const r = run(p, items);
      assert.deepEqual([r.found, r.best], [found, best], `${p.id} ${items}`);
    }
  }
});

test("each opening input makes its point", () => {
  for (const p of PROBLEMS) {
    const items = parse(p, p.opening);
    assert.ok(Array.isArray(items));
    const r = run(p, items);
    assert.equal(r.missed === null, p.works, p.id);
    assert.equal(r.lost === null, p.works, p.id);
    assert.ok(r.path.length <= 2 * items.length, p.id);
  }
});

test("a miss is always explained by a failing window the loop was in", () => {
  for (const p of PROBLEMS) {
    for (const [items] of python[p.id].cases) {
      const r = run(p, items);
      if (!r.missed) continue;
      assert.ok(r.lost, `${p.id} ${items}`);
      const [[a, b], [ml, mr]] = [r.lost, r.missed];
      assert.ok(!r.good[a][b] && (p.longest ? a === ml && b < mr : b === mr && a < ml), `${p.id} ${items}`);
    }
  }
});

test("where the loop is right, a row never turns bad and then good again (or the reverse for the shortest)", () => {
  for (const p of PROBLEMS.filter((q) => q.works)) {
    for (const [items] of python[p.id].cases) {
      const { good } = run(p, items);
      const turns = good.flatMap((row, l) => row.slice(l, -1).map((g, i) => [g, row[l + i + 1]]));
      assert.ok(turns.every(([a, b]) => a === b || a === p.longest), `${p.id} ${items}`);
    }
  }
});

test("odd input is turned down or taken whole", () => {
  const [letters, numbers] = [PROBLEMS.find((p) => !p.numbers)!, PROBLEMS.find((p) => p.numbers)!];
  assert.deepEqual(parse(letters, ""), []);
  assert.deepEqual(parse(letters, "A, b"), ["a", "b"]);
  assert.equal(typeof parse(letters, "a1"), "string");
  assert.equal(typeof parse(letters, "a".repeat(5000)), "string");
  assert.deepEqual(parse(numbers, "3 −3,"), [3, -3]);
  assert.equal(typeof parse(numbers, "1e9"), "string");
  for (const p of PROBLEMS) assert.deepEqual([run(p, []).found, run(p, []).best], [null, null]);
});
