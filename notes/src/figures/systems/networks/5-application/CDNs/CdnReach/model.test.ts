import assert from "node:assert/strict";
import { test } from "node:test";
import measured from "../../../../../../../content/systems/networks/5-application/CDNs-experiments/measured.json" with { type: "json" };
import land from "../../../../../../../content/systems/networks/5-application/CDNs-experiments/land.json" with { type: "json" };
import { EARTH, HALFWAY, KM_PER_MS, LONGEST, PLACES, inside, kilometres, outline, place, project, rows, rtt, shortest, type Connection } from "./model.ts";
import { START, mapHtml, render, rowsHtml, sum } from "./render.ts";

const total = (viewer: string, origin: string, edge: string, connection: Connection) => rows({ viewer, origin, edge, connection }).map((r) => r.total);

test("the numbers the text quotes", () => {
  assert.equal(rtt("Sydney", "London"), 261);
  assert.equal(Math.round(kilometres(place("Sydney"), place("London")) / 100) * 100, 17000);
  assert.deepEqual(total("Sydney", "London", "Singapore", "new"), [813, 482, 315]);
  assert.deepEqual(total("Sydney", "London", "Sydney", "new"), [813, 291, 30]);
  assert.deepEqual(total("Sydney", "London", "London", "new"), [813, 813, 813]);
  assert.deepEqual(total("Sydney", "London", "Sydney", "open"), [271, 271, 10]);
  assert.deepEqual(total("Sydney", "Johannesburg", "Singapore", "open").slice(0, 2), [338, 282]);
});

test("each strip says how its total comes about", () => {
  const sums = (viewer: string, origin: string, edge: string, connection: Connection) => rows({ viewer, origin, edge, connection }).map((r) => sum(r).replace(/<.?b>/g, ""));
  assert.deepEqual(sums("Sydney", "London", "Singapore", "new"), ["3 × 271 = 813 ms", "3 × 105 + 167 = 482 ms", "3 × 105 = 315 ms"]);
  assert.deepEqual(sums("Sydney", "London", "London", "new"), ["3 × 271 = 813 ms", "3 × 271 + 0 = 813 ms", "3 × 271 = 813 ms"]);
  assert.deepEqual(sums("Sydney", "Johannesburg", "Singapore", "open"), ["338 ms", "105 + 177 = 282 ms", "105 ms"]);
});

test("strips agree with real TCP and TLS within 11 ms", () => {
  for (const s of measured.scenes) {
    for (const connection of ["new", "open"] as const) {
      const [direct, miss, hit] = total(s.viewer, s.origin, s.edge, connection);
      for (const [name, ms] of [["direct", direct], ["miss", miss], ["hit", hit]] as const) {
        const m = s.times[`${name} ${connection}` as keyof typeof s.times];
        assert.equal(m.counted, ms);
        assert.ok(m.median >= ms - 1 && m.median < ms + 11, `${name} ${connection}: ${ms} against ${m.median}`);
      }
    }
  }
});

test("no round trip beats light in glass", () => {
  for (const a of PLACES) for (const b of PLACES) {
    assert.equal(rtt(a.name, b.name), rtt(b.name, a.name));
    if (a !== b) assert.ok(rtt(a.name, b.name) > kilometres(a, b) / KM_PER_MS, `${a.name} ${b.name}`);
  }
});

test("beside the viewer is the best place for an edge, copy or no copy", () => {
  // Except where a detour is faster than the direct route.
  for (const v of PLACES) for (const o of PLACES) {
    const best = total(v.name, o.name, v.name, "new");
    for (const e of PLACES) {
      const t = total(v.name, o.name, e.name, "new");
      assert.ok(t[1] >= best[1] && t[2] >= best[2], `${v.name} ${o.name} ${e.name}`);
    }
  }
});

test("the map keeps distances from its centre, against vectors", () => {
  const unit = (p: { lat: number; lon: number }) => {
    const [a, o] = [(p.lat * Math.PI) / 180, (p.lon * Math.PI) / 180];
    return [Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)];
  };
  for (const a of PLACES) for (const b of PLACES) {
    const [p, q] = [unit(a), unit(b)];
    const angle = Math.acos(Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])) * EARTH;
    assert.ok(Math.abs(Math.hypot(...project(a, b)) - angle) < 1);
    const way = shortest(a, b);
    const length = way.slice(1).reduce((s, x, i) => s + kilometres(way[i], x), 0);
    assert.ok(Math.abs(length - angle) < 1);
  }
  // North is up, east is right.
  assert.ok(project(place("London"), { lat: 60, lon: 0 })[1] > 0);
  assert.ok(project(place("London"), { lat: 51, lon: 20 })[0] > 0);
});

test("cities stand on or beside land", () => {

  for (const p of PLACES) {
    const near = [-1.5, 0, 1.5].some((dx) => [-1.5, 0, 1.5].some((dy) => (land as number[][]).some((r) => inside(r, p.lon + dx, p.lat + dy))));
    assert.ok(near, p.name);
  }
  for (const p of PLACES) for (const r of land as number[][]) for (const [x, y] of outline(p, r).points) assert.ok(Math.hypot(x, y) <= HALFWAY + 1);
});

test("every state draws, on one scale", () => {
  assert.equal(LONGEST, 3 * (10 + 330));
  for (const v of PLACES) for (const o of PLACES) for (const e of PLACES) {
    const c = { viewer: v.name, origin: o.name, edge: e.name, connection: "new" as const };
    assert.ok(!/NaN|undefined/.test(rowsHtml(c)));
    if (e === PLACES[0] || o === PLACES[3]) assert.ok(!/NaN|undefined/.test(mapHtml(c)));
  }
  assert.ok(render(START).length < 40000, String(render(START).length));
});
