// The run with its numbers, and under it the one order they give.
import { MACHINES, MESSAGES, START, machineOf, ranked, stamp, type Pos } from "../run/model.ts";
import { both, bottom, eventsSvg, linesSvg, messagesSvg, px, py, type Frame } from "../run/draw.ts";

export interface View { pos: Pos; bare: Set<string> }
const STRIP = 118;
export const height = (f: Frame): number => bottom(f) + STRIP + 56;

export function drawing(f: Frame, v: View): string {
  const n = stamp(v.bare);
  const order = ranked(n);
  const label = (id: string) => `Event ${id} on ${MACHINES[machineOf(id)]}, number ${n[id]}: move it earlier or later`;
  const pills = MESSAGES.map(([s, r]) => {
    const [x, y] = [(px(f, v.pos[s]) + px(f, v.pos[r])) / 2, (py(f, s) + py(f, r)) / 2];
    const off = v.bare.has(r);
    return (
      `<g class="or-pill${off ? " or-off" : ""}" data-to="${r}" transform="translate(${x.toFixed(1)} ${y})" tabindex="0" role="button" aria-pressed="${!off}" ` +
      `aria-label="Message from ${s} to ${r} ${off ? "carries no number" : `carries the number ${n[s]}`}">` +
      `<circle class="or-hit" r="20"/><rect x="-12" y="-11" width="24" height="22" rx="4"/><text y="4.5">${off ? "–" : n[s]}</text></g>`
    );
  }).join("");

  const y = bottom(f) + STRIP;
  const x = (k: number) => f.r + 8 + (k * (f.w - 2 * f.r - 16)) / (order.length - 1);
  const arcs = MESSAGES.map(([s, r]) => {
    const [i, j] = [order.indexOf(s), order.indexOf(r)];
    const wrong = j < i;
    const [x1, x2, top] = [x(i), x(j), y - f.r - 4];
    const h = 16 + 5 * Math.abs(j - i);
    const mid = (x1 + x2) / 2;
    const said = wrong ? `<text x="${mid}" y="${top - h - 7}">received, then sent</text>` : "";
    return `<g class="or-arc${wrong ? " or-wrong" : ""}"><path d="M${x1} ${top}C${x1} ${top - h * 1.33},${x2} ${top - h * 1.33},${x2} ${top - 6}"/><path class="or-tip" d="M${x2} ${top + 1}l-4 -8h8Z"/>${said}</g>`;
  }).join("");
  const cells = order
    .map((id, k) => `<g transform="translate(${x(k).toFixed(1)} ${y})"><circle class="or-dot" r="${f.r}"/><text class="or-name" y="4.5">${id}</text><text class="or-num" y="${f.r + 17}">${n[id]}</text><text class="or-tie" y="${f.r + 31}">${MACHINES[machineOf(id)]}</text></g>`)
    .join("");
  return (
    linesSvg(f) +
    messagesSvg(f, v.pos, () => "") +
    eventsSvg(f, v.pos, () => "", label, (id) => `<text class="or-num" x="${-f.r}" y="${f.r + 7}">${n[id]}</text>`) +
    pills + arcs + cells
  );
}

export function footHtml(bare: Set<string>): string {
  if (!bare.size) return "Events sorted by number, then by machine. Both messages are sent before they are received.";
  const wrong = MESSAGES.filter(([, r]) => bare.has(r)).map(([s, r]) => `<b>${r}</b> receives what <b>${s}</b> sends, and the order puts <b>${r}</b> first.`);
  return wrong.join(" ");
}

export function render(): string {
  const v = { pos: START, bare: new Set<string>() };
  return (
    both((f, name) => `<svg data-frame="${name}" viewBox="0 0 ${f.w} ${height(f)}" role="group" aria-label="The nine events with their numbers, and below them the order the numbers give">${drawing(f, v)}</svg>`) +
    `<p class="or-foot"><span data-part="foot" aria-live="polite">${footHtml(v.bare)}</span></p>`
  );
}
