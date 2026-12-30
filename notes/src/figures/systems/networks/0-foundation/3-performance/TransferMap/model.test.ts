import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { DATA, EDGES, LIMITS, PACKET, RATE, SIZE, TIME, band, bdp, clock, faster, nearer, productAt, read, sending, share, state, times, trip, write } from "./model.ts";

const lab = fileURLToPath(new URL("../../../../../../../content/systems/networks/0-foundation/performance-lab/", import.meta.url));

// The same rules as a queue of single events: every packet and every acknowledgement on its own.
function simulate(packets: number, rate: number, rtt: number, window: number, fresh: boolean): number {
  const one = (PACKET * 8) / rate;
  const acks: number[] = [];
  let now = fresh ? 1.5 * rtt : 0.5 * rtt;
  let free = now;
  let sent = 0;
  let flying = 0;
  let last = 0;
  while (true) {
    while (sent < packets && flying < window) {
      free = Math.max(free, now) + one;
      last = free + rtt / 2;
      acks.push(free + rtt);
      sent++;
      flying++;
    }
    if (sent === packets) return last;
    now = acks.shift()!;
    flying--;
    window++;
  }
}

let seed = 1;
const rnd = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;

test("time equals a packet-by-packet simulation", () => {
  for (let i = 0; i < 500; i++) {
    const packets = Math.round(10 ** (rnd() * 3.8));
    const t = { size: packets * DATA, rate: 10 ** (6 + rnd() * 4), rtt: 10 ** (-4 + rnd() * 4), fresh: rnd() < 0.6 };
    const want = simulate(packets, t.rate, t.rtt, t.fresh ? 10 : 1e9, t.fresh);
    assert.ok(Math.abs(trip(t).time - want) < 1e-9 * want, JSON.stringify(t));
  }
});

test("time equals the listing printed in the note", () => {
  const cases = Array.from({ length: 200 }, () => [Math.ceil(10 ** (rnd() * 9)), 10 ** (5 + rnd() * 6), 10 ** (-4 + rnd() * 4), rnd() < 0.5]);
  const py = `import json,sys;from transfer import transfer_time as t;print(json.dumps([t(s,r,d,10 if n else 10**12,n) for s,r,d,n in json.load(sys.stdin)]))`;
  const got = JSON.parse(execFileSync("python3", ["-B", "-c", py], { cwd: lab, input: JSON.stringify(cases), encoding: "utf8" }));
  cases.forEach(([size, rate, rtt, fresh], i) => {
    const mine = trip({ size, rate, rtt, fresh } as never).time;
    assert.ok(Math.abs(mine - got[i]) < 1e-9 * mine);
  });
});

test("the busy stretches add up to the sending time and end the transfer", () => {
  for (let i = 0; i < 300; i++) {
    const t = { size: 10 ** (rnd() * 9), rate: 10 ** (5 + rnd() * 6), rtt: 10 ** (-4 + rnd() * 4), fresh: rnd() < 0.5 };
    const { time, busy } = trip(t);
    const sum = busy.reduce((a, [from, to]) => a + to - from, 0);
    assert.ok(Math.abs(sum - sending(t.size, t.rate)) < 1e-9 * time);
    assert.ok(Math.abs(busy.at(-1)![1] - time) < 1e-9 * time);
    busy.slice(1).forEach(([from], k) => assert.ok(from > busy[k][1]));
  }
});

test("the place on the map decides the share: size and product, nothing else", () => {
  for (let i = 0; i < 200; i++) {
    const t = { size: 10 ** (3 + rnd() * 5), rate: 10 ** (6 + rnd() * 3), rtt: 10 ** (-3 + rnd() * 2), fresh: rnd() < 0.5 };
    const k = 10 ** (rnd() * 4 - 2);
    const other = { ...t, rate: t.rate * k, rtt: t.rtt / k };
    assert.ok(Math.abs(share(t) - share(other)) < 1e-9);
    assert.ok(Math.abs(trip(t).time / t.rtt - trip(other).time / other.rtt) < 1e-9 * (trip(t).time / t.rtt));
  }
});

test("both upgrades together are worth exactly ten", () => {
  for (let i = 0; i < 200; i++) {
    const t = { size: 10 ** (rnd() * 8), rate: 10 ** (6 + rnd() * 3), rtt: 10 ** (-3 + rnd() * 2), fresh: rnd() < 0.5 };
    assert.ok(Math.abs(trip(t).time / trip(nearer(faster(t))).time - 10) < 1e-6);
  }
});

test("the share falls as the product grows, and productAt finds where", () => {
  for (const fresh of [true, false])
    for (let e = 3; e <= 8; e += 0.05) {
      const size = 10 ** e;
      let before = 1.1;
      for (let b = 2; b < 10; b += 0.05) {
        const s = share({ size, rate: 8 * 10 ** b, rtt: 1, fresh });
        assert.ok(s <= before + 1e-12);
        before = s;
      }
      for (const edge of EDGES) {
        const p = productAt(size, edge, fresh);
        if (p <= 1.001) continue;
        assert.ok(Math.abs(share({ size, rate: 8 * p, rtt: 1, fresh }) - edge) < 0.002, `${size} ${edge} ${fresh}`);
      }
    }
});

test("on an open connection half the time is sending where the transfer fills one product", () => {
  // Full packets only, and the product counted with their headers.
  const size = 1000 * DATA;
  assert.ok(Math.abs(productAt(size, 0.5, false) - 1000 * PACKET) < 1);
  assert.ok(Math.abs(productAt(size, 0.9, false) - (1000 * PACKET) / 9) < 1);
});

test("quantities are read as people type them and written back", () => {
  assert.equal(read("3 MB", SIZE, 1, LIMITS.size), 3e6);
  assert.equal(read("1.5m", SIZE, 1, LIMITS.size), 1.5e6);
  assert.equal(read("20", TIME, 0.1, LIMITS.rtt), 0.02);
  assert.equal(read("2 s", TIME, 0.1, LIMITS.rtt), 2);
  assert.equal(read("1 gbps", RATE, 1e8, LIMITS.rate), 1e9);
  assert.equal(read("250", RATE, 1e8, LIMITS.rate), 2.5e8);
  assert.equal(read("0,5 ms", TIME, 0.1, LIMITS.rtt), 0.0005);
  for (const bad of ["", "fast", "-3 MB", "0", "3 parsecs", "1e999", "9".repeat(400) + "x"]) assert.equal(read(bad, SIZE, 1e6, LIMITS.size), null, bad.slice(0, 9));
  assert.equal(read("9".repeat(400), SIZE, 1e6, LIMITS.size), 1e10);
  for (const [u, w] of [[SIZE, "1 MB"], [SIZE, "300 KB"], [RATE, "2.5 Gbit/s"], [TIME, "0.5 ms"], [TIME, "100 ms"]] as const) assert.equal(write(read(w, u, 1, [0, Infinity])!, u), w);
  assert.equal(write(999999, SIZE), "1 MB");
  assert.deepEqual(state("30 MB, 1 Gbit/s, 10 ms, open"), { size: 3e7, rate: 1e9, rtt: 0.01, fresh: false });
  assert.deepEqual([clock(0.808), clock(0.0021), clock(3.2), clock(0.99999), clock(1e-5)], ["808 ms", "2.1 ms", "3.20 s", "1.00 s", "0.010 ms"]);
  assert.deepEqual([times(1.009), times(6.44), times(9.97)], ["1.0×", "6.4×", "10×"]);
  assert.equal(band(0.5), 4);
  assert.equal(bdp({ rate: 1e8, rtt: 0.1 }), 1.25e6);
});
