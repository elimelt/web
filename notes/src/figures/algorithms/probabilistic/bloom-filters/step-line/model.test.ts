import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { LINE, PROBES, different, visited } from "./model.ts";

const C = fileURLToPath(new URL("../../../../../../content/algorithms/probabilistic/bloom-experiments/old_loop.c", import.meta.url));
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

test("a step visits 512 / gcd(512, step) bits, or as many as there are probes", () => {
  for (let step = 0; step < LINE; step++) assert.equal(different(100, step), Math.min(PROBES, LINE / gcd(LINE, step)));
});

test("one step in 32 repeats a bit, and only step 0 stays on one", () => {
  const counts = Array.from({ length: LINE }, (_, step) => different(0, step));
  assert.equal(counts.filter((c) => c < PROBES).length, 16);
  assert.deepEqual(counts.flatMap((c, step) => (c <= 2 ? [step] : [])), [0, 256]);
});

test("the printed C code reads the same bits", (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "bloom-"));
  const main = path.join(dir, "main.c");
  writeFileSync(main, `#include <stdio.h>\n#include "${C}"\nint main(void){int b[30];for(uint32_t s=0;s<512;s++){old_bits(s<<17|100,30,b);for(int i=0;i<30;i++)printf("%d ",b[i]);puts("");}}`);
  try {
    execFileSync("gcc", ["-o", path.join(dir, "a"), main], { stdio: "pipe" });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return t.skip("no C compiler here");
    throw e;
  }
  const rows = execFileSync(path.join(dir, "a"), { encoding: "utf8" }).trim().split("\n");
  // Bits 17 to 25 of the hash are the step; the low nine are the start.
  rows.forEach((row, step) => assert.deepEqual(row.trim().split(" ").map(Number), visited(100, step)));
});
