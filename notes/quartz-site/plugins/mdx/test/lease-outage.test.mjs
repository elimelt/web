// Checks the lease outage model against an independent Python implementation
// of the same RFC 2131 client (lease-outage.gen.py, whose output is
// lease-outage.fixture.json) on 450 random outage schedules, and checks the
// timer properties the DHCP note states.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/lease-outage/model.ts");
const r = await load("components/lease-outage/render.ts");
const cases = JSON.parse(readFileSync(new URL("./lease-outage.fixture.json", import.meta.url)));
const near = (a, b) => Math.abs(a - b) < 1e-6;

test("every run matches the Python reference", () => {
  let losses = 0;
  for (const [i, c] of cases.entries()) {
    const run = m.simulate(m.normalize(c.outages));
    const ref = c.run;
    assert.equal(run.requests.length, ref.requests.length, `case ${i}: request count`);
    run.requests.forEach((q, j) => {
      const [t, kind, to, by] = ref.requests[j];
      assert.ok(near(q.t, t), `case ${i} request ${j}: ${q.t} vs ${t}`);
      assert.equal(q.mode, kind === "renew" ? "unicast" : "broadcast");
      assert.equal(q.to, to);
      assert.equal(q.by, by, `case ${i} request ${j} answer`);
    });
    assert.deepEqual(run.leases.map((l) => [Math.round(l.start * 1e6) / 1e6, l.server]), ref.leases.map(([s, v]) => [Math.round(s * 1e6) / 1e6, v]));
    assert.equal(run.losses.length, ref.losses.length);
    run.losses.forEach((t, j) => assert.ok(near(t, ref.losses[j])));
    losses += run.losses.length;
  }
  assert.ok(losses >= 20, `only ${losses} losses in the fixture`);
});

test("with no outage the client renews exactly at T1, every 12 hours", () => {
  const run = m.simulate({ A: [], B: [] });
  assert.deepEqual(run.requests.map((q) => q.t), [12, 24, 36].map((h) => h * 3600));
  assert.ok(run.requests.every((q) => q.mode === "unicast" && q.to === "A" && q.by === "A"));
  assert.deepEqual(run.losses, []);
});

test("an outage of the granting server alone ends in rebinding at T2 with the other server", () => {
  const run = m.simulate({ A: [[11 * 3600, 30 * 3600]], B: [] });
  const ack = run.requests.find((q) => q.by);
  assert.equal(ack.t, 21 * 3600);
  assert.equal(ack.mode, "broadcast");
  assert.equal(ack.by, "B");
  // Later renewals go by unicast to B, the server that granted the new lease.
  assert.equal(run.requests.filter((q) => q.t > ack.t)[0].to, "B");
});

test("retransmissions halve the remaining time with a 60 s floor", () => {
  const run = m.simulate({ A: [[0, 48 * 3600]], B: [[0, 48 * 3600]] });
  const renew = run.requests.filter((q) => q.state === "RENEWING");
  for (let i = 1; i < renew.length; i++) {
    const prev = renew[i - 1].t;
    assert.ok(near(renew[i].t, prev + Math.max(60, (21 * 3600 - prev) / 2)));
  }
  assert.ok(near(renew[1].t - renew[0].t, 4.5 * 3600));
  assert.equal(run.requests.find((q) => q.state === "REBINDING").t, 21 * 3600);
  assert.deepEqual(run.losses, [24 * 3600]);
});

test("the address is never used past the expiry of the lease that holds it", () => {
  for (const c of cases) {
    const run = m.simulate(m.normalize(c.outages));
    for (const s of run.segments) {
      if (s.state === "INIT") continue;
      const l = run.leases[s.lease];
      assert.ok(s.from >= l.start - 1e-9 && s.to <= l.expiry + 1e-9, `${s.state} ${s.from}-${s.to} outside lease ${l.start}-${l.expiry}`);
    }
    // The state band covers the whole horizon without gaps.
    run.segments.forEach((s, i) => i && assert.ok(near(s.from, run.segments[i - 1].to)));
    assert.ok(near(run.segments.at(-1).to, m.HORIZON));
  }
});

test("while at least one server is up at every instant, the address is never lost", () => {
  for (const c of cases) {
    const o = m.normalize(c.outages);
    const joint = o.A.some(([a, b]) => o.B.some(([x, y]) => Math.max(a, x) < Math.min(b, y)));
    if (!joint) assert.deepEqual(m.simulate(o).losses, [], JSON.stringify(o));
  }
});

test("a loss needs every Request since the last Ack to go unanswered and the last broadcast to find both servers down", () => {
  for (const c of cases) {
    const o = m.normalize(c.outages);
    const run = m.simulate(o);
    for (const t of run.losses) {
      const prior = run.requests.filter((q) => q.t < t && q.t >= t - m.LEASE / 2);
      assert.ok(prior.length > 0 && prior.every((q) => q.by === null));
      const lastBroadcast = prior.filter((q) => q.mode === "broadcast").at(-1);
      assert.ok(!m.isUp(o, "A", lastBroadcast.t) && !m.isUp(o, "B", lastBroadcast.t));
    }
  }
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render();
  assert.match(html, /^<figure class="lease-outage">/);
  assert.match(html, /<svg class="lease-outage-svg"/);
  for (const b of html.match(/<button[^>]*>/g)) assert.match(b, /disabled/);
  assert.match(html, /lease-outage-span/);
  assert.match(html, /address lost/);
  assert.match(html, /1 h 30 min 36 s/);
});
