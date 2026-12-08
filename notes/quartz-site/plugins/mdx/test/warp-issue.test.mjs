// Checks the warp-issue figure's model against an independent Python
// implementation of the same rules (content/ml/gpu-programming/
// gpu-basics-experiments/sim.py, which wrote warp-issue.fixture.json), against
// single-warp periods derived by hand from the SASS, and against Little's law
// in closed form: utilisation never exceeds min(1, W n / T1, n beta / D), and a
// greedy-then-oldest scheduler comes close to it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(path.join(here, "warp-issue.fixture.json"), "utf8"));
const programs = JSON.parse(
  readFileSync(path.join(here, "../../../../content/ml/gpu-programming/gpu-basics-experiments/programs.json"), "utf8"),
);
const m = await load("components/warp-issue/model.ts");
const r = await load("components/warp-issue/render.ts");

test("the bundled programs are the ones parsed from the SASS", () => {
  for (const k of ["add", "add_v4", "poly"]) assert.deepEqual(m.PROGRAMS[k], programs[k], k);
  assert.equal(m.PROGRAMS.add.length, 10);
  assert.equal(m.PROGRAMS.add_v4.length, 13);
  assert.equal(m.PROGRAMS.poly.length, 135);
  assert.equal(m.PROGRAMS.poly.filter((i) => i.sass.startsWith("FFMA")).length, 128);
});

test("matches the Python reference cycle for cycle", () => {
  assert.equal(fixture.length, 42);
  for (const f of fixture) {
    const run = m.simulate(f.kernel, f.W, f.L, f.policy, { warm: 3000, measure: 6000 });
    const where = `${f.kernel} ${f.policy} W=${f.W} L=${f.L}`;
    assert.equal(run.issued, f.issued, where);
    assert.equal(run.emptyMem, f.emptyMem, where);
    assert.equal(run.emptyAlu, f.emptyAlu, where);
    assert.ok(Math.abs(run.busy - f.busy) < 1e-5, `${where}: busy ${run.busy} vs ${f.busy}`);
    // every cycle of the window either issues or is counted as empty
    assert.equal(run.issued + run.emptyMem + run.emptyAlu, 6000, where);
  }
});

test("single-warp periods equal the hand-derived critical paths", () => {
  // add: loads issue at +4 and +5, FADD at L+5, STG at L+9, BRA at L+10.
  // add_v4: last FADD at L+8, STG waits for IMAD.WIDE R6 (L+9) until L+13,
  //   ISETP at L+14, BRA at L+18.
  // poly: first FFMA at L+4, then 127 more 4 cycles apart from L+8 on, with the
  //   third at L+12 (ISETP takes L+10); STG at L+516, BRA at L+517.
  const hand = { add: (L) => L + 11, add_v4: (L) => L + 19, poly: (L) => L + 518 };
  for (const L of [500, 656, 800, 1000]) {
    for (const k of ["add", "add_v4", "poly"]) assert.equal(m.period(k, L), hand[k](L), `${k} L=${L}`);
  }
  // at short latency one warp's own transfers set the period: 1536 B at beta B/cycle
  assert.ok(m.period("add_v4", 0) >= 1536 / m.BETA);
});

test("utilisation never exceeds Little's-law bound", () => {
  for (const k of ["add", "add_v4", "poly"]) {
    for (const L of [0, 200, 656, 1000]) {
      const b = m.bound(k, L);
      for (const policy of ["gto", "lrr"]) {
        const u = m.curve(k, L, policy);
        u.forEach((v, i) => assert.ok(v <= b.at(i + 1) + 0.012, `${k} ${policy} L=${L} W=${i + 1}: ${v} > ${b.at(i + 1)}`));
      }
    }
  }
});

test("greedy-then-oldest comes within 6 points of the bound; round robin convoys", () => {
  for (const k of ["add", "add_v4", "poly"]) {
    const b = m.bound(k, 656);
    m.curve(k, 656, "gto").forEach((v, i) => assert.ok(v >= b.at(i + 1) - 0.06, `${k} W=${i + 1}: ${v} vs ${b.at(i + 1)}`));
  }
  const lrr = m.curve("poly", 656, "lrr");
  const gto = m.curve("poly", 656, "gto");
  assert.ok(gto[8] - lrr[8] > 0.25, `W=9: gto ${gto[8]}, lrr ${lrr[8]}`);
});

test("Little's law: warps needed scale with latency", () => {
  const b = m.bound("poly", 656);
  assert.equal(b.T1, 1174);
  assert.ok(Math.abs(b.wIssue - 1174 / 135) < 1e-12);
  assert.ok(Math.abs(b.wBw - (m.BETA * 1174) / 256) < 1e-12);
  assert.ok(m.bound("poly", 984).wIssue > b.wIssue);
  // the vector add's ceiling is the byte pipe: 10 instructions per 384 bytes
  assert.ok(Math.abs(m.bound("add", 656).bwCap - (10 * m.BETA) / 384) < 1e-12);
});

test("timeline states are consistent with the counts", () => {
  const W = 6;
  const len = 400;
  const run = m.simulate("poly", W, 656, "gto", { trace: { from: m.WARM, len } });
  let issuesInTrace = 0;
  for (let t = 0; t < len; t++) {
    let issuing = 0;
    for (let w = 0; w < W; w++) {
      const s = run.trace[w * len + t];
      assert.ok(s >= 1 && s <= 5);
      if (s === 1 || s === 2) issuing++;
    }
    assert.ok(issuing <= 1, `two warps issued in cycle ${t}`);
    issuesInTrace += issuing;
  }
  const full = m.simulate("poly", W, 656, "gto", { measure: len });
  assert.equal(issuesInTrace, full.issued);
});

test("render: build-time markup is finished and disabled", () => {
  for (const preset of ["poly", "add", "convoy", undefined]) {
    const html = r.render({ preset });
    assert.match(html, /<figure class="wis"/);
    assert.ok(!/<input(?![^>]*disabled)[^>]*>/.test(html), "inputs rendered disabled");
    assert.ok(!/<button(?![^>]*disabled)[^>]*>/.test(html), "buttons rendered disabled");
    assert.match(html, /simulation/i);
    assert.ok(!html.includes("NaN") && !html.includes("undefined"));
  }
  assert.match(r.render({ preset: "convoy" }), /aria-pressed="true"[^>]*>Round robin/);
});
