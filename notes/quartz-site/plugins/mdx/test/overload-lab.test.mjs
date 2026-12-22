// Checks the overload-lab simulator against closed forms that do not depend on
// it: the M/M/1 processor-sharing mean response time, and the blocking
// probability of the birth-death chain that a capped processor-sharing
// server forms (M/M/c/K). Also checks conservation, the qualitative claims
// the note makes from the simulation, both views' markup, the spike view
// against the measured spike runs, and the retry threshold: an overload
// outlives its trigger when every caller's attempts exceed capacity.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/overload-lab/model.ts");
const r = await load("components/overload-lab/render.ts");
const measured = await load("components/overload-lab/measured.ts");

const median3 = (a) => [...a].sort((x, y) => x - y)[1];
const close = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: got ${got}, want ${want} ± ${tol}`);

/** Blocking probability of M/M/c/K: birth rate lambda, death rate mu*min(n, c). */
function mmcK(lambda, mu, c, K) {
  const p = [1];
  for (let n = 1; n <= K; n++) p.push((p[n - 1] * lambda) / (mu * Math.min(n, c)));
  const z = p.reduce((a, b) => a + b, 0);
  return p[K] / z;
}

const base = { ...m.DEFAULTS, deadline: 1e9, duration: 400, bucket: 10 };

test("one core with no admission control is M/M/1-PS: mean response s/(1 - rho)", () => {
  for (const rho of [0.5, 0.8]) {
    const s = 0.001;
    const res = m.simulate({ ...base, policy: "none", cores: 1, meanService: s, rate: rho / s }, 3);
    close(res.meanLatency, s / (1 - rho), 0.06 * (s / (1 - rho)), `rho ${rho}`);
  }
});

test("a fixed limit on a processor-sharing server blocks like M/M/c/K", () => {
  const s = m.DEFAULTS.meanService;
  for (const [cores, K, rho] of [
    [1, 4, 0.9],
    [2, 16, 0.95],
    [2, 8, 1.3],
  ]) {
    const lambda = (rho * cores) / s;
    const res = m.simulate({ ...base, policy: "fixed", cores, fixedLimit: K, rate: lambda }, 5);
    const want = mmcK(lambda, 1 / s, cores, K);
    close(res.shed / res.offered, want, 0.01, `c=${cores} K=${K} rho=${rho}`);
  }
});

test("a count-bounded queue in front of 4 workers on 2 cores blocks like M/M/2/(4+Q)", () => {
  const s = m.DEFAULTS.meanService;
  const lambda = 1.1 * (2 / s);
  const res = m.simulate({ ...base, policy: "queue", queueLimit: 6, rate: lambda }, 7);
  close(res.shed / res.offered, mmcK(lambda, 1 / s, 2, 10), 0.01, "Q=6");
});

test("work is conserved: completions equal admitted callers when nothing times out", () => {
  const res = m.simulate({ ...base, policy: "codel", rate: 1500 }, 2);
  close(res.completions, res.goodput, 0.01 * res.goodput, "completions vs goodput");
  close(res.goodput + res.shed + res.timedOut, res.offered, 1e-9, "every caller accounted for");
});

test("past saturation, goodput collapses without admission control and holds with shedding", () => {
  const cap = 2 / m.DEFAULTS.meanService;
  const none = m.simulate({ ...m.DEFAULTS, policy: "none", rate: 1.7 * cap, duration: 20 }, 1);
  const codel = m.simulate({ ...m.DEFAULTS, policy: "codel", rate: 1.7 * cap, duration: 20 }, 1);
  const queue = m.simulate({ ...m.DEFAULTS, policy: "queue", rate: 1.7 * cap, duration: 20 }, 1);
  assert.ok(none.goodput < 0.05 * cap, `none ${none.goodput}`);
  assert.ok(queue.goodput < 0.05 * cap, `count-bounded queue ${queue.goodput}`);
  assert.ok(codel.goodput > 0.95 * cap, `codel ${codel.goodput}`);
  assert.ok(none.wasted > 0.9, `none wastes ${none.wasted}`);
});

test("immediate retries multiply attempts by up to retries + 1 when every attempt fails", () => {
  const cap = 2 / m.DEFAULTS.meanService;
  const res = m.simulate({ ...m.DEFAULTS, policy: "none", rate: 1.5 * cap, retries: 2 }, 1);
  close(res.attempts / res.offered, 3, 0.1, "attempts per caller");
});

test("arrivals follow the stepped rate during and after a spike", () => {
  const p = { ...m.DEFAULTS, policy: "codel", rate: 1000, duration: 40, bucket: 1, spikeAt: 10, spikeFor: 10, spikeRate: 3000 };
  const res = m.simulate(p, 4);
  const inSpike = res.series.slice(10, 20).reduce((a, b) => a + b.attempts, 0) / 10;
  const outside = res.series.slice(25, 39).reduce((a, b) => a + b.attempts, 0) / 14;
  close(inSpike / ((1 + 0) * 3000), 1, 0.15, "attempts per second during the spike, before retries");
  close(outside, 1000, 40, "attempts per second after the spike");
});

test("with retries, a spike leaves the server without admission control stuck after the load returns; shedding recovers", () => {
  const spike = { spikeAt: 4, spikeFor: 2, spikeRate: 3500 };
  const tail = (policy, retries) => {
    const res = m.simulate({ ...m.DEFAULTS, policy, rate: 1400, retries, duration: 16, bucket: 1, ...spike }, 1);
    const xs = res.series.slice(9, 15);
    return { good: xs.reduce((a, b) => a + b.goodput, 0) / xs.length, att: xs.reduce((a, b) => a + b.attempts, 0) / xs.length };
  };
  const stuck = tail("none", 2);
  assert.ok(stuck.good < 70, `none with retries: goodput ${stuck.good}`);
  close(stuck.att / 1400, 3, 0.15, "every caller uses all three attempts");
  for (const policy of ["fixed", "codel", "gradient"]) {
    const t = tail(policy, 2);
    assert.ok(t.good > 0.95 * 1400, `${policy}: goodput ${t.good}`);
  }
});

test("the simulation reproduces the Go server's measured goodput within 7% of capacity at every point", () => {
  const cap = 2 / m.DEFAULTS.meanService;
  const median3 = (a) => [...a].sort((x, y) => x - y)[1];
  for (const policy of m.POLICY_KEYS) {
    for (const rate of measured.MEASURED.rates) {
      const want = median3(measured.MEASURED.policies[policy][String(rate)].goodput);
      const got = m.simulate({ ...m.DEFAULTS, policy, rate }, 1).goodput;
      close(got, want, 0.07 * cap, `${policy} at ${rate}/s`);
    }
  }
});

test("the simulation is deterministic per seed", () => {
  const a = m.simulate({ ...m.DEFAULTS, policy: "gradient", rate: 2400 }, 9);
  const b = m.simulate({ ...m.DEFAULTS, policy: "gradient", rate: 2400 }, 9);
  assert.deepEqual(a, b);
});

const curves = await load("components/overload-lab/curves.ts");
const spike = await load("components/overload-lab/spike.ts");

test("load view: one static chart per policy, every measured point and the simulated curve", () => {
  const html = r.render({});
  assert.match(html, /<figure class="ovl ovl-load"/);
  assert.doesNotMatch(html, /<(button|input|select)\b/, "the load view has no controls");
  assert.doesNotMatch(html, /NaN|undefined/);
  const panels = [...html.matchAll(/<section class="ovl-panel" data-policy="(\w+)">/g)].map((x) => x[1]);
  assert.deepEqual(panels, m.POLICY_KEYS);
  for (const chunk of html.split('<section class="ovl-panel"').slice(1)) {
    assert.equal((chunk.match(/class="ovl-pt"/g) || []).length, measured.MEASURED.rates.length);
    assert.equal((chunk.match(/class="ovl-sim"/g) || []).length, 1);
  }
  // The headline at 4,000 offered quotes the measured median: 36 without admission control, as in the note.
  assert.match(html, /<b>No admission control<\/b><span>at 4,000 offered: 36 measured/);
});

test("spike view: the build draws the measured setting with every control disabled", () => {
  const html = r.render({ view: "spike" });
  assert.match(html, /<figure class="ovl ovl-spike"/);
  assert.doesNotMatch(html, /NaN|undefined/);
  assert.ok(!/<(button|select)(?![^>]*disabled)[^>]*>/.test(html), "buttons and the select are disabled");
  const handles = [...html.matchAll(/<g class="ovl-handle" data-handle="(\w+)" tabindex="-1" aria-disabled="true" role="slider"/g)].map((x) => x[1]);
  assert.deepEqual(handles, ["base", "height", "dur"]);
  // Measured bars: 15 complete seconds in each row (none and the fixed limit, both measured with 2 retries).
  assert.equal((html.match(/class="ovl-step"/g) || []).length, 30);
  assert.match(html, /aria-pressed="true" disabled>twice/);
});

test("spike view: measured bars only for the measured setting", () => {
  const s = spike.MEASURED_SPIKE;
  assert.ok(spike.measuredSpike(s, "none"));
  assert.ok(spike.measuredSpike(s, "gradient"));
  assert.equal(spike.measuredSpike(s, "queue"), undefined, "the count-bounded queue was not measured in the spike");
  assert.ok(spike.measuredSpike({ ...s, retries: 0 }, "none"));
  assert.equal(spike.measuredSpike({ ...s, retries: 0 }, "fixed"), undefined);
  assert.equal(spike.measuredSpike({ ...s, height: 3600 }, "none"), undefined);
  assert.equal(spike.measuredSpike({ ...s, retries: 1 }, "none"), undefined);
});

test("spike view: settings snap to their ranges, and the spike never sits below the base", () => {
  assert.deepEqual(spike.normalize({}), spike.DEFAULT_SPIKE);
  const s = spike.normalize({ base: 1949, height: 900, dur: 9, retries: 7, policy: "none" });
  assert.equal(s.base, 1900);
  assert.equal(s.height, 1900);
  assert.equal(s.dur, spike.DUR.max);
  assert.equal(s.retries, spike.DEFAULT_SPIKE.retries);
  assert.equal(s.policy, spike.DEFAULT_SPIKE.policy);
  assert.equal(spike.normalize({ dur: 0.74 }).dur, 0.5);
  // Pixel and value mappings invert each other.
  for (const v of [0, 1750, 5000]) close(spike.vOf(spike.ly(v)), v, 1e-9, `load ${v}`);
  for (const t of [0, 4, 24]) close(spike.tOf(spike.tx(t)), t, 1e-9, `time ${t}`);
});

test("spike view: retries sustain the overload only when every caller's attempts exceed capacity", () => {
  // If every attempt fails, callers arriving at rate b send (retries + 1) b attempts/s. Above capacity
  // the server cannot drain, so the collapse outlives the spike; well below it, the backlog drains.
  const cap = curves.CAPACITY;
  const small = { height: 2000, dur: 0.5, retries: 2, policy: "fixed" };
  const below = spike.normalize({ ...small, base: 400 });
  const above = spike.normalize({ ...small, base: 700 });
  assert.ok(3 * below.base < cap && 3 * above.base > cap);
  const ob = spike.outcome(below, spike.spikeRun(below, "none"));
  const oa = spike.outcome(above, spike.spikeRun(above, "none"));
  assert.ok(ob.recovered > 0, `base 400 recovers (${ob.recovered})`);
  assert.equal(oa.recovered, -1, "base 700 stays collapsed");
  close(oa.attempts / above.base, 3, 0.15, "every caller uses all three attempts");
  // Without retries the same server recovers from the measured spike; a shedding policy never collapses.
  const noRetry = spike.normalize({ ...spike.MEASURED_SPIKE, retries: 0 });
  assert.ok(spike.outcome(noRetry, spike.spikeRun(noRetry, "none")).recovered > spike.SPIKE_AT + noRetry.dur);
  const fixed = spike.outcome(spike.MEASURED_SPIKE, spike.spikeRun(spike.MEASURED_SPIKE, "fixed"));
  assert.equal(fixed.recovered, spike.SPIKE_AT + spike.MEASURED_SPIKE.dur);
});

test("spike view: the simulation follows the measured spike runs after the spike", () => {
  // Seconds 9 to 15, as in the note: stuck near zero without admission control, back at 1,400 with a fixed limit.
  const s = spike.MEASURED_SPIKE;
  for (const [policy, retries] of [["none", 2], ["fixed", 2], ["codel", 2], ["gradient", 2]]) {
    const st = { ...s, retries };
    const res = spike.spikeRun(st, policy);
    const sim = res.series.filter((b) => b.t >= 9 && b.t < 15).reduce((a, b) => a + b.goodput, 0) / 12;
    const ms = spike.measuredSpike(st, policy);
    const meas = median3(ms.goodput.map((ser) => ser.slice(9, 15).reduce((a, b) => a + b, 0) / 6));
    close(sim, meas, 0.15 * curves.CAPACITY, `${policy} retries ${retries}`);
  }
  // Without retries both recover within the run; the simulated backlog drains more slowly than the measured one.
  const st = { ...s, retries: 0 };
  const text = spike.rowText(st, "none", spike.spikeRun(st, "none"));
  assert.match(text, /^Simulated: back to 1,4\d\d requests\/s at (\d+(\.5)?) s/);
  assert.match(text, /Measured \(bars, median of 3 runs\): back to 1,\d{3} requests\/s at 12 s, 6 s after the spike ends\./);
});

test("spike view: row text reports recovery from the simulation", () => {
  const s = spike.MEASURED_SPIKE;
  assert.match(spike.rowText(s, "none", spike.spikeRun(s, "none")), /^Simulated: no recovery by 23\.7 s/);
  assert.match(spike.rowText(s, "fixed", spike.spikeRun(s, "fixed")), /^Simulated: goodput holds at 1,4\d\d requests\/s/);
  assert.match(spike.rowText(s, "none", spike.spikeRun(s, "none")), /Measured \(bars, median of 3 runs\): no recovery by 15 s; from 9 s, 4,\d{3} attempts\/s arrived and \d\d requests\/s were answered in time\./);
  assert.match(spike.rowText(s, "fixed", spike.spikeRun(s, "fixed")), /Measured \(bars, median of 3 runs\): goodput held at 1,4\d\d requests\/s/);
});
