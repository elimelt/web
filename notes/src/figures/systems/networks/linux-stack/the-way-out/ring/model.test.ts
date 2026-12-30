import assert from "node:assert/strict";
import { test } from "node:test";
import { centreSvg, saysHtml, wireSvg } from "./render.ts";
import waits from "../../../../../../../content/systems/networks/linux-stack/the-way-out-experiments/waits.json" with { type: "json" };
import { FRAME, Host, RATES, REPORTS, SLOTS, SMALL, START, STEPS, WINDOW, airtime, bytesAt, result, settle, state, stepOf, type State } from "./model.ts";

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

test("Linux's limit keeps the wire busy, and is twice what leaves between two reports", () => {
  for (const s of all) {
    if (s.limit !== "linux") continue;
    const r = result(s);
    assert.equal(r.idle, 0);
    const between = Math.floor(s.report / airtime(FRAME, s.rate) + 1e-9) + 1;
    if (r.limit <= SLOTS * FRAME) assert.equal(r.limit, 2 * between * FRAME, JSON.stringify(s));
  }
});

test("a full ring at 1 Gbit/s waits what the text says", () => {
  near(result(START).wait, SLOTS * airtime(FRAME, 1), 0.01, "wait");
});

test("words from the text set the figure", () => {
  assert.deepEqual(state("limit=linux rate=10 report=200"), { rate: 10, report: 200e3, limit: "linux" });
  for (let i = 0; i < STEPS; i++) assert.equal(bytesAt(stepOf(bytesAt(i) as number)), bytesAt(i));
});

test("the recorded small packets waited for a ring that was full or a batch of 64 short of it, and the rest of a cut buffer", () => {
  const { p10, p90 } = waits.priority; // µs
  assert.ok(p10 > ((SLOTS - 64) * airtime(FRAME, 1)) / 1e3 - 150, `${p10}`);
  assert.ok(p90 < ((SLOTS + 45) * airtime(FRAME, 1)) / 1e3, `${p90}`);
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

test("the wait is the time above the ring and then what the ring held before the packet", () => {
  for (const s of all) {
    const r = result(s);
    assert.ok(r.above >= s.report, "it gets in with a report, never before");
    const inside = r.wait - r.above - airtime(SMALL, s.rate);
    // The frame that is on the wire when it gets in may be partly out.
    assert.ok(inside <= r.ahead * airtime(FRAME, s.rate) + 1e-6 && inside >= (r.ahead - 1) * airtime(FRAME, s.rate) - 1e-6, `${JSON.stringify(s)} ${inside} ${r.ahead}`);
  }
});

test("Linux goes on from the limit it had: up within milliseconds, down after a second, to where it would settle anyway", () => {
  for (const rate of RATES)
    for (const was of REPORTS)
      for (const report of REPORTS) {
        const r = result({ rate, report, limit: "linux", from: { rate, report: was } });
        const fresh = result({ rate, report, limit: "linux" });
        const end = r.path.at(-1);
        if (r.limit > r.began) assert.ok(end!.at < 2.1 * 1e6 / Math.min(1, rate), `${rate} ${was} ${report} ${end!.at}`);
        // Where the slots ran out before the limit, the second had long gone by.
        if (r.limit < r.began && r.began <= SLOTS * FRAME) assert.ok(end!.at > 1e9);
        assert.ok(r.limit <= Math.max(fresh.limit, SLOTS * FRAME) + FRAME);
        assert.equal(r.idle, 0);
        // The skipped seconds, run in full.
        const h = new Host({ rate, report: was, limit: "linux" });
        settle(h);
        h.change({ rate, report });
        h.run(h.now + 3.2e9);
        assert.ok(Math.abs(h.dql.limit - r.limit) <= FRAME, `${rate} ${was} ${report}: ${h.dql.limit} for ${r.limit}`);
      }
});

test("what the text says of the figure's states", () => {
  const at = (words: string) => result(state(words));
  assert.match(centreSvg(at("limit=8000")), />74 µs<.*>62 µs of it in the scheduler</);
  assert.match(centreSvg(at("limit=ring")), />3\.1 ms</);
  assert.equal(at("limit=8000").idle, 0);
  assert.match(centreSvg(at("limit=5000")), />63 µs<.*>62 µs of it in the scheduler</);
  near(at("limit=5000").idle, 0.2, 0.1, "a fifth");
  near(at("limit=8000 rate=10").idle, 0.86, 0.01, "86%");
  const say = (words: string) => saysHtml(state(words), at(words));
  assert.match(say("limit=linux"), /tried 1\.5 KB, 4\.5 KB, 11 KB, 15 KB and stayed there after 310 µs/);
  assert.match(say("limit=linux report=100 was=50"), /from 15 KB to 27 KB within 330 µs/);
  assert.match(say("limit=linux report=50 was=100"), /from 27 KB to 15 KB but took a second or two/);
});

test("the packet's bar ends where its mark stands, and at the edge if it leaves later", () => {
  for (const s of all) {
    const r = result(s);
    const end = r.wait > WINDOW ? 1000 : (r.wait / WINDOW) * 1000;
    if (r.above < WINDOW && r.wait - r.above > 1e3) assert.ok(wireSvg(r).includes(`29H${end.toFixed(1)}V36`) || wireSvg(r).includes(`29H${end}V36`), JSON.stringify(s));
  }
});
