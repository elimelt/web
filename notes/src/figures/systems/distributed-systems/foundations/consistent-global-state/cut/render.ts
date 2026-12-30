import { SIZES as DRAWINGS, X, Y, cutAt, drawing, knob, money, type Size, type View } from "../draw.ts";
import { MESSAGES, NAMES, ORDER, RECORDED, TOTAL, amount, happened, places, stateAt } from "../run.ts";

/** Where a moment of the run falls among its events. */
export const slotOf = (t: number): number => ORDER.filter((e) => e.t < t).length - 0.5;
/** The three moments at which the coordinator's request was answered. */
export const ASKED = RECORDED.naive.t.map(slotOf);

export function viewAt(line: number[], straight = false): View {
  const cut = cutAt(places([0, 0, 0], false), line);
  const n = cut[0] + cut[1] + cut[2] - 0.5;
  return { cut, state: stateAt(cut), at: places(cut, straight), line: straight ? [n, n, n] : line };
}

export const gripLabel = (v: View, p: number): string => `after ${v.cut[p]} of 8 events, balance ${money(v.state.balances[p])}`;

export function sumHtml(v: View, straight: boolean): string {
  const { balances, flight, orphans, total } = v.state;
  const line = `${balances.map(money).join(" + ")}, and <span class="cg-blue">${amount(flight)} on the way</span>: <b>${money(total)}</b>`;
  if (orphans.length) {
    const one = orphans.length === 1;
    const which = one ? `The <b>${MESSAGES[orphans[0]].amount}</b> for ${NAMES[MESSAGES[orphans[0]].dst]} arrives` : `The transfers of ${orphans.map((i) => MESSAGES[i].amount).join(" and ").replace(/ and (?=.* and )/g, ", ")} arrive`;
    return `${line}, <span class="cg-red"><b>${total - TOTAL}</b> too many</span>.<br>${which} before ${one ? "it is" : "they are"} sent${straight ? ", and no order of events could change that" : ""}.`;
  }
  const seen = happened(v.cut);
  return `${line}, as it should be.<br>${straight ? (seen ? "The run stood exactly here." : "Every arrow still points to the right, so the run could have gone this way.") : seen ? "The run stood exactly here for a moment." : "The run was never at these three points at once."}`;
}

const grip = (z: Size, v: View, p: number): string =>
  `<g class="cg-grip" data-p="${p}" role="slider" aria-label="${NAMES[p]} writes down its balance" aria-valuemin="0" aria-valuemax="8" aria-valuenow="${v.cut[p]}" aria-valuetext="${gripLabel(v, p)}" transform="translate(${X(z, v.line[p]).toFixed(1)} ${Y(z, p)})">${knob(z)}</g>`;

export const STRAIGHTEN = ["Pull the cut straight", "Back to the recorded order"];

export function render(): string {
  const v = viewAt(ASKED);
  const svgs = DRAWINGS.map(
    (z) => `<svg class="cg-${z.name}" viewBox="0 0 ${z.w} ${z.h}" role="group" aria-label="Transfers between three processes, and the cut through them"><g class="cg-ink">${drawing(z, v)}</g>${[0, 1, 2].map((p) => grip(z, v, p)).join("")}</svg>`,
  ).join("");
  return `${svgs}<p class="cg-sum" data-part="sum" aria-live="polite">${sumHtml(v, false)}</p><div class="cg-foot"><button type="button" data-part="straight" disabled>${STRAIGHTEN[0]}</button></div>`;
}
