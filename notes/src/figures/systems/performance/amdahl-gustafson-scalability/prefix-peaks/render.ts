// Five strips on one scale, one for each number of points used. The marks
// where the fitted curves peak line up down the page.

import { FITS, RATE, USERS, rate, type Fit } from "./model.ts";

const X_MAX = 224;
const Y_MAX = 2500;
const x = (n: number): number => (100 * n) / X_MAX;
const y = (r: number): number => (100 * r) / Y_MAX;
const pc = (v: number): string => `${v.toFixed(2)}%`;

function curve(f: Fit): string {
  const at: string[] = [];
  for (let n = 0; n <= 216; n += 4) at.push(`${(10 * x(n)).toFixed(1)} ${(100 - y(rate(f, n))).toFixed(1)}`);
  return `M${at.join("L")}`;
}

function strip(f: Fit): string {
  const dots = USERS.map((n, i) => `<i class="${i < f.points ? "pp-used" : "pp-held"}" style="left:${pc(x(n))};bottom:${pc(y(RATE[i]))}"></i>`).join("");
  const top = y(rate(f, f.peak));
  return `<li><span class="pp-name">${f.points === USERS.length ? `all ${f.points}` : `first ${f.points}`}</span><div class="pp-strip">
<svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" d="${curve(f)}"/></svg>${dots}
<span class="pp-peak" style="left:${pc(x(f.peak))};height:${pc(top)}"><b>${f.peak.toFixed(0)}</b></span></div></li>`;
}

export function render(): string {
  const ticks = [0, 50, 100, 150, 200].map((n) => `<span style="left:${pc(x(n))}">${n}</span>`).join("");
  return `<p class="pp-key"><span style="white-space:nowrap"><i class="pp-used"></i> used for the fit</span> <span style="white-space:nowrap"><i class="pp-held"></i> not used</span> <b>|</b> where the fitted curve peaks, in users</p>
<ol>${FITS.map(strip).join("")}</ol><div class="pp-ticks" aria-hidden="true">${ticks}</div><p class="pp-axis">simulated users; each strip is throughput, 0 to 2,500 scripts an hour</p>`;
}
