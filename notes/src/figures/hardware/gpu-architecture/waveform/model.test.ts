import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { WARPS, held, latency, simulate, spacing } from "./model.ts";

const rtl = new URL("../../../../../content/hardware/gpu-architecture-rtl/", import.meta.url);
const file = (name: string) => readFileSync(new URL(name, rtl), "utf8");
const runs = file("results/waveform.txt").trim().split("# ").slice(1).map((r) => r.trim().split("\n"));

test("every cell of all 40 states is what the simulated Verilog did", () => {
  assert.equal(runs.length, 8 * WARPS.length);
  for (const [head, ...lines] of runs) {
    const [b, warps] = head.match(/\d+/g)!.map(Number);
    const trace = lines.slice(0, 40);
    const mine = simulate(b, warps, 40).map((c, t) =>
      [t, c.issue, c.latch, ...c.ports.map((p) => p && `${p.warp}:${p.reg}`), c.operands, ...c.exec].map((x) => x ?? ".").join(" "),
    );
    assert.deepEqual(mine, trace, head);
  }
});

// Total cycles of N instructions in each of W warps.
const total = (N: number, W: number, L: number, h: number) => (N - 1) * Math.max(L, h * W) + h * (W - 1) + L + 1;

test("the formula gives every recorded cycle count", () => {
  for (const [head, ...lines] of runs) {
    const [b, warps] = head.match(/\d+/g)!.map(Number);
    const r = lines.at(-1)!;
    assert.match(r, /wrong_registers=0$/);
    assert.equal(Number(r.match(/cycles=(\d+)/)![1]), total(256, warps, latency(b), held(b)), head);
    assert.equal(spacing(b, warps), Math.max(latency(b), held(b) * warps) / warps);
  }
});

test("and all 96 chain runs of the older sweep, on four register files and two depths", () => {
  let n = 0;
  for (const line of file("results/sweep.txt").trim().split("\n")) {
    const f = Object.fromEntries([...line.matchAll(/(\w+)=(\S+)/g)].map((m) => [m[1], m[2]]));
    if (Number(f.pattern) > 1) continue;
    const W = Number(f.warps);
    const h = Number(f.read_cycles) / Number(f.instr);
    assert.equal(Number(f.cycles), total(256, W, Number(f.depth) + 3 + h, h), line);
    n++;
  }
  assert.equal(n, 96);
});

test("a printed excerpt is the simulated source", () => {
  const flat = (s: string) => s.replace(/\/\/.*$/gm, "").replace(/\s+/g, " ").trim();
  for (const [part, from] of [["excerpts/ready.sv", "rtl/toy_partition.sv"], ["excerpts/hold.sv", "rtl/banked_regfile.sv"]]) {
    for (const statement of flat(file(part)).split(/(?<=;) /)) assert.ok(flat(file(from)).includes(statement), statement);
  }
});
