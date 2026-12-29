import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { EDGES, N, START, lists, mark, parse, table, type Pick } from "./model.ts";
import { caption, render } from "./render.ts";

// Written by check.py from the two functions printed in the note.
const python = JSON.parse(readFileSync(new URL("../../../../../../content/algorithms/graphs/graphs-intro-experiments/one_graph.json", import.meta.url), "utf8"));

const picks: Pick[] = [...EDGES, ...Array.from({ length: N }, (_, v): Pick => [v])];

test("the lists and the table are the ones the Python builds", () => {
  assert.deepEqual({ n: N, edges: EDGES, lists: lists(), table: table() }, python);
});

test("an edge marks one end of each kind, a vertex marks its degree of each", () => {
  for (const pick of picks) {
    const seen = lists().flatMap((l, at) => l.map((to) => mark(pick, at, to)));
    const size = pick.length === 2 ? 1 : lists()[pick[0]].length;
    for (const kind of ["own", "other"]) assert.equal(seen.filter((k) => k === kind).length, size);
  }
});

test("states are read in either order, and nonsense is refused", () => {
  assert.deepEqual(parse("3-2"), [2, 3]);
  assert.deepEqual(parse("4"), [4]);
  for (const bad of ["", "5", "0-3", "x", "1.5"]) assert.equal(parse(bad), null);
});

test("the drawing holds what its labels count", () => {
  const html = render();
  assert.equal(html.match(/class="og-entry/g)?.length, 2 * EDGES.length);
  assert.equal(html.match(/>1<\/td>/g)?.length, 2 * EDGES.length);
  assert.equal(html.match(/<td/g)?.length, N * N);
  for (const kind of ["own", "other"]) assert.equal(html.match(new RegExp(`og-${kind}`, "g"))?.length, 3 + (caption(START).match(new RegExp(`og-${kind}`, "g"))?.length ?? 0));
});
