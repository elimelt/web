import assert from "node:assert/strict";
import { test } from "node:test";
import { LLAMA3_8B, SIZES, TRAFFIC, cost, parse, problem, type Config, type Key } from "./model.ts";
import { band, memory, now, render } from "./render.ts";
// python3 costs.py --json, in the note's experiments folder: every tensor listed, not a formula.
import reference from "./reference.json" with { type: "json" };

const make = ([d, L, H, KV, ff, V, tied]: (number | boolean)[], bytes: number): Config => ({
  ...LLAMA3_8B, hidden_size: d as number, num_hidden_layers: L as number, num_attention_heads: H as number, num_key_value_heads: KV as number,
  intermediate_size: ff as number, vocab_size: V as number, tie_word_embeddings: tied as boolean, torch_dtype: bytes === 2 ? "bfloat16" : "float32",
});

test("the formula counts what a list of tensors adds up to", () => {
  for (const r of reference) {
    const c = cost(make(r.config, r.width));
    assert.equal(c.weights, r.total);
    assert.equal(c.kv, r.kv);
    assert.equal(c.read, r.read);
    assert.equal(c.ff, r.parts["feed-forward"]);
    assert.equal(c.attention, r.parts.attention);
    assert.equal(c.vocabulary, r.parts["vocabulary in"] + r.parts["vocabulary out"]);
  }
});

test("published sizes in bytes (safetensors index files)", () => {
  assert.equal(cost(LLAMA3_8B).weights, 16_060_522_496);
  assert.equal(cost(make([8192, 80, 64, 8, 28672, 128256, false], 2)).weights, 141_107_412_992);
});

test("a line dims exactly the parts it doesn't size", () => {
  const before = cost(LLAMA3_8B);
  const other: Partial<Config> = { hidden_size: 8192, intermediate_size: 7168, max_position_embeddings: 1, num_attention_heads: 64, num_hidden_layers: 16, num_key_value_heads: 32, rms_norm_eps: 1, rope_theta: 1e4, tie_word_embeddings: true, torch_dtype: "float32", vocab_size: 32000 };
  for (const [key, value] of Object.entries(other)) {
    const after = cost({ ...LLAMA3_8B, [key]: value });
    const moved = (["ff", "attention", "vocabulary", "kv"] as const).filter((p) => after[p] !== before[p]);
    assert.deepEqual(moved.sort(), [...SIZES[key as Key]].sort(), key);
  }
});

test("the text's sentences about the figure", () => {
  const at = (s: string) => {
    const { config, traffic } = parse(s);
    assert.equal(problem(config, traffic), null, s);
    const c = cost(config);
    return { gb: +(c.weights / 1e9).toFixed(1), kib: c.kv / 1024, kv: +((c.kv * traffic.tokens * traffic.conversations) / 1e9).toFixed(1), read: +((c.read + c.kv * traffic.tokens * traffic.conversations) / 1e9).toFixed(1) };
  };
  assert.deepEqual(at(""), { gb: 16.1, kib: 128, kv: 4.3, read: 19.3 });
  assert.deepEqual(at("num_key_value_heads=32"), { gb: 17.7, kib: 512, kv: 17.2, read: 33.8 });
  assert.deepEqual(at("num_attention_heads=64"), { gb: 15.8, kib: 64, kv: 2.1, read: 16.9 });
  assert.deepEqual(at("conversations=28"), { gb: 16.1, kib: 128, kv: 15, read: 30 });
  assert.equal(at("conversations=1").read, 15.5);
  assert.deepEqual(at("conversations=119"), { gb: 16.1, kib: 128, kv: 63.9, read: 78.9 });
  assert.deepEqual(at("rope_theta=10000, max_position_embeddings=131072"), at(""));
});

test("what is read, what is held, and whether an H100 holds it", () => {
  const at = (s: string) => {
    const { config, traffic } = parse(s);
    return memory(config, traffic).replace(/<[^>]+>/g, " ").replace(/ +/g, " ");
  };
  assert.match(at(""), /Together 20.4 GB of the 80 GB in an H100/);
  assert.match(at(""), /takes reading 19.3 GB , all but the table of input vectors: at least 5.8 ms/);
  assert.match(at("conversations=119"), /of the 80 GB/);
  assert.match(at("conversations=120"), /more than the 80 GB/);
  assert.match(at("tie_word_embeddings=true, conversations=1"), /for the conversation takes reading 15.5 GB , all of it/);
  const { config, traffic } = parse("num_key_value_heads=32");
  assert.equal(now(config, traffic).replace(/<[^>]+>/g, ""), "Weights 17.7 GB, keys and values 17.2 GB");
});

test("impossible files are refused", () => {
  for (const s of ["num_key_value_heads=5", "num_attention_heads=3", "hidden_size=0", "vocab_size=1.5", "num_hidden_layers=-2", "num_attention_heads=4096", "intermediate_size=99999999", "tokens=-1"]) {
    const { config, traffic } = parse(s);
    assert.ok(problem(config, traffic), s);
  }
  assert.ok(problem({ ...LLAMA3_8B, hidden_size: NaN }));
});

test("the band draws every byte once, at one scale", () => {
  const { config } = parse("hidden_size=8192, num_hidden_layers=80, num_attention_heads=64, intermediate_size=28672");
  const c = cost(config);
  for (const total of [1e6, 0.25e9, 8e9, c.weights, 1.9e11]) {
    const svg = band([{ part: "ff", from: 0, to: total * 0.7 }, { part: "kv", from: total * 0.7, to: total }], "x");
    let area = 0;
    for (const [, a, b, h] of svg.matchAll(/M([\d.]+) \d+H([\d.]+)v(\d+)H/g)) area += (+b - +a) * +h;
    assert.ok(Math.abs((area / 100) * 0.25e9 - total) < 2e6 + total * 1e-3, `${total}`);
  }
  assert.match(band([{ part: "ff", from: 0, to: 1e12 }], "x"), /more, not drawn/);
  assert.match(memory(config, { conversations: 0, tokens: 0 }), /<b>0 GB</);
  assert.ok(render().includes("128 KiB a token"));
  // Eight conversations are eight stripes, four of them lighter, with no squares across them.
  const kv = memory(LLAMA3_8B, TRAFFIC).split("<svg")[2];
  assert.equal([...kv.matchAll(/<path class="cf-kv/g)].length, 8);
  assert.equal([...kv.matchAll(/<path class="cf-kv cf-light/g)].length, 4);
  assert.ok(!/M10 0V/.test(kv));
  assert.equal(TRAFFIC.tokens, 4096);
});
