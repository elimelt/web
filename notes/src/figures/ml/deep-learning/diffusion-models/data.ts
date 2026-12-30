// The points the figures draw, from the same files the experiments use.
import eightFile from "../../../../../content/ml/deep-learning/diffusion-2d/points-eight.json" with { type: "json" };
import { flat } from "./model.ts";

export const EIGHT = flat(eightFile.points, 200);
export const EIGHT_ALL = flat(eightFile.points);
