// The listing and the recorded numbers that the page quotes.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

const content = new URL("../../../../../content/", import.meta.url);
const note = "hardware/computer-architecture/experiments-and-benchmarking";
const bench = "systems/performance/microbenchmarks/";
const read = (p: string) => readFileSync(new URL(p, content), "utf8");
const sha = (text: string) => createHash("sha256").update(text).digest("hex");

test("compare.py: a record, a coin toss for every four runs, and ratios that follow from the times", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "compare-"));
  try {
    const body = { old: "#!/bin/sh\nexit 0\n", new: "#!/bin/sh\necho hi\n" };
    const files = Object.entries(body).map(([name, text]) => {
      const f = path.join(dir, name);
      writeFileSync(f, text);
      chmodSync(f, 0o755);
      return f;
    });
    const script = new URL(`${note}-experiments/compare.py`, content).pathname;
    const out = execFileSync("python3", [script, ...files], { encoding: "utf8" }).trim().split("\n");
    assert.deepEqual(out.map((l) => l.split(" ")[0]).filter((w) => !/^[AB]{4}$/.test(w)), ["began", "cpu", "kernel", "A", "B", "load", "load"]);
    assert.ok(out[3].endsWith(`${files[0]} ${sha(body.old)}`));
    assert.ok(out[4].endsWith(`${files[1]} ${sha(body.new)}`));
    assert.match(out[1], / core \d+$/);
    assert.match(out[5], / seed \d+$/);
    const blocks = out.slice(6, -1);
    assert.equal(blocks.length, 10);
    for (const line of blocks) {
      const [order, ...rest] = line.split(" ");
      assert.match(order, /^(ABBA|BAAB)$/);
      const t = rest.slice(0, 4).map(Number);
      const sum = (v: string) => t.reduce((s, x, i) => s + (order[i] === v ? x : 0), 0);
      // The times are printed to 0.1 ms, so the ratio agrees within that.
      const slack = (4e-4 / sum("B")) * (sum("A") / sum("B") + 1);
      assert.ok(Math.abs(sum("A") / sum("B") - Number(rest[4])) < slack, line);
    }
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("the lines of the store-forwarding record are its own, and its hash is still that of the program", () => {
  const result = read(`${bench}store_fwd_bench-results.txt`);
  const page = read(`${note}.mdx`);
  const quoted = page.match(/```text\n(measured_at_utc[\s\S]*?)```/)![1].trim().split("\n");
  for (const line of quoted) assert.ok(result.split("\n").some((l) => l === line || (line.endsWith("…") && l.startsWith(line.slice(0, -1)))), line);
  assert.equal(sha(read(`${bench}store_fwd_bench.c`)), result.match(/^source_sha256=(.*)$/m)![1]);
});

test("store forwarding: medians, positions and the other machine", () => {
  const rows = (t: string) => [...t.matchAll(/^\d+,([\d.]+),([\d.]+),([\d.]+)$/gm)].map((m) => m.slice(1).map(Number));
  const median = (xs: number[]) => xs.sort((a, b) => a - b)[xs.length >> 1];
  const ratio = (t: string) => {
    const r = rows(t);
    assert.equal(r.length, 21);
    return median(r.map((x) => x[1])) / median(r.map((x) => x[0]));
  };
  const first = read(`${bench}store_fwd_bench-results.txt`);
  assert.equal(ratio(first).toFixed(1), "16.0");
  const vm = [1, 2, 3].map((i) => read(`${bench}store_fwd-experiments/throughput-run${i}.txt`));
  assert.deepEqual(vm.map((t) => ratio(t).toFixed(1)).sort(), ["15.9", "16.0", "16.2"]);
  const seats = new Map<string, number>();
  for (const m of first.matchAll(/^trial_order\[\d+\]=(.*)$/gm)) m[1].split(",").forEach((p, i) => seats.set(`${p} ${i}`, (seats.get(`${p} ${i}`) ?? 0) + 1));
  assert.equal(seats.size, 9);
  assert.ok([...seats.values()].every((n) => n === 7));
});
