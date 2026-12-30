import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ALL, DEFENCES, bit, has, outcome, parse, program, runs, sections, why } from "./model.ts";
import { render } from "./render.ts";

const dir = new URL("../../../../../../../content/systems/operating-systems/kernels-and-processes/2-the-kernel-abstraction-experiments/small-kernel/", import.meta.url);
const kernel = readFileSync(new URL("kernel.S", dir), "utf8");
const tsv = readFileSync(new URL("runs.tsv", dir), "utf8");
const all = runs(tsv);

test("all 192 boots are there and every kernel reached its end", () => {
  assert.equal(all.length, 32);
  for (const row of all) {
    assert.equal(row.length, 6);
    row.forEach((s) => outcome(s));
  }
});

test("a well-behaved program works on every kernel", () => {
  for (const row of all) assert.equal(row[0], "hi there admin=0000000000000000");
});

test("each program is stopped by exactly these defences", () => {
  all.forEach((row, m) => {
    const won = row.map((s) => outcome(s).won);
    assert.equal(won[1], !has(m, "STACK"));
    assert.equal(won[2], !(has(m, "STACK") && has(m, "FLAGS")));
    assert.equal(won[3], !has(m, "BOUNDS"));
    assert.equal(won[4], !has(m, "POINTER"));
    assert.equal(won[5], !has(m, "REGS"));
  });
});

test("the flag mask alone stops nothing, every other defence alone stops one", () => {
  const stopped = (m: number) => all[m].slice(1).filter((s) => !outcome(s).won).length;
  assert.deepEqual(DEFENCES.map((d) => stopped(bit(d))), [1, 0, 1, 1, 1]);
  assert.equal(stopped(ALL), 5);
  assert.equal(stopped(ALL & ~bit("FLAGS")), 4);
});

test("the explanation names the value the kernel printed", () => {
  all.forEach((row, m) => {
    for (const n of [1, 2]) {
      const o = outcome(row[n]);
      const value = /`(0x[0-9a-f]+)`, (?:over|falls)/.exec(why(n, m))?.[1];
      assert.equal(o.won ? `admin = ${value}` : "stopped", o.got);
    }
    assert.equal(/sets `admin` to 1/.test(why(3, m)), outcome(row[3]).got === "admin = 0x1");
    for (const n of [4, 5]) assert.equal(/for the program|left it there/.test(why(n, m)), outcome(row[n]).won);
  });
});

test("the listing is the file: every shown line, in order", () => {
  const source = kernel.split("\n");
  let at = 0;
  for (const s of sections(kernel))
    for (const b of s.blocks)
      for (const l of [...b.lines, ...b.instead]) {
        if (l.trim() === "⋮") continue;
        const i = source.indexOf(l, at);
        assert.ok(i >= at, l);
        at = i;
      }
  const shown = new Set(sections(kernel).flatMap((s) => s.blocks.map((b) => b.defence)));
  for (const d of DEFENCES) assert.ok(shown.has(d));
  for (const n of [1, 2, 3, 4, 5]) assert.ok(program(kernel, n).some((l) => l.includes("syscall")));
});

test("states from the text", () => {
  assert.deepEqual(parse("-FLAGS 2"), { mask: ALL & ~bit("FLAGS"), program: 2 });
  assert.deepEqual(parse("3"), { mask: ALL, program: 3 });
  assert.throws(() => parse("-NOTHING"));
});

test("the built markup shows a kernel without its stack switch", () => {
  const html = render(kernel, tsv);
  assert.match(html, /2 of 5 programs break in/);
  assert.match(html, /admin=000000000020000b/);
});
