// Checks the pre-copy migration simulation against independent references:
// a Monte Carlo run with an explicit dirty bitmap and random writes, the
// geometric closed form for small write rates, the fixed point of the uniform
// recurrence above the link rate, a separate implementation of QEMU 8.2's
// auto-converge rule (migration_trigger_throttle / mig_throttle_guest_down in
// migration/ram.c), and the measured QEMU runs embedded in data.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/precopy-sim/model.ts");
const r = await load("components/precopy-sim/render.ts");
const { MEASURED } = await load("components/precopy-sim/data.ts");
const { mulberry32 } = await load("shared/random.ts");
const { W, B, DOWNTIME_S, LIMIT_S } = m;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a / b - 1) <= tol, `${msg}: ${a} vs ${b}`);

// Monte Carlo pre-copy, written from the spec: a bitmap of W pages; during a
// round of D / B seconds the guest makes rate * t writes (fractional writes
// carried over), each to a random page; the next round sends the set bits.
function monteCarlo(rate, pattern, seed) {
  const rnd = mulberry32(seed);
  const bitmap = new Uint8Array(W);
  const hotPages = Math.round(0.1 * W);
  let pages = W;
  let t = 0;
  let carry = 0;
  const dirty = [];
  for (let round = 0; ; round++) {
    const dur = pages / B;
    bitmap.fill(0);
    carry += rate * dur;
    const n = Math.floor(carry);
    carry -= n;
    let count = 0;
    for (let k = 0; k < n; k++) {
      let p;
      if (pattern === "uniform") p = Math.floor(rnd() * W);
      else if (rnd() < 0.9) p = Math.floor(rnd() * hotPages);
      else p = hotPages + Math.floor(rnd() * (W - hotPages));
      if (!bitmap[p]) {
        bitmap[p] = 1;
        count++;
      }
    }
    t += dur;
    dirty.push(count);
    if (count / B <= DOWNTIME_S) return { rounds: round + 1, total: t + count / B, converged: true, dirty };
    if (t >= LIMIT_S) return { rounds: round + 1, total: LIMIT_S, converged: false, dirty };
    pages = count;
  }
}

test("the expected-value model matches a Monte Carlo bitmap simulation", () => {
  for (const [rate, pattern] of [
    [2000, "uniform"],
    [4000, "uniform"],
    [6000, "uniform"],
    [4000, "hot"],
    [8000, "hot"],
  ]) {
    const sim = m.simulate({ rate, pattern, autoConverge: false, writer: "wall" });
    const runs = [1, 2, 3, 4, 5].map((seed) => monteCarlo(rate, pattern, seed));
    const mean = (f) => runs.reduce((s, x) => s + f(x), 0) / runs.length;
    assert.ok(runs.every((x) => x.converged === sim.converged), `${rate} ${pattern} converged`);
    near(mean((x) => x.total), sim.totalS, 0.04, `${rate} ${pattern} total time`);
    assert.ok(Math.abs(mean((x) => x.rounds) - sim.rounds.length) <= 0.6, `${rate} ${pattern} rounds ${mean((x) => x.rounds)} vs ${sim.rounds.length}`);
    // The dirty sets of the first rounds, where counts are large, agree closely.
    for (let i = 0; i < Math.min(3, sim.rounds.length - 1); i++) {
      near(mean((x) => x.dirty[i]), sim.rounds[i + 1].pages, 0.02, `${rate} ${pattern} round ${i + 1} dirty pages`);
    }
  }
  // Above the link rate the Monte Carlo run does not converge either.
  const big = monteCarlo(10000, "uniform", 1);
  assert.equal(big.converged, false);
  assert.equal(m.simulate({ rate: 10000, pattern: "uniform", autoConverge: false, writer: "wall" }).converged, false);
});

test("for small write rates the uniform model is geometric with ratio r / B", () => {
  let checked = 0;
  for (const rate of [100, 200, 300, 500, 800])
    for (const downtimeS of [0.3, 0.05, 0.01, 0.002]) {
      const target = Math.log(W / (B * downtimeS)) / Math.log(B / rate);
      // Skip cases sitting on a rounding boundary, where the small collision term decides.
      if (Math.abs(target - Math.round(target)) < 0.05) continue;
      const sim = m.simulate({ rate, pattern: "uniform", autoConverge: false, writer: "wall", downtimeS });
      assert.equal(sim.rounds.length, Math.ceil(target), `rate ${rate} downtime ${downtimeS}`);
      // Total time: W / B times the geometric series up to the last round, plus the downtime.
      const q = rate / B;
      const n = sim.rounds.length;
      const total = (W / B) * ((1 - q ** n) / (1 - q)) + (W * q ** n) / B;
      near(sim.totalS, total, 0.02, `rate ${rate} downtime ${downtimeS} total time`);
      checked++;
    }
  assert.ok(checked >= 15);
});

test("a uniform writer faster than the link never converges: the dirty set settles at the fixed point", () => {
  for (const rate of [8500, 9000, 10000, 12000]) {
    const rho = rate / B;
    // Fixed point of x = 1 - exp(-rho x), found by bisection on (0, 1].
    let lo = 1e-9;
    let hi = 1;
    for (let k = 0; k < 100; k++) {
      const mid = (lo + hi) / 2;
      if (1 - Math.exp(-rho * mid) > mid) lo = mid;
      else hi = mid;
    }
    const floor = W * lo;
    assert.ok(floor > B * DOWNTIME_S);
    const sim = m.simulate({ rate, pattern: "uniform", autoConverge: false, writer: "wall" });
    assert.equal(sim.converged, false, `rate ${rate}`);
    assert.ok(Number.isNaN(sim.downtimeS));
    near(sim.rounds[sim.rounds.length - 1].pages, floor, 0.01, `rate ${rate} floor`);
  }
  // Just above B the fixed point (about 2 (rho - 1) W) is still under the
  // threshold, so collisions let the expected-value model converge, slowly.
  const edge = m.simulate({ rate: B, pattern: "uniform", autoConverge: false, writer: "wall" });
  assert.equal(edge.converged, true);
  assert.ok(edge.rounds.length > 40);
  // A hot set lowers the floor: at 12,000 writes/s it settles far below the uniform floor but above the threshold.
  const hot = m.simulate({ rate: 12000, pattern: "hot", autoConverge: false, writer: "wall" });
  const uni = m.simulate({ rate: 12000, pattern: "uniform", autoConverge: false, writer: "wall" });
  const last = (s) => s.rounds[s.rounds.length - 1].pages;
  assert.equal(hot.converged, false);
  assert.ok(last(hot) > B * DOWNTIME_S && last(hot) < last(uni) / 5, `${last(hot)} vs ${last(uni)}`);
});

// QEMU 8.2's auto-converge rule, applied at the end of each round of the
// model's own trajectory: a check runs at a sync more than 1 s after the last
// check; dirtied > 50% of transferred bytes increments a counter that is reset
// only when it reaches 2 and the throttle steps (20, then +10, max 99).
function qemuThrottle(rounds, rateAt, rate) {
  const out = [];
  let throttle = 0;
  let cnt = 0;
  let pS = 0;
  let pD = 0;
  let pX = 0;
  for (let i = 0; i < rounds.length; i++) {
    out.push(throttle);
    const dur = rounds[i].pages / B;
    const next = W * -Math.expm1((-rateAt(rate, throttle) * dur) / W);
    pS += dur;
    pD += next;
    pX += rounds[i].pages;
    if (pS > 1) {
      if (pD > 0.5 * pX) {
        cnt++;
        if (cnt >= 2) {
          cnt = 0;
          throttle = throttle === 0 ? 20 : Math.min(99, throttle + 10);
        }
      }
      pS = pD = pX = 0;
    }
  }
  return out;
}

test("auto-converge steps the throttle 0, 20, 30, 40, ... and slows only a CPU-bound writer", () => {
  const cpu = m.simulate({ rate: 12000, pattern: "uniform", autoConverge: true, writer: "cpu" });
  const steps = [...new Set(cpu.rounds.map((x) => x.throttle))];
  assert.deepEqual(steps, [0, 20, 30, 40, 50, 60].slice(0, steps.length));
  assert.ok(steps.length >= 4);
  // Round 0 and round 1 each dirty more than half of what they sent, so the
  // second check (end of round 1) throttles, as the measured runs did at sync 3.
  assert.deepEqual(cpu.rounds.slice(0, 3).map((x) => x.throttle), [0, 0, 20]);
  for (const x of cpu.rounds) near(x.rate, 12000 * (1 - x.throttle / 100), 1e-12, "CPU-bound rate");
  assert.deepEqual(cpu.rounds.map((x) => x.throttle), qemuThrottle(cpu.rounds, (q, th) => q * (1 - th / 100), 12000));
  assert.equal(cpu.converged, true);

  const wall = m.simulate({ rate: 12000, pattern: "uniform", autoConverge: true, writer: "wall" });
  assert.ok(wall.rounds.every((x) => x.rate === 12000));
  assert.equal(wall.maxThrottle, 99);
  assert.deepEqual(wall.rounds.map((x) => x.throttle), qemuThrottle(wall.rounds, (q) => q, 12000));
  const plain = m.simulate({ rate: 12000, pattern: "uniform", autoConverge: false, writer: "wall" });
  assert.equal(wall.converged, false);
  assert.deepEqual(wall.rounds.map((x) => x.pages), plain.rounds.slice(0, wall.rounds.length).map((x) => x.pages));
  assert.equal(m.throttleStep(0), 20);
  assert.equal(m.throttleStep(90), 99);
  assert.equal(m.throttleStep(99), 99);
});

test("calibration inverts QEMU's dirty-pages-rate and recovers the configured write rate", () => {
  // One sync per second: the inverse is -W ln(1 - D / W).
  const ticks = Array.from({ length: 31 }, (_, i) => i);
  for (const d of [1000, 3000, 6776, 8290]) {
    near(m.calibrateRate(d, ticks, "uniform"), -W * Math.log(1 - d / W), 1e-6, `D = ${d}`);
    near(m.rateForDirtied(d, 1, "uniform"), -W * Math.log(1 - d / W), 1e-12, `D = ${d}`);
  }
  near(m.rateForDirtied(m.dirtied(9000, 0.7, "hot"), 0.7, "hot"), 9000, 1e-6, "hot inverse");
  // Over the measured sync times the calibrated rate comes back within 8% of
  // what dirty.c was told to write (the hot run is left out: during its 0.1 s
  // re-syncs, pages still waiting to be sent are not counted as new).
  for (const name of ["r4000", "r8000", "r12000", "r12000ac"]) {
    const x = MEASURED[name];
    near(r.presetRate(name), x.rate, 0.08, name);
    assert.ok(r.presetRate(name) > -W * Math.log(1 - x.qemuDirtyRate / W), `${name}: above the 1 s inversion`);
  }
});

test("the simulation agrees with the measured runs on which ones converge (uniform, no auto-converge)", () => {
  for (const name of ["r4000", "r8000", "r12000"]) {
    const x = MEASURED[name];
    const sim = r.run(r.presetState(name));
    assert.equal(sim.converged, x.status === "completed", name);
    assert.equal(x.completedSeeds, sim.converged ? x.seeds : 0, name);
    if (x.status === "completed") assert.ok(sim.totalS < x.totalS, `${name}: the model's first pass skips the rest of guest RAM`);
  }
  for (const x of Object.values(MEASURED)) {
    assert.ok(x.traj.every(([t, rem]) => t > 0 && rem > 0 && rem <= W));
    assert.ok(x.syncTimes.every((t, i) => i === 0 || t >= x.syncTimes[i - 1]));
  }
});

test("the static figure draws one panel per setting with the simulated and measured results", () => {
  const html = r.render({});
  assert.equal(html, r.render({}));
  assert.match(html, /^<figure class="pcs"/);
  assert.doesNotMatch(html, /<(button|input|select)\b/);
  assert.ok(!/NaN|undefined|Infinity/.test(html));
  // One panel and one chart per setting, five of them over a measured run.
  assert.equal(r.PANELS.length, 6);
  assert.equal((html.match(/class="pcs-panel"/g) ?? []).length, 6);
  assert.equal((html.match(/<svg /g) ?? []).length, 6);
  assert.equal((html.match(/class="pcs-meas"/g) ?? []).length, 5);
  for (const name of r.PRESETS) {
    const dots = MEASURED[name].traj.filter(([t]) => t <= LIMIT_S).length;
    const panel = html.match(new RegExp(`data-panel="${name}"[\\s\\S]*?</svg>`))[0];
    assert.equal((panel.match(/<circle /g) ?? []).length, dots, name);
  }
  // The table rows carry the numbers the prose cites.
  const res = Object.fromEntries(r.PANELS.map((p) => [p.key, r.run(p.state)]));
  assert.equal(r.simText(res.r4000), "13.8 s, 5 rounds, 171 ms down");
  assert.match(r.simText(res.r8000), /^33\.0 s, 20 rounds/);
  assert.match(r.simText(res.r12000), /^no convergence in 150 s/);
  assert.match(r.simText(res.hot12000), /^12\.9 s/);
  assert.match(html, /17\.0 s, 9 syncs/);
  assert.match(html, /41\.\d s, 44 syncs/);
  // Auto-converge: the wall-clock writer reaches 99% and still does not converge; a CPU-bound writer converges.
  assert.equal(res.r12000ac.converged, false);
  assert.equal(res.r12000ac.maxThrottle, 99);
  assert.equal(res["r12000ac-cpu"].converged, true);
  const steps = r.throttleSteps(res["r12000ac-cpu"]).map((s) => s.pct);
  assert.deepEqual(steps, [20, 30, 40, 50, 60]);
  assert.match(html, /throttle steps to 99%/);
  const cap = r.render({ caption: "A <b> & c" });
  assert.match(cap, /<figcaption>A &lt;b&gt; &amp; c<\/figcaption>/);
  // The stepped line starts at W pages and the stop-and-copy ends on the bottom edge.
  const path = r.simPath(res.r4000);
  assert.match(path, /^M44\.0 10\.0H/);
  assert.match(path, /V170\.0$/);
});
