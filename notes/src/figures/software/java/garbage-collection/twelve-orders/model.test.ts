import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import reference from "../../../../../../content/software/java/garbage-collection-experiments/twelve-orders.json" with { type: "json" };
import { ORDERS, film, foundAt, type Barrier } from "./model.ts";
import { LOST, cards, says } from "./render.ts";

const BARRIERS: Barrier[] = ["none", "insertion", "deletion"];

test("agrees with twelve_orders.py on what finds C in every order", () => {
  for (const b of BARRIERS) {
    const expected = reference[b] as Record<string, string | null>;
    assert.equal(Object.keys(expected).length, 12);
    assert.equal(ORDERS.length, 12);
    for (const o of ORDERS) {
      const at = foundAt(o, b);
      assert.equal(at < 0 ? null : o[at], expected[o.join(", ")], `${b}: ${o}`);
    }
  }
});

test("one order loses C without a barrier, and none with either", () => {
  assert.deepEqual(ORDERS.filter((o) => foundAt(o, "none") < 0), [ORDERS[LOST]]);
  assert.equal(ORDERS[LOST].join(), "scan A,A.f = C,B.f = null,scan B");
  for (const b of ["insertion", "deletion"] as const) assert.ok(ORDERS.every((o) => foundAt(o, b) >= 0));
  // C ends reachable, from A alone, in all twelve.
  for (const o of ORDERS) assert.deepEqual(film(o, "none").at(-1)!.toC, { A: true, B: false });
});

test("the drawing says what the model found", () => {
  assert.equal(cards("none", LOST).split("frees C").length - 1, 1);
  assert.equal(cards("deletion", LOST).split("frees C").length - 1, 0);
  assert.match(says(LOST, "none"), /freed/);
  assert.match(says(LOST, "insertion"), /A\.f = C/);
});

test("the printed code is GcBench.java apart from comments and line breaks", () => {
  const dir = new URL("../../../../../../content/software/java/garbage-collection-experiments/", import.meta.url);
  const bare = (f: string) => readFileSync(new URL(f, dir), "utf8").replace(/\/\/.*$/gm, "").replace(/\s+/g, "");
  assert.ok(bare("GcBench.java").includes(bare("request-excerpt.java")));
});
