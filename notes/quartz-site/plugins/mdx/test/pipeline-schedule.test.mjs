// Checks the pipeline schedule figure's simulator against pipeline_sim.py, a
// separate Python implementation (fixtures written by
// content/ml/training-systems/parallelism/pipeline_sim.py), against the
// closed forms of Huang et al. (2019), Narayanan et al. (2021) and
// Korthikanti et al. (2022), and, for the builder's warm-up orders, against a
// longest-path computation written here.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = JSON.parse(readFileSync(path.join(here, "../../../../content/ml/training-systems/parallelism/pipeline-fixtures.json"), "utf8"));
const model = await load("components/pipeline-schedule/model.ts");
const view = await load("components/pipeline-schedule/render.ts");

const opsText = (r) => {
  const per = Array.from({ length: r.p }, () => []);
  for (const o of [...r.ops].sort((a, b) => a.device - b.device || a.start - b.start)) per[o.device].push(`${o.phase}${o.mb}.${o.chunk}@${o.start}`);
  return per.map((x) => x.join(" "));
};

test("every operation's device, order and start time match pipeline_sim.py", () => {
  assert.ok(fixtures.length > 200);
  for (const f of fixtures) {
    const r = model.simulate(f.kind, f.p, f.m, f.v);
    const tag = `${f.kind} p=${f.p} m=${f.m} v=${f.v}`;
    assert.equal(r.makespan, f.makespan, tag);
    assert.deepEqual(opsText(r), f.ops, tag);
    assert.deepEqual(r.peak, f.peak, tag);
  }
});

test("bubble fraction and peak in-flight microbatches match the closed forms on the figure's whole range", () => {
  let n = 0;
  for (let p = 1; p <= 8; p++)
    for (let m = 1; m <= 16; m++)
      for (const [kind, vs] of [["gpipe", [1]], ["1f1b", [1]], ["interleaved", [2, 3, 4]]])
        for (const v of vs) {
          if (!model.valid(kind, p, m)) continue;
          const r = model.simulate(kind, p, m, v);
          assert.ok(Math.abs(r.bubble - model.closedBubble(kind, p, m, v)) < 1e-12, `${kind} ${p} ${m} ${v}: ${r.bubble}`);
          for (let i = 0; i < p; i++) assert.ok(Math.abs(r.peak[i] - model.closedPeak(kind, p, m, v, i)) < 1e-12, `${kind} ${p} ${m} ${v} device ${i}`);
          n++;
        }
  assert.ok(n > 300, `${n} cases`);
});

test("no device runs two operations at once, and every dependency finishes first", () => {
  for (const [kind, p, m, v] of [["gpipe", 5, 7, 1], ["1f1b", 6, 9, 1], ["interleaved", 4, 12, 3], ["interleaved", 3, 3, 4]]) {
    const r = model.simulate(kind, p, m, v);
    const S = p * r.v;
    const end = new Map(r.ops.map((o) => [`${o.phase}${o.mb}:${o.chunk * p + o.device}`, o.end]));
    for (let i = 0; i < p; i++) {
      const mine = r.ops.filter((o) => o.device === i).sort((a, b) => a.start - b.start);
      assert.equal(mine.length, 2 * m * r.v);
      for (let k = 1; k < mine.length; k++) assert.ok(mine[k].start >= mine[k - 1].end);
    }
    for (const o of r.ops) {
      const s = o.chunk * p + o.device;
      const dep = o.phase === "F" ? (s === 0 ? null : `F${o.mb}:${s - 1}`) : s === S - 1 ? `F${o.mb}:${s}` : `B${o.mb}:${s + 1}`;
      if (dep) assert.ok(end.get(dep) <= o.start, `${kind} ${o.phase}${o.mb} stage ${s}`);
    }
  }
});

test("1F1B and GPipe take (m + p - 1)(t_f + t_b); interleaving shortens it by (p - 1)(1 - 1/v)(t_f + t_b)", () => {
  const p = 4;
  const m = 8;
  assert.equal(model.simulate("gpipe", p, m).makespan, (m + p - 1) * 3);
  assert.equal(model.simulate("1f1b", p, m).makespan, (m + p - 1) * 3);
  const r = model.simulate("interleaved", p, m, 2);
  assert.equal(r.makespan / 2, (m + (p - 1) / 2) * 3);
  assert.deepEqual(model.simulate("1f1b", p, m).peak, [4, 3, 2, 1]);
  assert.deepEqual(model.simulate("gpipe", p, m).peak, [8, 8, 8, 8]);
  // Korthikanti et al.: the first device holds p (1 + (p - 1)/(p v)) microbatches.
  assert.equal(r.peak[0], p * (1 + (p - 1) / (p * 2)));
});

// An independent reference for any fixed per-device order: the earliest start
// of every operation is a longest path in the graph of device-order and
// dependency edges, found by relaxing until nothing changes. A cycle means the
// orders deadlock.
function longestPath(p, m, seqs) {
  const S = p;
  const ops = [];
  for (let i = 0; i < p; i++) seqs[i].forEach((o, k) => ops.push({ ...o, device: i, k, dur: o.phase === "F" ? 1 : 2 }));
  const id = (phase, mb, stage) => ops.findIndex((o) => o.phase === phase && o.mb === mb && o.device === stage);
  const preds = ops.map((o) => {
    const out = [];
    if (o.k > 0) out.push(ops.findIndex((x) => x.device === o.device && x.k === o.k - 1));
    if (o.phase === "F" && o.device > 0) out.push(id("F", o.mb, o.device - 1));
    if (o.phase === "B") out.push(o.device === S - 1 ? id("F", o.mb, o.device) : id("B", o.mb, o.device + 1));
    return out;
  });
  const start = new Array(ops.length).fill(0);
  for (let round = 0; round <= ops.length; round++) {
    let changed = false;
    ops.forEach((o, j) => {
      const t = Math.max(0, ...preds[j].map((q) => start[q] + ops[q].dur));
      if (t > start[j]) {
        start[j] = t;
        changed = true;
      }
    });
    if (!changed) return { makespan: Math.max(...ops.map((o, j) => start[j] + o.dur)), starts: ops.map((o, j) => `${o.device}:${o.phase}${o.mb}@${start[j]}`).sort() };
  }
  return null; // still changing after |ops| rounds: a positive cycle, so a deadlock
}

function* warmups(p, m) {
  const ks = new Array(p).fill(1);
  for (;;) {
    yield [...ks];
    let i = p - 1;
    while (i >= 0 && ks[i] === m) ks[i--] = 1;
    if (i < 0) return;
    ks[i]++;
  }
}

test("GPipe and 1F1B are the warm-up orders with k = m and k = p - i", () => {
  for (let p = 1; p <= 8; p++)
    for (let m = 1; m <= 16; m++)
      for (const kind of ["gpipe", "1f1b"]) {
        const ks = model.presetWarmups(kind, p, m);
        assert.deepEqual(ks.map((k) => model.warmupOrder(m, k)), model.orders(kind, p, m, 1), `${kind} ${p} ${m}`);
        const r = model.simulateWarmups(p, m, ks);
        assert.equal(r.makespan, model.simulate(kind, p, m).makespan);
      }
});

test("every warm-up order matches the longest-path reference, and deadlocks exactly when a later device warms up more", () => {
  let n = 0;
  for (const [p, m] of [[2, 5], [3, 6], [4, 8], [5, 5]]) {
    for (const ks of warmups(p, m)) {
      const r = model.simulateWarmups(p, m, ks);
      const ref = longestPath(p, m, ks.map((k) => model.warmupOrder(m, k)));
      const rising = ks.some((k, i) => i > 0 && k > ks[i - 1]);
      assert.equal("deadlock" in r, ref === null, `${p} ${m} ${ks}`);
      assert.equal("deadlock" in r, rising, `${p} ${m} ${ks}: deadlock rule`);
      if (ref) {
        assert.equal(r.makespan, ref.makespan, `${p} ${m} ${ks}`);
        assert.deepEqual(r.ops.map((o) => `${o.device}:${o.phase}${o.mb}@${o.start}`).sort(), ref.starts);
        assert.deepEqual(r.peak, ks, "a device holds exactly its warm-up count");
        const full = (m + p - 1) * 3;
        assert.ok(r.makespan >= full);
        if (ks.some((k, i) => k < Math.min(p - i, m))) assert.ok(r.makespan > full, `${p} ${m} ${ks}: below 1F1B's warm-up yet full speed`);
      } else {
        // Every stuck device waits for one that is stuck too.
        const stuck = new Set(r.deadlock.map((x) => x.device));
        for (const x of r.deadlock) assert.ok(stuck.has(x.waitsFor.device));
      }
      n++;
    }
  }
  assert.ok(n > 4000, `${n} orders`);
});

test("the builder renders the reader's order with every control disabled, and the static form has none", () => {
  const html = view.render({ mode: "build", p: 4, m: 8, caption: "x" });
  assert.match(html, /data-mode="build"/);
  assert.equal((html.match(/class="ps-kctl"/g) ?? []).length, 4);
  assert.ok(!/<button(?![^>]*disabled)[^>]*>/.test(html), "a control is enabled at build time");
  assert.ok(!/ id=/.test(html), "the figure uses no ids");
  assert.match(html, /<th scope="row">GPipe<\/th><td>33<\/td><td>3\/8<\/td><td>8, 8, 8, 8<\/td>/);
  assert.match(html, /<th scope="row">1F1B<\/th><td>33<\/td><td>3\/8<\/td><td>4, 3, 2, 1<\/td>/);
  const b = view.buildState({ mode: "build", p: 4, m: 8 });
  const live = view.buildHtml({ ...b, ks: [4, 3, 2, 1] }, true);
  assert.match(live, /k-dec-3"[^>]* disabled>/, "device 4 cannot go below one forward");
  assert.ok(!/k-dec-0"[^>]* disabled>/.test(live));
  const dead = view.buildHtml({ ...b, ks: [7, 8, 8, 8] }, true);
  assert.match(dead, /Deadlock\. Device 1 is to run the backward of microbatch 1 next and waits for the backward of microbatch 1 on device 2\. Device 2 is to run the forward of microbatch 8 next and waits for the forward of microbatch 8 on device 1\./);
  assert.match(dead, /<th scope="row">This order<\/th><td colspan="3">deadlock<\/td>/);
  const slow = view.buildHtml({ ...b, ks: [4, 3, 2, 2] }, true);
  assert.match(slow, /ends at 51 forward-pass times, 18 later than GPipe and 1F1B/);

  const stat = view.render({ schedules: "1f1b,interleaved", p: 4, m: 8, v: 2 });
  assert.match(stat, /bubble 3\/8 of busy time = 37\.5%/);
  assert.match(stat, /bubble 3\/16 of busy time = 18\.8%/);
  assert.ok(!/<(button|input|output)/.test(stat));
  assert.ok(!/data-mode/.test(stat));
  const bad = view.chartHtml(view.stateFrom({ schedules: "interleaved", p: 4, m: 6, v: 2 }));
  assert.match(bad, /not a multiple of p = 4/);
  const two = view.stateFrom({ schedules: "1f1b", p: 99, m: 0 });
  assert.equal(two.p, 8);
  assert.equal(two.m, 1);
});
