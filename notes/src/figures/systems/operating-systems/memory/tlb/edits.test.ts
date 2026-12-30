// The numbers the note prints, against the recorded runs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const dir = new URL("../../../../../../content/systems/operating-systems/memory/", import.meta.url);
const text = readFileSync(new URL("tlb.mdx", dir), "utf8");
const lines = (f: string) => readFileSync(new URL(`tlb-experiments/${f}`, dir), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];

test("interrupts per edit", () => {
  const rows: [string, string][] = [
    ["empty to present, on first use", "empty to own frame, by a write"],
    ["present to empty, `munmap`", "present to empty, munmap"],
    ["shared frame to a private copy", "shared frame to own copy, by a write"],
    ["writable to read-only, `mprotect`", "writable to read-only, mprotect"],
    ["dirty to clean and read-only, when the page is written back", "dirty to clean, msync"],
    ["read-only to writable, on a write after `fork`", "read-only to writable, by a write, sole owner"],
    ["read-only to writable, `mprotect`", "read-only to writable, mprotect"],
  ];
  const runs = lines("edits.jsonl");
  for (const [label, edit] of rows) {
    const per = runs.filter((r) => r.edit === edit).map((r) => r.interrupts / r.edits);
    assert.equal(per.length, 5, edit);
    const printed = text.split("\n").find((l) => l.startsWith(`| ${label}`))!.match(/(\d) \|$/)![1];
    assert.equal(String(Math.round(median(per))), printed, edit);
    assert.ok(per.every((x) => (printed === "0" ? x < 0.005 : x > 0.905 && x < 1.005)), `${edit}: ${per}`);
  }
});

test("late faults: one per page, only for a thread that had read the page, and only once", () => {
  for (const r of lines("late_fault.jsonl")) {
    assert.equal(r.pages, 32);
    assert.equal(r.faults_other_cpu, r.other === "read first" ? 32 : 0);
    assert.equal(r.faults_again, 0);
  }
});

test("accessed bits", () => {
  const seen = (between: string) => lines("accessed.jsonl").filter((r) => r.between === between).map((r) => r.referenced as number);
  assert.equal(seen("nothing").length, 20);
  assert.ok(text.includes(`Only ${Math.min(...seen("nothing"))} to ${Math.max(...seen("nothing"))} of them`));
  assert.ok(seen("flush").length === 20 && seen("flush").every((n) => n === 512));
});

test("times", () => {
  const all = JSON.parse(readFileSync(new URL("tlb-experiments/summary.json", dir), "utf8")) as { part: string; op: string; mode: string; npages: number; k: number; p50_ns: { median: number } }[];
  const us = (part: string, mode: string, npages = 1, k = 1) => (all.find((r) => r.part === part && r.op === "munmap" && r.mode === mode && r.npages === npages && r.k === k)!.p50_ns.median / 1000).toFixed(1);
  for (const mode of ["alone", "otherproc", "sleep"]) assert.equal(us("ops", mode), "0.9");
  assert.equal(us("ops", "spin"), "15.9");
  assert.equal(us("threads", "spin", 1, 8), "15.9");
  assert.equal(us("pages", "spin", 64), "19.0");
  assert.equal(us("pages", "alone", 33), "5.5");
  assert.equal(us("pages", "alone", 34), "2.8");
});
