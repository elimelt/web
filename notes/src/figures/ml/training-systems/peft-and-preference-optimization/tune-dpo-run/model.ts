// The recorded DPO runs: means and ranges over the seeds, written by summary.py.

import data from "../../../../../../content/ml/training-systems/peft-and-preference-optimization-experiments/dpo/dpo-run.json" with { type: "json" };

export type Point = number[]; // mean, lowest, highest
export type Arm = { steps: number[]; good: Point[]; bad: Point[]; happy: Point[]; fit: Point[]; wins: Point[]; loss: number[]; good_trained_on: Point[]; bad_trained_on: Point[] };

export const arms = data.arms as unknown as Record<string, Arm>;
export const seeds: number = data.seeds;
export const plain = arms["0.1"];
export const LAST = plain.steps[plain.steps.length - 1];
/** The value at a step that was recorded. */
export const at = (arm: Arm, key: "good" | "bad" | "happy" | "fit", step: number): number => arm[key][arm.steps.indexOf(step)][0];
