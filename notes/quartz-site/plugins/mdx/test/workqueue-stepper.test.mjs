// Checks the workqueue stepper's model against the real client-go workqueue.
// The fixture was written by `ctlexp wqtrace` (content/systems/kubernetes/
// controllers-experiments/), which runs each preset's calls on
// k8s.io/client-go v0.38.0's rate-limited queue with a fake clock and records,
// after every call, the queue order, the dirty and processing sets (read from
// the queue's fields), the item Get returned, the delay the default controller
// rate limiter chose and NumRequeues. Its token-bucket trace reserves tokens
// from golang.org/x/time/rate's Limiter (10 per second, burst 100) at explicit
// times. Random call sequences are checked against the invariants stated in
// client-go's queue.go comments.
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

test("the fixture was recorded from client-go v0.38.0 on the same scripts as the presets", () => {
  assert.equal(fixture.clientGo, "k8s.io/client-go v0.38.0");
  // Keys starting with "_" are extra scripts that only the test replays.
  assert.deepEqual(Object.keys(fixture.scripts).filter((k) => !k.startsWith("_")).sort(), Object.keys(m.PRESETS).sort());
  for (const [name, p] of Object.entries(m.PRESETS)) {
    assert.deepEqual(
      fixture.scripts[name].map((s) => s.op),
      p.ops,
      name,
    );
  }
});

test("every step matches the real queue: order, dirty, processing, Get, delay, requeues, clock", () => {
  let steps = 0;
  for (const [name, real] of Object.entries(fixture.scripts)) {
    const snaps = m.run(name.startsWith("_") ? real.map((r) => r.op) : m.PRESETS[name].ops);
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

test("renders every preset complete, with disabled controls and no page-global ids", () => {
  for (const key of Object.keys(m.PRESETS)) {
    const html = view.render({ preset: key });
    assert.match(html, /<figure class="wq"/);
    assert.ok(!/ id="/.test(html), "no ids");
    const buttons = html.match(/<button[^>]*>/g);
    assert.equal(buttons.length, 4);
    for (const b of buttons) assert.match(b, /disabled/);
    assert.match(html, /aria-current="step"/);
  }
  assert.equal(view.render({ preset: "nope" }), view.render({ preset: "coalesce" }));
});
