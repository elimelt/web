import assert from "node:assert/strict";
import { test } from "node:test";
import { CODE, MOST, moves, parse, type Place, ROOM, run, START, type State, STEP } from "./model.ts";
import { barsHtml, label, movesHtml } from "./render.ts";

const states: State[] = [];
for (const place of ["none", "disk", "zram", "zswap"] as Place[]) for (let idle = 0; idle <= MOST; idle += STEP) for (let busy = STEP; busy <= MOST; busy += STEP) for (const random of [false, true]) states.push({ place, idle, busy, random });

test("every setting has a recording and can be drawn", () => {
  assert.equal(states.length, 240);
  for (const s of states) {
    const r = run(s);
    const html = barsHtml(s) + movesHtml(s) + label(s);
    assert.ok(!/NaN|undefined/.test(html), label(s));
    if (r.killed) continue;
    assert.ok(r.code <= CODE && r.busy <= s.busy && r.idle <= s.idle);
    assert.ok(r.code + r.busy + r.idle + r.pool <= ROOM + 4, `${label(s)} holds ${r.code + r.busy + r.idle + r.pool}`);
  }
});

test("what the text says of the figure", () => {
  assert.deepEqual(START, parse("none 96 24"));
  assert.equal(Math.round(moves(START).read), 431);
  for (const place of ["disk", "zram", "zswap"]) assert.ok(moves(parse(`${place} 96 24`)).read < 0.5, place);
  assert.equal(run(parse("disk 96 24")).first, 38);
  const hot = moves(parse("disk 0 120"));
  assert.deepEqual([hot.read, hot.write].map(Math.round), [64, 33]);
  assert.equal(Math.round(moves(parse("none 0 120")).read), 436);
  assert.equal(Math.round(moves(parse("zram 96 24 random")).read), 570);
  assert.ok(moves(parse("zswap 96 24 random")).read < 0.5);
});

test("without swap nothing larger than 144 MB lives", () => {
  for (const s of states) if (s.place === "none") assert.equal(Boolean(run(s).killed), s.idle + s.busy > 120, label(s));
});

test("the note on what was taken out speaks of packed pages only where there are some", () => {
  for (const s of states) {
    const note = /Taken out(?: <span>(.*?)<\/span>)?</.exec(barsHtml(s))?.[1];
    const gone = s.busy + s.idle - run(s).busy - run(s).idle;
    if (run(s).killed || gone < 1 || s.place === "none" || s.place === "disk") assert.equal(note, undefined, label(s));
    else if (!/disk/.test(note!)) assert.equal(note, run(s).code === CODE ? "packed in memory" : "code dropped, the rest packed in memory");
    else assert.equal([...note!.matchAll(/(\d+) MB/g)].reduce((sum, m) => sum + Number(m[1]), 0), gone, label(s));
  }
});
