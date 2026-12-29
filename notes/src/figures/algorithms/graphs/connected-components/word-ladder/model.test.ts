// The expected values come from results/count_words.txt, made by count_words.py,
// which shares no code with the figure.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ask, build, neighbors } from "./model.ts";
import { OPENING } from "./render.ts";

const folder = new URL("../../../../../../content/algorithms/graphs/connected-components-experiments/", import.meta.url);
const g = build(readFileSync(new URL("five-letter-words.txt", folder), "utf8"));
const recorded = readFileSync(new URL("results/count_words.txt", folder), "utf8");

test("the graph has the recorded words, edges and components", () => {
  let ends = 0;
  for (let v = 0; v < g.words.length; v++) for (const _ of neighbors(g, v)) ends++;
  const sizes = new Map<number, number>();
  for (const s of g.size) if (s) sizes.set(s, (sizes.get(s) ?? 0) + 1);
  const list = [...sizes].sort((a, b) => b[0] - a[0]);
  const components = list.reduce((n, [, c]) => n + c, 0);
  const line = `${g.words.length} words, ${ends / 2} edges, ${components} components, by size [${list.map(([s, c]) => `(${s}, ${c})`).join(", ")}]`;
  assert.equal(recorded.split("\n")[0], line);
});

test("ladders change one letter at a time and are as short as the recorded ones", () => {
  assert.deepEqual(ask(g, "bread", "toast"), OPENING);
  for (const [, a, z, steps] of recorded.matchAll(/^(\w{5}) to (\w{5}), (\d+) steps/gm)) {
    const { way } = ask(g, a, z);
    assert.equal(way!.length - 1, Number(steps), `${a} ${z}`);
    way!.slice(1).forEach((w, i) => assert.equal([...w].filter((c, k) => c !== way![i][k]).length, 1));
    assert.ok(way!.every((w) => g.index.has(w)));
  }
});

test("words without a way, words not listed, one word twice", () => {
  assert.deepEqual(ask(g, "pizza", "bread"), { ends: [{ word: "pizza", name: "pizza", size: 1 }, { word: "bread", name: "aahed", size: 14349 }] });
  assert.equal(ask(g, "audio", "addle").ends[0].size, 10);
  assert.equal(ask(g, "audio", "bread").way, undefined);
  assert.deepEqual(ask(g, "zzzzz", "").ends, [{ word: "zzzzz" }, { word: "" }]);
  assert.deepEqual(ask(g, "bread", "bread").way, ["bread"]);
});
