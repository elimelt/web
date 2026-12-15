// Checks the ring buffer figure's model against ringbuf_ref.py, a separate
// implementation that keeps record headers in a byte array as
// kernel/bpf/ringbuf.c does (fixtures written by
// content/systems/operating-systems/ebpf/maps-experiments/ringbuf_ref.py),
// and checks the preset scenarios and the markup by hand.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = JSON.parse(readFileSync(path.join(here, "ringbuf-stepper.fixture.json"), "utf8"));
const m = await load("components/ringbuf-stepper/model.ts");
const view = await load("components/ringbuf-stepper/render.ts");
const FLAG = ["default", "no_wakeup", "force_wakeup"];

test("positions, results and wakeups match ringbuf_ref.py after every operation", () => {
  assert.ok(fixtures.length >= 300);
  let n = 0;
  for (const c of fixtures) {
    const r = m.create(c.size);
    for (const op of c.ops) {
      const tail = op.slice(-3);
      const where = `size ${c.size} op ${n} ${JSON.stringify(op)}`;
      if (op[0] === "r") {
        const x = m.reserve(r, op[1]);
        if (typeof op[2] === "number") assert.deepEqual([x.ok, x.ok && x.rec.pos], [true, op[2]], where);
        else assert.deepEqual([x.ok, x.why], [false, op[2]], where);
      } else if (op[0] === "c") {
        const x = m.commit(r, `@${op[1]}`, op[2] === 1, FLAG[op[3]]);
        assert.ok(x.rec, where);
        assert.equal(x.wakeup, op[4] === 1, where);
      } else if (op[0] === "n") {
        const x = m.consume(r);
        assert.deepEqual([x.read.length, x.dropped.length, x.stop ? x.stop.pos : -1], op.slice(1, 4), where);
      } else {
        m.jump(r);
      }
      assert.deepEqual([r.producer, r.pending, r.consumer], tail, where);
      n += 1;
    }
  }
  assert.ok(n > 4000);
});

const run = (size, ops) => m.replay(size, ops);
const R = (size) => ({ kind: "reserve", size });
const C = (target, flag = "default", discard = false) => ({ kind: "commit", target, discard, flag });
const N = { kind: "consume" };

test("a record length is the payload plus the 8-byte header, rounded up to 8", () => {
  assert.deepEqual([0, 1, 8, 13, 16, 40].map(m.recLen), [8, 16, 16, 24, 24, 48]);
});

test("a later commit cannot be read until the earlier busy record is committed", () => {
  const { results } = run(128, [R(16), R(24), C("B"), N, C("A"), N]);
  assert.equal(results[2].wakeup, false);
  assert.deepEqual([results[3].read, results[3].stop.name], [[], "A"]);
  assert.equal(results[4].wakeup, true);
  assert.deepEqual(results[5].read, ["A", "B"]);
});

test("a full ring fails on consumer_pos, and on pending_pos after the consumer skips a busy record", () => {
  const { ring, results } = run(128, m.SCENARIOS["full-ring"].steps.map((s) => s.op));
  assert.deepEqual([results[2].ok, results[2].why], [false, "consumer"]);
  assert.deepEqual([results[6].ok, results[6].why, results[6].limit, results[6].blocker], [false, "pending", 0, "A"]);
  assert.equal(results[7].wakeup, false);
  assert.deepEqual([results[8].ok, results[8].rec.pos], [true, 96]);
  assert.deepEqual([ring.producer, ring.pending, ring.consumer], [144, 96, 96]);
});

test("discarded records are skipped by the consumer and do not stop it", () => {
  const { results } = run(64, [R(8), R(8), R(8), C("B", "default", true), C("A"), C("C"), N]);
  assert.deepEqual([results[6].read, results[6].dropped, results[6].to], [["A", "C"], ["B"], 48]);
});

test("wakeup flags: FORCE always wakes, NO_WAKEUP never does", () => {
  const { results } = run(128, [R(8), C("A", "no_wakeup"), R(8), C("B", "force_wakeup")]);
  assert.deepEqual([results[1].wakeup, results[3].wakeup], [false, true]);
});

test("an oversized record fails before any position changes", () => {
  const r = m.create(64);
  const x = m.reserve(r, 60);
  assert.deepEqual([x.ok, x.why, r.producer], [false, "size", 0]);
});

test("every preset scenario replays and every step has a log line", () => {
  for (const id of m.SCENARIO_IDS) {
    const s = m.SCENARIOS[id];
    const { results } = run(s.size, s.steps.map((x) => x.op));
    for (const x of results) assert.ok(m.describe({ size: s.size }, x).length > 10);
    assert.ok(!results.some((x) => x.kind === "commit" && !x.rec), id);
  }
});

test("render: controls disabled, state embedded, no em dashes", () => {
  for (const scenario of [undefined, ...m.SCENARIO_IDS, "bogus"]) {
    const html = view.render({ scenario });
    assert.match(html, /^<figure class="rbs"/);
    assert.ok(!/<(button|select)(?![^>]*disabled)[^>]*>/.test(html), "a control is enabled at build time");
    assert.match(html, /data-state="/);
    assert.ok(!html.includes("\u2014"));
  }
  for (const id of m.SCENARIO_IDS) for (const s of m.SCENARIOS[id].steps) assert.ok(!s.note.includes("\u2014"));
});
