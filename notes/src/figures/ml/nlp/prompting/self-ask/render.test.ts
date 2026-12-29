import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { render, type Part } from "./render.ts";

test("every line of the recorded run is drawn, in order", () => {
  const trace: Part[] = JSON.parse(readFileSync("content/ml/nlp/prompting-experiments/self_ask_trace.json", "utf8"));
  assert.deepEqual(trace.map((t) => t.by), ["you", "model", "search", "model", "search", "model"]);
  const html = render(trace);
  let at = 0;
  for (const line of trace.flatMap((t) => t.text.split("\n"))) {
    at = html.indexOf(line.trim(), at);
    assert.ok(at >= 0, line);
  }
  assert.equal(html.match(/ps-stop/g)!.length, 2);
});
