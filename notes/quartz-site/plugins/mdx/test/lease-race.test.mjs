// Checks the lease race model against an independent reference written here
// from the protocol description (not from model.ts), on random interleavings,
// plus the scripted scenarios' outcomes and two invariants: with tokens no
// interleaving leaves a stale value cached, and without them some does.

import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./load.mjs";

const m = await load("components/lease-race/model.ts");
const r = await load("components/lease-race/render.ts");
const { mulberry32 } = await load("shared/random.ts");

// Reference: a cache map, a token table and a database, driven by explicit
// operations rather than per-client phases.
function refMachine(mode, cache, db) {
  const S = { cache, db, out: [], next: 1, dbReads: 0, rejected: 0 };
  return {
    S,
    get() {
      if (S.cache !== null) return { hit: S.cache };
      if (mode === "plain") return { miss: true, token: null };
      if (mode === "lease" && S.out.length) return { wait: true };
      const t = S.next++;
      S.out = [...S.out, t];
      return { miss: true, token: t };
    },
    select() {
      S.dbReads++;
      return S.db;
    },
    fill(val, token) {
      if (mode === "plain") {
        S.cache = val;
        return true;
      }
      if (!S.out.includes(token)) {
        S.rejected++;
        return false;
      }
      S.cache = val;
      S.out = [];
      return true;
    },
    write() {
      S.db++;
    },
    del() {
      S.cache = null;
      S.out = [];
    },
  };
}

// A reader or writer program for the reference, as a generator of single steps.
function* refReader(M, res) {
  for (;;) {
    const g = M.get();
    if ("hit" in g) {
      res.got = g.hit;
      return;
    }
    if (g.wait) {
      yield;
      continue;
    }
    yield;
    const v = M.select();
    yield;
    M.fill(v, g.token);
    res.got = v;
    return;
  }
}

function* refWriter(M) {
  M.write();
  yield;
  M.del();
}

function randomRun(mode, seed) {
  const rnd = mulberry32(seed);
  const nReaders = 1 + Math.floor(rnd() * 4);
  const nWriters = Math.floor(rnd() * 3);
  const cache0 = rnd() < 0.5 ? null : 1;
  const scenario = { cache: cache0, db: 1, clients: [], prefix: [], intro: "", label: "" };
  for (let i = 0; i < nReaders; i++) scenario.clients.push({ id: `R${i}`, role: "reader" });
  for (let i = 0; i < nWriters; i++) scenario.clients.push({ id: `W${i}`, role: "writer" });
  const snap = m.initial(scenario);
  const M = refMachine(mode, cache0, 1);
  const results = scenario.clients.map(() => ({ got: null }));
  const progs = scenario.clients.map((c, i) => (c.role === "reader" ? refReader(M, results[i]) : refWriter(M)));
  const live = new Set(scenario.clients.map((_, i) => i));
  let steps = 0;
  while (live.size && steps < 500) {
    const ids = [...live];
    const i = ids[Math.floor(rnd() * ids.length)];
    m.stepClient(snap.world, snap.clients[i], mode);
    const done = progs[i].next().done;
    steps++;
    assert.equal(snap.world.cache, M.S.cache, `cache, seed ${seed}`);
    assert.equal(snap.world.db, M.S.db, `db, seed ${seed}`);
    assert.equal(snap.world.dbReads, M.S.dbReads, `dbReads, seed ${seed}`);
    assert.equal(snap.world.rejected, M.S.rejected, `rejected, seed ${seed}`);
    assert.deepEqual(snap.world.tokens, M.S.out, `tokens, seed ${seed}`);
    assert.equal(snap.clients[i].phase === "done", !!done, `finished, seed ${seed}`);
    if (done) {
      live.delete(i);
      if (scenario.clients[i].role === "reader") assert.equal(snap.clients[i].got, results[i].got);
    }
  }
  assert.equal(live.size, 0, "every run finishes");
  return snap.world;
}

test("model matches the reference on random interleavings", () => {
  for (const mode of m.MODES) for (let seed = 1; seed <= 400; seed++) randomRun(mode, seed);
});

test("with tokens, no interleaving leaves a stale value cached", () => {
  for (const mode of ["token", "lease"])
    for (let seed = 1; seed <= 2000; seed++) {
      const w = randomRun(mode, seed);
      assert.ok(w.cache === null || w.cache === w.db, `${mode} seed ${seed}`);
    }
});

test("without tokens, some interleavings leave a stale value cached", () => {
  let stale = 0;
  for (let seed = 1; seed <= 2000; seed++) {
    const w = randomRun("plain", seed);
    if (w.cache !== null && w.cache < w.db) stale++;
  }
  assert.ok(stale > 0);
});

test("scripted scenarios end as the note describes", () => {
  const ss = (mode) => m.trace("stale-set", mode).states.at(-1);
  assert.equal(ss("plain").world.cache, 1);
  assert.equal(ss("plain").world.db, 2);
  assert.equal(ss("plain").clients.find((c) => c.id === "R2").got, 1);
  for (const mode of ["token", "lease"]) {
    assert.equal(ss(mode).world.cache, 2);
    assert.equal(ss(mode).world.rejected, 1);
    assert.equal(ss(mode).clients.find((c) => c.id === "R2").got, 2);
  }
  const herd = (mode) => m.trace("herd", mode).states.at(-1).world;
  assert.equal(herd("plain").dbReads, 3);
  assert.equal(herd("token").dbReads, 3);
  assert.equal(herd("token").rejected, 2);
  assert.equal(herd("lease").dbReads, 1);
  for (const mode of m.MODES) assert.equal(herd(mode).cache, 2);
});

test("traces fit the reserved rows and start at step 0", () => {
  for (const k of m.SCENARIO_KEYS)
    for (const mode of m.MODES) {
      const t = m.trace(k, mode);
      assert.ok(t.steps.length <= r.ROWS);
      assert.equal(t.states.length, t.steps.length + 1);
      for (const s of t.steps) assert.ok((s.action + (s.result ? ` → ${s.result}` : "")).length <= 32, s.action);
    }
  const html = r.render({});
  assert.match(html, /Step 0 of 6/);
  assert.match(html, /disabled/);
  assert.equal((html.match(/class="lsrc-row"/g) ?? []).length, 6);
});
