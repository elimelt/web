import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { FIRST, N, type Rule, type Texts, WIDTHS, bleu, followed, kind, members, ratio, shown, stack } from "./model.ts";

const folder = new URL("../../../../../../content/ml/nlp/decoding-strategies-experiments/", import.meta.url);
const json = (f: string) => JSON.parse(readFileSync(new URL(f, folder), "utf8"));
const summary = json("summary.json").results;
const texts = json("dots-texts.json") as Texts[];
const RULES: Rule[] = ["raw", "norm"];

test("scores and counts are those of the sweep's own summary", () => {
  for (const rule of RULES)
    WIDTHS.forEach((_, k) => {
      assert.equal(bleu(rule)[k], summary[rule][k].bleu);
      assert.equal(members("short", rule, k).length, summary[rule][k].under_half_ref);
    });
});

test("unpacked texts are the recorded ones", () => {
  const lines = gunzipSync(readFileSync(new URL("results.jsonl.gz", folder))).toString().trim().split("\n");
  const at = new Map<number, number>();
  let checked = 0;
  for (const l of lines) {
    const r = JSON.parse(l);
    if (!at.has(r.line)) at.set(r.line, at.size);
    for (const rule of RULES) {
      const s = shown(texts[at.get(r.line)!], rule, WIDTHS.indexOf(r.k));
      assert.equal(s.text, r[rule].text);
      assert.ok(Math.abs(s.logp - r[rule].logp) < 0.006);
      assert.equal(s.tokens, r[rule].len + 1);
      checked++;
    }
  }
  assert.equal(checked, 2 * WIDTHS.length * N);
});

test("no two dots share a place, and each stands over its own bin", () => {
  for (const rule of RULES)
    WIDTHS.forEach((_, k) => {
      const s = stack(rule, k);
      assert.equal(new Set(s.map((d) => `${d.col},${d.row}`)).size, N);
      s.forEach((d, i) => {
        const r = Math.min(ratio(i, rule, k), 1.79);
        assert.ok(Math.floor(d.col / 2) * 0.05 <= r + 1e-9 && r < Math.floor(d.col / 2) * 0.05 + 0.05 + 1e-9);
      });
    });
});

test("what the text says of the opening sentence", () => {
  assert.deepEqual(followed, texts[FIRST]);
  assert.equal(kind(FIRST, "raw", 1), "");
  assert.equal(kind(FIRST, "raw", 7), "short");
  assert.equal(kind(FIRST, "norm", 7), "");
  assert.equal(members("english", "norm", 3).length, 4);
  assert.equal(members("english", "norm", 7).length, 21);
});

test("where width 2 finds less than greedy, the opening sentence included", () => {
  const at = (rule: Rule, k: number) => texts.map((t) => shown(t, rule, k).logp);
  const [one, two] = [at("raw", 0), at("raw", 1)];
  assert.equal(two.filter((s, i) => s < one[i] - 0.005).length, json("summary.json").raw_below_greedy["2"]);
  assert.deepEqual([one[FIRST], two[FIRST]], [-12.58, -13.26]);
});
