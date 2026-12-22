// Checks the Chandy-Lamport channels model over thousands of random schedules
// (random sends, records and deliveries until the snapshot completes). With
// FIFO channels the recorded cut must pass the vector-clock consistency test
// that SnapshotCut uses (Babaoglu and Marzullo), computed here from the run,
// and the recorded balances plus channel states must equal the conserved
// total. Without FIFO, random search must find schedules that break each.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/chandy-lamport-channels/model.ts");
const sc = await load("components/snapshot-cut/model.ts");

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Runs a random schedule to completion, keeping vector clocks of every event on the side. */
function randomRun(seed, fifo) {
  const r = rng(seed);
  let s = m.initial(fifo);
  const n = m.PROCS;
  const vc = Array.from({ length: n }, () => [new Array(n).fill(0)]);
  const sendClock = new Map();
  const recordAfter = 2 + Math.floor(r() * 10);
  for (let step = 0; step < 400 && !m.complete(s); step++) {
    const options = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j && m.canSend(s, i, j) && r() < 0.5) options.push({ kind: "send", from: i, to: j });
    if (step >= recordAfter) for (let p = 0; p < n; p++) if (m.canRecord(s, p) && r() < 0.15) options.push({ kind: "record", p });
    s.queues.forEach((q, ch) => q.forEach((_, k) => m.canDeliver(s, ch, k) && options.push({ kind: "deliver", ch, index: k })));
    // Make sure a snapshot starts and the run drains.
    if (step === recordAfter && !m.started(s)) options.push({ kind: "record", p: Math.floor(r() * n) });
    if (!options.length) break;
    const a = step > 200 ? options.find((o) => o.kind !== "send") ?? options[0] : options[Math.floor(r() * options.length)];
    const item = a.kind === "deliver" ? s.queues[a.ch][a.index] : null;
    const next = m.apply(s, a);
    assert.ok(next);
    if (a.kind === "send") {
      const p = a.from;
      const c = [...vc[p].at(-1)];
      c[p] += 1;
      vc[p].push(c);
      sendClock.set(next.msgs.length - 1, c);
    } else if (item && item.kind === "money") {
      const p = m.CHANNELS[a.ch][1];
      const c = [...vc[p].at(-1)];
      const sc0 = sendClock.get(item.msg);
      if (sc0) for (let i = 0; i < n; i++) c[i] = Math.max(c[i], sc0[i]);
      c[p] += 1;
      vc[p].push(c);
    }
    s = next;
  }
  return { s, vc };
}

test("FIFO: every random schedule records a consistent cut that conserves the total", () => {
  let completed = 0;
  let nonempty = 0;
  for (let seed = 1; seed <= 3000; seed++) {
    const { s, vc } = randomRun(seed, true);
    if (!m.complete(s)) continue;
    completed++;
    const cut = s.recorded.map((r) => r.events);
    assert.ok(sc.vcConsistent(vc, cut), `seed ${seed}`);
    const snap = m.snapshot(s);
    assert.ok(snap.consistent);
    assert.equal(snap.total, m.TOTAL, `seed ${seed}`);
    assert.equal(snap.missed.length, 0);
    assert.equal(snap.phantom.length, 0);
    if (snap.channels > 0) nonempty++;
    // The recorded channel state is exactly what crossed the cut.
    const crossing = s.msgs.filter((x) => (x.sendIdx === 0 || x.sendIdx <= cut[x.from]) && !(x.recvIdx !== null && x.recvIdx <= cut[x.to]));
    assert.equal(snap.channels, crossing.reduce((a, x) => a + x.amount, 0));
  }
  assert.ok(completed > 2500, `${completed} completed`);
  assert.ok(nonempty > 300, "many snapshots record money in flight");
});

test("the total is conserved by every action, snapshot or not", () => {
  for (let seed = 1; seed <= 500; seed++) {
    const { s } = randomRun(seed, seed % 2 === 0);
    assert.equal(s.balances.reduce((a, b) => a + b, 0) + m.inFlight(s), m.TOTAL);
  }
});

test("without FIFO, some schedules record an inconsistent cut and some lose money", () => {
  let orphan = 0;
  let lost = 0;
  for (let seed = 1; seed <= 3000; seed++) {
    const { s, vc } = randomRun(seed, false);
    if (!m.complete(s)) continue;
    const cut = s.recorded.map((r) => r.events);
    const snap = m.snapshot(s);
    assert.equal(snap.consistent, sc.vcConsistent(vc, cut), `seed ${seed}`);
    if (!snap.consistent) orphan++;
    if (snap.missed.length) lost++;
    // Every discrepancy is explained by orphans and by transfers recorded on a
    // channel though sent after their sender recorded (both counted twice),
    // and by transfers sent before recording that no record holds.
    const sum = (ids) => ids.reduce((a, id) => a + s.msgs[id].amount, 0);
    const extra = sum(snap.orphans) + sum(snap.phantom) - sum(snap.missed);
    assert.equal(snap.total, m.TOTAL + extra, `seed ${seed}`);
  }
  assert.ok(orphan > 0 && lost > 0, `${orphan} inconsistent, ${lost} with money missing`);
});

test("a marker that overtakes a transfer loses it", () => {
  // P1 sends to P2, records (marker queued behind the transfer), then the
  // marker is delivered first.
  let s = m.initial(false);
  const send = { kind: "send", from: 0, to: 1 };
  s = m.apply(s, send);
  s = m.apply(s, { kind: "record", p: 0 });
  const ch = m.chan(0, 1);
  const markerAt = s.queues[ch].findIndex((it) => it.kind === "marker");
  s = m.apply(s, { kind: "deliver", ch, index: markerAt });
  while (!m.complete(s)) {
    const ch2 = s.queues.findIndex((q) => q.length);
    s = m.apply(s, { kind: "deliver", ch: ch2, index: 0 });
  }
  const snap = m.snapshot(s);
  assert.ok(snap.missed.length >= 1);
  assert.ok(snap.total < m.TOTAL);
  // The same schedule is impossible with FIFO channels.
  let f = m.apply(m.apply(m.initial(true), send), { kind: "record", p: 0 });
  assert.equal(m.apply(f, { kind: "deliver", ch, index: f.queues[ch].findIndex((it) => it.kind === "marker") }), null);
});

test("render returns the finished figure with its controls disabled", async () => {
  const { render } = await load("components/chandy-lamport-channels/render.ts");
  const html = render({});
  assert.match(html, /^<figure class="chandy-lamport-channels"/);
  assert.ok(!/tabindex="0"/.test(html));
  assert.match(html, /<input type="checkbox" name="fifo" checked disabled>/);
  assert.match(html, /<button type="button" name="reset" disabled>/);
  assert.match(html, /No snapshot yet/);
  assert.match(render({ fifo: "off" }), /name="fifo" disabled>/);
});
