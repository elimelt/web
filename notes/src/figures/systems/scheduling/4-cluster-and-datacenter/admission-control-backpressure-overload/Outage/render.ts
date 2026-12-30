import { bars, box, dots, path } from "../bars.ts";
import measured from "../measured.json" with { type: "json" };
import { CAPACITY } from "../sim.ts";
import { ACT, ALL, SECONDS, STEP, view, type Action, type Data, type View } from "./model.ts";
import stored from "./data.json" with { type: "json" };

export const data = stored as Data;
const n = (v: number): string => Math.round(v).toLocaleString("en-US");
const SENT = 10500;
const INSIDE = 110000;
/** Leaves room above the doubled server's line for its label. */
const DONE = 4500;

/** Mean of the last five full seconds. */
const end = (xs: number[]): number => xs.slice(-6, -1).reduce((a, b) => a + b, 0) / 5;

const act = `<b class="ao-act" style="left:${((ACT / SECONDS) * 100).toFixed(2)}%"></b>`;
/** The line at what the server can finish, which moves up when it is doubled. */
const most = (max: number, double: boolean, label = ""): string => {
  const line = (from: number, to: number, height: number, text = "") =>
    `<b class="ao-most" style="left:${((from / SECONDS) * 100).toFixed(2)}%;right:${(100 - (to / SECONDS) * 100).toFixed(2)}%;bottom:${((100 * height) / max).toFixed(1)}%">${text}</b>`;
  const after = CAPACITY * (double ? 2 : 1);
  return line(0, ACT, CAPACITY) + line(ACT, SECONDS, after, label && `<span>${label} ${n(after)}</span>`);
};

const strip = (part: string, name: string, now: string, inner: string, over: string): string => `<section class="ao-strip" data-strip="${part}">
<p class="ao-name"><span>${name}</span><span class="ao-now">${now}</span></p>
<div class="ao-plot">${box(SECONDS, inner)}${act}${over}</div>
</section>`;

export function strips(a: Action): string {
  const v = view(data, a);
  const alone = a.letIn === ALL && !a.double && !a.restart;
  const upTo = alone ? 16 : ACT;
  const run = measured.spike["none-2"];
  const late = v.late;
  return `<div class="ao-when" aria-hidden="true"><span style="left:${((5 / SECONDS) * 100).toFixed(2)}%">spike</span><span class="ao-you" style="left:${((ACT / SECONDS) * 100).toFixed(2)}%">operator acts</span></div>
${strip("sent", `Requests sent per second: <em class="ao-first">first attempts</em> and <em class="ao-retry">retries</em>`, `${n(end(v.attempts))} at the end`, path("ao-first", bars(v.firsts, SENT)) + path("ao-retry", bars(v.attempts.map((x, i) => Math.max(0, x - v.firsts[i])), SENT, v.firsts)), most(SENT, a.double) + dots(run.attempts.slice(0, upTo), SENT, SECONDS))}
${strip("inside", "Backlog: unfinished requests in the server", `${n(v.inside[SECONDS - 2])} at the end`, path("ao-inside", bars(v.inside, INSIDE)), "")}
${strip("done", `Requests finished per second: <em class="ao-good">in time</em> or <em class="ao-late">too late</em>`, `${n(end(v.inTime))} in time, ${n(end(late))} too late at the end`, path("ao-good", bars(v.inTime, DONE)) + path("ao-late", bars(late, DONE, v.inTime)), most(DONE, a.double, "capacity") + dots(run.goodput.slice(0, upTo), DONE, SECONDS))}
<div class="ao-axis" aria-hidden="true"><span>0</span><span>15</span><span>30</span><span>${SECONDS} s</span></div>`;
}

export const letText = (a: Action): string => (a.letIn === ALL ? "all 1,400 callers per second" : `${a.letIn === 0 ? "no callers" : `${n(a.letIn)} callers per second`} until the backlog is empty`);

export function verdict(a: Action): string {
  const v: View = view(data, a);
  const when = v.back < 0 ? `Not recovered by second ${SECONDS}.` : v.back <= ACT + 1 ? "Recovered at once." : `Recovered at second ${v.back}.`;
  return `<b>${when}</b> Of the ${n(v.came)} callers after second ${ACT}, <b>${n(v.lost)}</b> got no answer.`;
}

export const START: Action = { letIn: ALL, double: false, restart: false };

export function render(): string {
  const a = START;
  return `<div class="ao-controls">
<label><span>At second ${ACT}, admit <output name="let">${letText(a)}</output></span>
<input type="range" name="letIn" min="0" max="${ALL}" step="${STEP}" value="${a.letIn}" aria-valuetext="${letText(a)}" disabled></label>
<div class="ao-buttons"><button type="button" name="double" aria-pressed="false" disabled>Double the server</button><button type="button" name="restart" aria-pressed="false" disabled>Restart the server</button></div>
</div>
<div data-part="strips">${strips(a)}</div>
<p class="ao-verdict" data-part="verdict" aria-live="polite">${verdict(a)}</p>
<p class="ao-foot">Bars are simulated. Dots are the real server, recorded for 16 seconds without any action. The horizontal line is the server's capacity in requests per second.</p>`;
}
