// The six changes and their answers, with the measured errors filled in.

export interface Errors {
  ln: number;
  bn: number;
  contrastive: number;
  clip_then_average: number;
  microbatches_each_averaged: number;
  microbatches_by_total: number;
  [key: string]: number | number[];
}

export interface Guess {
  change: string;
  same: boolean;
  verdict: string;
  why: string;
}

const off = (e: number): string => `Different, by ${Math.round(e * 100)}%.`;

export const guesses = (e: Errors): Guess[] => [
  {
    change: "The model normalizes with LayerNorm",
    same: true,
    verdict: "The same.",
    why: "LayerNorm takes its mean and variance from one example at a time, so no example can tell which others share its GPU.",
  },
  {
    change: "The model normalizes with BatchNorm",
    same: false,
    verdict: off(e.bn),
    why: "Its mean and variance come from the 32 examples on one GPU, where the single process uses all 128. SyncBatchNorm adds them up over the GPUs first. That takes two more messages per layer, and the GPU has to wait for both.",
  },
  {
    change: "A contrastive loss: every image has to pick its own caption out of the batch",
    same: false,
    verdict: off(e.contrastive),
    why: "Each image is compared with 31 wrong captions instead of 127. Send all the embeddings to every GPU before computing the loss, and the update is exact again.",
  },
  {
    change: "Each GPU clips its gradient to a maximum length, and then they are averaged",
    same: false,
    verdict: off(e.clip_then_average),
    why: "Clipping is not a sum. One GPU's gradient is noisier than the average, here about twice as long, so all four were cut and the average came out too short. Average first and clip after, and it is exact.",
  },
  {
    change: "Dropout, with the same random seed on every GPU",
    same: true,
    verdict: "Nothing breaks, but it is less random than it looks.",
    why: "All four GPUs drop the same units, so the batch contains each mask four times. DDP leaves the random generators alone. Put the GPU's number into the seed.",
  },
  {
    change: "Four microbatches on each GPU, one after another, and one message at the end",
    same: true,
    verdict: "The same,",
    why: `if every loss is divided by the token count of the whole batch. If each microbatch is averaged over its own tokens instead, the update is off by ${Math.round(e.microbatches_each_averaged * 100)}%.`,
  },
];
