// Checks the chunked-prefill figure's replay against chunk_cuts.py (beside the
// note), a separate Python event loop on sim.py's measured cost model, and
// with no cuts against sim.py's own "mixed" schedule.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/chunked-prefill/model.ts");
const { render } = await load("components/chunked-prefill/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./chunked-prefill.fixture.json", import.meta.url), "utf8"));
const cost = JSON.parse(
  readFileSync(new URL("../../../../content/systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving/cost_model.json", import.meta.url), "utf8"),
);
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} vs ${b}`);

test("the cost tables and requests are the note's", () => {
  assert.deepEqual(m.PREFILL_MS, Object.entries(cost.prefill_ms).map(([k, v]) => [Number(k), v]));
  assert.deepEqual(m.DECODE_MS, Object.entries(cost.decode_ms).map(([k, v]) => [Number(k), v]));
  assert.deepEqual(m.SLICE.map((r) => [r.arrival, r.prompt, r.output]), fixture.requests);
});

test("with no cuts the replay is sim.py's mixed schedule", () => {
  const r = m.simulate([]);
  fixture.mixed.first.forEach((f, i) => close(r.first[i], f, `first ${i}`));
  fixture.mixed.finish.forEach((f, i) => close(r.finish[i], f, `finish ${i}`));
  assert.equal(r.gaps.length, fixture.mixed.gaps);
  close(Math.max(...r.gaps.map((g) => g.gap)), fixture.mixed.max_gap, "max gap");
});

test("every cut configuration matches chunk_cuts.py", () => {
  for (const c of fixture.cases) {
    const r = m.simulate(c.cuts);
    const s = m.summarize(c.cuts, r);
    c.first.forEach((f, i) => close(r.first[i], f, `first ${i} cuts ${c.cuts}`));
    c.finish.forEach((f, i) => close(r.finish[i], f, `finish ${i}`));
    assert.equal(r.gaps.length, c.gaps);
    assert.equal(r.iterations.length, c.iterations);
    assert.equal(s.carrying, c.carrying);
    close(s.maxGap, c.max_gap, "max gap");
    close(s.maxGapAt, c.max_gap_at, "max gap time");
  }
});

test("chunks conserve the prompt's tokens and run one per iteration", () => {
  for (const c of fixture.cases) {
    const r = m.simulate(c.cuts);
    const total = r.iterations.reduce((a, it) => a + it.chunk, 0);
    assert.equal(total, m.SLICE[m.LONG].prompt);
    assert.deepEqual(r.iterations.filter((it) => it.chunk > 0).map((it) => it.chunk), m.chunks(c.cuts));
    const other = r.iterations.reduce((a, it) => a + it.other, 0);
    assert.equal(other, m.SLICE.reduce((a, q, i) => a + (i === m.LONG ? 0 : q.prompt), 0));
  }
});

test("an unchunked prefill alone costs the measured single-prefill time", () => {
  close(m.iterationTime(4096, 0), 456.7018584930338 / 1000, "4096 tokens");
  close(m.iterationTime(2048, 0), 200.4504704673309 / 1000, "2048 tokens");
  // The long request alone on an idle instance: TTFT is one interpolated prefill.
  const alone = m.simulate([], [{ arrival: 0, prompt: 4073, output: 3 }], 0);
  close(alone.first[0], m.interp(m.PREFILL_MS, 4073) / 1000, "alone");
});

test("render returns the finished figure with its controls disabled", () => {
  const html = render({});
  assert.match(html, /<figure class="chunked-prefill">/);
  assert.ok(!/<button(?![^>]*disabled)[^>]*>/.test(html));
  assert.ok(!/tabindex=/.test(html));
  assert.match(html, /500 ms/);
  assert.equal((html.match(/<svg/g) || []).length, 2);
});
