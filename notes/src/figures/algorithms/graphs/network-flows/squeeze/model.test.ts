import assert from "node:assert/strict";
import { test } from "node:test";
import { DOTS, NET, NONE, narrowest, next, push, pushAll, reached, route, tip, value, wall, type Step } from "./model.ts";
import { opening, wallNote } from "./render.ts";

const MIDDLE = ["a", "b", "c", "d"];
const walls = Array.from({ length: 16 }, (_, m) => ["s", ...MIDDLE.filter((_, k) => (m >> k) & 1)]);
const limits = walls.map((w) => wall(NONE, w).limit);

/** The best flow by trying every whole-number flow, with no use of paths. */
function best(): number {
  let top = 0;
  const go = (i: number, f: number[]) => {
    if (i === NET.length) {
      const net = (d: string) => NET.reduce((s, a, k) => s + (a.to === d ? f[k] : 0) - (a.from === d ? f[k] : 0), 0);
      if (MIDDLE.every((d) => net(d) === 0)) top = Math.max(top, net("t"));
      return;
    }
    for (let x = 0; x <= NET[i].cap; x++) {
      // sa, sb, ab, ac, ad, bd in order: drop what conservation already rules out.
      const g = [...f, x];
      if (i === 4 && g[0] !== g[2] + g[3] + g[4]) continue;
      if (i === 5 && g[1] + g[2] !== g[5]) continue;
      if (i === 6 && g[3] !== g[6]) continue;
      go(i + 1, g);
    }
  };
  go(0, []);
  return top;
}

/** Runs pushes in every possible order and reports each way of getting stuck. */
function ends(back: boolean, check: (flow: number[]) => void): Map<string, number> {
  const out = new Map<string, number>();
  const seen = new Set<string>();
  const from = (flow: number[]) => {
    if (seen.has(`${flow}`)) return;
    seen.add(`${flow}`);
    check(flow);
    let stuck = true;
    const walk = (path: Step[]) => {
      if (tip(path) === "t") {
        stuck = false;
        from(push(flow, path));
        return;
      }
      for (const s of next(flow, path, back)) walk([...path, s]);
    };
    walk([]);
    if (stuck) out.set(`${flow}`, value(flow));
  };
  from(NONE);
  return out;
}
const legal = (flow: number[]) => {
  NET.forEach((a, i) => assert.ok(flow[i] >= 0 && flow[i] <= a.cap));
  for (const d of MIDDLE) assert.equal(NET.reduce((s, a, i) => s + (a.to === d ? flow[i] : 0) - (a.from === d ? flow[i] : 0), 0), 0);
  for (const w of walls) {
    const { out, back, limit } = wall(flow, w);
    assert.equal(out - back, value(flow));
    assert.ok(value(flow) <= limit);
  }
};

test("the best flow is 12 and the only wall of 12 holds s and b", () => {
  assert.equal(best(), 12);
  assert.equal(Math.min(...limits), 12);
  assert.deepEqual(walls.filter((_, i) => limits[i] === 12), [["s", "b"]]);
  assert.equal([...limits].sort((x, y) => x - y)[1], 13);
  assert.equal(Math.max(...limits), 28);
});

test("forward pushes alone can stop at 7, 11 or 12", () => {
  assert.deepEqual([...new Set(ends(false, legal).values())].sort((a, b) => a - b), [7, 11, 12]);
});

test("with arrows walked backwards, every order ends at 12, and the search has drawn that wall", () => {
  const e = ends(true, legal);
  assert.ok(e.size > 1);
  for (const [k, v] of e) {
    assert.equal(v, 12);
    assert.deepEqual(reached(k.split(",").map(Number), true), ["s", "b"]);
  }
});

test("the states the text names", () => {
  const seven = pushAll(["sadt"]);
  assert.equal(value(seven), 7);
  assert.ok(!reached(seven, false).includes("t"));
  assert.deepEqual(reached(seven, true), DOTS);
  // The widest first path is s a d t, and no other is as wide.
  assert.deepEqual(["sact", "sadt", "sabdt", "sbdt"].map((r) => narrowest(NONE, route(r))), [6, 7, 5, 5]);
  assert.equal(narrowest(seven, route("sbdact")), 5);
  assert.equal(value(push(seven, route("sbdact"))), 12);

  const eleven = pushAll(["sact", "sabdt", "sbdt"]);
  assert.equal(value(eleven), 11);
  assert.ok(!reached(eleven, false).includes("t"));
  assert.deepEqual(wall(eleven, ["s", "b"]), { caps: [7, 5], limit: 12, out: 12, back: 1 });
  assert.equal(narrowest(eleven, route("sbadt")), 1);
});

test("the states the text names: 12 with the cut of 12, 11 with one unit coming back in, and 7 with a path left", () => {
  const full = opening(["sact", "sadt", "sbdt"], "sb", false);
  assert.equal(value(full.flow), 12);
  assert.equal(wallNote(full), "Cut around <i>s</i> <i>b</i>: 7 + 5 = 12 at most. Now 12 out.");
  const v = opening(["sact", "sabdt", "sbdt"], "sb", false);
  assert.equal(wallNote(v), "Cut around <i>s</i> <i>b</i>: 7 + 5 = 12 at most. Now 12 out, 1 back in.");
  assert.equal(value(push(v.flow, route("sbadt"))), 12);
  assert.equal(opening(["sadt"], "", true).inside, null);
});
