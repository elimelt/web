import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { crawl } from "./render.ts";

const runs = readFileSync(new URL("../../../../../../../content/systems/operating-systems/virtualization/live-migration-experiments/reruns.jsonl", import.meta.url), "utf8")
  .trim()
  .split("\n")
  .map((l) => JSON.parse(l));

test("the drawn run is one of the recorded ones", () => {
  const c = crawl();
  assert.equal(c.writes, 260);
  assert.ok(runs.some((r) => r.mode === "postcopy" && r.crawl_s === 6.51 && r.crawl_writes === c.writes));
  assert.ok(c.burst > 79000 && c.burst < 80000);
});

test("what the page says of all nine post-copy runs", () => {
  const post = runs.filter((r) => r.mode === "postcopy");
  assert.equal(post.length, 9);
  const back = post.filter((r) => r.guest === "came back");
  assert.equal(back.length, 7);
  for (const r of post) assert.ok(r.downtime_ms >= 3 && r.downtime_ms <= 7);
  for (const r of back) {
    assert.ok(r.crawl_s > 6.1 && r.crawl_s < 6.7);
    // About as long as the rest of the memory took to arrive.
    assert.ok(Math.abs(r.crawl_s - (r.total_ms / 1000 - r.switched_s)) < 0.3, JSON.stringify(r));
  }
});

test("the table of pre-copy runs", () => {
  const pick = (writes: number, limit: number, pattern: string, how: string) => runs.filter((r) => r.mode === "precopy" && r.writes === writes && r.limit_ms === limit && r.pattern === pattern && r.how === how);
  const done = (rs: { status: string }[]) => rs.filter((r) => r.status === "completed").length;
  const range = (rs: Record<string, number>[], k: string) => [Math.min(...rs.map((r) => r[k])), Math.max(...rs.map((r) => r[k]))];
  const table: [number, number, string, string, number, [number, number] | null][] = [
    [4000, 300, "rand", "link", 3, [15499, 15546]],
    [8000, 300, "rand", "link", 3, [43227, 43564]],
    [12000, 300, "rand", "cap", 0, null],
    [12000, 2000, "rand", "cap", 0, null],
    [12000, 2700, "rand", "cap", 3, [34462, 34563]],
    [12000, 3000, "rand", "link", 3, [30927, 31268]],
    [12000, 5000, "rand", "cap", 3, [12173, 12200]],
    [12000, 300, "hot", "cap", 0, null],
    [12000, 400, "hot", "cap", 3, [13815, 13924]],
  ];
  for (const [w, l, p, how, ok, total] of table) {
    const rs = pick(w, l, p, how);
    assert.equal(rs.length, 3, `${w} ${l} ${p}`);
    assert.equal(done(rs), ok, `${w} ${l} ${p}`);
    if (total) assert.deepEqual(range(rs, "total_ms"), total);
  }
  assert.deepEqual(range(pick(8000, 300, "rand", "link"), "downtime_ms"), [298, 299]);
  assert.deepEqual(range(pick(12000, 3000, "rand", "link"), "downtime_ms"), [3046, 3050]);
  assert.deepEqual(range(pick(12000, 300, "rand", "cap"), "expected_downtime_ms"), [4161, 4179]);
  assert.deepEqual(range(pick(12000, 300, "hot", "cap"), "expected_downtime_ms"), [350, 363]);
});
