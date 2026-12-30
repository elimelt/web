import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import rows from "./curves.json" with { type: "json" };

const read = (path: string) => JSON.parse(readFileSync(new URL("../../../../../../content/ml/serving-systems/mixture-of-experts-experiments/" + path, import.meta.url), "utf8"));

test("the curves are the stored results, and end at the most popular expert's share", () => {
  assert.deepEqual(rows, read("numbers.json")["gapped, block 12, batch size"]);
  const picks = read("picks.json");
  const share = Array<number>(64).fill(0);
  for (const [text, all] of Object.entries<Record<string, string>>(picks.gapped)) {
    const half = Buffer.from(all["12"], "base64").subarray(picks["first half"].gapped[text]);
    for (const e of half) share[e] += 64 / 4 / half.length;
  }
  assert.ok(Math.abs(rows.at(-1)!.picks - Math.max(...share)) < 0.02);
});

test("what the text and the label say of them", () => {
  for (const r of rows.filter((r) => r.tokens <= 64)) assert.deepEqual([r.picks, r.even], [1, 1]);
  assert.equal(rows.at(-1)!.picks.toFixed(1), "3.0");
  assert.equal(Math.round(Math.max(...rows.map((r) => r.even)) * 100), 114);
  // Past the line where arithmetic takes longer, the curve is level.
  for (const r of rows.filter((r) => r.tokens >= 295)) assert.ok(Math.abs(r.picks - 3.03) < 0.01);
});
