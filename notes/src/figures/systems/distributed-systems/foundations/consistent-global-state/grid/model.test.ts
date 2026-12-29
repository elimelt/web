import assert from "node:assert/strict";
import { test } from "node:test";
import { WAITS, allowed, bothDown, route, verdict, type Rules, type State } from "./model.ts";

const RULES: Rules[] = Array.from({ length: 8 }, (_, bits) => WAITS.filter((_, i) => bits & (1 << i)).map((w) => w.id));

/** Every order of the six events, kept if each message is sent before it is acted on. */
function brute(rules: Rules) {
  let runs = 0;
  let through = 0;
  const reached = new Set<string>();
  for (let bits = 0; bits < 64; bits++) {
    const order = Array.from({ length: 6 }, (_, i) => (bits >> i) & 1);
    if (order.reduce((a, b) => a + b, 0) !== 3) continue;
    const when = new Map<string, number>();
    const k = [0, 0];
    order.forEach((s, i) => when.set(`${s}.${++k[s]}`, i));
    if (!WAITS.every((w) => !rules.includes(w.id) || when.get(w.from.join("."))! < when.get(w.to.join("."))!)) continue;
    runs++;
    const s: State = [0, 0];
    let hit = false;
    reached.add("0,0");
    for (const e of order) {
      s[e]++;
      reached.add(`${s}`);
      hit ||= bothDown(s);
    }
    through += Number(hit);
  }
  return { runs, through, reached };
}

test("paths through the grid are the orders that keep every message forward", () => {
  for (const rules of RULES) {
    const v = verdict(rules);
    const b = brute(rules);
    assert.deepEqual([v.runs, v.through], [b.runs, b.through], `${rules}`);
    if (b.runs) assert.equal(v.states, b.reached.size, `${rules}`);
  }
});

test("the four verdicts", () => {
  const word = (...r: Rules) => verdict(r).word;
  assert.deepEqual(verdict([]), { states: 16, runs: 20, through: 18, word: "possible" });
  assert.equal(word("back"), "never");
  assert.equal(word("bothA"), "possible");
  assert.equal(word("bothB"), "possible");
  assert.equal(word("bothA", "bothB"), "certain");
  assert.equal(word("back", "bothA"), "stuck");
});

test("a route passes the state asked for, keeps the rules, and is lucky where it can be", () => {
  assert.ok(!route([])!.some(bothDown));
  assert.ok(route(["bothA", "bothB"])!.some(bothDown));
  assert.equal(route(["back", "bothA"]), null);
  for (const rules of RULES) {
    for (let a = 0; a <= 3; a++) {
      for (let b = 0; b <= 3; b++) {
        const r = route(rules, [a, b]);
        if (!r) continue;
        assert.ok(r.some((s) => s[0] === a && s[1] === b));
        assert.ok(r.every((s) => allowed(s, rules)));
        r.slice(1).forEach((s, i) => assert.equal(s[0] + s[1], r[i][0] + r[i][1] + 1));
      }
    }
  }
});
