// The page's forward and backward pass against rnn_lab.py's, in NumPy, on the
// same 8-bit weights (shrink.py wrote reference8.json).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { decode, encode, forward, logits, sensitivity, softmax } from "./model.ts";
import { BACK, chart, depth, readout, share } from "./render.ts";

const dir = new URL("../../../../../../content/ml/deep-learning/recurrent-neural-networks-experiments/figure/", import.meta.url);
const nets = decode(new Uint8Array(readFileSync(new URL("weights8.bin", dir))));
const cases = JSON.parse(readFileSync(new URL("reference8.json", dir), "utf8")) as Array<{ text: string; vanilla: number[]; lstm: number[] }>;

test("gradients agree with NumPy", () => {
  for (const c of cases) {
    const { ids } = encode(nets.chars, c.text);
    for (const net of ["vanilla", "lstm"] as const) {
      const got = sensitivity(nets[net], ids, ids.length - 1).ratio;
      assert.equal(got.length, c[net].length);
      got.forEach((v, i) => assert.ok(Math.abs(v - c[net][i]) <= 1e-8 * c[net][i], `${net} ${c.text} ${i}`));
    }
  }
});

test("the networks still know their text", () => {
  for (const net of ["vanilla", "lstm"] as const) {
    const { ids } = encode(nets.chars, "ROMEO: What say yo");
    const p = softmax(logits(nets[net], forward(nets[net], ids).at(-1)!.h));
    assert.ok(p[nets.chars.indexOf("u")] > 0.9);
  }
});

test("what the note says about runs of one letter", () => {
  const at = (text: string, net: "vanilla" | "lstm") => {
    const { ids } = encode(nets.chars, text);
    return sensitivity(nets[net], ids, BACK).ratio[0];
  };
  const a = "a".repeat(51), space = " ".repeat(51);
  assert.equal(share(at(a, "vanilla")), "5 × 10⁻⁸");
  assert.equal(share(at(a, "lstm")), "0.03");
  assert.equal(share(at(space, "vanilla")), "0.02");
  assert.equal(share(at(space, "lstm")), "4 × 10⁻⁶");
});

test("13 of the LSTM's gates stay open over the opening line, and most of the rest let go", () => {
  const { ids } = encode(nets.chars, cases[0].text);
  const steps = forward(nets.lstm, ids).slice(-BACK);
  const H = nets.lstm.H;
  const mean = Array.from({ length: H }, (_, j) => steps.reduce((s, t) => s + t.gates![H + j], 0) / steps.length);
  assert.equal(H, 128);
  assert.equal(mean.filter((f) => f > 0.95).length, 13);
  // Both curves lose more over the last 25 letters than over the 25 before.
  for (const net of ["vanilla", "lstm"] as const) {
    const r = cases[0][net];
    const at = (k: number) => r[r.length - 1 - k];
    assert.ok(at(25) < 0.005 && at(50) / at(25) > 0.3, net);
  }
});

test("any text can be drawn", () => {
  assert.equal(encode(nets.chars, "aé1b").kept, "ab");
  assert.equal(depth(0), 1);
  assert.equal(depth(1), 0);
  assert.equal(share(9.6e-5), "1 × 10⁻⁴");
  assert.match(chart({ text: "", vanilla: [], lstm: [] }), /rt-letters/);
  assert.match(readout({ text: "a", vanilla: [1], lstm: [1] }), /more/);
  const long = encode(nets.chars, "to be or not ".repeat(24)).ids;
  assert.equal(sensitivity(nets.lstm, long, long.length - 1).ratio.length, long.length);
});
