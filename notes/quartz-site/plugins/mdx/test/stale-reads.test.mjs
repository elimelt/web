// Checks the stale-read figure's Monte Carlo model against three independent
// references: an exact closed form for exponential write delays, the Python
// simulator beside the note (dynamo-experiments/figure-reference.json, a
// separate implementation with its own random numbers), and the values
// Bailis et al. (VLDB 2012) publish for the same latency fits.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const m = await load("components/stale-reads/model.ts");
const r = await load("components/stale-reads/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const ref = JSON.parse(
  readFileSync(path.join(here, "../../../../content/systems/distributed-systems/case-studies/dynamo-experiments/figure-reference.json"), "utf8"),
);

const comb = (n, k) => {
  if (k < 0 || k > n) return 0;
  let c = 1;
  for (let i = 0; i < k; i++) c = (c * (n - i)) / (i + 1);
  return c;
};

// With W ~ Exp(lam) and A = R = S = 0, the write commits when the W-th replica
// has it; each of the other N - W has it t later with probability
// 1 - exp(-lam t), independently; the read quorum is a uniform R-subset.
function exactExp(N, R, W, lam, t) {
  const p = 1 - Math.exp(-lam * t);
  let sum = 0;
  for (let j = 0; j <= N - W; j++) sum += comb(N - W, j) * p ** j * (1 - p) ** (N - W - j) * (comb(N - W - j, R) / comb(N, R));
  return sum;
}

const zero = { wp: 1, xm: 0, alpha: 1, lam: 1 };
const EXP = { label: "test", w: { wp: 0, xm: 1, alpha: 1, lam: 0.1 }, a: zero, r: zero, s: zero, wan: false };

const within = (p, q, se, name) => assert.ok(Math.abs(p - q) <= 4.5 * se + 1e-9, `${name}: ${p} against ${q} (se ${se})`);

test("exponential writes: the model matches the closed form", () => {
  const times = [0, 2, 5, 10, 20, 40];
  for (const [N, R, W] of [
    [3, 1, 1],
    [3, 1, 2],
    [5, 2, 1],
    [5, 1, 3],
    [7, 2, 2],
  ]) {
    const res = m.simulate({ profile: EXP, N, R, W, f: 0, trials: 60000, seed: 11, times });
    times.forEach((t, k) => {
      const q = exactExp(N, R, W, 0.1, t);
      const p = res.stale[k] / res.ok[k];
      within(p, q, Math.sqrt((q * (1 - q)) / res.ok[k]), `N=${N} R=${R} W=${W} t=${t}`);
    });
  }
  // The N = 3, R = W = 1 case is (2/3) exp(-lam t).
  assert.ok(Math.abs(exactExp(3, 1, 1, 0.1, 7) - (2 / 3) * Math.exp(-0.7)) < 1e-12);
});

test("the model agrees with the independent Python simulator", () => {
  assert.equal(ref.outage_ms, m.OUTAGE_MS);
  assert.equal(ref.hint_delay_ms, m.HINT_MS);
  for (const [i, c] of ref.cases.entries()) {
    const res = m.simulate({ profile: m.PROFILES[c.profile], N: c.N, R: c.R, W: c.W, f: c.f, trials: 100000, seed: 100 + i, times: [c.t_ms] });
    const p = res.stale[0] / res.ok[0];
    const se = Math.sqrt((p * (1 - p)) / res.ok[0] + (c.p * (1 - c.p)) / c.trials);
    within(p, c.p, se, `${c.profile} N=${c.N} R=${c.R} W=${c.W} f=${c.f} t=${c.t_ms}`);
  }
});

test("immediate consistency matches the values Bailis et al. report for N = 3, R = W = 1", () => {
  // Section 5.5: 97.4% (LNKD-SSD), 43.9% (LNKD-DISK), 89.3% (YMMR), 33% (WAN).
  for (const [prof, published] of [
    ["LNKD-SSD", 0.974],
    ["LNKD-DISK", 0.439],
    ["YMMR", 0.893],
    ["WAN", 0.33],
  ]) {
    const res = m.simulate({ profile: m.PROFILES[prof], N: 3, R: 1, W: 1, f: 0, trials: 100000, seed: 5, times: [0] });
    const consistent = 1 - res.stale[0] / res.ok[0];
    assert.ok(Math.abs(consistent - published) < 0.01, `${prof}: ${consistent}`);
  }
});

test("without failures, R + W > N never reads stale, and staleness only falls with time", () => {
  for (const prof of m.PROFILE_KEYS) {
    for (const [N, R, W] of [
      [3, 2, 2],
      [3, 1, 3],
      [5, 3, 3],
      [5, 4, 2],
    ]) {
      const res = m.simulate({ profile: m.PROFILES[prof], N, R, W, f: 0, trials: 5000, seed: 3 });
      assert.ok(res.stale.every((s) => s === 0), `${prof} ${N}${R}${W}`);
    }
    const weak = m.simulate({ profile: m.PROFILES[prof], N: 3, R: 1, W: 1, f: 0, trials: 5000, seed: 3 });
    for (let k = 1; k < weak.times.length; k++) assert.ok(weak.stale[k] <= weak.stale[k - 1]);
  }
});

test("with failures, sloppy (3, 2, 2) can read stale, and writes always find W nodes", () => {
  const res = m.run({ profile: "LNKD-DISK", N: 3, R: 2, W: 2, f: 0.1 }, 20000, 9);
  assert.equal(res.writeFailed, 0);
  assert.ok(res.stale[res.times.length - 1] > 0);
});

test("render draws each preset as a finished static figure", () => {
  const profiles = r.render({ preset: "profiles" });
  assert.equal(profiles, r.render({}), "profiles is the default");
  assert.equal((profiles.match(/class="sr-panel"/g) ?? []).length, m.PROFILE_KEYS.length, "one panel per latency profile");
  assert.equal((profiles.match(/<svg /g) ?? []).length, m.PROFILE_KEYS.length);
  assert.equal((profiles.match(/<g class="sr-series /g) ?? []).length, m.PROFILE_KEYS.length * r.QUORUMS.length, "every quorum in every panel");
  const sloppy = r.render({ preset: "sloppy" });
  assert.equal((sloppy.match(/<svg /g) ?? []).length, 1);
  assert.equal((sloppy.match(/<g class="sr-series /g) ?? []).length, r.SLOPPY.length);
  for (const html of [profiles, sloppy]) {
    assert.doesNotMatch(html, /<(input|select|button|form)\b/, "no controls");
    assert.doesNotMatch(html, / id="/);
    assert.ok(!html.includes("NaN") && !html.includes("undefined"));
    // every series point stays inside its plot
    for (const pts of html.matchAll(/points="([^"]+)"/g)) {
      for (const p of pts[1].split(" ")) {
        const [x, y] = p.split(",").map(Number);
        assert.ok(x >= 0 && y >= 0 && Number.isFinite(x) && Number.isFinite(y));
      }
    }
  }
});

test("each profile panel reports the latencies of the runs it draws", () => {
  const html = r.profilePanel("LNKD-DISK");
  const w1 = m.run({ profile: "LNKD-DISK", N: 3, R: 1, W: 1, f: 0 }).writeP999;
  const w2 = m.run({ profile: "LNKD-DISK", N: 3, R: 1, W: 2, f: 0 }).writeP999;
  assert.match(html, new RegExp(`${w1.toFixed(1)} ms at W = 1, ${w2.toFixed(1)} ms at W = 2`));
  // PBS reports 10.99 ms and 20.97 ms for these fits; the simulation lands within 5%
  assert.ok(Math.abs(w1 - 10.99) / 10.99 < 0.05, `W = 1: ${w1}`);
  assert.ok(Math.abs(w2 - 20.97) / 20.97 < 0.05, `W = 2: ${w2}`);
  // (3, 2, 2) without failures sits on the floor at every time
  const floor = r.yOf(r.PANEL, 0).toFixed(1);
  const strict = html.match(/<g class="sr-series sr-c3">.*?<\/g>/)[0];
  for (const [, y] of strict.matchAll(/,([\d.]+)/g)) assert.equal(y, floor);
});

// Label layout at the font sizes style.scss sets, for desktop and inside
// fig-phone, where the chart is drawn at about half scale and the text is
// larger in viewBox units. Every label must stay inside the viewBox and keep
// 2 units clear of every other label.
function assertFits(svg, sizes, hidden, what) {
  const boxes = texts(svg, sizes, hidden);
  assert.ok(boxes.length > 0, `${what}: no labels found`);
  assert.deepEqual(overflow(boxes, viewBox(svg)), [], `${what}: label outside the viewBox`);
  assert.deepEqual(overlaps(boxes, 2), [], `${what}: labels collide`);
}

test("axis labels fit inside the charts on desktop and on phones", () => {
  const runs = r.SLOPPY.map((c) => ({ cls: c.cls, res: m.run(c.st, 2000, 1) }));
  const wide = r.chart(r.WIDE, runs, "x");
  assertFits(wide, { "sr-tick": 12, "sr-axis": 12.5 }, [], "sloppy desktop");
  assertFits(wide, { "sr-tick": 20, "sr-axis": 20 }, ["sr-minor", "sr-ylab"], "sloppy phone");
  assert.match(wide, /sr-minor[^>]*>100\u202fs</);
  // the panels are drawn at about their viewBox size at both widths
  const panel = r.chart(r.PANEL, runs.slice(0, 1), "x");
  assertFits(panel, { "sr-tick": 12 }, [], "panel");
});
