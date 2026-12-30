import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DOOR, EXIT, KEY, ROWS, START, ahead, name, same, search, step, type Direction, type State } from "./model.ts";

const folder = new URL("../../../../../../content/algorithms/practice/bfs-pattern-experiments/", import.meta.url);
const reference = JSON.parse(readFileSync(new URL("reference.json", folder), "utf8")) as Record<string, Record<string, number>>;

const walk = (ways: string): State | null => {
  const names: Record<string, Direction> = { u: "up", r: "right", d: "down", l: "left" };
  return [...ways].reduce<State | null>((s, w) => s && step(s, names[w]), { cell: START, key: false });
};

test("the figure and the Python file have the same maze", () => {
  const source = readFileSync(new URL("bfs_pattern.py", folder), "utf8");
  assert.ok(source.includes(`"""\n${ROWS.join("\n")}\n"""`));
});

test("marking cells: networkx's distances, and 34 steps out", () => {
  const s = search("cell");
  assert.equal(s.route!.length - 1, 34);
  assert.equal(s.last, 34);
  for (const m of s.marks) {
    assert.equal(m.steps, reference.cell[name(m.cell)]);
    assert.equal(m.key, m.steps >= 8);
  }
  assert.equal(s.marks.length, Object.values(reference.cell).filter((n) => n <= 34).length);
  assert.ok(!s.marks.some((m) => same(m.cell, DOOR)));
});

test("marking cells with the corridor blocked: no way out", () => {
  const s = search("cell", true);
  assert.equal(s.route, null);
  assert.deepEqual(Object.fromEntries(s.marks.map((m) => [name(m.cell), m.steps])), Object.fromEntries(Object.entries(reference.blocked)));
  assert.equal(search("cell, key", true).route!.length - 1, 18);
});

test("marking cell and key: networkx's distances on both floors, and 18 steps out", () => {
  const s = search("cell, key");
  assert.equal(s.route!.length - 1, 18);
  for (const key of [false, true]) {
    const want = Object.entries(reference[key ? "holding" : "without"]).filter(([, n]) => n <= 18);
    const got = s.marks.filter((m) => m.key === key).map((m) => [name(m.cell), m.steps]);
    assert.deepEqual(Object.fromEntries(got), Object.fromEntries(want));
  }
});

test("walking: the door needs the key, and walls stop", () => {
  assert.equal(walk("d"), null);
  assert.ok(same(walk("llddllll")!.cell, KEY));
  assert.ok(walk("llddllll")!.key);
  assert.ok(same(walk("llddllllrrrruurrdd")!.cell, EXIT));
  assert.deepEqual(ahead({ cell: START, key: false }, "left").map((s) => name(s.cell)), ["5,6", "5,5"]);
  assert.equal(ahead({ cell: START, key: false }, "right").length, 0);
});
