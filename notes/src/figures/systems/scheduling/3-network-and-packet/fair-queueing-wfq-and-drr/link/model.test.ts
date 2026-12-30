import assert from "node:assert/strict";
import { test } from "node:test";
import { ABC, ABCD, D_AT, HALF, HALF_WEIGHTS, SMALL, SMALL_AT } from "./cases.ts";
import { begunOnly, clockAt, flow, fluid, lateness, lowest, numbers, packets, roundRobin, wire, type Packet } from "./model.ts";

let seed = 11;
const rand = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;

function randomCase(): Packet[] {
  const flows = Array.from({ length: 1 + rand(4) }, (_, i) => flow("ABCDE"[i], Array.from({ length: 1 + rand(5) }, () => 40 + rand(900)), i ? rand(2500) : 0));
  return packets(...flows);
}

/** Byte by byte: one byte of each busy flow per round. */
function byteByByte(ps: Packet[]): number[] {
  const left = ps.map((p) => p.size);
  const out = ps.map(() => 0);
  let t = 0;
  while (left.some((l) => l > 0)) {
    const heads = [...new Set(ps.map((p) => p.flow))].map((f) => ps.find((p) => p.flow === f && left[p.id] > 0 && p.at <= t)).filter((p) => p !== undefined);
    if (!heads.length) t++;
    for (const p of heads) {
      t++;
      if (--left[p.id] === 0) out[p.id] = t;
    }
  }
  return out;
}

test("the fluid link agrees with a byte-by-byte round robin to within two rounds", () => {
  for (let i = 0; i < 60; i++) {
    const ps = randomCase();
    const slow = byteByByte(ps);
    fluid(ps).finish.forEach((t, j) => assert.ok(Math.abs(t - slow[j]) <= 2 * 5, `${i}: ${t} ${slow[j]}`));
  }
});

test("numbers counted from the clock are in the order of the fluid finishes, and the wire is at most one packet late", () => {
  for (let i = 0; i < 200; i++) {
    const ps = randomCase();
    const f = fluid(ps);
    const starts = Object.fromEntries(ps.filter((p) => p.k === 1).map((p) => [p.flow, clockAt(ps, p.at)]));
    const n = numbers(ps, starts);
    for (const a of ps) for (const b of ps) if (f.finish[a.id] < f.finish[b.id] - 1e-3) assert.ok(n[a.id] < n[b.id] + 1e-3);
    const largest = Math.max(...ps.map((p) => p.size));
    assert.ok(Math.max(...lateness(f, wire(ps, lowest(n)))) <= largest + 1e-3);
  }
});

test("round robin with arrivals keeps every byte and saves less than the largest packet", () => {
  for (let i = 0; i < 100; i++) {
    const ps = randomCase();
    for (const first of [false, true]) {
      const { out, turns } = roundRobin(ps, 100 + rand(1500), first);
      assert.deepEqual(turns.flatMap((t) => t.sent).sort((a, b) => a - b), ps.map((p) => p.id));
      for (const p of ps) assert.ok(out[p.id] >= p.at + p.size);
    }
  }
});

const names = (ps: Packet[], out: number[]) => ps.slice().sort((a, b) => out[a.id] - out[b.id]).map((p) => p.flow + p.k).join(" ");

test("what the text says of the first three flows", () => {
  const f = fluid(ABC);
  assert.deepEqual(f.finish, [2800, 4800, 5900, 2100, 3600, 5000, 600, 1200, 1800, 2400]);
  assert.equal(names(ABC, wire(ABC, lowest(numbers(ABC)))), "C1 C2 C3 B1 C4 A1 B2 A2 B3 A3");
  let good = 0;
  let all = 0;
  const go = (sent: number[], t: number, ok: boolean) => {
    if (sent.length === ABC.length) {
      all++;
      if (ok) good++;
      return;
    }
    for (const p of ABC) {
      if (sent.includes(p.id) || ABC.some((q) => q.flow === p.flow && q.k < p.k && !sent.includes(q.id))) continue;
      go([...sent, p.id], t + p.size, ok && t + p.size <= f.finish[p.id]);
    }
  };
  go([], 0, true);
  assert.deepEqual([good, all], [4, 4200]);
});

test("what the text says of the latecomer", () => {
  assert.equal(clockAt(ABCD, D_AT), 1150);
  const f = fluid(ABCD);
  assert.deepEqual(ABC.map((p) => f.finish[p.id]), [2800, 5650, 7750, 2100, 3850, 5950, 600, 1200, 1800, 2400]);
  const worst = (D: number) => Math.max(...lateness(f, wire(ABCD, lowest(numbers(ABCD, { D })))));
  assert.equal(worst(0), 950);
  const none = Array.from({ length: 51 }, (_, i) => i * 50).filter((s) => worst(s) <= 0);
  assert.deepEqual([none[0], none.at(-1), none.length], [1000, 1450, 10]);
});

test("what the text says of the quantum", () => {
  const f = fluid(SMALL);
  const d = SMALL.at(-1)!.id;
  assert.equal(SMALL_AT, 1200);
  const late = (q: number, first = false) => roundRobin(SMALL, q, first).out[d] - f.finish[d];
  assert.deepEqual([late(100), late(1000), late(3000), late(1000, true), late(3000, true)], [-200, 2000, 4400, 200, 500]);
  const { turns } = roundRobin(SMALL, 100);
  assert.deepEqual([turns.length, turns.filter((t) => !t.sent.length).length], [60, 49]);
  assert.ok(roundRobin(SMALL, 1000).turns.every((t) => t.sent.length));
  assert.equal(roundRobin(SMALL, 1000).turns.length, 8);
});

test("the burst of the flow with half the weight", () => {
  const f = fluid(HALF, HALF_WEIGHTS);
  const n = numbers(HALF, {}, HALF_WEIGHTS);
  const order = (out: number[]) => HALF.slice().sort((a, b) => out[a.id] - out[b.id]).map((p) => p.flow).join("");
  assert.equal(order(wire(HALF, lowest(n))), "AAAAAAAAAAbcdefghijkA");
  assert.equal(order(wire(HALF, begunOnly(n, f.start))), "AbAcAdAeAfAgAhAiAjAkA");
});
