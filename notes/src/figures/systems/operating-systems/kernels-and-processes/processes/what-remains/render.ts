// What /proc says about one process while it runs and after it has exited:
// the kernel's record of it, and the things the record points to.

import DATA from "./data.json" with { type: "json" };

const STATE: Record<string, string> = { S: "sleeping", Z: "zombie" };
const { alive, exited } = DATA;

const row = (name: string, a: string | number, b: string | number, cls = ""): string =>
  `<tr${cls}><th scope="row">${name}</th><td>${a}</td><td>${b}</td></tr>`;
const arrow = `<svg class="wr-arrow" viewBox="0 0 16 10" width="16" height="10" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M1 5H14M10 1.5L14 5L10 8.5"/></svg>`;
const lead = (v: string): string => `${arrow}${v}`;
const none = `<span class="wr-none">nothing</span>`;
const group = (words: string): string => `<tr class="wr-group"><th colspan="3" scope="rowgroup">${words}</th></tr>`;

export function render(): string {
  return `<table>
<thead><tr><td></td><th scope="col">Alive</th><th scope="col">Exited</th></tr></thead>
<tbody class="wr-record">${group("The kernel's record")}
${row("number", alive.pid, exited.pid)}
${row("parent", alive.ppid, exited.ppid)}
${row("name", alive.name, exited.name)}
${row("state", STATE[alive.state], STATE[exited.state])}
${row("exit status", "not yet", `${exited.exit}, success`)}
</tbody>
<tbody class="wr-things">${group("What the record points to")}
${row("memory", lead(`${alive.maps} regions, ${(alive.rssKb / 1024).toFixed(1)}\u00a0MB`), none)}
${row("program", lead(alive.exe), none)}
${row("open files", lead(String(alive.files)), none)}
${row("directory", lead(alive.cwd), none)}
</tbody>
</table>`;
}
