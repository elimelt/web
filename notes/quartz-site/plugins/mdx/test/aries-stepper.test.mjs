// Checks the ARIES stepper's recovery against an independent reference.
//
// Random workloads (strict two-phase locking on records, commits, rollbacks
// that may be cut off by the crash, background page writes, fuzzy checkpoints
// that may be left incomplete, log forces) are run through the model's normal
// processing and crashed at a random point with a random set of dirty pages
// written. The reference never looks at the model's recovery: it replays,
// on the initial values, only the updates of transactions whose commit record
// reached the durable log. Recovery must produce exactly that database, and
// must produce it again when it is itself crashed at a random step (with a
// random durable log prefix and random page writes) and restarted, any number
// of times.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/aries-stepper/model.ts");
const r = await load("components/aries-stepper/render.ts");

/** A small seeded generator, written here so the tests share no code with the model. */
function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return x / 4294967296;
  };
}
const pick = (rand, xs) => xs[Math.floor(rand() * xs.length)];

const LAYOUT = {
  pages: { P1: ["a", "b"], P2: ["c", "d"], P3: ["e", "f"], P4: ["g"] },
  init: { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7 },
};
const SLOTS = Object.values(LAYOUT.pages).flat();

/** Random workload: returns the engine after `n` attempted events. */
function workload(rand, n) {
  const e = m.engine(LAYOUT);
  let nextTx = 1;
  for (let i = 0; i < n; i++) {
    const active = Object.keys(e.tt);
    const roll = rand();
    let ev;
    if (roll < 0.4 || active.length === 0) {
      const tx = active.length && rand() < 0.7 ? pick(rand, active) : `T${nextTx}`;
      ev = { op: "update", tx, slot: pick(rand, SLOTS), delta: 1 + Math.floor(rand() * 9) };
    } else if (roll < 0.5) ev = { op: "commit", tx: pick(rand, active) };
    else if (roll < 0.58) ev = { op: "end", tx: pick(rand, active) };
    else if (roll < 0.64) ev = { op: "abort", tx: pick(rand, active) };
    else if (roll < 0.78) ev = { op: "undo", tx: pick(rand, active) };
    else if (roll < 0.9) ev = { op: "flush", page: pick(rand, Object.keys(LAYOUT.pages)) };
    else if (roll < 0.95) ev = { op: rand() < 0.5 ? "begin_ckpt" : "end_ckpt" };
    else ev = { op: "force" };
    if (!m.allowed(e, ev)) continue;
    if (ev.op === "update" && ev.tx === `T${nextTx}`) nextTx++;
    m.step(e, ev);
  }
  return e;
}

/** Independent reference: initial values plus committed transactions' updates, in log order. */
function reference(log, init = LAYOUT.init) {
  const committed = new Set(log.filter((x) => x.kind === "commit").map((x) => x.tx));
  const db = { ...init };
  for (const x of log) if (x.kind === "update" && committed.has(x.tx)) db[x.slot] += x.delta;
  return db;
}

function randomSubset(rand, xs) {
  return xs.filter(() => rand() < 0.5);
}

/** Repeating history: every update and CLR in the durable log, applied in order. */
function stateAtCrash(log) {
  const db = { ...LAYOUT.init };
  for (const x of log) {
    if (x.kind === "update" || x.kind === "clr") db[x.slot] += x.delta;
  }
  return db;
}

test("recovery yields exactly the committed transactions' updates", () => {
  let losersSeen = 0;
  let clrJumps = 0;
  let stolen = 0;
  for (let seed = 1; seed <= 1500; seed++) {
    const rand = rng(seed);
    const e = workload(rand, 10 + Math.floor(rand() * 60));
    const dirty = Object.keys(e.buf);
    const img = m.crash(e, randomSubset(rand, dirty));
    const want = reference(img.log);
    let s = m.startRecovery(img);
    let afterRedo = null;
    while (s.phase !== "done") {
      const was = s.phase;
      s = m.next(s);
      if (was === "redo" && s.phase !== "redo") afterRedo = m.contents(s);
      if (s.mark.outcome === "jump" && s.mark.page) clrJumps++;
    }
    if (afterRedo) assert.deepEqual(afterRedo, stateAtCrash(img.log), `seed ${seed}: redo must repeat history`);
    assert.deepEqual(m.contents(s), want, `seed ${seed}`);
    // CLRs written by recovery compensate updates only, and every update of a loser is compensated once.
    const written = s.log.slice(img.log.length);
    const comps = written.filter((x) => x.kind === "clr").map((x) => x.comp);
    for (const c of comps) assert.equal(s.log[c - 1].kind, "update", `seed ${seed}: a CLR compensates an update`);
    assert.equal(new Set(comps).size, comps.length, `seed ${seed}: no update compensated twice`);
    if (Object.keys(s.tt).length) assert.fail(`seed ${seed}: transaction table not empty after recovery`);
    losersSeen += written.filter((x) => x.kind === "end").length;
    for (const p of Object.keys(img.disk)) {
      const onDisk = img.disk[p];
      for (const [k, v] of Object.entries(onDisk.slots)) if (v !== want[k] && v !== LAYOUT.init[k]) stolen++;
    }
  }
  // The random workloads exercise the interesting cases.
  assert.ok(losersSeen > 500, `losers ${losersSeen}`);
  assert.ok(clrJumps > 100, `CLR jumps ${clrJumps}`);
  assert.ok(stolen > 100, `stolen uncommitted values on disk ${stolen}`);
});

test("recovery is idempotent: crashing during recovery and recovering again gives the same database", () => {
  let midRecoveryCrashes = 0;
  for (let seed = 1; seed <= 800; seed++) {
    const rand = rng(seed * 7919);
    const e = workload(rand, 10 + Math.floor(rand() * 60));
    const img = m.crash(e, randomSubset(rand, Object.keys(e.buf)));
    const want = reference(img.log);
    let cur = img;
    for (let round = 0; round < 3; round++) {
      let s = m.startRecovery(cur);
      const total = m.recoverAll(s).steps;
      const stopAt = Math.floor(rand() * (total + 1));
      for (let i = 0; i < stopAt; i++) s = m.next(s);
      const durable = s.crashEnd + Math.floor(rand() * (s.log.length - s.crashEnd + 1));
      cur = m.crashDuringRecovery(s, randomSubset(rand, Object.keys(s.buf)), durable);
      midRecoveryCrashes++;
      // The durable log after the crash is a prefix of what recovery had written.
      for (let i = 0; i < cur.log.length; i++) assert.equal(JSON.stringify(cur.log[i]), JSON.stringify(s.log[i]));
    }
    const done = m.recoverAll(m.startRecovery(cur));
    assert.deepEqual(m.contents(done), want, `seed ${seed}`);
    // And recovering from the finished state's disk plus log changes nothing.
    const again = m.recoverAll(m.startRecovery(m.crashDuringRecovery(done, Object.keys(done.buf))));
    assert.deepEqual(m.contents(again), want, `seed ${seed} (second pass)`);
  }
  assert.ok(midRecoveryCrashes >= 2400);
});

test("the WAL rule holds for every page written in normal processing", () => {
  for (let seed = 1; seed <= 300; seed++) {
    const rand = rng(seed + 99);
    const e = workload(rand, 60);
    for (const [p, img] of Object.entries(e.disk)) assert.ok(img.lsn <= e.flushed, `seed ${seed}: ${p} pageLSN ${img.lsn} > flushed ${e.flushed}`);
  }
});

test("the figure's default scenario recovers as the note describes", () => {
  const { img, dirty } = m.crashAt(14, ["P2"]);
  assert.deepEqual(dirty, ["P1", "P2", "P3"]);
  assert.equal(img.master, 4);
  assert.equal(img.log.length, 14);
  let s = m.startRecovery(img);
  // Tables from the checkpoint: as of LSN 4, T1 and T2 running, P2 and P3 dirty.
  assert.deepEqual(Object.keys(s.tt).sort(), ["T1", "T2"]);
  assert.deepEqual(s.dpt, { P2: 2, P3: 3 });
  while (s.phase === "analysis") s = m.next(s);
  assert.equal(s.redoLSN, 2);
  assert.deepEqual(Object.keys(s.tt).sort(), ["T1", "T4"]);
  assert.deepEqual(s.dpt, { P1: 5, P2: 2, P3: 3 });
  const done = m.recoverAll(s);
  assert.deepEqual(m.contents(done), { a: 10, b: 21, c: 33, d: 42, e: 50, f: 64 });
  assert.deepEqual(m.contents(done), m.committedContents(img));
  // CLRs written: T4's c, then T1's a (T1's CLR for e is followed, not undone).
  const clrs = done.log.slice(14).filter((x) => x.kind === "clr").map((x) => `${x.tx}:${x.slot}:${x.comp}`);
  assert.deepEqual(clrs, ["T4:c:14", "T1:a:1"]);
});

test("every crash point and write set of the scenario recovers to the committed state", () => {
  const { full } = m.timeline();
  for (let k = 0; k <= full.length; k++) {
    const { dirty } = m.crashAt(k, []);
    for (let mask = 0; mask < 1 << dirty.length; mask++) {
      const pages = dirty.filter((_, i) => mask & (1 << i));
      const { img } = m.crashAt(k, pages);
      const done = m.recoverAll(m.startRecovery(img));
      assert.deepEqual(m.contents(done), reference(img.log, m.LAYOUT.init), `crash after ${k}, wrote ${pages}`);
    }
    const html = r.render({ crash: k });
    assert.ok(html.includes('class="ar"'), "renders");
  }
});
