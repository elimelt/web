import assert from "node:assert/strict";
import { test } from "node:test";
import { COST, FETCH, HOLD, MODES, RING, ROW, SHOWN, SOCKET, STEPS, at, perSecond, rateAt, run, stepAt } from "./model.ts";
import type { Mode } from "./model.ts";
import measured from "./measured.json" with { type: "json" };
import { TOP, curve, dots, got, names, places, render, rows, say, shares, table } from "./render.ts";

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
  assert.equal(say("poll", stepAt(316000)), "Of 316,000 packets a second, the program gets 211,000.");
  assert.equal(say("poll", STEPS), "Of 1,000,000 packets a second, the program gets 126,000.");
  assert.equal(say("ask", STEPS), "Of 1,000,000 packets a second, the program gets 400,000.");
  const mid = at("poll", stepAt(20000)).busy, waits = at("hold", stepAt(20000)), top = at("poll", STEPS).busy;
  near(mid.interrupt, 3 * mid.program, 0.15, "interrupts at 20,000");
  near(waits.busy.interrupt, 0.55 * mid.interrupt, 0.05, "what the card's wait saves");
  assert.deepEqual([at("poll", stepAt(20000)).wait, waits.wait].map(Math.round), [16, 61]);
  near(top.interrupt, 1 / 3, 0.03, "interrupts at a million");
  near(top.kernel + top.waste, 0.4, 0.02, "the kernel's work at a million");
  assert.ok(top.waste > 5 * top.kernel);
  for (const mode of MODES)
    for (const step of [0, 30, STEPS]) {
      const r = at(mode, step);
      const drawn = r.spans.reduce((n, s) => n + s.for, 0);
      assert.ok(drawn <= SHOWN + 1e-6);
      for (const m of rows(r.spans).matchAll(/M([\d.]+) \d+h([\d.]+)/g)) assert.ok(Number(m[1]) + Number(m[2]) <= ROW + 0.11);
      for (const s of [...shares(r), places(mode, step), table(mode, step), say(mode, step), curve(mode, step)]) assert.doesNotMatch(s, /NaN|undefined|Infinity/);
    }
  for (const html of [render(["each", "poll", "hold"], "each 89000"), render(["poll", "ask"], "poll 1000000")]) {
    assert.ok(html.length < 40000);
    assert.equal(html.match(/aria-checked="true"/g)!.length, 1);
  }
});

test("what is delivered and what is dropped adds up to what comes", () => {
  for (const mode of MODES)
    for (const step of [40, 50, STEPS]) {
      const lost = [...places(mode, step).matchAll(/<b[^>]*>([\d,]+)</g)].reduce((n, m) => n + Number(m[1].replaceAll(",", "")), 0);
      near(got(mode, step) + lost, rateAt(step), 0.015, `${mode} at ${rateAt(step)}`);
    }
});

test("the places fill up where the text says they do", () => {
  const top = at("poll", STEPS), asked = at("ask", STEPS), each = at("each", stepAt(112000));
  assert.ok(top.socket > 0.95 * SOCKET && top.ring < 10 && top.atCard === 0);
  assert.ok(asked.ring > 0.95 * RING && asked.atSocket === 0);
  assert.ok(each.socket > 0.95 * SOCKET);
  for (const mode of MODES) for (const step of [0, 30, 45, STEPS]) assert.ok(at(mode, step).ring <= RING && at(mode, step).socket <= SOCKET);
});

test("a card never interrupts more often than packets come", () => {
  assert.match(table("poll", stepAt(56000)), /<td class="iq-cell">29,000.*<td class="iq-cell">56,000</);
});

test("on a phone, no name lies on a line", () => {
  // The plot is about 293 by 192 px there.
  const px = (step: number) => (step / STEPS) * 293, py = (n: number) => 192 * (1 - Math.min(n, TOP) / TOP);
  const WIDE: Record<string, number> = { "one per packet": 85, "off for the kernel": 95, "card waits 50 µs": 94, "off for the program": 108 };
  const MOVE: Record<string, [number, number]> = { above: [0, -19.2], under: [0, 13.2], beside: [-9.6, -6] };
  for (const shown of [["each", "poll", "hold"], ["poll", "ask"]] as Mode[][])
    for (const m of shown) {
      const [, side, left, top, word] = names([m]).match(/iq-(above|under|beside)" style="left:([\d.]+)%;top:([\d.]+)%">([^<]+)/)!;
      const right = 2.93 * Number(left) + MOVE[side][0], from = right - WIDE[word], up = 1.92 * Number(top) + MOVE[side][1];
      for (const line of shown)
        for (let s = 0; s < STEPS; s++)
          for (let k = 0; k < 1; k += 0.1) {
            const at = px(s + k), h = py(got(line, s) * (1 - k) + got(line, s + 1) * k);
            assert.ok(at < from || at > right || h < up || h > up + 12, `${word} lies on ${line} at ${s}`);
          }
    }
  assert.equal(names(["each", "poll", "hold"]).match(/<span/g)!.length, 3);
  assert.equal(dots("each", STEPS), "");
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
