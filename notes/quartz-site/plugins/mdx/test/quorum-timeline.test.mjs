// Checks the quorum timeline's model against two independent references: a
// brute-force search over every possible quorum, and the etcd measurements in
// managing-critical-state-experiments/figure-data.json, which the model was
// calibrated on only at 0 ms of added delay.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const m = await load("components/quorum-timeline/model.ts");
const r = await load("components/quorum-timeline/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(
  readFileSync(
    path.join(here, "../../../../content/systems/distributed-systems/consensus-and-commit/managing-critical-state-experiments/figure-data.json"),
    "utf8",
  ),
);

test("embedded data matches the experiment's figure-data.json", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(m.CAL)), data.calibration);
  for (const [k, v] of Object.entries(data.points)) assert.deepEqual(m.measuredByKey(k), v, k);
});

test("commit time equals the best quorum found by brute force", () => {
  let seed = 7;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  for (let trial = 0; trial < 3000; trial++) {
    const followers = 1 + Math.floor(rand() * 6);
    const s = {
      rtts: Array.from({ length: followers }, () => Math.round(rand() * 400) / 10),
      down: Array.from({ length: followers }, () => rand() < 0.25),
      op: rand() < 0.5 ? "put" : "get-linearizable",
      via: 0,
    };
    const o = m.simulate(s);
    const b = m.bruteDecided(s);
    if (b === null) assert.equal(o.decided, null);
    else assert.ok(Math.abs(o.decided - b) < 1e-9, `${JSON.stringify(s)}: ${o.decided} vs ${b}`);
  }
});

test("latency does not depend on followers beyond the quorum and never decreases when one fails", () => {
  const base = { rtts: [1, 3, 10, 30], down: [false, false, false, false], op: "put", via: 0 };
  const t = (s) => m.simulate(s).done;
  assert.equal(t({ ...base, rtts: [1, 3, 10, 300] }), t(base));
  assert.equal(t({ ...base, rtts: [1, 3, 50, 300] }), t(base));
  for (let i = 0; i < 4; i++) {
    const down = [...base.down];
    down[i] = true;
    assert.ok(t({ ...base, down }) >= t(base));
  }
  assert.equal(m.simulate({ ...base, down: [true, true, true, false] }).done, null);
});

test("the model predicts every etcd measurement within 1 ms or 12%", () => {
  const rows = [];
  for (const [k, v] of Object.entries(data.points)) {
    const [rt, downs, op, via] = k.split("|");
    const rtts = rt.split(",").map(Number);
    const killed = downs ? downs.split(",").map(Number) : [];
    const s = { rtts, down: rtts.map((_, i) => killed.includes(i + 1)), op, via: Number(via) };
    const pred = m.simulate(s).done;
    const err = pred - v.p50;
    rows.push([k, pred.toFixed(2), v.p50.toFixed(2), err.toFixed(2)]);
    assert.ok(Math.abs(err) <= Math.max(1, 0.12 * v.p50), `${k}: model ${pred} vs measured ${v.p50}`);
  }
  assert.ok(rows.length >= 30);
});

test("every preset renders with a measurement for each setting it draws", () => {
  for (const key of m.PRESETS) {
    const html = r.render({ preset: key });
    assert.match(html, /<svg/);
    assert.doesNotMatch(html, /NaN|undefined|Infinity|<button|<input/);
  }
  assert.match(r.render({ preset: "five" }), /etcd 3\.6, same setting/);
  for (const [key, settings] of [["reads", m.READS], ["via", m.VIA]]) {
    const html = r.render({ preset: key });
    assert.equal((html.match(/class="qt-panel"/g) || []).length, 3);
    // a wide and a narrow drawing per panel
    assert.equal((html.match(/<svg /g) || []).length, 6);
    for (const s of settings) {
      const meas = m.measured(s);
      assert.ok(meas, m.settingKey(s));
      assert.ok(html.includes(r.fmtMs(meas.p50)), m.settingKey(s));
      assert.ok(html.includes(r.fmtMs(m.simulate(s).done)), m.settingKey(s));
    }
    // One time axis: every panel's ticks are the same.
    const end = Math.max(...settings.map((s) => r.lastTime(m.simulate(s))));
    const ticks = settings.map((s) => [...r.chart(s, r.W, { end }).matchAll(/class="qt-tick"[^>]*>([^<]*)</g)].map((x) => x[1]).join(","));
    assert.ok(ticks.every((t) => t === ticks[0]), key);
  }
  assert.match(r.render({ preset: "nope" }), /data-preset="five"/);
});

test("the follower switches render disabled at build time and live in the script, for every stop pattern", () => {
  const build = r.render({ preset: "five" });
  assert.equal((build.match(/role="switch"/g) || []).length, 4);
  assert.equal((build.match(/aria-disabled="true"/g) || []).length, 4);
  assert.doesNotMatch(build, /tabindex/);
  for (let mask = 0; mask < 16; mask++) {
    const s = { ...m.FIVE, down: m.FIVE.down.map((_, i) => Boolean(mask & (1 << i))) };
    for (const width of [r.W, r.W_NARROW]) {
      const html = r.fiveBody(s, true, width);
      assert.doesNotMatch(html, /NaN|undefined|Infinity|aria-disabled/);
      assert.equal((html.match(/tabindex="0"/g) || []).length, 4);
      for (let i = 0; i < 4; i++) {
        const g = html.match(new RegExp(`<g class="qt-toggle[^"]*" data-member="${i + 1}" role="switch" aria-checked="(true|false)"`));
        assert.equal(g[1], String(!s.down[i]));
      }
      // Arrival numbers: one per live follower, the first floor(N/2) in the quorum when there is one.
      const o = m.simulate(s);
      const order = r.arrivalOrder(o);
      const live = s.down.filter((d) => !d).length;
      assert.equal(order.length, live);
      assert.equal((html.match(/class="qt-order/g) || []).length, live);
      const inQ = order.filter((a) => a.inQuorum).length;
      assert.equal(inQ, o.decided === null ? 0 : o.need);
      if (o.decided !== null) assert.ok(Math.abs(order[o.need - 1].t - o.decided) < 1e-9 || o.decided === o.start + m.CAL.fsync);
    }
  }
});

test("svg text fits the viewBox and does not collide at either width", () => {
  const sizes = { "qt-tick": 12, "qt-axis": 12, "qt-label": 12.5, "qt-order": 11 };
  const cases = [];
  for (let mask = 0; mask < 16; mask++) cases.push([{ ...m.FIVE, down: m.FIVE.down.map((_, i) => Boolean(mask & (1 << i))) }, { toggles: true, live: true, order: true }]);
  for (const s of [...m.READS, ...m.VIA]) cases.push([s, {}]);
  for (const [s, opts] of cases)
    for (const width of [r.W, r.W_NARROW]) {
      const svg = r.chart(s, width, opts);
      const boxes = texts(svg, sizes);
      assert.deepEqual(overflow(boxes, viewBox(svg)), [], `${m.settingKey(s)} ${width}`);
      assert.deepEqual(overlaps(boxes), [], `${m.settingKey(s)} ${width}`);
      // Switch labels fit inside their pills.
      if (opts.toggles)
        for (const b of boxes.filter((x) => /^m\d/.test(x.label) && !x.label.startsWith("m0"))) assert.ok(b.x1 >= 5 && b.x2 <= r.labelWidth(width) - 9, `${b.label} ${width}`);
    }
});

test("axis ends are round and cover the data", () => {
  for (const t of [0.3, 1.2, 4.9, 11.6, 33, 52, 140]) {
    const { end, step } = r.axis(t);
    assert.ok(end >= t && end / step <= 6 && Number.isInteger(Math.round((end / step) * 1e6) / 1e6));
  }
});
