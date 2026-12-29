import assert from "node:assert/strict";
import { test } from "node:test";
import { crc_hqx } from "./reference.ts";
import * as m from "./model.ts";
import { result, verdict } from "./render.ts";

let seed = 7;
const rand = (n: number) => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) % n;
const at = (word: number, bit: number) => word * 16 + 15 - bit;

test("the captured checksum is what the sum rule fills in", () => {
  assert.deepEqual(m.sent("sum"), m.HEADER);
  assert.equal(m.total(m.HEADER), 0xffff);
});

test("exactly one filling of the check bits divides evenly", () => {
  const w = m.sent("crc");
  assert.equal(m.remainder(w), 0);
  assert.equal(crc_hqx(w), 0);
  let n = 0;
  for (let v = 0; v < 65536; v++) if (m.remainder(w.map((x, i) => (i === 5 ? v : x))) === 0) n++;
  assert.equal(n, 1);
});

test("remainders match a table-driven CRC, sums match integers mod 65535", () => {
  for (let t = 0; t < 500; t++) {
    const words = Array.from({ length: 10 }, () => rand(65536));
    assert.equal(m.remainder(words), crc_hqx(words));
    const s = words.reduce((a, b) => a + b, 0);
    assert.equal(m.total(words), s === 0 ? 0 : s % 65535 || 65535);
  }
});

test("sum: every single flip is noticed; a pair passes only in one column, in opposite directions", () => {
  const bits = m.HEADER.flatMap((w) => [...w.toString(2).padStart(16, "0")].map(Number));
  let pass = 0;
  for (let a = 0; a < 160; a++) {
    assert.ok(!m.judge("sum", new Set([a])).accepted);
    for (let b = a + 1; b < 160; b++) {
      const ok = m.judge("sum", new Set([a, b])).accepted;
      assert.equal(ok, a % 16 === b % 16 && bits[a] !== bits[b]);
      if (ok) pass++;
    }
  }
  assert.equal(pass, 274);
  assert.equal((160 * 159) / 2, 12720);
});

test("sum: the first challenge has exactly the answers the text gives", () => {
  const wins = [];
  for (let i = 0; i < 160; i++) if (m.judge("sum", m.toggle(m.state("sum", "astray"), [i])).accepted) wins.push(i);
  assert.deepEqual(wins, [at(9, 0), at(1, 0), at(2, 0), at(7, 0)].sort((a, b) => a - b));
});

test("crc: no error of 1 to 3 flips passes, and the 4-flip ones are counted", () => {
  const p = Array.from({ length: 160 }, (_, i) => m.remainder(m.damage(Array(10).fill(0), [i])));
  assert.equal(new Set(p).size, 160);
  const where = new Map(p.map((r, i) => [r, i]));
  let four = 0;
  for (let a = 0; a < 160; a++) {
    assert.notEqual(p[a], 0);
    for (let b = a + 1; b < 160; b++) {
      assert.equal(where.get(p[a] ^ p[b]), undefined, "three flips");
      for (let c = b + 1; c < 160; c++) if ((where.get(p[a] ^ p[b] ^ p[c]) ?? -1) > c) four++;
    }
  }
  console.log("4-flip errors that pass the CRC:", four, "of", (160 * 159 * 158 * 157) / 24);
});

test("crc: every burst within 16 bits is noticed", () => {
  for (let start = 0; start < 160; start++) for (let t = 0; t < 400; t++) {
    const flips = new Set([start]);
    for (let j = 1; j < 16; j++) if (start + j < 160 && rand(2)) flips.add(start + j);
    assert.ok(!m.judge("crc", flips).accepted);
  }
});

test("crc: accepted exactly when the flips are copies of G", () => {
  for (let t = 0; t < 2000; t++) {
    let flips = new Set<number>();
    const starts = new Set(Array.from({ length: 1 + rand(8) }, () => rand(144)));
    for (const s of starts) flips = m.toggle(flips, m.stamp(s));
    const j = m.judge("crc", flips);
    assert.ok(j.accepted);
    assert.deepEqual(j.starts, [...starts].sort((a, b) => a - b));
    const odd = m.toggle(flips, [rand(160)]);
    assert.equal(m.judge("crc", odd).accepted, false);
    assert.equal(m.copies(odd), null);
  }
});

test("crc: flipping what the remainder shows in the last word always gets in", () => {
  for (let t = 0; t < 500; t++) {
    const flips = new Set(Array.from({ length: 1 + rand(6) }, () => rand(160)));
    const r = m.judge("crc", flips).value;
    const fix = Array.from({ length: 16 }, (_, b) => b).filter((b) => (r >> b) & 1).map((b) => at(9, b));
    assert.ok(m.judge("crc", m.toggle(flips, fix)).accepted);
  }
});

test("the named states do what the text says", () => {
  const read = (rule: m.Rule, s: string) => Object.fromEntries(m.misread(m.sent(rule), m.judge(rule, m.state(rule, s)).words).map((x) => [x.name, x.now]));
  assert.ok(!m.judge("sum", m.state("sum", "astray")).accepted);
  assert.deepEqual(read("sum", "astray"), { Destination: "172.16.5.11" });
  for (const s of ["length", "swap", "sent"]) assert.ok(m.judge("sum", m.state("sum", s)).accepted, s);
  assert.deepEqual(read("sum", "length"), { "Total length": "568 bytes", Destination: "172.16.5.11" });
  assert.deepEqual(read("sum", "swap"), { Source: "172.16.5.10", Destination: "172.16.5.1" });
  for (const s of ["length", "swap"]) assert.ok(!m.judge("crc", m.state("crc", s)).accepted, s);
  for (const s of ["shape", "forced"]) assert.ok(m.judge("crc", m.state("crc", s)).accepted, s);
  for (const s of ["length", "swap", "shape", "forced"]) console.log(s, m.state("crc", s).size, m.judge("crc", m.state("crc", s)).starts.length, read("crc", s));
});

const says = (rule: m.Rule, flips: Set<number>, shape = false) => verdict(rule, flips, m.judge(rule, flips), shape);

test("a header that passes the sum but breaks the version or the length is not called deliverable", () => {
  assert.match(says("sum", new Set([at(0, 8), at(1, 8)])), /Accepted.*16 bytes.*drop/);
  assert.match(says("sum", new Set([at(0, 14), at(1, 14)])), /Accepted.*version now says 0.*drop/);
  assert.match(says("sum", new Set([at(0, 9), at(2, 9)])), m.judge("sum", new Set([at(0, 9), at(2, 9)])).accepted ? /more than these ten/ : /Rejected/);
  assert.doesNotMatch(says("sum", m.state("sum", "length")), /though/);
});

test("the total in the verdict is the damage plus 0xffff, wrapped", () => {
  assert.match(says("sum", m.state("sum", "astray")), /adds 1 to the total, which comes out as 0x0001 instead of 0xffff/);
  assert.match(says("sum", new Set([at(0, 8)])), /takes 256 off the total, which comes out as 0xfeff/);
});

test("crc: with damage already there, copies of G never change the remainder, and the figure says so", () => {
  const base = m.state("crc", "length");
  for (let s = 0; s < 160; s++) assert.equal(m.judge("crc", m.toggle(base, m.stamp(s))).value, 0xaefd);
  assert.match(says("crc", base, true), /copies of G can’t change it/);
  assert.match(says("crc", m.state("crc", "shape"), true), /Accepted/);
});

test("crc: the 12 flips are 47 copies, and a header of zeros divides evenly", () => {
  const f = m.state("crc", "forced");
  assert.deepEqual([f.size, m.judge("crc", f).starts.length], [12, 47]);
  assert.equal(m.remainder(Array(10).fill(0)), 0);
});

test("the row under the sum shows each column's change, and a single 0 when nothing changes", () => {
  const row = (s: string) => result("sum", m.judge("sum", m.state("sum", s)));
  assert.deepEqual(row("astray"), [...Array(15).fill(""), "+1"]);
  for (const s of ["length", "swap", "sent"]) assert.deepEqual(row(s), [...Array(15).fill(""), "0"], s);
});
