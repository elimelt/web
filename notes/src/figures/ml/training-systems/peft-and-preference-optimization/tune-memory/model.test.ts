import assert from "node:assert/strict";
import { test } from "node:test";
import { BITS, BLOCKS, PARAMS, REST, adapter, base4, copies, full16, parse, total } from "./model.ts";

test("parameter counts against Meta's published total and a layer by layer sum", () => {
  // 8.03 billion is the count of the released checkpoint: 8,030,261,248.
  assert.equal(PARAMS, 8_030_261_248);
  let sum = 128256 * 4096;
  for (let l = 0; l < 32; l++) for (const [a, b] of [[4096, 4096], [1024, 4096], [1024, 4096], [4096, 4096], [14336, 4096], [14336, 4096], [4096, 14336], [4096, 1], [4096, 1]]) sum += a * b;
  assert.equal(PARAMS, sum + 4096 + 128256 * 4096);
  assert.equal(BLOCKS + REST, PARAMS);
  assert.equal(adapter(16), 41_943_040);
  assert.equal(adapter(256), 671_088_640);
});

test("the text's numbers", () => {
  const t = (s: string) => total(parse(s));
  const near = (a: number, b: number, d = 0.05) => assert.ok(Math.abs(a - b) <= d, `${a} is not ${b}`);
  near(full16, 16.06, 0.005);
  near(PARAMS * 16 / 1e9, 128.5);
  near(BITS, 4.127, 0.001);
  near(BLOCKS * BITS / 8 / 1e9, 3.6);
  near(2 * REST / 1e9, 2.1);
  near(base4, 5.7);
  near(t("ppo"), 289.1);
  near(t("dpo"), 144.5);
  near(t("ppo 4bit"), 268.4);
  near(t("ppo adapters"), 17.5);
  near(t("dpo adapters"), 16.7);
  near(t("ppo adapters 4bit"), 7.1);
  near(t("dpo adapters 4bit"), 6.4);
  near(2 * adapter(16) / 1e9, 0.084, 0.0005);
  near(16 * adapter(256) / 1e9, 10.7);
  near(100 * adapter(256) / PARAMS, 8, 0.5);
  // A thousand customers with an adapter each; the base when what stays unrounded is cast to 32 bits.
  near(full16 + 1000 * 2 * adapter(16) / 1e9, 100, 0.1);
  near(base4 + 2 * REST / 1e9, 7.8);
});

test("no switch ever adds memory, and trained state is 16 bytes a weight", () => {
  for (const a of ["", "adapters"]) for (const f of ["", "4bit"]) for (const d of ["", "dpo"]) {
    for (const more of ["adapters", "4bit", "dpo"]) assert.ok(total(parse(`${a} ${f} ${d} ${more}`)) <= total(parse(`${a} ${f} ${d}`)) + 1e-9);
    const learns = copies(parse(`${a} ${f} ${d}`))[1];
    assert.ok(Math.abs(learns.parts.reduce((n, p) => n + p.gb, 0) * 1e9 - 16 * (a ? adapter(16) : PARAMS)) < 1);
  }
});
