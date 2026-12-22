// Checks the breadboard's modified nodal analysis against closed forms for the
// note's worked example, a numpy solve of random netlists
// (breadboard-mna.gen.py writes the fixture), and Kirchhoff's laws as
// properties: currents at every node sum to zero and drops around every loop
// sum to zero.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/breadboard-mna/model.ts");
const r = await load("components/breadboard-mna/render.ts");
const cases = JSON.parse(readFileSync(new URL("./breadboard-mna.fixture.json", import.meta.url)));

const near = (x, y, tol = 1e-9) => assert.ok(Math.abs(x - y) <= tol * Math.max(1, Math.abs(y)), `${x} vs ${y}`);
const h = (node, slot) => ({ node, slot });

test("the worked example: 120 V across 1 Ω and 10 Ω in series", () => {
  const s = m.solve(m.presets.example.parts);
  near(s.i.get("R1"), 120 / 11);
  near(s.v[3], (120 * 10) / 11);
  near(s.p.get("R2"), (120 / 11) ** 2 * 10);
  near(s.p.get("R1") + s.p.get("R2"), -s.p.get("V1"));
  near(s.v[0], 120);
});

test("the loaded divider drops to 100 V, as the note's warning computes", () => {
  const s = m.solve(m.presets.loaded.parts);
  near(s.v[3], 100);
  near(s.i.get("R2"), 10);
  near(s.i.get("R3"), 10);
});

test("series and parallel closed forms", () => {
  const rs = [4.7, 22, 470];
  const series = [
    { id: "V1", kind: "V", a: h(0, 0), b: h(m.RAIL, 0), value: 9 },
    { id: "R1", kind: "R", a: h(0, 1), b: h(1, 0), value: rs[0] },
    { id: "R2", kind: "R", a: h(1, 1), b: h(2, 0), value: rs[1] },
    { id: "R3", kind: "R", a: h(2, 1), b: h(m.RAIL, 2), value: rs[2] },
  ];
  const s = m.solve(series);
  const total = rs.reduce((a, b) => a + b);
  for (const id of ["R1", "R2", "R3"]) near(s.i.get(id), 9 / total);
  near(s.i.get("V1"), -9 / total);
  const parallel = [
    { id: "V1", kind: "V", a: h(0, 0), b: h(m.RAIL, 0), value: 12 },
    ...rs.map((value, k) => ({ id: `R${k + 1}`, kind: "R", a: h(0, k + 1), b: h(m.RAIL, k + 1), value })),
  ];
  const p = m.solve(parallel);
  rs.forEach((value, k) => near(p.i.get(`R${k + 1}`), 12 / value));
  near(-p.i.get("V1"), rs.reduce((a, x) => a + 12 / x, 0));
});

test("random netlists agree with the numpy solve", () => {
  let solved = 0;
  for (const c of cases) {
    const s = m.solve(c.parts);
    assert.equal(Boolean(s.error), c.error, JSON.stringify(c.parts));
    if (c.error) continue;
    solved++;
    for (let n = 0; n < m.NODES; n++) {
      if (c.v[n] === null) assert.equal(s.v[n], null, `node ${n}`);
      else near(s.v[n], c.v[n], 1e-7);
    }
    for (const p of c.parts) near(s.i.get(p.id), c.i[p.id], 1e-7);
  }
  assert.ok(solved > 100);
});

test("KCL holds at every node and KVL around every loop", () => {
  let loops = 0;
  for (const c of cases) {
    if (c.error) continue;
    const s = m.solve(c.parts);
    for (let n = 0; n < m.NODES; n++) {
      const sum = m.kcl(c.parts, s, n).reduce((a, t) => a + t.out, 0);
      assert.ok(Math.abs(sum) < 1e-9 * Math.max(1, ...c.parts.map((p) => Math.abs(s.i.get(p.id)))), `KCL at ${n}: ${sum}`);
    }
    // Every closed walk found by depth-first search through the parts.
    const ids = c.parts.map((p) => p.id);
    const walk = (path) => {
      if (m.closed(path)) {
        const sum = m.drops(path, s).reduce((a, b) => a + b, 0);
        assert.ok(Math.abs(sum) < 1e-9 * 200, `KVL ${path.parts.join(",")}: ${sum}`);
        loops++;
        return;
      }
      if (path.parts.length >= 5) return;
      for (const id of ids) {
        const e = m.extend(c.parts, path, id);
        if (e.ok) walk(e.path);
      }
    };
    for (const id of ids) walk({ parts: [id], nodes: [c.parts.find((p) => p.id === id).a.node, c.parts.find((p) => p.id === id).b.node] });
  }
  assert.ok(loops > 200, `${loops} loops`);
});

test("placement rules", () => {
  const parts = m.presets.example.parts;
  assert.equal(m.place(parts, "R", h(0, 1), h(4, 0), 10).ok, false, "occupied hole");
  assert.equal(m.place(parts, "R", h(5, 0), h(5, 3), 10).ok, false, "same column");
  const e = m.place(parts, "R", h(5, 0), h(6, 3), 10);
  assert.equal(e.ok, true);
  assert.equal(e.id, "R3");
  const shorted = m.solve([{ id: "V1", kind: "V", a: h(0, 0), b: h(1, 0), value: 5 }, { id: "V2", kind: "V", a: h(0, 1), b: h(1, 1), value: 9 }]);
  assert.ok(shorted.error);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="breadboard-mna"/);
  assert.equal((html.match(/<(input|select|button)\b/g) || []).length, (html.match(/<(input|select|button)\b[^>]*\bdisabled\b/g) || []).length);
  assert.equal((html.match(/class="bb-svg/g) || []).length, 2, "wide and tall layouts");
  assert.match(html, /100 V/);
});
