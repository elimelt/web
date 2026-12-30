import assert from "node:assert/strict";
import { test } from "node:test";
import { CORES, KEY, SERVER, best, entryOf, flowHash, handled, loads, moveEntry, named, opening, parseEnd, toeplitz } from "./model.ts";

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

test("the text's states are what the text says of them", () => {
  assert.deepEqual(loads(named("solved")), [15, 95, 95, 20]);
  // two presses, one on each of two entries, get there
  const pressed = [0x9, 0xd].reduce((s, e) => moveEntry(s, e, (s.table[e] + 1) % CORES), opening());
  assert.deepEqual(pressed.table, named("solved").table);

  const big = named("big");
  assert.deepEqual(loads(big), [35, 95, 130, 35]);
  assert.deepEqual(big.flows.filter((f) => big.table[entryOf(f)] === 2).map((f) => f.name), ["A"]);
  assert.equal(handled(loads(big)), best(big.flows));

  const port = named("port");
  assert.equal(entryOf(port.flows[0]), 0);
  assert.equal(port.table[0], 0);
  assert.equal(entryOf(opening().flows[0]), 9);
});

test("an entry takes all of its flows along, and only the entry changes", () => {
  const s = moveEntry(opening(), 5, 3);
  assert.deepEqual(s.last, { entry: 5, from: 1, to: 3, flows: ["B", "E"] });
  assert.deepEqual(s.table.map((c, i) => c - opening().table[i]).filter(Boolean), [2]);
  assert.deepEqual(moveEntry(opening(), 0, 1).last!.flows, []);
});
