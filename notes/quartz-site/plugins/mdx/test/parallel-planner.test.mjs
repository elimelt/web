// Checks the parallelism planner figure's model against planner.py, a
// separate Python implementation (fixtures written by
// content/ml/training-systems/distributed/composing-parallelism/make_fixtures.py
// on a seeded grid of configurations plus the published ones), and against
// closed forms derived by hand: ZeRO byte counts, the Megatron TP volume, the
// pipeline bubble, DeepSeek-V3's and Llama 3 405B's parameter counts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = JSON.parse(
  readFileSync(path.join(here, "../../../../content/ml/training-systems/distributed/composing-parallelism/planner-fixtures.json"), "utf8"),
);
const model = await load("components/parallel-planner/model.ts");
const view = await load("components/parallel-planner/render.ts");

// The fixtures keep six significant digits.
const close = (got, want, tag) => {
  if (want === null || want === undefined) return assert.equal(got ?? null, want ?? null, tag);
  const tol = 5e-6 * Math.max(Math.abs(want), 1e-30) + 1e-12;
  assert.ok(Math.abs(got - want) <= tol, `${tag}: got ${got}, want ${want}`);
};

test("every output matches planner.py on the fixture grid", () => {
  assert.ok(fixtures.length >= 90);
  let valid = 0;
  for (const f of fixtures) {
    const r = model.plan(f.cfg);
    const w = f.out;
    const tag = f.name;
    assert.equal(r.ok, w.ok, `${tag} ok`);
    assert.equal(r.errors.length, w.n_errors, `${tag} errors`);
    assert.equal(r.dp, w.dp, `${tag} dp`);
    assert.equal(r.microbatches, w.microbatches, `${tag} microbatches`);
    assert.equal(r.memory_stage, w.memory_stage, `${tag} memory stage`);
    assert.equal(r.oom, w.oom, `${tag} oom`);
    for (const k of ["weights", "grads", "optimizer", "activations", "total"]) close(r.memory[k], w.memory[k], `${tag} memory.${k}`);
    assert.deepEqual(Object.keys(r.comm).sort(), Object.keys(w.comm).sort(), `${tag} comm axes`);
    for (const [ax, e] of Object.entries(w.comm)) {
      assert.equal(r.comm[ax].link, e.link, `${tag} ${ax} link`);
      for (const k of ["bytes", "time", "exposed"]) close(r.comm[ax][k], e[k], `${tag} ${ax}.${k}`);
    }
    for (const k of Object.keys(w.time)) close(r.time[k], w.time[k], `${tag} time.${k}`);
    close(r.mfu, w.mfu, `${tag} mfu`);
    close(r.hfu, w.hfu, `${tag} hfu`);
    close(r.tokens_per_s, w.tokens_per_s, `${tag} tokens/s`);
    close(r.ep_comm_to_compute, w.ep_comm_to_compute, `${tag} ep ratio`);
    if (r.ok) valid += 1;
  }
  assert.ok(valid >= 60);
});

test("parameter counts match the published model sizes", () => {
  // Llama 3 405B: 126 layers of attention (h(q + k + v) + o h) and SwiGLU (3 h f), two norms, untied embedding and head.
  const h = 16384, f = 53248, L = 126, V = 128000;
  const attn = h * (h + 1024 + 1024) + h * h;
  assert.equal(model.totalParams(model.MODELS["llama3-405b"]), L * (attn + 3 * h * f + 2 * h) + 2 * V * h + h);
  assert.ok(Math.abs(model.totalParams(model.MODELS["llama3-405b"]) / 1e9 - 405.8) < 0.1);
  // DeepSeek-V3: 671B total (Section 4.2); the closed form below is 671.03B.
  assert.ok(Math.abs(model.totalParams(model.MODELS["deepseek-v3"]) / 1e9 - 671.0) < 0.1);
});

test("ZeRO stages give the closed-form bytes per parameter", () => {
  // Llama 3 8B on 64 GPUs, DP only: weights 2P, grads 2P or 2P/64, optimizer 12P or 12P/64.
  const P = model.totalParams(model.MODELS["llama3-8b"]);
  const base = { model: "llama3-8b", world: 64, global_batch: 64, seq: 4096 };
  const z = (zero) => model.plan({ ...base, zero }).memory;
  close(z(0).weights + z(0).grads + z(0).optimizer, 16 * P, "zero 0");
  close(z(1).weights + z(1).grads + z(1).optimizer, 4 * P + (12 * P) / 64, "zero 1");
  close(z(2).weights + z(2).grads + z(2).optimizer, 2 * P + (14 * P) / 64, "zero 2");
  // ZeRO-3 also holds two layers of unsharded weights (current and prefetched).
  const layer = model.derived(model.MODELS["llama3-8b"]).dense_layer;
  close(z(3).weights + z(3).grads + z(3).optimizer, (16 * P) / 64 + 2 * (P / 32) * 2 * (63 / 64), "zero 3");
  assert.ok(layer > 0);
});

test("TP volume, CP volume, PP sends and the bubble follow their closed forms", () => {
  // TP = 8 on Llama 3 70B, 1 stage: (8 L + 4) AllGather-sized ops per microbatch, each (t - 1)/t x s h bytes.
  const r = model.plan({ model: "llama3-70b", world: 64, tp: 8, seq: 4096, global_batch: 16 });
  const m = r.microbatches;
  close(r.comm.tp.bytes, m * (8 * 80 + 4) * (7 / 8) * 4096 * 8192 * 2, "tp bytes");
  assert.equal(r.comm.tp.link, "nvlink");
  // CP = 4 with TP = 2 on 8B: 2 KV AllGathers per layer per microbatch of (c - 1) s/c (k + v)/t bytes.
  const c = model.plan({ model: "llama3-8b", world: 64, tp: 2, cp: 4, seq: 32768, global_batch: 8 });
  close(c.comm.cp.bytes, c.microbatches * 2 * 32 * 3 * (32768 / 4) * (1024 + 1024) / 2 * 2, "cp bytes");
  // Bubble (p - 1)/(v m) for interleaved 1F1B.
  const p = model.plan({ model: "llama3-70b", world: 256, tp: 8, pp: 8, schedule: "interleaved", v: 2, global_batch: 64, seq: 4096 });
  close(p.time.bubble_frac, 7 / (2 * p.microbatches), "bubble");
  // An inner stage sends 2 m v activations of s h/t bytes.
  close(p.comm.pp.bytes, 2 * p.microbatches * 2 * (4096 * 8192 * 2) / 8, "pp bytes");
  // 1F1B: stage i holds min(p - i, m) microbatches; interleaving multiplies by 1 + (p - 1)/(p v).
  const q = model.plan({ model: "llama3-70b", world: 256, tp: 8, pp: 8, global_batch: 64, seq: 4096 });
  assert.deepEqual(q.memory_stages.map((s) => s.inflight), [8, 7, 6, 5, 4, 3, 2, 1]);
  close(p.memory_stages[0].inflight, 8 * (1 + 7 / 16), "interleaved inflight");
});

test("node-limited routing halves DeepSeek-V3's network all-to-all bytes", () => {
  const cfg = model.PUBLISHED["deepseek-v3"].cfg;
  const r = model.plan(cfg);
  const free = model.plan({ ...cfg, model: { ...model.MODELS["deepseek-v3"], moe: { ...model.MODELS["deepseek-v3"].moe, node_limit: 0 } } });
  // 8 nodes: 4 x 7/8 network copies per token with the limit, 8 x 7/8 without.
  close(free.comm.ep.network_bytes / r.comm.ep.network_bytes, 2, "ratio");
});

test("the rendered figure is finished, disabled and labeled as a model", () => {
  const html = view.render({});
  assert.match(html, /figure class="pp"/);
  assert.ok(!/<input(?![^>]*disabled)[^>]*>/.test(html), "every input is disabled");
  assert.ok(!/<select(?![^>]*disabled)[^>]*>/.test(html), "every select is disabled");
  assert.ok(!/<button(?![^>]*disabled)[^>]*>/.test(html), "every button is disabled");
  assert.match(html, /model/i);
  assert.ok(!html.includes("NaN") && !html.includes("undefined"));
  for (const k of Object.keys(model.PUBLISHED)) {
    const h = view.render({ preset: k });
    assert.ok(!h.includes("NaN") && !h.includes("undefined"), k);
  }
});
