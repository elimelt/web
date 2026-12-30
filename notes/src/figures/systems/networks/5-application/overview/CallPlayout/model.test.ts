import assert from "node:assert/strict";
import { test } from "node:test";
import data from "../../../../../../../content/systems/networks/5-application/overview-experiments/recorded.json" with { type: "json" };
import { FIRST, LOST, RTTS, SHOWN, SLOWEST, delays, heldBack, missed } from "./model.ts";
import { MAX_WAIT, plotHtml, render, verdict, waitAt, y } from "./render.ts";

test("every run lost one packet: UDP never gets it, TCP gets it last", () => {
  assert.equal(data.runs.length, RTTS.length * 2 * 5);
  for (const r of data.runs) {
    const gone = r.delay.flatMap((d, i) => (d === null ? [i] : []));
    assert.deepEqual(gone, r.proto === "udp" ? [LOST] : []);
    const known = r.delay.map((d) => d ?? 0);
    if (r.proto === "tcp") assert.equal(known.indexOf(Math.max(...known)), LOST);
    assert.ok(Math.max(...known) < SLOWEST);
    for (const d of r.delay) if (d !== null) assert.ok(d >= r.rtt / 2);
  }
});

test("TCP hands packets over in order", () => {
  for (const r of data.runs.filter((r) => r.proto === "tcp")) {
    const at = r.delay.map((d, i) => i * 20 + d!);
    for (let i = 1; i < at.length; i++) assert.ok(at[i] >= at[i - 1] - 0.5);
  }
});

test("the packets behind the lost one reached the machine on time, in every run", () => {
  for (const r of data.runs) r.arrived.forEach((came, i) => {
    if (i === LOST) return r.proto === "udp" ? assert.equal(came, null) : assert.ok(Math.abs(came! - r.delay[i]!) < 1);
    assert.ok(came! >= r.rtt / 2 && came! < r.rtt / 2 + 15, `${r.rtt} ${r.proto} ${i}: ${came}`);
    // The watcher is a thread of its own, and may look a few ms late.
    assert.ok(r.delay[i]! >= came! - 5);
  });
  const held = (rtt: number, proto: "tcp" | "udp") => delays(rtt, proto).flatMap((_, i) => (heldBack(rtt, proto, i) ? [i - LOST] : []));
  assert.deepEqual(held(100, "tcp"), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(held(20, "tcp"), [1]);
  for (const rtt of RTTS) assert.deepEqual(held(rtt, "udp"), []);
});

test("nothing happens outside the stretch that is drawn", () => {
  for (const rtt of RTTS) for (const proto of ["tcp", "udp"] as const) {
    const usual = delays(rtt, proto);
    usual.forEach((d, i) => {
      if (i < FIRST || i >= FIRST + SHOWN) assert.ok(d !== null && d < rtt / 2 + 10, `${rtt} ${proto} ${i}: ${d}`);
    });
  }
});

test("the numbers the text quotes", () => {
  assert.equal(missed(100, "udp", 75), 1);
  assert.equal(missed(100, "tcp", 75), 6);
  assert.equal(missed(100, "tcp", 190), 0);
  assert.ok(missed(100, "tcp", 150) > 0);
  assert.equal(missed(20, "tcp", 75), 0);
  const slowest = (rtt: number) => Math.round(Math.max(...delays(rtt, "tcp").map((d) => d ?? 0)));
  assert.deepEqual([slowest(20), slowest(100)], [51, 181]);
  // Nothing arrives in less than half the round trip.
  for (const proto of ["tcp", "udp"] as const) {
    assert.equal(verdict(180, proto, 75), "<b>nothing is heard</b>");
    assert.equal(verdict(100, proto, 50), "<b>nothing is heard</b>");
  }
  // The same in every run, not only the one that is shown.
  for (const r of data.runs) {
    const late = (wait: number) => r.delay.filter((x) => x === null || x > wait).length;
    if (r.rtt === 100) assert.deepEqual([late(75), late(190)], r.proto === "tcp" ? [6, 0] : [1, 1]);
    if (r.rtt === 20) assert.equal(late(75), r.proto === "tcp" ? 0 : 1);
  }
});

test("the line can be put anywhere, and every state draws", () => {
  for (let ms = 0; ms <= MAX_WAIT; ms += 5) {
    assert.equal(waitAt(y(ms)), ms);
    for (const rtt of RTTS) for (const proto of ["tcp", "udp"] as const) assert.ok(!/NaN|undefined/.test(plotHtml(rtt, proto, ms) + verdict(rtt, proto, ms)));
  }
  assert.match(render(), /120 ms/);
});
