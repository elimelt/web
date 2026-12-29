import { count } from "#lib/format.ts";
import { STARTS, all, best, city, cost, levels, published, type Level, type Side, type Start } from "./model.ts";

// One scale for every start and level: the most that any side could read.
const SCALE = 38408;
const width = (n: number): string => `${((100 * n) / SCALE).toFixed(2)}%`;

export const FIRST: Start = "HNL";

const away = (i: number, start: Start): string => (i === 0 ? city(start) : i === 1 ? "1 flight away" : `${i} flights away`);

function choice(l: Level, i: number, side: Side, picked: boolean, known: boolean): string {
  const mine = side === "reached";
  const n = mine ? l.reads : l.finds;
  const amount = mine || l.most === 0 ? count(n) : known ? `${count(n)}<small> of ${count(l.most)}</small>` : `at most ${count(l.most)}`;
  const bar = mine
    ? `<i class="wa-bar" style="width:${width(n)}"></i>`
    : l.most === 0
      ? ""
      : `<i class="wa-most" style="width:${width(l.most)}">${known ? `<i class="wa-bar" style="width:${((100 * n) / l.most).toFixed(2)}%"></i>` : ""}</i>`;
  return `<label class="wa-${side}${picked ? " wa-on" : ""}"><input type="radio" name="wa-${i}" value="${side}"${picked ? " checked" : ""}>
<span class="wa-who">${count(mine ? l.reached : l.unreached)} ${mine ? "reached" : "others"}</span>
<span class="wa-track">${bar}<span class="wa-n">${amount}</span></span></label>`;
}

export function rows(start: Start, sides: Side[], known: boolean[]): string {
  return levels(start)
    .map((l, i) => `<div class="wa-level" role="radiogroup" aria-label="${away(i, start)}"><span class="wa-away">${away(i, start)}</span><div class="wa-sides">${choice(l, i, "reached", sides[i] === "reached", known[i])}${choice(l, i, "unreached", sides[i] === "unreached", known[i])}</div></div>`)
    .join("");
}

export function verdict(start: Start, sides: Side[]): string {
  const ls = levels(start);
  const n = cost(ls, sides), rule = cost(ls, published(ls)), least = cost(ls, best(ls));
  if (n === least) return `<b>${count(n)}</b> entries read. No choice of sides reads fewer.`;
  return `<b>${count(n)}</b> entries read${n === rule ? " by the rule of the 2012 paper" : ""}. The best choice reads ${count(least)}.`;
}

export function render(): string {
  const ls = levels(FIRST);
  const sides = all(ls, "reached");
  return `<div class="wa-head">
  <label>From <select data-part="start" aria-label="Starting airport">${STARTS.map((s) => `<option value="${s}">${city(s)}</option>`).join("")}</select></label>
  <p data-part="verdict" aria-live="polite">${verdict(FIRST, sides)}</p>
</div>
<div data-part="rows">${rows(FIRST, sides, ls.map(() => false))}</div>`;
}
