// Two videos, each shown twenty times. The classifier is the paper's weighted
// logistic regression with nothing to go on but which video was shown, so it
// fits one log-odds per video. watch_time.py does the same in Python.

export const SHOWN = 20;
/** Seconds watched after a click that the slider offers. */
export const TIMES = [10, 20, 30, 40, 60, 80, 100, 120, 150, 200, 250, 300, 400, 500, 600];

export interface Video {
  /** Impressions clicked, 1 to 19 of 20. */
  clicks: number;
  /** Seconds watched after each click. */
  seconds: number;
}

export interface State {
  videos: [Video, Video];
  /** Adds a second training row for every click: not clicked, weight 1. */
  second: boolean;
}

export const OPENING: State = {
  videos: [
    { clicks: 2, seconds: 300 },
    { clicks: 14, seconds: 40 },
  ],
  second: false,
};

export interface Row {
  clicked: 0 | 1;
  weight: number;
}

/** The training rows one video contributes. */
export function rows({ clicks, seconds }: Video, second: boolean): Row[] {
  const out: Row[] = [];
  for (let i = 0; i < SHOWN; i++) out.push(i < clicks ? { clicked: 1, weight: seconds } : { clicked: 0, weight: 1 });
  if (second) for (let i = 0; i < clicks; i++) out.push({ clicked: 0, weight: 1 });
  return out;
}

/** Odds of the weighted fit, by Newton's method on the log-odds. */
export function fit(data: Row[]): number {
  let b = 0;
  for (let step = 0; step < 100; step++) {
    const p = 1 / (1 + Math.exp(-b));
    let slope = 0;
    let curve = 0;
    for (const r of data) {
      slope += r.weight * (r.clicked - p);
      curve += r.weight * p * (1 - p);
    }
    b += slope / curve;
    if (Math.abs(slope / curve) < 1e-12) break;
  }
  return Math.exp(b);
}

export interface Reading {
  rate: number;
  average: number;
  output: number;
}

export const read = (v: Video, second: boolean): Reading => ({
  rate: v.clicks / SHOWN,
  average: (v.clicks * v.seconds) / SHOWN,
  output: fit(rows(v, second)),
});

/** 0 when A is ahead, 1 when B is, null when the two are as good as equal. */
export function first(a: number, b: number): 0 | 1 | null {
  if (Math.abs(a - b) <= 1e-9 * Math.max(a, b)) return null;
  return a > b ? 0 : 1;
}

/** Reads a state written in the text: "2x300 14x40", with " second" after it. */
export function parse(text: string): State {
  const [a, b, extra] = text.split(" ");
  const video = (s: string): Video => {
    const [clicks, seconds] = s.split("x").map(Number);
    if (!(clicks >= 1 && clicks < SHOWN && TIMES.includes(seconds))) throw new Error(`no such video: ${s}`);
    return { clicks, seconds };
  };
  return { videos: [video(a), video(b)], second: extra === "second" };
}
