import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DATA, DPORT, SPORT, SUM, address, checksum, edit, fromHex, question, receive, sent, state, take, word } from "./model.ts";

const file = new URL("../../../../../../../content/systems/networks/4-transport/UDP-experiments/record.json", import.meta.url);
const record = JSON.parse(readFileSync(file, "utf8"));
const DST = "c6336435";
const hexOf = (a: string) => a.split(".").map((n) => Number(n).toString(16).padStart(2, "0")).join("");

test("the figure starts from the captured packet", () => {
  const ip = fromHex(record.packet);
  assert.deepEqual(sent(), [...ip.slice(12, 20), ...ip.slice(20)]);
  assert.equal(word(sent(), SUM), checksum(sent()));
});

test("every recorded datagram ends where Linux 6.18 put it", () => {
  assert.ok(record.cases.length > 400);
  for (const c of record.cases) {
    const p = fromHex(hexOf(c.src) + DST + c.udp);
    const r = receive(p);
    const where = `${c.src} ${c.udp}`;
    assert.equal(r.to === null ? undefined : ["anyone", "own"][r.to], c.to, where);
    if (c.to) assert.equal(Buffer.from(r.data).toString("hex"), c.data, where);
    assert.deepEqual(r.icmp ? [3, 3, c.src] : null, c.icmp, where);
    const rose = { delivered: ["InDatagrams"], elsewhere: [], source: [], length: ["InErrors"], checksum: ["InErrors", "InCsumErrors"], nobody: ["NoPorts"] }[r.why];
    assert.deepEqual(rose, c.rose, where);
  }
});

test("the states the text names", () => {
  const end = (s: string) => receive(state(s).packet);
  assert.equal(end("sent").why, "delivered");
  assert.equal(question(end("sent").data), "example.com");
  assert.equal(end("port").icmp, true);
  assert.equal(end("damage").why, "checksum");
  assert.equal(end("moved").why, "checksum");
  assert.equal(address(state("moved").packet, 0), "192.0.2.11");
  assert.equal(end("blank").to, 0);
  assert.equal(end("blank").unchecked, true);
  assert.equal(question(end("blank").data), "exbmple.com");
  assert.equal(end("forged").to, 0);
  assert.equal(address(state("forged").packet, 0), "203.0.113.66");
  assert.equal(end("taken").why, "nobody");
});

test("a sender's edits keep the checksum right, the wire's leave it", () => {
  let s = edit(state("sent"), DPORT, 80);
  assert.equal(word(s.packet, SUM), checksum(s.packet));
  s = edit(take(state("sent"), "wire"), DPORT, 80);
  assert.equal(word(s.packet, SUM), 0x5dd1);
  assert.equal(word(take(s, "sender").packet, SUM), checksum(s.packet));
  // the last byte stands alone
  assert.equal(edit(state("sent"), DATA + 28, 0x0200).packet.length, 45);
  assert.equal(word(edit(state("sent"), SPORT, 0).packet, SPORT), 0);
});

test("words that hold no name", () => {
  for (const d of [[], [1, 2, 3], new Array(29).fill(0), new Array(29).fill(255)]) assert.equal(question(d), null);
});
