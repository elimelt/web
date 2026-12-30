import assert from "node:assert/strict";
import { test } from "node:test";
import { FIRST, LIMIT, STOPS, WINDOW, asked, data, keptPositions, pieces, ranOn, sound, split, transcript } from "./model.ts";
import { render } from "./render.ts";

test("pieces cover the window once, in order, for every clip and cut", () => {
  data.clips.forEach((_, clip) => {
    for (const after of STOPS)
      for (const end of STOPS) {
        const p = pieces({ clip, after, end, whole: false });
        assert.equal(p[0].from, 0);
        assert.equal(p.at(-1)!.to, WINDOW);
        p.slice(1).forEach((q, i) => assert.equal(q.from, p[i].to));
        assert.equal(keptPositions({ clip, after, end, whole: false }), sound(data.clips[clip]) + after + end);
      }
    assert.equal(keptPositions({ clip, after: 0, end: 0, whole: true }), WINDOW);
  });
});

test("every cut has a transcript and a count over all sentences", () => {
  assert.equal(data.sentences, 160);
  for (const c of data.clips) for (const a of STOPS) for (const e of STOPS) assert.ok(c.texts[c.cuts[`${a}+${e}`]]);
  assert.equal(Object.keys(data.ran).length, STOPS.length ** 2);
});

test("split finds the first telling and counts the rest", () => {
  assert.deepEqual(split("As we ate, we talked, as we ate, we talked, as we"), { first: "As we ate, we talked,", again: "as we ate, we talked, as we", times: 2 });
  assert.deepEqual(split(" They've never met."), { first: "They've never met.", again: "", times: 1 });
});

test("the figure opens on a sentence that runs on, and ten positions at the far end stop it", () => {
  const { again, times } = split(transcript(FIRST));
  assert.ok(again && times > 5);
  assert.equal(split(transcript({ ...FIRST, end: 10 })).times, 1);
  assert.ok(split(transcript({ ...FIRST, after: 10 })).times > 1);
  assert.equal(ranOn({ ...FIRST, whole: true }), 0);
  assert.ok(render().includes("<em>"));
  assert.equal(LIMIT, 224);
});

test("the buttons in the text show what their sentence says, whichever recording was chosen", () => {
  const other = { clip: 3, after: 25, end: 25, whole: true };
  assert.ok(split(transcript(asked(other, "100,0,0"))).times > 1);
  assert.equal(split(transcript(asked(other, "0,10,0"))).times, 1);
  assert.deepEqual(asked(other, "10,50"), { clip: 3, after: 10, end: 50, whole: false });
  assert.deepEqual(asked(FIRST, "whole"), { ...FIRST, whole: true });
});
