// Checks the TCP congestion window model against independent references: a
// separate packet-level simulator (content/.../tcp-lab/cwnd_reference.py,
// results in reference.json), the Mathis et al. (1997) throughput formula,
// the RFC 9438 average-window formula for CUBIC, hand-computed RFC 6298 RTO
// values, and the per-round rules of RFC 5681 and RFC 9438.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/tcp-cwnd/model.ts");
const r = await load("components/tcp-cwnd/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const ref = JSON.parse(
  readFileSync(path.join(here, "../../../../content/systems/networks/4-transport/tcp-lab/reference.json"), "utf8"),
);

const close = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${msg}: ${a} vs ${b}`);

test("round model agrees with the packet-level reference simulator", () => {
  assert.equal(ref.runs.length, 8);
  for (const x of ref.runs) {
    const s = m.simulate({ algo: x.algo, rttMs: x.rtt_ms, rateMbps: x.rate_mbps, bufferBdp: x.buffer_bdp, seconds: x.seconds });
    const tag = `${x.algo} ${x.rtt_ms} ms`;
    assert.ok(Math.abs(s.utilization - x.utilization) <= 0.02, `${tag} utilization ${s.utilization} vs ${x.utilization}`);
    close(s.meanCwnd, x.mean_cwnd, 0.06, `${tag} mean cwnd`);
    assert.ok(
      Math.abs(s.congestionEvents - x.congestion_events) <= Math.max(1, 0.15 * x.congestion_events),
      `${tag} events ${s.congestionEvents} vs ${x.congestion_events}`,
    );
  }
});

test("Reno under periodic loss matches the Mathis formula", () => {
  for (const p of [1e-4, 1e-3]) {
    const s = m.simulate({ algo: "reno", rttMs: 40, rateMbps: 10000, lossEvery: Math.round(1 / p), seconds: 600 });
    close(s.throughputMbps, m.mathisMbps(40, p), 0.06, `p=${p}`);
  }
});

test("CUBIC under periodic loss matches the RFC 9438 average window", () => {
  for (const rtt of [100, 200]) {
    const p = 1e-4;
    const s = m.simulate({ algo: "cubic", rttMs: rtt, rateMbps: 100000, lossEvery: 1 / p, seconds: 4000, fastConvergence: false });
    close(s.meanCwnd, m.cubicAvgWindow(rtt, p), 0.05, `rtt=${rtt}`);
  }
  // in the Reno-friendly region CUBIC's average falls back to Reno's sqrt(3 / 2p)
  const p = 1e-2;
  const s = m.simulate({ algo: "cubic", rttMs: 20, rateMbps: 100000, lossEvery: 100, seconds: 600 });
  assert.ok(m.cubicAvgWindow(20, p) < Math.sqrt(1.5 / p));
  close(s.meanCwnd, Math.sqrt(1.5 / p), 0.15, "Reno-friendly region");
});

test("RFC 6298 estimator by hand", () => {
  const e = new m.RtoEstimator(0.2);
  assert.equal(e.rto, 1); // before any sample
  e.sample(0.1);
  assert.ok(Math.abs(e.srtt - 0.1) < 1e-12 && Math.abs(e.rttvar - 0.05) < 1e-12);
  assert.ok(Math.abs(e.rto - 0.3) < 1e-12);
  e.sample(0.12);
  assert.ok(Math.abs(e.rttvar - 0.0425) < 1e-12 && Math.abs(e.srtt - 0.1025) < 1e-12);
  e.sample(0.08);
  assert.ok(Math.abs(e.rttvar - 0.0375) < 1e-12 && Math.abs(e.srtt - 0.0996875) < 1e-12);
  assert.ok(Math.abs(e.rto - 0.2496875) < 1e-12);
  for (let i = 0; i < 50; i++) e.sample(0.01);
  assert.equal(e.rto, 0.2); // floor
});

test("slow start doubles per round, then adds one packet per round", () => {
  const s = m.simulate({ algo: "reno", rttMs: 100, rateMbps: 10000, ssthresh0: 64, seconds: 0.95 });
  assert.deepEqual(s.points.map((p) => p.cwnd), [10, 20, 40, 64, 65, 66, 67, 68, 69, 70]);
  assert.deepEqual(s.points.slice(0, 4).map((p) => p.phase), ["ss", "ss", "ss", "ca"]);
});

test("Reno halves and CUBIC keeps 0.7 of the window at detection, then one recovery round", () => {
  for (const [algo, beta] of [["reno", 0.5], ["cubic", 0.7]]) {
    const s = m.simulate({ algo, rttMs: 20, ssthresh0: 100, seconds: 30 });
    const e = s.events[0];
    assert.equal(e.kind, "overflow");
    const i = s.points.findIndex((p) => p.t === e.t);
    assert.ok(Math.abs(s.points[i + 1].cwnd - beta * e.w) < 1e-9, `${algo} reduction`);
    assert.equal(s.points[i + 1].phase, "fr");
    assert.equal(s.points[i + 2].phase, "ca");
  }
});

test("CUBIC window function and K", () => {
  const k = m.cubicK(100, 70);
  assert.ok(Math.abs(k - Math.cbrt(75)) < 1e-12);
  assert.ok(Math.abs(m.wCubic(0, k, 100) - 70) < 1e-9);
  assert.ok(Math.abs(m.wCubic(k, k, 100) - 100) < 1e-12);
  assert.ok(Math.abs(m.ALPHA_CUBIC - 0.9 / 1.7) < 1e-12);
});

test("a timeout waits one RTO and restarts from one packet", () => {
  const s = m.simulate({ algo: "reno", rttMs: 40, timeoutAt: 6, seconds: 20 });
  const i = s.points.findIndex((p) => p.phase === "rto");
  const e = s.events.find((x) => x.kind === "timeout");
  assert.ok(i > 0 && e);
  assert.ok(e.rto >= 0.2);
  assert.ok(Math.abs(s.points[i + 1].t - (s.points[i].t + e.rto)) < 1e-12);
  assert.equal(s.points[i + 1].cwnd, 1);
  assert.equal(s.points[i + 1].phase, "ss");
  assert.ok(Math.abs(s.points[i + 1].ssthresh - Math.max(e.w / 2, 2)) < 1e-9);
});

test("render: the static figure draws the main setting and one panel per other regime", () => {
  const seen = new Set();
  for (const preset of ["default", "slow-start", "timeout", "random-loss", "long-rtt", "nonsense"]) {
    const html = r.render({ preset });
    assert.match(html, /<figure class="tc"/);
    assert.ok(!/NaN|undefined|Infinity/.test(html), preset);
    assert.ok(!/<(button|input|select)\b/.test(html), "a static figure has no controls");
    const ids = [...html.matchAll(/clipPath id="([^"]+)"/g)].map((m) => m[1]);
    for (const id of ids) {
      assert.ok(!seen.has(id), id);
      seen.add(id);
    }
    // the main chart twice (wide and narrow), then a panel for every regime that is not the main one
    const panels = r.PANELS.filter((p) => p.key !== preset).length;
    assert.equal((html.match(/class="tc-panel"/g) || []).length, panels);
    assert.equal(ids.length, 2 + panels);
  }
  const html = r.render({ preset: "long-rtt" });
  // every panel's utilization is the simulation's
  for (const p of r.PANELS) {
    for (const { algo, run } of r.runs(p.state)) {
      assert.match(html, new RegExp(`${algo === "reno" ? "Reno" : "CUBIC"} <b>${(run.utilization * 100).toFixed(0)}%</b>`));
    }
  }
  // the random-loss panel draws the Mathis window sqrt(3 / 2p) at p = 1e-4
  assert.match(html, /Mathis 122</);
  // the timeout panel shades the RTO wait the estimator produced
  const to = r.runs(r.PANELS.find((p) => p.key === "timeout").state)[0].run.events.find((e) => e.kind === "timeout");
  assert.match(html, new RegExp(`RTO wait ${Math.round(to.rto * 1000)} ms`));
  const s = r.initialState({ preset: "random-loss" });
  assert.match(r.readout(s), /Mathis et al\. predict/);
  assert.match(r.chart(s, r.W_NARROW, "x"), /viewBox="0 0 400 /);
});

test("the simplified trace path keeps the start, the end and the extremes of the full one", () => {
  for (const p of r.PANELS) {
    for (const { run } of r.runs(p.state)) {
      const pts = run.points.map((q) => ({ t: q.t, dt: q.dt, v: q.cwnd }));
      const x = (t) => t * 10;
      const y = (v) => 200 - v / 10;
      const d = r.stepPath(pts, x, y);
      const verts = [...d.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
      const full = pts.flatMap((q) => [[x(q.t), y(q.v)], [x(q.t + q.dt), y(q.v)]]);
      assert.ok(verts.length < full.length);
      for (const k of [0, 1]) {
        assert.ok(Math.abs(verts[0][k] - full[0][k]) < 0.06);
        assert.ok(Math.abs(verts.at(-1)[k] - full.at(-1)[k]) < 0.06);
      }
      const ys = (vs) => vs.map((v) => v[1]);
      assert.ok(Math.abs(Math.min(...ys(verts)) - Math.min(...ys(full))) < 0.56);
      assert.ok(Math.abs(Math.max(...ys(verts)) - Math.max(...ys(full))) < 0.56);
    }
  }
});
