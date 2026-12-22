// Checks the hazard diagram's closed-form schedule against an independent
// cycle-by-cycle pipeline simulation (hazard-diagram.fixture.json, written by
// notes/content/hardware/computer-architecture/pipelining-hazards-branch-prediction-hazard-diagram/pipeline_reference.py)
// on 400 random listings under all four forwarding settings, against the
// stall counts of Patterson and Hennessy's chapter 4 examples, and checks that
// turning a forwarding path off never shortens a schedule.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/hazard-diagram/model.ts");
const r = await load("components/hazard-diagram/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./hazard-diagram.fixture.json", import.meta.url)));

const SETTINGS = { "11": { exmem: true, memwb: true }, "10": { exmem: true, memwb: false }, "01": { exmem: false, memwb: true }, "00": { exmem: false, memwb: false } };

test("EX cycles and totals match the cycle-by-cycle reference", () => {
  assert.equal(fixture.cases.length, 400);
  let stalled = 0;
  for (const c of fixture.cases) {
    const p = m.parse(c.listing);
    assert.deepEqual(p.errors, [], c.listing);
    for (const [key, f] of Object.entries(SETTINGS)) {
      const s = m.schedule(p.instrs, f);
      assert.deepEqual(s.slots.map((x) => x.ex), c.results[key].ex, `${key}\n${c.listing}`);
      assert.equal(s.cycles, c.results[key].cycles, `${key}\n${c.listing}`);
      if (s.stalls) stalled++;
    }
  }
  assert.ok(stalled > 300, "the random listings exercise stalls");
});

const cycles = (listing, f = SETTINGS["11"]) => m.schedule(m.parse(listing).instrs, f);

test("Patterson and Hennessy's chapter 4 examples", () => {
  // forwarding example: every dependence on sub is forwarded, no stalls
  const fwd = "sub x2, x1, x3\nand x12, x2, x5\nor x13, x6, x2\nadd x14, x2, x2\nsw x15, 100(x2)";
  assert.equal(cycles(fwd).stalls, 0);
  assert.equal(cycles(fwd).cycles, 9);
  // without forwarding the and waits two cycles for sub's write-back
  assert.equal(cycles(fwd, SETTINGS["00"]).slots[1].stalls, 2);
  // load-use example: one stall between lw and the and that uses x2
  const lu = "lw x2, 20(x1)\nand x4, x2, x5\nor x8, x2, x6\nadd x9, x4, x2\nsub x1, x6, x7";
  assert.deepEqual(cycles(lu).slots.map((s) => s.stalls), [0, 1, 0, 0, 0]);
  assert.equal(cycles(lu).cycles, 10);
  // code scheduling for a = b + e; c = b + f: 13 cycles, 11 after reordering
  assert.equal(cycles(m.DEFAULT_LISTING).cycles, 13);
  const scheduled = "lw x1, 0(x31)\nlw x2, 4(x31)\nlw x4, 8(x31)\nadd x3, x1, x2\nsw x3, 12(x31)\nadd x5, x1, x4\nsw x5, 16(x31)";
  assert.equal(cycles(scheduled).cycles, 11);
});

function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

test("disabling a forwarding path never reduces cycles; x0 is never a dependence", () => {
  const rand = rng(11);
  const ops = ["add x{a}, x{b}, x{c}", "addi x{a}, x{b}, 4", "lw x{a}, 0(x{b})", "sw x{a}, 8(x{b})", "lui x{a}, 3", "nop"];
  for (let i = 0; i < 2000; i++) {
    const n = 1 + Math.floor(rand() * 10);
    const lines = [];
    for (let k = 0; k < n; k++) {
      const t = ops[Math.floor(rand() * ops.length)];
      lines.push(t.replace(/\{(\w)\}/g, () => String(Math.floor(rand() * 5))));
    }
    const ins = m.parse(lines.join("\n")).instrs;
    const s = Object.fromEntries(Object.entries(SETTINGS).map(([k, f]) => [k, m.schedule(ins, f)]));
    for (const [more, less] of [["11", "10"], ["11", "01"], ["10", "00"], ["01", "00"]]) {
      assert.ok(s[less].cycles >= s[more].cycles, lines.join("; "));
      s[less].slots.forEach((sl, j) => assert.ok(sl.ex >= s[more].slots[j].ex));
    }
    // with full forwarding only a load followed by its use stalls, by one cycle
    s["11"].slots.forEach((sl, j) => assert.ok(sl.stalls <= 1));
  }
  assert.equal(cycles("add x0, x1, x2\nadd x3, x0, x0", SETTINGS["00"]).stalls, 0);
});

test("parse reports errors per line and keeps rows aligned", () => {
  const p = m.parse("lw x1, 0(x2)\n\n# a comment\nbeq x1, x2, 8\nadd x3, x1, x9\nfoo x1");
  assert.equal(p.instrs.length, 2);
  assert.deepEqual(p.rowOf, [0, -1, -1, -1, 1, -1]);
  assert.deepEqual(p.errors.map((e) => e.line), [3, 5]);
  assert.equal(m.parse("add a0, t0, sp").instrs[0].srcs.join(), "5,2");
});

test("render returns the finished figure with controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="hazard-diagram"/);
  assert.match(html, /<strong>13 cycles<\/strong>/);
  assert.ok(!/<button(?![^>]*disabled)/.test(html), "every button disabled");
  assert.ok(!/<textarea(?![^>]*disabled)/.test(html), "the listing is disabled");
  assert.equal((html.match(/hazard-diagram-stall/g) || []).length, 2);
  assert.match(r.render({ exmem: "false", memwb: "false" }), /19 cycles/);
});
