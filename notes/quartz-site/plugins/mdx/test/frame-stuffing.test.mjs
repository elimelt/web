// Checks the framing figure's model against independent references: COBS
// encodings from the `cobs` package on PyPI, PPP byte stuffing and HDLC bit
// stuffing from the Python harness beside the note (itself checked against
// RFC 1662's examples), and FCS-16 from a port of RFC 1662 appendix C. The
// vectors are in frame-stuffing.fixture.json, written by make_fixture.py.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/frame-stuffing/model.ts");
const r = await load("components/frame-stuffing/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const { cases } = JSON.parse(readFileSync(path.join(here, "frame-stuffing.fixture.json"), "utf8"));
const bytes = (hex) => (hex.match(/../g) || []).map((h) => parseInt(h, 16));
const hexOf = (arr) => arr.map((b) => b.toString(16).padStart(2, "0")).join("");
const vals = (cells) => cells.map((c) => c.v);

test("COBS matches the cobs package and decodes back", () => {
  for (const c of cases) {
    const d = bytes(c.data);
    const enc = vals(m.cobsEncode(d));
    assert.equal(hexOf(enc), c.cobs, c.data.slice(0, 20));
    assert.ok(!enc.includes(0));
    assert.deepEqual(m.cobsDecode(enc), d);
  }
});

test("PPP stuffing matches the reference for ACCM 0 and the default map", () => {
  for (const c of cases) {
    const d = bytes(c.data);
    for (const [accm, want] of [[0, c.ppp0], [m.ACCM_DEFAULT, c.pppdef]]) {
      const enc = vals(m.pppStuff(d, accm));
      assert.equal(hexOf(enc), want);
      assert.ok(!enc.includes(0x7e));
      assert.deepEqual(m.pppUnstuff(enc), d);
    }
  }
  // RFC 1662 section 4.2
  assert.deepEqual(vals(m.pppStuff([0x7e])), [0x7d, 0x5e]);
  assert.deepEqual(vals(m.pppStuff([0x7d])), [0x7d, 0x5d]);
  assert.deepEqual(vals(m.pppStuff([0x01], m.ACCM_DEFAULT)), [0x7d, 0x21]);
});

test("HDLC bit stuffing matches the reference and never sends six 1s", () => {
  let n = 0;
  for (const c of cases) {
    if (c.hdlc === null) continue;
    const d = bytes(c.data);
    const bits = vals(m.hdlcStuff(d));
    assert.equal(bits.join(""), c.hdlc);
    assert.ok(!bits.join("").includes("111111"));
    assert.deepEqual(m.hdlcUnstuff(bits), d);
    n++;
  }
  assert.ok(n > 100);
  // Peterson and Davie's example: 01111110 goes out as 011111010.
  assert.equal(vals(m.hdlcStuff([0x7e])).join(""), "011111010");
});

test("FCS-16 matches RFC 1662 appendix C and its good final value", () => {
  for (const c of cases) assert.equal(m.fcs16(bytes(c.data)), c.fcs16);
  for (const c of cases.slice(0, 40)) assert.equal(m.fcs16(m.withFcs(bytes(c.data))), m.FCS_GOOD);
});

test("payload text parses escapes and round-trips through formatPayload", () => {
  assert.deepEqual(m.parsePayload("a\\x7e\\\\").bytes, [0x61, 0x7e, 0x5c]);
  assert.deepEqual(m.parsePayload("é").bytes, [0xc3, 0xa9]);
  assert.equal(m.parsePayload("x".repeat(40)).truncated, true);
  for (const p of m.PAYLOADS) assert.deepEqual(m.parsePayload(m.formatPayload(p.bytes)).bytes, p.bytes);
});

test("overhead counts agree with the worst cases", () => {
  const [ppp, , , len] = m.encodeAll(Array(8).fill(0x7e), 0);
  assert.equal(ppp.stuffing, 8);
  assert.equal(len.stuffing, 2);
  const all = m.encodeAll(Array(8).fill(0xff), 0);
  assert.equal(all[1].stuffing, Math.floor(64 / 5));
  // a zero in the payload costs COBS nothing beyond its first code byte
  assert.equal(m.encodeAll([1, 0, 2, 0, 3], 0)[2].stuffing, 1);
  for (const p of m.PAYLOADS) for (const e of m.encodeAll(p.bytes, m.ACCM_DEFAULT)) assert.deepEqual(e.decoded, p.bytes);
});

test("clean streams deliver every frame under every scheme", () => {
  for (const s of ["ppp", "cobs", "length"]) {
    const { delivered, segs } = r.resyncState(s, new Set());
    assert.equal(delivered, 4, s);
    assert.equal(segs.length, 4, s);
  }
});

test("one bit error costs PPP and COBS one frame, and the length prefix all of them", () => {
  for (const s of ["ppp", "cobs"]) {
    const wire = m.stream(s, m.STREAM_PAYLOADS);
    for (let i = 0; i < wire.length; i++) {
      const { delivered, segs } = r.resyncState(s, new Set([i]));
      // Damaging a delimiter merges two frames; anything else loses one.
      const lost = wire[i].frame < 0 && i > 0 && i < wire.length - 1 ? 2 : 1;
      assert.ok(delivered >= 4 - lost, `${s} byte ${i}`);
      assert.ok(!segs.some((g) => g.status === "wrong"));
    }
  }
  const { delivered, segs } = r.resyncState("length", r.defaultFlips("length"));
  assert.equal(delivered, 0);
  assert.equal(segs.at(-1).status, "incomplete");
  assert.ok(segs.at(-1).waiting > 0);
  for (const s of ["ppp", "cobs"]) assert.equal(r.resyncState(s, r.defaultFlips(s)).delivered, 3);
});

test("renders finished figures with controls disabled, twice on a page", () => {
  for (const html of [r.render({}), r.render({ preset: "resync", scheme: "length" }), r.render({ preset: "resync", scheme: "ppp" })]) {
    assert.ok(!/<(button|input)(?![^>]*disabled)/.test(html));
    assert.ok(!/ id="/.test(html), "no page-global ids");
  }
  const enc = r.render({ payload: "ipv4" });
  assert.match(enc, /data-scheme="hdlc"/);
  assert.match(enc, /fs-k-codez/);
  assert.match(r.render({ preset: "resync" }), /Delivered 0 of 4 frames/);
});
