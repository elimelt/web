// Checks the kernel fusion figure against independent references: the
// per-operator FLOP and element tally written out by hand in
// kernel-fusion.gen.py, the same tally for the usual five-kernel fusion,
// property checks on random partitions (fusion never changes FLOPs and never
// increases bytes or the time bound), the intensity formulas of the
// performance-modeling note, and the build-time markup.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/kernel-fusion/model.ts");
const r = await load("components/kernel-fusion/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./kernel-fusion.fixture.json", import.meta.url), "utf8"));

const close = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);

test("each unfused operator's FLOPs and bytes match the Python tally", () => {
  for (const fx of fixture) {
    for (const machine of ["cpu", "h100"]) {
      const c = { phase: fx.phase, batch: fx.batch, len: fx.len, machine };
      const S = m.MACHINES[machine].bytes;
      const ev = m.evaluate(c, m.unfused());
      assert.equal(ev.kernels.length, fx.ops.length);
      fx.ops.forEach(([id, flops, elements], i) => {
        assert.equal(m.OPS[i].id, id);
        close(ev.kernels[i].flops, flops, `${id} flops ${JSON.stringify(c)}`);
        close(ev.kernels[i].bytes, elements * S, `${id} bytes ${JSON.stringify(c)}`);
      });
    }
  }
});

test("the five-kernel fusion matches the Python tally", () => {
  const fused = m.unfused();
  for (const i of [0, 1, 4, 6, 7, 9]) fused[i] = true; // norm1|qkv|rope, oproj|res1, norm2|gateup|silu, down|res2
  assert.deepEqual(m.kernelsOf(fused), [[0, 2], [3, 3], [4, 5], [6, 8], [9, 10]]);
  for (const fx of fixture) {
    const c = { phase: fx.phase, batch: fx.batch, len: fx.len, machine: "h100" };
    const ev = m.evaluate(c, fused);
    fx.common.forEach(([flops, elements], k) => {
      close(ev.kernels[k].flops, flops, `kernel ${k} flops`);
      close(ev.kernels[k].bytes, elements * 2, `kernel ${k} bytes`);
    });
  }
});

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("fusing a seam never changes FLOPs and never increases bytes or the bound", () => {
  const R = rng(5);
  for (let t = 0; t < 400; t++) {
    const c = {
      phase: R() < 0.5 ? "decode" : "prefill",
      batch: m.BATCHES[Math.floor(R() * m.BATCHES.length)],
      len: m.LENGTHS[Math.floor(R() * m.LENGTHS.length)],
      machine: R() < 0.5 ? "cpu" : "h100",
    };
    const fused = m.unfused().map(() => R() < 0.4);
    const seam = Math.floor(R() * fused.length);
    const split = [...fused];
    split[seam] = false;
    const joined = [...fused];
    joined[seam] = true;
    const a = m.evaluate(c, split);
    const b = m.evaluate(c, joined);
    close(a.flops, b.flops, "flops");
    assert.ok(b.bytes <= a.bytes, "bytes");
    assert.ok(b.time <= a.time * (1 + 1e-12), "time");
  }
});

test("unfused points sit at the note's intensities", () => {
  const S = 2;
  for (const T of [1, 16, 256, 4096]) {
    const c = { phase: "prefill", batch: 1, len: T, machine: "h100" };
    const qkv = m.kernel(c, 1, 1);
    // Every operand moved once: I = 2MKN / (S (MK + KN + MN)), with M = T, K = d, N = 3d.
    const d = 4096;
    close(qkv.intensity, (2 * T * d * 3 * d) / (S * (T * d + 3 * d * d + T * 3 * d)), `QKV at M = ${T}`);
    const o = m.kernel(c, 4, 4);
    close(o.intensity, (2 * T * d * d) / (S * (T * d + d * d + T * d)), `O projection at M = ${T}`);
  }
  // Decode attention approaches 2 R_GQA / S = 1 FLOP/byte for Llama 2 7B (R_GQA = 1) in BF16 as the context grows.
  const attn = m.kernel({ phase: "decode", batch: 16, len: 32768, machine: "h100" }, 3, 3);
  assert.ok(Math.abs(attn.intensity - 1) < 1e-3, `decode attention ${attn.intensity}`);
  // The CPU roofs are the measured ones the note quotes.
  close(m.MACHINES.cpu.peak, 888.48, "CPU peak");
  close(m.MACHINES.cpu.bw, 77.84, "CPU DRAM bandwidth");
  close(m.MACHINES.h100.peak / m.MACHINES.h100.bw, 295.2238805970149, "H100 ridge");
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="kernel-fusion" data-phase="prefill" data-batch="1" data-len="4096" data-machine="h100">/);
  const controls = html.match(/<(button|select)\b[^>]*>/g);
  assert.equal(controls.length, 2 + 3 + 11 + 10 + 3);
  for (const c of controls) assert.match(c, /\bdisabled\b/);
  assert.equal((html.match(/<svg/g) || []).length, 2);
  assert.match(html, /Layer bound <strong>2\.04 ms<\/strong> in 11 kernels/);
  const cpu = r.render({ machine: "cpu", phase: "decode", batch: 8, len: 1024 });
  assert.match(cpu, /kernel-fusion-sweep/);
  assert.match(cpu, /cached tokens/);
});
