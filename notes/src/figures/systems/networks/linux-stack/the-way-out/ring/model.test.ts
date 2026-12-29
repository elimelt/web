import assert from "node:assert/strict";
import { test } from "node:test";
import waits from "../../../../../../../content/systems/networks/linux-stack/the-way-out-experiments/waits.json" with { type: "json" };
import { FRAME, Host, RATES, REPORTS, SLOTS, SMALL, START, STEPS, airtime, bytesAt, result, state, stepOf, type State } from "./model.ts";

const all: State[] = RATES.flatMap((rate) => REPORTS.flatMap((report) => (["linux", ...Array.from({ length: STEPS + 1 }, (_, i) => bytesAt(i))] as State["limit"][]).map((limit) => ({ rate, report, limit }))));
const near = (a: number, b: number, share: number, what: string): void => assert.ok(Math.abs(a - b) <= share * Math.abs(b) + 1e-6, `${what}: ${a} for ${b}`);

test("while the wire is busy, the wait is the time it takes for the frames that were first", () => {
  for (const s of all) {
    const r = result(s);
    const small = airtime(SMALL, s.rate);
    assert.ok(r.wait >= small + Math.min(s.report, r.wait - small), "never sooner than the next report");
    if (r.wait > 400e3 || r.idle > 1e-9) continue; // the strip must hold them all
    const first = r.frames.filter((f) => !f.small && f.start < r.wait).reduce((t, f) => t + f.end - Math.max(0, f.start), 0);
    near(r.wait - small, first, 1e-9, JSON.stringify(s));
  }
});

test("frames on the wire never overlap, and gaps add up to the idle share", () => {
  for (const s of all) {
    const h = new Host({ ...s });
    let last = 0;
    let gaps = 0;
    h.onSend = (f) => {
      assert.ok(f.start >= last - 1e-6);
      gaps += f.start - last;
      last = f.end;
    };
    last = h.wireFree;
    const idle = h.idle;
    for (let i = 0; i < 50; i++) h.step();
    near(gaps, h.idle - idle, 1e-6, "gaps");
    assert.ok(h.ring.length <= SLOTS);
  }
});

test("a fixed limit is passed by at most one frame, and more limit never means more idling, nor less waiting by more than a frame", () => {
  for (const rate of RATES)
    for (const report of REPORTS) {
      let before: { idle: number; wait: number } | null = null;
      for (let step = 0; step <= STEPS; step++) {
        const limit = bytesAt(step);
        const h = new Host({ rate, report, limit });
        for (let i = 0; i < 30; i++) {
          h.step();
          assert.ok(h.inRing <= (limit === "ring" ? SLOTS * FRAME : (limit as number) + FRAME));
        }
        const r = result({ rate, report, limit });
        if (before) assert.ok(r.idle <= before.idle + 1e-9 && r.wait >= before.wait - airtime(FRAME, rate), `${rate} ${report} ${limit}`);
        before = r;
      }
    }
});

test("the wire goes idle exactly when the ring holds less than leaves until the next report", () => {
  for (const s of all) {
    if (s.limit === "linux" || s.limit === "ring") continue;
    // In the steady state a refill leaves n frames: as many as pass the limit by one.
    const n = Math.min(SLOTS, Math.floor(s.limit / FRAME) + 1);
    const needed = Math.floor(s.report / airtime(FRAME, s.rate) + 1e-9) + 1;
    const r = result(s);
    assert.equal(r.idle > 1e-9, n * airtime(FRAME, s.rate) < airtime(FRAME, s.rate) + s.report - 1e-6, `${JSON.stringify(s)} ${n} ${needed} ${r.idle}`);
  }
});

test("Linux's limit keeps the wire busy with at most three times what leaves between two reports", () => {
  for (const s of all) {
    if (s.limit !== "linux") continue;
    const r = result(s);
    assert.equal(r.idle, 0);
    const between = s.report / airtime(FRAME, s.rate) + 1;
    assert.ok(r.limit <= 3 * between * FRAME, `${JSON.stringify(s)} ${r.limit / FRAME} for ${between}`);
  }
});

test("a full ring at 1 Gbit/s waits what the text says", () => {
  near(result(START).wait, SLOTS * airtime(FRAME, 1), 0.01, "wait");
});

test("words from the text set the figure", () => {
  assert.deepEqual(state("limit=linux rate=10 report=200"), { rate: 10, report: 200e3, limit: "linux" });
  for (let i = 0; i < STEPS; i++) assert.equal(bytesAt(stepOf(bytesAt(i) as number)), bytesAt(i));
});

test("the recorded small packets waited for a ring that was full or a batch of 64 short of it", () => {
  const { p10, p90 } = waits.priority; // µs
  assert.ok(p10 > ((SLOTS - 64) * airtime(FRAME, 1)) / 1e3 - 150, `${p10}`);
  assert.ok(p90 < (SLOTS * airtime(FRAME, 1)) / 1e3 + 150, `${p90}`);
});

test("one late report raises Linux's limit for about a second", () => {
  const h = new Host({ rate: 1, report: 50e3, limit: "linux" });
  h.run(5e8);
  assert.equal(Math.round(h.dql.limit / 1e3), 15);
  h.extra = 300e3;
  h.step();
  while (h.dql.limit < 16e3) h.step();
  const at = h.now;
  assert.equal(Math.round(h.dql.limit / 1e3), 24);
  while (h.dql.limit > 16e3) h.step();
  near(h.now - at, 1e9, 0.01, "time until it falls");
});
