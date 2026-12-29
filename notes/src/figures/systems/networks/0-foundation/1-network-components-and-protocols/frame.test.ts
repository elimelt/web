import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FIRST_CABLE, FRAMES } from "./frames.ts";
import { FIRST, TABLES, hand, open, parse, type Id } from "./FrameOpen/model.ts";

const at = "../../../../../../content/systems/networks/0-foundation/1-network-components-and-protocols-experiments/frames.json";
const rec = JSON.parse(readFileSync(new URL(at, import.meta.url), "utf8"));
const ORDER = ["dns", "web", "ping", "tunnel", "arp"];

test("each frame finds its readers, and every byte has exactly one", () => {
  const paths = FRAMES.map((f) => open(f).map((l) => l.id).join(" "));
  assert.deepEqual(paths, ["ethernet ipv4 udp dns", "ethernet ipv4 tcp web", "ethernet ipv4 icmp", "ethernet ipv4 udp vxlan ethernet ipv4 udp dns", "ethernet arp"]);
  for (const f of FRAMES) {
    const layers = open(f);
    layers.slice(1).forEach((l, i) => assert.equal(l.start, layers[i].start + layers[i].header));
    if (layers.at(-1)!.id !== "icmp") assert.equal(layers.at(-1)!.start + layers.at(-1)!.header, f.length);
  }
});

test("padding after an IP packet belongs to nobody", () => {
  const layers = open([...FRAMES[2], ...new Array(10).fill(0)]);
  assert.equal(layers.at(-1)!.end, FRAMES[2].length);
});

test("the wrong readers refuse for the reason Linux counted", () => {
  const WHY: Record<string, { counter: string | null; says: RegExp }> = {
    ARP: { counter: null, says: /length of an Ethernet address/ },
    IPv4: { counter: "IpInHdrErrors", says: /version/ },
    ICMP: { counter: "IcmpInCsumErrors", says: /checksum/ },
    TCP: { counter: "TcpInErrs", says: /own header/ },
    UDP: { counter: "UdpInErrors", says: /length of the message/ },
    VXLAN: { counter: "UdpInDatagrams", says: /network, 256/ },
  };
  let seen = 0;
  for (const h of rec.handed) {
    const why = WHY[h.to];
    if (!why) continue;
    seen++;
    const f = FRAMES[ORDER.indexOf(h.frame)];
    const k = h.to === "ARP" || h.to === "IPv4" ? 0 : h.to === "VXLAN" ? 2 : 1;
    const r = hand(open(f), f, k, h.to.toLowerCase() as Id);
    assert.equal(r.ok, false, `${h.frame} to ${h.to}`);
    assert.match(r.says, why.says);
    assert.deepEqual(h.answers, []);
    // Of the datagram handed to VXLAN nothing reached the network inside: one delivery, the outer one.
    if (h.to === "VXLAN") assert.equal(h.counted.IpInDelivers, 1);
    if (why.counter) assert.equal(h.counted[why.counter], 1); else assert.deepEqual(h.counted, {});
    // Linux counts a bad TCP or UDP checksum apart, and here it was not that.
    assert.equal(h.counted.TcpInCsumErrors ?? h.counted.UdpInCsumErrors, undefined);
  }
  assert.equal(seen, 14);
});

test("at every step only the named reader accepts the bytes", () => {
  for (const f of FRAMES) {
    const layers = open(f);
    layers.forEach((l, k) => {
      const next = l.reading.next;
      if (!next) return;
      for (const [value, id] of TABLES[next.table]) {
        const r = hand(layers, f, k, id);
        assert.equal(r.ok, value === next.value, `${id}: ${r.says}`);
        assert.doesNotMatch(r.says, /undefined|NaN/);
        if (r.bad) assert.ok(r.bad[0] + r.bad[1] <= l.end - l.start - l.header);
      }
    });
  }
});

test("one changed bit is refused where a checksum covers it", () => {
  const f = [...FRAMES[0]];
  f[30] ^= 1;
  assert.throws(() => open(f), /doesn’t add up/);
  f[30] ^= 1;
  f[60] ^= 1;
  assert.throws(() => open(f), /checksum/);
});

test("the router changed the two card addresses, the TTL and the checksum", () => {
  const diff = FIRST_CABLE.flatMap((b, i) => (b === FRAMES[0][i] ? [] : [i]));
  assert.deepEqual(diff, [...Array(12).keys(), 22, 24]);
  assert.deepEqual([FIRST_CABLE[22], FRAMES[0][22]], [64, 63]);
});

test("states named in the text", () => {
  assert.deepEqual(parse("1 2 tcp", FRAMES), { frame: 0, open: 2, wrong: "tcp" });
  assert.equal(parse("4 all", FRAMES).open, 8);
  assert.equal(parse("4 4", FRAMES).open, 5);
  // TCP's header length falls on a byte of the DNS question, and that byte is 0.
  assert.equal(hand(open(FRAMES[0]), FRAMES[0], 1, "tcp").bad![0], 12);
  assert.equal(FRAMES[0][34 + 12], 0);
});

test("a frame opens where it asks something no earlier frame asked", () => {
  const asked = new Set<string>();
  FRAMES.forEach((f, i) => {
    const layers = open(f);
    const keys = layers.map((l) => l.reading.next && `${l.reading.next.table} ${l.reading.next.value}`);
    keys.slice(0, FIRST[i] - 1).forEach((k) => assert.ok(k && asked.has(k), `frame ${i + 1}: ${k}`));
    assert.ok(!asked.has(keys[FIRST[i] - 1]!), `frame ${i + 1} opens on an old question`);
    keys.forEach((k) => k && asked.add(k));
  });
});

test("a number quoted from the bytes is given as it stands there too", () => {
  const says = (frame: number, k: number, id: Id) => hand(open(FRAMES[frame]), FRAMES[frame], k, id).says;
  assert.match(says(0, 0, "arp"), /finds 91 \(5b\)/);
  assert.match(says(1, 1, "udp"), /\([0-9a-f]{2} [0-9a-f]{2}\)/);
});
