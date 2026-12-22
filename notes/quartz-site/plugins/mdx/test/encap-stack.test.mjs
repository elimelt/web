// Checks the encapsulation stack against frames built independently in
// Python with struct and zlib (content/.../1-network-components-and-protocols-
// encap-stack/reference.py, output committed as frames.json), and against the
// UDP note's recorded example datagram.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/encap-stack/model.ts");
const ref = JSON.parse(
  readFileSync(
    new URL("../../../../content/systems/networks/0-foundation/1-network-components-and-protocols-encap-stack/frames.json", import.meta.url),
    "utf8",
  ),
);
const hex = (bytes) => bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
const unhex = (s) => (s.match(/../g) ?? []).map((h) => parseInt(h, 16));

test("random payloads: UDP or TCP in IPv4 in Ethernet match Python byte for byte", () => {
  assert.equal(ref.random.length, 60);
  for (const r of ref.random) {
    const payload = unhex(r.payload);
    const seg = r.transport === "udp" ? m.udpDatagram(r.port, payload) : m.tcpSegment(r.port, payload);
    const frame = m.ethernetFrame(0x0800, m.ipv4Packet(r.transport === "udp" ? 17 : 6, seg));
    assert.equal(hex(frame), r.frame, `${r.transport} port ${r.port}, ${payload.length} bytes`);
  }
});

test("whole stacks built by the figure match Python", () => {
  for (const r of ref.stacks) {
    const f = m.build(r.stack.split(","), { name: r.name, path: r.path });
    assert.equal(hex(f.bytes), r.frame, `${r.stack} ${r.name} ${r.path}`);
  }
});

test("DNS over UDP reproduces the UDP note's example datagram, checksum 0x5dd1", () => {
  const q = m.dnsQuery("example.com");
  assert.equal(q.length, 29);
  const d = m.udpDatagram(53, q);
  assert.equal(hex(d.slice(0, 8)), "cb91003500255dd1");
  assert.equal(hex(d), ref.udp_note_datagram);
  const f = m.build(["dns", "udp", "ipv4", "ethernet"]);
  assert.equal(f.fields.find((x) => x.owner === "udp" && x.name === "Checksum").value, "0x5dd1");
});

test("checksums verify: a receiver's sum over header and pseudo-header is 0xffff", () => {
  const f = m.build(["http", "tcp", "ipv4", "ethernet"]);
  const ip = f.bytes.slice(14, 34);
  assert.equal(m.inetChecksum(ip), 0); // complement of 0xffff
  const tcp = f.bytes.slice(34, f.bytes.length - 4);
  const pseudo = [...m.SRC_IP, ...m.DST_IP, 0, 6, tcp.length >> 8, tcp.length & 0xff];
  assert.equal(m.inetChecksum([...pseudo, ...tcp]), 0);
  // Ethernet's CRC residue: the CRC over frame and FCS is the fixed constant.
  assert.equal(m.crc32(f.bytes), 0x2144df1c);
});

test("each layer's demultiplexing field names the layer above", () => {
  const f = m.build(["dns", "udp", "ipv4", "ethernet"]);
  const keys = f.fields.filter((x) => x.names).map((x) => [x.owner, x.name, x.start, x.names]);
  assert.deepEqual(keys, [
    ["ethernet", "EtherType", 12, "ipv4"],
    ["ipv4", "Protocol", 23, "udp"],
    ["udp", "Destination port", 36, "dns"],
  ]);
  assert.deepEqual(f.bytes.slice(12, 14), [0x08, 0x00]);
  assert.equal(f.bytes[23], 17);
  assert.deepEqual(f.overhead.map((o) => o.bytes), [8, 20, 18]);
  assert.equal(f.appBytes, 29);
  assert.equal(f.bytes.length, 75);
});

test("every byte belongs to exactly one field, and short frames are padded to 64 bytes", () => {
  for (const stack of [["ethernet"], ["ipv4", "ethernet"], ["udp", "ipv4", "ethernet"], ["dns", "tcp", "ipv4", "ethernet"], ["http", "tcp", "ipv4", "ethernet"]]) {
    const f = m.build(stack);
    const count = new Array(f.bytes.length).fill(0);
    for (const x of f.fields) for (let i = x.start; i < x.start + x.length; i++) count[i]++;
    assert.ok(count.every((c) => c === 1), stack.join("/"));
    assert.ok(f.bytes.length >= 64);
    const total = f.overhead.reduce((s, o) => s + o.bytes, 0) + f.appBytes + f.pad;
    assert.equal(total, f.bytes.length, stack.join("/"));
  }
});

test("every ordering of the blocks is accepted exactly when each field can name the layer above", () => {
  // Brute force over all ordered subsets of the six blocks, against a table
  // written from the protocol registries rather than from the model's rules.
  const names = { ethernet: ["ipv4"], ipv4: ["tcp", "udp"], udp: ["dns"], tcp: ["dns", "http"], dns: [], http: [] };
  const ids = Object.keys(names);
  let accepted = 0;
  const walk = (stack) => {
    if (stack.length) {
      const expect = stack.at(-1) === "ethernet" && stack.every((x, i) => i === 0 || names[x].includes(stack[i - 1]));
      const got = m.check(stack);
      assert.equal(got.ok, expect, stack.join("/"));
      if (!got.ok) assert.ok(got.reason.length > 20);
      if (expect) accepted++;
    }
    for (const id of ids) if (!stack.includes(id)) walk([...stack, id]);
  };
  walk([]);
  // ethernet; ipv4/eth; udp, tcp on it; dns/udp; dns/tcp; http/tcp.
  assert.equal(accepted, 7);
});

test("edits are refused with the reason for the pair they would create", () => {
  const s = ["dns", "udp", "ipv4", "ethernet"];
  const r1 = m.push(s, "tcp");
  assert.equal(r1.ok, false);
  assert.match(r1.reason, /DNS message has no field/);
  const r2 = m.remove(s, 1);
  assert.equal(r2.ok, false);
  assert.match(r2.reason, /protocol field names a transport protocol/);
  const r3 = m.move(["dns", "tcp", "ipv4", "ethernet"], 2, -1);
  assert.equal(r3.ok, false);
  assert.match(r3.reason, /^IPv4 can't move above TCP\. TCP's destination port/);
  const r4 = m.push(["udp", "ipv4", "ethernet"], "http");
  assert.match(r4.reason, /HTTP\/3/);
  assert.ok(m.remove(s, 0).ok);
});

test("TCP carries DNS with a two-byte length prefix", () => {
  const f = m.build(["dns", "tcp", "ipv4", "ethernet"]);
  assert.deepEqual(f.bytes.slice(54, 56), [0, 29]);
  assert.equal(f.appBytes, 31);
});

test("render returns the finished figure with its controls disabled", async () => {
  const { render } = await load("components/encap-stack/render.ts");
  const html = render({});
  assert.match(html, /^<figure class="encap-stack" data-stack="dns,udp,ipv4,ethernet">/);
  assert.equal((html.match(/class="encap-stack-b /g) ?? []).length, 75);
  const controls = html.match(/<(button|input)\b[^>]*>/g);
  assert.ok(controls.length >= 12);
  for (const c of controls) assert.match(c, /\sdisabled/, c);
  assert.ok(html.includes("5d</span>") && html.includes("d1</span>"));
  const http = render({ stack: "http,tcp,ipv4,ethernet" });
  assert.equal((http.match(/class="encap-stack-b /g) ?? []).length, 95);
  assert.match(render({ stack: "udp,dns" }), /data-stack="dns,udp,ipv4,ethernet"/);
});
