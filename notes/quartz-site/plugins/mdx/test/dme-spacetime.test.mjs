// Checks the mutual exclusion stepper against an independent reference: the
// Ricart-Agrawala and Lamport classes that ran as real processes over TCP in
// the note's experiments (mutual-exclusion-experiments/dme_bench.py), driven
// by a discrete-event loop with the same link delays (reference.py, which
// wrote dme-spacetime.fixture.json). Every message, timestamp, send and
// receive time and every critical-section interval must match, for the
// presets and for 60 random scenarios. Random runs also check the safety and
// liveness properties and the message counts the note states.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/dme-spacetime/model.ts");
const r = await load("components/dme-spacetime/render.ts");
const cases = JSON.parse(readFileSync(new URL("./dme-spacetime.fixture.json", import.meta.url)));

test("traces match the benchmarked Python implementation", () => {
  assert.ok(cases.length >= 120);
  for (const c of cases) {
    const states = m.runAll(m.build(c.algo, c.scenario));
    const last = states[states.length - 1];
    assert.equal(last.pending.length, 0, `${c.name} ${c.algo} did not finish`);
    assert.deepEqual(m.trace(last), c.trace, `${c.name} ${c.algo}`);
  }
});

test("presets in the model are the presets the reference replayed", () => {
  for (const c of cases.filter((x) => !x.name.startsWith("random"))) {
    assert.deepEqual(JSON.parse(JSON.stringify(m.PRESETS[c.name])), c.scenario);
  }
});

function mulberry(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("random runs: mutual exclusion, every request granted, message counts", () => {
  const rnd = mulberry(7);
  for (let i = 0; i < 300; i++) {
    const delay = [0, 1, 2].map((p) => [0, 1, 2].map((q) => (p === q ? 0 : 0.3 + rnd() * 4)));
    let s = m.build(i % 2 ? "lamport" : "ra", { delay, hold: 0.2 + rnd() * 3, requests: [] });
    // The reader's buttons: ask at random moments, including while others wait.
    for (let k = 0; k < 400 && (s.pending.length || k < 40); k++) {
      if (rnd() < 0.3) s = m.addRequest(s, Math.floor(rnd() * 3));
      s = m.next(s);
      assert.ok(m.exclusive(s), `overlap in run ${i}`);
    }
    assert.equal(s.pending.length, 0);
    const c = m.counts(s);
    assert.equal(c.entries, s.requests.length, "every request is granted");
    assert.equal(c.done, c.entries);
    const per = s.algo === "ra" ? 2 * (m.N - 1) : 3 * (m.N - 1);
    assert.equal(c.sent, per * c.entries, `${s.algo} sends ${per} messages per entry`);
  }
});

test("tie preset: P1 defers P2 and P2 enters one message delay after P1 leaves", () => {
  const states = m.runAll(m.build("ra", m.PRESETS.tie));
  const s = states[states.length - 1];
  const p1 = s.cs.find((c) => c.p === 0);
  const p2 = s.cs.find((c) => c.p === 1);
  assert.ok(p1.t1 <= p2.t0);
  assert.equal(Math.round((p2.t0 - p1.t1) * 10) / 10, m.DELAYS[0][1]);
  assert.ok(s.msgs.some((x) => x.from === 1 && x.to === 0 && x.kind === "req" && x.deferred));
});

test("render shows the finished build-time figure with controls disabled", () => {
  for (const algo of ["ra", "lamport"]) {
    for (const preset of ["tie", "queue", "lone", "bogus"]) {
      const html = r.render({ algo, preset });
      assert.match(html, /<figure class="ds"/);
      assert.match(html, /<svg class="ds-svg"/);
      assert.ok(!/<button(?![^>]*disabled)[^>]*>/.test(html), "every button disabled at build time");
    }
  }
  assert.match(r.render({ algo: "lamport" }), /acknowledgment/);
});
