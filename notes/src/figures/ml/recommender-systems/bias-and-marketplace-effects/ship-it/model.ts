// One log at a time. An old model reads images of digits, now and then
// answering at random; a new model is judged by the rows it left behind. The
// new model is the better one or the worse one, at a coin toss. All choices
// were recorded from real classifiers by figure_data.py, except the worse
// model's where it differs from the old one: those are wrong on purpose.

import data from "./data.json" with { type: "json" };

export const K = 10;
export const EPS = [0.01, 0.05, 0.2];
export const ROWS = [1000, 5000];

const digits = (s: string): number[] => [...s].map(Number);
export const label = digits(data.label);
export const old = digits(data.old);
export const models = { better: digits(data.better), worse: digits(data.worse) };
export const pictures = data.pictures as Record<string, string>;
export type Which = keyof typeof models;

const share = (a: number[]) => a.filter((c, i) => c === label[i]).length / label.length;
/** The truth, in points: how much more often each new model is right than the old one. */
export const truth = { better: 100 * (share(models.better) - share(old)), worse: 100 * (share(models.worse) - share(old)) };

export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Row {
  image: number;
  shown: number;
  /** Probability with which the old system shows this choice for this image. */
  p: number;
  right: boolean;
}

export function drawLog(eps: number, n: number, rand: () => number): Row[] {
  return Array.from({ length: n }, () => {
    const image = Math.floor(rand() * label.length);
    const shown = rand() < eps ? Math.floor(rand() * K) : old[image];
    return { image, shown, p: (shown === old[image] ? 1 - eps : 0) + eps / K, right: shown === label[image] };
  });
}

/** same: both models choose alike. old: they differ and the new one's choice wasn't shown. new: they differ and it was. */
export type Kind = "same" | "old" | "new";

export interface Reading {
  kinds: Kind[];
  /** Rows showing a choice only the new model makes. */
  own: Row[];
  /** Estimated gain and the half width of its 95% interval, in points. */
  gain: number;
  half: number;
  effective: number;
}

export function read(log: Row[], which: Which): Reading {
  const choice = models[which];
  const kinds: Kind[] = [];
  const own: Row[] = [];
  let [sum, squares, w, w2] = [0, 0, 0, 0];
  for (const r of log) {
    const differ = choice[r.image] !== old[r.image];
    const forNew = r.shown === choice[r.image];
    kinds.push(!differ ? "same" : forNew ? "new" : "old");
    if (differ && forNew) own.push(r);
    const x = (Number(forNew) - Number(r.shown === old[r.image])) * (Number(r.right) / r.p);
    sum += x;
    squares += x * x;
    if (forNew) {
      w += 1 / r.p;
      w2 += 1 / r.p ** 2;
    }
  }
  const n = log.length;
  const mean = sum / n;
  const sd = Math.sqrt((squares - n * mean * mean) / (n - 1));
  return { kinds, own, gain: 100 * mean, half: (196 * sd) / Math.sqrt(n), effective: w2 ? (w * w) / w2 : 0 };
}

export interface Round {
  eps: number;
  n: number;
  which: Which;
  log: Row[];
  reading: Reading;
}

/** The first log is picked: the better model, with no row to show for it. The rest are as they come. */
export const FIRST = 18;

export function round(seed: number, eps: number, n: number): Round {
  const rand = random(seed);
  const which: Which = rand() < 0.5 ? "better" : "worse";
  const log = drawLog(eps, n, rand);
  return { eps, n, which, log, reading: read(log, which) };
}

export type Call = "ship" | "keep" | "unknown";
export type Grade = "right" | "luck" | "wrong";

export function grade(r: Round, call: Call): Grade {
  const blind = r.reading.own.length === 0;
  if (call === "unknown") return blind ? "right" : "wrong";
  if ((call === "ship") !== (r.which === "better")) return "wrong";
  return blind ? "luck" : "right";
}
