// Checks the DDP overlap figure against the recorded data it replays and
// against an independent reimplementation of the bucket-assignment rule in
// PyTorch's reducer.cpp (rebuild_buckets -> compute_bucket_assignment_by_size):
// after the first iteration, parameters are taken in the order their
// gradients became ready in that iteration, and a bucket closes as soon as its
// byte count reaches the current size limit; the limits are [first bucket cap,
// bucket cap], the last repeating, where the first cap is 1 MiB only when
// bucket_cap_mb is None. DDP_SET_LAST_BUCKET_CAP=1 applies the rule to the
// reversed order and reverses the result. Also checks the figure's numbers
// against summarize.py's results-timing.json.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const comp = path.join(here, "../src/components/ddp-overlap");
const replay = JSON.parse(readFileSync(path.join(comp, "replay.json"), "utf8"));
const results = JSON.parse(
  readFileSync(path.join(here, "../../../../content/ml/training-systems/distributed/data-parallelism/results-timing.json"), "utf8"),
);
const model = await load("components/ddp-overlap/model.ts");
const view = await load("components/ddp-overlap/render.ts");
const MiB = 1024 * 1024;

function rule(order, bytes, limits) {
  const out = [];
  let cur = [];
  let size = 0;
  let li = 0;
  for (const i of order) {
    cur.push(i);
    size += bytes[i];
    if (size >= limits[li]) {
      out.push(cur);
      cur = [];
      size = 0;
      li = Math.min(li + 1, limits.length - 1);
    }
  }
  if (cur.length) out.push(cur);
  return out;
}

function expectedBuckets(key, order, bytes) {
  if (key === "default") return rule(order, bytes, [MiB, 25 * MiB]);
  if (key === "default-last") return rule([...order].reverse(), bytes, [MiB, 25 * MiB]).reverse();
  const cap = Number(key) * MiB;
  return rule(order, bytes, [cap]);
}

test("recorded bucket membership follows reducer.cpp's assignment rule", () => {
  for (const key of model.KEYS) {
    const c = replay.configs[key];
    const want = expectedBuckets(key, c.first_iteration_ready_order, replay.bytes);
    assert.deepEqual(
      c.buckets.map((b) => b.params),
      want,
      key,
    );
  }
});

test("buckets partition the parameters and their sizes match the source's limits", () => {
  const total = replay.bytes.reduce((a, b) => a + b, 0);
  for (const key of model.KEYS) {
    const L = model.lanes(key);
    const seen = new Set(replay.configs[key].buckets.flatMap((b) => b.params));
    assert.equal(seen.size, replay.names.length, key);
    assert.ok(Math.abs(L.comm.reduce((s, b) => s + b.mib, 0) - total / MiB) < 1e-9, key);
    // every bucket but the one that ends the order reaches its limit
    const cap = key.startsWith("default") ? 25 : Number(key);
    const closed = key === "default-last" ? L.comm.slice(1) : L.comm.slice(0, -1);
    for (const b of closed) assert.ok(b.mib >= Math.min(cap, 1) - 1e-9, `${key} bucket ${b.bucket}`);
  }
  assert.equal(model.lanes("100").comm.length, 1);
});

test("lanes replay the recording: segments end at ready times, buckets launch after their gradients", () => {
  for (const key of model.KEYS) {
    const c = replay.configs[key];
    const L = model.lanes(key);
    assert.equal(L.compute.length, replay.names.length);
    for (let k = 0; k < L.compute.length; k++) {
      const s = L.compute[k];
      assert.equal(s.end, c.ready[s.param]);
      assert.ok(s.start <= s.end);
      if (k) assert.equal(s.start, L.compute[k - 1].end);
      assert.ok(c.buckets[s.bucket].params.includes(s.param));
    }
    for (const b of L.comm) {
      const lastGrad = Math.max(...c.buckets[b.bucket].params.map((p) => c.ready[p]));
      assert.ok(b.launch >= lastGrad - 0.02, `${key} bucket ${b.bucket} launched before its gradients`);
      assert.ok(b.finish >= b.launch);
      if (b.bucket) assert.ok(b.launch >= L.comm[b.bucket - 1].launch, `${key}: buckets launch in index order`);
    }
    assert.ok(Math.abs(L.exposed - (c.bwd_end - Math.max(...c.ready))) < 1e-9);
    assert.ok(L.bwdEnd >= Math.max(...L.comm.map((b) => b.finish)) - 0.05, `${key}: backward returns after the last AllReduce`);
  }
});

test("AllReduce rows never overlap", () => {
  for (const key of model.KEYS) {
    const L = model.lanes(key);
    for (let r = 0; r < L.rows; r++) {
      const bars = L.comm.filter((b) => b.row === r).sort((a, b) => a.launch - b.launch);
      for (let k = 1; k < bars.length; k++) assert.ok(bars[k].launch >= bars[k - 1].finish - 1e-9, key);
    }
  }
  assert.deepEqual(model.assignRows([{ start: 0, end: 2 }, { start: 1, end: 3 }, { start: 2, end: 4 }]), [0, 1, 0]);
});

test("figure numbers agree with results-timing.json", () => {
  for (const key of model.KEYS) {
    const r = results.configs[key];
    const s = replay.configs[key].summary;
    assert.deepEqual(s.step, r.step);
    assert.deepEqual(s.exposed, r.exposed);
    assert.equal(s.buckets, r.buckets);
    assert.equal(r.layout_matches_rule, true, key);
    assert.deepEqual(r.first_iteration_buckets, [1], `${key}: one bucket in the first iteration`);
  }
  assert.deepEqual(replay.local_backward_ms, results.local.backward);
});

test("the static figure has one panel per bucket size, each replaying its recorded step", () => {
  const html = view.render({ caption: "c" });
  assert.match(html, /<figure class="ddpo"/);
  assert.doesNotMatch(html, /<button|<input|<select|disabled|NaN|undefined|Infinity/);
  assert.ok(!/ id="/.test(html));
  const panels = html.split('<div class="ddpo-cfg"').slice(1);
  assert.equal(panels.length, model.KEYS.length);
  model.KEYS.forEach((key, i) => {
    const L = model.lanes(key);
    const p = panels[i];
    assert.match(p, new RegExp(`<strong>${model.LABELS[key]}</strong>`));
    assert.equal((p.match(/class="ddpo-bar /g) ?? []).length, L.comm.length, key);
    assert.equal((p.match(/class="ddpo-track ddpo-comm"/g) ?? []).length, L.rows, key);
    assert.match(p, new RegExp(`${L.exposed.toFixed(1)} ms exposed`));
  });
  assert.match(html, /<figcaption>c<\/figcaption>/);
});

test("merged backward stretches cover the lane exactly, one bucket each", () => {
  for (const key of model.KEYS) {
    const L = model.lanes(key);
    const rs = view.runs(L);
    assert.equal(rs.reduce((a, r) => a + r.params, 0), L.compute.length);
    assert.equal(rs[0].start, 0);
    assert.equal(rs[rs.length - 1].end, L.lastReady);
    for (let k = 1; k < rs.length; k++) {
      assert.equal(rs[k].start, rs[k - 1].end);
      assert.notEqual(rs[k].bucket, rs[k - 1].bucket);
    }
  }
});
