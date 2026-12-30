import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { LAST, PANELS, ROWS, SPLIT, START, nearest, place, saved } from "./model.ts";
import { render, sum } from "./render.ts";

const here = "content/systems/performance/microbenchmarks/";
interface Run { pages: string; region_bytes: number; ns_per_load: number }
const runs: Run[] = readFileSync(`${here}tlb_sweep-results.jsonl`, "utf8").trim().split("\n").map((l) => JSON.parse(l));

test("the lines and bars are the recorded runs", () => {
  assert.equal(ROWS.length, 37);
  for (const row of ROWS) {
    for (const [name, point] of [["4K", row.small], ["2M", row.big]] as const) {
      const ns = runs.filter((r) => r.pages === name && r.region_bytes === row.bytes).map((r) => r.ns_per_load).sort((a, b) => a - b);
      assert.equal(ns.length, 5);
      assert.ok(Math.abs(point.median - ns[2]) <= 0.0051 && Math.abs(point.min - ns[0]) <= 0.0051 && Math.abs(point.max - ns[4]) <= 0.0051);
    }
  }
});

test("every run fits its chart, and a row stands where its page count says", () => {
  ROWS.forEach((r, i) => {
    assert.ok(Math.abs(place(r.pages) - i) < 0.12, `${r.pages} pages`);
    for (const p of PANELS) if (i >= p.from && i <= p.to) assert.ok(r.small.max <= p.top && r.big.max <= p.top);
  });
  assert.equal(ROWS[SPLIT].bytes, 64 * 2 ** 20);
});

test("a size named in the text sets that size", () => {
  assert.equal(ROWS[START].bytes, 16 * 2 ** 20);
  assert.equal(ROWS[nearest(512)].bytes, 512 * 2 ** 20);
  assert.equal(ROWS[nearest(1024)].bytes, 2 ** 30);
  assert.equal(nearest(1e9), LAST);
  assert.equal(nearest(0.001), 0);
});

test("the sum shown adds up at every size", () => {
  ROWS.forEach((r, i) => {
    const s = sum(i);
    const minus = (t: string) => Number(t.replace("−", "-"));
    assert.ok(Math.abs(minus(s.small) - minus(s.big) - minus(s.saved)) < 1e-9);
    assert.ok(Math.abs(saved(r) - (r.small.median - r.big.median)) <= 0.11);
  });
  assert.ok(!/NaN|undefined/.test(render()));
});

const hasGcc = (() => {
  try {
    execFileSync("gcc", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

test("chase.c visits every page once, on the lines the sweep used", { skip: !hasGcc || process.platform !== "linux" }, () => {
  const out = path.join(mkdtempSync(path.join(tmpdir(), "chase-")), "check");
  execFileSync("gcc", ["-O1", "-w", "-o", out, `${here}tlb-experiments/chase_check.c`]);
  assert.equal(execFileSync(out, { encoding: "utf8" }).trim(), "ok");
});
