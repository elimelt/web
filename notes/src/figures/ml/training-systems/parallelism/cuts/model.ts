// What a GPU sends in one training step when the model or its batch is cut one
// way, and which share of the step it then waits. Closed forms;
// content/ml/training-systems/parallelism/cuts.py steps through the layers
// instead and wrote the fixtures the test compares with.

export interface Model {
  layers: number;
  h: number;
  params: number;
}

/** FLOP/s of an H100 at an assumed 0.55 of its data sheet. */
export const F = 0.55 * 989e12;
/** Bytes a second, one direction: out of a GPU over NVLink; for a group that
 * fills machines of 8 GPUs and sends over all 8 adapters; for a group with one
 * GPU in each machine. */
export const NVLINK = 450e9;
export const MACHINES = 400e9;
export const ADAPTER = 50e9;
export const MICROBATCH = 8192;
/** GPUs a model is cut over, unless said otherwise. */
export const PARTS = 8;

export const LLAMA_70B: Model = { layers: 80, h: 8192, params: 70549512192 };

/** Bytes sent by one GPU in a step in which a copy of the model reads `tokens`. */
export const sent = {
  /** An AllReduce of 16-bit gradients over many copies: 2 numbers a weight. */
  data: (m: Model): number => 4 * m.params,
  /** Weights gathered twice, gradients reduced once: 3 numbers a weight. */
  zero3: (m: Model): number => 6 * m.params,
  /** Four AllReduces a layer of the tokens' 16-bit activations. */
  tensor: (m: Model, tokens: number, t = PARTS): number => 4 * m.layers * 2 * ((t - 1) / t) * tokens * m.h * 2,
  /** One activation to the next stage, one gradient to the stage before. */
  pipeline: (m: Model, tokens: number): number => 2 * tokens * m.h * 2,
};

/** Share of the step a GPU stands still. */
export const waiting = {
  /** Each layer's gradient leaves as soon as the backward pass has made it. */
  data(m: Model, tokens: number, link: number): number {
    const send = sent.data(m) / link;
    const backward = (4 * m.params * tokens) / F;
    const wait = Math.max(send / m.layers, send - backward * (1 - 1 / m.layers));
    return wait / (wait + 1.5 * backward);
  },
  /** Nothing goes on while an AllReduce is under way. */
  tensor(m: Model, tokens: number, link: number, t = PARTS): number {
    const wait = sent.tensor(m, tokens, t) / link;
    return wait / (wait + (6 * m.params * tokens) / t / F);
  },
  /** p - 1 microbatches' worth of idle time, whatever the batch. */
  pipeline(tokens: number, p = PARTS): number {
    const microbatches = Math.max(1, tokens / MICROBATCH);
    return (p - 1) / (microbatches + p - 1);
  },
};
