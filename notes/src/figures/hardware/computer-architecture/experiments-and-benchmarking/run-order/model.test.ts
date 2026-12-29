import assert from "node:assert/strict";
import { test } from "node:test";
import { MACHINES, clean, session, shuffle, type Machine } from "./model.ts";
import { START, render, verdict } from "./render.ts";

const pc = (order: string, m: Machine) => +(100 * session(order, m).speedup).toFixed(1);
const ORDERS = ["AAAAABBBBB", "ABBA", "BAAB", "ABAB", "ABBAABBA", "AAAABBBB", "A".repeat(20) + "B".repeat(20)];

test("the numbers in the text", () => {
  assert.equal(pc("AAAAABBBBB", "settles"), -2.2);
  assert.equal(pc("ABBA", "settles"), 1.8);
  assert.equal(pc("ABA", "settles"), 1.9);
  // Nothing shorter comes within a quarter of a percent.
  for (const o of ["AB", "BA"]) assert.ok(Math.abs(session(o, "settles").speedup - 0.02) > 0.0025);
  assert.equal(pc("A".repeat(20) + "B".repeat(20), "settles"), -1.9);
  assert.equal(pc("AAAAABBBBB", "steady"), 0.5);
  assert.equal(pc("A".repeat(20) + "B".repeat(20), "steady"), -3.6);
  assert.equal(pc("ABBAABBA", "stumbles"), 7.1);
  assert.equal(pc("BAAB", "stumbles"), -2.9);
  assert.equal(pc("ABBA", "stumbles"), 7.1);
  assert.equal(pc("AAAABBBB", "stumbles"), 2);
  // Slow runs shared out evenly by the coin: the truth again.
  assert.equal(pc("ABBABAAB", "stumbles"), 2);
  assert.ok(pc("AAAABBBB", "settles") < 0 && pc("AAAABBBB", "steady") < 1);
});

test("under a steady slowdown, against the closed form in mean places", () => {
  const d = 0.003;
  for (const o of ORDERS) {
    const place = (v: string) => {
      const at = [...o].flatMap((c, k) => (c === v ? [k] : []));
      return at.reduce((a, b) => a + b) / at.length;
    };
    const want = (1.02 * (1 + d * place("A"))) / (1 + d * place("B")) - 1;
    assert.ok(Math.abs(session(o, "steady").speedup - want) < 1e-12, o);
  }
  assert.ok(Math.abs(session("ABBA", "steady").speedup - 0.02) < 1e-12);
});

test("equal places, equal machine: no order matters when nothing drifts", () => {
  const flat = (o: string) => session(o, "stumbles").times.map((t, k) => t / MACHINES.stumbles.time(k));
  for (const o of ORDERS) flat(o).forEach((t, k) => assert.ok(Math.abs(t - (o[k] === "B" ? 1 / 1.02 : 1)) < 1e-12));
});

test("typed text, short and long", () => {
  assert.equal(clean("ab, ba! c"), "ABBA");
  assert.equal(clean("AB".repeat(300)).length, 40);
  assert.match(verdict(session("", "settles").speedup), /at least one/);
  assert.match(verdict(session("AAA", "settles").speedup), /at least one/);
  const s = shuffle("AAAAABBBBB", Math.random);
  assert.equal([...s].sort().join(""), "AAAAABBBBB");
});

test("the first picture", () => {
  const html = render();
  assert.equal(html.match(/data-run=/g)?.length, START.order.length);
  assert.match(html, /B is 2\.2% slower/);
});

test("the second picture has its own state and field names", () => {
  const html = render("timer", { order: "ABBAABBA", machine: "stumbles" });
  assert.match(html, /B is 7\.1% faster/);
  assert.match(html, /value="stumbles" checked/);
  assert.equal(html.match(/name="machine-timer"/g)?.length, 3);
  assert.doesNotMatch(html, /session/);
});
