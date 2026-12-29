import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { APART, DOTS, depth, height, layout, merge, play, sets, total, type State } from "./model.ts";

const HALVES = "ab cd ef gh ac eg ae";

test("the states the text names", () => {
  const chain = play("ab bc cd de ef fg gh");
  assert.deepEqual([height(chain.first), total(chain.first)], [7, 28]);
  assert.deepEqual([height(chain.smaller), total(chain.smaller)], [1, 7]);
  assert.deepEqual([chain.moved.first.length, chain.moved.smaller.length], [7, 1]);
  // The last one puts a set 2 steps high under one as large but only 1 step high.
  for (const [merges, h] of [["ab cd ef gh", 1], ["ab cd ef gh ac eg", 2], [HALVES, 3], ["ab cd ac ef eg eh", 2], ["ab cd ac ef eg eh ae", 3]] as const) {
    assert.equal(height(play(merges).smaller), h, merges);
  }
});

test("every order of merges stays within the recorded tallest trees", () => {
  // results/tallest.txt comes from tallest.py, a separate search.
  const file = new URL("../../../../../../content/algorithms/graphs/connected-components-experiments/results/tallest.txt", import.meta.url);
  const row = readFileSync(file, "utf8").split("\n").find((l) => l.startsWith(`${DOTS.length} `))!;
  const [, left, right] = row.trim().split(/\s+/).map(Number);
  // Dots are alike, so a state is remembered by the shape of its trees.
  const shape = (s: State) => {
    const tree = (f: readonly number[], v: number): string => `(${f.flatMap((p, c) => (p === v && c !== v ? [tree(f, c)] : [])).sort().join("")})`;
    return sets(s).map(([x]) => {
      const root = (f: readonly number[]) => { let r = x; while (f[r] !== r) r = f[r]; return r; };
      return tree(s.first, root(s.first)) + tree(s.smaller, root(s.smaller));
    }).sort().join("|");
  };
  const seen = new Set<string>();
  const best = [0, 0];
  const visit = (s: State) => {
    const key = shape(s);
    if (seen.has(key)) return;
    seen.add(key);
    best[0] = Math.max(best[0], height(s.first));
    best[1] = Math.max(best[1], height(s.smaller));
    const all = sets(s);
    for (const a of all) for (const b of all) if (a !== b) {
      const next = merge(s, a[0], b[0]);
      // The text: a merge makes a higher tree when what goes under is at least as high.
      for (const rule of ["first", "smaller"] as const) {
        const high = (set: number[]) => Math.max(...set.map((v) => depth(s[rule], v)));
        const [under, over] = next.moved[rule].includes(a[0]) ? [high(a), high(b)] : [high(b), high(a)];
        const joined = Math.max(...[...a, ...b].map((v) => depth(next[rule], v)));
        assert.equal(joined > Math.max(high(a), high(b)), under >= over);
      }
      // What moved is what got one step deeper, and nothing else changed depth.
      for (const rule of ["first", "smaller"] as const) {
        for (let v = 0; v < DOTS.length; v++) assert.equal(depth(next[rule], v) - depth(s[rule], v), next.moved[rule].includes(v) ? 1 : 0);
      }
      visit(next);
    }
  };
  visit(play("ab"));
  assert.deepEqual(best, [left, right]);
});

test("no two dots are drawn in one place, and none outside", () => {
  for (const merges of ["", "ab bc cd de ef fg gh", HALVES, "ha gb"]) {
    const s = play(merges);
    for (const f of [s.first, s.smaller]) {
      const at = layout(f);
      assert.equal(new Set(at.map(({ x, y }) => `${x},${y}`)).size, 8);
      assert.ok(at.every(({ x, y }) => x >= 0 && x <= 7 && y >= 0 && y <= 7));
    }
  }
});

test("merging a set with itself changes nothing", () => {
  const s = play("ab");
  assert.equal(merge(s, 0, 1), s);
  assert.equal(sets(APART).length, 8);
});
