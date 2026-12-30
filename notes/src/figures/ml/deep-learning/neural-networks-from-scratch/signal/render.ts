// What reaches each layer of a 30-layer ReLU network before training, for two
// sizes of the starting weights. Drawn from depth_signal.py's results.

import runs from "../../../../../../content/ml/deep-learning/neural-networks-from-scratch-experiments/results/depth_signal.json" with { type: "json" };

type Key = "came" | "blame" | "gradW";
export type Scheme = "he" | "xavier";
export const RUNS = runs as Record<Scheme, Record<Key, number[]>[]>;

const W = 340;
const H = 284;
const BOX = { l: 44, r: 6, t: 24, b: 40 };
const LO = -8;
const HI = 1;
const x = (layer: number) => BOX.l + ((layer - 1) / 30) * (W - BOX.l - BOX.r);
const y = (v: number) => BOX.t + ((HI - Math.log10(v)) / (HI - LO)) * (H - BOX.t - BOX.b);

const LABELS: Record<Scheme, [Key, number, number, string][]> = {
  he: [["came", 15, 1.6, "activation"], ["blame", 5, 0.85, "error signal"], ["gradW", 17, -1.8, "mean gradient"]],
  xavier: [["came", 6, 1.5, "activation"], ["blame", 26, 1.7, "error signal"], ["gradW", 15, -2.0, "mean gradient"]],
};

function panel(scheme: Scheme, title: string): string {
  const ticks = [0, -2, -4, -6, -8]
    .map((e) => `<line class="sg-grid" x1="${BOX.l}" x2="${W - BOX.r}" y1="${y(10 ** e)}" y2="${y(10 ** e)}"></line><text x="${BOX.l - 7}" y="${y(10 ** e) + 4}" text-anchor="end">${e === 0 ? "1" : `10<tspan class="sg-sup" dy="-5">−${-e}</tspan>`}</text>`)
    .join("");
  const xs = [1, 11, 21, 31].map((l) => `<text x="${x(l)}" y="${H - BOX.b + 18}" text-anchor="middle">${l}</text>`).join("");
  const lines = (["gradW", "came", "blame"] as Key[])
    .flatMap((k) => RUNS[scheme].map((run) => `<polyline class="sg-${k}" points="${run[k].map((v, i) => `${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}"></polyline>`))
    .join("");
  const names = LABELS[scheme]
    .map(([k, layer, off, name]) => {
      const mid = RUNS[scheme].reduce((s, r) => s + Math.log10(r[k][layer - 1]), 0) / RUNS[scheme].length;
      const at = `x="${x(layer)}" y="${(y(10 ** mid) - off * 11 + 3).toFixed(1)}" text-anchor="middle"`;
      return `<text class="sg-name sg-halo" ${at} aria-hidden="true">${name}</text><text class="sg-name sg-${k}" ${at}>${name}</text>`;
    })
    .join("");
  return `<div><p>${title}</p><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${title.replace(/<[^>]*>/g, "")}: size of the activations, error signals and mean gradients at each of 31 layers"><text x="4" y="12">size (root mean square)</text>${ticks}${xs}<text x="${(BOX.l + W - BOX.r) / 2}" y="${H - 6}" text-anchor="middle">layer of weights, from input to output</text>${lines}${names}</svg></div>`;
}

export const render = (): string => panel("he", "He, 2/<i>n</i>") + panel("xavier", "Glorot, 2/(<i>n</i><sub>in</sub> + <i>n</i><sub>out</sub>)");
