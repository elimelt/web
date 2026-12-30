// The run with one event held: what comes after it, what came before, the rest.
import { EVENTS, MACHINES, START, machineOf, reach, type Pos } from "../run/model.ts";
import { both, bottom, eventsSvg, linesSvg, messagesSvg, px, py, type Frame } from "../run/draw.ts";

export const HELD = "c";
export interface View { pos: Pos; was: Pos; held: string }
export const height = (f: Frame): number => bottom(f) + 38;

export function drawing(f: Frame, v: View): string {
  const [after, before] = [reach(v.held), reach(v.held, true)];
  const side = (id: string) => (id === v.held ? "or-held" : after.has(id) ? "or-after" : before.has(id) ? "or-before" : "or-neither");
  const trails = EVENTS.filter(({ id }) => Math.abs(v.pos[id] - v.was[id]) * f.w > 2)
    .map(({ id }) => `<g class="or-trail ${side(id)}"><line x1="${px(f, v.was[id])}" x2="${px(f, v.pos[id])}" y1="${py(f, id)}" y2="${py(f, id)}"/><circle cx="${px(f, v.was[id])}" cy="${py(f, id)}" r="3.5"/></g>`)
    .join("");
  const label = (id: string) => `Event ${id} on ${MACHINES[machineOf(id)]}: move it earlier or later`;
  const y = height(f) - 4;
  return (
    linesSvg(f) +
    trails +
    messagesSvg(f, v.pos, (s, r) => (after.has(r) && (s === v.held || after.has(s)) ? "or-after" : before.has(s) && (r === v.held || before.has(r)) ? "or-before" : "")) +
    eventsSvg(f, v.pos, side, label) +
    `<text class="or-time" x="${f.w - 26}" y="${y}">time</text><path class="or-timearrow" d="M${f.w - 21} ${y - 4}H${f.w - 1}m-5 -4l5 4l-5 4"/>`
  );
}

const names = (ids: string[]) => ids.map((x) => `<b>${x}</b>`).join(" ") || "nothing";
export function footHtml(held: string): string {
  const [after, before] = [reach(held), reach(held, true)];
  const pick = (f: (id: string) => boolean) => names(EVENTS.map((e) => e.id).sort().filter((x) => x !== held && f(x)));
  return (
    `<span class="or-key or-before">before <b>${held}</b>: ${pick((x) => before.has(x))}</span>` +
    `<span class="or-key or-after">after it: ${pick((x) => after.has(x))}</span>` +
    `<span class="or-key or-neither">concurrent with it: ${pick((x) => !after.has(x) && !before.has(x))}</span>`
  );
}

export function render(): string {
  const v = { pos: START, was: START, held: HELD };
  return (
    both((f, name) => `<svg data-frame="${name}" viewBox="0 0 ${f.w} ${height(f)}" role="group" aria-label="Nine events on three machines, with a message from b to c and one from f to g">${drawing(f, v)}</svg>`) +
    `<p class="or-foot"><span data-part="foot" class="or-keys" aria-live="polite">${footHtml(HELD)}</span><button class="or-back" type="button" data-part="back" hidden>Reset</button></p>`
  );
}
