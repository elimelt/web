// Checks Maekawa's quorum matrix against maekawa_ref.py in the note's
// experiments, a separate Python implementation: brute-force intersection,
// and the set of reachable deadlocked vote assignments (compared by count and
// SHA-256) for 160 quorum systems with N = 3 to 9. For 71 small systems the
// Python file also confirms, with a message-level model with FIFO arbiter
// queues that tries every delivery order, that the vote-assignment search
// finds exactly the same deadlocks. Each deadlock the figure reports is
// replayed and checked by hand rules here.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/maekawa-grid/model.ts");
const r = await load("components/maekawa-grid/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const cases = JSON.parse(
  readFileSync(path.join(here, "../../../../content/systems/distributed-systems/foundations/mutual-exclusion-experiments/maekawa-cases.json"), "utf8"),
);

const cmp = (a, b) => {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const c = Array.isArray(a[i]) ? cmp(a[i], b[i]) : a[i] - b[i];
    if (c) return c;
  }
  return a.length - b.length;
};
const digest = (rows) => createHash("sha256").update(JSON.stringify([...rows].sort(cmp))).digest("hex");

/** Replays a reported deadlock: every grant legal, final state stuck, cycle real. */
function checkDeadlock(q, reqs, dl) {
  const n = q.length;
  const holder = new Array(n).fill(-1);
  const done = new Set();
  for (const g of dl.grants) {
    assert.equal(holder[g.voter], -1, "a voter grants only when free");
    assert.ok(q[g.to].includes(g.voter) && reqs.includes(g.to) && !done.has(g.to));
    holder[g.voter] = g.to;
    if (q[g.to].every((v) => holder[v] === g.to)) {
      done.add(g.to);
      for (const v of q[g.to]) holder[v] = -1;
    }
  }
  assert.deepEqual(holder, dl.holder);
  assert.deepEqual([...done].sort((a, b) => a - b), dl.done);
  const waiting = reqs.filter((x) => q[x].length && !done.has(x));
  assert.ok(waiting.length > 0);
  for (let v = 0; v < n; v++) if (holder[v] === -1) assert.ok(!waiting.some((x) => q[x].includes(v)), "no free voter is wanted");
  assert.ok(dl.cycle.length >= 2);
  dl.cycle.forEach((c, i) => {
    assert.equal(c.waitsFor, dl.cycle[(i + 1) % dl.cycle.length].proc);
    assert.ok(q[c.proc].includes(c.voter) && holder[c.voter] === c.waitsFor && c.waitsFor !== c.proc);
  });
}

test("non-intersecting pairs match brute force", () => {
  for (const c of cases) assert.deepEqual(m.pairsWithoutCommonVoter(c.q), c.disjoint, c.name);
});

test("deadlock existence and the full set of deadlocked states match maekawa_ref.py", () => {
  let compared = 0;
  let found = 0;
  for (const c of cases) {
    const first = m.searchDeadlock(c.q, c.reqs);
    assert.equal(first.truncated, false, c.name);
    assert.equal(!!first.deadlock, c.exists, c.name);
    if (first.deadlock) {
      checkDeadlock(c.q, c.reqs, first.deadlock);
      found++;
    }
    if (c.sha256) {
      const every = m.searchDeadlock(c.q, c.reqs, 1e7, true);
      assert.equal(every.all.length, c.deadlocks, `${c.name} count`);
      assert.equal(digest(every.all), c.sha256, `${c.name} states`);
      assert.equal(every.states, c.states, `${c.name} reachable states`);
      compared++;
    }
    if (c.fifo_sha256) assert.equal(c.fifo_sha256, c.sha256, `${c.name}: the FIFO message model agrees`);
  }
  assert.ok(compared >= 140 && found >= 80);
});

test("presets: the note's N = 7 and the 3 x 3 grid intersect and deadlock; a coordinator does not deadlock", () => {
  for (const key of ["cyclic7", "grid9", "grid4", "all5"]) {
    const q = m.PRESETS[key].make();
    assert.equal(m.pairsWithoutCommonVoter(q).length, 0, key);
    assert.ok(m.searchDeadlock(q, q.map((_, i) => i)).deadlock, key);
  }
  const g = m.grid(3);
  assert.ok(g.every((row) => row.length === 5));
  const c7 = m.cyclic(7, [0, 1, 3]);
  for (let i = 0; i < 7; i++) for (let j = i + 1; j < 7; j++) assert.equal(c7[i].filter((v) => c7[j].includes(v)).length, 1);
  assert.equal(m.messages(c7, 0), 6);
  const co = m.coordinator(5);
  assert.equal(m.searchDeadlock(co, [0, 1, 2, 3, 4]).deadlock, null);
  // The opening deadlock is reached before any process enters.
  assert.deepEqual(m.searchDeadlock(c7, [0, 1, 2, 3, 4, 5, 6]).deadlock.done, []);
});

test("render: the finished figure with controls disabled; two copies share no ids", () => {
  const html = r.render();
  assert.match(html, /^<figure class="maekawa-grid" data-preset="cyclic7">/);
  assert.equal((html.match(/class="maekawa-grid-cell/g) ?? []).length, 49);
  assert.equal((html.match(/maekawa-grid-on/g) ?? []).length, 21);
  for (const t of html.matchAll(/<(button|input|select)\b[^>]*>/g)) assert.match(t[0], /\sdisabled/, t[0]);
  assert.ok(!/\sid=|undefined|NaN/.test(html));
  assert.match(html, /Every two quorums share a voter/);
  assert.match(html, /<strong>Deadlock<\/strong>/);
  assert.match(r.render({ preset: "grid9" }), /data-preset="grid9"/);
});
