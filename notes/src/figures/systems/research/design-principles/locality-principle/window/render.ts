// A still: ten references and the window at three times.

import { workingSet } from "./model.ts";

export const REFS = "abacbadede";
export const T = 4;
export const SHOWN = [6, 8, 10];

export function render(): string {
  const cells = (row: (i: number) => string) => [...REFS].map((_, i) => row(i)).join("");
  const head = `<tr><th scope="row">time</th>${cells((i) => `<td>${i + 1}</td>`)}<td></td></tr><tr class="lw-refs"><th scope="row">page</th>${cells((i) => `<td>${REFS[i]}</td>`)}<td></td></tr>`;
  const rows = SHOWN.map((t) => {
    const set = workingSet(REFS, t, T);
    return `<tr><th scope="row">t = ${t}</th>${cells((i) => (i < t && i >= t - T ? `<td class="lw-in">${REFS[i]}</td>` : "<td></td>"))}<td class="lw-set">${set.join(" ")}<b>${set.length}</b></td></tr>`;
  });
  return `<table>${head}${rows.join("")}</table>`;
}
