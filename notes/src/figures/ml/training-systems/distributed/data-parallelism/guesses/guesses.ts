// Six changes to a data-parallel step and their effect, with the measured errors filled in.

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
    change: "LayerNorm",
    same: true,
    verdict: "The same.",
    why: "The mean and variance come from one example at a time, so they don’t depend on the others on the same GPU.",
  },
  {
    change: "BatchNorm",
    same: false,
    verdict: off(e.bn),
    why: "The mean and variance come from the 32 examples on one GPU, where a single process would use all 128. SyncBatchNorm computes them over all GPUs, which adds two messages per layer that the GPU has to wait for.",
  },
  {
    change: "Contrastive loss that matches each image to its caption in the batch",
    same: false,
    verdict: off(e.contrastive),
    why: "Each image is compared with 31 wrong captions instead of 127. The update is exact if every GPU gets the vectors of all images and captions. This exchange has to carry gradients back as well, which plain `dist.all_gather` doesn’t.",
  },
  {
    change: "Clipping each GPU’s gradient before the average",
    same: false,
    verdict: off(e.clip_then_average),
    why: "Clipping is not linear. Noise makes the gradient of a single GPU longer than the average of all four, here about twice as long. All four were shortened, and their average was too short. Clipping after the average gives the exact update.",
  },
  {
    change: "Dropout with the same random seed on every GPU",
    same: true,
    verdict: "Still a correct sum, with repeated masks.",
    why: "All four GPUs drop the same units, so the batch contains each mask four times. If the seed includes the GPU’s number, the masks are as independent as on one GPU, though not identical to them.",
  },
  {
    change: "Four small batches in turn on each GPU, with only their sum sent",
    same: true,
    verdict: "The same,",
    why: `if every loss is divided by the token count of the whole batch. If each one is averaged over its own tokens instead, small batches of unequal size give a wrong update, here by ${Math.round(e.microbatches_each_averaged * 100)}%.`,
  },
];
