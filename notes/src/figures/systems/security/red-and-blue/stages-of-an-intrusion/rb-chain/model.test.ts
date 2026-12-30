import assert from "node:assert/strict";
import { test } from "node:test";
import { at, DELAYS, parse, run, says, start, STEPS, type Id, type State } from "./model.ts";
import { render } from "./render.ts";

const ids = STEPS.map((x) => x.id);
const every: State[] = [];
for (let m = 0; m < 1 << ids.length; m++) for (const delay of DELAYS) every.push({ on: ids.filter((_, i) => m & (1 << i)), delay });

test("days between the reported dates, counted on a calendar", () => {
  const month = { 3: 31, 4: 30, 5: 31, 6: 30, 7: 31, 8: 31 } as Record<number, number>;
  const walk = (m: number, d: number) => {
    let n = 0;
    for (let mm = 3, dd = 7; mm !== m || dd !== d; n++) if (++dd > month[mm]) [mm, dd] = [mm + 1, 1];
    return n;
  };
  assert.equal(at("entry"), walk(5, 13));
  assert.equal(at("noticed"), walk(7, 29));
  assert.equal(at("told"), walk(9, 7));
  assert.deepEqual([at("entry"), at("noticed") - at("entry"), at("told") - at("noticed"), at("told")], [67, 77, 40, 184]);
});

test("with nothing switched on, it is the recorded outcome", () => {
  const o = run(start);
  assert.deepEqual([o.entered, o.inside, o.databases], [true, 77, 51]);
  assert.ok(o.fates.every((f) => f === "as"));
});

test("an alert without a response changes nothing", () => {
  const as = run(start);
  for (const on of [["files"], ["traffic"], ["scan"], ["scan", "files", "traffic"]] as Id[][]) {
    const o = run({ on, delay: Infinity });
    assert.deepEqual([o.entered, o.inside, o.databases, o.fates], [as.entered, as.inside, as.databases, as.fates]);
    assert.ok(o.ignored);
  }
});

test("one more control, or a sooner response, never helps the intruder", () => {
  for (const s of every) {
    const o = run(s);
    for (const id of ids) {
      const more = run({ ...s, on: [...s.on, id] });
      assert.ok(more.inside <= o.inside && more.databases <= o.databases);
    }
    for (const delay of DELAYS) if (delay < s.delay) assert.ok(run({ ...s, delay }).inside <= o.inside);
  }
});

test("segmentation and removed passwords change the reach and not the time", () => {
  for (const id of ["share", "wall"] as Id[]) {
    const o = run({ on: [id], delay: 0 });
    assert.deepEqual([o.inside, o.databases], [77, 3]);
  }
});

test("each state has words, seven rows and no broken value", () => {
  for (const s of every) {
    const html = render(s);
    assert.ok(says(s).head && says(s).tail);
    assert.equal(html.match(/<li class="step/g)?.length, 7);
    assert.doesNotMatch(html, /undefined|NaN|Infinity/);
  }
});

test("a response within a month comes before the first dated use of a stolen password", () => {
  assert.ok(at("entry") + 30 < at("password") && at("password") < at("noticed"));
  assert.match(says({ on: ["files"], delay: 30 }).tail, /before July 5/);
});

test("states named in the text", () => {
  assert.deepEqual(parse("files,wall/7"), { on: ["files", "wall"], delay: 7 });
  assert.deepEqual(parse(""), start);
  assert.equal(parse("files/never")!.delay, Infinity);
  assert.equal(parse("moat"), undefined);
  assert.equal(parse("files/3"), undefined);
});
