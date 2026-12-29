import { count } from "#lib/format.ts";
import { ABI, CHOICES, LINES, type Jam, s32 } from "../machine/model.ts";
import { ASM, runSum } from "../machine/sum.ts";
import { LIMIT_SHOWN, type Run } from "../machine/types.ts";
import { num, schematic, setting } from "./schematic.ts";
import { whereItBites, overruled, registers } from "./view.ts";

export const START: Jam = { line: "WBSel", at: "ALU" };

const big = (v: number) => count(v).replace("-", "−");

export function result(r: Run): string {
  const jam = r.jam ? `<code>${r.jam.line}</code> jammed at <b>${setting(r.jam.line, r.jam.at)}</b>: ` : "Nothing jammed: ";
  const a0 = s32(r.last[10]);
  if (r.end === "returns") return `${jam}<code>sum</code> returns <b class="${a0 === 7 ? "" : "bad"}">${big(a0)}</b>${a0 === 7 ? "." : ", not 7."}`;
  const after = r.n === 1 ? "one instruction" : `${r.n} instructions`;
  if (r.end === "endless") return `${jam}<b class="bad">still running</b> after 2,000 instructions.`;
  if (r.end === "misaligned") return `${jam}<b class="bad">stops</b> after ${after}. Memory is asked for a word at ${num(r.at)}, which is not a multiple of 4.`;
  return `${jam}<b class="bad">lost</b> after ${after}, at address ${num(r.at)}, where there is no program.`;
}

export function stepLine(r: Run, k: number): string {
  const c = r.cycles[k];
  const asm = `Step ${k + 1}: <code>${ASM[c.pc] ?? "an instruction after sum"}</code>. `;
  if (!r.jam) return asm;
  const { line, at } = r.jam;
  const want = c.want[line];
  if (want === "X") return `${asm}The decoder leaves <code>${line}</code> open.`;
  if (overruled(c, r.jam)) return `${asm}The decoder asks for ${setting(line, want)} and gets ${setting(line, at)}.`;
  return `${asm}The decoder asks for ${setting(line, want)} too.`;
}

/** The slider lies over the cells that are steps, and not over the empty ones. */
export const span = (r: Run): string => `${(100 * r.cycles.length) / LIMIT_SHOWN}%`;

export function cells(r: Run, k: number): string {
  return Array.from({ length: LIMIT_SHOWN }, (_, i) => {
    const c = r.cycles[i];
    if (!c) return `<i class="none"></i>`;
    const op = (ASM[c.pc] ?? "").split(" ")[0];
    return `<i class="${overruled(c, r.jam) ? "bad" : ""}${i === k ? " now" : ""}"><span>${op}</span></i>`;
  }).join("");
}

export function board(r: Run, k: number, live: boolean): string {
  const c = r.cycles[k];
  return LINES.map((line) => {
    const buttons = CHOICES[line]
      .map((v) => {
        const held = r.jam?.line === line && r.jam.at === v;
        const asked = c.want[line] === v;
        return `<button type="button" data-line="${line}" data-at="${v}" aria-pressed="${held}" class="${asked ? "asked" : ""}"${asked ? ` title="The decoder asks for this"` : ""}${live ? "" : " disabled"}>${setting(line, v)}</button>`;
      })
      .join("");
    return `<div role="group" aria-label="${line}"><b>${line}</b><span>${buttons}</span></div>`;
  }).join("");
}

export function regs(r: Run, k: number): string {
  return registers(r, k)
    .map((x) => `<span class="${x.bad ? "bad" : ""}"><b>${ABI[x.i]}</b> ${num(x.value)}</span>`)
    .join("");
}

export function render(): string {
  const r = runSum(START);
  const k = whereItBites(r, 0);
  return `<p class="jd-result" data-part="result" aria-live="polite">${result(r)}</p>
<div class="jd-run"><button type="button" name="prev" aria-label="Previous step" disabled>‹</button><div class="jd-strip"><div data-part="cells" aria-hidden="true">${cells(r, k)}</div><input type="range" name="step" min="1" max="${r.cycles.length}" value="${k + 1}" aria-label="Step of the run" style="width: ${span(r)}" disabled></div><button type="button" name="next" aria-label="Next step" disabled>›</button></div>
<p class="jd-step" data-part="line">${stepLine(r, k)}</p>
<div class="jd-body"><div class="jd-board" data-part="board">${board(r, k, false)}</div>
<p class="jd-key"><i class="asked"></i> asked for by the decoder at this step <i class="held"></i> jammed. Press a setting to jam its line there, press it again to free it.</p>
<div class="jd-machine" data-part="machine">${schematic(r.cycles[k], r.jam, k)}</div>
<div class="jd-regs"><b>Registers after this step</b><div data-part="regs">${regs(r, k)}</div><p>Red differs from the healthy machine at the same step.</p></div></div>`;
}
