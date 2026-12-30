// Markup for the dial: one reader's books by popularity and score, the line
// that cuts off the best 50, the first ten titles, and under the plot the hit
// rate over all readers, which shares its axis with the slider.

import { count, esc } from "#lib/format.ts";
import data from "./data.json" with { type: "json" };
import { type Reader, cut, pick } from "./model.ts";

export const READERS = data.readers as unknown as Reader[];
export const STEPS: number[] = data.b;
const CURVE = data.curve;

const W = 560;
const H = 372;
const PAD = { l: 6, r: 10, t: 24, b: 26 };
const MOST = 2000;

const f = (x: number): string => x.toFixed(1);
const ordinal = (n: number): string => {
  const t = n % 100;
  const e = t > 10 && t < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${count(n)}${e}`;
};
export const percent = (x: number): string => `${(100 * x).toFixed(1)}%`;

const px = (likes: number): number => PAD.l + (Math.log(Math.max(likes, 1)) / Math.log(MOST)) * (W - PAD.l - PAD.r);

/** Highest and lowest score drawn; the same for every b. */
function range(r: Reader): [number, number] {
  const all = [...r.score, ...r.rest.score, r.next.score];
  return [Math.min(...all) - 0.3, Math.max(...all) + 0.4];
}

export function plotSvg(reader: number, step: number): string {
  const r = READERS[reader];
  const b = STEPS[step];
  const [lo, hi] = range(r);
  const py = (s: number): number => PAD.t + ((hi - s) / (hi - lo)) * (H - PAD.t - PAD.b);
  const dot = (n: number, s: number): string => `M${f(px(n))} ${f(py(s))}h.01`;
  const { top, bar } = pick(r, b);
  const chosen = new Set(top);
  const grey = r.rest.likes.map((n, i) => dot(n, r.rest.score[i])).join("") + r.likes.map((n, i) => (chosen.has(i) ? "" : dot(n, r.score[i]))).join("");
  const blue = top.map((i) => dot(r.likes[i], r.score[i])).join("");
  const y1 = py(cut(bar, 1, b));
  const y2 = py(cut(bar, MOST, b));
  const right = px(MOST);
  // Where the line leaves the plot at the top, if it does.
  const x1 = y1 < PAD.t ? px(1) + ((PAD.t - y1) / (y2 - y1)) * (right - px(1)) : px(1);
  const nx = px(r.next.likes);
  const ny = py(r.next.score);
  const left = nx > W * 0.6;
  const cap = `<text class="td-cap" x="${f(right)}" y="13" text-anchor="end">● the 50 it picks <tspan class="td-others" dx="6">● 1 in 8 of the others</tspan></text>`;
  const ticks = [1, 10, 100, 1000]
    .map((n) => `<text class="td-tick" x="${f(px(n))}" y="${H - 6}"${n > 1 ? ' text-anchor="middle"' : ""}>${count(n)}${n === 1 ? " like" : n === 1000 ? " likes" : ""}</text><path class="td-grid" d="M${f(px(n))} ${PAD.t}V${H - PAD.b}"/>`)
    .join("");
  return `${ticks}<path class="td-rest" d="${grey}"/><path class="td-line" d="M${f(x1)} ${f(Math.max(y1, PAD.t))}L${f(right)} ${f(y2)}"/><path class="td-in" d="${blue}"/>
<circle class="td-next" cx="${f(nx)}" cy="${f(ny)}" r="6.5"/><text class="td-label" x="${f(nx + (left ? -11 : 11))}" y="${f(ny + 4)}"${left ? ' text-anchor="end"' : ""}>liked next</text>
<text class="td-axis" x="${PAD.l}" y="13">↑ score for this reader</text>${cap}`;
}

export function listHtml(reader: number, step: number): string {
  const r = READERS[reader];
  const { top } = pick(r, STEPS[step]);
  return top
    .slice(0, 10)
    .map((i) => {
      const t = r.title[i];
      return `<li${t === r.next.title ? ' class="td-hit"' : ""}><span>${esc(t)}</span> <small>${count(r.likes[i])}</small></li>`;
    })
    .join("");
}

export function nextHtml(reader: number, step: number): string {
  const { title, likes, rank } = READERS[reader].next;
  const n = rank[step];
  return `Next this reader liked <b>${esc(title)}</b> <small>${count(likes)}</small>. The model puts it <b>${ordinal(n)}</b>${n > 50 ? ", so it isn’t shown." : "."}`;
}

const CH = 118;
const AXIS = 22;
const TOP = 0.17;
const cx = (step: number): number => (step / (STEPS.length - 1)) * W;
const cy = (hit: number): number => CH - 4 - (hit / TOP) * (CH - 12);

export const hitAt = (step: number): number => CURVE.hit.reduce((a, h) => a + h[step], 0) / CURVE.hit.length;

export function curveSvg(step: number): string {
  const line = STEPS.map((_, i) => `${f(cx(i))} ${f(cy(hitAt(i)))}`).join("L");
  const hi = STEPS.map((_, i) => `${f(cx(i))} ${f(cy(Math.max(...CURVE.hit.map((h) => h[i]))))}`);
  const lo = STEPS.map((_, i) => `${f(cx(i))} ${f(cy(Math.min(...CURVE.hit.map((h) => h[i]))))}`).reverse();
  const pop = cy(CURVE.popularity);
  const marks = [0, 0.5, 1, 1.5]
    .map((b) => `<text class="td-tick" x="${f(cx(STEPS.indexOf(b)))}" y="${CH + 17}" text-anchor="${b === 0 ? "start" : b === 1.5 ? "end" : "middle"}">${b === 0 ? "b = 0" : b}</text>`)
    .join("");
  return `<path class="td-band" d="M${hi.join("L")}L${lo.join("L")}Z"/><path class="td-pop" d="M0 ${f(pop)}H${W}"/><text class="td-tick" x="8" y="${f(pop + 15)}">bestsellers only, ${percent(CURVE.popularity)}</text>
<path class="td-curve" d="M${line}"/><path class="td-stem" d="M${f(cx(step))} ${CH}V${f(cy(hitAt(step)))}"/><circle class="td-now" cx="${f(cx(step))}" cy="${f(cy(hitAt(step)))}" r="5"/>${marks}`;
}

export function render(): string {
  const picks = READERS.map((r, i) => `<button type="button" data-reader="${i}" aria-pressed="${i === 0}" disabled>${esc(r.name)}</button>`).join("");
  return `<div class="td-who"><span>A reader who liked</span> ${picks}</div>
<div class="td-body"><div class="td-left">
<svg class="td-plot" viewBox="0 0 ${W} ${H}" data-part="plot" role="img" aria-label="Dots are books: the 50 with the highest total and about one in eight of the others, placed by how many readers like it and by the score the model gives it for this reader. A line separates the 50 from the rest.">${plotSvg(0, 0)}</svg>
<p class="td-rate"><span>Readers whose next liked book is among their 50</span> <output name="hit">${percent(hitAt(0))}</output></p>
<svg class="td-hits" viewBox="0 0 ${W} ${CH + AXIS}" data-part="curve" role="img" aria-label="Hit rate over all readers for every setting of b">${curveSvg(0)}</svg>
<input type="range" name="b" min="0" max="${STEPS.length - 1}" step="1" value="0" aria-label="b, the weight of popularity" aria-valuetext="0" disabled>
<p class="td-b"><span>score only</span><span>score + <output name="b-now">0</output> × log p</span></p>
</div><div class="td-right"><p class="td-after" data-part="next">${nextHtml(0, 0)}</p><p class="td-head"><span>First ten of the 50</span><small>likes, of 6,000 readers</small></p>
<ol data-part="list">${listHtml(0, 0)}</ol></div></div>`;
}
