// Markup for the sorted day: a row for each total of points, highest on top.
// Left the intruders' sign-ins, right everybody else's, one mark each.
import { LINES, MINUTES, NONE, RARITY, SIGN_INS, START, count, type Day, type State } from "./model.ts";

const n = (x: number): string => x.toLocaleString("en-GB");
const s = (x: number, one: string, many = `${one}s`): string => `${n(x)} ${x === 1 ? one : many}`;
export const PER_LINE = { intruder: 8, ordinary: 80 };

/** Marks in lines, as one path. */
export function marks(many: number, kind: "intruder" | "ordinary"): string {
  if (!many) return "";
  const per = PER_LINE[kind];
  const lines = Math.ceil(many / per);
  // A dashed line with round caps draws a dot at every whole step. It runs a
  // little past the last step, or the dot at its very end would be left out.
  const path = Array.from({ length: lines }, (_, i) => `M.5 ${i + 0.5}h${Math.min(per, many - per * i) - 1}.01`).join("");
  return `<svg class="ra-${kind}" viewBox="0 0 ${per} ${lines}" style="aspect-ratio:${per}/${lines}" aria-hidden="true"><path d="${path}" stroke-dasharray=".001 .999"/></svg>`;
}

const label = (p: number): string => `${p} point${p === 1 ? "" : "s"}`;

export function rowsHtml(st: State, d: Day): string {
  const row = (name: string, on: boolean, i: number, o: number, first = false) =>
    `<li class="${on ? "ra-on" : "ra-off"}${first ? " ra-first" : ""}"><span class="ra-name">${name}</span><span class="ra-in">${marks(i, "intruder")}</span><span class="ra-out">${marks(o, "ordinary")}</span><span class="ra-sr">${s(i, "intruder")}, ${s(o, "other")}${on ? ", alert" : ""}</span></li>`;
  const below = d.rows.filter((r) => r.points < st.line).at(-1)!.points;
  return (st.decoy ? row("decoy", true, d.atDecoy, 0) : "")
    + [...d.rows].reverse().map((r) => row(r.points === 0 ? "0" : String(r.points), r.points >= st.line, r.intruders, r.ordinary, r.points === below)).join("");
}

export const lineWords = (line: number): string => (line === NONE ? "never on points" : `from ${label(line)} up`);

export function sumHtml(st: State, d: Day): string {
  if (!d.alerts) return `<b class="ra-big">No alerts</b><span>${st.intruders === 1 ? "and the intruder is missed" : `and all ${n(st.intruders)} intruders are missed`}</span>`;
  const missed = st.intruders - d.caught;
  const part = d.innocent === 0 ? "none false" : d.caught === 0 ? "all false" : `${Math.round((100 * d.innocent) / d.alerts)}% false`;
  return `<b class="ra-big">${s(d.alerts, "alert")}, ${part}</b><span><i class="ra-key ra-key-in"></i>${s(d.caught, "intruder")} caught, ${missed ? n(missed) : "none"} missed</span><span><i class="ra-key ra-key-out"></i>${n(d.innocent)} of the ${n(SIGN_INS - st.intruders)} others flagged</span><span>${s(d.hours, "hour")} of looking, at ${MINUTES} minutes each</span>`;
}

export function whyHtml(d: Day): string {
  if (!d.why.length) return "Nobody else set off an alert.";
  return `What set off the ${d.innocent === 1 ? "false one" : `${n(d.innocent)} false ones`}: ${d.why.map((w) => `${w.cause} (${n(w.count)})`).join(", ")}.`;
}

export function render(): string {
  const d = count(START);
  const rare = RARITY.map((k) => `<label><input type="radio" name="ra-rare" value="${k}"${k === START.intruders ? " checked" : ""} disabled><span>${k}</span></label>`).join("");
  return `<div class="ra-controls">
<fieldset class="ra-rare"><legend>Intruders among 5,000 sign-ins</legend><div>${rare}</div></fieldset>
<label class="ra-line"><span>Alert <output data-part="words">${lineWords(START.line)}</output></span><input type="range" name="line" min="0" max="${LINES.length - 1}" step="1" value="${LINES.indexOf(START.line)}" aria-valuetext="${lineWords(START.line)}" disabled></label>
<label class="ra-decoy"><input type="checkbox" name="decoy" disabled><span>Also alert on any use of a decoy account</span></label>
</div>
<p class="ra-sum" data-part="sum" aria-live="polite">${sumHtml(START, d)}</p>
<p class="ra-why" data-part="why">${whyHtml(d)}</p>
<p class="ra-head" aria-hidden="true"><span>points</span><span>intruders</span><span>everybody else</span></p>
<ol class="ra-rows" data-part="rows">${rowsHtml(START, d)}</ol>
<p class="ra-note">A simulated day with made-up rates. One mark is one sign-in; the shaded rows raise an alert.</p>`;
}
