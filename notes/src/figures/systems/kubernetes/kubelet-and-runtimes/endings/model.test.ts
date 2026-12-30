import assert from "node:assert/strict";
import { test } from "node:test";
import { ENDINGS, FROM, TO, spans } from "./model.ts";

const ids = Object.keys(ENDINGS) as (keyof typeof ENDINGS)[];

test("the spans fill each deletion from request to gone, in order", () => {
  for (const id of ids) {
    const s = spans(id);
    assert.equal(s[0].from, 0);
    assert.equal(s.at(-1)!.to, ENDINGS[id].gone);
    s.forEach((x, i) => {
      assert.ok(x.to > x.from, id);
      if (i) assert.equal(x.from, s[i - 1].to);
    });
    assert.ok(ENDINGS[id].looks[0] > FROM && ENDINGS[id].gone < TO);
  }
});

test("every wait ends at a look, and the pod is gone within 20 ms of the last", () => {
  for (const id of ids) {
    const waits = spans(id).filter((x) => x.kind === "waiting");
    assert.equal(waits.length, id === "exited" ? 2 : 1);
    for (const w of waits) assert.ok(ENDINGS[id].looks.includes(w.to));
    assert.ok(ENDINGS[id].gone - waits.at(-1)!.to < 20);
  }
});
