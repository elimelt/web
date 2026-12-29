import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "../word-ladder/model.ts";
import { LARGE, SMALL } from "./render.ts";

const list = new URL("../../../../../../content/algorithms/graphs/connected-components-experiments/five-letter-words.txt", import.meta.url);
const g = build(readFileSync(list, "utf8"));
const at = (w: string) => g.index.get(w)!;

test("the drawing has audio's component, whole and under its first word", () => {
  const name = g.name[at("audio")];
  assert.deepEqual(g.words.filter((_, v) => g.name[v] === name), SMALL);
  assert.equal(g.words[name], SMALL[0]);
});

test("adele is missing from the list, and joins the two components drawn", () => {
  assert.equal(g.index.has("adele"), false);
  const near = g.words.filter((w) => [...w].filter((c, i) => c !== "adele"[i]).length === 1);
  assert.deepEqual([...new Set(near.map((w) => g.words[g.name[at(w)]]))].sort(), [LARGE.name, SMALL[0]]);
  assert.equal(g.size[g.name[at("adela")]], LARGE.size);
  assert.ok(near.includes("addle") && near.includes("adela"));
});
