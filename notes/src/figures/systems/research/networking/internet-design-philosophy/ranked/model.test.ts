import assert from "node:assert/strict";
import { test } from "node:test";
import { DECISIONS, GOALS, named, settle, settleAll, toTop, type Goal } from "./model.ts";
import { tally } from "./render.ts";

const changed = (order: Goal[]) => settleAll(order).filter((s) => !s.asBuilt).map((s) => s.decision.id);

test("Clark's order gives the Internet as built", () => assert.deepEqual(changed([...GOALS]), []));

test("accounting first changes one decision, the reverse order all that the seven can reach", () => {
  assert.deepEqual(changed(toTop(GOALS, "account")), ["unit"]);
  assert.deepEqual(changed(toTop(GOALS, "attach")), ["memory"]);
  assert.deepEqual(changed(toTop(GOALS, "cost")), ["promise", "fit"]);
  assert.deepEqual(changed(named("business")), ["memory", "unit"]);
  assert.deepEqual(changed(named("reverse")), ["memory", "promise", "fit", "unit"]);
});

test("survival and accounting change places in the commercial order, and nothing else moves", () => {
  assert.deepEqual(named("business"), ["account", "kinds", "variety", "manage", "cost", "attach", "survive"]);
});

test("the first three goals can trade places without any effect, and the line above the list says so", () => {
  const [a, b, c, ...rest] = GOALS;
  for (const three of [[a, c, b], [b, a, c], [b, c, a], [c, a, b], [c, b, a]]) {
    assert.deepEqual(changed([...three, ...rest]), []);
    assert.match(tally([...three, ...rest]), /^All five decisions stay/);
  }
  assert.equal(tally(GOALS), "All five decisions match the Internet as it was built.");
  assert.equal(tally(named("business")), "Two of the five change: where connection state is kept and what a gateway handles.");
});

test("in every order, no goal that wanted the other option ranks above the one that decides", () => {
  const orders = (g: Goal[]): Goal[][] => (g.length < 2 ? [g] : g.flatMap((x) => orders(g.filter((y) => y !== x)).map((r) => [x, ...r])));
  const all = orders([...GOALS]);
  assert.equal(all.length, 5040);
  for (const order of all) {
    const rank = (g: string) => ["join", ...order].indexOf(g);
    for (const d of DECISIONS) {
      const s = settle(order, d);
      assert.ok(s.why);
      for (const g of s.against) assert.ok(rank(g) > rank(s.by));
    }
  }
});
