import { readFileSync } from "node:fs";
import { esc } from "#lib/format.ts";
import { parse, type Loop } from "./model.ts";

export const compiled = JSON.parse(readFileSync("content/systems/performance/microbenchmarks/branch-experiments/compiled.json", "utf8"));

const LINE = 26;
const GUTTER = 26;

/** What an instruction is for. The last three are the same in every loop here. */
const SAYS: [RegExp, string][] = [
  [/^mov(sd)? \w+, \[/, "load the element"],
  [/^(cmp \w+, rdx|comisd)/, "compare with threshold"],
  [/^lea/, "add, in a spare register"],
  [/^cmovb/, "if below, keep that sum"],
  [/^jbe/, "if not below, skip"],
  [/^addsd/, "add it"],
  [/^add rdi/, "next element"],
];
export const says = (code: string): string => SAYS.find(([re]) => re.test(code))?.[1] ?? "";

function arrows(l: Loop): string {
  const y = (row: number): number => row * LINE + LINE / 2;
  const h = l.rows.length * LINE;
  const paths = l.jumps.map((j) => {
    const skip = j.to > j.from;
    const x = skip ? 8 : 14;
    const [a, b] = [y(j.from), y(j.to)];
    return `<path class="${skip ? "tt-skip" : "tt-back"}" fill="none" d="M${GUTTER - 4} ${a}H${x}V${b}H${GUTTER - 5}M${GUTTER - 9} ${b - 4}L${GUTTER - 5} ${b}L${GUTTER - 9} ${b + 4}"/>`;
  });
  return `<svg viewBox="0 0 ${GUTTER} ${h}" width="${GUTTER}" height="${h}" aria-hidden="true">${paths.join("")}</svg>`;
}

function column(type: string): string {
  const l = parse(compiled["sum_if gcc -O2"][type]);
  const rows = l.rows
    .map((r, i) => {
      const skip = l.jumps.some((j) => j.from === i && j.to > j.from);
      const back = l.jumps.some((j) => j.from === i && j.to < j.from);
      const code = r.code.replace(/ \.L\d+$/, "");
      return `<li${skip ? ' class="tt-guess"' : ""}><code>${esc(code)}</code><span>${skip || !back ? says(r.code) : "repeat"}</span></li>`;
    })
    .join("");
  return `<div><h4><code>${type}</code></h4><div class="tt-code">${arrows(l)}<ol>${rows}</ol></div></div>`;
}

export const render = (): string => column("uint64_t") + column("double");
