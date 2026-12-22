// Checks the ACK clock ladder's simulation against a separate Python
// discrete-event simulation (ack-clock-ladder.gen.py, whose output is
// ack-clock-ladder.fixture.json): every event time of every segment and ACK
// in 24 configurations. Then checks the closed forms the ACK-clocking note
// states: 1.2 ms spacing, throughput min(W/RTT, C), the standing queue of a
// window larger than the bandwidth-delay product, and a burst of k segments
// after k held ACKs are released together.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/ack-clock-ladder/model.ts");
const r = await load("components/ack-clock-ladder/render.ts");
const cases = JSON.parse(readFileSync(new URL("./ack-clock-ladder.fixture.json", import.meta.url)));
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

test("every event time matches the Python simulation", () => {
  assert.equal(cases.length, 24);
  for (const c of cases) {
    const t = m.simulate(c.config);
    const name = JSON.stringify(c.config);
    assert.equal(t.segs.length, c.segs.length, `${name}: segments`);
    assert.equal(t.acks.length, c.acks.length, `${name}: ACKs`);
    t.segs.forEach((s, i) => {
      const ref = c.segs[i];
      assert.equal(s.k, ref[0]);
      ["release", "sendStart", "atRouter", "depStart", "depEnd", "atRecv"].forEach((f, j) => assert.ok(near(s[f], ref[j + 1]), `${name} seg ${s.k} ${f}: ${s[f]} vs ${ref[j + 1]}`));
    });
    t.acks.forEach((a, i) => {
      const ref = c.acks[i];
      assert.equal(a.n, ref[0]);
      ["sent", "atRouter", "released", "atSender"].forEach((f, j) => assert.ok(near(a[f], ref[j + 1]), `${name} ack ${a.n} ${f}`));
      assert.equal(a.held, ref[5]);
    });
  }
});

test("after the first window, segments arrive one bottleneck packet time (1.2 ms) apart", () => {
  assert.ok(near(m.TX_SEG_BN, 1.2));
  for (const window of [10, 20, 40]) {
    const t = m.simulate({ window, delayed: false, hold: null });
    assert.ok(near(m.readout(t).spacing, 1.2), `W=${window}`);
    // Within each round, consecutive arrivals are exactly 1.2 ms apart.
    const after = t.segs.filter((s) => s.k > window && s.atRecv);
    for (let i = 1; i < after.length; i++) {
      const gap = after[i].atRecv - after[i - 1].atRecv;
      assert.ok(near(gap, 1.2) || gap > 1.2, `W=${window} gap ${gap}`);
    }
  }
});

test("rate is min(W/RTT, C): a small window repeats every base RTT, a large one sends every 1.2 ms", () => {
  const small = m.simulate({ window: 10, delayed: false, hold: null });
  // The first window leaves as one burst; from the second on, each segment follows its predecessor by one RTT.
  for (const s of small.segs.filter((x) => x.k > 10)) {
    const later = small.segs.find((x) => x.k === s.k + 10);
    if (later) assert.ok(near(later.sendStart - s.sendStart, m.BASE_RTT), `seg ${s.k}`);
  }
  const big = m.simulate({ window: 40, delayed: false, hold: null });
  const steady = big.segs.filter((s) => s.k > 80);
  for (let i = 1; i < steady.length; i++) assert.ok(near(steady[i].sendStart - steady[i - 1].sendStart, 1.2));
  assert.ok(near(m.readout(big).predicted, 10));
  assert.ok(near(m.readout(small).predicted, (10 * 12000) / (m.BASE_RTT * 1000)));
});

test("a window above the bandwidth-delay product leaves W minus the pipe at the router (about 7 segments, 8 ms)", () => {
  assert.ok(near(m.BDP_SEGMENTS, 400 / 12, 1e-9));
  const t = m.simulate({ window: 40, delayed: false, hold: null });
  // Little's law: segments elsewhere in the loop = (RTT minus the bottleneck service time) / 1.2 ms.
  const pipe = (m.BASE_RTT - m.TX_SEG_BN) / m.TX_SEG_BN;
  const mean = m.queueMean(t, 80, 130);
  assert.ok(Math.abs(mean - (40 - pipe)) < 0.05, `mean ${mean} vs ${40 - pipe}`);
  // The note's round figures: about 7 segments, about 8 ms of queueing.
  assert.ok(Math.round(40 - m.BDP_SEGMENTS) === 7 && Math.abs(mean * 1.2 - 8) < 0.5);
  // Smaller windows leave no standing queue.
  assert.ok(m.queueMean(m.simulate({ window: 20, delayed: false, hold: null }), 80, 130) < 1);
});

test("releasing k held ACKs together sends k segments at the access rate and queues k at the router", () => {
  for (const [a, b] of [[3, 8], [2, 9], [4, 6], [12, 19], [22, 23]]) {
    const k = b - a + 1;
    const t = m.simulate({ window: 10, delayed: false, hold: [a, b] });
    const burst = m.readout(t).burst;
    assert.equal(burst.acks, k);
    assert.equal(burst.segments, k);
    assert.ok(near(burst.gap, m.TX_SEG_ACCESS));
    assert.equal(burst.peak, k);
    // The router re-spaces the burst: its segments leave 1.2 ms apart.
    const sent = t.segs.filter((s) => t.acks.some((x) => x.held && x.atSender === s.release));
    assert.equal(sent.length, k);
    for (let i = 1; i < sent.length; i++) assert.ok(near(sent[i].depStart - sent[i - 1].depStart, 1.2));
  }
});

test("with delayed ACKs each ACK covers two segments and releases two", () => {
  const t = m.simulate({ window: 10, delayed: true, hold: null });
  assert.ok(t.acks.every((a) => a.n % 2 === 0));
  for (const a of t.acks) {
    if (!a.atSender || a.atSender > m.HORIZON) continue;
    assert.equal(t.segs.filter((s) => s.release === a.atSender).length, 2);
  }
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render();
  assert.match(html, /^<figure class="ack-clock-ladder">/);
  for (const c of html.match(/<(button|input|select)[^>]*>/g)) assert.match(c, /disabled/);
  assert.match(html, /1\.20 ms apart/);
  assert.equal((html.match(/class="ack-clock-ladder-ack"/g) || []).length, m.simulate({ window: 10, delayed: false, hold: null }).acks.filter((a) => a.sent <= m.HORIZON).length);
});
