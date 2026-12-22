// Markup for the dispatch figure. Each server is a lane showing the work
// queued on it at the moment the next job arrives, drawn to scale; the lane
// itself is the button that sends the job there. A table under the lanes
// scores the reader's choices against fixed policies on the same jobs. The
// build renders the first arrival with the lanes disabled; client.ts replays
// the reader's choices with the same functions.

import { esc, num } from "../../shared/format";
import { Cluster, makeJobs, POLICIES, runPolicy, score, type Job, type Policy } from "./model";

export interface Props {
  servers?: number;
  rho?: number;
  jobs?: number;
  seed?: number;
  caption?: string;
}

export interface State {
  servers: number;
  rho: number;
  n: number;
  seed: number;
  /** The reader's server for each job placed so far. */
  choices: number[];
}

/** Work ahead drawn across the full width of a lane. */
export const SCALE = 12;

export function stateFrom(props: Props): State {
  const servers = typeof props.servers === "number" && props.servers >= 2 && props.servers <= 8 ? Math.floor(props.servers) : 4;
  const rho = typeof props.rho === "number" && props.rho > 0 && props.rho < 1 ? props.rho : 0.9;
  const n = typeof props.jobs === "number" && props.jobs >= 5 && props.jobs <= 200 ? Math.floor(props.jobs) : 40;
  const seed = typeof props.seed === "number" ? props.seed : 5;
  return { servers, rho, n, seed, choices: [] };
}

export const jobsOf = (s: State): Job[] => makeJobs(s.seed, s.n, s.servers, s.rho);

/** The cluster after the reader's choices so far. */
export function replay(s: State, jobs: Job[]): Cluster {
  const c = new Cluster(s.servers);
  s.choices.forEach((server, k) => c.place(jobs[k], server));
  return c;
}

const f2 = (v: number) => num(v, 2);
const pct = (v: number) => `${((Math.min(v, SCALE) / SCALE) * 100).toFixed(2)}%`;

export function lanesHtml(s: State, jobs: Job[], interactive: boolean): string {
  const c = replay(s, jobs);
  const k = s.choices.length;
  const job = jobs[k];
  const done = !job;
  const t = done ? jobs[jobs.length - 1].arrival : job.arrival;
  const work = c.work(t);
  const counts = c.count(t);
  const lanes = c.lanes.map((lane, i) => {
    const segs = lane
      .filter((p) => p.finish > t + 1e-12)
      .map((p) => {
        const a = Math.max(p.start, t) - t;
        const b = p.finish - t;
        const running = p.start <= t + 1e-12;
        return `<span class="qd-seg${running ? " qd-run" : ""}" style="left:${pct(a)};width:${pct(b - a)}"></span>`;
      })
      .join("");
    const over = work[i] > SCALE ? `<span class="qd-over" aria-hidden="true">+${f2(work[i] - SCALE)}</span>` : "";
    const ghost = done ? "" : `<span class="qd-ghost" style="left:${pct(work[i])};width:${pct(Math.max(Math.min(job.size, SCALE - work[i]), 0))}"></span>`;
    const resp = done ? "" : `; response would be ${f2(work[i] + job.size)}`;
    const label = `Server ${i + 1}: ${counts[i]} ${counts[i] === 1 ? "job" : "jobs"}, ${f2(work[i])} of work ahead${resp}`;
    const off = interactive && !done ? "" : " disabled";
    return `<button type="button" class="qd-lane" data-server="${i}" aria-label="${esc(label)}"${off}><span class="qd-name">${i + 1}</span><span class="qd-track">${segs}${ghost}${over}</span><span class="qd-left">${counts[i]} · ${f2(work[i])}</span></button>`;
  });
  return lanes.join("");
}

export function statusHtml(s: State, jobs: Job[]): string {
  const k = s.choices.length;
  if (k >= jobs.length) {
    const you = score(jobs, replay(s, jobs).placed);
    return `All ${jobs.length} jobs placed. Mean response <strong>${f2(you.mean)}</strong>; ${you.besideIdle} waited while a server sat idle.`;
  }
  const job = jobs[k];
  return `Job <strong>${k + 1}</strong> of ${jobs.length} arrives at t = ${f2(job.arrival)} needing <strong>${f2(job.size)}</strong>. Choose its server.`;
}

/** The arriving job, drawn on the same scale as the lanes. */
export function nextHtml(jobs: Job[], k: number): string {
  const job = jobs[k];
  if (!job) return `<span class="qd-name"></span><span class="qd-track qd-next-track"></span><span class="qd-left"></span>`;
  return `<span class="qd-name">new</span><span class="qd-track qd-next-track"><span class="qd-seg qd-new" style="left:0;width:${pct(job.size)}"></span></span><span class="qd-left">${f2(job.size)}</span>`;
}

export function tableHtml(s: State, jobs: Job[]): string {
  const k = s.choices.length;
  const mine = replay(s, jobs).placed;
  const row = (name: string, placed: typeof mine, own: boolean) => {
    const sofar = score(jobs, placed, k);
    const all = score(jobs, placed, jobs.length);
    const whole = !own || k === jobs.length;
    return `<tr${own ? ' class="qd-you"' : ""}><th scope="row">${esc(name)}</th><td>${k ? f2(sofar.mean) : "–"}</td><td>${k ? sofar.besideIdle : "–"}</td><td>${whole ? f2(all.mean) : "–"}</td></tr>`;
  };
  const rows = [row("Your choices", mine, true)];
  for (const p of Object.keys(POLICIES) as Policy[]) {
    const name = p === "lwl" ? `${POLICIES[p]} (= one shared queue)` : POLICIES[p];
    rows.push(row(name, runPolicy(p, jobs, s.servers, s.seed), false));
  }
  const head = `<tr><th scope="col">Dispatch</th><th scope="col">Mean response, first ${k}</th><th scope="col">Waited beside an idle server</th><th scope="col">Mean response, all ${jobs.length}</th></tr>`;
  return `<table class="qd-table"><thead>${head}</thead><tbody>${rows.join("")}</tbody></table>`;
}

export function render(props: Props): string {
  const s = stateFrom(props);
  const jobs = jobsOf(s);
  const ticks = Array.from({ length: SCALE / 2 + 1 }, (_, i) => `<span style="left:${pct(2 * i)}">${2 * i}</span>`).join("");
  return `<figure class="qd" data-state="${esc(JSON.stringify(s))}">
<p class="qd-status" data-part="status" aria-live="polite">${statusHtml(s, jobs)}</p>
<div class="qd-next" data-part="next" aria-hidden="true">${nextHtml(jobs, 0)}</div>
<div class="qd-lanes" data-part="lanes" role="group" aria-label="Servers: send the job to one">${lanesHtml(s, jobs, false)}</div>
<div class="qd-axis" aria-hidden="true"><span class="qd-name"></span><span class="qd-track">${ticks}</span><span class="qd-left"></span></div>
<p class="qd-axis-title">Work queued at each server when the job arrives, in mean service times; the server's job count and total work at the right. A dashed block on the hovered or focused server shows where the new job would go.</p>
<div data-part="table">${tableHtml(s, jobs)}</div>
<div class="qd-foot"><button type="button" name="restart" disabled>Start over</button><button type="button" name="fresh" disabled>New jobs</button></div>
${props.caption ? `<figcaption>${esc(props.caption)}</figcaption>` : ""}
</figure>`;
}
