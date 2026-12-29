// The numbers in the text and its tables against the recorded runs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const at = (p: string) => readFileSync(new URL(`../../../../../../content/systems/operating-systems/virtualization/${p}`, import.meta.url), "utf8");
const rows = (p: string) =>
  at(`io-experiments/${p}`)
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
const text = at("io.mdx");
const median = (x: number[]) => x.toSorted((a, b) => a - b)[x.length >> 1];
const cells = (start: RegExp) =>
  text
    .split("\n")
    .filter((l) => start.test(l))
    .map((l) =>
      l
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim()),
    );

test("requests left behind", () => {
  const sum = (look: boolean, device: boolean, driver: boolean, k: "stranded" | "requests") =>
    rows("sleep_race.jsonl")
      .filter((r) => r.look_again === look && r.device_barrier === device && r.driver_barrier === driver)
      .reduce((n, r) => n + r[k], 0);
  const want = [sum(false, true, true, "stranded"), sum(true, false, true, "stranded"), sum(true, true, false, "stranded"), sum(true, true, true, "stranded")];
  assert.equal(sum(true, true, true, "requests"), 2_000_000);
  assert.deepEqual(
    cells(/^\| (<Try on="pair"|no <Try on="pair"|as printed)/).map((c) => Number(c[1].replace(",", ""))),
    want,
  );
});

test("interrupts per read", () => {
  const all = rows("queue_depth.jsonl");
  const table = cells(/^\| (1|2|4|8|16|32|64) \|/);
  assert.equal(table.length, 7);
  for (const [depth, perSecond, perRead] of table) {
    const x = all.filter((r) => r.depth === Number(depth));
    assert.equal(x.length, 3);
    assert.ok(Math.abs(Number(perSecond.replace(",", "")) - median(x.map((r) => r.per_second))) <= 500, `${depth}: ${perSecond}`);
    assert.equal(perRead, median(x.map((r) => r.per_read)).toFixed(perRead.split(".")[1].length));
  }
});

test("the virtqueue and the kicks", () => {
  const { virtqueue: q, depths } = JSON.parse(at("io-experiments/registers.json"));
  assert.deepEqual([q.avail.idx, q.used.idx, q.used.avail_event, q.avail.head, q.header.type, q.header.sector], [51, 51, 51, 0, 0, 22160]);
  assert.deepEqual(q.used.entry, [0, 4097]);
  for (const d of q.descriptors) assert.ok(text.includes(d.address));
  const kicks = (depth: number) => median(depths.filter((d: { depth: number }) => d.depth === depth).map((d: { kicks: number; reads: number }) => d.kicks / d.reads));
  assert.equal(kicks(1), 1);
  assert.equal(Math.round(1 / kicks(64)), 32);
});
