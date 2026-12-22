// Checks the regex mask figure against independent references written by
// regex-mask.gen.py, which uses Python's own regex parser and Brzozowski
// derivatives instead of an automaton: the allowed GPT-2 tokens after each
// prefix (count, first ids and a hash of the whole set), full-match answers
// from re.fullmatch and prefix viability on random strings, the 53-state
// minimal DFA that interegular reported for the JSON-object regex in
// mask_cost.json, and the build-time markup.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/regex-mask/model.ts");
const r = await load("components/regex-mask/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./regex-mask.fixture.json", import.meta.url), "utf8"));
const content = new URL("../../../../content/ml/serving-systems/", import.meta.url);
const vocab = JSON.parse(readFileSync(new URL("structured-output-regex-mask/gpt2-vocab.json", content), "utf8"));
const maskCost = JSON.parse(readFileSync(new URL("structured-output/mask_cost.json", content), "utf8"));

test("the GPT-2 vocabulary file has every r50k_base token, byte fragments as null", () => {
  assert.equal(vocab.length, 50256);
  assert.equal(vocab.filter((t) => t === null).length, 344);
  assert.equal(vocab[0], "!");
  assert.equal(vocab[220], " ");
  assert.equal(vocab[4895], '{"');
});

for (const entry of fixture) {
  test(`allowed tokens match the derivative reference: ${entry.regex}`, () => {
    const dfa = m.compile(entry.regex);
    for (const mk of entry.masks) {
      const w = m.walk(dfa, dfa.start, mk.prefix);
      const live = w.state >= 0 && [...mk.prefix].length === w.consumed;
      assert.equal(live, mk.live, `prefix ${JSON.stringify(mk.prefix)} live`);
      const res = m.mask(dfa, live ? w.state : -1, vocab);
      const ids = res.allowed.map((a) => a.id);
      assert.equal(ids.length, mk.count, `prefix ${JSON.stringify(mk.prefix)} count`);
      assert.deepEqual(ids.slice(0, 20), mk.first);
      assert.equal(createHash("sha256").update(ids.join(",")).digest("hex"), mk.sha256);
      assert.equal(res.allowed.length + res.dead + res.skipped, vocab.length);
    }
  });

  test(`full matches agree with re.fullmatch and prefixes with the derivatives: ${entry.regex}`, () => {
    const dfa = m.compile(entry.regex);
    for (const [s, full, viable] of entry.full) {
      assert.equal(m.fullMatch(dfa, s), full, `fullmatch ${JSON.stringify(s)}`);
      const w = m.walk(dfa, dfa.start, s);
      assert.equal(w.state >= 0 && w.consumed === [...s].length, viable, `viable ${JSON.stringify(s)}`);
    }
  });
}

test("the JSON-object regex of mask_cost.py minimizes to interegular's 53 states", () => {
  const dfa = m.compile(maskCost.regex);
  assert.equal(dfa.trans.length, maskCost.t5.live_states);
  assert.equal(dfa.trans.length, 53);
});

test("minimization: every state is live and no two states are equivalent (table filling)", () => {
  for (const entry of [...fixture, { regex: maskCost.regex }]) {
    const dfa = m.compile(entry.regex);
    const n = dfa.trans.length;
    const atoms = dfa.bounds.length - 1;
    const dead = n; // an explicit dead state
    const next = (q, k) => (q === dead ? dead : dfa.trans[q][k] < 0 ? dead : dfa.trans[q][k]);
    const acc = (q) => q !== dead && dfa.accepting[q];
    const marked = Array.from({ length: n + 1 }, () => new Array(n + 1).fill(false));
    for (let p = 0; p <= n; p++) for (let q = 0; q <= n; q++) marked[p][q] = acc(p) !== acc(q);
    for (let changed = true; changed; ) {
      changed = false;
      for (let p = 0; p <= n; p++)
        for (let q = p + 1; q <= n; q++) {
          if (marked[p][q]) continue;
          for (let k = 0; k < atoms; k++) {
            const [x, y] = [next(p, k), next(q, k)];
            if (marked[x][y]) {
              marked[p][q] = marked[q][p] = changed = true;
              break;
            }
          }
        }
    }
    for (let p = 0; p <= n; p++) for (let q = p + 1; q <= n; q++) assert.ok(marked[p][q], `${entry.regex}: states ${p} and ${q} are equivalent`);
  }
});

test("parse errors are reported, not thrown past the figure", () => {
  for (const bad of ["(ab", "a)", "[a-", "*a", "a{3,2}", "\\q", "a^b"]) assert.throws(() => m.compile(bad), m.RegexError, bad);
  assert.equal(m.compile("[]a]").trans.length, 2);
  assert.equal(m.setLabel([[48, 57]]), "[0-9]");
  assert.equal(m.setLabel(m.complement([[34, 34]])), '[^"]');
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="regex-mask"/);
  const controls = html.match(/<(button|input|select)\b[^>]*>/g);
  assert.ok(controls.length >= 3);
  for (const c of controls) assert.match(c, /\bdisabled\b/);
  // The build-time token panel is the real mask for the default state.
  const s = r.initialState({});
  const dfa = m.compile(s.regex);
  const w = m.walk(dfa, dfa.start, s.output);
  const res = m.mask(dfa, w.state, vocab);
  assert.match(html, new RegExp(`${res.allowed.length.toLocaleString("en-US")}</strong> allowed`));
  // initial.json, which the build renders, is what the figure computes from the vocabulary for every preset.
  for (const [k, p] of Object.entries(r.PRESETS)) {
    const d = m.compile(p.regex);
    const pos = m.walk(d, d.start, p.output);
    assert.deepEqual(r.INITIALS[k], r.summarize(m.mask(d, pos.state, vocab), vocab), k);
    const h = r.render({ preset: k });
    assert.match(h, new RegExp(`data-preset="${k}"`));
    assert.equal((h.match(/<svg/g) || []).length, 1);
  }
});
