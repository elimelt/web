import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { HEADER, cross, whole, type Packet } from "./model.ts";
import { MTU, TOTAL, resultHtml } from "./render.ts";

const recorded = JSON.parse(readFileSync(new URL("../../../../../../../content/systems/networks/3-network/internetworking-experiments/router_packets.json", import.meta.url), "utf8"));
interface Seen { total: number; offset: number; mf: number }
const asSeen = (p: Packet): Seen => ({ total: p.size + HEADER, offset: p.start / 8, mf: p.more ? 1 : 0 });

test("the same packets as two Linux routers sent, for every recorded size and pair of MTUs", () => {
  assert.equal(recorded.fragments.length, 128);
  for (const c of recorded.fragments) {
    const [a, b] = cross(c.total, [c.mtuA, c.mtuB]);
    assert.deepEqual(a.map(asSeen), c.a, `${c.total} ${c.mtuA}`);
    assert.deepEqual(b.map(asSeen), c.b, `${c.total} ${c.mtuA} ${c.mtuB}`);
  }
});

test("every byte arrives once, and any missing packet makes the datagram incomplete", () => {
  for (let a = 576; a <= 1500; a += 28) for (let b = 576; b <= 1500; b += 4) {
    const last = cross(TOTAL, [a, b])[1];
    let at = 0;
    for (const p of last) { assert.equal(p.start, at); assert.ok(p.size + HEADER <= b); at += p.size; }
    assert.equal(at, TOTAL - HEADER);
    assert.ok(whole(last));
    last.forEach((_, i) => assert.ok(!whole(last.filter((_, j) => j !== i))));
  }
  assert.deepEqual(recorded.reassembly, { "in order": true, reversed: true, "without 0": false, "without 1": false, "without 2": false });
});

test("no setting of the sliders needs more rows than style.css keeps free", () => {
  let most = 0;
  for (let a = MTU.min; a <= MTU.max; a += 4) for (let b = MTU.min; b <= MTU.max; b += 4) most = Math.max(most, cross(TOTAL, [a, b])[1].length);
  assert.equal(most, 5);
});

test("the text's numbers", () => {
  const count = (a: number, b: number) => cross(TOTAL, [a, b])[1].length;
  assert.equal(count(1500, 1500), 3);
  assert.equal(count(1492, 1500), 3);
  const pppoe = cross(TOTAL, [1500, 1492])[1];
  assert.deepEqual(pppoe.map((p) => p.size), [1472, 8, 1472, 8, 1020]);
  assert.match(resultHtml(pppoe, new Set([1472])), /8 payload bytes are missing.*3,972/);
  assert.equal((1 - 0.99 ** 5).toFixed(3), "0.049");
});
