import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LOG, NO, YES, asked, atTheTop, keepOf, lookups, share } from "./model.ts";
import { barsHtml, logHtml, render } from "./render.ts";

const file = new URL("../../../../../../../content/systems/research/networking/development-of-the-dns-experiments/replay.json", import.meta.url);
const replay: { yes: number; no: number; asked: Record<string, number> }[] = JSON.parse(readFileSync(file, "utf8"));

test("Unbound asks the root as often as the figure says, name by name", () => {
  assert.equal(replay.length, YES.length * NO.length);
  for (const r of replay)
    for (const row of LOG)
      assert.equal(asked(row.at, keepOf(row, r)).length, r.asked[row.name], `${row.name} at ${r.yes}, ${r.no}`);
});

test("the numbers in the text", () => {
  assert.deepEqual(lookups(), { yes: 228, no: 12 });
  assert.equal(share(lookups()), 5);
  assert.deepEqual(atTheTop({ yes: 0, no: 0 }), lookups());
  assert.deepEqual(atTheTop({ yes: 2880, no: 0 }), { yes: 12, no: 12 });
  assert.deepEqual(atTheTop({ yes: 2880, no: 1440 }), { yes: 12, no: 5 });
  assert.deepEqual(atTheTop({ yes: 60, no: 0 }), { yes: 146, no: 12 }); // 158 in all, 8%
});

test("the figure claims only what is cached: the domain's name servers, not the answer", () => {
  const html = render();
  assert.match(html, /<legend class="dn-words">Cache a domain’s name servers for<\/legend>/);
  assert.match(html, /no query to the root/);
  assert.doesNotMatch(html, /answered here|Cache an answer/);
});

test("a longer time never means more questions", () => {
  for (const row of LOG) {
    const n = [0, 60, 1440, 2880].map((k) => asked(row.at, k).length);
    assert.ok(n.every((x, i) => i === 0 || x <= n[i - 1]));
  }
});

test("the markup draws each lookup once, and marks those that reach the root", () => {
  for (const [yes] of YES)
    for (const [no] of NO) {
      const html = logHtml({ yes, no });
      const top = atTheTop({ yes, no });
      assert.equal(html.match(/<path/g)!.length, 240);
      assert.equal(html.match(/dn-out/g)!.length, top.yes + top.no);
      assert.ok(barsHtml({ yes, no }).includes(`${share(top)}%`));
    }
});
