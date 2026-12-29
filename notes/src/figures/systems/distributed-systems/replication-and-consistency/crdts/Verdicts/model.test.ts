// All 5,832 states of the figure, against the definitions in Preguiça, Baquero
// and Shapiro (2018), section 2, with happened-before worked out separately: as
// paths through the drawing instead of sets that phones carry.
import assert from "node:assert/strict";
import { test } from "node:test";
import { HOURS, RULES, SCENES, events, onList, type Act, type Phone, type State } from "./model.ts";

function* states(): Generator<State> {
  const acts: Act[] = [null, "add", "remove"];
  for (let c = 0; c < 3 ** 6 * 8; c++) {
    let k = c;
    const take = (n: number) => { const d = k % n; k = (k - d) / n; return d; };
    const row = () => Array.from({ length: HOURS }, () => acts[take(3)]);
    yield { acts: { Iris: row(), Omar: row() }, heard: [take(2) === 1, take(2) === 1], slow: take(2) === 1 };
  }
}
/** a came before b if they share a phone, or an open join lies between them. */
const before = (s: State, a: { who: Phone; hour: number }, b: { who: Phone; hour: number }) =>
  a.hour < b.hour && (a.who === b.who || s.heard.slice(a.hour, b.hour).some(Boolean));

test("every state agrees with the published definitions", () => {
  let n = 0;
  for (const s of states()) {
    const es = events(s);
    const adds = es.filter((e) => e.act === "add");
    const rmvs = es.filter((e) => e.act === "remove");
    assert.equal(onList("add", es), adds.some((a) => !rmvs.some((r) => before(s, a, r))));
    assert.equal(onList("remove", es), adds.some((a) => rmvs.every((r) => before(s, r, a))));
    const latest = [...es].sort((a, b) => a.stamp - b.stamp).pop();
    assert.equal(onList("last", es), latest?.act === "add");
    assert.equal(onList("final", es), adds.length > 0 && !rmvs.length);
    n++;
  }
  assert.equal(n, 5832);
});
test("no two events carry the same time", () => {
  for (const s of states()) { const t = events(s).map((e) => e.stamp); assert.equal(new Set(t).size, t.length); }
});
test("what the note says of each scene", () => {
  const says = (scene: string) => RULES.map((r) => onList(r, events(SCENES[scene])));
  assert.deepEqual(RULES, ["add", "remove", "last", "final"]);
  assert.deepEqual(says("start"), [true, false, true, false]);
  assert.deepEqual(says("after"), [true, true, true, false]);
  assert.deepEqual(says("slow"), [true, true, false, false]);
});
