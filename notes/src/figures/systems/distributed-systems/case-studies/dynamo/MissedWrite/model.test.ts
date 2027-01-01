import assert from "node:assert/strict";
import { test } from "node:test";
import { N, NODES, parse, run } from "./model.ts";
import { parts } from "./render.ts";

const states = [...Array(1 << NODES.length)].map((_, m) => NODES.map((_, i) => !!(m & (1 << i))));

test("the nodes used are found by walking the list, for every pair of moments", () => {
  for (const write of states)
    for (const read of states) {
      const o = run({ write, read });
      const walk = (up: boolean[]) => {
        const out: number[] = [];
        let i = 0;
        while (i < NODES.length && out.length < N) { if (up[i]) out.push(i); i++; }
        return out;
      };
      assert.deepEqual(o.has, walk(write));
      assert.deepEqual(o.asked, walk(read));
      assert.equal(o.pairs.length, [0, 0, 1, 3][o.asked.length]);
      // C(asked - both, 2) of the pairs miss.
      const without = o.asked.filter((i) => !o.has.includes(i)).length;
      assert.equal(o.pairs.filter((p) => !p.finds).length, (without * (without - 1)) / 2 + 0);
      // Every substitute holds one hint, for a home node that was down.
      o.has.filter((i) => i >= N).forEach((i) => assert.equal(write[o.hintFor[i]!], false));
    }
});

test("one node down at each moment is never enough, two down at one of them can be", () => {
  const down = (up: boolean[]) => up.filter((u) => !u).length;
  const misses = (write: boolean[], read: boolean[]) => run({ write, read }).pairs.some((p) => !p.finds);
  for (const write of states) for (const read of states) if (down(write) <= 1 && down(read) <= 1) assert.equal(misses(write, read), false);
  assert.ok(misses(states[63], states[60]) && misses(states[60], states[63]));
});

test("a write that was refused is not said to be found or missed", () => {
  for (const write of states) for (const read of states) {
    const p = parts({ write, read });
    const refused = write.filter(Boolean).length < 2;
    if (refused) assert.equal(p.pairs, "");
    assert.equal(/acknowledged|finds the write/.test(p.score) && refused, false);
  }
});

test("one node changing state is never enough, two of the first three are", () => {
  for (const write of states)
    for (const read of states) {
      const changed = write.filter((w, i) => w !== read[i]).length;
      const misses = run({ write, read }).pairs.some((p) => !p.finds);
      if (write.filter(Boolean).length >= N && changed < 2) assert.equal(misses, false);
    }
  assert.equal(run(parse("/ read AB")).pairs.filter((p) => !p.finds).length, 1);
  assert.equal(run(parse("write AB / ")).pairs.filter((p) => !p.finds).length, 1);
  assert.equal(run(parse(" / ABC")).pairs.filter((p) => !p.finds).length, 3);
  assert.equal(run(parse("write B / read")).pairs.filter((p) => !p.finds).length, 0);
});
