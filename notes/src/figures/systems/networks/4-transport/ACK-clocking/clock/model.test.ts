import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FAST_TX, HOLD, MS, Path, SLOW_TX, settled } from "./model.ts";
import { MOST, NARROW, START_WINDOW, WIDE, opening, reading, render, scene, strip } from "./render.ts";

const EMPTY = 12 * MS;
const results = JSON.parse(readFileSync(new URL("../../../../../../../content/systems/networks/4-transport/ACK-clocking-experiments/results.json", import.meta.url), "utf8"));
const median = (a: number[]): number => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const leaves = (p: Path): number[] => p.packets.map((x) => x.data[0].at);
const gaps = (a: number[]): number[] => a.slice(1).map((t, i) => t - a[i]);

test("a settled path follows the closed form at every window and both rates", () => {
  for (let w = 1; w <= 16; w++) {
    const p = settled(w);
    assert.equal(p.trip, Math.max(EMPTY, w * SLOW_TX), `trip at ${w}`);
    assert.equal(p.waiting().length, Math.max(0, w - 10), `waiting at ${w}`);
    assert.ok(Math.abs(p.busy(p.now - p.trip) - Math.min(1, w / 10)) < 1e-9, `busy at ${w}`);
    const slow = settled(w, true);
    assert.equal(slow.trip, Math.max(EMPTY + SLOW_TX + 32_000, w * 2 * SLOW_TX), `slow trip at ${w}`);
  }
});

test("after the first window, packets leave as far apart as the slow link's packet time", () => {
  const p = new Path(6);
  p.advance(30 * MS);
  const g = gaps(leaves(p));
  assert.deepEqual(g.slice(0, 5), Array(5).fill(FAST_TX)); // the burst
  assert.deepEqual(g.slice(6, 11), Array(5).fill(SLOW_TX)); // the second window
  assert.equal(g[11], EMPTY - 5 * SLOW_TX); // the hole comes round again
});

test("never more packets under way than the window, and shrinking it waits for ACKs", () => {
  const p = settled(14);
  p.setWindow(4);
  assert.equal(p.inFlight, 14);
  for (let i = 0; i < 200; i++) {
    p.advance(p.now + 150_000);
    assert.ok(p.inFlight <= 14);
  }
  assert.equal(p.inFlight, 4);
  assert.equal(p.trip, EMPTY);
});

test("halving the link's rate doubles the gaps within a round trip, and half the window waits", () => {
  const p = settled(10);
  const t = p.now;
  p.setHalf(true);
  p.advance(t + 60 * MS);
  const at = leaves(p).filter((x) => x > t);
  const first = at.find((x, i) => at[i + 1] - x === 2 * SLOW_TX)!;
  assert.ok(first - t < 14 * MS);
  assert.equal(p.trip, 24 * MS);
  assert.ok([4, 5].includes(p.waiting().length));
});

test("held ACKs release a burst, and one trip later the rhythm is back", () => {
  const p = settled(10);
  const t = p.now;
  p.hold();
  let most = 0;
  while (p.now < t + 40 * MS) {
    p.advance(p.now + 0.1 * MS);
    most = Math.max(most, p.waiting().length);
  }
  const at = leaves(p).filter((x) => x > t);
  const g = gaps(at);
  assert.equal(g.filter((x) => x === FAST_TX).length, 5); // six at the sender's own speed
  assert.equal(most, 5);
  assert.ok(gaps(at.filter((x) => x > t + HOLD + EMPTY)).every((x) => x === SLOW_TX));
});

test("Linux over the same path agrees", () => {
  for (const [w, runs] of Object.entries<any[]>(results.windows)) {
    const p = settled(Number(w));
    for (const r of runs) {
      assert.ok(Math.abs(r.rtt_ms / (p.trip / MS) - 1) < 0.02, `round trip at ${w}: ${r.rtt_ms}`);
      assert.ok(Math.abs(r.gap_ms / 1.2 - 1) < 0.03, `gap at ${w}: ${r.gap_ms}`);
      assert.ok(Math.abs(r.mbit_s / Math.min(10, Number(w)) - 1) < 0.03, `rate at ${w}: ${r.mbit_s}`);
    }
  }
  for (const r of results.runs.halve) {
    const late = r.left.filter(([t]: number[]) => t > 330).map(([t]: number[]) => t);
    assert.ok(Math.abs(median(gaps(late)) / 2.4 - 1) < 0.02);
  }
});

test("held ACKs: Linux leaves the same two holes, and a queue of four fills most of the first", () => {
  const holes = (w: number): [number, number][] => {
    const p = settled(w);
    const t = p.now;
    p.hold();
    p.advance(t + 38 * MS);
    const at = leaves(p).filter((x) => x >= t);
    return gaps(at).map((g, i): [number, number] => [(at[i] - t) / MS, g / MS]).filter(([, g]) => g > 1.5);
  };
  for (const [w, runs, second] of [[10, results.runs.hold, 6.91], [14, results.runs.hold_14, 2.11]] as const) {
    const model = holes(w);
    assert.equal(model.length, 2);
    assert.ok(Math.abs(model[1][1] - second) < 0.01, `second hole at ${w}: ${model[1][1]}`);
    for (const r of runs) {
      const at = r.left.map(([t]: number[]) => t).filter((t: number) => t > 299);
      const real = gaps(at).map((g, i) => [at[i], g]).filter(([, g]) => g > 1.5);
      assert.equal(real.length, 2);
      // When a hold begins between two packets is up to a packet time of luck.
      real.forEach(([, g], i) => assert.ok(Math.abs(g - model[i][1]) < 1.2, `hole ${i} at ${w}: ${g} and ${model[i][1]}`));
      assert.ok(Math.abs(real[1][0] - real[0][0] - (model[1][0] - model[0][0])) < 0.2, "one round trip apart");
    }
  }
});

test("Linux's own receiver, one ACK for two packets: ten packets every 13.2 ms", () => {
  for (const r of results.default_acks) {
    assert.ok(Math.abs(r.rtt_ms / (12 + 1.2) - 1) < 0.01);
    assert.ok(Math.abs(r.mbit_s / (120 / 13.2) - 1) < 0.01);
  }
});

test("no waiting packet is ever drawn outside the queue", () => {
  for (const half of [false, true]) {
    const p = settled(1, half);
    for (let i = 0; i < 400; i++) {
      if (i === 5) p.setWindow(MOST);
      if (i % 90 === 60) p.hold();
      p.advance(p.now + 0.25 * MS);
      for (const s of [NARROW, WIDE]) {
        const svg = scene(p, s);
        const top = Number(/ac-router" x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="104"/.exec(svg)![1]);
        for (const m of svg.matchAll(/ac-wait" x="[\d.]+" y="(-?[\d.]+)"/g)) assert.ok(Number(m[1]) >= top, `${m[1]} above ${top}`);
      }
    }
  }
});

test("the page opens on a finished picture: a burst, a hole, then the slow link's rhythm", () => {
  const p = opening();
  assert.deepEqual(reading(p), { busy: "100%", waiting: "0", trip: "12.0 ms" });
  const g = gaps(leaves(p));
  assert.deepEqual(g.slice(0, 9), Array(9).fill(FAST_TX));
  assert.ok(g[9] > 9 * MS);
  assert.ok(g.slice(10).every((x) => x === SLOW_TX));
  assert.equal(strip(p, WIDE).match(/ac-data/g)!.length > 30, true); // the burst is still in the strip
  assert.match(render(), new RegExp(`value="${START_WINDOW}"`));
  assert.ok(!render().includes("NaN"));
  assert.equal(reading(new Path(10)).trip, "none yet");
});
