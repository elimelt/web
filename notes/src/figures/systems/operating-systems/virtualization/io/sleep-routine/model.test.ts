import assert from "node:assert/strict";
import { test } from "node:test";
import { every, fault, right, spare, type Line, type Setup } from "./model.ts";
import { sayHtml } from "./render.ts";

const setup = (words: string, late = false, driverMb = true): Setup => ({ lines: words.split(" ").filter(Boolean) as Line[], late, driverMb });

/** An independent machine: two processors with store buffers, every step of either in every order, nothing merged. */
function strands({ lines, late, driverMb }: Setup): boolean {
  type M = { pc: number[]; mem: { idx: number; wake: number }; buf: [string, number][][]; bell: boolean; over: boolean };
  const driver = ["post", ...(driverMb ? ["mb"] : []), "check"];
  const seen = new Set<string>();
  const stack: M[] = [{ pc: [0, 0], mem: { idx: 0, wake: 0 }, buf: [[], []], bell: false, over: false }];
  while (stack.length) {
    const m = stack.pop()!;
    const key = JSON.stringify(m);
    if (seen.has(key)) continue;
    seen.add(key);
    const next: M[] = [];
    const copy = () => structuredClone(m);
    for (const who of [0, 1]) {
      if (m.buf[who].length) {
        const c = copy();
        const [k, v] = c.buf[who].shift()!;
        c.mem[k as "idx"] = v;
        next.push(c);
      }
      const op = who ? driver[m.pc[1]] : lines[m.pc[0]];
      if (!op || (who === 0 && m.over)) continue;
      const c = copy();
      c.pc[who]++;
      const store = (k: "idx" | "wake") => (late ? c.buf[who].push([k, 1]) : (c.mem[k] = 1));
      if (op === "post") store("idx");
      else if (op === "ask") store("wake");
      else if (op === "mb") { if (m.buf[who].length) continue; }
      else if (op === "check") c.bell ||= c.mem.wake === 1;
      else if (op === "look") c.over = c.mem.idx === 1;
      else {
        if (m.buf[0].length) continue;
        c.over = c.bell;
        if (!c.bell) { c.pc[who]--; if (m.pc[1] === driver.length && !m.buf[1].length) return true; continue; }
      }
      next.push(c);
    }
    stack.push(...next);
  }
  return false;
}

test("the routines the text talks about", () => {
  const n = (w: string, late = false, mb = true) => { const r = every(setup(w, late, mb)); return [r.stranded, r.orders.length]; };
  assert.deepEqual(n("look ask sleep"), [1, 8]);
  assert.deepEqual(n("look ask look sleep"), [0, 10]);
  assert.deepEqual(n("ask look sleep"), [0, 8]);
  assert.deepEqual(n("look ask look sleep", true), [1, 18]);
  assert.deepEqual(n("look ask mb look sleep", true), [0, 10]);
  assert.deepEqual(n("look ask mb look sleep", true, false), [4, 25]);
  assert.equal(spare(setup("look ask look sleep")), 0);
  assert.equal(spare(setup("ask mb look sleep", true)), -1);
});

test("the same verdict as a machine with store buffers, for every routine of up to six lines", () => {
  const cards: Line[] = ["look", "ask", "mb"];
  let bodies: Line[][] = [[]];
  let tried = 0;
  for (let len = 0; len <= 5; len++) {
    for (const b of bodies) for (const late of [false, true]) for (const driverMb of [true, false]) {
      const s: Setup = { lines: [...b, "sleep"], late, driverMb };
      const r = every(s);
      assert.equal(r.stranded > 0, strands(s), JSON.stringify(s));
      assert.equal(right(s), !strands(s));
      tried++;
    }
    bodies = bodies.flatMap((b) => cards.map((c) => [...b, c]));
  }
  assert.equal(tried, 364 * 4);
});

test("each fault names what a repair changes", () => {
  const cards: Line[] = ["look", "ask", "mb"];
  let bodies: Line[][] = [[]];
  for (let len = 0; len <= 4; len++) {
    for (const b of bodies) for (const late of [false, true]) for (const driverMb of [true, false]) {
      const s: Setup = { lines: [...b, "sleep"], late, driverMb };
      if (right(s)) continue;
      const f = fault(s);
      const only = (lines: Line[], mb = driverMb, l = late) => right({ lines, driverMb: mb, late: l });
      if (f === "never asks") assert.ok(!b.includes("ask"));
      else if (f === "no look after asking") assert.ok(!only(s.lines, true, false) && only([...b, "mb", "look", "sleep"], true));
      else {
        assert.ok(only(s.lines, driverMb, false), "only a late store breaks it");
        const last = b.lastIndexOf("look");
        const fixed = [...b.slice(0, last), "mb", ...b.slice(last), "sleep"] as Line[];
        if (f === "device store late") assert.ok(only(fixed));
        if (f === "driver store late") assert.ok(only(s.lines, true));
        if (f === "both late") assert.ok(!only(fixed) && !only(s.lines, true) && only(fixed, true));
      }
    }
    bodies = bodies.flatMap((b) => cards.map((c) => [...b, c]));
  }
});

test("without a sleep it polls, and an empty routine is said to see nothing", () => {
  assert.match(sayHtml(setup("look"), every(setup("look"))), /never asleep/);
  assert.match(sayHtml(setup(""), every(setup(""))), /never seen/);
  assert.match(sayHtml(setup("ask"), every(setup("ask"))), /never seen/);
  assert.match(sayHtml(setup("sleep"), every(setup("sleep"))), /never asked/);
});
