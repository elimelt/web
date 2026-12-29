import assert from "node:assert/strict";
import { test } from "node:test";
import { ADDRESS, ROUTES, paint, walk, width } from "./model.ts";
import { render } from "./render.ts";

test("the walk and the painted line both give the narrowest route", () => {
  const line = paint();
  for (let a = 0; a < 16; a++) {
    const want = ROUTES.filter((r) => a >= r.start && a < r.start + width(r.len)).sort((x, y) => y.len - x.len)[0].name;
    assert.equal(walk(a).filter((b) => b.route).at(-1)!.route, want, `walk ${a}`);
    assert.equal(line[a], want, `paint ${a}`);
  }
});

test("what the drawing's label and the text say", () => {
  assert.deepEqual(walk(ADDRESS).map((b) => b.route ?? ""), ["A", "B", "", "C"]);
  assert.ok(render().includes(`below reads ${paint().join(" ")}.`));
});
