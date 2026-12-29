import assert from "node:assert/strict";
import { test } from "node:test";
import { COST, FETCH, HOLD, MODES, RING, ROW, SHOWN, SOCKET, STEPS, at, perSecond, rateAt, run, stepAt } from "./model.ts";
import measured from "./measured.json" with { type: "json" };
import { curve, facts, render, rows, say, shares } from "./render.ts";

const { interrupt: INTERRUPT, kernel: KERNEL, program: PROGRAM, lag: LAG } = COST;
const near = (a: number, b: number, share: number, what: string) => assert.ok(Math.abs(a - b) <= share * Math.abs(b), `${what}: ${a} is not within ${share * 100}% of ${b}`);

test("every packet is delivered, dropped or still waiting", () => {
  for (const mode of MODES)
    for (const rate of [2000, 60000, 150000, 400000, 1e6]) {
      const r = run(mode, rate);
      const rest = r.offered - r.delivered - r.atCard - r.atSocket;
      assert.ok(Math.abs(rest) <= RING + SOCKET + FETCH, `${mode} ${rate}: ${rest}`);
      const total = Object.values(r.busy).reduce((a, b) => a + b, 0);
      assert.ok(total <= 1 + 1e-9);
      near(r.busy.program, (perSecond(r.delivered, r) * PROGRAM) / 1e6, 0.01 + 5 / Math.max(r.delivered, 1), "program's time");
    }
});

test("one interrupt per packet: the peak and the livelock are where the costs put them", () => {
  const peak = 1e6 / (INTERRUPT + KERNEL + PROGRAM), none = 1e6 / (INTERRUPT + KERNEL);
  const below = run("each", peak * 0.95, { time: 3e5 });
  near(perSecond(below.delivered, below), peak * 0.95, 0.03, "below the peak");
  const between = run("each", (peak + none) / 2, { time: 1e6, warm: 1e5 });
  const left = 1 - ((peak + none) / 2e6) * (INTERRUPT + KERNEL);
  near(perSecond(between.delivered, between), (left / PROGRAM) * 1e6, 0.08, "between");
  assert.equal(run("each", none * 1.1, { warm: 1e5 }).delivered, 0);
});

test("interrupts when the kernel empties the card follow the renewal formula", () => {
  // From one arrival on an empty card to the next: the wait for it, then the
  // lag, the interrupt and the first packet, each lengthened by what comes meanwhile.
  for (const mode of ["poll", "hold"] as const)
    for (const rate of [5e3, 5e4, 3e5, 8e5]) {
      const a = rate / 1e6, first = LAG + INTERRUPT + KERNEL + (mode === "hold" ? HOLD : 0);
      const r = run(mode, rate, { time: 1e6 });
      near(perSecond(r.interrupts, r), 1e6 / (1 / a + first / (1 - a * KERNEL)), 0.03, `${mode} ${rate}`);
    }
});

test("a program that polls keeps its speed and turns packets away at the card", () => {
  for (const rate of [5e5, 1e6]) {
    const r = run("ask", rate);
    near(perSecond(r.delivered, r), 1e6 / (KERNEL + PROGRAM), 0.01, "delivered");
    assert.equal(r.interrupts, 0);
    assert.equal(r.atSocket, 0);
  }
});

test("the drawing holds what the text says", () => {
  assert.equal(stepAt(rateAt(39)), 39);
  assert.ok(at("each", stepAt(79000)).delivered / at("each", stepAt(79000)).offered > 0.99);
  assert.equal(at("each", stepAt(112000)).delivered, 0);
  for (const mode of MODES)
    for (const step of [0, 30, STEPS]) {
      const r = at(mode, step);
      const drawn = r.spans.reduce((n, s) => n + s.for, 0);
      assert.ok(drawn <= SHOWN + 1e-6);
      for (const m of rows(r.spans).matchAll(/M([\d.]+) \d+h([\d.]+)/g)) assert.ok(Number(m[1]) + Number(m[2]) <= ROW + 0.11);
      for (const s of [...shares(r), ...facts(r), say(step, r), curve(mode, step)]) assert.doesNotMatch(s, /NaN|undefined|Infinity/);
    }
  assert.ok(render().length < 40000);
});

test("the simulated program gets what a real one got", () => {
  for (const mode of ["poll", "ask"] as const) {
    assert.equal(measured[mode].length, 14);
    for (const [rate, got] of measured[mode]) {
      const r = run(mode, rate, { time: 4e5 });
      near(r.delivered / r.offered, got / rate, 0.035, `${mode} at ${rate}`);
    }
  }
});
