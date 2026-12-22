// Checks the pipeline replay figure against the Python analysis of the same
// recorded steps (content/ml/training-systems/distributed/pipeline-schedules/
// analyze.py writes results.json and timelines.json), against each
// schedule's own action list as torch.distributed.pipelining built it, and
// its equal-cost replay against pp_sim.py, a separate Python implementation.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/pipeline-replay/model.ts");
const view = await load("components/pipeline-replay/render.ts");
const dir = new URL("../../../../content/ml/training-systems/distributed/pipeline-schedules/", import.meta.url);
const results = JSON.parse(readFileSync(new URL("results.json", dir), "utf8"));
const IDS = ["gpipe", "1f1b", "zb1p", "interleaved", "loopedbfs", "interleavedzb", "zbv", "dualpipev"];

test("the figure holds all eight schedules, recorded with p = 4 and m = 8", () => {
  assert.deepEqual(m.SCHEDULES.map((s) => s.id), IDS);
  for (const s of m.SCHEDULES) {
    assert.equal(s.p, 4);
    assert.equal(s.m, 8);
    assert.equal(s.lanes.length, 4);
  }
});

test("idle fractions, makespan and peaks computed in the figure equal results.json", () => {
  for (const s of m.SCHEDULES) {
    const want = results.runs[`${s.id}-m8`].figure;
    const got = m.metrics(s.lanes, s.v);
    assert.ok(Math.abs(got.span - want.span_ms) < 1e-6, `${s.id} span`);
    for (let r = 0; r < 4; r++) assert.ok(Math.abs(got.idle[r] - want.idle[r]) < 1e-6, `${s.id} rank ${r} idle ${got.idle[r]} vs ${want.idle[r]}`);
    assert.ok(Math.abs(got.idleMean - want.idle_mean) < 1e-6, `${s.id} idle mean`);
    assert.deepEqual(got.peak, want.peak, `${s.id} peaks`);
  }
});

test("every rank ran its compute actions in the order of the schedule's own action list", () => {
  for (const s of m.SCHEDULES) {
    const order = m.recordedOrder(s);
    for (let r = 0; r < 4; r++) assert.deepEqual(order[r], s.actions[r], `${s.id} rank ${r}`);
    assert.equal(results.runs[`${s.id}-m8`].order_matches_schedule, true, `${s.id}: every repeat`);
  }
});

test("torch 2.15's reported 1F1B list numbers the last rank's forwards from 1; the runtime ran 0 to 7", () => {
  const s = m.byId("1f1b");
  const fwd = (xs) => xs.filter((a) => a.includes("F"));
  assert.deepEqual(fwd(s.actionsReported[3]), [1, 2, 3, 4, 5, 6, 7, 8].map((k) => `3F${k}`));
  assert.deepEqual(fwd(m.recordedOrder(s)[3]), [0, 1, 2, 3, 4, 5, 6, 7].map((k) => `3F${k}`));
  for (let r = 0; r < 3; r++) assert.deepEqual(s.actionsReported[r], s.actions[r]);
});

test("each rank runs one action at a time, and every recorded action starts after its dependency ends", () => {
  for (const s of m.SCHEDULES) {
    const n = s.p * s.v;
    const end = new Map();
    for (const l of s.lanes) for (const e of l.ev) end.set(`${e[1]}${e[0]}${e[2]}`, e[4]);
    for (const l of s.lanes) {
      for (let k = 1; k < l.ev.length; k++) assert.ok(l.ev[k][3] >= l.ev[k - 1][4], `${s.id} overlap`);
      for (const [k, st, mb, a] of l.ev) {
        let dep = null;
        if (k === "F" && st > 0) dep = [`${st - 1}F${mb}`];
        if ((k === "I" || k === "B") && st < n - 1) dep = [`${st + 1}I${mb}`, `${st + 1}B${mb}`];
        if (k === "W") dep = [`${st}I${mb}`];
        if (!dep) continue;
        const t = dep.map((d) => end.get(d)).find((x) => x !== undefined);
        assert.ok(t !== undefined && t <= a + 1e-9, `${s.id} ${st}${k}${mb} starts at ${a} before ${dep} ends at ${t}`);
      }
    }
  }
});

test("the equal-cost replay matches pp_sim.py and the closed forms", () => {
  for (const s of m.SCHEDULES) {
    const want = results.runs[`${s.id}-m8`];
    const got = m.unitSim(s);
    assert.equal(got.makespan, want.sim_unit.makespan, `${s.id} makespan`);
    for (let r = 0; r < 4; r++) assert.ok(Math.abs(got.metrics.idle[r] - want.sim_unit.idle[r]) < 1e-6, `${s.id} idle ${r}`);
    assert.deepEqual(got.metrics.peak, want.sim_unit.peak, `${s.id} peak`);
    const c = m.closedIdle(s.id, s.p, s.m, s.v);
    if (want.closed_idle_unit === null) assert.equal(c, null, s.id);
    else assert.ok(Math.abs(c - want.closed_idle_unit) < 1e-6, `${s.id} closed ${c}`);
  }
  // Where a closed form exists, the equal-cost replay reproduces it.
  for (const id of IDS) {
    const s = m.byId(id);
    const sim = m.unitSim(s).metrics;
    assert.ok(Math.abs(sim.idleMean - m.closedIdle(id, s.p, s.m, s.v)) < 1e-9, `${id} ${sim.idleMean}`);
  }
  for (const id of ["gpipe", "1f1b", "zb1p", "interleaved", "loopedbfs", "zbv", "dualpipev"]) {
    const s = m.byId(id);
    const sim = m.unitSim(s).metrics;
    for (let i = 0; i < 4; i++) assert.equal(sim.peak[i], m.closedPeak(id, 4, 8, s.v, i), `${id} rank ${i}`);
  }
});

test("the static figure has every schedule's recorded step and equal-cost replay, one lane per rank", () => {
  const html = view.render({ caption: "c" });
  assert.ok(!/ id=/.test(html), "no ids");
  assert.doesNotMatch(html, /<button|<input|<select|disabled|NaN|undefined|Infinity/);
  const rows = html.split('<div class="pplr-row" role="img"').slice(1);
  assert.equal(rows.length, IDS.length);
  assert.equal((html.match(/<div class="pplr-cell">/g) ?? []).length, 2 * IDS.length);
  assert.equal((html.match(/<div class="pplr-track">/g) ?? []).length, 2 * 4 * IDS.length);
  m.SCHEDULES.forEach((s, i) => {
    const row = rows[i];
    const nev = s.lanes.reduce((a, l) => a + l.ev.length, 0);
    // Every recorded action and every replayed action is drawn, and the waits only on the recorded side.
    assert.equal((row.match(/<i class="pplr-[FIWB]2?" style=/g) ?? []).length, 2 * nev, s.id);
    assert.equal((row.match(/<b style=/g) ?? []).length, s.lanes.reduce((a, l) => a + l.waits.length, 0), s.id);
    // Second-stage actions are shaded apart only where a rank holds two stages.
    if (s.v === 1) assert.doesNotMatch(row, /class="pplr-[FIWB]2"/, s.id);
    else assert.match(row, /class="pplr-F2"/, s.id);
    const idle = [...row.matchAll(/class="pplr-idle">idle ([\d.]+)%/g)].map((x) => Number(x[1]));
    const want = results.runs[`${s.id}-m8`];
    assert.ok(Math.abs(idle[0] - want.figure.idle_mean * 100) < 0.051, `${s.id} recorded idle`);
    assert.ok(Math.abs(idle[1] - m.unitSim(s).metrics.idleMean * 100) < 0.051, `${s.id} replay idle`);
  });
  // 1F1B's replay idles 3/11 of the makespan, the closed form.
  assert.match(rows[1], /pplr-idle">idle [\d.]+%[^]*pplr-idle">idle 27\.3%/);
  assert.match(html, /<figcaption>c<\/figcaption>/);
});

test("each column shares one horizon that holds every row", () => {
  const h = view.horizons();
  for (const s of m.SCHEDULES) {
    assert.ok(view.recordedCell(s).span <= h.recorded);
    assert.ok(view.simCell(s).span <= h.sim);
  }
  assert.equal(h.sim, Math.max(...m.SCHEDULES.map((s) => m.unitSim(s).makespan)));
});
