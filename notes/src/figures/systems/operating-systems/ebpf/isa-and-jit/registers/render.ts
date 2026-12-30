// Markup for the grid: a table of sizes, and the code of the chosen pair.

import { esc } from "#lib/format.ts";
import { hex } from "../disasm.ts";
import { OPS, X86_NAME, above, op, size, steps, type Part } from "./model.ts";

export interface State {
  id: string;
  d: number;
  s: number;
}
export const START: State = { id: "/=", d: 1, s: 2 };

const R = X86_NAME.map((_, i) => i);
export const cellLabel = (id: string, d: number, s: number): string => `${op(id).text(d, s)}: ${size(id, d, s)} bytes`;

export function tableHtml({ id, d, s }: State): string {
  const head = R.map((r) => `<th scope="col"><b>r${r}</b><small>${X86_NAME[r]}</small></th>`).join("");
  const rows = R.map((y) => {
    const tds = R.map((x) => {
      const n = size(id, y, x), here = y === d && x === s;
      return `<td><button type="button" data-d="${y}" data-s="${x}" tabindex="${here ? 0 : -1}" aria-pressed="${here}" aria-label="${esc(cellLabel(id, y, x))}"><i style="opacity:${(above(id, y, x) * 0.75).toFixed(3)}"></i><span>${n}</span></button></td>`;
    }).join("");
    return `<tr><th scope="row"><b>r${y}</b><small>${X86_NAME[y]}</small></th>${tds}</tr>`;
  }).join("");
  return `<table><thead><tr><th class="rg-corner"></th>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

const WHY: Record<Part, string> = { check: "is the divisor zero?", reg: "moving registers", op: "the operation" };

export function codeHtml({ id, d, s }: State): string {
  const list = steps(id, d, s);
  const rows = list
    .map((x, i) => {
      const first = i === 0 || list[i - 1].part !== x.part;
      return `<li class="rg-${x.part}"><code>${esc(x.text)}</code><span>${first ? WHY[x.part] : ""}</span><small>${x.bytes.map(([, b]) => hex(b)).join(" ")}</small></li>`;
    })
    .join("");
  return `<p class="rg-title"><code>${esc(op(id).text(d, s))}</code> ${size(id, d, s)} bytes</p><ol>${rows}</ol>`;
}

export function render(): string {
  const ops = OPS.map((o) => `<label><input type="radio" name="op" value="${esc(o.id)}"${o.id === START.id ? " checked" : ""} disabled><span>${esc(o.label)}</span></label>`).join("");
  return `<div class="rg-ops" role="radiogroup" aria-label="Operation">${ops}</div>
<div class="rg-pair"><div><p class="rg-axis">Bytes. Across: source. Down: destination. Shaded: above the cheapest.</p><div data-part="table">${tableHtml(START)}</div></div>
<div class="rg-code" data-part="code" aria-live="polite">${codeHtml(START)}</div></div>`;
}
