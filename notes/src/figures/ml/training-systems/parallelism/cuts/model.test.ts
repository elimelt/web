import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { ADAPTER, LLAMA_70B, MACHINES, NVLINK, sent, waiting, type Model } from "./model.ts";

interface Row { model: string; tokens: number; sent: Record<string, number>; waiting: Record<string, number> }
const file = new URL("../../../../../../content/ml/training-systems/parallelism/cuts-fixtures.json", import.meta.url);
const fixtures = JSON.parse(readFileSync(file, "utf8")) as { params: Record<string, number>; rows: Row[] };
const SHAPES: Record<string, [number, number]> = { "8b": [32, 4096], "70b": [80, 8192], "405b": [126, 16384] };

const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${what}: ${a} against ${b}`);

test("the closed forms agree with stepping through every layer and stage", () => {
  assert.equal(fixtures.params["70b"], LLAMA_70B.params);
  for (const row of fixtures.rows) {
    const [layers, h] = SHAPES[row.model];
    const m: Model = { layers, h, params: fixtures.params[row.model] };
    const at = `${row.model} at ${row.tokens}`;
    near(sent.data(m), row.sent.data, `data, ${at}`);
    near(sent.zero3(m), row.sent.zero3, `zero3, ${at}`);
    near(sent.tensor(m, row.tokens), row.sent.tensor, `tensor, ${at}`);
    near(sent.pipeline(m, row.tokens), row.sent.pipeline, `pipeline, ${at}`);
    near(waiting.data(m, row.tokens, MACHINES), row.waiting.data, `data waits, ${at}`);
    near(waiting.data(m, row.tokens, ADAPTER), row.waiting.dataAlone, `data waits, one GPU per machine, ${at}`);
    near(waiting.tensor(m, row.tokens, NVLINK), row.waiting.tensor8, `tensor over 8 waits, ${at}`);
    near(waiting.tensor(m, row.tokens, MACHINES, 16), row.waiting.tensor16, `tensor over 16 waits, ${at}`);
    near(waiting.tensor(m, row.tokens, ADAPTER), row.waiting.tensor8Alone, `tensor over 8 machines waits, ${at}`);
    near(waiting.pipeline(row.tokens), row.waiting.pipeline, `pipeline waits, ${at}`);
  }
});
