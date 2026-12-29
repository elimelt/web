import { LENGTH, MAX, MIN, aligned, marks, stream } from "./model.ts";

const W = 10;
const H = 8;

/** Bytes as boxes, darker for larger values, in four paths; F6 28 in a fifth. */
export function svg(width: number, lose: boolean): string {
  const s = stream(lose);
  const at = marks(s);
  const mark = new Set(at.flatMap((i) => [i, i + 1]));
  const paths = ["", "", "", "", ""];
  s.forEach((v, i) => {
    const d = `M${(i % width) * W + 0.5} ${Math.floor(i / width) * H + 0.5}h${W - 1}v${H - 1}h${1 - W}z`;
    paths[mark.has(i) ? 4 : v >> 6] += d;
  });
  return `<svg viewBox="0 0 ${MAX * W} ${Math.ceil(LENGTH / MIN) * H}" aria-hidden="true">${paths.map((d, i) => `<path class="${i === 4 ? "fr-mark" : `fr-${i}`}" d="${d}"/>`).join("")}</svg>`;
}

export function sentence(width: number, lose: boolean): string {
  const at = marks(stream(lose));
  return `F6 28 occurs ${at.length} times, at most ${aligned(at, width)} of them in one column.`;
}

export const render = (width: number): string => `<div data-part="rows">${svg(width, false)}</div>
<div class="fr-set"><label><span>Bytes in a row <b data-part="width">${width}</b></span><input type="range" name="slider" min="${MIN}" max="${MAX}" value="${width}" disabled></label>
<button type="button" data-part="lose" aria-pressed="false" disabled>Lose a byte</button></div>
<p class="fr-say" data-part="say" role="status">${sentence(width, false)}</p>`;
