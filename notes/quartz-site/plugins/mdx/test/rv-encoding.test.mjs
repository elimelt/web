// Checks the rv-encoding decoder against llvm-mc: rv-encoding.fixture.json
// holds 3008 words with RV32I opcodes (random other bits) and llvm-mc's
// disassembly of each (null where llvm-mc rejects the encoding), written by
// notes/content/hardware/computer-architecture/isa-datapath-control-rv-encoding/llvm_fixture.py.
// Also checks the assembler round trip and the immediate bit maps against the
// specification's formulas.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/rv-encoding/model.ts");
const r = await load("components/rv-encoding/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./rv-encoding.fixture.json", import.meta.url)));

test("disassembly matches llvm-mc on every fixture word", () => {
  let compared = 0;
  for (const [w, text] of fixture.cases) {
    const d = m.decode(w);
    // llvm-mc's riscv32 target also decodes Zicsr (csrrw and friends), which
    // is not RV32I; the figure reports those as not RV32I.
    if (text && text.startsWith("csr")) {
      assert.equal(d.text, null, m.hex(w));
      continue;
    }
    assert.equal(d.text, text, `${m.hex(w)}: figure ${d.text}, llvm-mc ${text}`);
    compared++;
  }
  assert.ok(compared > 2700, `compared ${compared}`);
  assert.ok(fixture.cases.filter(([, t]) => t === null).length > 300, "fixture has invalid encodings too");
});

test("assembling the disassembly gives back the word", () => {
  for (const [w] of fixture.cases) {
    const d = m.decode(w);
    if (!d.text) continue;
    const again = m.assemble(d.text);
    // fence ignores nothing here (rd, rs1 and fm are zero in a valid fence), so
    // every valid word round-trips exactly
    assert.equal(again >>> 0, w >>> 0, `${m.hex(w)} ${d.text} -> ${m.hex(again)}`);
  }
});

function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

// The specification's immediate formulas (unprivileged ISA, Figure 2.4),
// written directly with shifts rather than from the figure's bit maps.
const sx = (v, bitsN) => (v << (32 - bitsN)) >> (32 - bitsN);
const spec = {
  I: (w) => w >> 20,
  S: (w) => (((w >> 25) << 5) | ((w >>> 7) & 0x1f)),
  B: (w) => sx((((w >>> 31) & 1) << 12) | (((w >>> 7) & 1) << 11) | (((w >>> 25) & 0x3f) << 5) | (((w >>> 8) & 0xf) << 1), 13),
  U: (w) => (w & 0xfffff000) | 0,
  J: (w) => sx((((w >>> 31) & 1) << 20) | (((w >>> 12) & 0xff) << 12) | (((w >>> 20) & 1) << 11) | (((w >>> 21) & 0x3ff) << 1), 21),
};

test("immediate bit maps reproduce the specification's formulas", () => {
  const rand = rng(7);
  for (let i = 0; i < 5000; i++) {
    const w = Math.floor(rand() * 2 ** 32) | 0;
    for (const fmt of Object.keys(spec)) assert.equal(m.immFrom(w, m.immMap(fmt)), spec[fmt](w), `${fmt} ${m.hex(w)}`);
  }
  // the sign of every immediate comes from instruction bit 31
  for (const fmt of Object.keys(spec)) {
    const map = m.immMap(fmt);
    const top = map.filter((s) => "j" in s).reduce((a, s) => (s.k > a.k ? s : a));
    assert.equal(top.j, 31, fmt);
  }
});

test("examples in the menu disassemble to their labels", () => {
  for (const [h, label] of r.EXAMPLES) assert.equal(m.decode(m.parseWord(h)).text, label);
  // the note's three worked encodings
  assert.equal(m.hex(m.assemble("add x5, x6, x7")), "0x007302B3");
  assert.equal(m.hex(m.assemble("addi x5, x6, -1")), "0xFFF30293");
  assert.equal(m.hex(m.assemble("beq x5, x6, -8")), "0xFE628CE3");
});

test("render returns the finished figure with controls disabled", () => {
  const html = r.render({ word: "0xFE628CE3" });
  assert.match(html, /^<figure class="rv-encoding"/);
  assert.match(html, /beq x5, x6, -8/);
  // 32 bits in the wide row and 32 in the two narrow rows
  assert.equal((html.match(/name="bit"/g) || []).length, 64);
  assert.ok(!/<button(?![^>]*disabled)/.test(html), "every button disabled");
  assert.ok(!/<input(?![^>]*disabled)/.test(html), "every input disabled");
  assert.ok(!/<select(?![^>]*disabled)/.test(html), "every select disabled");
  assert.match(html, /imm = <strong>-8<\/strong>/);
  // a word given as a number, and an invalid one
  assert.match(r.render({ word: "0x00000000" }), /not RV32I/);
});
