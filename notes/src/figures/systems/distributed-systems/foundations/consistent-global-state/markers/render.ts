import { LAST, SIZES as DRAWINGS, X, Y, drawing, knob, mixAll, money, type Size, type View } from "../draw.ts";
import { EVENTS, MESSAGES, NAMES, ORDER, TOTAL, happened, places, stateAt } from "../run.ts";
import { RECORDED_START, mistakes, snapshot, type Snapshot } from "./model.ts";

/** The place of a moment, between the events around it. */
function placeAt(t: number): number {
  const n = ORDER.filter((e) => e.t < t).length;
  const [a, b] = [ORDER[n - 1]?.t ?? t - 100, ORDER[n]?.t ?? ORDER[LAST].t + 200];
  return n - 1 + Math.max(0.3, Math.min(0.7, (t - a) / (b - a)));
}

/** A start later than this would not finish before the recording ends. */
export const SLOTS = 17;
export const START_SLOT = ORDER.filter((e) => e.t < RECORDED_START.t).length;
/** The moment a start after `slot` events stands for. */
export function timeOf(slot: number): number {
  if (slot === START_SLOT) return RECORDED_START.t;
  return slot === 0 ? ORDER[0].t - 50 : (ORDER[slot - 1].t + ORDER[slot].t) / 2;
}

export interface Choice { p: number; slot: number; inOrder: boolean }
export const OPENING: Choice = { p: RECORDED_START.p, slot: START_SLOT, inOrder: true };
export const take = (c: Choice): Snapshot => snapshot({ p: c.p, t: timeOf(c.slot) }, c.inOrder);

/** mix 0 is the run as it happened, 1 the run with the cut pulled straight. */
export function viewOf(s: Snapshot, mix = 0): View {
  const [bent, pulled] = [places(s.cut, false), places(s.cut, true)];
  const n = s.cut[0] + s.cut[1] + s.cut[2] - 0.5;
  const line = mixAll(s.at.map(placeAt), [n, n, n], mix);
  const first = s.at.map((t, p) => (p === s.start.p ? null : s.markers.find((m) => m.to === p && m.got === t)));
  const markers = s.markers.map((m) => {
    const before = EVENTS[m.to].filter((e) => e.t < m.got).length;
    const got = before > s.cut[m.to] ? Math.max(n, pulled[m.to][before - 1] + 0.5) : n;
    return { from: m.from, to: m.to, first: m === first[m.to], x1: line[m.from], x2: placeAt(m.got) * (1 - mix) + got * mix };
  });
  const { missed, twice } = mistakes(s);
  const state = stateAt(s.cut);
  return { cut: s.cut, state: { ...state, flight: state.flight.filter((i) => !missed.includes(i)), orphans: [...missed, ...twice] }, at: bent.map((a, p) => mixAll(a, pulled[p], mix)), line, markers };
}

const list = (ids: number[]): string => ids.map((i) => MESSAGES[i].amount).join(", ").replace(/, (?=\d+$)/, " and ");

export function sumHtml(s: Snapshot, straight = false): string {
  const { balances } = stateAt(s.cut);
  const caught = s.channels.length ? `, and <span class="cg-blue">${list(s.channels)} caught on the way</span>` : ", and nothing on the way";
  const off = s.total - TOTAL;
  const line = `${balances.map(money).join(" + ")}${caught}: <b>${money(s.total)}</b>`;
  const { missed, twice } = mistakes(s);
  if (!missed.length && !twice.length) {
    const seen = happened(s.cut);
    return `${line}.<br>${straight ? "Only events between the handle and the last marker have changed places." : seen ? "The run stood exactly here for a moment." : "The run was never at these three points at once."}`;
  }
  const why = [
    missed.length ? `The ${list(missed)} had left before the marker did but came in after it, so nobody wrote ${missed.length > 1 ? "them" : "it"} down.` : "",
    twice.length ? `The ${list(twice)} left after the marker but came in before it, so ${twice.length > 1 ? "they count" : "it counts"} at both ends.` : "",
  ].filter(Boolean).join(" ");
  return `${line}${off ? `, <span class="cg-red"><b>${Math.abs(off)}</b> too ${off > 0 ? "many" : "few"}</span>` : ""}.<br>${why}`;
}

export const gripLabel = (c: Choice): string => `${NAMES[c.p]}, after ${c.slot} of the run's 24 events`;
export const STRAIGHTEN = ["Pull the cut straight", "Back to the recorded order"];

export const gripAt = (z: Size, v: View, c: Choice): string => `translate(${X(z, v.line[c.p]).toFixed(1)} ${Y(z, c.p)})`;

export function render(): string {
  const s = take(OPENING);
  const v = viewOf(s);
  const svgs = DRAWINGS.map(
    (z) => `<svg class="cg-${z.name}" viewBox="0 0 ${z.w} ${z.h}" role="group" aria-label="The recorded run with the markers of one snapshot, begun by the process with the handle"><g class="cg-ink">${drawing(z, v)}</g><g class="cg-grip" role="slider" aria-label="Where the snapshot begins. Up and down choose the process" aria-valuemin="0" aria-valuemax="${SLOTS}" aria-valuenow="${OPENING.slot}" aria-valuetext="${gripLabel(OPENING)}" transform="${gripAt(z, v, OPENING)}">${knob(z)}</g></svg>`,
  ).join("");
  return `${svgs}<p class="cg-sum" data-part="sum" aria-live="polite">${sumHtml(s)}</p><div class="cg-foot"><button type="button" data-part="straight" disabled>${STRAIGHTEN[0]}</button><label><input type="checkbox" name="apart" disabled> Send the markers over a connection of their own</label></div>`;
}
