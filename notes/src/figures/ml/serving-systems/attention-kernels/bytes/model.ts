// Bytes a decode step reads from GPU memory for each token it generates.
// Sizes of Llama 3 8B in 16-bit numbers, from its configuration.

const LAYERS = 32;
const DIM = 4096;
const FFN = 14336;
const VOCAB = 128256;
const KV_WIDTH = 8 * 128;

const layer = 2 * DIM * DIM + 2 * DIM * KV_WIDTH + 3 * DIM * FFN + 2 * DIM;
/** Every weight but the input embeddings, which are looked up, not read whole. */
export const WEIGHTS = 2 * (LAYERS * layer + DIM + VOCAB * DIM);
export const KV_PER_TOKEN = 2 * (LAYERS * 2 * KV_WIDTH);
export const SHARED = 8192;
export const OWN = 1024;
export const BATCHES = [4, 8, 16, 32, 64, 128];

export interface Reads {
  weights: number;
  shared: number;
  own: number;
  total: number;
}

/** Bytes per generated token, for `n` requests that begin with the same prompt. */
export function reads(n: number, once: boolean): Reads {
  const weights = WEIGHTS / n;
  const shared = (SHARED * KV_PER_TOKEN) / (once ? n : 1);
  const own = OWN * KV_PER_TOKEN;
  return { weights, shared, own, total: weights + shared + own };
}
