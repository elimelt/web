// The build-time entry for the diffusion figures: the markup, the held-out
// data points that diffusion2d.py exported, and the trained weights, so the
// build can draw the forward process and run the sampler grid without a
// browser. The page's script fetches the same weights to play a run.

import eight from "../../../../../../content/ml/deep-learning/diffusion-2d/points-eight.json";
import moons from "../../../../../../content/ml/deep-learning/diffusion-2d/points-moons.json";
import spiral from "../../../../../../content/ml/deep-learning/diffusion-2d/points-spiral.json";
import wEight from "../../../../../../content/ml/deep-learning/diffusion-2d/weights-eight.json";
import wMoons from "../../../../../../content/ml/deep-learning/diffusion-2d/weights-moons.json";
import wSpiral from "../../../../../../content/ml/deep-learning/diffusion-2d/weights-spiral.json";
import { loadNet, type Net, type Weights } from "./model";
import { render as renderWith, type Props } from "./render";

export const tag = "DiffusionSteps";
const points: Record<string, number[][]> = { moons: moons.points, eight: eight.points, spiral: spiral.points };
const weights: Record<string, Weights> = { moons: wMoons as Weights, eight: wEight as Weights, spiral: wSpiral as Weights };
const nets: Record<string, Net> = {};
const netFor = (name: string): Net => (nets[name] ??= loadNet(weights[name]));

export const render = (props: Props): string =>
  renderWith(props, points, new Proxy(nets, { get: (_, name: string) => netFor(name) }));
