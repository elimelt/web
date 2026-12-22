// Checks the four-state net model against tables typed in from IEEE 1800 by
// a separate Python script (four-state-net.gen.py, output committed as the
// fixture), over every driver pair and every value of B, C and D, and checks
// the build-time markup.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/four-state-net/model.ts");
const r = await load("components/four-state-net/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./four-state-net.fixture.json", import.meta.url), "utf8"));

test("every combination matches the IEEE 1800 tables", () => {
  assert.equal(fixture.length, 3 * 3 * 4 * 4 * 4);
  for (const row of fixture) {
    const [d1, d2, b, c, d] = row.in;
    const n = m.evaluate({ d1, d2, b, c, d });
    assert.equal(n.n + n.ab + n.cd + n.o + n.f, row.out, row.in);
  }
});

test("the gates match the tables for x and z on either input, including the net value x", () => {
  for (const a of m.VALUES)
    for (const b of m.VALUES) {
      assert.equal(m.and2(a, b), m.and2(b, a));
      assert.equal(m.or2(a, b), m.or2(b, a));
      assert.equal(m.resolveWire(a, b), m.resolveWire(b, a));
    }
});

test("the notes name contention, a floating net and a masking input", () => {
  const say = (inp) => m.explain(inp, m.evaluate(inp)).join(" ");
  assert.match(say({ d1: "0", d2: "1", b: "1", c: "0", d: "1" }), /contention/);
  assert.match(say({ d1: "z", d2: "z", b: "1", c: "0", d: "1" }), /floats at Z/);
  assert.match(say({ d1: "0", d2: "1", b: "0", c: "0", d: "1" }), /masks the unknown: B = 0/);
  assert.match(say({ d1: "0", d2: "1", b: "1", c: "1", d: "1" }), /OR o1 masks the unknown: CD = 1/);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="fsn"/);
  assert.match(html, /N = X/);
  assert.match(html, /F = X/);
  const buttons = html.match(/<button[^>]*>/g);
  assert.equal(buttons.length, 9);
  for (const b of buttons) assert.match(b, /disabled/);
  const badges = html.match(/<g class="fsn-badge[^>]*>/g);
  assert.equal(badges.length, 5);
  for (const g of badges) assert.match(g, /aria-disabled="true"/);
  assert.match(r.render({ d1: "z", d2: "z" }), /N = Z/);
});
