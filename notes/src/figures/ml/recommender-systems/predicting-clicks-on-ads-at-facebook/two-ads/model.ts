// Two ads in one auction, and a model trained on every click but only one
// non-click in `keep`. Arithmetic, no data: the model is assumed to learn
// exactly the rates of the sample it was trained on.

export interface Ad {
  name: string;
  /** True clicks per view. */
  rate: number;
  /** Dollars per click. */
  bid: number;
}

export const ADS: Ad[] = [
  { name: "Sofa", rate: 0.005, bid: 3 },
  { name: "Mug", rate: 0.02, bid: 1 },
];

/** One non-click in this many is kept. */
export const KEEP = [1, 2, 3, 4, 5, 7, 10, 15, 20, 25, 30, 40, 60, 100, 200, 500, 1000];
export const START = KEEP.indexOf(40);

export type Fix = "none" | "average" | "odds";
export const FIXES: Fix[] = ["none", "average", "odds"];

/** The share of clicks once all but one non-click in `keep` are gone. */
export const sampled = (rate: number, keep: number): number => rate / (rate + (1 - rate) / keep);
/** He et al. (2014), section 6.3. */
export const recalibrate = (p: number, keep: number): number => p / (p + (1 - p) * keep);

/** Chance that a random click got a higher prediction than a random non-click, ties counting half. */
export function auc(rates: number[], used: number[]): number {
  let wins = 0;
  let pairs = 0;
  rates.forEach((c, i) =>
    rates.forEach((r, j) => {
      const weight = c * (1 - r);
      pairs += weight;
      wins += weight * (used[i] > used[j] ? 1 : used[i] === used[j] ? 0.5 : 0);
    }),
  );
  return wins / pairs;
}

const loss = (rate: number, p: number): number => -(rate * Math.log(p) + (1 - rate) * Math.log(1 - p));
const mean = (xs: number[]): number => xs.reduce((a, x) => a + x, 0) / xs.length;

export interface Outcome {
  /** What the model says, and what the auction is given, per ad. */
  model: number[];
  used: number[];
  /** Bid times prediction: what the auction ranks by. */
  score: number[];
  worth: number[];
  winner: number;
  best: number;
  /** The one number that "average" divides by. */
  inflation: number;
  auc: number;
  calibration: number;
  ne: number;
}

export function auction(keep: number, fix: Fix, ads: Ad[] = ADS): Outcome {
  const rates = ads.map((a) => a.rate);
  const model = rates.map((r) => sampled(r, keep));
  const base = mean(rates);
  const inflation = mean(model) / base;
  const used = model.map((p) => (fix === "odds" ? recalibrate(p, keep) : fix === "average" ? p / inflation : p));
  const score = ads.map((a, i) => a.bid * used[i]);
  const worth = ads.map((a) => a.bid * a.rate);
  const top = (xs: number[]) => xs.indexOf(Math.max(...xs));
  return {
    model,
    used,
    score,
    worth,
    winner: top(score),
    best: top(worth),
    inflation,
    auc: auc(rates, used),
    calibration: mean(used) / base,
    ne: mean(rates.map((r, i) => loss(r, used[i]))) / loss(base, base),
  };
}
