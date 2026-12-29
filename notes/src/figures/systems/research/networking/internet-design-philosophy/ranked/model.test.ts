import assert from "node:assert/strict";
import { test } from "node:test";
import { DECISIONS, GOALS, settle, settleAll, toTop, type Goal } from "./model.ts";

const changed = (order: Goal[]) => settleAll(order).filter((s) => !s.asBuilt).map((s) => s.decision.id);

test("Clark's order gives the Internet as built", () => assert.deepEqual(changed([...GOALS]), []));

test("accounting first changes one decision, the reverse order all that the seven can reach", () => {
  assert.deepEqual(changed(toTop(GOALS, "account")), ["unit"]);
  assert.deepEqual(changed(toTop(GOALS, "attach")), ["memory"]);
  assert.deepEqual(changed(toTop(GOALS, "cost")), ["promise", "fit"]);
  assert.deepEqual(changed([...GOALS].reverse()), ["memory", "promise", "fit", "unit"]);
});

test("in every order, no goal that wanted the other option ranks above the one that decides", () => {
  const orders = (g: Goal[]): Goal[][] => (g.length < 2 ? [g] : g.flatMap((x) => orders(g.filter((y) => y !== x)).map((r) => [x, ...r])));
  const all = orders([...GOALS]);
  assert.equal(all.length, 5040);
  for (const order of all) {
    const rank = (g: string) => ["join", ...order].indexOf(g);
    for (const d of DECISIONS) {
      const s = settle(order, d);
      for (const g of s.against) assert.ok(rank(g) > rank(s.by));
    }
  }
});
