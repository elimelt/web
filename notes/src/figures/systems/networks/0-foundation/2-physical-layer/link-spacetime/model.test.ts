// The event model against closed forms and against a slower simulation that
// moves one byte at a time.
import assert from "node:assert/strict";
import { test } from "node:test";
import { SPEED, READ, HEADER, bestCount, flight, onWire, ping, run, sizes, type Path } from "./model.ts";
import { render } from "./render.ts";
import { VIEWS, drag, fromSlider, places, toSlider, withSwitches, GAP } from "./views.ts";

let seed = 7;
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const pick = <T>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)];
const close = (a: number, b: number, what = "") => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b)) + 1e-15, `${what} ${a} ${b}`);
const RATES = [1e8, 1e9, 2.5e9, 1e10];
const random = (cut: boolean): Path => {
  const n = 1 + Math.floor(rnd() * 5);
  return { links: Array.from({ length: n }, () => ({ rate: pick(RATES), length: rnd() * 1e6 })), cut: Array.from({ length: n - 1 }, () => cut && rnd() < 0.6), bytes: 60 * pick([10, 25, 100]), packets: pick([1, 2, 3, 5, 10]), header: pick([0, HEADER]) };
};

test("storing switches: sum P + sum s/R + (k-1) s / slowest", () => {
  for (let n = 0; n < 500; n++) {
    const p = random(false);
    const s = sizes(p)[0];
    assert.ok(sizes(p).every((x) => x === s));
    const want = p.links.reduce((a, l) => a + flight(l) + s / l.rate, 0) + ((p.packets - 1) * s) / Math.min(...p.links.map((l) => l.rate));
    close(run(p).latency, want);
  }
});

test("against a byte-by-byte simulation, cut-through and mixed rates included", () => {
  for (let n = 0; n < 300; n++) {
    const p = random(true);
    // arrive[b]: when byte b of the stream has fully arrived at this node.
    const bytes = sizes(p).map((b) => b / 8);
    const total = bytes.reduce((a, b) => a + b, 0);
    let arrive = new Array<number>(total).fill(0);
    p.links.forEach((l, i) => {
      const out: number[] = [];
      let clock = 0;
      let first = 0;
      for (const size of bytes) {
        const cut = i > 0 && p.cut[i - 1] && l.rate <= p.links[i - 1].rate;
        const need = i === 0 ? 0 : arrive[first + (cut ? Math.min(READ, size) : size) - 1];
        clock = Math.max(clock, need);
        for (let b = 0; b < size; b++) {
          clock += 8 / l.rate;
          // Never on the wire before it has arrived.
          assert.ok(clock >= arrive[first + b] - 1e-12);
          out.push(clock + l.length / SPEED);
        }
        first += size;
      }
      arrive = out;
    });
    close(run(p).latency, arrive.at(-1)!, JSON.stringify(p));
  }
});

test("the last bit is always moving or waiting, and waits only for bits ahead of it", () => {
  for (let n = 0; n < 500; n++) {
    const p = random(true);
    const r = run(p);
    close(r.moving + r.waiting, r.latency);
    r.legs.forEach((leg, i) => {
      assert.ok(leg.leaves >= leg.ready - 1e-15);
      if (i) close(leg.ready, r.legs[i - 1].lands);
      // From when it is ready until it leaves, the link is never idle.
      let at = leg.leaves;
      for (const [start, end] of [...r.tx[i]].reverse()) {
        if (at <= leg.ready + 1e-15) break;
        close(end, at, "idle");
        at = start;
      }
      assert.ok(at <= leg.ready + 1e-12);
    });
  }
});

test("claims in the text", () => {
  const ms = (p: Path) => run(p).latency * 1e3;
  const wire = VIEWS.wire.path;
  close(ms(wire), 6.2);
  assert.equal(onWire(wire, 1.2e-3)[0], 0);
  close(onWire(wire, 1.2e-3)[1], 240e3);
  const rate = (p: Path, i: number[], r: number): Path => ({ ...p, links: p.links.map((l, j) => (i.includes(j) ? { ...l, rate: r } : l)) });
  close(onWire(rate(wire, [0], 1e10), 0.12e-3)[1], 24e3); // 24 km at 10 Gbit/s
  close((8 * 150e3) / 2e8, 6e-3); // 200 Mbit/s: still sending when the first bit lands at 5 ms

  // Whole: 1.2 ms a switch, wherever it stands; any one upgrade saves 1.08 ms.
  const two = VIEWS.switches.path;
  close(ms(two), 8.6);
  close(ms(drag(drag(two, 0, 0.2), 1, 0.9)), 8.6);
  close(ms(withSwitches(two, 3)), 9.8);
  for (const i of [0, 1, 2]) close(ms(rate(two, [i], 1e10)), 8.6 - 1.08);

  // Packets.
  const k = (n: number): Path => ({ ...VIEWS.packets.path, packets: n });
  assert.equal(ms(k(1)).toFixed(2), "8.60");
  assert.equal(ms(k(8)).toFixed(2), "6.51");
  const all = Array.from({ length: 3000 }, (_, i) => ms(k(i + 1)));
  const best = all.indexOf(Math.min(...all)) + 1;
  assert.equal(Math.round(bestCount(2, 150_000, HEADER)), 62);
  assert.ok(all[61] - all[best - 1] < 1e-3, `brute force says ${best}`);
  assert.equal(all[61].toFixed(2), "6.28");
  assert.equal(all[102].toFixed(2), "6.29"); // packets as large as Ethernet carries
  assert.equal(Math.ceil(150_000 / 1460), 103);
  assert.equal(all[999].toFixed(2), "6.83");
  const base = all[102];
  assert.equal((base - 6.2).toFixed(2), "0.09"); // what the last formula leaves out
  for (const up of [[0], [1], [2]]) assert.ok(base - ms(rate(k(103), up, 1e10)) < 0.012);
  for (const up of [[0, 1], [0, 2], [1, 2]]) assert.ok(base - ms(rate(k(103), up, 1e10)) < 0.024);
  assert.equal((base - ms(rate(k(103), [0, 1, 2], 1e10))).toFixed(2), "1.16");

  // One building, in microseconds.
  const us = (p: Path) => run(p).latency * 1e6;
  const b = VIEWS.building.path;
  assert.equal(us(b).toFixed(2), "2.79");
  assert.equal(us({ ...b, cut: [false, false] }).toFixed(2), "5.10");
  assert.equal(us(rate(b, [2], 4e10)).toFixed(2), "3.04");
  assert.deepEqual(run(rate(b, [2], 4e10)).cuts, [true, false]);

  // The smallest delay before sending at 40 that never sends a byte before it is there.
  const [, second, last] = run(rate(b, [2], 4e10)).tx;
  const inAt = (n: number) => second[0][0] + (8 * n) / 1e10 + 0.5e-6;
  const wait = Math.max(...Array.from({ length: 1500 }, (_, n) => inAt(n + 1) - (8 * (n + 1)) / 4e10));
  assert.ok(inAt(READ) < wait); // starting at the header would run out
  assert.ok(wait < last[0][0]);
  assert.equal(((wait + 12000 / 4e10 + 0.5e-6) * 1e6).toFixed(2), "2.74");

  // One slow link: where it is makes no difference; the third upgrade is the one that counts.
  const u = VIEWS.upgrade.path;
  assert.equal(u.packets, 103);
  assert.equal((base - ms(u)).toFixed(2), "0.02");
  assert.equal((base - ms(rate(rate(u, [2], 1e10), [0], 1e9))).toFixed(2), "0.02");
  assert.equal((base - ms(rate(rate(u, [2], 1e10), [1], 1e9))).toFixed(2), "0.02");
  assert.equal((ms(u) - ms(rate(u, [2], 1e10))).toFixed(2), "1.14");

  // Two pings.
  const line = [{ rate: 1e7, length: 1e6 }];
  close(ping(line, 100) * 1e3, 10.16);
  close(ping(line, 1500) * 1e3, 12.4);

  // A storing switch between two links of 100 Mbit/s: the slope of time over size is that of one at 50.
  const hop = (bytes: number): number => run({ links: [{ rate: 1e8, length: 100 }, { rate: 1e8, length: 100 }], cut: [false], bytes, packets: 1, header: 0 }).latency;
  close((8 * 1000) / (hop(1500) - hop(500)), 5e7);
});

test("the drawing says what the text says", () => {
  const text = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
  // Only links that can change are buttons, so the best count always belongs to the rates shown.
  assert.doesNotMatch(render("packets"), /data-link/);
  assert.equal(render("upgrade").match(/data-link/g)?.length, 3);
  assert.match(text(render("upgrade")), /10 Gbit\/s 10 Gbit\/s 1 Gbit\/s .*arrives after 6\.27 ms .*At 1 Gbit\/s throughout it takes 6\.29\./);
  // Short waits have their number: 54 bytes at 10 Gbit/s, one packet of eight at 1.
  assert.equal(render("building").match(/ls-small[^>]*>0\.04</g)?.length, 2);
  assert.equal(render("packets").match(/ls-small[^>]*>0\.15</g)?.length, 2);
});

test("dragging keeps order and room; the slider reaches every end", () => {
  let p = withSwitches(VIEWS.switches.path, 3);
  for (let n = 0; n < 500; n++) {
    p = drag(p, Math.floor(rnd() * 3), rnd() * 1.4 - 0.2);
    const at = [0, ...places(p), 1];
    for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= GAP - 1e-9);
    close(p.links.reduce((s, l) => s + l.length, 0), 1e6);
  }
  assert.equal(fromSlider(0), 1);
  assert.equal(fromSlider(300), 1000);
  for (const k of [1, 8, 62, 103, 1000]) assert.ok(Math.abs(fromSlider(toSlider(k)) - k) <= 1);
});
