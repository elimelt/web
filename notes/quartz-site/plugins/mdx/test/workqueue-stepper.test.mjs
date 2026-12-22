// Checks the workqueue figure's model against the real client-go workqueue.
// The fixture was written by `ctlexp wqtrace` (content/systems/kubernetes/
// controllers-experiments/), which runs each script's calls on
// k8s.io/client-go v0.38.0's rate-limited queue with a fake clock and records,
// after every call, the queue order, the dirty and processing sets (read from
// the queue's fields), the item Get returned, the delay the default controller
// rate limiter chose and NumRequeues. Its token-bucket trace reserves tokens
// from golang.org/x/time/rate's Limiter (10 per second, burst 100) at explicit
// times. Random call sequences are checked against the invariants stated in
// client-go's queue.go comments. The figure's Lab, where the reader is the
// informer and two workers, is replayed on the recorded scripts and checked on
// random sessions.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(path.join(here, "workqueue-stepper.fixture.json"), "utf8"));
const m = await load("components/workqueue-stepper/model.ts");
const view = await load("components/workqueue-stepper/render.ts");

test("the fixture was recorded from client-go v0.38.0", () => {
  assert.equal(fixture.clientGo, "k8s.io/client-go v0.38.0");
  assert.deepEqual(Object.keys(fixture.scripts).sort(), ["_heap", "backoff", "coalesce", "dedup", "readd", "stale"]);
});

test("every step matches the real queue: order, dirty, processing, Get, delay, requeues, clock", () => {
  let steps = 0;
  for (const [name, real] of Object.entries(fixture.scripts)) {
    const snaps = m.run(real.map((r) => r.op));
    assert.equal(snaps.length, real.length + 1);
    real.forEach((r, i) => {
      const s = snaps[i + 1];
      const where = `${name} step ${i + 1} ${JSON.stringify(r.op)}`;
      assert.deepEqual(s.queue, r.queue, `${where} queue`);
      assert.deepEqual(s.dirty, r.dirty, `${where} dirty`);
      assert.deepEqual(s.processing, r.processing, `${where} processing`);
      assert.deepEqual(s.requeues, r.requeues, `${where} requeues`);
      assert.equal(s.nowMs, r.nowMs, `${where} clock`);
      if (r.op.op === "get") assert.equal(s.got, r.got ?? "", `${where} get`);
      if (r.op.op === "addRateLimited") assert.ok(Math.abs(s.delayMs - r.delayMs) < 1e-6, `${where} delay ${s.delayMs} vs ${r.delayMs}`);
      steps++;
    });
  }
  assert.equal(steps, 76);
});

const labState = (lab) => ({
  queue: [...lab.q.queue],
  dirty: [...lab.q.dirty].sort(),
  processing: [...lab.q.processing].sort(),
  requeues: Object.fromEntries(m.KEYS.map((k) => [k, lab.q.numRequeues(k)])),
  nowMs: lab.q.now,
});
const realState = (r) => ({ queue: r.queue, dirty: r.dirty, processing: r.processing, requeues: { a: 0, b: 0, ...r.requeues }, nowMs: r.nowMs });

test("the figure's buttons reproduce the recorded scripts", () => {
  for (const name of ["dedup", "coalesce", "backoff", "stale"]) {
    const real = fixture.scripts[name];
    const lab = new m.Lab();
    const holder = (item) => lab.workers.findIndex((w) => w.item === item);
    for (let i = 0; i < real.length; i++) {
      const o = real[i].op;
      if (o.op === "add") lab.event(o.item);
      else if (o.op === "get") {
        const w = lab.workers.findIndex((x) => !x.item && !x.blocked);
        lab.get(w);
        assert.equal(lab.workers[w].item, real[i].got, `${name} step ${i + 1} get`);
      } else if (o.op === "addRateLimited") {
        assert.deepEqual(real[i + 1].op, { op: "done", item: o.item });
        lab.fail(holder(o.item));
        i++; // Fail is AddRateLimited then Done
      } else if (o.op === "forget") {
        assert.deepEqual(real[i + 1].op, { op: "done", item: o.item });
        lab.succeed(holder(o.item));
        i++; // Succeed is Forget then Done
      } else if (o.op === "done") {
        assert.equal(lab.q.numRequeues(o.item), 0, "a bare Done is Succeed only when Forget would change nothing");
        lab.succeed(holder(o.item));
      } else if (o.op === "advance") lab.advance(o.ms);
      assert.deepEqual(labState(lab), realState(real[i]), `${name} step ${i + 1}`);
    }
  }
  // readd: the second Get blocks, and Done wakes it with the re-added key,
  // which is where the real queue stands after its third Get.
  const real = fixture.scripts.readd;
  const lab = new m.Lab().event("a").get(0).event("a").get(1);
  assert.ok(lab.workers[1].blocked);
  assert.equal(real[3].got ?? "", "");
  lab.succeed(0);
  assert.equal(lab.workers[1].item, "a");
  assert.deepEqual(labState(lab), realState(real[5]));
});

test("token bucket delays match golang.org/x/time/rate", () => {
  const b = new m.TokenBucket();
  assert.ok(fixture.bucket.length > 130);
  for (const r of fixture.bucket) {
    const d = b.reserve(r.tMs);
    assert.ok(Math.abs(d - r.delayMs) < 1e-6, `t=${r.tMs}: ${d} vs ${r.delayMs}`);
  }
  // the first 100 reservations at t=0 are free, the 101st waits 100 ms
  assert.equal(fixture.bucket[99].delayMs, 0);
  assert.equal(fixture.bucket[100].delayMs, 100);
});

test("per-item backoff doubles from 5 ms and caps at 1000 s", () => {
  const q = new m.WorkQueue();
  const delays = [];
  for (let i = 0; i < 20; i++) delays.push(q.when("x").backoff);
  assert.deepEqual(delays.slice(0, 5), [5, 10, 20, 40, 80]);
  assert.equal(delays[17], 655360);
  assert.equal(delays[18], 1000000);
  assert.equal(delays[19], 1000000);
  q.forget("x");
  assert.equal(q.when("x").backoff, 5);
});

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("random call sequences keep queue.go's invariants and lose no add", () => {
  const items = ["a", "b", "c"];
  for (let seed = 1; seed <= 300; seed++) {
    const rnd = rng(seed);
    const q = new m.WorkQueue();
    const pendingSince = new Map(); // item -> added after its last Get
    for (let k = 0; k < 120; k++) {
      const it = items[Math.floor(rnd() * items.length)];
      const r = rnd();
      if (r < 0.35) {
        q.add(it);
        pendingSince.set(it, true);
      } else if (r < 0.6) {
        const g = q.get();
        if (g) pendingSince.delete(g);
      } else if (r < 0.8) {
        const busy = [...q.processing];
        if (busy.length) q.done(busy[Math.floor(rnd() * busy.length)]);
      } else if (r < 0.9) {
        if (q.processing.has(it)) {
          q.addRateLimited(it);
          q.done(it);
        }
      } else {
        q.advance(Math.floor(rnd() * 40));
      }
      // "Every element of queue should be in the dirty set and not in the processing set."
      for (const x of q.queue) {
        assert.ok(q.dirty.has(x), `seed ${seed}: queued ${x} not dirty`);
        assert.ok(!q.processing.has(x), `seed ${seed}: queued ${x} also processing`);
      }
      assert.equal(new Set(q.queue).size, q.queue.length, `seed ${seed}: duplicate in queue`);
      // a dirty item is either queued or being processed
      for (const x of q.dirty) assert.ok(q.queue.includes(x) || q.processing.has(x), `seed ${seed}: dirty ${x} stranded`);
    }
    // Drain: finish everything in flight, let every timer fire, process the rest.
    for (const x of [...q.processing]) q.done(x);
    q.advance(1e9);
    for (let guard = 0; guard < 100 && q.queue.length; guard++) {
      const g = q.get();
      pendingSince.delete(g);
      q.done(g);
    }
    assert.equal(q.dirty.size, 0, `seed ${seed}: dirty left after drain`);
    assert.equal(pendingSince.size, 0, `seed ${seed}: an add was never reconciled`);
  }
});

test("random sessions: one worker per key, nothing stranded, every event reconciled", () => {
  for (let seed = 1; seed <= 300; seed++) {
    const rnd = rng(seed);
    const lab = new m.Lab();
    // Keys with an event after the start of their last reconcile.
    const owed = new Set();
    const startsBefore = { a: 0, b: 0 };
    for (let k = 0; k < 150; k++) {
      const r = rnd();
      const key = m.KEYS[Math.floor(rnd() * 2)];
      const w = Math.floor(rnd() * 2);
      if (r < 0.3) {
        lab.event(key);
        owed.add(key);
      } else if (r < 0.55) lab.get(w);
      else if (r < 0.75) lab.succeed(w);
      else if (r < 0.88) lab.fail(w);
      else lab.advance(Math.floor(rnd() * 30));
      for (const x of m.KEYS) {
        if (lab.reconciles[x] > startsBefore[x]) owed.delete(x);
        startsBefore[x] = lab.reconciles[x];
      }
      const held = lab.workers.map((x) => x.item).filter(Boolean);
      assert.equal(new Set(held).size, held.length, `seed ${seed}: two workers on one key`);
      assert.deepEqual([...lab.q.processing].sort(), held.sort(), `seed ${seed}: processing set differs from the workers`);
      if (lab.workers.some((x) => x.blocked)) assert.equal(lab.q.queue.length, 0, `seed ${seed}: a worker blocks beside a queued key`);
      assert.ok(m.KEYS.every((x) => lab.reconciles[x] <= lab.events[x] + lab.timerAdds), `seed ${seed}: more reconciles than adds`);
    }
    // Drain: succeed everything, fire every timer, and keep the workers busy.
    for (let guard = 0; guard < 200; guard++) {
      lab.workers.forEach((x, i) => (x.item ? lab.succeed(i) : lab.get(i)));
      for (const x of m.KEYS) {
        if (lab.reconciles[x] > startsBefore[x]) owed.delete(x);
        startsBefore[x] = lab.reconciles[x];
      }
      const t = lab.nextTimer();
      if (t !== null) lab.advance(t);
    }
    assert.equal(owed.size, 0, `seed ${seed}: an event never led to a reconcile`);
    assert.equal(lab.q.dirty.size, 0);
  }
});

test("a key that keeps failing waits 5, 10, 20, 40 ms between reconciles", () => {
  const lab = new m.Lab().event("a").get(0);
  const waits = [];
  for (let i = 0; i < 4; i++) {
    lab.fail(0);
    waits.push(lab.nextTimer());
    lab.advance(lab.nextTimer());
    lab.get(0);
  }
  assert.deepEqual(waits, [5, 10, 20, 40]);
  assert.equal(lab.nextBackoff("a"), 80);
});

test("renders the opening state complete, with every control disabled and no page-global ids", () => {
  const html = view.render({});
  assert.match(html, /<figure class="wq"/);
  assert.ok(!/ id="/.test(html), "no ids");
  const buttons = html.match(/<button[^>]*>/g);
  assert.equal(buttons.length, 2 + 2 * 3 + 2 + 1);
  for (const b of buttons) assert.match(b, /disabled/);
  assert.doesNotMatch(html, /NaN|undefined/);
  // Opening state: worker 1 holds a, a is dirty, b is queued.
  const lab = m.labInitial();
  assert.equal(lab.workers[0].item, "a");
  assert.deepEqual([...lab.q.dirty].sort(), ["a", "b"]);
  assert.deepEqual(lab.q.queue, ["b"]);
  const live = view.workersHtml(lab, true);
  assert.match(live, /name="get" value="0" disabled/);
  assert.match(live, /name="succeed" value="0">/);
  assert.match(live, /name="get" value="1">/);
  assert.match(live, /name="fail" value="1" disabled/);
  assert.match(view.stateHtml(lab, true), /name="next-timer" disabled/);
});
