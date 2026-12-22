// Checks the vacuum horizon figure against two references: the five session
// types measured on PostgreSQL 16 (mvcc-experiments/horizon.json), which must
// split into "VACUUM removes dead versions" and "every dead version is
// pinned" exactly as measured, and a separate Python implementation of the
// horizon rule and page pruning (vacuum-horizon-lanes.gen.py) run on 200
// random session sets.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { load } from "./load.mjs";

const m = await load("components/vacuum-horizon-lanes/model.ts");
const { render } = await load("components/vacuum-horizon-lanes/render.ts");
const measured = JSON.parse(readFileSync(new URL("../../../../content/systems/databases/mvcc-experiments/horizon.json", import.meta.url)));
const random = JSON.parse(readFileSync(new URL("./vacuum-horizon-lanes.fixture.json", import.meta.url)));

test("the five measured session types", () => {
  // As in horizon.py: the holder opens its transaction and runs a statement
  // before the updates, gets an xid if the case says so, and stays open
  // through VACUUM, which runs after all the updates.
  for (const r of measured) {
    const sessions = r.holder_db
      ? [{ level: r.holder_level === "repeatable read" ? "rr" : "rc", db: r.holder_db === "mvcc" ? "same" : "other", begin: 1, query: 2, write: r.holder_has_xid ? 3 : null, end: 100 }]
      : [];
    const o = m.simulate(sessions, 99);
    assert.equal(o.removable > 0, r.removed > 0, JSON.stringify(r));
    assert.equal(o.pinned > 0, r.dead_not_removable > 0, JSON.stringify(r));
    if (r.dead_not_removable > 0) assert.equal(o.removable + o.pruned, 0);
  }
});

test("agrees with the Python model on random session sets", () => {
  assert.equal(random.length, 200);
  let pinnedCases = 0;
  for (const c of random) {
    const o = m.simulate(c.sessions, c.vacuum);
    const got = { horizon: o.horizon, removable: o.removable, pinned: o.pinned, pruned: o.pruned, hot: o.hot, pages: o.pages, horizons: o.updates.map((u) => [u.tick, u.horizon]) };
    assert.deepEqual(got, c.out, JSON.stringify(c.sessions));
    if (o.pinned) pinnedCases++;
  }
  assert.ok(pinnedCases > 20, `only ${pinnedCases} cases pin anything`);
});

test("an idle BEGIN holds nothing until its first statement", () => {
  const s = { level: "rr", db: "same", begin: 0, query: 50, write: null, end: 100 };
  const before = m.simulate([s], 40);
  assert.equal(before.pinned, 0);
  const after = m.simulate([s], 90);
  assert.ok(after.pinned > 0);
});

test("clampSession keeps times ordered", () => {
  const s = { level: "rr", db: "same", begin: 10, query: 20, write: 30, end: 40 };
  assert.equal(m.clampSession(s, "begin", 35).begin, 20);
  assert.equal(m.clampSession(s, "end", 5).end, 31);
  assert.equal(m.clampSession(s, "query", 90).query, 39);
});

test("render returns the finished figure with controls disabled", () => {
  const html = render({});
  assert.match(html, /<figure class="vacuum-horizon-lanes">/);
  assert.ok(!/<(select|button|input)(?![^>]*disabled)[^>]*>/.test(html), "every control starts disabled");
  assert.match(html, /role="slider"/);
  assert.match(html, /VACUUM at tick 74/);
});
