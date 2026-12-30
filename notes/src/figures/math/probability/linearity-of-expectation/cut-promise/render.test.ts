import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { BEST, HIGH, LOW, MOST, data } from "./render.ts";

const folder = path.join(import.meta.dirname, "../../../../../../content/math/probability/linearity-of-expectation-experiments");
const graph = JSON.parse(readFileSync(path.join(folder, "links.json"), "utf8"));

test("the recorded runs start at half of the links, and the chosen one never falls", () => {
  assert.equal(data.links, graph.links.length);
  for (const run of [data.greedy, ...data.tossed]) {
    assert.equal(run[0], data.links);
    assert.equal(run.length, graph.notes.length + 1);
    for (const twice of run) assert.ok(twice / 2 > LOW && twice / 2 < HIGH);
  }
  data.greedy.reduce((a, b) => (assert.ok(b >= a), b));
});

test("the greedy cut, made again here", () => {
  const side: number[] = [];
  const near: number[][] = graph.notes.map(() => []);
  for (const [a, b] of graph.links) near[a].push(b), near[b].push(a);
  near.forEach((list, v) => {
    const zeros = list.filter((u) => side[u] === 0).length, ones = list.filter((u) => side[u] === 1).length;
    side[v] = zeros <= ones ? 0 : 1;
  });
  assert.equal(graph.links.filter(([a, b]: number[]) => side[a] !== side[b]).length * 2, data.greedy.at(-1));
});

test("the best of the search is graph.txt's, and fits the scale", () => {
  assert.match(readFileSync(path.join(folder, "graph.txt"), "utf8"), new RegExp(`tabu search.*best ${BEST}\\b`));
  assert.ok(BEST < HIGH);
});

test("the million in the caption is graph.txt's", () => {
  assert.match(readFileSync(path.join(folder, "graph.txt"), "utf8"), new RegExp(`1,000,000 tossed cuts.*most ${MOST}\\b`));
});
