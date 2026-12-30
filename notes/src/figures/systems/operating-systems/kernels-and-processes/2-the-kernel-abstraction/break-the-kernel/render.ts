// Markup for the breakable kernel: its source with five parts that come out,
// and five hostile programs with what the recorded kernel printed.

import { esc } from "#lib/format.ts";
import { ALL, NAMES, PROGRAMS, bit, has, outcome, program, runs, sections, why, type Defence, type State } from "./model.ts";

export const START: State = { mask: ALL & ~bit("STACK"), program: 1 };

const ticks = (s: string): string => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>");

/** One line of assembly; the comment sits apart so a phone can wrap it. */
function line(s: string): string {
  const at = s.indexOf("#");
  const code = (at < 0 ? s : s.slice(0, at)).trimEnd();
  const note = at < 0 ? "" : `<span class="kb-note">${esc(s.slice(at))}</span>`;
  const flush = /^\S/.test(code);
  return `<span class="kb-line${flush ? " kb-flush" : ""}">${esc(code.trim())}${note}</span>`;
}
const lines = (all: string[]): string => all.map(line).join("");

function source(kernel: string, mask: number): string {
  const named = new Set<Defence>();
  return sections(kernel)
    .map(({ title, blocks }) => {
      const body = blocks
        .map((b) => {
          const d = b.defence;
          if (!d) return `<div class="kb-plain">${lines(b.lines)}</div>`;
          const first = !named.has(d);
          named.add(d);
          const box = first
            ? `<span class="kb-name"><input type="checkbox" id="kb-${d}" name="${d}" aria-label="${esc(NAMES[d])}"${has(mask, d) ? " checked" : ""} disabled> ${esc(NAMES[d])}</span>`
            : "";
          const instead = b.instead.length ? `<span class="kb-instead">${lines(b.instead)}</span>` : "";
          return `<label class="kb-part${has(mask, d) ? "" : " kb-out"}" data-defence="${d}" for="kb-${d}">${box}<span class="kb-lines">${lines(b.lines)}</span>${instead}</label>`;
        })
        .join("");
      return `<p class="kb-title">${esc(title)}</p>${body}`;
    })
    .join("");
}

export function countText(all: string[]): string {
  const n = all.slice(1).filter((s) => outcome(s).won).length;
  return n ? `${n} of 5 programs break${n === 1 ? "s" : ""} in` : "All five programs are stopped";
}

export function detailHtml(row: string[], state: State): string {
  return `<p class="kb-prints">The kernel prints <code>${esc(row[state.program])}</code></p><p class="kb-why">${ticks(why(state.program, state.mask))}</p>`;
}

export function render(kernel: string, tsv: string): string {
  const all = runs(tsv);
  const row = all[START.mask];
  const programs = PROGRAMS.map((name, i) => {
    const o = outcome(row[i + 1]);
    return `<label class="kb-row${o.won ? " kb-won" : ""}" data-program="${i + 1}"><input type="radio" name="program" value="${i + 1}"${i + 1 === START.program ? " checked" : ""} disabled><span>${esc(name)}</span><b data-got>${esc(o.got)}</b></label>`;
  }).join("");
  const codes = PROGRAMS.map((_, i) => `<div class="kb-code" data-code="${i + 1}"${i + 1 === START.program ? "" : " hidden"}>${lines(program(kernel, i + 1))}</div>`).join("");
  return `<div class="kb-cols">
<div class="kb-source" role="group" aria-label="The kernel. Untick a part to take it out.">${source(kernel, START.mask)}</div>
<div class="kb-side">
<div class="kb-programs" role="radiogroup" aria-label="Hostile programs"><p class="kb-title" data-part="count" aria-live="polite">${countText(row)}</p>${programs}</div>
<div class="kb-detail">${codes}<div data-part="detail">${detailHtml(row, START)}</div></div>
</div>
</div>
<p class="kb-foot">A small teaching kernel, not Linux. In its code, <code>mov a, b</code> copies a into b. Every outcome replays a recorded boot in QEMU.</p>
<script type="application/json" data-runs>${JSON.stringify(all).replace(/</g, "\\u003c")}</script>`;
}
