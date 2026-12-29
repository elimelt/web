import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { immediate } from "../machine/model.ts";
import { FORMATS, choices, sources, switches, wires } from "./model.ts";

const file = new URL("../../../../../../content/hardware/computer-architecture/isa-datapath-control-experiments/figure/unicorn.json", import.meta.url);
const words: number[] = JSON.parse(readFileSync(file, "utf8")).cases.map((c: { word: number }) => c.word);

test("wired up, the real layout gives the machine's immediates, which Unicorn has checked", () => {
  for (const f of FORMATS) {
    const s = sources(f, "riscv");
    for (const w of words) {
      const got = s.reduce<number>((v, from, to) => (from === null ? v : v | (((w >>> from) & 1) << to)), 0);
      assert.equal(got, immediate(w | 0, f));
    }
  }
});

test("the other layout is the S field, or the U field, shifted", () => {
  for (const w of words) {
    const get = (f: "B" | "J") => sources(f, "shifted").reduce<number>((v, from, to) => (from === null ? v : v | (((w >>> from) & 1) << to)), 0);
    assert.equal(get("B"), immediate(w | 0, "S") << 1);
    assert.equal(get("J"), (immediate(w | 0, "U") >> 12) << 1);
  }
});

test("the counts in the text, as imm.py has them", () => {
  assert.equal(wires("riscv").length, 37);
  assert.equal(wires("shifted").length, 65);
  assert.equal(switches("riscv"), 38);
  assert.equal(switches("shifted"), 66);
  const n = choices("riscv").map((c) => c.length);
  assert.deepEqual(n.map((x, i) => (x === 4 ? i : -1)).filter((i) => i >= 0), [11]);
  assert.equal(Math.max(...n), 4);
  assert.equal(Math.max(...choices("shifted").map((c) => c.length)), 5);
});
