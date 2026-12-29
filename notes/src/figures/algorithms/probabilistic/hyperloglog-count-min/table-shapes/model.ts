// The measured errors, written by shape.py from an hour of real page views.

import data from "../../../../../../content/algorithms/probabilistic/sketch-experiments/shape.json" with { type: "json" };

export interface Shape { rows: number; width: number; median: number; p99: number; worst: number; mean: number; main: number }

export const PAGES = data.pages;
export const VIEWS = data.views;
export const SHAPES: Shape[] = data.shapes;

/** One axis for all five, in views too many: 250 to 1,000,000, logarithmic. */
const [LO, HI] = [250, 1_000_000];
export const TICKS = [1_000, 10_000, 100_000];
export const across = (views: number): number => (Math.log(views / LO) / Math.log(HI / LO)) * 100;
