import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { appendAll, CHUNK, LINES, parse, read, RECORDS, START, verdict, type Fault, type Line } from "./model.ts";
import { PROGRAM, render } from "./render.ts";

const dir = new URL("../../../../../../../content/systems/distributed-systems/case-studies/gfs-experiments/", import.meta.url);
const file = (name: string) => readFileSync(new URL(name, dir), "utf8");
const show = (s: string) => s.replaceAll("\0", ".");
const words = (state: string) => {
  const { faults, retry, on } = parse(state);
  const run = appendAll(faults, retry);
  const reads = run.copies.map((c) => read(c, on));
  return { reads: reads.map((r) => r.map((f) => show(f.word)).join(" ")), ...verdict(run, reads) };
};

test("every recorded run of append_model.py comes out the same, byte for byte", () => {
  const { sets, runs } = JSON.parse(file("append_runs.json")) as { sets: string[]; runs: [Fault[], number, string][] };
  assert.equal(sets.length, 8);
  assert.ok(runs.length > 1000);
  for (const [faults, retry, digest] of runs) {
    const { copies, log } = appendAll(faults, retry === 1);
    const reads = sets.map((s) => copies.map((c) => read(c, new Set(s.split("+") as Line[])).map((f) => show(f.word))));
    const text = JSON.stringify([log, copies.map(show), reads]);
    assert.equal(createHash("sha256").update(text).digest("hex").slice(0, 12), digest, JSON.stringify(faults));
  }
});

test("the program on the page is the tested file", () => {
  assert.ok(file("read_back.py").includes(PROGRAM.map(([, code]) => code).join("\n") + "\n"));
  assert.deepEqual([...new Set(PROGRAM.map(([line]) => line).filter(Boolean))], [...LINES]);
  for (const [, code] of PROGRAM) assert.ok(code.length < 48, code);
});

test("the states the text describes", () => {
  const twice = "rainbow sunspot owl sunspot comet tides";
  assert.deepEqual(words("none").reads, [twice, twice, "rainbow sun.... owl sunspot comet tides"]);
  assert.deepEqual(words("check").reads, [twice, twice, "rainbow owl sunspot comet tides"]);
  const first = "rainbow sunspot owl comet tides", last = "rainbow owl sunspot comet tides";
  assert.deepEqual(words("id").reads, [first, first, "rainbow sun.... owl sunspot comet tides"]);
  assert.deepEqual(words("check+id").reads, [first, first, last]);
  assert.equal(words("check+id").tone, "mixed");
  assert.deepEqual(words("check+id+last").reads, [last, last, last]);
  assert.equal(words("check+id+last").tone, "good");
  assert.deepEqual(words("check+id+last+quit").reads, [first, first, "rainbow owl comet tides"]);
  assert.equal(words("check+id+last+quit").tone, "bad");
});

test("both the checksum and the id are needed to return every word once from every copy", () => {
  const words = RECORDS.map(([, w]) => w).sort().join();
  const { copies } = appendAll(START);
  const enough = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => LINES.filter((_, i) => k & (1 << i)))
    .filter((on) => copies.every((c) => read(c, new Set(on)).map((f) => f.word).sort().join() === words));
  assert.deepEqual(enough, [["check", "id"], ["check", "id", "last"]]);
});

test("with retries the full program returns every word once, in one order, whatever fails", () => {
  let seed = 7;
  const rand = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const all = new Set(LINES);
  for (let k = 0; k < 3000; k++) {
    const faults = Array.from({ length: rand(9) }, (): Fault => [rand(3), rand(4 * CHUNK)]);
    const run = appendAll(faults);
    const reads = run.copies.map((c) => read(c, all));
    assert.equal(verdict(run, reads).tone, "good");
    assert.deepEqual(reads[0].map((f) => f.word).sort(), RECORDS.map(([, w]) => w).sort());
  }
});

test("the page's first drawing is the full program on the opening file", () => {
  const html = render();
  assert.match(html, /once each and in the same order/);
  assert.equal(html.match(/class="rb-fault"/g)?.length, START.length);
});
