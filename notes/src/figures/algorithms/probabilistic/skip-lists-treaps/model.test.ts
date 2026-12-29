import assert from "node:assert/strict";
import { test } from "node:test";
import { N, SEED, draw, list, listCosts, listSearch, longestRise, mean, random, treap, treeOf } from "./model.ts";
import { HEIGHTS, KEYS, TARGET } from "./two-drawings/render.ts";

/** A skip list with nodes and pointers, keys inserted in any order. */
class PointerList {
  head = { key: -1, next: [] as any[] };
  insert(key: number, height: number) {
    const node = { key, next: [] as any[] };
    for (let l = 0; l < height; l++) {
      let at: any = this.head;
      while (at.next[l] && at.next[l].key < key) at = at.next[l];
      node.next[l] = at.next[l];
      at.next[l] = node;
    }
  }
  find(key: number): number {
    let at: any = this.head;
    let comparisons = 0;
    for (let l = this.head.next.length - 1; l >= 0; l--) {
      while (at.next[l]) {
        comparisons++;
        if (at.next[l].key >= key) break;
        at = at.next[l];
      }
    }
    assert.equal(at.next[0].key, key);
    return comparisons + 1;
  }
}

/** A treap as in Seidel and Aragon: insert at a leaf, rotate up. Returns depths. */
function rotated(order: number[], priority: number[]): number[] {
  type T = { key: number; l: T; r: T } | null;
  const put = (t: T, key: number): NonNullable<T> => {
    if (!t) return { key, l: null, r: null };
    if (key < t.key) {
      const l = (t.l = put(t.l, key));
      if (l && priority[l.key] > priority[t.key]) return (t.l = l.r), (l.r = t), l;
    } else {
      const r = (t.r = put(t.r, key));
      if (r && priority[r.key] > priority[t.key]) return (t.r = r.l), (r.l = t), r;
    }
    return t;
  };
  let root: T = null;
  for (const k of order) root = put(root, k);
  const depth: number[] = [];
  const walk = (t: T, d: number): void => {
    if (!t) return;
    depth[t.key] = d;
    walk(t.l, d + 1);
    walk(t.r, d + 1);
  };
  walk(root, 1);
  return depth;
}

const shuffled = (n: number, r: () => number) => {
  const tag = Array.from({ length: n }, r);
  return tag.map((_, i) => i).sort((a, b) => tag[a] - tag[b]);
};

test("list costs match a list of pointers built in random order", () => {
  for (let seed = 1; seed <= 60; seed++) {
    const { heights } = draw(seed, seed);
    const l = new PointerList();
    for (const k of shuffled(seed, random(seed))) l.insert(k, heights[k]);
    const want = heights.map((_, k) => l.find(k));
    assert.deepEqual(listCosts(heights), want);
    assert.deepEqual(heights.map((_, k) => listSearch(heights, k).length + 1), want);
  }
  assert.deepEqual(listCosts([]), []);
});

test("treap depths match insertion with rotations in random order", () => {
  for (let seed = 1; seed <= 60; seed++) {
    const { priorities } = draw(seed, seed);
    assert.deepEqual(treeOf(priorities).depth, rotated(shuffled(seed, random(seed)), priorities));
  }
});

test("means over many draws are the exact expectations", () => {
  const n = 256;
  let l = 0;
  let t = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const d = draw(seed, n);
    l += mean(listCosts(d.heights)) / 400;
    t += mean(treeOf(d.priorities).depth) / 400;
  }
  let harmonic = 0;
  for (let k = 1; k <= n; k++) harmonic += 1 / k;
  let exact = 1;
  for (let m = 1; m <= n; m++) for (let i = 0; i < 50; i++) exact += (1 - (1 - 0.5 ** (i + 1)) ** (m - 1) + 1 - (1 - 0.5 ** i) ** (n - m + 1)) / n;
  assert.ok(Math.abs(l - exact) < 0.15, `${l} ${exact}`);
  assert.ok(Math.abs(t - (2 * (1 + 1 / n) * harmonic - 3)) < 0.1);
});

test("a search of the list reads the keys on the tree's path", () => {
  const { heights } = draw(3, 200);
  const t = treeOf(heights);
  const up = (k: number): number[] => (k < 0 ? [] : [...up(t.parent[k]), k]);
  heights.forEach((h, k) => {
    const read = [...new Set(listSearch(heights, k).map((v) => v.key))];
    // For a target taller than 1 the search goes on below it, past smaller keys.
    if (h === 1) assert.deepEqual(read, up(k));
    else for (const key of up(k)) assert.ok(read.includes(key));
  });
  const drawn = listSearch(HEIGHTS, TARGET);
  assert.deepEqual([...new Set(drawn.map((v) => KEYS[v.key]))], [55, 13, 30, 37, 42]);
  assert.equal(drawn.filter((v) => KEYS[v.key] === 55).length, 3);
  assert.equal(drawn.length + 1, 8);
});

test("the staircase is a longest rising run", () => {
  for (let seed = 1; seed <= 150; seed++) {
    const { heights, priorities } = draw(seed, 1 + (seed % 11));
    for (const xs of [heights, priorities]) {
      let best = 0;
      for (let set = 0; set < 1 << xs.length; set++) {
        const some = xs.filter((_, i) => (set >> i) & 1);
        if (some.every((x, i) => !i || some[i - 1] < x)) best = Math.max(best, some.length);
      }
      const run = longestRise(xs);
      assert.equal(run.length, best);
      assert.ok(run.every((i, at) => !at || (run[at - 1] < i && xs[run[at - 1]] < xs[i])));
    }
  }
  assert.deepEqual(longestRise([]), []);
});

test("sparing a staircase deletes as many keys as asked, and only high ones", () => {
  for (const n of [0, 4, 60, 128, 192]) {
    const { there, stairs: marked } = treap(draw(SEED), "staircase", n);
    const { priorities } = draw(SEED);
    assert.equal(there.filter((t) => !t).length, n);
    assert.ok(marked.every((k, i) => there[k] && (!i || (marked[i - 1] < k && priorities[marked[i - 1]] < priorities[k]))));
    // Every key left above the lowest deleted one is a step.
    const floor = Math.min(...priorities.filter((_, k) => !there[k]));
    priorities.forEach((p, k) => assert.ok(!there[k] || p < floor || marked.includes(k)));
  }
});

test("what the note says about the figure", () => {
  const d = draw(SEED);
  assert.equal(d.heights.filter((h) => h > 1).length, 128);
  const at = (how: "random" | "highest" | "staircase", n: number) => [list(d, how, n).mean.toFixed(1), treap(d, how, n).mean.toFixed(1)];
  assert.deepEqual(at("random", 0), ["15.8", "9.3"]);
  assert.deepEqual(at("random", 128), ["13.6", "8.1"]);
  assert.deepEqual(at("highest", 128), ["65.5", "7.7"]);
  assert.deepEqual(at("staircase", 128), ["23.2", "14.4"]);
  assert.equal(list(d, "highest", 192).there.filter(Boolean).length, N - 192);
});
