import assert from "node:assert/strict";
import { test } from "node:test";
import reference from "./lookup_reference.json" with { type: "json" };
import { OWN, STORED, WINDOW, resume, scene } from "./model.ts";
import { dropped, render, rows, verdict } from "./render.ts";

const set = (xs: number[]): Set<string> => new Set(xs.map(String));

test("the lookup gives what lookup.py gave on 400 random caches", () => {
  for (const c of reference) {
    const names = Array.from({ length: c.n }, (_, i) => String(i));
    assert.equal(resume({ kv: set(c.kv), tails: set(c.tails), states: set(c.states) }, names, c.reach), c.resume);
  }
});

test("the second prompt reuses all or nothing, the third everything it shares", () => {
  for (let at = 0; at <= STORED; at++) {
    const s = scene(at);
    assert.equal(s.second.attention, at);
    assert.equal(s.second.reused, at === STORED ? STORED : 0);
    assert.equal(s.second.window, s.second.reused);
    assert.equal(s.second.recurrent, s.second.reused);
    assert.equal(s.third.reused, at);
    assert.equal(s.third.length, at + OWN);
    assert.equal(s.savedAtCut, at > 0 && at < STORED);
  }
});

test("the second prompt adds only the K,V that the first had dropped", () => {
  for (let at = 1; at < STORED; at++) {
    const [from, to] = dropped(at);
    const needed = Array.from({ length: Math.min(at, WINDOW) }, (_, i) => at - 1 - i);
    assert.equal(to - from, needed.filter((block) => block < STORED - WINDOW).length);
  }
  assert.match(rows(scene(23)), /K,V of 256 more/);
  assert.match(rows(scene(20)), /K,V of 1,024 more/);
});

test("the opening markup is the scene it says it is", () => {
  assert.match(render(), /shares 5,632 tokens/);
  assert.match(verdict(scene(STORED)), /reuses all 6,144/);
  assert.doesNotMatch(render(), /NaN|undefined/);
  // Window and recurrent layers have no place for the second prompt; all rows have one for the third.
  assert.equal(render().match(/no place to start/g)?.length, 2);
  assert.equal(render().match(/can start here/g)?.length, 3);
});
