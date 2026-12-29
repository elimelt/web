import { JOBS, TURN, handOut } from "./model.ts";

const END = 4;
const at = (t: number): string => `${(t / END) * 100}%`;

function panel(by: "start" | "end", title: string, says: string): string {
  const { machines, order } = handOut(JOBS, by);
  const turn = order.indexOf(TURN);
  const rows = [0, 1, 2]
    .map((m) => {
      const jobs = (machines[m] ?? [])
        .map((i) => {
          const [s, e] = JOBS[i];
          const when = order.indexOf(i);
          // Jobs that get their machine after the one in question are only outlined.
          const kind = i === TURN ? "gm-turn" : when > turn ? "gm-later" : "gm-placed";
          return `<span class="gm-job ${kind}" style="left:${at(s)};width:${at(e - s)}">${when + 1}</span>`;
        })
        .join("");
      return `<div class="gm-row${machines[m] ? "" : " gm-unused"}"><span class="gm-name">machine ${m + 1}</span><div class="gm-track">${jobs}</div></div>`;
    })
    .join("");
  return `<div class="gm-panel"><p class="gm-title">${title}</p><div class="gm-rows">${rows}<div class="gm-now"><i style="left:${at(JOBS[TURN][0])}"></i></div></div><p>${says}</p></div>`;
}

export function render(): string {
  return `<div class="gm-panels" role="img" aria-label="The same four jobs handed out in two orders. Sorted by end they take three machines, sorted by start two.">${panel(
    "end",
    "Ends first: three machines",
    "Job 4 is blocked on machine 2 by a job that is running when it starts, and on machine 1 by job 3, which starts later.",
  )}${panel("start", "Starts first: two machines", "The same job is now third. Only jobs that start no later have been placed, and machine 1 is free again.")}</div>
<p class="gm-key">Numbers give the order in which jobs were placed.</p>`;
}
