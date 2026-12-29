import { LENGTH, LOST, MAX, MIN, aligned, marks, stream } from "./model.ts";

const W = 10;
const H = 8;

/** Bytes as boxes in one path, F6 28 in another, and a line where a byte went missing. */
export function svg(width: number, lose: boolean): string {
  const s = stream(lose);
  const mark = new Set(marks(s).flatMap((i) => [i, i + 1]));
  const x = (i: number) => (i % width) * W;
  const y = (i: number) => Math.floor(i / width) * H;
  let plain = "";
  let found = "";
  s.forEach((_, i) => {
    const d = `M${x(i) + 0.5} ${y(i) + 0.5}h${W - 1}v${H - 1}h${1 - W}z`;
    if (mark.has(i)) found += d;
    else plain += d;
  });
  const gone = lose ? `<path class="fr-gone" d="M${x(LOST)} ${y(LOST) - 3}v${H + 6}"/>` : "";
  return `<svg viewBox="-2 0 ${MAX * W + 2} ${Math.ceil(LENGTH / MIN) * H}" aria-hidden="true"><path class="fr-byte" d="${plain}"/><path class="fr-mark" d="${found}"/>${gone}</svg>`;
}

export function sentence(width: number, lose: boolean): string {
  const at = marks(stream(lose));
  return `${lose ? "One byte is missing at the red line. " : ""}F6 28 occurs ${at.length} times, at most ${aligned(at, width)} of them in one column.`;
}

export const render = (width: number): string => `<div data-part="rows">${svg(width, false)}</div>
<div class="fr-set"><label><span>Bytes in a row <b data-part="width">${width}</b></span><input type="range" name="slider" min="${MIN}" max="${MAX}" value="${width}" disabled></label>
<button type="button" data-part="lose" aria-pressed="false" disabled>Lose a byte</button></div>
<p class="fr-say" data-part="say" role="status">${sentence(width, false)}</p>`;
