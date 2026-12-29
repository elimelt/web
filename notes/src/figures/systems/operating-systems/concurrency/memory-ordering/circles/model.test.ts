import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { MACHINES, PAIRS, TESTS, links, order, parse, run, strange, type Pair } from "./model.ts";

// orders.py tries every order of the operations and knows nothing of circles.
const expected: Record<string, Record<string, boolean>> = JSON.parse(readFileSync(new URL("./expected.json", import.meta.url), "utf8"));

test("a circle is open exactly when some order gives the result", () => {
  assert.deepEqual(Object.keys(expected).sort(), TESTS.map((t) => t.id).sort());
  let n = 0;
  for (const t of TESTS) {
    for (const [keep, possible] of Object.entries(expected[t.id])) {
      const kept = new Set(keep.split("+") as Pair[]);
      assert.equal(order(t, kept) !== null, possible, `${t.id} with ${keep || "nothing"} kept`);
      n++;
    }
  }
  assert.equal(n, 8 * 16);
});

test("the order shown gives the result and breaks no kept pair", () => {
  for (const t of TESTS)
    for (let bits = 0; bits < 16; bits++) {
      const kept = new Set(PAIRS.filter((_, i) => bits & (1 << i)));
      const at = order(t, kept);
      if (!at) continue;
      const end = run(t, at);
      for (const [name, value] of Object.entries(strange(t))) assert.equal(end[name], value, `${t.id} ${name}`);
      for (const l of links(t)) if (l.pair && kept.has(l.pair)) assert.ok(at.indexOf(l.from) < at.indexOf(l.to));
    }
});

test("with fences: open exactly when some order respects them and gives the result", () => {
  const permute = (xs: number[]): number[][] => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => permute(xs.toSpliced(i, 1)).map((p) => [x, ...p])));
  for (const t of TESTS) {
    const good = permute(t.ring.map((_, i) => i)).filter((at) => {
      const end = run(t, at);
      return Object.entries(strange(t)).every(([name, value]) => end[name] === value);
    });
    const inside = links(t).filter((l) => l.pair);
    for (const m of MACHINES)
      for (const a of [false, true])
        for (const b of [false, true]) {
          const on = [a, b];
          const fences = new Set(inside.filter((_, i) => on[i]).map((l) => t.ring[l.from].thread));
          const some = good.some((at) => inside.every((l, i) => (!on[i] && !m.kept.includes(l.pair!)) || at.indexOf(l.from) < at.indexOf(l.to)));
          assert.equal(order(t, new Set(m.kept), fences) !== null, some, `${t.id} ${m.id} ${on}`);
        }
  }
});

test("states named in the text", () => {
  const now = { test: "SB", kept: new Set(PAIRS), fences: new Set([0]) };
  assert.deepEqual([...parse("R:x86", now).kept], MACHINES[1].kept);
  assert.equal(parse("MP", now).kept.size, 4);
  assert.deepEqual([...parse("MP:WW", now).kept], ["WW"]);
  assert.equal(parse(":weak", now).test, "SB");
  assert.equal(parse("SB:x86", now).fences.size, 0);
  const possible = (state: string) => {
    const s = parse(state, now);
    return order(TESTS.find((t) => t.id === s.test)!, s.kept, s.fences) !== null;
  };
  assert.equal(possible("SB:x86:0"), true);
  assert.equal(possible("SB:x86:0+1"), false);
  assert.equal(possible("R:x86:1"), false);
  assert.equal(possible("R:weak:1"), true);
  assert.equal(possible("R:weak:0+1"), false);
});
