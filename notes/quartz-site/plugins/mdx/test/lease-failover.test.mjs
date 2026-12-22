// Checks the lease failover simulation against independent references: a
// Wing-Gong linearizability search over each client history (written here,
// separately from the model's own stale-read detector), the durability of
// every acknowledged write, the absence of overlapping leases, and closed
// forms for when the view service changes the view.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const m = await load("components/lease-failover/model.ts");
const r = await load("components/lease-failover/render.ts");
const P = m.PARAMS;

const ATS = [];
for (let at = m.AT_MIN; at <= m.AT_MAX; at += 10) ATS.push(at);
const all = [];
for (const failure of ["crash", "partition"])
  for (const lease of [false, true]) for (const sync of [true, false]) for (const at of ATS) all.push({ failure, at, lease, sync });

/**
 * Is the history of one read/write register linearizable? Acknowledged
 * operations must take effect between invocation and response; a write with
 * no acknowledgement may take effect at any time after its invocation, or
 * never; a read with no answer is dropped. Depth-first search with
 * memoization on (set of linearized operations, register value).
 */
function linearizable(ops, finalValue) {
  const hist = [];
  for (const op of ops) {
    if (op.kind === "r" && !op.ok) continue;
    hist.push({ kind: op.kind, value: op.value, invoke: op.invoke, end: op.ok ? op.end : Infinity, required: op.ok });
  }
  // The final state, observed by a read after everything else.
  hist.push({ kind: "r", value: finalValue, invoke: 1e9, end: 1e9 + 1, required: true });
  const n = hist.length;
  const required = hist.reduce((acc, h, i) => (h.required ? acc | (1n << BigInt(i)) : acc), 0n);
  const seen = new Set();
  const go = (done, value) => {
    if ((done & required) === required) return true;
    const key = `${done}:${value}`;
    if (seen.has(key)) return false;
    seen.add(key);
    let minEnd = Infinity;
    for (let i = 0; i < n; i++) if (!(done & (1n << BigInt(i))) && hist[i].required) minEnd = Math.min(minEnd, hist[i].end);
    for (let i = 0; i < n; i++) {
      if (done & (1n << BigInt(i))) continue;
      const h = hist[i];
      if (h.invoke > minEnd) continue;
      if (h.kind === "r") {
        if (h.value === value && go(done | (1n << BigInt(i)), value)) return true;
      } else if (go(done | (1n << BigInt(i)), h.value)) return true;
    }
    return false;
  };
  return go(0n, "");
}

const finalValue = (o) => {
  const log = o.logs[o.finalPrimary];
  return log.length ? log[log.length - 1] : "";
};

/** Acknowledged writes missing from the final primary's log, recomputed here. */
const lostHere = (o) => {
  const log = o.logs[o.finalPrimary];
  return o.ops.filter((op) => op.kind === "w" && op.ok && log.indexOf(op.value) < 0).map((op) => op.value);
};

test("with synchronous replication and leases, every history is linearizable and loses nothing", () => {
  for (const s of all.filter((s) => s.sync && s.lease)) {
    const o = m.simulate(s);
    assert.ok(linearizable(o.ops, finalValue(o)), JSON.stringify(s));
    assert.deepEqual(lostHere(o), [], JSON.stringify(s));
    assert.equal(m.staleReads(o).length, 0);
  }
});

test("a crash with synchronous replication is safe with or without a lease", () => {
  for (const s of all.filter((s) => s.sync && s.failure === "crash")) {
    const o = m.simulate(s);
    assert.ok(linearizable(o.ops, finalValue(o)), JSON.stringify(s));
    assert.deepEqual(lostHere(o), []);
  }
});

/**
 * Stale reads recomputed here: walk the acknowledged writes in order of
 * acknowledgement and remember, for each read, the newest one acknowledged
 * before it was invoked; the read is stale if it returns the initial value or
 * the value of an acknowledged write that comes earlier in that order.
 */
const staleHere = (o) => {
  const acked = o.ops.filter((op) => op.kind === "w" && op.ok).sort((x, y) => x.end - y.end);
  const rank = new Map(acked.map((w, i) => [w.value, i]));
  const unacked = new Set(o.ops.filter((op) => op.kind === "w" && !op.ok).map((op) => op.value));
  return o.ops.filter((r) => {
    if (r.kind !== "r" || !r.ok || unacked.has(r.value)) return false;
    let latest = -1;
    for (let i = 0; i < acked.length && acked[i].end < r.invoke; i++) latest = i;
    if (latest < 0) return false;
    const got = r.value === "" ? -1 : rank.get(r.value);
    // Earlier in the order, and not tied with the newest one.
    return got < latest && (got < 0 || acked[got].end < acked[latest].end);
  });
};

/** Stale in real time: some acknowledged write began after the returned write ended. Each is a linearizability violation. */
const strictlyStale = (o) => {
  const writes = new Map(o.ops.filter((op) => op.kind === "w").map((w) => [w.value, w]));
  return o.ops.filter((r) => {
    if (r.kind !== "r" || !r.ok) return false;
    const w = r.value === "" ? null : writes.get(r.value);
    if (w && !w.ok) return false;
    const wEnd = w ? w.end : -Infinity;
    return o.ops.some((w2) => w2.kind === "w" && w2.ok && w2 !== w && w2.end < r.invoke && w2.invoke > wEnd);
  });
};

test("the model's lost writes and stale reads agree with the independent checks", () => {
  let violations = 0;
  let loose = 0;
  for (const s of all) {
    const o = m.simulate(s);
    assert.deepEqual(m.lostWrites(o).map((op) => op.value), lostHere(o), JSON.stringify(s));
    const stale = m.staleReads(o);
    assert.deepEqual(stale, staleHere(o), JSON.stringify(s));
    const strict = strictlyStale(o);
    for (const r of strict) assert.ok(stale.includes(r), JSON.stringify(s));
    loose += stale.length - strict.length;
    const lin = linearizable(o.ops, finalValue(o));
    // A read stale in real time is a witness of a linearizability violation.
    if (strict.length > 0) assert.ok(!lin, `stale read in a linearizable history: ${JSON.stringify(s)}`);
    if (!lin) violations++;
  }
  assert.ok(violations > 0);
  // Some reads return a write that overlapped a later-acknowledged one (e.g. a8 and b8 with a crash at 790 ms).
  assert.ok(loose > 0);
});

test("every acknowledged write lost in a crash makes later reads of older values stale", () => {
  let checked = 0;
  for (const s of all.filter((s) => s.failure === "crash")) {
    const o = m.simulate(s);
    const stale = new Set(m.staleReads(o));
    const writes = new Map(o.ops.filter((op) => op.kind === "w").map((w) => [w.value, w]));
    for (const lost of m.lostWrites(o)) {
      for (const r of o.ops) {
        if (r.kind !== "r" || !r.ok || r.invoke <= lost.end) continue;
        const w = r.value === "" ? null : writes.get(r.value);
        // A read returning the initial value or a write acknowledged before the lost one is older than the lost write.
        if (w === null || (w.ok && w.end < lost.end)) {
          assert.ok(stale.has(r), `read at ${r.invoke} of ${r.value} after lost ${lost.value}: ${JSON.stringify(s)}`);
          checked++;
        }
      }
    }
  }
  assert.ok(checked > 0);
});

test("asynchronous replication loses exactly the writes the backup had not received", () => {
  // The backup receives a write P.lag ms after S1 applies it, and S1 applies
  // it P.delay ms after the client sent it. S2's writes as primary have no backup.
  for (const s of all.filter((s) => s.failure === "crash" && !s.sync)) {
    const o = m.simulate(s);
    const lost = new Set(m.lostWrites(o));
    for (const w of o.ops.filter((op) => op.kind === "w" && op.ok && op.server === "s1")) {
      const arrives = w.invoke + P.delay + P.lag;
      assert.equal(lost.has(w), arrives >= s.at, `${w.value} reaches S2 at ${arrives}: ${JSON.stringify(s)}`);
    }
  }
  const lostAt = (at) => m.lostWrites(m.simulate({ failure: "crash", at, lease: false, sync: false })).map((w) => w.value);
  assert.deepEqual(lostAt(790), ["b8"]);
  assert.deepEqual(lostAt(800), []);
});

test("without a lease a partition gives stale reads, and async replication loses acknowledged writes", () => {
  const p = ATS.map((at) => m.simulate({ failure: "partition", at, lease: false, sync: true }));
  assert.ok(p.filter((o) => !linearizable(o.ops, finalValue(o))).length >= ATS.length / 2);
  for (const o of p) assert.deepEqual(lostHere(o), []);
  const c = ATS.map((at) => m.simulate({ failure: "crash", at, lease: false, sync: false }));
  assert.ok(c.some((o) => lostHere(o).length > 0));
  // A lease does not make asynchronous replication durable across a partition.
  for (const at of ATS) assert.ok(lostHere(m.simulate({ failure: "partition", at, lease: true, sync: false })).length > 0);
});

test("two servers never hold valid leases at once, and S1's lease ends before the view change", () => {
  for (const s of all.filter((s) => s.lease)) {
    const o = m.simulate(s);
    for (const a of o.leases.s1)
      for (const b of o.leases.s2) assert.ok(a.to <= b.from || b.to <= a.from, JSON.stringify(s));
    assert.equal(m.leaseOverlap(o), 0);
    if (s.failure === "partition") assert.ok(o.s1LeaseEnd !== null && o.s1LeaseEnd < o.viewChange, JSON.stringify(s));
  }
});

test("the view changes one tick after 500 ms without a ping from S1, and S2 learns it from its next ping", () => {
  for (const s of all) {
    const o = m.simulate(s);
    // S1 pings at 0, 100, ...; a ping counts if it arrives before the failure.
    let last = 0;
    for (let p = 0; p + P.delay < s.at; p += P.ping) last = p + P.delay;
    assert.equal(o.viewChange, last + P.deadPings * P.ping + 1, JSON.stringify(s));
    // S2 pings at 50, 150, ...; the first ping to arrive after the change brings view 2 back.
    let p2 = 50;
    while (p2 + P.delay <= o.viewChange) p2 += P.ping;
    assert.equal(o.s2Primary, p2 + 2 * P.delay, JSON.stringify(s));
  }
});

test("client B is served again only after S2 is primary", () => {
  for (const s of all) {
    const o = m.simulate(s);
    const g = m.gap(o, "b");
    assert.ok(g !== null && s.at + g > o.s2Primary, JSON.stringify(s));
  }
});

test("render puts each preset's controls on the timeline, disabled until the script runs", () => {
  const crash = r.render({ preset: "crash" });
  const part = r.render({ preset: "partition" });
  assert.match(crash, /data-switch="sync"/);
  assert.doesNotMatch(crash, /data-switch="lease"/);
  assert.match(part, /data-switch="lease"/);
  assert.match(part, /data-switch="sync"/);
  for (const html of [crash, part]) {
    assert.doesNotMatch(html, /<input|<button|tabindex/);
    assert.match(html, /role="slider"[^>]*aria-valuenow="370"/);
    assert.equal((html.match(/role="(slider|switch)"/g) || []).length, (html.match(/aria-disabled="true"/g) || []).length);
    assert.match(html, /Simulation, not a trace/);
  }
  const o = m.simulate(m.PRESETS.partition.setting);
  const live = r.chart(o, r.W_NARROW, { rows: ["lease", "sync"], live: true });
  assert.match(live, /viewBox="0 0 400 /);
  assert.equal((live.match(/tabindex="0"/g) || []).length, 3);
  assert.match(live, /data-switch="lease" role="switch" aria-checked="false"/);
  assert.match(live, /data-switch="sync" role="switch" aria-checked="true"/);
  assert.equal(m.presetKey("nope"), "crash");
});

test("the failure handle sits at the failure time, and a point on the timeline maps back to it", () => {
  for (const width of [r.W, r.W_NARROW])
    for (const at of ATS) {
      const o = m.simulate({ failure: "crash", at, lease: false, sync: true });
      const svg = r.chart(o, width, { rows: ["sync"], live: true });
      const hx = Number(svg.match(/<line class="lf-hit" x1="([0-9.]+)"/)[1]);
      assert.equal(r.atFromX(width, hx), at, `${width} ${at}`);
      assert.match(svg, new RegExp(`aria-valuenow="${at}"`));
    }
  assert.equal(r.atFromX(r.W, 0), m.AT_MIN);
  assert.equal(r.atFromX(r.W, r.W), m.AT_MAX);
});

test("svg text stays inside the viewBox and clear of other text, for every setting at both widths", () => {
  const desk = { "*": 11, "lf-tick": 11, "lf-axis": 11, "lf-note": 11, "lf-fault-label": 11, "lf-label": 12, "lf-state": 9.5 };
  const phone = { "*": 12, "lf-tick": 12, "lf-axis": 12, "lf-note": 12, "lf-fault-label": 12, "lf-label": 13, "lf-state": 9.5 };
  for (const s of all) {
    const o = m.simulate(s);
    const rows = s.failure === "crash" ? ["sync"] : ["lease", "sync"];
    for (const [width, sizes] of [[r.W, desk], [r.W_NARROW, phone]]) {
      const svg = r.chart(o, width, { rows, live: true });
      const boxes = texts(svg, sizes);
      assert.deepEqual(overflow(boxes, viewBox(svg)), [], `${JSON.stringify(s)} ${width}`);
      assert.deepEqual(overlaps(boxes), [], `${JSON.stringify(s)} ${width}`);
    }
  }
});

test("a tap on a client lane picks the nearest operation, and each preset has its own caption", () => {
  for (const key of ["crash", "partition"]) {
    const o = m.simulate(m.PRESETS[key].setting);
    for (const width of [r.W, r.W_NARROW]) {
      const svg = r.chart(o, width);
      // Every operation's bar, tapped at its centre, picks that operation.
      for (const op of o.ops) {
        const re = new RegExp(`<rect x="([0-9.]+)" y="([0-9.]+)" width="([0-9.]+)" height="12" rx="2"><title>${r.describe(o, op).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</title>`);
        const hit = svg.match(re);
        assert.ok(hit, `bar for ${r.describe(o, op)}`);
        const [x0, y0, w] = hit.slice(1, 4).map(Number);
        assert.equal(r.pick(o, width, x0 + w / 2, y0 + 6), op);
        // The whole bar is inside the plot, with room to spare on the right.
        assert.ok(x0 + w <= width - 10, `${x0 + w} within ${width}`);
      }
      // Lanes other than the clients' pick nothing.
      assert.equal(r.pick(o, width, width / 2, 25), null);
    }
  }
  const crash = r.render({ preset: "crash" });
  const part = r.render({ preset: "partition" });
  assert.match(crash, /S1 crashes at the dashed line/);
  assert.doesNotMatch(crash, /partition separates/);
  assert.match(part, /partition separates S1 and client A/);
  assert.match(crash, /Tap or hover/);
  assert.match(crash, /Drag the dashed line/);
  assert.match(crash, /aria-valuetext="370 ms"/);
});
