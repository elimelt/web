// Columns as wide as a task's weight and as high as what it asks for or gets
// per unit of weight, so that area is processor time.

import { MOST_WEIGHT, OPENING, share, type Task } from "./model.ts";

const pct = (x: number): string => `${Math.round(x)}%`;
/** Column width in percent of the plot: all tasks at the largest weight fill it. */
const unit = 100 / (OPENING.length * MOST_WEIGHT);

export function columnStyle(t: Task, gets: number): string {
  return `--w:${(unit * t.weight).toFixed(3)}%;--asks:${(t.wants / t.weight).toFixed(2)};--gets:${(gets / t.weight).toFixed(2)}`;
}
export const levelLabel = (level: number): string => (level === Infinity ? "everyone has what they ask for" : `level ${pct(level)}`);
export { pct };

export function render(): string {
  const { gets, level } = share(OPENING);
  const columns = OPENING.map(
    (t, i) => `<div class="sw-column" data-i="${i}" style="${columnStyle(t, gets[i])}">
  <div class="sw-tank"><div class="sw-asks"><i class="sw-handle" role="slider" aria-label="What the ${t.name} asks for" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${t.wants}" aria-valuetext="${t.wants}% of the processor"></i></div><div class="sw-gets"></div></div>
  <b>${t.name}</b>
  <span data-asks>${pct(t.wants)}</span>
  <span class="sw-got" data-gets>${pct(gets[i])}</span>
  <button type="button" data-weight aria-label="Weight of the ${t.name}: 1" disabled>×${t.weight}</button>
</div>`,
  ).join("");
  return `<div class="sw-plot"><div class="sw-names"><div class="sw-tank"></div><b>&nbsp;</b><span>asks</span><span class="sw-got">gets</span><span>weight</span></div>
<div class="sw-columns" data-part="columns">${columns}<div class="sw-level" data-part="level" style="--level:${level}"><span data-part="level-label">${levelLabel(level)}</span></div></div></div>`;
}
