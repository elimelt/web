// Markup for the puzzle: the periodic table to cross names out of, and under
// it the 16 registers, with a dot for every name at the height of its rank.

import { ALL, ELEMENTS, FULL, PLACES, REGISTERS, cell, estimate, registers } from "./model.ts";

/** The ten lightest elements are out from the start. */
export const START = ALL.slice(10);
const TOP = Math.max(...FULL);
/** The one name with the highest rank. Its dot is labelled until another name is pointed at. */
const LUCKY = PLACES.findIndex((p) => p.rank === TOP);

/** True if a name left a mark that is gone now that it is crossed out. */
const missed = (i: number, held: number[]): boolean => PLACES[i].rank > held[PLACES[i].register];

export function tableHtml(left: Set<number>, live: boolean): string {
  const held = registers(left);
  return ELEMENTS.map(([symbol, name], i) => {
    const { row, column } = cell(i);
    const state = left.has(i) ? "" : missed(i, held) ? " np-out np-missed" : " np-out";
    return `<span class="np-el${state}" data-i="${i}" role="checkbox" aria-checked="${left.has(i)}" aria-label="${name}"${live ? ` tabindex="${i ? -1 : 0}"` : ""} style="--row:${row};--column:${column}">${symbol}</span>`;
  }).join("") + (live ? `<button type="button" class="np-reset" data-part="reset" aria-label="Bring back all but the ten lightest">Reset</button>` : "");
}

export function registersHtml(left: Set<number>, point?: number): string {
  const held = registers(left);
  const ranks = Array.from({ length: TOP }, (_, k) => `<span class="np-level">${TOP - k}</span>`).join("");
  return `<span class="np-axis">${ranks}</span>${held
    .map((rank, r) => {
      const levels = Array.from({ length: TOP }, (_, k) => TOP - k)
        .map((level) => {
          const dots = ALL.filter((i) => PLACES[i].register === r && PLACES[i].rank === level)
            .map((i) => `<i class="${left.has(i) ? "" : "np-gone"}${i === point ? " np-point" : ""}"></i>`)
            .join("");
          const edge = level === rank ? " np-top" : level === FULL[r] && rank < FULL[r] ? " np-was" : "";
          const label = point === undefined && level === PLACES[LUCKY].rank && r === PLACES[LUCKY].register ? `<em>${ELEMENTS[LUCKY][0]}, ${ELEMENTS[LUCKY][1]}</em>` : "";
          return `<span class="np-level${level <= rank ? " np-fill" : ""}${edge}">${dots}${label}</span>`;
        })
        .join("");
      return `<span class="np-reg">${levels}<b class="${rank < FULL[r] ? "np-low" : ""}">${rank}</b></span>`;
    })
    .join("")}`;
}

export function scoreHtml(left: Set<number>): string {
  const held = registers(left);
  const dropped = held.filter((rank, r) => rank < FULL[r]).length;
  const names = `<b>${left.size}</b> name${left.size === 1 ? "" : "s"} left`;
  const said = Math.round(estimate(held));
  const says = `<b>${said}</b>`;
  if (dropped) return `${names}. ${dropped === 1 ? "One register has" : `${dropped} registers have`} dropped, and the estimate is ${said === Math.round(estimate(FULL)) ? "still" : "now"} ${says}.`;
  if (left.size === REGISTERS) return `${names}, and the estimate is still ${says}. <span class="np-done">No shorter list does it.</span>`;
  if (left.size === ELEMENTS.length) return `${names}. The registers estimate ${says}.`;
  return `${names}. No register has moved, and the estimate is still ${says}.`;
}

export const KEY = "Each dot is a name, in the register its hash picked and at the height of its rank. The top ones set their register. Hollow ones are crossed out.";

/** What happened to one name, in words. */
export function nameHtml(i: number): string {
  const { register, rank } = PLACES[i];
  const equals = ALL.filter((k) => k !== i && PLACES[k].register === register && PLACES[k].rank === rank);
  const why = rank < FULL[register] ? `Its register got ${FULL[register] === 8 ? "an" : "a"} ${FULL[register]} from another name.` : equals.length ? `So has ${equals.map((k) => ELEMENTS[k][1]).join(" and ")}, in the same register.` : "Nothing else in its register comes that high.";
  return `${ELEMENTS[i][1]} has rank ${rank}. ${why}`;
}

export function render(): string {
  const left = new Set(START);
  return `<div class="np-table" data-part="table">${tableHtml(left, false)}</div>
<p class="np-score" data-part="score" aria-live="polite">${scoreHtml(left)}</p>
<div class="np-regs" data-part="regs" role="img" aria-label="The 16 registers hold ${FULL.join(", ")}">${registersHtml(left)}</div>
<p class="np-key" data-part="key">${KEY}</p>`;
}
