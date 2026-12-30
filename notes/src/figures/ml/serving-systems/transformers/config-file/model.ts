// What a Llama-style config costs in bytes. Free of the DOM; the test compares
// it with costs.py, which lists every tensor, and with the published files.

export interface Config {
  hidden_size: number;
  intermediate_size: number;
  max_position_embeddings: number;
  num_attention_heads: number;
  num_hidden_layers: number;
  num_key_value_heads: number;
  rms_norm_eps: number;
  rope_theta: number;
  tie_word_embeddings: boolean;
  torch_dtype: string;
  vocab_size: number;
}
export type Key = keyof Config;
export interface Traffic {
  conversations: number;
  tokens: number;
}

export const LLAMA3_8B: Config = {
  hidden_size: 4096,
  intermediate_size: 14336,
  max_position_embeddings: 8192,
  num_attention_heads: 32,
  num_hidden_layers: 32,
  num_key_value_heads: 8,
  rms_norm_eps: 1e-5,
  rope_theta: 500000,
  tie_word_embeddings: false,
  torch_dtype: "bfloat16",
  vocab_size: 128256,
};
export const TRAFFIC: Traffic = { conversations: 8, tokens: 4096 };

export const BYTES: Record<string, number> = { bfloat16: 2, float32: 4 };

export type Part = "ff" | "attention" | "vocabulary" | "kv";
/** The parts whose size each line of the file sets. */
export const SIZES: Record<Key | "hidden_act", Part[]> = {
  hidden_act: [],
  hidden_size: ["ff", "attention", "vocabulary", "kv"],
  intermediate_size: ["ff"],
  max_position_embeddings: [],
  num_attention_heads: ["attention", "kv"],
  num_hidden_layers: ["ff", "attention", "kv"],
  num_key_value_heads: ["attention", "kv"],
  rms_norm_eps: [],
  rope_theta: [],
  tie_word_embeddings: ["vocabulary"],
  torch_dtype: ["ff", "attention", "vocabulary", "kv"],
  vocab_size: ["vocabulary"],
};

export interface Cost {
  ff: number;
  attention: number;
  vocabulary: number;
  norms: number;
  weights: number;
  /** K,V of one token in every layer. */
  kv: number;
  /** Weights read in full by a step: all but the table of input vectors. */
  read: number;
}

export function cost(c: Config): Cost {
  const bytes = BYTES[c.torch_dtype];
  const { hidden_size: d, num_hidden_layers: L, num_attention_heads: H, num_key_value_heads: KV } = c;
  const head = d / H;
  const table = c.vocab_size * d * bytes;
  const ff = 3 * d * c.intermediate_size * L * bytes;
  const attention = (2 * d * d + 2 * d * KV * head) * L * bytes;
  const vocabulary = c.tie_word_embeddings ? table : 2 * table;
  const norms = (2 * L + 1) * d * bytes;
  const weights = ff + attention + vocabulary + norms;
  return { ff, attention, vocabulary, norms, weights, kv: 2 * L * KV * head * bytes, read: weights - (c.tie_word_embeddings ? 0 : table) };
}

/** Why no model can have this config, or null. */
export function problem(c: Config, t: Traffic = TRAFFIC): string | null {
  for (const [key, max] of [["hidden_size", 1e6], ["intermediate_size", 1e7], ["num_hidden_layers", 1e4], ["num_attention_heads", 1e4], ["num_key_value_heads", 1e4], ["vocab_size", 1e8]] as const) {
    if (!Number.isInteger(c[key]) || c[key] < 1 || c[key] > max) return `${key} has to be a whole number from 1 to ${max.toLocaleString("en-US")}.`;
  }
  for (const n of [t.conversations, t.tokens]) if (!Number.isInteger(n) || n < 0 || n > 1e7) return "Conversations and tokens have to be whole numbers.";
  if (c.hidden_size % c.num_attention_heads) return `A width of ${c.hidden_size} can’t be split evenly over ${c.num_attention_heads} heads.`;
  if ((c.hidden_size / c.num_attention_heads) % 2) return `Heads of ${c.hidden_size / c.num_attention_heads} numbers can’t be split into pairs, which RoPE needs.`;
  if (c.num_attention_heads % c.num_key_value_heads) return `${c.num_attention_heads} query heads can’t share ${c.num_key_value_heads} key-value heads evenly.`;
  return null;
}

/** "num_key_value_heads=32, conversations=1": the opening file with these lines changed. */
export function parse(state: string): { config: Config; traffic: Traffic } {
  const config = { ...LLAMA3_8B };
  const traffic = { ...TRAFFIC };
  for (const item of state.split(",")) {
    const [key, value] = item.trim().split("=");
    if (!key) continue;
    if (key in traffic) traffic[key as keyof Traffic] = Number(value);
    else if (key in config) Object.assign(config, { [key]: key === "torch_dtype" ? value : key === "tie_word_embeddings" ? value === "true" : Number(value) });
    else throw new Error(`no line ${key}`);
  }
  return { config, traffic };
}
