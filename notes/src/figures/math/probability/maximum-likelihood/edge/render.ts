// Two likelihood curves after 5, 20 and 80 observations: a smooth top that
// narrows as one over the square root, and a cliff that narrows as one over n.

export const COUNTS = [5, 20, 80];
const LEFT = 0.2;
const RIGHT = 2.2;
const STEPS = 1000;

/** Crash rate at r times its best estimate, times between crashes exponential. */
export const hill = (r: number, n: number): number => Math.exp(n * (Math.log(r) + 1 - r));
/** Total at r times the largest order number seen, many more than n of them. */
export const cliff = (r: number, n: number): number => (r < 1 ? 0 : r ** -n);

const X = (r: number): string => (((r - LEFT) / (RIGHT - LEFT)) * 100).toFixed(2);

function path(f: (r: number, n: number) => number, n: number): string {
  let d = "";
  let last = "";
  let skipped = "";
  for (let i = 0; i <= STEPS; i++) {
    const r = LEFT + ((RIGHT - LEFT) * i) / STEPS;
    // The cliff is vertical: draw both ends of it at 1.
    if (f === cliff && r < 1 && LEFT + ((RIGHT - LEFT) * (i + 1)) / STEPS >= 1) {
      d += `L${X(1)} 100L${X(1)} 0`;
      skipped = "";
    } else {
      // Of a level stretch only the two ends are needed.
      const y = (100 - f(r, n) * 100).toFixed(1);
      const point = `${d ? "L" : "M"}${X(r)} ${y}`;
      if (y === last && i < STEPS) {
        skipped = point;
        continue;
      }
      d += skipped + point;
      last = y;
      skipped = "";
    }
  }
  return d;
}

const NAMES = ["a", "b", "c"];

function panel(title: string, f: (r: number, n: number) => number, axis: string, says: string): string {
  const curves = COUNTS.map((n) => {
    const d = path(f, n);
    return `<path class="me-area" fill="currentColor" fill-opacity="0.25" d="${d}V100H0Z"/><path fill="none" stroke="currentColor" d="${d}"/>`;
  }).join("");
  const ticks = [0.5, 1, 1.5, 2].map((r) => `<span style="left:${X(r)}%">${r}</span>`).join("");
  return `<div class="me-panel"><p class="me-title">${title}</p><div class="me-plot" role="img" aria-label="${says}"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${curves}</svg></div><div class="me-ticks" aria-hidden="true">${ticks}</div><p class="me-axis">${axis}</p></div>`;
}

export function render(): string {
  const key = COUNTS.map((n, i) => `<span><i class="me-${NAMES[i]}"></i>${n}</span>`).join("");
  return `<p class="me-key">Observations, each time four times as many:<br>${key}<br>Every curve is drawn with its top at the same height.</p><div class="me-pair">${panel(
    "A crash rate, from the days between crashes",
    hill,
    "rate, as a multiple of the estimate",
    "Likelihood of a crash rate: a rounded hill about the estimate, half as wide with four times the crashes",
  )}${panel(
    "A total number of orders, from order numbers",
    cliff,
    "total, as a multiple of the largest number seen",
    "Likelihood of a total: zero below the largest number seen, highest at it, then falling, a quarter as wide with four times the numbers",
  )}</div>`;
}
