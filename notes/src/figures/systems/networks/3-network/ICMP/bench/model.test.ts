import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { HOPS, MAX, MIN, STEP, TTLS, answer, bracket, hop, learn, parse, quote, send, type Probe } from "./model.ts";
import { bracketText, render, saidHtml } from "./render.ts";

const raw = new URL("../../../../../../../content/systems/networks/3-network/ICMP-experiments/raw/bench.json.gz", import.meta.url);
const packets = gunzipSync(readFileSync(raw)).toString().split("\n").map((l) => JSON.parse(l) as { kind: "udp" | "echo"; ttl: number; size: number; df: number; mute: number; reply: string | null });

test("every setting the bench offers was sent once", () => {
  const keys = new Set(packets.map((p) => [p.kind, p.ttl, p.size, p.df, p.mute].join()));
  assert.equal(packets.length, 2 * TTLS.length * ((MAX - MIN) / STEP + 1) * 2 * 2);
  assert.equal(keys.size, packets.length);
});

test("what the bench says is what the captured packet says, for all of them", () => {
  for (const r of packets) {
    const p: Probe = { kind: r.kind, ttl: r.ttl, size: r.size, df: !!r.df, quiet: !!r.mute };
    const a = answer(p);
    const at = JSON.stringify(p);
    if (!r.reply) {
      assert.equal(a, null, at);
      continue;
    }
    const b = Buffer.from(r.reply, "hex");
    const icmp = b.subarray(20);
    assert.ok(a, at);
    assert.deepEqual([a.from, a.type, a.code], [[...b.subarray(12, 16)].join("."), icmp[0], icmp[1]], at);
    if (a.type === 3 && a.code === 4) assert.equal(a.mtu, icmp.readUInt16BE(6), at);
    const q = quote(p, a);
    if (a.type === 0) {
      assert.equal(q, null);
      continue;
    }
    const inner = icmp.subarray(8);
    assert.deepEqual(q, { bytes: inner.length, length: inner.readUInt16BE(2), ttl: inner[8], piece: !!(inner[6] & 0x20) }, at);
    assert.equal(b.length, 28 + q!.bytes);
  }
});

test("each router answers from its own place, and names are learned only from answers", () => {
  const shots = parse("ttl=1,2,3,4").map(send);
  assert.deepEqual(shots.map((s) => hop(s.answer!)), [1, 2, 3, HOPS]);
  assert.deepEqual(learn(shots.slice(2, 3)).names, [null, null, "10.0.23.3"]);
  assert.deepEqual(learn(parse("ttl=1,2,3,4 quiet").map(send)).names, ["10.0.1.254", null, "10.0.23.3"]);
});

test("a search by halves finds the silent path's size in seven probes", () => {
  const sizes: number[] = [MAX];
  let [lo, hi] = [MIN, MAX];
  assert.equal(send({ kind: "udp", ttl: 64, size: MAX, df: true, quiet: true }).answer, null);
  while (hi - lo > STEP) {
    const mid = MIN + Math.floor((lo + hi - 2 * MIN) / 2 / STEP) * STEP;
    sizes.push(mid);
    if (answer({ kind: "udp", ttl: 64, size: mid, df: true, quiet: true })) lo = mid;
    else hi = mid;
  }
  assert.deepEqual(sizes, [1500, 780, 1140, 1320, 1220, 1260, 1240]);
  const known = learn(parse(`size=${sizes} df quiet`).map(send));
  assert.deepEqual(bracket(known.sizes), [1240, 1260]);
  assert.match(bracketText(known), /takes 1,240 bytes, and not 1,260/);
});

test("the opening markup already shows a probe that died at router 3", () => {
  const html = render();
  assert.match(html, /Time exceeded<\/b> from 10\.0\.23\.3/);
  assert.doesNotMatch(html, /10\.0\.12\.2|10\.0\.1\.254/);
  assert.match(saidHtml(send({ kind: "udp", ttl: 3, size: 1500, df: false, quiet: false })), /1,396-byte piece/);
});
