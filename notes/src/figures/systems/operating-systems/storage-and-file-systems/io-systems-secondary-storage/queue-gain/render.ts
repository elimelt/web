import { count } from '#lib/format.ts';
import { DEPTHS, gain, px, py, SERIES, X, Y, type Point, type Series } from './model.ts';

export const FIRST = 6;
const pc = (v: number): string => `${v.toFixed(2)}%`;
const at = (p: Point): string => `left:${pc(px(p.ms))};top:${pc(py(p.rate))}`;

export const time = (ms: number): string =>
  ms < 0.1 ? `${Math.round(ms * 1000)} µs` : ms < 1 ? `${(Math.round(ms * 100) * 10).toFixed(0)} µs` : ms < 100 ? `${ms.toFixed(0)} ms` : ms < 1000 ? `${Math.round(ms / 10) * 10} ms` : `${(ms / 1000).toFixed(1)} s`;
const times = (v: number): string => `× ${v < 10 ? v.toFixed(1) : Math.round(v)}`;
const rate = (v: number): string => count(v > 1000 ? Math.round(v / 1000) * 1000 : Math.round(v));

/** Where depth = rate x time: every point with the same number waiting lies on one such line. */
function diagonal(depth: number): string {
  // rate = 1000 * depth / ms, cut to the plane.
  const from = Math.max(X[0], (1000 * depth) / Y[1]);
  const to = Math.min(X[1], (1000 * depth) / Y[0]);
  return `<line class="depth-line" x1="${pc(px(from))}" y1="${pc(py((1000 * depth) / from))}" x2="${pc(px(to))}" y2="${pc(py((1000 * depth) / to))}"/>`;
}

export function moving(i: number): string {
  const d = DEPTHS[i];
  return `<svg>${diagonal(d)}${SERIES.map((s) => `<circle class="${s.cls} now" cx="${pc(px(s.points[i].ms))}" cy="${pc(py(s.points[i].rate))}" r="6.5"/>`).join('')}</svg><span class="name waiting" style="${at({ rate: 2500, ms: (1000 * d) / 2500 })}">${d} waiting</span>`;
}

export function table(i: number): string {
  const row = (s: Series) => {
    const [p, g] = [s.points[i], gain(s, i)];
    return `<tr class="${s.cls}"><th scope="row">${s.name}</th><td>${rate(p.rate)}</td><td>${times(g.rate)}</td><td>${time(p.ms)}</td><td>${times(g.ms)}</td></tr>`;
  };
  return `<table><thead><tr><td></td><th scope="col" colspan="2">reads a second</th><th scope="col" colspan="2">each takes</th></tr></thead><tbody>${SERIES.map(row).join('')}</tbody></table>`;
}

const line = (s: Series): string =>
  `${s.points.slice(1).map((p, k) => `<line class="${s.cls}" x1="${pc(px(s.points[k].ms))}" y1="${pc(py(s.points[k].rate))}" x2="${pc(px(p.ms))}" y2="${pc(py(p.rate))}"/>`).join('')}${s.points.map((p) => `<circle class="${s.cls}" cx="${pc(px(p.ms))}" cy="${pc(py(p.rate))}" r="3"/>`).join('')}`;

export function render(i = FIRST): string {
  const xs: [number, string][] = [[0.01, '10 µs'], [0.1, '100 µs'], [1, '1 ms'], [10, '10 ms'], [100, '100 ms'], [1000, '1 s']];
  const ys: [number, string][] = [[100, '100'], [1000, '1,000'], [1e4, '10,000'], [1e5, '100,000']];
  const names = [
    ['virtual', 'virtual disk', SERIES[0].points[8]],
    ['soon', 'spinning disk, first to come round', SERIES[1].points[4]],
    ['arrival', 'in order of arrival', SERIES[2].points[4]],
  ] as const;
  return `<p class="axis">reads a second</p>
<div class="view"><svg>${ys.map(([v]) => `<line class="grid" x1="0" x2="100%" y1="${pc(py(v))}" y2="${pc(py(v))}"/>`).join('')}${SERIES.map(line).join('')}</svg>${ys.map(([v, w]) => `<span class="y" style="top:${pc(py(v))}">${w}</span>`).join('')}<div data-part="moving">${moving(i)}</div>${names.map(([c, w, p]) => `<span class="name ${c}" style="${at(p)}">${w}</span>`).join('')}</div>
<div class="x">${xs.map(([v, w]) => `<span style="left:${pc(px(v))}">${w}</span>`).join('')}</div>
<p class="axis right">time from asking to answer</p>
<div class="set"><label for="queue-gain-depth">Reads always waiting</label> <input id="queue-gain-depth" data-part="depth" type="range" min="0" max="${DEPTHS.length - 1}" value="${i}" aria-valuetext="${DEPTHS[i]}" disabled> <output data-part="out">${DEPTHS[i]}</output></div>
<div data-part="table">${table(i)}</div>`;
}
