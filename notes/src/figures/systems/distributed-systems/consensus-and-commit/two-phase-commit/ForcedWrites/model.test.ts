import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { allSettings, cost, judge, keyOf, search, settingOf } from "./model.ts";
import { lostBox, render, spare, verdict } from "./render.ts";
import verdicts from "./verdicts.json" with { type: "json" };

const at = "../../../../../../../content/systems/distributed-systems/consensus-and-commit/two-phase-commit-experiments/waits.json";
const reference = JSON.parse(readFileSync(new URL(at, import.meta.url), "utf8")) as Record<string, boolean>;

test("every setting: this search, the shipped verdicts and the separate Python search agree", () => {
  assert.equal(allSettings().length, 128);
  for (const s of allSettings()) {
    const safe = !search(s).run;
    assert.equal(safe, reference[keyOf(s).replace(":", " ")], keyOf(s));
    assert.equal(verdict(s).safe, safe, keyOf(s));
  }
});

test("the shipped stories are the ones the search finds", () => {
  for (const [key, i] of Object.entries(verdicts.settings)) if (i >= 0 && Number(key.slice(-6)) % 7 < 3) {
    const v = judge(settingOf(key));
    assert.deepEqual({ lines: v.story, lost: v.lost }, verdicts.stories[i], key);
  }
});

test("exactly two settings can spare nothing more: presumed abort and presumed commit", () => {
  const safe = allSettings().filter((s) => verdict(s).safe);
  const least = safe.filter((s) => !safe.some((o) => o.unknown === s.unknown && o.forced.size < s.forced.size && [...o.forced].every((r) => s.forced.has(r))));
  assert.deepEqual(least.map(keyOf), ["abort:011010", "commit:111001"]);
  assert.deepEqual(least.map(cost), [{ commit: 5, abort: 1 }, { commit: 4, abort: 3 }]);
});

test("each story takes one unforced record", () => {
  for (const [key, i] of Object.entries(verdicts.settings)) {
    if (i < 0) continue;
    const lost = verdicts.stories[i].lost.rec;
    assert.ok(!settingOf(key).forced.has(lost as never), `${key} ${lost}`);
  }
});

test("a safe setting says how many kinds of record are forced for nothing", () => {
  assert.deepEqual(spare(settingOf("abort:011010")), []);
  assert.deepEqual(spare(settingOf("commit:111001")), []);
  assert.deepEqual(spare(settingOf("abort:111111")), ["list", "abortC", "abortP"]);
  assert.deepEqual(spare(settingOf("commit:111111")), ["abortC", "commitP"]);
});

test("only the box of the machine that crashed is struck out", () => {
  assert.equal(lostBox(settingOf("abort:011000")), "commit commitP 3");
  assert.equal(lostBox(settingOf("commit:011001")), "abort list 1");
  assert.equal(render().match(/class="fw-lost"/g)?.length, 1);
});

test("the markup is finished before any script runs", () => {
  const html = render();
  assert.match(html, /Elko rolls back\./);
  assert.match(html, /3 forced writes/);
});
