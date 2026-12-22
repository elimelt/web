// Markup for the virtualizability figure: the instruction set as a table with
// a computed sensitivity column and a "traps in user mode" checkbox per row,
// the verdict, and the guest kernel's trace natively and under the VMM. The
// build renders x86's choices; the client re-runs the guest on every toggle
// and redraws the verdict and the trace from these functions.

import { esc } from "../../shared/format";
import {
  asmText,
  COMMENTS,
  CONFIG_FIELDS,
  GUEST,
  GUEST_INIT,
  HOST_INIT,
  isSensitive,
  offending,
  OP,
  OPS,
  run,
  SENSITIVITY,
  x86Traps,
  type OpName,
  type Run,
  type State,
  type Step,
  type Traps,
} from "./model";

const P = "pg-virtualizable";

const hex = (v: number) => (v < 10 ? String(v) : `0x${v.toString(16)}`);
type Mode = "" | "v" | "real ";

const fieldText = (f: string, v: number, mode: Mode): string => {
  if (f === "waits") return mode === "v" ? "vCPU halts" : mode ? "real CPU halts" : "halts";
  if (f === "dev") return `${mode === "v" ? "virtual " : mode}console ← ${v >= 32 && v < 127 ? `'${String.fromCharCode(v)}'` : hex(v)}`;
  return `${mode}${f} = ${hex(v)}`;
};

/** The visible effect of one instruction, from the state before and after it. */
function effect(before: State, after: State, mode: Mode, op: OpName): string[] {
  const out: string[] = [];
  if (after.stack.length > before.stack.length) out.push(`push ${after.stack[after.stack.length - 1]}`);
  else if (after.stack.length < before.stack.length) out.push(`pop ${before.stack[before.stack.length - 1]}`);
  // An instruction that loads eax shows the value it read, even if eax already held it.
  if (after.eax !== before.eax || op === "smsw" || op === "sgdt" || op === "mov") out.push(`eax = ${hex(after.eax)}`);
  for (const f of CONFIG_FIELDS) if (after[f] !== before[f]) out.push(fieldText(f, after[f], mode));
  return out;
}

const NAMES: Record<string, string> = { eax: "eax", stack: "stack", IF: "IF", CR3: "CR3", GDTR: "GDTR", MSW: "MSW", waits: "halt count", dev: "console" };

function traceRow(step: Step, prev: { native: State; guest: State; real: State }, before: Step | undefined, i: number, first: number): string {
  const op = step.instr.op;
  const native = effect(prev.native, step.native, "", op);
  let vmm: string;
  if (step.trapped) {
    vmm = `trap: ${effect(prev.guest, step.guest, "v", op).join(", ") || "no change"}`;
  } else {
    const parts = effect(prev.real, step.real, "real ", op);
    if (step.instr.op === "popf") parts.push("IF unchanged");
    vmm = parts.join(", ") || "no change";
  }
  const bad = step.diverged.length > 0 || step.escaped.length > 0;
  // Name only what newly differs; the tint marks every row that still differs.
  const escaped = step.escaped.filter((f) => !before?.escaped.includes(f));
  const diverged = step.diverged.filter((f) => !before?.diverged.includes(f));
  const notes: string[] = [];
  if (escaped.length) notes.push(`host's ${escaped.map((f) => NAMES[f]).join(", ")} changed`);
  if (diverged.length) notes.push(`guest's ${diverged.map((f) => NAMES[f]).join(", ")} now ≠ bare metal`);
  const cls = [bad ? `${P}-bad` : "", i === first ? `${P}-first` : "", step.trapped ? `${P}-trapped` : ""].filter(Boolean).join(" ");
  const comment = COMMENTS[i] ? `<span class="${P}-comment">; ${esc(COMMENTS[i])}</span>` : "";
  return (
    `<tr${cls ? ` class="${cls}"` : ""}>` +
    `<td class="${P}-n">${i + 1}</td>` +
    `<td class="${P}-asm"><code>${esc(asmText(step.instr))}</code>${comment}</td>` +
    `<td>${esc(native.join(", ") || "no change")}</td>` +
    `<td>${esc(vmm)}` +
    (notes.length ? `<span class="${P}-why">${esc(notes.join("; "))}</span>` : "") +
    `</td></tr>`
  );
}

export function traceBody(r: Run): string {
  const rows: string[] = [];
  let prev = { native: initialNative(), guest: initialNative(), real: initialReal() };
  r.steps.forEach((step, i) => {
    rows.push(traceRow(step, prev, r.steps[i - 1], i, r.firstDivergence));
    prev = { native: step.native, guest: step.guest, real: step.real };
  });
  return rows.join("");
}

const initialNative = (): State => ({ ...GUEST_INIT, stack: [] });
const initialReal = (): State => ({ ...HOST_INIT, CPL: 3, eax: GUEST_INIT.eax, stack: [] });

export const sensitiveText = (name: OpName): string => {
  const s = SENSITIVITY[name];
  return s.control && s.behavior ? "control, behaviour" : s.control ? "control" : s.behavior ? "behaviour" : "no";
};

const list = (names: string[]) =>
  names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

export function verdict(traps: Traps, r: Run): string {
  const bad = offending(traps);
  const sensitive = OPS.filter((o) => isSensitive(o.name)).length;
  const asm = (n: OpName) => `<code>${esc(OP[n].asm.replace(" eax", "").replace(", imm", ""))}</code>`;
  if (!bad.length) {
    return `<strong>Virtualizable by trap-and-emulate.</strong> All ${sensitive} sensitive instructions trap, and the guest's state matched bare metal after every line, at the cost of ${r.traps} trap${r.traps === 1 ? "" : "s"}.`;
  }
  const where =
    r.firstDivergence >= 0
      ? ` The guest first departs from bare metal at line ${r.firstDivergence + 1} (<code>${esc(asmText(r.steps[r.firstDivergence].instr))}</code>).`
      : " This guest happens not to expose it.";
  return `<strong>Not virtualizable by trap-and-emulate.</strong> ${list(bad.map(asm))} ${bad.length === 1 ? "is" : "are"} sensitive but ${bad.length === 1 ? "does" : "do"} not trap.${where}`;
}

export function isaRow(name: OpName, traps: Traps, enabled: boolean): string {
  const bad = isSensitive(name) && !traps[name];
  return (
    `<tr data-op="${name}"${bad ? ` class="${P}-offend"` : ""}>` +
    `<th scope="row"><code>${esc(OP[name].asm)}</code></th>` +
    `<td class="${P}-sens">${sensitiveText(name)}</td>` +
    `<td class="${P}-check"><input type="checkbox" name="trap-${name}" aria-label="${esc(OP[name].asm)} traps in user mode"${traps[name] ? " checked" : ""}${enabled ? "" : " disabled"}></td>` +
    `</tr>`
  );
}

export function render(): string {
  const traps = x86Traps();
  const r = run(GUEST, traps);
  return [
    `<figure class="${P}">`,
    `<form class="${P}-layout">`,
    `<div class="${P}-isa-wrap">`,
    `<table class="${P}-isa"><thead><tr><th scope="col">Instruction</th><th scope="col">Sensitive</th><th scope="col">Traps in user mode</th></tr></thead>`,
    `<tbody>${OPS.map((o) => isaRow(o.name, traps, false)).join("")}</tbody></table>`,
    `<button type="button" name="x86" disabled>x86's choices</button>`,
    `</div>`,
    `<div class="${P}-run">`,
    `<p class="${P}-verdict" data-part="verdict" aria-live="polite">${verdict(traps, r)}</p>`,
    `<table class="${P}-trace"><thead><tr><th scope="col"></th><th scope="col">Guest kernel</th><th scope="col">Bare metal, ring 0</th><th scope="col">Under the VMM, ring 3</th></tr></thead>`,
    `<tbody data-part="trace">${traceBody(r)}</tbody></table>`,
    `</div>`,
    `</form>`,
    `<figcaption>A toy instruction set, simulated. The sensitive column is derived from each instruction's semantics, and the checkboxes start at 32-bit x86's behaviour with IOPL 0. Each change re-runs the guest kernel both ways. Under the VMM, a trapping instruction (blue) is emulated on the guest's virtual configuration, written vIF, vCR3 and so on; any other runs on the real machine, where the host's page table, descriptor table and interrupt flag are in force. Tinted rows are where the guest's view differs from bare metal or the guest has changed the host's state.</figcaption>`,
    `</figure>`,
  ].join("");
}
