// Checks the LLM batch timeline's simulator against an independent
// implementation: sim.py beside the note
// (content/systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving/),
// whose schedules for real Azure trace prefixes under every policy are saved in
// llm-batch-timeline.fixture.json by fixture.py. Also checks the cost model
// against the profiled medians, and invariants of every schedule.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/llm-batch-timeline/model.ts");
const r = await load("components/llm-batch-timeline/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const ref = JSON.parse(readFileSync(path.join(here, "llm-batch-timeline.fixture.json"), "utf8"));

const near = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${msg}: ${a} vs ${b}`);

test("the cost tables are the medians measure.py computed from Splitwise's data", () => {
  assert.deepEqual(Object.fromEntries(m.PREFILL_MS.map(([k, v]) => [String(k), v])), ref.cost_model.prefill_ms);
  assert.deepEqual(Object.fromEntries(m.DECODE_MS.map(([k, v]) => [String(k), v])), ref.cost_model.decode_ms);
});

test("interpolation passes through the table and extrapolates the end segments", () => {
  for (const [x, y] of m.PREFILL_MS) near(m.interp(m.PREFILL_MS, x), y, `prefill ${x}`);
  near(m.interp(m.DECODE_MS, 48), (36.88472518138221 + 52.35591869045958) / 2, "midpoint");
  const [a, b] = m.DECODE_MS.slice(-2);
  near(m.interp(m.DECODE_MS, 128), b[1] + ((b[1] - a[1]) * (128 - b[0])) / (b[0] - a[0]), "extrapolation");
  near(m.iterationTime(512, 10), (1.1 * m.interp(m.PREFILL_MS, 522)) / 1000, "mixed");
  near(m.iterationTime(0, 64), 52.35591869045958 / 1000, "decode");
});

for (const c of ref.cases) {
  test(`every policy reproduces sim.py on ${c.name}`, () => {
    const reqs = c.requests.map(([arrival, prompt, output]) => ({ arrival, prompt, output }));
    for (const [key, want] of Object.entries(c.results)) {
      const [policy, chunk] = key.split("-");
      const got = m.simulate(reqs, policy, { maxSeqs: c.max_seqs, chunk: chunk ? Number(chunk) : 512, keys: policy === "sjf" && c.keys ? c.keys : undefined });
      assert.equal(got.gaps.length, want.gaps, `${key} gap count`);
      near(Math.max(...got.gaps), want.max_gap, `${key} longest gap`);
      near(got.iterations.reduce((s, it) => s + it.end - it.start, 0), want.busy, `${key} busy time`);
      got.first.forEach((f, i) => near(f, want.first[i], `${key} first token of ${i}`));
      got.finish.forEach((f, i) => near(f, want.finish[i], `${key} finish of ${i}`));
    }
  });
}

test("schedules are well formed: iterations do not overlap, slots and budgets hold", () => {
  const reqs = ref.cases[0].requests.map(([arrival, prompt, output]) => ({ arrival, prompt, output }));
  for (const policy of m.POLICIES)
    for (const maxSeqs of [4, 64]) {
      const res = m.simulate(reqs, policy, { maxSeqs, chunk: 512 });
      const prefilled = reqs.map(() => 0);
      const decoded = reqs.map(() => 0);
      let prev = -Infinity;
      for (const it of res.iterations) {
        assert.ok(it.start >= prev - 1e-12, `${policy}: iterations overlap`);
        prev = it.end;
        const ids = new Set([...it.prefill.map(([i]) => i), ...it.decode]);
        assert.ok(ids.size <= maxSeqs, `${policy}: ${ids.size} requests in a batch of ${maxSeqs}`);
        for (const [i, c] of it.prefill) {
          assert.ok(it.start >= reqs[i].arrival - 1e-12, `${policy}: prefill before arrival`);
          prefilled[i] += c;
        }
        for (const i of it.decode) {
          assert.equal(prefilled[i], reqs[i].prompt, `${policy}: decode before prefill finished`);
          decoded[i] += 1;
        }
        if (policy === "chunked") assert.ok(it.prefill.reduce((s, [, c]) => s + c, 0) + it.decode.length <= 512);
      }
      reqs.forEach((q, i) => {
        assert.equal(prefilled[i], q.prompt, `${policy}: request ${i} prompt`);
        assert.equal(decoded[i], Math.max(q.output, 1) - 1, `${policy}: request ${i} decodes`);
        assert.ok(res.finish[i] >= res.first[i]);
      });
    }
});

test("the static figure stacks one timeline per policy and shows the effects the note describes", () => {
  for (const preset of ["static", "chunked", "sjf"]) {
    const html = r.render({ preset });
    const s = r.stateFrom({ preset });
    assert.match(html, /figure class="lbt"/);
    assert.equal((html.match(/class="lbt-policy"/g) || []).length, s.policies.length);
    assert.equal((html.match(/class="lbt-row"/g) || []).length, m.SLICE.length * s.policies.length);
    assert.equal((html.match(/<tr><th scope="row">/g) || []).length, s.policies.length);
    assert.ok(!/<(button|input|select)\b/.test(html), `${preset}: a static figure has no controls`);
    assert.ok(!/NaN|undefined/.test(html), `${preset} renders a missing value`);
    for (const p of s.policies) {
      // the GPU row's blocks cover every iteration exactly once, in order
      const res = r.run(s, p);
      const blocks = r.gpuBlocks(res);
      assert.equal(blocks.reduce((a, b) => a + b.count, 0), res.iterations.length);
      assert.equal(blocks[0].start, res.iterations[0].start);
      assert.equal(blocks.at(-1).end, res.iterations.at(-1).end);
      for (let i = 1; i < blocks.length; i++) assert.ok(blocks[i].start >= blocks[i - 1].end - 1e-12);
      // an iteration as long as the stall the note discusses is never merged away
      for (const it of res.iterations) if (it.end - it.start >= r.SHORT) assert.ok(blocks.some((b) => b.start === it.start && b.end === it.end && b.count === 1));
    }
  }
  const s = r.stateFrom({ preset: "chunked" });
  const st = r.stats(r.run(s, "chunked"));
  const sf = r.stats(r.run(s, "fcfs"));
  assert.ok(st.stall < sf.stall, "chunked prefill shortens the longest stall on the figure's slice");
  assert.equal(Math.round(sf.stall * 1000), 584);
  assert.equal(Math.round(st.stall * 1000), 66);
  assert.match(r.render({ preset: "chunked" }), /longest stall 584 ms/);
  const j = r.stateFrom({ preset: "sjf" });
  assert.ok(r.stats(r.run(j, "sjf")).meanTtft < r.stats(r.run(j, "fcfs")).meanTtft, "SJF lowers mean TTFT with four slots");
});
