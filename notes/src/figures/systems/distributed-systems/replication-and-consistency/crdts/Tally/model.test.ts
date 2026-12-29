// The reference keeps every bird as a member of a set and merges by union.
import assert from "node:assert/strict";
import { test } from "node:test";
import { PHONES, START, other, play, total, type Phone, type Step } from "./model.ts";

function birdsHeardOf(steps: Step[]): Record<Phone, number> {
  const has: Record<Phone, Set<string>> = { Iris: new Set(), Omar: new Set() };
  const sent: Array<[Phone, Set<string>]> = [];
  steps.forEach((s, i) => {
    if ("saw" in s) has[s.saw].add(`bird ${i}`);
    else if ("send" in s) sent.push([s.send, new Set(has[s.send])]);
    else for (const b of sent[s.deliver][1]) has[other(sent[s.deliver][0])].add(b);
  });
  return { Iris: has.Iris.size, Omar: has.Omar.size };
}

test("the larger count per phone is the number of birds heard of, on any network", () => {
  let x = 7;
  const rand = (n: number) => (x = (x * 48271) % 2147483647) % n;
  for (let t = 0; t < 3000; t++) {
    const steps: Step[] = [];
    let sent = 0;
    for (let k = 0; k < 25; k++) {
      const p = PHONES[rand(2)];
      const c = rand(3);
      if (c === 0) steps.push({ saw: p });
      else if (c === 1) sent = steps.push({ send: p }) && sent + 1;
      else if (sent) steps.push({ deliver: rand(sent) });
    }
    const w = play(steps);
    const want = birdsHeardOf(steps);
    for (const p of PHONES) assert.equal(total(w.phone[p].per), want[p]);
  }
});
test("the opening state, as the note tells it", () => {
  const w = play(START);
  assert.deepEqual(PHONES.map((p) => [w.phone[p].sum, w.phone[p].max, total(w.phone[p].per)]), [[9, 5, 6], [9, 5, 6]]);
  const again = play([...START, { deliver: 0 }]);
  assert.deepEqual([again.phone.Omar.sum, again.phone.Omar.max, total(again.phone.Omar.per)], [12, 5, 6]);
});
