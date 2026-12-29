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

test("states named in the text", () => {
  const now = { test: "SB", kept: new Set(PAIRS) };
  assert.deepEqual([...parse("R:x86", now).kept], MACHINES[1].kept);
  assert.equal(parse("MP", now).kept.size, 4);
  assert.deepEqual([...parse("MP:WW", now).kept], ["WW"]);
  assert.equal(parse(":weak", now).test, "SB");
});
