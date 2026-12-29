import assert from "node:assert/strict";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };
import { LOSSES, percent, plotLabel } from "./render.ts";

const R = 9, K = 12;

test("the simulated lines agree with the closed forms", () => {
  for (const loss of LOSSES) {
    const p = Number(loss);
    const alone = (1 - p) / ((1 - p) * R + p * K);
    const back = (1 - p) / (1 - p + K * p);
    for (const lines of [data.lines.gbn, data.lines.sr]) assert.ok(Math.abs(lines[loss][0] - alone) < 0.002);
    for (const w of [12, 21, 32]) assert.ok(p === 0 || Math.abs(data.lines.gbn[loss][w - 1] - back) < 0.012, `${loss} ${w}`);
    assert.ok(data.lines.sr[loss].every((u) => u <= 1 - p + 0.004));
  }
});

test("numbers in the text", () => {
  assert.equal(percent(data.lines.sr["0.05"][R - 1]), "69%");
  assert.equal(percent(0.95 / (0.95 + 12 * 0.05)), "61%");
  for (const loss of LOSSES) assert.ok(data.lines.gbn[loss][31] - data.lines.gbn[loss][R - 1] < 0.005);
  assert.ok(data.lines.sr["0.2"][31] - data.lines.sr["0.2"][R + K - 1] > 0.08);
});

test("the words for a screen reader change with the loss rate", () => {
  assert.match(plotLabel("0.05"), /5% of frames lost.*Selective Repeat 69%, 93% and 95%/);
  assert.match(plotLabel("0.2"), /20% of frames lost.*Selective Repeat 43%, 69% and 78%/);
});

test("measured dots lie by the lines", () => {
  for (const d of data.dots) {
    const line = data.lines[d.proto as "sr" | "gbn"][String(d.p === 0 ? "0.0" : d.p) as "0.05"][d.W - 1];
    assert.ok(Math.abs(d.mean - line) < 0.05, JSON.stringify({ ...d, line }));
  }
});
