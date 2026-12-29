import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import data from "./data.json" with { type: "json" };
import { AIRPORTS, STARTS, all, best, cautious, cost, levels, published } from "./model.ts";

test("every start reaches every airport and reads each list entry once", () => {
  for (const s of STARTS) {
    const ls = levels(s);
    assert.equal(ls.reduce((n, l) => n + l.reached, 0), AIRPORTS);
    assert.equal(cost(ls, all(ls, "reached")), 2 * 19230);
    ls.forEach((l, i) => {
      assert.ok(l.finds <= l.most);
      assert.equal(l.unreached, ls.slice(i + 1).reduce((n, k) => n + k.reached, 0));
      assert.equal(l.most, ls.slice(i + 1).reduce((n, k) => n + k.reads, 0));
    });
  }
});

test("the published rule picks the sides that bfs.py picks", () => {
  for (const s of STARTS) assert.deepEqual(published(levels(s)), data[s].rows.map((r) => (r[5] ? "unreached" : "reached")));
});

test("totals are the ones a full search counted (who_asks.py)", () => {
  const of = (s: "HNL" | "FRA" | "SEA" | "SYD") => {
    const ls = levels(s);
    return [all(ls, "unreached"), published(ls), cautious(ls), best(ls)].map((x) => cost(ls, x));
  };
  assert.deepEqual(of("HNL"), [61014, 23918, 8710, 8710]);
  assert.deepEqual(of("FRA"), [38137, 8758, 19505, 8602]);
  assert.deepEqual(of("SEA"), [51919, 16130, 10086, 10086]);
  assert.deepEqual(of("SYD"), [58028, 22534, 8419, 8419]);
});

test("Seattle agrees with the profile measured in December 2026", () => {
  const file = new URL("../../../../../../content/algorithms/graphs/BFS-experiments/results.json", import.meta.url);
  const { profile } = JSON.parse(readFileSync(file, "utf8")).flights;
  assert.deepEqual(
    levels("SEA").map((l) => [l.reached, l.most, l.reads, l.finds]),
    profile.levels.map((l: Record<string, number>) => [l.n_f, l.m_u, l.td, l.bu]),
  );
});
