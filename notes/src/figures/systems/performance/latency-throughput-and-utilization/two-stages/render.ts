// Markup for the two stages: a bar each, work first and then waiting, on one
// scale. The outline is the bar before anything was changed.

import { LEAST, START, service, type State } from "./model.ts";

export const SPAN = 45;
export const pc = (ms: number): string => `${((ms / SPAN) * 100).toFixed(2)}%`;
export const ms = (x: number): string => x.toFixed(1).replace(/\.0$/, "");
export const STAGES = ["api", "db"] as const;
const NAME = { api: "API server", db: "Database" };

export const heading = (s: State): string => {
  const { total, most, limit } = service(s);
  const who = { api: "the API server's limit", db: "the database's limit", both: "both stages' limit" }[limit];
  return `<b>${total.toFixed(1)} ms</b> on average, and at most <b>${Math.round(most)} requests</b> per second, ${who}`;
};

export const busy = (s: State, k: "api" | "db"): string =>
  `${k === "db" && s.servers === 2 ? "two servers, each " : ""}${Math.round(service(s)[k].busy * 100)}% busy`;

export const says = (s: State, k: "api" | "db"): string => {
  const { work, wait } = service(s)[k];
  return `${ms(work)} ms of work, ${ms(wait)} waiting`;
};

export function render(): string {
  const start = service(START);
  const bars = STAGES.map((k) => {
    const { work, wait } = start[k];
    return `<div class="ls-stage" data-stage="${k}">
<p><b>${NAME[k]}</b>, <span data-part="${k}-busy">${busy(START, k)}</span></p>
<div class="ls-bar" data-part="${k}-bar"><i class="ls-ghost" style="width:${pc(work + wait)}"></i><i class="ls-wait" data-part="${k}-wait" style="left:${pc(work)};width:${pc(wait)}"></i><i class="ls-work" data-part="${k}-work" style="width:${pc(work)}"></i><span class="ls-edge" data-part="${k}-edge" style="left:${pc(work)}" role="slider" aria-label="${NAME[k]}: work per request, in milliseconds" aria-valuemin="${LEAST[k]}" aria-valuemax="${START[k]}" aria-valuenow="${work}" aria-valuetext="${says(START, k)}"></span></div>
<p class="ls-says" data-part="${k}-says">${says(START, k)}</p></div>`;
  }).join("\n");
  const ticks = [0, 10, 20, 30, 40].map((t) => `<span style="left:${pc(t)}">${t}${t ? "" : " ms"}</span>`).join("");
  return `<p class="ls-total" data-part="total" aria-live="polite">${heading(START)}</p>
${bars}
<div class="ls-axis" aria-hidden="true">${ticks}</div>
<p class="ls-caption">What an average request spends in each stage: <span style="white-space:nowrap"><i class="ls-work"></i> work</span> <span style="white-space:nowrap"><i class="ls-wait"></i> waiting</span> <span style="white-space:nowrap"><i class="ls-ghost"></i> before</span> the change. Computed for 100 requests per second with random arrivals and exponential service times.</p>`;
}
