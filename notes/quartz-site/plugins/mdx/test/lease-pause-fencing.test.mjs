// Checks the lease pause simulation against closed forms and properties:
// the pause threshold (a pause right after a lease check lets that write
// reach storage after the successor's grant exactly when it outlasts the
// group's remaining count of the lease), the drift bound (with renewals lost,
// P1 writes past the grant only if its clock runs slower than
// (TERM - EPS) / (TERM + EPS)), and that with sequencers storage never accepts
// an older generation after a newer one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/lease-pause-fencing/model.ts");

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

const r = rng(7);
const randomSetup = (kind) => {
  const rate = Math.round((m.RATE_MIN + r() * (m.RATE_MAX - m.RATE_MIN)) * 100) / 100;
  return {
    rate,
    kind: kind ?? (r() < 0.5 ? "pause" : "partition"),
    slot: Math.floor(r() * (m.slotCount(rate) - 2)),
    duration: Math.round((m.DUR_MIN + r() * (m.DUR_MAX - m.DUR_MIN)) * 10) / 10,
    sequencers: r() < 0.5,
  };
};

test("with no fault long enough to miss a renewal, nothing changes hands", () => {
  for (const rate of [0.6, 0.8, 1, 1.2, 1.4]) {
    const run = m.simulate({ rate, kind: "pause", slot: 3, duration: 0.5, sequencers: false });
    assert.equal(run.grant2, null);
    assert.ok(run.writes.every((w) => w.from === 1 && w.accepted));
  }
});

test("pause: the held write lands after P2's grant exactly when the pause exceeds the closed-form threshold", () => {
  let over = 0;
  let under = 0;
  for (let i = 0; i < 4000; i++) {
    const setup = { ...randomSetup("pause"), sequencers: false };
    const run = m.simulate(setup);
    const s = run.faultStart;
    if (run.faultEnd >= m.T_END) continue;
    const thr = m.pauseThreshold(setup.rate, s);
    // The two ways of writing the threshold agree.
    assert.ok(Math.abs(thr - m.pauseThresholdFromView(setup.rate, s)) < 1e-9);
    // Independent restatement: the group reassigns TERM + EPS after P1's last
    // renewal at or before s (renewals every RENEW on P1's clock).
    const g = (m.RENEW * Math.floor((setup.rate * s) / m.RENEW + 1e-9)) / setup.rate;
    assert.ok(Math.abs(thr - (g + m.TERM + m.EPS - s)) < 1e-9);
    if (Math.abs(setup.duration - thr) < 1e-6) continue;
    const held = run.writes.find((w) => w.pending);
    assert.ok(held, "held write missing " + JSON.stringify(setup) + JSON.stringify(run.p1Stop));
    assert.equal(held.stale, setup.duration > thr, JSON.stringify(setup));
    assert.equal(run.grant2 !== null && run.grant2 < run.faultEnd, setup.duration > thr);
    if (setup.duration > thr) over++;
    else under++;
  }
  assert.ok(over > 500 && under > 500);
});

test("pause: P1's first write after the pause is the held one, and P1 never checks its lease while paused", () => {
  for (let i = 0; i < 2000; i++) {
    const run = m.simulate(randomSetup("pause"));
    const inside = run.writes.filter((w) => w.from === 1 && w.t > run.faultStart && w.t < run.faultEnd);
    assert.equal(inside.length, 0);
    assert.ok(run.renewals.every((x) => x.t <= run.faultStart || x.t >= run.faultEnd));
  }
});

test("partition: P1 writes past the grant only below the drift bound, and does when the gap spans a write", () => {
  let below = 0;
  for (let i = 0; i < 3000; i++) {
    const setup = { ...randomSetup("partition"), duration: m.DUR_MAX, slot: Math.floor(r() * 6), sequencers: false };
    const run = m.simulate(setup);
    if (run.grant2 === null) continue;
    const stale = run.writes.some((w) => w.stale);
    if (setup.rate >= m.RATE_BOUND) assert.equal(stale, false, JSON.stringify(setup));
    // P1's own timer runs out at (last + TERM - EPS) / rate on P1's clock; the
    // group at last + TERM + EPS. Below the bound the gap between them is
    // (TERM - EPS) / rate - (TERM + EPS), and a gap longer than one write
    // period always holds a write.
    const gap = (m.TERM - m.EPS) / setup.rate - (m.TERM + m.EPS);
    if (gap > m.WRITE / setup.rate + 1e-9) {
      assert.equal(stale, true, JSON.stringify(setup));
      below++;
    }
  }
  assert.ok(below > 100);
  assert.ok(Math.abs(m.RATE_BOUND - 9 / 11) < 1e-12);
});

test("with sequencers, storage never accepts an older generation after a newer one", () => {
  for (let i = 0; i < 5000; i++) {
    const run = m.simulate({ ...randomSetup(), sequencers: true });
    let max = 0;
    for (const w of run.writes) {
      if (w.accepted) {
        assert.ok(w.gen >= max);
        max = w.gen;
      } else assert.ok(w.gen < max);
    }
  }
});

test("without sequencers, a stale write after a generation 2 write is accepted", () => {
  const run = m.simulate(m.DEFAULT);
  assert.ok(m.staleAccepted(run).length > 0);
  const fenced = m.simulate({ ...m.DEFAULT, sequencers: true });
  assert.equal(m.staleAccepted(fenced).length, 0);
});

test("render returns the finished figure with its controls out of the tab order", async () => {
  const { render } = await load("components/lease-pause-fencing/render.ts");
  for (const kind of ["pause", "partition"]) {
    const html = render({ kind });
    assert.match(html, /^<figure class="lease-pause-fencing"/);
    assert.equal((html.match(/<svg /g) || []).length, 2);
    assert.ok(!/tabindex="0"/.test(html));
    assert.equal((html.match(/aria-disabled="true"/g) || []).length, 2 * 6);
    assert.match(html, /data-part="readout"/);
  }
});
