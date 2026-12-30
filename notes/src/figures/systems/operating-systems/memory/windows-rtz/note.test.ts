// The figure's model against the recorded runs, and the page against both.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FIXES, LAST, PASS, RECORDED, RUNS, ZERO, dirty, run, steps, type Fix } from "./fix-review/model.ts";

const dir = new URL("../../../../../../content/systems/operating-systems/memory/", import.meta.url);
const read = (f: string) => readFileSync(new URL(f, dir), "utf8");
const page = read("windows-rtz.mdx");

interface Row { case: string; wide: number; unsaved: number; driver: number; interrupts: number; damaged: number; wrong_sums: number; landed: number[]; hurt: number[]; one_block: number[] }
const rows: Row[] = read("windows-rtz-experiments/counts.jsonl").trim().split("\n").map((l) => JSON.parse(l));
const CASE: Record<Fix, string> = { none: "patches", reload: "reload", block: "block", driver: "polite", entry: "entry" };
const of = (fix: Fix) => rows.filter((r) => r.case === CASE[fix] && (fix !== "none" || (r.wide && r.unsaved && r.driver)));
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
/** Per line of the figure: sub and jnz are one line there. */
const perLine = (fix: Fix, key: "landed" | "hurt" | "one_block") => {
  const a = of(fix)[0][key].map((_, i) => sum(of(fix).map((r) => r[key][i])));
  return [...a.slice(0, -2), a.at(-2)! + a.at(-1)!];
};

test("the numbers in the figure are the sums of three recorded runs", () => {
  for (const fix of FIXES) {
    assert.equal(of(fix).length, 3, fix);
    assert.equal(sum(of(fix).map((r) => r.interrupts)), RUNS);
    assert.deepEqual(perLine(fix, "landed"), RECORDED[fix].landed, fix);
    assert.equal(sum(of(fix).map((r) => r.damaged)), RECORDED[fix].pages, fix);
    assert.equal(sum(of(fix).map((r) => r.wrong_sums)), RECORDED[fix].sums, fix);
    for (const r of of(fix)) assert.equal(r.landed.at(-1), 0);
  }
});

test("the model hurts exactly where the real interrupts did", () => {
  for (const fix of FIXES.filter((f) => f !== "block")) {
    const landed = perLine(fix, "landed");
    const hurt = perLine(fix, "hurt");
    const one = perLine(fix, "one_block");
    steps(fix).forEach((step, i) => {
      const bad = dirty(run(fix, step)).length;
      if (bad === 0) assert.equal(hurt[i], 0, `${fix} ${step}`);
      // In the last pass of a real page there may be nothing left to spoil.
      else assert.ok(hurt[i] >= landed[i] - 2 && hurt[i] <= landed[i], `${fix} ${step}`);
      if (bad === 1) assert.equal(one[i], hurt[i]);
      if (bad > 1) assert.ok(one[i] <= 4);
    });
  }
});

test("damage starts at the first store after the interrupt and holds the packet's end", () => {
  assert.deepEqual(dirty(run("none", "store")), [3, 4, 5, 6, 7]);
  assert.deepEqual(dirty(run("none", "next")), [4, 5, 6, 7]);
  assert.deepEqual(dirty(run("reload", "store")), [PASS]);
  for (const s of steps("reload").filter((x) => x !== "store")) assert.deepEqual(dirty(run("reload", s)), []);
  for (const fix of ["block", "driver", "entry"] as const) for (const s of steps(fix)) assert.deepEqual(dirty(run(fix, s)), []);
  assert.ok(run("none", "store").page.every((b) => b === ZERO || b === LAST));
});

test("the table of eight combinations", () => {
  const cells = page.split("\n").filter((l) => /^\| .*\| [\d,]+ \|$/.test(l)).map((l) => l.split("|").slice(1, 5).map((c) => c.trim()));
  assert.equal(cells.length, 8);
  for (const [wide, unsaved, driver, n] of cells) {
    const r = rows.filter((x) => x.case === "patches" && !!x.wide === !!wide && !!x.unsaved === !!unsaved && !!x.driver === !!driver);
    assert.equal(r.length, 3);
    assert.equal(sum(r.map((x) => x.damaged)), Number(n.replace(",", "")));
  }
});

test("numbers and listings in the text", () => {
  const { none, reload, block } = RECORDED;
  for (const n of [none.pages, block.sums]) assert.ok(page.includes(n.toLocaleString("en-US")));
  assert.ok(page.includes(`happened ${reload.pages} times`));
  const dump = read("windows-rtz-experiments/dump.txt").trim().split("\n");
  assert.ok(page.includes(dump.slice(0, 5).join("\n")));
  assert.match(dump[5], /^first nonzero byte 1328, last 4095$/);
  for (const line of read("windows-rtz-experiments/copy.txt").trim().split("\n").filter((l) => /^mov/.test(l))) assert.ok(page.includes(line), line);
  const c = read("windows-rtz-experiments/rtz.c").split("\n");
  assert.match(c[74], /if \(unsaved\) LOAD/);
  assert.match(c[82], /if \(unsaved\) STORE/);
});

test("times in the text are medians of the recorded ones", () => {
  const cost = read("windows-rtz-experiments/cost.jsonl").trim().split("\n").map((l) => JSON.parse(l));
  const p50 = (what: string) => cost.filter((r) => r.what === what).map((r) => r.p50 as number).sort((a, b) => a - b)[1];
  assert.ok(page.includes(`${Math.round(p50("zero 4 KiB, 8 bytes"))} ns with an eight-byte`));
  assert.ok(page.includes(`${Math.round(p50("zero 4 KiB, 16 bytes"))} ns with a sixteen-byte`));
  assert.ok(page.includes(`${Math.round(p50("zero 4 KiB, rep stosb"))} ns with \`rep stosb\``));
  assert.ok(page.includes(`takes ${Math.round(p50("xsave and xrstor") / 10) * 10} ns, on every interrupt`));
});
