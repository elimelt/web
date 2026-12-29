// The regex engine and the masks against references that build no automaton:
// regex.fixture.json was written in Python from re's own parser and Brzozowski
// derivatives (quartz-site/plugins/mdx/test/regex-mask.gen.py).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PRESETS, Pattern, allowed, show, type Vocab } from "./model.ts";
import { render, saysHtml, stripHtml, tallyHtml } from "./render.ts";
import { RegexError, compile, fullMatch, walk } from "./regex.ts";
import opening from "./opening.json" with { type: "json" };

const content = new URL("../../../../../../content/ml/serving-systems/", import.meta.url);
const read = (u: URL) => JSON.parse(readFileSync(u, "utf8"));
const vocab: Vocab = read(new URL("structured-output-regex-mask/gpt2-vocab.json", content));
const fixture = read(new URL("./regex.fixture.json", import.meta.url));

for (const entry of fixture) {
  test(`${entry.regex} allows the tokens the derivatives allow`, () => {
    const dfa = compile(entry.regex);
    for (const m of entry.masks) {
      const w = walk(dfa, dfa.start, m.prefix);
      assert.equal(w.state >= 0, m.live, m.prefix);
      const ids = m.live ? allowed(dfa, w.state, vocab) : [];
      assert.equal(ids.length, m.count);
      assert.equal(createHash("sha256").update(ids.join(",")).digest("hex"), m.sha256);
    }
    for (const [s, full, viable] of entry.full) {
      assert.equal(fullMatch(dfa, s), full, s);
      assert.equal(walk(dfa, dfa.start, s).state >= 0, viable, s);
    }
  });
}

test("the JSON object of mask_cost.py needs interegular's 53 states", () => {
  const cost = read(new URL("structured-output/mask_cost.json", content));
  assert.equal(compile(cost.regex).trans.length, cost.t5.live_states);
});

test("the opening state is what the page computes", () => {
  const p = new Pattern(PRESETS[0].pattern);
  assert.deepEqual(JSON.parse(JSON.stringify(show(p, PRESETS[0].text, vocab))), opening);
  // Twice as long a name needs no new mask.
  const longer = p.states('{"name": "Ada King Countess of Lovelace", "age": 36}');
  assert.equal(new Set(longer).size, new Set(opening.states).size);
});

test("odd input", () => {
  assert.throws(() => new Pattern("(ab"), RegexError);
  const p = new Pattern(PRESETS[0].pattern);
  for (const text of ["", "x", '{"nam3', '{"name": "' + "a".repeat(500)]) {
    const s = show(p, text, vocab);
    const html = stripHtml(s, 0) + saysHtml(s, s.states.length - 1) + tallyHtml(s);
    assert.ok(!/undefined|NaN/.test(html), text);
  }
  assert.equal(render(opening as never, 13).match(/<(button|input)(?![^>]*disabled)/), null);
});
