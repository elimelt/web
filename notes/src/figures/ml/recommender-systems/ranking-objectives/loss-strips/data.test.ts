import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };
import { LEFT, RIGHT, mean, spread } from "./render.ts";

const folder = "content/ml/recommender-systems/ranking-objectives-experiments/";
const { splits } = JSON.parse(readFileSync(`${folder}results.json`, "utf8"));
const summary = JSON.parse(readFileSync(`${folder}summary.json`, "utf8"));

test("the dots are the recorded splits, and every one is on the axis", () => {
  for (const d of data) {
    d.ndcg10.forEach((v, k) => assert.equal(v, Number(splits[k].models[d.key]["ndcg@10"].toFixed(4))));
    assert.ok(d.ndcg10.every((v) => v > LEFT && v < RIGHT));
    const s = summary.models[d.key]["ndcg@10"];
    assert.ok(Math.abs(mean(d.ndcg10) - s.mean) < 1e-4 && Math.abs(spread(d.ndcg10) - s.sd) < 1e-4);
  }
});

test("what the text says of them", () => {
  const of = (key: string) => data.find((d) => d.key === key)!.ndcg10;
  const ahead = (a: string, b: string) => of(a).filter((v, k) => v > of(b)[k]).length;
  const by = (a: string, b: string) => of(a).map((v, k) => v - of(b)[k]);
  const linear = data.filter((d) => d.model === "linear").map((d) => d.key);
  for (const a of linear) for (const b of linear) if (a !== b) assert.ok(Math.abs(mean(by(a, b))) < spread(by(a, b)), `${a} ${b}`);
  for (const a of linear) assert.ok(ahead("lgbm/l2", a) === 15, `${a} ${ahead("lgbm/l2", a)}`);
  const trees = by("lgbm/l2", "lgbm/lambdarank");
  assert.equal(mean(trees).toFixed(3), "0.011");
  assert.equal(spread(trees).toFixed(3), "0.016");
  // On average each loss does better with trees than any other model and loss.
  const net10 = (key: string) => summary.models[key]["ndcg@10"].mean;
  for (const key of Object.keys(summary.models).filter((k) => /^(linear|mlp)/.test(k)))
    for (const tree of ["lgbm/l2", "lgbm/lambdarank"]) assert.ok(net10(tree) > net10(key), `${tree} ${key}`);
  const top3 = summary.lambda_mass_at_trained_linear_ranknet;
  assert.equal(top3["ranknet/share_pairs_touching_top3"].mean.toFixed(2), "0.33");
  assert.equal(top3["lambdarank/share_pairs_touching_top3"].mean.toFixed(2), "0.79");
  // The neural net is no better than the linear model with any loss.
  for (const loss of ["pointwise", "ranknet", "lambdarank", "lambdarank10", "listnet"]) {
    const gap = splits.map((s: { models: Record<string, Record<string, number>> }) => s.models[`mlp/${loss}`]["ndcg@10"] - s.models[`linear/${loss}`]["ndcg@10"]);
    assert.ok(mean(gap) < spread(gap), loss);
  }
});
