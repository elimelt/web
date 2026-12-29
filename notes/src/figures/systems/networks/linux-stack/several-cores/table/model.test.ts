import assert from "node:assert/strict";
import { test } from "node:test";
import { CORES, KEY, SERVER, best, defaultTable, entryOf, flowHash, handled, loads, moveEntry, opening, parseEnd, toeplitz } from "./model.ts";

// "Verifying the RSS Hash Calculation", Microsoft: source, destination, hash of the addresses, hash with the ports
const VECTORS: [string, string, number, number][] = [
  ["66.9.149.187:2794", "161.142.100.80:1766", 0x323e8fc2, 0x51ccc178],
  ["199.92.111.2:14230", "65.69.140.83:4739", 0xd718262a, 0xc626b0ea],
  ["24.19.198.95:12898", "12.22.207.184:38024", 0xd2d0a5de, 0x5c2b394a],
  ["38.27.205.30:48228", "209.142.163.6:2217", 0x82989176, 0xafc7327f],
  ["153.39.163.191:44251", "202.188.127.2:1303", 0x5d1809c5, 0x10e828a2],
];

test("the hash agrees with the specification's vectors", () => {
  for (const [a, b, ip, tcp] of VECTORS) {
    const from = parseEnd(a)!;
    const to = parseEnd(b)!;
    assert.equal(toeplitz([...from.ip, ...to.ip]), ip);
    assert.equal(flowHash(from, to), tcp);
  }
});

test("the hash agrees with the definition, as a sum of key bits, on random input", () => {
  const big = KEY.reduce((k, b) => (k << 8n) | BigInt(b), 0n);
  for (let i = 0; i < 300; i++) {
    const input = Array.from({ length: 12 }, () => Math.floor(Math.random() * 256));
    let want = 0n;
    for (let bit = 0; bit < 96; bit++) {
      if ((input[bit >> 3] >> (7 - (bit % 8))) & 1) want ^= (big >> BigInt(320 - 32 - bit)) & 0xffffffffn;
    }
    assert.equal(toeplitz(input), Number(want));
  }
});

test("addresses are read strictly", () => {
  assert.deepEqual(parseEnd(" 10.0.0.1:80 "), { ip: [10, 0, 0, 1], port: 80 });
  for (const bad of ["", "10.0.0.1", "10.0.0.256:1", "10.0.0.1:0", "10.0.0.1:65536", "a.b.c.d:1", "1.2.3.4:5:6"]) assert.equal(parseEnd(bad), null);
});

test("the opening crowds one core, and a better table exists", () => {
  const s = opening();
  assert.deepEqual(loads(s), [15, 175, 15, 20]);
  assert.equal(handled(loads(s)), 150);
  assert.equal(best(s.flows), 225);
  assert.equal(SERVER.port, 443);
});

test("a flow larger than a core defeats every table", () => {
  const s = opening();
  s.flows[0].load = 130;
  assert.equal(best(s.flows), 295 - 30);
});

test("best agrees with trying every table", () => {
  for (let i = 0; i < 12; i++) {
    const s = opening();
    for (const f of s.flows) {
      f.load = 5 + 5 * Math.floor(Math.random() * 30);
      f.from = f.from.replace(/:\d+/, `:${1024 + Math.floor(Math.random() * 60000)}`);
    }
    const used = [...new Set(s.flows.map(entryOf))];
    let top = 0;
    for (let n = 0; n < CORES ** used.length; n++) {
      used.forEach((e, k) => (s.table[e] = Math.floor(n / CORES ** k) % CORES));
      top = Math.max(top, handled(loads(s)));
    }
    assert.equal(best(s.flows), top);
  }
});

test("overtaken packets agree with a queue played packet by packet", () => {
  const s = opening();
  const m = moveEntry(s, 9, 2).last!;
  assert.deepEqual(m.waiting, [{ name: "A", packets: 343, overtaken: 600 }]);
  // Core 1 has 1000 packets waiting, every 175 arrivals hold 60 of A, evenly spread; it finishes one per tick.
  const queue = Array.from({ length: 1000 }, (_, i) => Math.floor(((i + 1) * 60) / 175) > Math.floor((i * 60) / 175));
  assert.equal(queue.filter(Boolean).length, 342);
  const lastOut = queue.lastIndexOf(true) + 1;
  // A brings 0.6 packets a tick to core 2, which has room and finishes them at once.
  let overtaking = 0;
  for (let n = 1; n / 0.6 <= lastOut; n++) overtaking++;
  assert.ok(Math.abs(overtaking - 600) <= 3);
  assert.deepEqual(moveEntry(s, 3, 0).last!.waiting, []);
  assert.deepEqual(moveEntry(s, 9, 2).table.map((c, i) => c - defaultTable()[i]).filter(Boolean), [1]);
});
