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

test("markup: build-time figure, every step renders, numbers agree", () => {
  for (const props of [{ preset: "lifecycle" }, ...m.BACKLOGS.map((b) => ({ preset: "overflow", backlog: b }))]) {
    const html = r.render(props);
    assert.match(html, /<figure class="skt"/);
    assert.ok(!/ id="/.test(html), "no page-global ids");
    assert.equal((html.match(/disabled/g) ?? []).length, props.preset === "overflow" ? 9 : 5);
    const state = r.initialState(props);
    let longest = 0;
    for (let i = 0; i < state.run.events.length; i++) {
      state.step = i;
      const text = r.narrate(state.run, i);
      longest = Math.max(longest, text.length);
      assert.ok(!/undefined|NaN|Infinity/.test(text + r.title(state.run, state.run.events[i])), `${props.preset} ${i}: ${text}`);
      for (const w of [r.W, r.W_NARROW]) {
        const svg = r.chart(state, w);
        assert.ok(!/NaN|undefined|Infinity/.test(svg), `${props.preset} step ${i} width ${w}`);
      }
      assert.ok(!/NaN|undefined/.test(r.readout(state)));
    }
    assert.ok(longest < 260, `${props.preset}: narration of ${longest} characters`);
  }
});

test("switching backlog keeps the cursor near the same moment", () => {
  const s = r.initialState({ preset: "overflow", backlog: 2 });
  s.step = s.run.events.length - 1;
  const t = s.run.events[s.step].t;
  r.setBacklog(s, 8);
  assert.ok(s.run.events[s.step].t <= t);
  assert.ok(s.step === s.run.events.length - 1 || s.run.events[s.step + 1].t > t);
});

test("syscall titles say called or returns; later events are faded, earlier ones are not", () => {
  for (const props of [{ preset: "lifecycle" }, ...m.BACKLOGS.map((b) => ({ preset: "overflow", backlog: b }))]) {
    const state = r.initialState(props);
    const last = state.run.events.length - 1;
    for (let i = 0; i <= last; i++) {
      const e = state.run.events[i];
      if (e.kind !== "pkt") assert.match(r.title(state.run, e), /\(\) (called|returns)$/);
      state.step = i;
      for (const w of [r.W, r.W_NARROW]) {
        const svg = r.chart(state, w);
        const cursor = Number(/class="skt-cursor" x1="([\d.]+)"/.exec(svg)[1]);
        const fade = /class="skt-future" x="([\d.]+)" y="0" width="([\d.]+)"/.exec(svg);
        if (fade) assert.ok(Number(fade[1]) > cursor && Number(fade[2]) > 0, `${props.preset} ${i} ${w}`);
        else assert.ok(cursor > w - 20, `${props.preset} ${i} ${w}: no fade only at the right edge`);
      }
    }
  }
});

test("lifecycle: the client's TIME_WAIT bar runs off the chart and says 60 s", () => {
  const state = r.initialState({ preset: "lifecycle" });
  for (const w of [r.W, r.W_NARROW]) assert.match(r.chart(state, w), />TIME_WAIT → 60 s</);
});
