// Markup of the lanes: one row per job, one cell per second. A cell is dark
// while the job runs and pale while it waits; a pale cell can be pressed.

import { SETS, finish, mean, present, responses, run, type Policy, type SetName, type Slots } from "./model.ts";

export const jobsOf = (set: SetName) => [...SETS[set]];
export const meanOf = (set: SetName, slots: Slots): number => mean(responses(jobsOf(set), slots));

/** The rank as ranks.py writes it. */
const CODE: Record<Policy, string> = {
  FIFO: "-age",
  SJF: "(-age, size)",
  RR: "0",
  FB: "age",
  MLFQ: "level(age)",
  SRPT: "size - age",
  guessed: "guess - age",
  bounce: "min(|guess - age|, guess)",
};
const NAME: Partial<Record<Policy, string>> = { RR: "Round robin", guessed: "SRPT, guessed", bounce: "Bounce" };
export const LISTS = { main: ["FIFO", "SJF", "RR", "FB", "MLFQ", "SRPT"], guess: ["SRPT", "guessed", "bounce"] } satisfies Record<string, Policy[]>;
export type ListName = keyof typeof LISTS;

const code = (p: Policy): string => CODE[p].replace(/size|guess/g, (w) => `<b class="ln-${w}">${w}</b>`);
const secs = (n: number): string => n.toFixed(1);

export function lanes(set: SetName, slots: Slots, guesses: boolean): string {
  const jobs = jobsOf(set);
  const done = finish(jobs, slots);
  let first = true;
  const rows = jobs.map((job, j) => {
    const name = "ABCDE"[j];
    const cells = slots
      .map((who, t) => {
        if (t < job.arrived || t >= done[j]) return "<i></i>";
        if (who === j) return `<i class="ln-run${slots[t - 1] === j ? "" : " ln-from"}${slots[t + 1] === j ? "" : " ln-to"}"></i>`;
        const tab = first ? 0 : -1;
        first = false;
        return `<button type="button" class="ln-wait" data-j="${j}" data-t="${t}" tabindex="${tab}" aria-label="Run ${name} from second ${t}"></button>`;
      })
      .join("");
    const size = guesses ? `${job.size} s <small class="ln-guess">guess ${job.guess}</small>` : `${job.size} s`;
    return `<div class="ln-row"><span class="ln-job"><b>${name}</b> ${size}</span><span class="ln-cells" style="--n:${slots.length}">${cells}</span><span class="ln-took">${done[j] - job.arrived} s</span></div>`;
  });
  return rows.join("");
}

/** How many jobs are there each second, over the fewest that any schedule could have. */
export function crowd(set: SetName, slots: Slots): string {
  const jobs = jobsOf(set);
  const now = present(jobs, slots);
  const floor = present(jobs, run(jobs, "SRPT"));
  const top = jobs.length;
  // Cells of 20 by 10.
  const steps = (xs: number[]): string => xs.map((n, t) => `${t ? "L" : "M"}${t * 20} ${(top - n) * 10}H${(t + 1) * 20}`).join("");
  return `<svg viewBox="0 0 ${slots.length * 20} ${top * 10}" role="img" aria-label="Jobs present each second: ${now.join(", ")}. The fewest possible: ${floor.join(", ")}."><path class="ln-now" d="${steps(now)}V${top * 10}H0Z"/><path class="ln-floor" d="${steps(floor)}"/></svg>`;
}

export function axis(n: number): string {
  const marks = Array.from({ length: Math.floor(n / 4) + 1 }, (_, k) => k * 4).filter((t) => t < n - 2);
  return `${marks.map((t) => `<span style="left:${((t / n) * 100).toFixed(2)}%">${t}</span>`).join("")}<span style="left:100%">${n} s</span>`;
}

export function total(set: SetName, slots: Slots, by: string): string {
  const m = meanOf(set, slots);
  const best = meanOf(set, run(jobsOf(set), "SRPT"));
  return `<span>${by} a job takes</span> <strong>${secs(m)} s</strong> <span>on average${m <= best + 1e-9 ? ", the least possible" : ""}</span>`;
}

export const byline = (p: Policy | null): string => `${p ? (NAME[p] ?? p) : "By hand"}:`;

export function list(name: ListName, set: SetName, picked: Policy | null, seen: (p: Policy) => boolean): string {
  return LISTS[name]
    .map((p) => {
      const m = seen(p) ? secs(meanOf(set, run(jobsOf(set), p))) + " s" : "";
      return `<button type="button" class="ln-pick" data-policy="${p}" aria-pressed="${p === picked}"><span class="ln-name">${NAME[p] ?? p}</span><code>${code(p)}</code><span class="ln-mean">${m || '<span aria-label="not run yet">·</span>'}</span></button>`;
    })
    .join("");
}

export interface Opening {
  set: SetName;
  list?: ListName;
  policy: Policy;
}

export function render({ set, list: name, policy }: Opening): string {
  const slots = run(jobsOf(set), policy);
  const guesses = name === "guess";
  const body = `<div class="ln-main">
<p class="ln-total" data-part="total" aria-live="polite">${total(set, slots, name ? byline(policy) : "In this order")}</p>
<div data-part="lanes">${lanes(set, slots, guesses)}</div>
<div class="ln-row ln-foot"><span class="ln-job"></span><span class="ln-axis" data-part="axis">${axis(slots.length)}</span><span class="ln-took"></span></div>
${name ? `<div class="ln-row ln-crowd"><span class="ln-job">jobs here</span><span data-part="crowd">${crowd(set, slots)}</span><span class="ln-took"></span></div><p class="ln-key"><i></i> the fewest any schedule can have</p>` : ""}
${name === "main" ? `<label class="ln-equal"><input type="checkbox" name="equal" disabled> make every job 3 s long</label>` : `<button type="button" class="ln-reset" data-part="reset" hidden>Start over</button>`}
</div>`;
  if (!name) return body;
  return `<div class="ln-list" data-part="list" role="group" aria-label="Rank: the job with the lowest runs next"><p>rank, lowest runs</p>${list(name, set, policy, () => true)}</div>${body}`;
}
