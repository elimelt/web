// The four permissions, and which of them two caches may hold at once.

import type { State } from "../lanes/model.ts";

export const ORDER: State[] = ["I", "S", "E", "M"];
export const NAME: Record<State, string> = { I: "Invalid", S: "Shared", E: "Exclusive", M: "Modified" };
const MEANS: Record<State, string> = {
  I: "no copy, no permission",
  S: "may read; others may have copies",
  E: "the only copy, not changed yet; may write",
  M: "the only copy, changed; may write",
};

/** One writer, or any number of readers. */
export const allowed = (a: State, b: State): boolean => {
  const alone = (s: State) => s === "E" || s === "M";
  return !(alone(a) && b !== "I") && !(alone(b) && a !== "I");
};

const band = (s: State): string => `<span class="pr-band pr-${s}"></span>`;

export function render(): string {
  const rows = ORDER.map((s) => `<tr><th scope="row">${s}</th><td>${band(s)}</td><td><b>${NAME[s]}</b>: ${MEANS[s]}</td></tr>`).join("");
  const head = ORDER.map((s) => `<th scope="col">${s}</th>`).join("");
  const grid = ORDER.map(
    (a) => `<tr><th scope="row">${a}</th>${ORDER.map((b) => (allowed(a, b) ? `<td class="pr-yes" aria-label="allowed">${band(a)}${band(b)}</td>` : `<td class="pr-no" aria-label="never"></td>`)).join("")}</tr>`,
  ).join("");
  return `<table class="pr-names"><tbody>${rows}</tbody></table>
<table class="pr-grid"><caption>Core 0 down, core 1 across</caption><thead><tr><td></td>${head}</tr></thead><tbody>${grid}</tbody></table>`;
}
