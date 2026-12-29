// The page's model against a separate NumPy implementation
// (content/ml/serving-systems/prefix-caching-experiments/reference.py), and the property every figure
// leans on: K,V come out bit for bit the same however a prompt is cut.

import assert from "node:assert/strict";
import { test } from "node:test";
import { model } from "./tiny-llama.node.ts";
import reference from "./tiny-llama.reference.json" with { type: "json" };

const close = (got: ArrayLike<number>, want: number[], tolerance: number) => want.forEach((w, i) => assert.ok(Math.abs(got[i] - w) < tolerance, `${i}: ${got[i]} against ${w}`));

test("tokens, logits and K,V match NumPy", () => {
  for (const r of reference) {
    const ids = model.encode(r.text);
    assert.deepEqual(ids, r.ids);
    const { logits, kv } = model.run(ids);
    close(logits, r.logits, 2e-4);
    close(kv.k[4].slice(-model.kvWidth), r.last_k, 2e-4);
    close(kv.v[4], r.first_v, 2e-4);
  }
});

test("any cut of the prompt gives identical bits", () => {
  const ids = reference[0].ids;
  const whole = model.run(ids);
  for (let cut = 1; cut < ids.length; cut++) {
    const rest = model.run(ids.slice(cut), model.slice(whole.kv, 0, cut));
    assert.deepEqual(rest.logits, whole.logits);
    assert.deepEqual(rest.kv.k, whole.kv.k);
    assert.deepEqual(rest.kv.v, whole.kv.v);
  }
});
