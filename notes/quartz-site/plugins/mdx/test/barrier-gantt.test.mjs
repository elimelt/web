// Checks the barrier figure's tick-by-tick model against sim.py (content/
// systems/scheduling/2-parallel-and-multiprocessor/multiprocessor-scheduling-
// experiments), a separate event-driven implementation of the same rules,
// through barrier-gantt.fixture.json; then checks invariants of every
// schedule (no CPU runs two things at once, work is conserved, no thread
// starts a superstep before its program's barrier releases) and closed forms
// for space sharing and the sleeping barrier.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/barrier-gantt/model.ts");
const r = await load("components/barrier-gantt/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./barrier-gantt.fixture.json", import.meta.url)));

const quanta = [];
for (let i = 0; i <= Math.round((m.Q_MAX - m.Q_MIN) / m.Q_STEP); i++) quanta.push(Number((m.Q_MIN + i * m.Q_STEP).toFixed(1)));

test("fixture covers every preset, policy and slider position", () => {
  let n = 0;
  for (const key of Object.keys(m.PRESETS)) n += m.PRESETS[key].policies.length * quanta.length;
  assert.equal(fixture.length, n);
});

test("matches the event-driven reference", () => {
  for (const c of fixture) {
    const res = m.run(c.preset, c.policy, c.q);
    const label = `${c.preset} ${c.policy} q=${c.q}`;
    assert.deepEqual(res.finish, c.finish, `${label} finish`);
    assert.equal(res.end, c.end, `${label} end`);
    assert.equal(res.work, c.work, `${label} work`);
    assert.equal(res.spin, c.spin, `${label} spin`);
    assert.equal(res.hog, c.hog, `${label} hog`);
    assert.equal(res.idle, c.idle, `${label} idle`);
  }
});

function check(key, policy, q) {
  const p = m.PRESETS[key];
  const res = m.run(key, policy, q);
  const label = `${key} ${policy} q=${q}`;
  // Segments on one CPU never overlap and lie inside [0, end].
  for (let c = 0; c < m.CPUS; c++) {
    const segs = res.segments.filter((s) => s.cpu === c).sort((a, b) => a.start - b.start);
    for (let i = 0; i < segs.length; i++) {
      assert.ok(segs[i].start < segs[i].end && segs[i].end <= res.end, `${label} segment bounds`);
      if (i) assert.ok(segs[i - 1].end <= segs[i].start, `${label} overlap on CPU ${c}`);
    }
  }
  // Ticks add up: every CPU tick is work, spin, hog or idle.
  assert.equal(res.work + res.spin + res.hog + res.idle, m.CPUS * res.end, `${label} accounting`);
  const drawn = (kind, prog) => res.segments.filter((s) => s.kind === kind && (prog === undefined || s.prog === prog)).reduce((a, s) => a + s.end - s.start, 0);
  assert.equal(drawn("spin"), res.spin, `${label} drawn spin`);
  assert.equal(drawn("run", -1), res.hog, `${label} drawn hog`);
  // Work is conserved: two threads' worth of supersteps per program.
  assert.equal(res.work, p.programs * 2 * m.STEPS * m.W, `${label} work`);
  // Each program's barrier releases STEPS times, at increasing times, the last at its finish,
  // and between consecutive releases it does at least one superstep of work per CPU it uses.
  res.releases.forEach((rel, g) => {
    assert.equal(rel.length, m.STEPS, `${label} releases`);
    assert.equal(rel[rel.length - 1], res.finish[g], `${label} finish is last release`);
    for (let k = 0; k < rel.length; k++) {
      const from = k ? rel[k - 1] : 0;
      const worked = res.segments.filter((s) => s.prog === g && s.kind === "run").reduce((a, s) => a + Math.max(0, Math.min(s.end, rel[k]) - Math.max(s.start, from)), 0);
      assert.equal(worked, 2 * m.W, `${label} program ${g} superstep ${k} work`);
    }
  });
  return res;
}

test("schedules are valid for every preset, policy and slice", () => {
  for (const key of Object.keys(m.PRESETS)) for (const pol of m.PRESETS[key].policies) for (const q of quanta) check(key, pol, q);
});

test("closed forms", () => {
  for (const q of quanta) {
    // Space sharing: one thread does both threads' work on its own CPU.
    assert.deepEqual(m.run("two", "space", q).finish, [2 * m.STEPS * m.W, 2 * m.STEPS * m.W]);
    assert.deepEqual(m.run("hog", "space", q).finish, [2 * m.STEPS * m.W]);
    // Two programs with sleeping barriers keep both CPUs busy: total work over two CPUs.
    const b = m.run("two", "block", q);
    assert.equal(b.idle, 0);
    assert.deepEqual(b.finish, [2 * m.STEPS * m.W, 2 * m.STEPS * m.W]);
    // Beside the CPU-bound thread, A never beats half speed on CPU 1.
    assert.ok(m.run("hog", "block", q).finish[0] >= 2 * m.STEPS * m.W - m.W);
  }
  // Spinning wastes nothing when the slice is a whole number of supersteps and the CPUs stay in phase.
  assert.equal(m.run("two", "spin", 1).spin, 0);
  assert.ok(m.run("two", "spin", 3).spin > 0);
});

test("render: build-time markup, controls disabled, numbers agree", () => {
  const html = r.render({ preset: "two", policy: "spin" });
  assert.match(html, /<figure class="mpsch"/);
  assert.ok(!/<(button|input)(?![^>]*disabled)[^>]*>/.test(html), "every control rendered disabled");
  const res = m.run("two", "spin", m.Q_DEFAULT);
  assert.ok(html.includes(`A finishes at <b>${r.fms(res.finish[0])} ms</b>`));
  assert.ok(html.includes(`aria-valuetext="2.1 ms"`));
  // Unknown props fall back to defaults.
  assert.match(r.render({ preset: "nope", policy: "gang", q: "x" }), /data-preset="hog" data-policy="block"/);
  // Gang is offered only where it is simulated.
  assert.ok(!r.render({ preset: "hog" }).includes('value="gang"'));
});

test("measured lines exist only for offered, measurable policies", () => {
  for (const [key, byPolicy] of Object.entries(m.MEASURED)) {
    assert.ok(key in m.PRESETS, key);
    for (const pol of Object.keys(byPolicy)) assert.ok(m.PRESETS[key].policies.includes(pol) && pol !== "gang", `${key} ${pol}`);
  }
  for (const key of Object.keys(m.PRESETS))
    for (const pol of m.PRESETS[key].policies) {
      const html = r.stats(key, m.run(key, pol, m.Q_DEFAULT));
      assert.ok(html.includes(pol === "gang" ? "Not measured" : "Measured on Linux 6.18"), `${key} ${pol}`);
    }
});

test("the slice slider is switched off under space sharing, where the slice changes nothing", () => {
  for (const key of Object.keys(m.PRESETS)) {
    if (!m.PRESETS[key].policies.includes("space")) continue;
    const shown = (q) => JSON.stringify({ ...m.run(key, "space", q), q: undefined });
    const base = shown(m.Q_MIN);
    for (let q = m.Q_MIN; q <= m.Q_MAX + 1e-9; q += m.Q_STEP) assert.equal(shown(q), base, `${key} q=${q}`);
  }
  assert.equal(r.sliceUsed("space"), false);
  assert.equal(r.qOut("space", 2.1), "not used");
  assert.equal(r.qOut("spin", 2.1), "2.1 ms");
  assert.match(r.render({ preset: "two", policy: "space" }), /<output name="q">not used<\/output>/);
});

test("measured ratios follow from the printed medians", () => {
  for (const line of Object.values(m.MEASURED.hog)) {
    const hit = line.match(/([\d.]+) s, ([\d.]+)× the ([\d.]+) s alone/);
    if (!hit) continue;
    assert.equal((Number(hit[1]) / Number(hit[3])).toFixed(2), hit[2], line);
  }
});
