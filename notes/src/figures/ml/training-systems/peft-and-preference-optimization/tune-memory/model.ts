// What each way of preference training keeps in GPU memory for Llama 3 8B,
// before activations. Arithmetic from the published architecture; GB = 1e9 bytes.

const DIM = 4096;
const KV_DIM = 1024; // 8 key-value heads of 128
const HIDDEN = 14336;
const LAYERS = 32;
const VOCAB = 128256;

/** Weights in the seven matrices of each block, which 4-bit storage covers. */
export const BLOCKS = LAYERS * (2 * DIM * DIM + 2 * DIM * KV_DIM + 3 * DIM * HIDDEN);
/** Embedding, output head and norms, which stay in 16 bits. */
export const REST = 2 * VOCAB * DIM + (2 * LAYERS + 1) * DIM;
export const PARAMS = BLOCKS + REST;

/** LoRA weights on all seven matrices of every block: four of attention, three of the MLP. */
export const adapter = (rank: number): number => LAYERS * rank * (2 * (DIM + DIM) + 2 * (DIM + KV_DIM) + 3 * (DIM + HIDDEN));
export const RANK = 16;

/** NF4 with double quantization: 4 bits, an 8-bit scale per 64 weights, a 32-bit one per 256 of those. */
export const BITS = 4 + 8 / 64 + 32 / (64 * 256);

const GB = 1e9;
export const full16 = (2 * PARAMS) / GB;
export const base4 = ((BLOCKS * BITS) / 8 + 2 * REST) / GB;

export interface Setup {
  adapters: boolean;
  four: boolean;
  dpo: boolean;
}

export interface Copy {
  name: string;
  /** Why it is there. */
  job: string;
  /** Pieces in GB; trained pieces are the weight, its gradient, and Adam's two averages with a 32-bit copy of the weight. */
  parts: { what: string; kind: "frozen" | "trained"; gb: number }[];
  /** Said in place of the bar when nothing is stored. */
  none?: string;
}

const trained = (weights: number): Copy["parts"] => [
  { what: "weights", kind: "trained", gb: (2 * weights) / GB },
  { what: "gradients", kind: "trained", gb: (2 * weights) / GB },
  { what: "Adam’s state and 32-bit weights", kind: "trained", gb: (12 * weights) / GB },
];

export function copies(s: Setup): Copy[] {
  const base = s.four ? base4 : full16;
  const small = adapter(RANK);
  const own = (name: string, job: string, learns: boolean, needed: boolean): Copy => {
    if (!needed) return { name, job, parts: [], none: "not needed" };
    if (learns) return { name, job, parts: trained(s.adapters ? small : PARAMS) };
    if (s.adapters) return { name, job, parts: [{ what: "adapter", kind: "frozen", gb: (2 * small) / GB }] };
    return { name, job, parts: [{ what: "weights", kind: "frozen", gb: base }] };
  };
  const list = [
    own("Policy", "the model being trained", true, true),
    own("Value model", "guesses the reward to come", true, !s.dpo),
    own("Reward model", "scores each answer", false, !s.dpo),
    s.adapters ? { name: "Reference", job: "the model before training", parts: [], none: "nothing stored: the base, adapter off" } : own("Reference", "the model before training", false, true),
  ];
  const shared: Copy = { name: "Shared base", job: "one copy for all of them", parts: s.adapters ? [{ what: "weights", kind: "frozen", gb: base }] : [], none: s.adapters ? undefined : "none: each model is a copy of its own" };
  return [shared, ...list];
}

export const total = (s: Setup): number => copies(s).reduce((n, c) => n + c.parts.reduce((m, p) => m + p.gb, 0), 0);

export const START: Setup = { adapters: false, four: false, dpo: false };

/** "ppo", "dpo adapters 4bit": the states the text can name. */
export const parse = (state: string): Setup => ({ adapters: /adapters/.test(state), four: /4bit/.test(state), dpo: /dpo/.test(state) });
