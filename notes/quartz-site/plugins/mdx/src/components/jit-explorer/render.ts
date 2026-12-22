// Markup for the JIT explorer. Each row is one span of the kernel's line
// info: a C source line, the BPF instructions compiled from it after the
// verifier's rewrites, and the x86-64 instructions the JIT emitted for them.
// Above the listing, the JIT's register assignment: one key per BPF register
// with the x86-64 register that holds it and how often the program names it.
// Pointing at a register in either column, or pressing its key, marks it and
// its partner throughout the listing.

import { esc } from "../../shared/format";
import { PROGRAMS, type Program } from "./data";
import { BPF_REGS, ROLE, X86_OF, bpfTokens, isEpilogue, isPrologue, regUses, x86Tokens, type Reg, type Token } from "./model";

export interface Props {
  program?: string;
  caption?: string;
}

export interface State {
  program: number;
  reg: Reg | null;
}

export function stateFrom(props: Props): State {
  const i = PROGRAMS.findIndex((p) => p.name === props.program);
  return { program: i >= 0 ? i : 0, reg: "r1" };
}

const tokens = (ts: Token[], reg: Reg | null): string =>
  ts.map((t) => (t.reg ? `<span class="jex-reg${t.reg === reg ? " jex-on" : ""}" data-reg="${t.reg}">${esc(t.text)}</span>` : esc(t.text))).join("");

function srcLine(p: Program, line: number | null): string {
  if (!line) return `<span class="jex-noline">no source line</span>`;
  const text = p.source[line - p.first_line] ?? "";
  return `<span class="jex-ln">${line}</span><code>${esc(text.replace(/\t/g, "  ").trim())}</code>`;
}

export function tableHtml(s: State): string {
  const p = PROGRAMS[s.program];
  let prologue = true;
  const rows = p.groups.map((g) => {
    const bpf = g.bpf.map(([i, t]) => `<div class="jex-insn"><span class="jex-idx">${i}</span><code>${tokens(bpfTokens(t), s.reg)}</code></div>`).join("");
    const x86 = g.x86.map(([off, bytes, asm]) => {
      const pro = prologue && isPrologue(asm);
      if (!pro) prologue = false;
      const cls = pro ? " jex-pro" : isEpilogue(asm) ? " jex-epi" : "";
      return `<div class="jex-insn${cls}" title="${esc(bytes)}"><span class="jex-idx">${off}</span><code>${tokens(x86Tokens(asm), s.reg)}</code></div>`;
    }).join("");
    return `<div class="jex-row"><div class="jex-src" data-label="C">${srcLine(p, g.line)}</div><div class="jex-bpf" data-label="BPF">${bpf}</div><div class="jex-x86" data-label="x86-64">${x86}</div></div>`;
  });
  return `<div class="jex-table"><div class="jex-head"><div>C source line</div><div>BPF, after the verifier</div><div>x86-64, offset in bytes</div></div>${rows.join("")}</div>`;
}

export function usesOf(program: number): Record<Reg, number> {
  return regUses(PROGRAMS[program].groups.flatMap((g) => g.bpf.map(([, t]) => t)));
}

/** The register map: a key per BPF register, its x86-64 register and its uses in the program. */
export function mapHtml(s: State): string {
  const uses = usesOf(s.program);
  return BPF_REGS.map((r) => {
    const n = uses[r];
    return `<button type="button" class="jex-key${n ? "" : " jex-unused"}" data-reg="${r}" aria-pressed="${r === s.reg}" title="${esc(`${r}: ${ROLE[r]}`)}" disabled><span class="jex-kb">${r}</span><span class="jex-kx">${X86_OF[r]}</span><span class="jex-kn">${n ? `×${n}` : "unused"}</span></button>`;
  }).join("");
}

export function summaryHtml(s: State): string {
  const p = PROGRAMS[s.program];
  const reg = s.reg ? ` ${s.reg} is ${X86_OF[s.reg]}: ${ROLE[s.reg]}.` : "";
  return esc(`${p.n_bpf} BPF instructions became ${p.n_x86} x86-64 instructions, ${p.jited_bytes} bytes.${reg}`);
}

export function render(props: Props): string {
  const s = stateFrom(props);
  const caption = props.caption ?? "Translated BPF and JIT output of three programs loaded on Linux 6.18 (x86-64), grouped by the kernel's line info. Prologue instructions are shaded; map addresses and call targets are masked.";
  const progs = PROGRAMS.map((p, i) => `<button type="button" class="jex-prog" data-program="${i}" aria-pressed="${i === s.program}" disabled>${esc(p.name)}</button>`).join("");
  return `<figure class="jex" data-state="${esc(JSON.stringify(s))}">
<div class="jex-progs" role="group" aria-label="Program">${progs}</div>
<div class="jex-map" role="group" aria-label="BPF register, the x86-64 register the JIT assigns to it, and its uses in this program" data-part="map">${mapHtml(s)}</div>
<p class="jex-summary" data-part="summary">${summaryHtml(s)}</p>
<div data-part="table">${tableHtml(s)}</div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}
