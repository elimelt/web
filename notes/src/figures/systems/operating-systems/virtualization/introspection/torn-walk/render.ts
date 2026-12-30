// One column per step of the walk, one row per program, newest at the bottom.

import { lastSteps } from "./model.ts";

export function render(): string {
  const steps = lastSteps(7);
  const pids = [...new Set(steps.flatMap((s) => [...s.there]))].sort((a, b) => a - b);
  const head = steps.map((s) => `<th scope="col">${(s.ms / 1000).toFixed(2)} s</th>`).join("");
  const rows = pids
    .map((pid) => {
      const cells = steps
        .map((s) => {
          const there = s.there.includes(pid);
          const read = s.at === pid;
          return `<td class="${there ? "tw-there" : ""}">${read ? `<b>${pid}</b>` : ""}</td>`;
        })
        .join("");
      return `<tr><th scope="row">${pid}</th>${cells}</tr>`;
    })
    .join("");
  const at = steps.map((s) => `<td>${s.at}</td>`).join("");
  return `<table><thead><tr><th></th>${head}</tr></thead><tbody>${rows}</tbody><tfoot><tr><th scope="row">walk is at</th>${at}</tr></tfoot></table>
<p class="tw-key"><span><i class="tw-there"></i> on the list at that moment</span><span><b>80</b> read by the walk</span></p>`;
}
