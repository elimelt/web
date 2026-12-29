import { N, closest } from "./model.ts";

const names = (l: number[]) => l.map((i) => `S${i + 1}`).join(", ").replace(/, ([^,]*)$/, " and $1");

export function rowsHtml(first: number[], second: number[]): string {
  const { a, b, need, shared } = closest(first, second);
  const row = (which: "a" | "b", set: number[], chosen: number[], n: number) =>
    `<div class="mj-row"><b>Group ${which.toUpperCase()}<small>${n} of ${set.length}</small></b>${Array.from({ length: N }, (_, i) => {
      const inside = set.includes(i);
      const cls = `mj-${chosen.includes(i) ? which : inside ? "in" : "out"}${shared.includes(i) && chosen.includes(i) ? " mj-both" : ""}`;
      return `<button type="button" role="switch" aria-checked="${inside}" data-group="${which}" data-server="${i}" class="${cls}" aria-label="S${i + 1} in group ${which.toUpperCase()}${chosen.includes(i) ? ", in the majority shown" : ""}" disabled>S${i + 1}</button>`;
    }).join("")}</div>`;
  return row("a", first, a, need[0]) + row("b", second, b, need[1]);
}

export function verdictHtml(first: number[], second: number[]): string {
  const { a, b, shared } = closest(first, second);
  if (shared.length) return `Any majority of one group shares a server with any majority of the other. Here it is ${names(shared)}.`;
  return `<b>${names(a)}</b> can elect one leader while <b>${names(b)}</b> elect another.`;
}

export function render(first: number[], second: number[]): string {
  return `<div data-part="rows">${rowsHtml(first, second)}</div><p data-part="verdict" aria-live="polite">${verdictHtml(first, second)}</p>`;
}
