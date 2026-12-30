// Curves of "absent keys left after each probe" on a log scale. The box is
// HTML, so labels keep their size on a phone; only the lines stretch.

export interface Scale {
  probes: number;
  top: number;
  floor: number;
  ticks: number[];
}

export const x = (s: Scale, probe: number): number => (100 * probe) / s.probes;
export const y = (s: Scale, left: number): number => (100 * Math.log(s.top / left)) / Math.log(s.top / s.floor);

/** left[0] is what arrives, left[i] what remains after probe i. Ends at the floor, on the slope.
    `plain` is the colour where the stylesheet doesn't reach, as in a feed reader. */
export function curve(s: Scale, left: number[], cls: string, plain = "#222"): string {
  const pts: string[] = [];
  for (let i = 0; i < left.length; i++) {
    if (left[i] >= s.floor) {
      pts.push(`${x(s, i).toFixed(2)},${y(s, left[i]).toFixed(2)}`);
      continue;
    }
    const share = left[i] ? Math.log(left[i - 1] / s.floor) / Math.log(left[i - 1] / left[i]) : 1;
    pts.push(`${x(s, i - 1 + share).toFixed(2)},100`);
    break;
  }
  return `<polyline class="${cls}" fill="none" stroke="${plain}" stroke-width="0.4" points="${pts.join(" ")}" vector-effect="non-scaling-stroke"/>`;
}

export const dot = (s: Scale, probe: number, left: number, cls: string): string =>
  left < s.floor ? "" : `<i class="${cls}" style="left:${x(s, probe).toFixed(2)}%;top:${y(s, left).toFixed(2)}%"></i>`;

const n = (v: number): string => v.toLocaleString("en-US");

/** The still part: horizontal rules with their counts, and probe numbers below. */
export function box(s: Scale, probes: number[], label: string, inside: string): string {
  const rules = s.ticks.map((t) => `<span class="bp-rule" style="top:${y(s, t).toFixed(2)}%"><small>${n(t)}</small></span>`).join("");
  const feet = probes.map((p) => `<small style="left:${x(s, p).toFixed(2)}%">${p}</small>`).join("");
  return `<div class="bp-box" role="img" aria-label="${label}">${rules}<div class="bp-in" data-part="curves">${inside}</div><div class="bp-feet">${feet}</div></div>`;
}

export const svg = (inner: string): string => `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${inner}</svg>`;
