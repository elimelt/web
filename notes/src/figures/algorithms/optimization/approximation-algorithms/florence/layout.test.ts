import assert from "node:assert/strict";
import { test } from "node:test";
import { NARROW, WIDE, boxWidth, marks, middle, type Point } from "./layout.ts";
import { FAMILIES, MARRIAGES, groups } from "./model.ts";

const triangles: number[][] = [];
for (let a = 0; a < 20; a++) for (let b = a + 1; b < 20; b++) for (let c = b + 1; c < 20; c++) if (new Set([a, b, c].flatMap((i) => MARRIAGES[i])).size === 3) triangles.push([a, b, c]);

for (const l of [WIDE, NARROW]) {
  const box = (f: string, by = 0) => [l.at[f][0] - boxWidth(l, f) / 2 - by, l.at[f][1] - l.tall / 2 - by, l.at[f][0] + boxWidth(l, f) / 2 + by, l.at[f][1] + l.tall / 2 + by];
  const inside = ([x, y]: Point, [a, b, c, d]: number[]) => x > a && x < c && y > b && y < d;

  test(`${l.name}: names stay inside the drawing and off one another`, () => {
    for (const f of FAMILIES) {
      const [a, b, c, d] = box(f);
      assert.ok(a >= 0 && b >= 0 && c <= l.width && d <= l.height, `${f} ${[a, b, c, d]}`);
      for (const g of FAMILIES) {
        const o = box(g, 6);
        if (f < g) assert.ok(c <= o[0] || a >= o[2] || d <= o[1] || b >= o[3], `${f} on ${g}`);
      }
    }
  });

  test(`${l.name}: no line runs behind a third family, and no two cross`, () => {
    MARRIAGES.forEach(([p, q], i) => {
      const at = (t: number): Point => [l.at[p][0] + t * (l.at[q][0] - l.at[p][0]), l.at[p][1] + t * (l.at[q][1] - l.at[p][1])];
      for (const f of FAMILIES) if (f !== p && f !== q) for (let t = 0; t <= 1; t += 0.01) assert.ok(!inside(at(t), box(f, 3)), `${p}–${q} behind ${f}`);
      const side = (a: Point, b: Point, c: Point) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
      for (const [r, s] of MARRIAGES.slice(i + 1)) {
        if ([r, s].some((f) => f === p || f === q)) continue;
        const [a, b, c, d] = [p, q, r, s].map((f) => l.at[f]);
        assert.ok(side(a, b, c) === side(a, b, d) || side(c, d, a) === side(c, d, b), `${p}–${q} crosses ${r}–${s}`);
      }
    });
  });

  test(`${l.name}: the numbers on claims can be read`, () => {
    MARRIAGES.forEach((_, i) => FAMILIES.forEach((f) => assert.ok(!inside(middle(l, i), box(f, 8)), `${MARRIAGES[i]} ${f}`)));
    assert.equal(triangles.length, 3);
    for (const t of triangles) {
      const [g] = groups(t);
      const [m] = marks(l, g);
      for (const f of FAMILIES) assert.ok(!inside(m.at, box(f, 8)), `${g.families} ${f}`);
    }
  });
}
