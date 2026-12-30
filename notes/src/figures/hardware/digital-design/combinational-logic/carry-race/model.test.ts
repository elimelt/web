import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ADDERS, hex, MASK, parseHex, settle, W, WORST, type Network } from "./model.ts";
import { START } from "./render.ts";
import times from "./times.json" with { type: "json" };

const dir = new URL("../../../../../../content/hardware/digital-design/combinational-logic-experiments/", import.meta.url);
const python = JSON.parse(readFileSync(new URL("settle-python.json", dir), "utf8"));
const yosys = readFileSync(new URL("adders.jsonl", dir), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const NETWORKS: Network[] = ["ripple", "kogge-stone"];

test("every output of every recorded addition settles when the Python simulation says", () => {
  for (const c of python.cases) for (const n of NETWORKS) {
    const [a, b] = [BigInt(c.a), BigInt(c.b)];
    const s = settle(ADDERS[n], a, b);
    assert.equal(s.sum, a + b);
    assert.deepEqual(s.at, c[n]);
  }
});

test("gates and levels are those Yosys counts", () => {
  for (const n of NETWORKS) {
    const y = yosys.find((r) => r.arch === n && r.W === W && r.flow === "struct" && r.rep === 0);
    const count: Record<string, number> = {};
    for (const [op] of ADDERS[n].gates) count[op] = (count[op] ?? 0) + 1;
    assert.deepEqual({ ...count }, { ...y.cells });
    assert.equal(WORST[n], y.depth);
  }
});

test("a long run of differing bits is what takes long, whether or not a carry moves", () => {
  const time = (a: bigint, b: bigint) => Math.max(...settle(ADDERS.ripple, a, b).at);
  assert.equal(time(MASK, 0n), 127);
  assert.equal(time(MASK, 1n), 127);
  assert.equal(time(MASK ^ (1n << 32n), 0n), 65);
  assert.equal(time(MASK, MASK), 3);
  assert.ok(Math.max(...settle(ADDERS["kogge-stone"], MASK, MASK).at) > 3);
  assert.equal(time(...START), 54);
});

test("the random pairs on the page are the recorded ones", () => {
  assert.deepEqual(times, python.random.times);
  assert.equal(times.reduce((s, [, c]) => s + c, 0), 10000);
});

test("typed numbers", () => {
  assert.equal(parseHex("0xFF"), 255n);
  assert.equal(parseHex(""), 0n);
  assert.equal(parseHex("xyz"), null);
  assert.equal(parseHex("1".repeat(17)), null);
  assert.equal(parseHex(hex(MASK)), MASK);
});
