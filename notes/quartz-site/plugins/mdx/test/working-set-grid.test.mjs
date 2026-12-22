// Checks the working set grid's three policies against the independent
// Python implementation in working-set-grid.gen.py (faults and resident-set
// size at every reference, for 150 random phased reference strings), against
// Denning's example in the note (W at t = 6, 8, 10 with T = 4), and against
// Prieve and Fabry's properties of VMIN: the same faults as WS(T) and a
// resident set inside W(t, T) at every t.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/working-set-grid/model.ts");
const { render } = await load("components/working-set-grid/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(path.join(here, "working-set-grid.fixture.json"), "utf8"));

test("Denning's example: W(6,4) = {a,b,c}, W(8,4) = {a,b,d,e}, W(10,4) = {d,e}", () => {
  const refs = m.parseRefs("abacbadede");
  const names = (t) => m.workingSetAt(refs, t, 4).map((p) => m.PAGES[p]).join("");
  assert.equal(names(6), "abc");
  assert.equal(names(8), "abde");
  assert.equal(names(10), "de");
  assert.equal(m.DEFAULT_REFS.slice(0, 10), "abacbadede");
});

test("all three policies match the Python implementation", () => {
  for (const c of fixture) {
    const refs = m.parseRefs(c.refs);
    const runs = { ws: m.workingSet(refs, c.T), vmin: m.vmin(refs, c.T), lru: m.lru(refs, c.m) };
    for (const k of ["ws", "vmin", "lru"]) {
      assert.equal(runs[k].faults, c[k].faults, `${k} ${c.refs} T=${c.T} m=${c.m}`);
      assert.deepEqual(runs[k].sizes, c[k].sizes, `${k} ${c.refs} T=${c.T} m=${c.m}`);
      assert.equal(runs[k].spaceTime, c[k].sizes.reduce((a, b) => a + b, 0));
    }
  }
});

test("VMIN faults exactly where WS faults and holds a subset of W(t, T)", () => {
  let x = 5;
  const rand = () => ((x = (x * 1103515245 + 12345) >>> 0), x / 2 ** 32);
  for (let k = 0; k < 400; k++) {
    const refs = Array.from({ length: 1 + Math.floor(rand() * 30) }, () => Math.floor(rand() * 6));
    const T = 1 + Math.floor(rand() * 12);
    const w = m.workingSet(refs, T);
    const v = m.vmin(refs, T);
    assert.deepEqual(v.fault, w.fault);
    v.resident.forEach((row, t) => row.forEach((r, p) => assert.ok(!r || w.resident[t][p], `t=${t} p=${p}`)));
    assert.ok(v.spaceTime <= w.spaceTime);
    // With enough frames, LRU faults only on first references.
    assert.equal(m.lru(refs, 6).faults, new Set(refs).size);
  }
});

test("render returns the finished figure with its controls disabled", () => {
  const html = render();
  assert.match(html, /<figure class="working-set-grid"/);
  for (const tag of html.match(/<button\b[^>]*>/g)) assert.match(tag, /disabled/, tag);
  assert.doesNotMatch(html, /tabindex="0"/);
  assert.match(html, /W\(8, 4\) = \{a, b, d, e\}/);
  assert.equal((html.match(/<svg class="working-set-grid-svg/g) ?? []).length, 2);
  assert.equal((html.match(/<tr class="working-set-grid-row/g) ?? []).length, 3);
});
