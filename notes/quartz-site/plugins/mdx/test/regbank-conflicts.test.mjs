// Checks the operand collector model against the recorded RTL simulation
// (gpu-architecture-rtl/results/regfile.txt: read-cycle histograms of
// banked_regfile.sv over all 512 source triples for each configuration),
// against the closed form the testbench uses, and against a brute-force
// search over read orders; then checks the build-time markup.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/regbank-conflicts/model.ts");
const r = await load("components/regbank-conflicts/render.ts");
const recorded = readFileSync(new URL("../../../../content/hardware/gpu-architecture-rtl/results/regfile.txt", import.meta.url), "utf8");

const triples = [];
for (let t = 0; t < 512; t++) triples.push([t % 8, Math.floor(t / 8) % 8, Math.floor(t / 64)]);

test("read-cycle histograms reproduce the RTL simulation for every configuration", () => {
  const lines = recorded.trim().split("\n").filter((l) => l.startsWith("RF_RESULT"));
  assert.equal(lines.length, 4);
  for (const line of lines) {
    const f = Object.fromEntries(line.split(" ").slice(1).map((kv) => [kv.split("=")[0], Number(kv.split("=")[1])]));
    const cfg = { banks: f.banks, ports: f.ports };
    const hist = [0, 0, 0, 0];
    for (const src of triples) hist[m.collect(src, cfg).length]++;
    assert.deepEqual(hist.slice(1), [f.read_cycles_1, f.read_cycles_2, f.read_cycles_3], line);
  }
});

test("the cycle count equals the closed form for registers up to R15 on every configuration", () => {
  for (const cfg of m.CONFIGS)
    for (let a = 0; a < 16; a++) for (let b = 0; b < 16; b++) for (let c = 0; c < 16; c++) assert.equal(m.collect([a, b, c], cfg).length, m.closedForm([a, b, c], cfg));
});

test("each cycle respects the ports per bank, reads every source once, and is optimal by brute force", () => {
  const rng = (() => { let x = 7; return () => ((x = (x * 1103515245 + 12345) >>> 0) / 2 ** 32); })();
  // fewest cycles over every assignment of the distinct registers to cycles
  const best = (src, cfg) => {
    const regs = [...new Set(src)];
    for (let n = 1; n <= 3; n++) {
      const total = n ** regs.length;
      for (let k = 0; k < total; k++) {
        const load = new Map();
        let x = k, ok = true;
        for (const reg of regs) { const key = `${x % n}:${reg % cfg.banks}`; load.set(key, (load.get(key) ?? 0) + 1); if (load.get(key) > cfg.ports) ok = false; x = Math.floor(x / n); }
        if (ok) return n;
      }
    }
    return 3;
  };
  for (let i = 0; i < 2000; i++) {
    const cfg = m.CONFIGS[i % 4];
    const src = [0, 1, 2].map(() => Math.floor(rng() * 16));
    const cycles = m.collect(src, cfg);
    assert.equal(cycles.length, best(src, cfg));
    const seen = cycles.flat().map((x) => x.operand).sort();
    assert.deepEqual(seen, [0, 1, 2]);
    for (const reads of cycles) {
      for (let b = 0; b < cfg.banks; b++) assert.ok(new Set(reads.filter((x) => x.bank === b).map((x) => x.reg)).size <= cfg.ports);
    }
  }
});

test("the default stream shows the conflict the note describes, and back-to-back scheduling", () => {
  const volta = { banks: 2, ports: 2 };
  assert.equal(m.collect([1, 3, 5], volta).length, 2);
  assert.equal(m.collect([1, 2, 3], volta).length, 1);
  assert.equal(m.collect([1, 3, 5], { banks: 4, ports: 1 }).length, 2);
  const s = m.schedule(m.DEFAULT_STREAM, volta);
  assert.deepEqual(s.length, [2, 1, 1, 1]);
  assert.deepEqual(s.start, [0, 2, 3, 4]);
  assert.equal(s.stalls, 1);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="rbc"/);
  const controls = html.match(/<(input|select)[^>]*>/g);
  assert.equal(controls.length, 13);
  for (const c of controls) assert.match(c, /disabled/);
  assert.match(html, /5 read cycles/);
  assert.match(r.render({ config: "1x1" }), /<option value="1x1" selected>/);
});
