// Checks the hol-loss model against an independent event-driven simulation
// (quic-http2-http3-experiments/model_reference.py, which runs RFC 9002's
// DetectAndRemoveLostPackets on every ACK and counts TCP duplicate ACKs), and
// checks the head-of-line properties the note states.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/hol-loss/model.ts");
const r = await load("components/hol-loss/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const close = (a, b) => Math.abs(a - b) < 1e-6;

test("matches the event-driven reference simulation", () => {
  const cases = JSON.parse(readFileSync(path.join(here, "hol-loss.fixture.json"), "utf8"));
  assert.ok(cases.length >= 200);
  const rules = new Set();
  for (const c of cases) {
    const got = m.simulate(c.proto, c.config);
    const tag = `${c.proto} ${JSON.stringify(c.config)}`;
    assert.equal(got.rule, c.rule, tag);
    rules.add(c.rule);
    if (c.detectAt === null) assert.equal(got.detectAt, null, tag);
    else assert.ok(close(got.detectAt, c.detectAt), `${tag}: detect ${got.detectAt} vs ${c.detectAt}`);
    if (c.retransmitAt !== null) assert.ok(close(got.retransmitAt, c.retransmitAt), `${tag}: retransmit`);
    got.pkts.forEach((p, i) => {
      assert.ok(close(p.arrived, c.arrived[i]), `${tag} pkt ${i} arrived ${p.arrived} vs ${c.arrived[i]}`);
      assert.ok(close(p.delivered, c.delivered[i]), `${tag} pkt ${i} delivered ${p.delivered} vs ${c.delivered[i]}`);
    });
  }
  // The fixture exercises every detection rule.
  for (const rule of ["dupack", "packet", "time", null]) assert.ok(rules.has(rule), String(rule));
});

test("interleaved streams: TCP holds every stream, QUIC only the lossy one", () => {
  for (const rtt of r.RTTS) {
    for (let drop = 0; drop < 27; drop++) {
      const c = r.config({ rtt, sched: "interleaved", drop });
      const tcp = m.simulate("tcp", c);
      const quic = m.simulate("quic", c);
      const lossy = m.streamOf(drop, c).stream;
      for (const s of quic.streams) assert.equal(s.held > 0, s.stream === lossy, `quic rtt ${rtt} drop ${drop}`);
      // Every stream with a packet after the hole waits under TCP.
      for (const s of tcp.streams) {
        const after = tcp.pkts.some((p) => p.stream === s.stream && p.i > drop);
        assert.equal(s.held > 0, after, `tcp rtt ${rtt} drop ${drop} stream ${s.stream}`);
      }
      // The lost stream waits as long under both transports.
      assert.ok(close(tcp.streams[lossy].end, quic.streams[lossy].end) || quic.rule === "time");
    }
  }
});

test("no loss: identical delivery, nothing held, end = n packets + one way", () => {
  const c = r.config({ rtt: 50, sched: "sequential", drop: null });
  for (const proto of ["tcp", "quic"]) {
    const res = m.simulate(proto, c);
    assert.equal(res.detectAt, null);
    assert.ok(res.streams.every((s) => s.held === 0));
    assert.ok(close(res.end, 30 * r.TX_MS + 25));
  }
});

test("the stall of the lossy stream is about one RTT plus the detection delay", () => {
  // Fast retransmit: detection at the third later ACK, so the hole stays open
  // from the next packet's arrival until the retransmission arrives:
  // (L+3)tx + tx + rtt  (detect) + tx + rtt/2 (arrive) - ((L+1)tx + tx + rtt/2).
  const c = r.config({ rtt: 50, sched: "interleaved", drop: 7 });
  const tcp = m.simulate("tcp", c);
  const holdNext = tcp.pkts[8].delivered - tcp.pkts[8].arrived;
  assert.ok(close(holdNext, 50 + 3 * r.TX_MS), `${holdNext}`);
  // RFC 9002's time threshold is earlier than three packets at a 20 ms RTT and 1 ms packets:
  // 9/8 * 21 = 23.625 ms after sending, against 4 + 20 = 24 ms.
  const q = m.detection("quic", 7, r.config({ rtt: 20, sched: "interleaved", drop: 7 }));
  assert.equal(q.rule, "time");
  assert.ok(close(q.at, 7 + 23.625));
});

test("render: the figure renders disabled, twice on a page, with the readout's numbers", () => {
  const html = r.render({});
  assert.match(html, /<figure class="hl"/);
  assert.ok(!/<button(?![^>]*disabled)[^>]*>/.test(html), "every button starts disabled");
  assert.equal((html.match(/class="hl-pkt/g) ?? []).length, 30);
  assert.match(html, /Packet 8 \(stream B\) lost/);
  assert.ok(!/id="/.test(html), "no page-global ids");
  const none = r.render({ drop: "none" });
  assert.match(none, /No packet lost/);
  const seq = r.render({ sched: "sequential", rtt: 100, drop: 12 });
  assert.match(seq, /data-sched="sequential"/);
  assert.match(seq, /data-drop="11"/);
});
