import { HOURS, OPENING, TOP, parse, solve, type Job, type Pin } from "./model.ts";

const pct = (hours: number): string => `${((hours / HOURS) * 100).toFixed(3)}%`;

const rowHtml = (job: Job, i: number, kept: boolean, live: boolean): string => {
  const step = (by: number, sign: string, says: string, off: boolean) =>
    `<button type="button" data-job="${i}" data-by="${by}" aria-label="${says} the value of job ${i + 1}, now ${job.value}"${live && !off ? "" : " disabled"}>${sign}</button>`;
  return `<div class="gp-row"><div class="gp-bar${kept ? " gp-kept" : ""}" style="left:${pct(job.start)};width:${pct(job.end - job.start)}"><b>${job.value}</b></div><div class="gp-steps">${step(-1, "−", "Lower", job.value <= 0)}${step(1, "+", "Raise", job.value >= TOP)}</div></div>`;
};

const pinHtml = ({ at, price }: Pin): string => `<span style="left:${pct(at)}"><b>${price}</b></span>`;

const sum = (parts: number[]): string => (parts.length > 1 ? `${parts.join(" + ")} = <b>${parts.reduce((a, b) => a + b, 0)}</b>` : `<b>${parts[0] ?? 0}</b>`);

export function dayHtml(jobs: Job[], live: boolean): string {
  const { pins, kept } = solve(jobs);
  return `<div class="gp-pins">${pins.map(pinHtml).join("")}</div>${jobs.map((j, i) => rowHtml(j, i, kept.includes(i), live)).join("")}`;
}

export function sumsHtml(jobs: Job[]): string {
  const { pins, kept } = solve(jobs);
  return `<span><i class="gp-is-pin"></i>pins ${sum(pins.map((p) => p.price))}</span> <span><i class="gp-is-job"></i>blue jobs ${sum(kept.map((i) => jobs[i].value))}</span>`;
}

export const render = (): string => `<div class="gp-day" data-part="day">${dayHtml(parse(OPENING), false)}</div>
<div class="gp-axis" aria-hidden="true">${Array.from({ length: HOURS / 2 + 1 }, (_, i) => `<span style="left:${pct(2 * i)}">${2 * i}</span>`).join("")}</div>
<p class="gp-sums" data-part="sums" aria-live="polite">${sumsHtml(parse(OPENING))}</p>
<p class="gp-key">The number on a job is its value, and the number on a pin is its price. − and + change a value.</p>`;
