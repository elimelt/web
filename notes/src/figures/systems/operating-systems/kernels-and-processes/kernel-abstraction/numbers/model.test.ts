import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CASES, LINUX, level, type Dial, type Level } from "../twelve/model.ts";
import { GROUPS, SHORT, line, meaning, parse } from "./model.ts";
import { render } from "./render.ts";

const rings = readFileSync(new URL("../../../../../../../content/systems/operating-systems/kernels-and-processes/kernel-abstraction-experiments/rings/rings.tsv", import.meta.url), "utf8")
  .trimEnd().split("\n").slice(1).map((l) => l.split("\t"));

test("each of the twelve stands in one group, beside the number it is compared with", () => {
  assert.deepEqual(GROUPS.flatMap((g) => g.cases).sort(), CASES.map((c) => c.id).sort());
  for (const g of GROUPS)
    for (const id of g.cases) {
      const c = CASES.find((x) => x.id === id)!;
      if (g.dial) assert.equal(c.needs, g.dial);
      else assert.notEqual(typeof c.needs, "string");
      if (g.name === "Always 0") assert.equal(c.needs, 0);
      if (g.name === "No number") assert.equal(level(c, LINUX), null);
      assert.ok(SHORT[id]);
    }
});

test("each number alone changes only its own group", () => {
  for (const [dial, value] of [["iopl", 3], ["gate3", 0], ["gate14", 3], ["page", 3]] as [Dial, Level][]) {
    const s = { ...LINUX, [dial]: value };
    const changed = CASES.filter((c) => line(c.id, s).changed).map((c) => c.id);
    assert.deepEqual(changed.sort(), [...GROUPS.find((g) => g.dial === dial)!.cases].sort());
  }
  assert.equal(CASES.filter((c) => line(c.id, { ...LINUX, mode: 0 }).verdict === "runs").length, 12);
});

test("a faked page fault carries no error code, a real one does", () => {
  for (const r of rings.filter((r) => r[6] === "e")) assert.equal(r[7], r[5] === "int14" ? "-" : "5");
  assert.match(meaning({ ...LINUX, gate14: 3 }).join(), /none for `int \$14`/);
});

test("states from the text", () => {
  assert.deepEqual(parse("iopl=3"), { ...LINUX, iopl: 3 });
  assert.deepEqual(parse("mode=0"), { ...LINUX, mode: 0 });
  assert.throws(() => parse("iopl=2"));
});

test("the built board is Linux's", () => {
  const html = render();
  assert.equal(html.match(/class="nb-refused"/g)!.length, 6);
  assert.equal(html.match(/class="nb-ignored"/g)!.length, 2);
  assert.equal(html.match(/ checked/g)!.length, 5);
});
