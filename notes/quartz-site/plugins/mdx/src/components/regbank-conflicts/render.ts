// Markup for the register bank conflict figure: an instruction table whose
// source registers are inputs, and the operand collector's read cycles by
// bank for the chosen banks and ports, computed by model.ts. The build
// renders the default stream with the inputs disabled; the client redraws
// the derived parts as the reader edits.

import { esc } from "../../shared/format";
import { bankOf, CONFIGS, DEFAULT_STREAM, MAX_REG, schedule, type Config, type Instr } from "./model";

export interface Props {
  config?: unknown;
}

export const configKey = (c: Config) => `${c.banks}x${c.ports}`;

export function initial(props: Props = {}): Config {
  const k = String(props.config ?? "2x2");
  return CONFIGS.find((c) => configKey(c) === k) ?? CONFIGS[2];
}

const OPS = "abc";

/** The instruction table; inputs are rendered once and kept, the bank tags and cycle counts redraw. */
export function table(stream: Instr[], cfg: Config, live: boolean): string {
  const s = schedule(stream, cfg);
  const rows = stream
    .map((ins, i) => {
      const srcs = ins.src
        .map(
          (r, j) =>
            `<td><label class="rbc-reg"><span class="rbc-r" aria-hidden="true">R</span><input type="number" name="src-${i}-${j}" min="0" max="${MAX_REG}" value="${r}" aria-label="Instruction ${i}, source ${OPS[j]}, register number"${live ? "" : " disabled"}></label><span class="rbc-bank rbc-k${bankOf(r, cfg)}" data-part="bank-${i}-${j}">b${bankOf(r, cfg)}</span></td>`,
        )
        .join("");
      return `<tr class="rbc-i${i}"><th scope="row"><span class="rbc-sw"></span>I${i}</th><td class="rbc-op">${esc(ins.op)}&nbsp;R${ins.dst},</td>${srcs}<td class="rbc-n" data-part="n-${i}" data-stall="${s.length[i] > 1}">${s.length[i]}</td></tr>`;
    })
    .join("");
  return `<table class="rbc-table"><thead><tr><th scope="col"></th><th scope="col">op, dst</th><th scope="col">a</th><th scope="col">b</th><th scope="col">c</th><th scope="col" title="read cycles">cyc</th></tr></thead><tbody>${rows}</tbody></table>`;
}

/** Per-instruction tags that change with the registers or the configuration. */
export function tags(stream: Instr[], cfg: Config): { banks: string[][]; n: number[] } {
  const s = schedule(stream, cfg);
  return { banks: stream.map((ins) => ins.src.map((r) => `${bankOf(r, cfg)}`)), n: s.length };
}

export const MAX_COLS = 12;

export function grid(stream: Instr[], cfg: Config): string {
  const s = schedule(stream, cfg);
  const cols = Math.max(MAX_COLS, s.cycles.length);
  const head = Array.from({ length: cols }, (_, c) => {
    const owner = s.start.findIndex((st, i) => c >= st && c < st + s.length[i]);
    const stall = owner >= 0 && c < s.start[owner] + s.length[owner] - 1;
    return `<th scope="col" class="${c >= s.cycles.length ? "rbc-empty" : ""}${stall ? " rbc-stall" : ""}">${c}</th>`;
  }).join("");
  const rows = Array.from({ length: 4 }, (_, b) => {
    if (b >= cfg.banks) return `<tr class="rbc-none" aria-hidden="true"><th scope="row"><span class="rbc-bank">b${b}</span></th>${"<td></td>".repeat(cols)}</tr>`;
    const cells = Array.from({ length: cols }, (_, c) => {
      const reads = (s.cycles[c] ?? []).filter((r) => r.bank === b && !r.shared);
      const chips = reads
        .map((r) => {
          const n = (s.cycles[c] ?? []).filter((x) => x.reg === r.reg).length;
          const both = n > 1 ? ` for ${n} operands` : "";
          return `<span class="rbc-chip rbc-i${r.instr}${n > 1 ? " rbc-shared" : ""}" title="I${r.instr} reads R${r.reg}${both}">R${r.reg}</span>`;
        })
        .join("");
      return `<td>${chips}</td>`;
    }).join("");
    return `<tr><th scope="row"><span class="rbc-bank rbc-k${b}">b${b}</span></th>${cells}</tr>`;
  }).join("");
  return `<table class="rbc-grid" data-banks="${cfg.banks}"><thead><tr><th scope="col" class="rbc-corner">cycle</th>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

export function summary(stream: Instr[], cfg: Config): string {
  const s = schedule(stream, cfg);
  const others = CONFIGS.filter((c) => configKey(c) !== configKey(cfg))
    .map((c) => `${c.banks}×${c.ports}: ${schedule(stream, c).cycles.length}`)
    .join(", ");
  return `<strong>${s.cycles.length} read cycles</strong> for ${stream.length} instructions, ${s.stalls} with <code>in_ready</code> low. The same registers on the other configurations: ${others}.`;
}

function options(cfg: Config, live: boolean): string {
  return `<label class="rbc-cfg">banks × ports <select name="config"${live ? "" : " disabled"}>${CONFIGS.map((c) => `<option value="${configKey(c)}"${configKey(c) === configKey(cfg) ? " selected" : ""}>${c.label}</option>`).join("")}</select></label>`;
}

export function render(props: Props = {}): string {
  const cfg = initial(props);
  const stream = DEFAULT_STREAM;
  return `<figure class="rbc" data-config="${configKey(cfg)}" aria-label="Operand collector read cycles by register bank for an editable instruction stream">
<div class="rbc-body">
<div class="rbc-left" data-part="table">${table(stream, cfg, false)}</div>
<div class="rbc-right">
<div class="rbc-head">${options(cfg, false)}<span class="rbc-legend"><i class="rbc-stall-key"></i>in_ready low</span></div>
<div class="rbc-scroll" data-part="grid">${grid(stream, cfg)}</div>
</div>
</div>
<p class="rbc-summary" data-part="summary" aria-live="polite">${summary(stream, cfg)}</p>
<figcaption>Edit a source register number (R0 to R${MAX_REG}) or change the banks and ports. Each column is one cycle of the operand collector as <code>banked_regfile.sv</code> arbitrates it: a register's bank is its number modulo the bank count, a bank serves at most <em>ports</em> distinct registers per cycle, and a register named twice in one instruction is read once (ringed). Shaded cycle numbers are cycles in which the collector holds <code>in_ready</code> low.</figcaption>
</figure>`;
}
