// Checks the lease race model against an independent reference written here
// from the protocol description (not from model.ts), on random schedules of
// the figure's four looping clients, plus the example schedules' outcomes and
// two invariants: with tokens no schedule stores or serves a stale value, and
// without them some schedules do. Then checks the rendered figure.

import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./load.mjs";

const m = await load("components/lease-race/model.ts");
const r = await load("components/lease-race/render.ts");
const { mulberry32 } = await load("shared/random.ts");

// Reference: a cache map, a token table and a database, driven by explicit
// operations rather than per-client phases. It keeps its own record of the
// newest version whose delete completed, and classifies staleness from it.
function refMachine(mode) {
  const S = { cache: 1, db: 1, gone: 1, out: [], next: 1, dbReads: 0, rejected: 0, waits: 0, staleSets: 0, staleReads: 0 };
  return {
    S,
    get() {
      if (S.cache !== null) {
        if (S.cache < S.gone) S.staleReads++;
        return { hit: S.cache };
      }
      if (mode === "plain") return { miss: true, token: null };
      if (mode === "lease" && S.out.length) {
        S.waits++;
        return { wait: true };
      }
      const t = S.next++;
      S.out = [...S.out, t];
      return { miss: true, token: t };
    },
    select() {
      S.dbReads++;
      return S.db;
    },
    fill(val, token) {
      if (mode !== "plain" && !S.out.includes(token)) {
        S.rejected++;
        return false;
      }
      S.cache = val;
      if (mode !== "plain") S.out = [];
      if (val < S.gone) S.staleSets++;
      return true;
    },
    write() {
      S.db++;
    },
    del() {
      S.cache = null;
      S.out = [];
      S.gone = S.db;
    },
  };
}

// Looping programs for the reference, as generators of single steps.
function* refReader(M) {
  for (;;) {
    const g = M.get();
    if ("hit" in g || g.wait) {
      yield;
      continue;
    }
    yield;
    const v = M.select();
    yield;
    M.fill(v, g.token);
    yield;
  }
}

function* refWriter(M) {
  for (;;) {
    M.write();
    yield;
    M.del();
    yield;
  }
}

function randomSchedule(seed, n) {
  const rnd = mulberry32(seed);
  const ids = m.CLIENTS.map((c) => c.id);
  // Bias toward one client at a time now and then, so long runs of one reader happen.
  const out = [];
  while (out.length < n) {
    const id = ids[Math.floor(rnd() * ids.length)];
    const k = rnd() < 0.2 ? 2 : 1;
    for (let i = 0; i < k && out.length < n; i++) out.push(id);
  }
  return out;
}

const FIELDS = ["cache", "db", "dbReads", "rejected", "waits", "staleSets", "staleReads"];

function check(schedule, seed) {
  const run = m.play(schedule);
  for (const mode of m.MODES) {
    const M = refMachine(mode);
    const progs = Object.fromEntries(m.CLIENTS.map((c) => [c.id, c.role === "reader" ? refReader(M) : refWriter(M)]));
    for (const id of schedule.slice(0, m.MAX_MOVES)) progs[id].next();
    const w = run.lanes[mode].world;
    for (const f of FIELDS) assert.equal(w[f], M.S[f], `${mode} ${f}, seed ${seed}`);
    assert.deepEqual(w.tokens, M.S.out, `${mode} tokens, seed ${seed}`);
    assert.equal(w.deleted, M.S.gone, `${mode} deleted, seed ${seed}`);
  }
  return run;
}

test("model matches the reference on random schedules", () => {
  for (let seed = 1; seed <= 1500; seed++) check(randomSchedule(seed, 1 + (seed % m.MAX_MOVES)), seed);
});

test("with tokens, no schedule stores or serves a stale value; without them, some do", () => {
  let plainStale = 0;
  for (let seed = 1; seed <= 3000; seed++) {
    const run = m.play(randomSchedule(seed, m.MAX_MOVES));
    for (const mode of ["token", "lease"]) {
      const w = run.lanes[mode].world;
      assert.equal(w.staleSets + w.staleReads, 0, `${mode} seed ${seed}`);
      assert.ok(w.cache === null || w.cache >= w.deleted, `${mode} seed ${seed}`);
    }
    const p = run.lanes.plain.world;
    if (p.staleSets) plainStale++;
  }
  assert.ok(plainStale > 0);
});

test("Tokens + wait reads the database at most once per delete", () => {
  for (let seed = 1; seed <= 2000; seed++) {
    const schedule = randomSchedule(seed, m.MAX_MOVES);
    const run = m.play(schedule);
    // Every delete empties the cache; between deletes, one token at a time means one SELECT.
    const deletes = run.moves.filter((mv) => mv.steps.lease.action === "DELETE x").length;
    assert.ok(run.lanes.lease.world.dbReads <= deletes, `seed ${seed}`);
  }
});

test("the example schedules end as the note describes", () => {
  const ss = m.play(m.EXAMPLES["stale-set"].schedule).lanes;
  assert.equal(ss.plain.world.staleSets, 1);
  assert.equal(ss.plain.world.staleReads, 1);
  assert.equal(ss.plain.world.cache, 2);
  assert.equal(ss.plain.world.db, 3);
  for (const mode of ["token", "lease"]) {
    assert.equal(ss[mode].world.staleSets + ss[mode].world.staleReads, 0);
    assert.equal(ss[mode].world.rejected, 1);
    assert.equal(ss[mode].world.cache, null);
  }
  const herd = m.play(m.EXAMPLES.herd.schedule).lanes;
  assert.equal(herd.plain.world.dbReads, 3);
  assert.equal(herd.token.world.dbReads, 3);
  assert.equal(herd.token.world.rejected, 2);
  assert.equal(herd.lease.world.dbReads, 1);
  for (const mode of m.MODES) assert.equal(herd[mode].world.cache, 2);
  // A hit between the commit and the delete is the window, not a stale read, under every protocol.
  const win = m.play(["W", "R1"]);
  for (const mode of m.MODES) {
    assert.equal(win.moves[1].steps[mode].tone, "window");
    assert.equal(win.lanes[mode].world.staleReads, 0);
  }
});

test("schedules stop at the move limit", () => {
  const run = m.play(Array(m.MAX_MOVES + 5).fill("R1"));
  assert.equal(run.moves.length, m.MAX_MOVES);
  assert.doesNotMatch(r.clients(run, false), /<button(?![^>]*disabled)[^>]*name="client"/);
});

test("render: the finished figure, with one row per client and per move", () => {
  for (const ex of [undefined, ...m.EXAMPLE_KEYS]) {
    const html = r.render({ example: ex });
    const schedule = m.EXAMPLES[ex ?? "stale-set"].schedule;
    assert.doesNotMatch(html, /undefined|NaN/);
    assert.match(html, new RegExp(`data-schedule="${schedule.join(" ")}"`));
    // Four client buttons, all disabled until the script arrives.
    const buttons = html.match(/<button[^>]*name="client"[^>]*>/g);
    assert.equal(buttons.length, m.CLIENTS.length);
    for (const b of buttons) assert.match(b, /disabled/);
    assert.doesNotMatch(html, /name="(back|step|reset)"/);
    // One log row per move, plus three protocol columns in each.
    const logRows = html.split('data-part="log">')[1].split("</tbody>")[0].match(/<tr>/g);
    assert.equal(logRows.length, schedule.length);
    assert.equal((html.match(/<th scope="col">/g) || []).length, 1 + m.MODES.length);
  }
  // The stale-set example marks the stale fill and the stale read in red.
  const html = r.render({});
  assert.equal((html.match(/<td data-tone="bad"/g) || []).length, 2);
  assert.match(html, /v2 stale/);
  // Two copies parse the same schedule from their own data attribute.
  assert.deepEqual(m.parseSchedule("W W R1 X R9"), ["W", "W", "R1"]);
  assert.match(r.log(m.start()), /No moves yet/);
});
