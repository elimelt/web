// Checks the socket timeline against an independent Python derivation
// (content/systems/networks/sockets-experiments/figure_reference.py, which
// writes figure_fixtures.json from the same recorded trace), against the
// kernel's own /proc/net/tcp observations of the same runs (samples.json),
// against Linux's accept-queue admission rule, and checks the markup.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/socket-timeline/model.ts");
const r = await load("components/socket-timeline/render.ts");
const dir = new URL("../../../../content/systems/networks/sockets-experiments/", import.meta.url);
const fixtures = JSON.parse(readFileSync(new URL("figure_fixtures.json", dir), "utf8"));
const samples = JSON.parse(readFileSync(new URL("samples.json", dir), "utf8"));
const names = Object.keys(m.SCENARIOS);

test("scenarios: the lifecycle run and one overflow run per backlog", () => {
  assert.deepEqual(names.sort(), ["lifecycle", ...m.BACKLOGS.map((b) => `overflow-b${b}`)].sort());
});

test("socket states and queue lengths match the Python reference", () => {
  for (const n of names) {
    const run = m.replay(m.SCENARIOS[n]);
    const want = fixtures[n];
    assert.deepEqual([...run.sockets.keys()].sort(), Object.keys(want.sockets).sort(), n);
    for (const [k, list] of run.sockets) {
      assert.deepEqual(
        list.map((iv) => [iv.state, iv.t0, iv.t1, iv.queued]),
        want.sockets[k],
        `${n} ${k}`,
      );
    }
    assert.deepEqual(run.queue, want.queue, `${n} queue`);
    assert.deepEqual(
      run.syns.map((s) => [s.t, s.port, s.answered, s.queue, s.attempt > 1]),
      want.syns.map((s) => [s.t, s.port, s.answered, s.queue, s.retransmission]),
      `${n} syns`,
    );
  }
});

test("derived states agree with the kernel's /proc/net/tcp samples", () => {
  let checked = 0;
  for (const n of names) {
    const run = m.replay(m.SCENARIOS[n]);
    for (const s of samples[n]) {
      const list = run.sockets.get(s.sock) ?? [];
      if (s.state === "gone") {
        if (s.sock.endsWith("-0")) continue; // the listener's close() was not logged
        assert.ok(list.length === 0 || list[list.length - 1].t1 <= s.t1, `${n} ${s.sock} gone at ${s.t0}`);
        continue;
      }
      // the sample was read somewhere in [t0, t1]
      const seen = list.filter((iv) => iv.t0 <= s.t1 && iv.t1 >= s.t0).map((iv) => iv.state);
      assert.ok(seen.includes(s.state), `${n} ${s.sock}: kernel ${s.state} in [${s.t0}, ${s.t1}], model ${seen}`);
      if (s.sock.endsWith("-0")) {
        const qs = new Set([m.queueAt(run, s.t0), m.queueAt(run, s.t1)]);
        for (const [t, v] of run.queue) if (t >= s.t0 && t <= s.t1) qs.add(v);
        assert.ok(qs.has(s.queue), `${n} queue ${s.queue} at ${s.t0}`);
      }
      checked++;
    }
  }
  assert.ok(checked >= 100, `only ${checked} samples checked`);
});

test("a SYN is dropped exactly when the queue holds limit + 1 (sk_acceptq_is_full)", () => {
  for (const n of names) {
    const run = m.replay(m.SCENARIOS[n]);
    const cap = run.sc.limit + 1;
    for (const s of run.syns) assert.equal(s.answered, s.queue < cap, `${n} SYN at ${s.t}`);
    for (const [, v] of run.queue) assert.ok(v <= cap, `${n} queue ${v} over ${cap}`);
  }
});

test("accept() returns connections in handshake-completion order, as recorded", () => {
  for (const n of names.filter((x) => x.startsWith("overflow"))) {
    const run = m.replay(m.SCENARIOS[n]);
    const recorded = run.sc.calls.filter((c) => c[1] === "accept" && c[3] !== null).map((c) => c[4]);
    const took = run.events.filter((e) => e.took !== undefined).map((e) => e.took);
    assert.deepEqual(took, recorded, n);
  }
});

test("the overflow runs show backlog + 1 immediate connections and 1 s SYN retransmissions", () => {
  for (const b of m.BACKLOGS) {
    const run = m.replay(m.SCENARIOS[`overflow-b${b}`]);
    const fast = run.sc.calls.filter((c) => c[1] === "connect" && c[3] - c[2] < 5e5).length;
    assert.equal(fast, Math.min(8, b + 1), `backlog ${b}`);
    const byPort = new Map();
    for (const s of run.syns) byPort.set(s.port, [...(byPort.get(s.port) ?? []), s.t]);
    for (const ts of byPort.values())
      for (let i = 1; i < ts.length; i++) {
        const gap = ts[i] - ts[i - 1];
        assert.ok(gap > 0.95e6 && gap < 1.1e6, `backlog ${b}: SYN gap ${gap}`);
      }
  }
});

test("lifecycle: connect returns before accept, and the client skips FIN_WAIT2", () => {
  const run = m.replay(m.SCENARIOS.lifecycle);
  const c = run.clients[0];
  const states = run.sockets.get(m.sockKey(c, run.sc.port)).map((iv) => iv.state);
  assert.deepEqual(states, ["SYN_SENT", "ESTABLISHED", "FIN_WAIT1", "TIME_WAIT"]);
  const srv = run.sockets.get(m.sockKey(run.sc.port, c)).map((iv) => [iv.state, iv.queued]);
  assert.deepEqual(srv, [["SYN_RECV", false], ["ESTABLISHED", true], ["ESTABLISHED", false], ["CLOSE_WAIT", false], ["LAST_ACK", false]]);
  const connect = run.sc.calls.find((x) => x[1] === "connect");
  const accept = run.sc.calls.find((x) => x[1] === "accept");
  assert.ok(connect[3] < accept[2]);
});

test("acks() compares sequence numbers modulo 2^32", () => {
  assert.ok(m.acks(5, 4));
  assert.ok(!m.acks(4, 4));
  assert.ok(m.acks(3, 2 ** 32 - 2));
  assert.ok(!m.acks(2 ** 32 - 2, 3));
});

test("markup: both presets render the finished static figure", () => {
  for (const preset of ["lifecycle", "overflow"]) {
    const html = r.render({ preset });
    assert.match(html, /<figure class="skt/);
    assert.ok(!/ id="/.test(html), "no page-global ids");
    assert.ok(!/<(button|input|select)\b/.test(html), "a static figure has no controls");
    assert.ok(!/NaN|undefined|Infinity/.test(html), preset);
  }
  for (const w of [r.W, r.W_NARROW]) assert.ok(!/NaN|undefined|Infinity/.test(r.chart(r.runFor("lifecycle"), w)));
});

test("overflow: one panel per backlog, every SYN drawn, summaries agree with the recording", () => {
  const html = r.render({ preset: "overflow" });
  const panels = html.split('<div class="skt-legend">')[0].split('<div class="skt-panel">').slice(1);
  assert.equal(panels.length, r.OVERFLOW_BACKLOGS.length);
  r.OVERFLOW_BACKLOGS.forEach((b, k) => {
    const run = r.runFor("overflow", b);
    const p = panels[k];
    const drops = run.syns.filter((s) => !s.answered).length;
    assert.equal((p.match(/<g class="skt-drop">/g) || []).length, drops);
    assert.equal((p.match(/<circle class="skt-synok"/g) || []).length, run.syns.length - drops);
    assert.equal((p.match(/class="skt-label"[^>]*>c\d+</g) || []).length, run.clients.length);
    const s = r.overflowSummary(b);
    // backlog + 1 connected at once; every other client lost three SYNs, each counted in ListenOverflows
    assert.equal(s.immediate, b + 1);
    assert.equal(s.immediate + s.waited, run.clients.length);
    assert.equal(s.drops, 3 * s.waited);
    assert.equal(s.overflows, s.drops);
    assert.ok(s.waitMin > 3.0e6 && s.waitMax < 3.1e6, `${s.waitMin} ${s.waitMax}`);
    assert.match(p, new RegExp(`backlog ${b}</b>: ${b + 1} clients connected at once`));
  });
});

test("lifecycle: every recorded call is marked on its side, blocked calls as bars", () => {
  const run = r.runFor("lifecycle");
  const svg = r.chart(run, r.W);
  const calls = run.sc.calls.filter((c) => c[1] !== "bind");
  const marks = [...r.callMarks(run, "client"), ...r.callMarks(run, "server")];
  // the two back-to-back sends share one mark; every other call has its own
  const sends = calls.filter((c) => c[1] === "send").length;
  assert.equal(marks.length, calls.length - (sends - 1));
  assert.equal((svg.match(/class="skt-calltick"/g) || []).length, marks.length);
  const labels = [...svg.matchAll(/class="skt-call"[^>]*><title>[^<]*<\/title>([^<]+)</g)].map((m) => m[1]);
  assert.deepEqual(labels.sort(), ["accept", "close", "close", "connect", "listen(4)", "recv → 0", "recv → 12", "send → 6, 6"]);
  // the second recv blocks until the client's FIN: its bar ends when it returned
  const recv0 = calls.find((c) => c[1] === "recv" && c[4] === 0);
  const fin = run.sc.packets.find((p) => p[3].includes("F") && p[1] !== run.sc.port);
  assert.ok(recv0[2] < fin[0] && fin[0] < recv0[3]);
  assert.ok((svg.match(/class="skt-callbar"/g) || []).length >= 1);
});

test("lifecycle: the client's TIME_WAIT bar runs off the chart and says 60 s", () => {
  for (const w of [r.W, r.W_NARROW]) assert.match(r.chart(r.runFor("lifecycle"), w), />TIME_WAIT → 60 s</);
});
