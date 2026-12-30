import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { EVENTS, MESSAGES, ORDER, RECORDED, RECORDED_MARKERS, TOTAL, amount, happened, places, stateAt, type Cut } from "./run.ts";
import { RECORDED_START, mistakes, snapshot } from "./markers/model.ts";
import { SLOTS, take, timeOf, viewOf } from "./markers/render.ts";
import { ASKED, viewAt } from "./cut/render.ts";
import trace from "../../../../../../content/systems/distributed-systems/foundations/consistent-global-state-experiments/figure-trace.json" with { type: "json" };

const all: Cut[] = [];
for (let a = 0; a <= 8; a++) for (let b = 0; b <= 8; b++) for (let c = 0; c <= 8; c++) all.push([a, b, c]);
const consistent = all.filter((c) => !stateAt(c).orphans.length);

test("the events run in one order, sends before receipts, as every process saw them", () => {
  const seen = new Set<string>();
  for (const e of ORDER) {
    if (e.k > 1) assert.ok(seen.has(`${e.p}.${e.k - 1}`));
    const from = MESSAGES[e.msg].from;
    if (e.kind === "recv" && from) assert.ok(seen.has(`${from[0]}.${from[1]}`));
    seen.add(`${e.p}.${e.k}`);
  }
  // Only one send had to move.
  assert.equal(ORDER.filter((e) => e.t !== trace.events[e.p][e.k - 1].t).length, 1);
});

test("85 of 729 cuts are consistent, as the vector clocks of the whole run said, and the run stood at 25", () => {
  assert.equal(all.length, trace.allCuts);
  assert.equal(consistent.length, trace.consistentCuts);
  assert.equal(consistent.length, 85);
  assert.equal(all.filter(happened).length, 25);
  assert.ok(all.filter(happened).every((c) => !stateAt(c).orphans.length));
});

test("a cut's sum is too high by its orphans and by nothing else", () => {
  for (const c of all) {
    const s = stateAt(c);
    assert.equal(s.total, TOTAL + amount(s.orphans));
  }
});

test("a cut can be pulled straight exactly when it is consistent", () => {
  for (const c of all) {
    const at = places(c, true);
    const forward = MESSAGES.every((m) => !m.from || at[m.from[0]][m.from[1] - 1] < at[m.to[0]][m.to[1] - 1]);
    assert.equal(forward, !stateAt(c).orphans.length);
    for (const row of at) assert.ok(row.every((x, i) => !i || x > row[i - 1]));
  }
});

test("the opening cut is the recorded one", () => {
  const v = viewAt(ASKED);
  assert.deepEqual(v.cut, RECORDED.naive.cut);
  assert.deepEqual(v.state.balances, RECORDED.naive.balances);
  assert.deepEqual([amount(v.state.flight), v.state.total, amount(v.state.orphans)], [79, 3020, 20]);
});

test("begun where the experiment began it, the model takes the experiment's snapshot", () => {
  const s = snapshot(RECORDED_START);
  assert.deepEqual(s.cut, RECORDED.cl.cut);
  assert.deepEqual(s.channels, RECORDED.cl.channels.map((c) => c.msg).sort((a, b) => a - b));
  assert.deepEqual(stateAt(s.cut).balances, RECORDED.cl.balances);
  assert.ok(!happened(s.cut));
  for (const m of RECORDED_MARKERS) assert.ok(s.markers.some((x) => x.from === m.from[0] && x.to === m.to[0] && Math.abs(x.got - m.tTo) < 8));
});

test("with markers in order every start gives 3,000, a consistent cut, and a state on the way from start to end", () => {
  for (const p of [0, 1, 2]) {
    for (let slot = 0; slot <= SLOTS; slot++) {
      const s = take({ p, slot, inOrder: true });
      assert.equal(s.total, TOTAL);
      assert.deepEqual(mistakes(s), { missed: [], twice: [] });
      assert.deepEqual([...s.channels], stateAt(s.cut).flight);
      assert.ok(s.end < ORDER[23].t, `${p} ${slot} ends in the window`);
      // Theorem 1: events before the start and after the end keep their places.
      const at = places(s.cut, true);
      ORDER.forEach((e, i) => {
        if (e.t < timeOf(slot) || e.t > s.end) assert.equal(at[e.p][e.k - 1], i);
      });
    }
  }
});

test("without their place in line the sum goes wrong, by what was missed and what was counted twice", () => {
  let wrong = 0;
  for (const p of [0, 1, 2]) {
    for (let slot = 0; slot <= SLOTS; slot++) {
      const s = take({ p, slot, inOrder: false });
      const { missed, twice } = mistakes(s);
      assert.equal(s.total, TOTAL - amount(missed) + amount(twice));
      if (s.total !== TOTAL) wrong++;
    }
  }
  assert.equal(wrong, 37);
  assert.equal(EVENTS.flat().length, 24);
});

test("one marker is drawn as the first at each process that did not begin, and it is the earliest", () => {
  for (const inOrder of [true, false]) {
    for (const p of [0, 1, 2]) {
      for (let slot = 0; slot <= SLOTS; slot++) {
        const s = take({ p, slot, inOrder });
        const first = viewOf(s).markers!.filter((m) => m.first);
        assert.deepEqual(first.map((m) => m.to).sort(), [0, 1, 2].filter((q) => q !== p));
        for (const f of first) {
          const got = s.markers.filter((m) => m.to === f.to);
          assert.equal(s.markers.find((m) => m.from === f.from && m.to === f.to)!.got, Math.min(...got.map((m) => m.got)));
        }
      }
    }
  }
});

test("a late marker spoils the list, or the balance if it would have been the first", () => {
  const kinds = { missed: 0, list: 0, balance: 0 };
  for (const p of [0, 1, 2]) {
    for (let slot = 0; slot <= SLOTS; slot++) {
      const s = take({ p, slot, inOrder: false });
      if (s.total === TOTAL) continue;
      const { missed, twice } = mistakes(s);
      if (stateAt(s.cut).orphans.length) kinds.balance++;
      else if (twice.length) kinds.list++;
      else if (missed.length) kinds.missed++;
    }
  }
  assert.deepEqual(kinds, { missed: 32, list: 4, balance: 1 });
});

test("the printed marker.py is right in order and wrong out of order", () => {
  const dir = new URL("../../../../../../content/systems/distributed-systems/foundations/consistent-global-state-experiments/", import.meta.url);
  const run = spawnSync("python3", ["-B", fileURLToPath(new URL("test_marker.py", dir))], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /^400 snapshots right in order/);
});
