import assert from "node:assert/strict";
import { test } from "node:test";
import { H, R, SPOTS, START, W, dist, hiddenShare, judge, move, type Case, type Name, type Plan } from "./model.ts";
import { SAY, drawing, render } from "./render.ts";

test("the hidden share matches counting points", () => {
  for (const d of [0, 20, 47.5, 95, 118]) {
    let inB = 0;
    let deaf = 0;
    for (let x = -R; x <= R; x += 0.5)
      for (let y = -R; y <= R; y += 0.5) {
        if (Math.hypot(x, y) > R) continue;
        inB++;
        if (Math.hypot(x + d, y) > R) deaf++;
      }
    assert.ok(Math.abs(deaf / inB - hiddenShare(d)) < 0.004, `${d}: ${deaf / inB} ${hiddenShare(d)}`);
  }
});

test("the numbers in the text: half the area, and a quarter from half as far", () => {
  assert.equal(Math.round(100 * hiddenShare(dist(START.A, START.B))), 50);
  assert.equal(Math.round(100 * hiddenShare(dist(SPOTS.near.A, SPOTS.near.B))), 25);
  assert.equal(dist(SPOTS.near.A, SPOTS.near.B), dist(START.A, START.B) / 2);
});

test("every spot the text names is the case it names", () => {
  for (const k of ["hidden", "heard", "exposed", "far"] as Case[]) assert.equal(judge(SPOTS[k]), k);
});

test("moves keep the stations inside and apart, and every place draws", () => {
  let plan: Plan = START;
  let s = 3;
  const rand = (n: number) => (s = (s * 48271) % 2147483647) % n;
  const seen = new Set<Case>();
  for (let i = 0; i < 4000; i++) {
    plan = move(plan, "ABC"[rand(3)] as Name, { x: rand(W + 80) - 40, y: rand(H + 80) - 40 });
    const { A, B, C } = plan;
    for (const p of [A, B, C]) assert.ok(p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H);
    assert.ok(Math.min(dist(A, B), dist(A, C), dist(B, C)) >= 24);
    const c = judge(plan);
    seen.add(c);
    const hears = dist(A, C) <= R;
    const reaches = dist(B, C) <= R;
    if (c !== "cut") assert.deepEqual([hears, reaches], { hidden: [false, true], heard: [true, true], exposed: [true, false], far: [false, false] }[c]);
    assert.doesNotMatch(drawing(plan, true), /NaN|undefined/);
  }
  assert.equal(seen.size, 5);
  assert.match(render(), new RegExp(SAY.hidden.slice(0, 20)));
});
