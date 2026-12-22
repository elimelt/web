// Checks the in-browser BM25 against figure_data.py's reference, which ranks
// the whole SciFact collection with ir_bench.BM25 (itself checked against the
// bm25s library by check_bm25s.py), and checks the scoring identities.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "../../../../content/ml/nlp/reading/information-retrieval-experiments");
const data = JSON.parse(readFileSync(path.join(dir, "bm25-figure.json"), "utf8"));
const expected = JSON.parse(readFileSync(path.join(dir, "bm25-figure-expected.json"), "utf8"));

const model = await load("components/bm25-score/model.ts");
const view = await load("components/bm25-score/view.ts");
const render = await load("components/bm25-score/render.ts");

test("top 10 and relevant rank match the whole-collection Python ranking", () => {
  for (const [qid, settings] of Object.entries(expected)) {
    const p = data.presets[qid];
    for (const s of settings) {
      const ranked = model.rankAll(data, p, s.k1, s.b);
      const top = ranked.slice(0, 10);
      // Python ranks all 5,183 documents; zero-score documents only appear if fewer than 10 contain a term.
      const exp = s.top.filter(([, sc]) => sc > 0);
      exp.forEach(([id, sc], r) => {
        assert.equal(String(p.ids[top[r].i]), id, `${qid} k1=${s.k1} b=${s.b} rank ${r + 1} id`);
        assert.ok(Math.abs(top[r].score - sc) < 1e-9, `${qid} k1=${s.k1} b=${s.b} rank ${r + 1} score ${top[r].score} vs ${sc}`);
      });
      assert.equal(model.relRank(p, ranked), s.rel_rank, `${qid} k1=${s.k1} b=${s.b} relevant rank`);
    }
  }
});

test("term contributions sum to the score, and the limiting cases of k1 and b hold", () => {
  for (const p of Object.values(data.presets)) {
    for (let i = 0; i < p.docs.length; i += 97) {
      const s = model.scoreDoc(data, p, i, 1.2, 0.75);
      assert.ok(Math.abs(s.parts.reduce((a, b) => a + b, 0) - s.score) < 1e-12);
      // k1 = 0: each present term contributes exactly qtf * idf, whatever its tf
      const z = model.scoreDoc(data, p, i, 0, 0.75);
      p.terms.forEach((_, j) => {
        const want = p.docs[i][j + 1] > 0 ? p.qtf[j] * model.idf(data.N, p.df[j]) : 0;
        assert.ok(Math.abs(z.parts[j] - want) < 1e-12);
      });
      // b = 0: length has no effect, so a document's score equals that of the same tf at any length
      const a = model.scoreDoc(data, p, i, 1.2, 0);
      const longer = { ...p, docs: p.docs.map((d, k) => (k === i ? [d[0] * 3, ...d.slice(1)] : d)) };
      assert.ok(Math.abs(model.scoreDoc(data, longer, i, 1.2, 0).score - a.score) < 1e-12);
      // each contribution is below its ceiling qtf * idf
      a.parts.forEach((x, j) => assert.ok(x <= p.qtf[j] * model.idf(data.N, p.df[j]) + 1e-12));
    }
  }
});

test("the slice is complete: df equals the number of slice documents containing each term", () => {
  for (const p of Object.values(data.presets)) {
    p.terms.forEach((_, j) => {
      assert.equal(p.docs.filter((d) => d[j + 1] > 0).length, p.df[j]);
    });
    assert.ok(p.docs.every((d) => d.slice(1).some((x) => x > 0)));
    // ids in corpus order and unique
    for (let i = 1; i < p.ids.length; i++) assert.notEqual(p.ids[i], p.ids[i - 1]);
  }
});

test("every document the figure can show has a title", () => {
  for (const [qid, p] of Object.entries(data.presets)) {
    for (let k1 = 0; k1 <= 30; k1++) {
      for (let b = 0; b <= 20; b++) {
        const ranked = model.rankAll(data, p, k1 / 10, b / 20);
        const r = model.relRank(p, ranked);
        const shown = ranked.slice(0, view.SHOW).map((s) => s.i);
        if (r && r > view.SHOW) shown.push(ranked[r - 1].i);
        for (const i of shown) assert.ok(p.titles[String(i)], `${qid} k1=${k1 / 10} b=${b / 20}: no title for slice doc ${i}`);
      }
    }
  }
});

test("the map's rank at every grid point equals the rank from the full sort", () => {
  for (const [qid, p] of Object.entries(data.presets)) {
    const map = model.rankMap(data, p);
    assert.equal(map.length, model.K1_STEPS * model.B_STEPS);
    for (let j = 0; j < model.B_STEPS; j++) {
      for (let i = 0; i < model.K1_STEPS; i++) {
        const want = model.relRank(p, model.rankAll(data, p, model.k1At(i), model.bAt(j))) ?? 0;
        assert.equal(map[j * model.K1_STEPS + i], want, `${qid} k1=${model.k1At(i)} b=${model.bAt(j)}`);
      }
    }
    // and the Python reference's relevant ranks at its six settings
    for (const st of expected[qid]) assert.equal(map[Math.round(st.b * 20) * model.K1_STEPS + Math.round(st.k1 * 10)], st.rel_rank, `${qid} python ${st.k1},${st.b}`);
  }
});

test("the map shows the ranks the note quotes", () => {
  const at = (qid, k1, b) => model.rankMap(data, data.presets[qid])[Math.round(b * 20) * model.K1_STEPS + Math.round(k1 * 10)];
  const m1062 = model.rankMap(data, data.presets["1062"]);
  assert.ok(m1062.every((r) => r === 1), "1062: first at every setting");
  assert.deepEqual([0, 0.4, 0.75, 1].map((b) => at("1100", 1.2, b)), [8, 5, 2, 1]);
  const m1088 = model.rankMap(data, data.presets["1088"]);
  const bestRank = Math.min(...m1088);
  assert.equal(bestRank, 41);
  assert.equal(at("1088", 1.3, 1), 41);
  assert.equal(at("1088", 0.9, 0.4), 74);
});

test("render draws the map, the picker and the ranking, with controls disabled", () => {
  for (const qid of Object.keys(data.presets)) {
    const html = render.render({ query: qid, k1: 1.2, b: 0 });
    assert.equal((html.match(/<figure/g) ?? []).length, 1);
    assert.equal((html.match(/<rect class="bm-r/g) ?? []).length, model.K1_STEPS * model.B_STEPS);
    assert.equal((html.match(/<button[^>]*name="query"[^>]*disabled/g) ?? []).length, Object.keys(data.presets).length);
    assert.match(html, new RegExp(`value="${qid}" aria-pressed="true"`));
    assert.match(html, /role="slider"[^>]*aria-disabled="true"/);
    assert.match(html, /tabindex="-1"/);
    assert.match(html, /bm-is-rel/);
    assert.doesNotMatch(html, /NaN|undefined|<input/);
  }
  assert.match(render.render({ query: "1100", k1: 1.2, b: 0 }), /ranks the relevant abstract 8th of 5,183/);
  // a click in a cell selects that cell, at the map's corners too
  for (const [i, j] of [[0, 0], [30, 20], [12, 15], [9, 8]]) assert.deepEqual(view.cellAt(view.cx(i), view.cy(j)), [i, j]);
  assert.deepEqual(view.cellAt(-50, 1e4), [0, 0]);
  assert.deepEqual(view.cellAt(1e4, -50), [30, 20]);
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 111].map(view.ordinal), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "101st", "111th"]);
  assert.deepEqual([1, 2, 3, 4, 10, 11, 50, 51, 900, 0].map(view.band), [0, 1, 1, 2, 2, 3, 3, 4, 4, -1]);
});
