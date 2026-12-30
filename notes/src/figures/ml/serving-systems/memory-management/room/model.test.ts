import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PROMISES, ROW, ROWS, STATES, cut, layout } from "./model.ts";
import { render } from "./render.ts";

const results = JSON.parse(readFileSync(new URL("../../../../../../content/ml/serving-systems/memory-management/promises.json", import.meta.url), "utf8"));
const rowOf = (name: string): string => (name === "exact" ? "exact length" : name === "blocks" ? "blocks 16, 0% kept free" : `promise ${name}`);

test("the figure shows the recorded averages", () => {
  for (const s of STATES) {
    const r = results.rows[rowOf(s.name)];
    assert.equal(s.running, Math.round(r.running), s.name);
    assert.ok(Math.abs(s.used - r.used) < 6e-4 && Math.abs(s.back - r.sent_back_per_100) <= 0.05 + 1e-9, s.name);
    assert.equal(s.again, Math.round(r.read_again_per_request), s.name);
  }
});

test("nothing overlaps or leaves the memory, and a promise is kept", () => {
  for (const s of STATES) {
    let end = 0;
    for (const [at, p, w, e] of s.requests) {
      assert.ok(at >= end, s.name);
      end = at + p + w + e;
    }
    assert.ok(end <= ROWS * ROW, s.name);
    // The moment drawn is close to the average that is printed beside it.
    assert.ok(Math.abs(s.requests.length - s.running) / s.running < 0.08, `${s.name}: ${s.requests.length} drawn, ${s.running} on average`);
  }
  for (const [, , , e] of STATES.find((s) => s.name === "blocks")!.requests) assert.ok(e < 16);
  for (const name of PROMISES) for (const [, p, w, e] of STATES.find((s) => s.name === name)!.requests) assert.ok(e <= Number(name) && p + w + e <= 8192);
});

test("cutting at rows loses nothing", () => {
  assert.deepEqual(cut(8000, 16500), [
    { row: 0, from: 8000, to: 8192 },
    { row: 1, from: 0, to: 8192 },
    { row: 2, from: 0, to: 116 },
  ]);
  assert.deepEqual(cut(5, 5), []);
  for (const s of STATES) {
    const p = layout(s.requests);
    const sum = (k: "prompt" | "answer" | "empty") => p[k].reduce((a, b) => a + b.to - b.from, 0);
    assert.equal(sum("prompt"), s.requests.reduce((a, r) => a + r[1], 0));
    assert.equal(sum("answer") + sum("empty"), s.requests.reduce((a, r) => a + r[2] + r[3], 0));
    assert.equal(p.starts.length, s.requests.length);
  }
});

test("the page opens on a finished picture", () => {
  const html = render();
  assert.match(html, /<dd data-part="running">56<\/dd>/);
  assert.match(html, /class="rm-prompt" d="M0 0h/);
});
