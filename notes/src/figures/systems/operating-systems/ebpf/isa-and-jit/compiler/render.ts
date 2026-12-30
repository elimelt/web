// Markup for the compiler: the program on the left, its bytes on the right,
// one row to a line.

import { esc } from "#lib/format.ts";
import { hex, type X86 } from "../disasm.ts";
import { MOST, START, run, type Result } from "./model.ts";

export const bytesHtml = (x: X86): string => x.bytes.map(([role, b]) => `<i class="bc-${role}">${hex(b)}</i>`).join(" ");

export function rowsHtml(r: Result): string {
  return r.rows
    .map((row) => {
      if (row.error) return `<li class="bc-error">${esc(row.error)}</li>`;
      if (!row.x86.length) return `<li class="bc-none"></li>`;
      return `<li><span class="bc-bytes">${row.x86.map(bytesHtml).join(" ")}</span><span class="bc-text">${row.x86.map((x) => esc(x.text.replace(" PTR", ""))).join("; ")}</span></li>`;
    })
    .join("");
}

export const footHtml = (r: Result, lines: number): string =>
  lines > MOST ? `Only the first ${MOST} lines are compiled.` : `${r.instructions} instruction${r.instructions === 1 ? "" : "s"}: ${r.instructions * 8} bytes of BPF, ${r.bytes} of x86-64.`;

export function render(): string {
  const r = run(START), rows = START.split("\n").length;
  return `<div class="bc-pair">
<textarea name="program" rows="${rows}" cols="24" wrap="off" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="A BPF program, one instruction to a line" disabled>${esc(START)}</textarea>
<ol class="bc-out" data-part="out" aria-label="Its x86-64 code, line by line">${rowsHtml(r)}</ol>
</div>
<p class="bc-foot"><span><i class="bc-op">what to do</i> <i class="bc-reg">to which registers</i> <i class="bc-num">a number</i></span> <span data-part="foot" aria-live="polite">${footHtml(r, rows)}</span></p>`;
}
