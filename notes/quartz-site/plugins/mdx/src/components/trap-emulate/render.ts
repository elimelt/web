// Markup for the trap-and-emulate figure. The build renders the chosen
// strategy after the last instruction with every control disabled; the
// client redraws the same parts from these functions after each step.

import { esc } from "../../shared/format";
import {
  COLUMN_HEAD,
  hex,
  run,
  runsAs,
  SEQUENCE,
  STRATEGIES,
  STRATEGY_INFO,
  strategyKey,
  type StepState,
  type Strategy,
} from "./model";

export interface Props {
  preset?: unknown;
  caption?: unknown;
}

export const SETUP: Record<Strategy, string> = {
  trap: "The guest kernel is deprivileged to ring 1 with IOPL 0, so CPL > IOPL. The VMM keeps the real IF at 1 so its own timer interrupts arrive.",
  bt: "The VMM translates each basic block before it first runs. Sensitive instructions become code on the virtual IF in VMM memory; innocuous ones are copied unchanged. The real IF stays 1.",
  pv: "The guest kernel's source is changed to read and write upcall_mask, a byte in the vcpu_info page it shares with Xen (1 means interrupts off). The real IF stays 1.",
  vtx: "The unmodified guest kernel runs in ring 0 in VMX non-root mode, on its own RFLAGS held by the CPU. Host interrupts cause a VM exit whatever the guest's IF (external-interrupt exiting).",
};

/** One sentence on what the latest step did under this strategy. */
export function say(s: StepState): string {
  const p = s.popped === undefined ? 0 : (s.popped >> 9) & 1;
  const pre = s.translatedNow ? "The VMM translated this block on first entry; later runs reuse the cached copy. " : "";
  const plain = "An ordinary instruction: it runs directly, with no trap.";
  const table: Record<string, string> = {
    start: "Before the sequence: the guest kernel intends IF = 1, and the VMM's record and the real IF agree.",
    "trap:pushf": `pushf is not privileged, so it runs without a trap and pushes the real EFLAGS, ${hex(s.pushed ?? 0)} (IF = 1). Here that matches what the guest expects.`,
    "trap:pushf:leak": `pushf runs without a trap and pushes the real EFLAGS, ${hex(s.pushed ?? 0)}: IF = 1, though the guest disabled interrupts. An unprivileged instruction has exposed real state.`,
    "trap:pop": `${plain} eax = ${hex(s.eax)}.`,
    "trap:cli": "cli at CPL 1 > IOPL 0 raises #GP. The VMM takes the trap, sets the virtual IF to 0, and resumes the guest after the cli. The real IF stays 1.",
    "trap:sti": "sti at CPL 1 > IOPL 0 raises #GP. The VMM takes the trap, sets the virtual IF to 1, and resumes the guest.",
    "trap:mov": plain,
    "trap:push": plain,
    "trap:popf:lost":
      p === 1
        ? "popf at CPL 1 > IOPL 0 neither traps nor changes IF. The guest asked for IF = 1, but the VMM never sees the request: its virtual IF stays 0, so it holds this guest's interrupts masked and no further timer interrupt reaches it."
        : "popf at CPL 1 > IOPL 0 neither traps nor changes IF. The guest asked for IF = 0, but the VMM never sees the request: its virtual IF stays 1, so it will deliver interrupts the guest believes are off.",
    "trap:popf:same": `popf at CPL 1 > IOPL 0 neither traps nor changes IF. The popped IF (${p}) already equals the virtual IF, so nothing is lost this time.`,
    "bt:pushf": `${pre}The translated pushf pushes the real flags with IF replaced by the virtual IF: ${hex(s.pushed ?? 0)}.`,
    "bt:pop": `${pre}Copied unchanged into the translation. eax = ${hex(s.eax)}.`,
    "bt:cli": `${pre}The translation writes 0 to vcpu.vIF in VMM memory. No trap; the real IF stays 1.`,
    "bt:sti": `${pre}The translation writes 1 to vcpu.vIF in VMM memory. No trap.`,
    "bt:mov": `${pre}Copied unchanged into the translation; it runs at native speed.`,
    "bt:push": `${pre}Copied unchanged into the translation.`,
    "bt:popf": `${pre}vmm_popf pops ${hex(s.popped ?? 0)}, sets vcpu.vIF to its IF bit (${p}) and restores the other flags with the real IF kept at 1. No trap.`,
    "pv:pushf": s.mask
      ? "local_irq_save begins: the kernel tests upcall_mask (1) and sets ah to 0 because the mask is set. No trap."
      : "local_irq_save begins: the kernel tests upcall_mask (0) and sets ah to 1 because the mask is clear. No trap.",
    "pv:pop": `add ah, ah turns that into the IF bit: eax = ${hex(s.eax)}. The saved state never touches the stack.`,
    "pv:cli": "A plain store of 1 to upcall_mask. Xen now holds event delivery for this vCPU; no trap and no hypercall.",
    "pv:sti": "A store of 0 to upcall_mask, then a check of upcall_pending. None is pending, so no hypercall.",
    "pv:mov": "Unchanged kernel code.",
    "pv:push": "Removed: the restore code reads the saved flags straight from eax.",
    "pv:popf:unmask": "local_irq_restore: eax has IF set, so the kernel writes 0 to upcall_mask. Re-enabling checks upcall_pending; none is pending, so no hypercall.",
    "pv:popf:masked": "local_irq_restore: eax has IF clear, so the kernel writes 1 to upcall_mask. Events stay masked; no check is needed.",
    "vtx:pushf": `pushf runs natively and pushes the guest's own RFLAGS, ${hex(s.pushed ?? 0)}. No VM exit.`,
    "vtx:pop": `Runs natively. eax = ${hex(s.eax)}.`,
    "vtx:cli": "cli clears the guest's RFLAGS.IF, which the CPU holds for the guest. No VM exit: a host timer interrupt would still exit, since external-interrupt exiting ignores the guest's IF.",
    "vtx:sti": "sti sets the guest's RFLAGS.IF. No VM exit.",
    "vtx:mov": "Runs natively. No VM exit.",
    "vtx:push": "Runs natively. No VM exit.",
    "vtx:popf": `At CPL 0, popf restores IF from the stack (${p}). No VM exit; the VMM finds the guest's IF in the VMCS when it needs it.`,
  };
  return table[s.key] ?? "";
}

/** The status line is marked when the VMM's record or a pushed value disagrees with the guest's intent. */
export const isHole = (s: StepState): boolean => s.vIF !== s.intent || s.key === "trap:pushf:leak";

export function rows(strategy: Strategy, states: StepState[], at: number): string {
  const head = `<li class="te-row te-head" aria-hidden="true"><span class="te-n">#</span><span>Guest kernel code</span><span>${esc(COLUMN_HEAD[strategy])}</span><span></span></li>`;
  const body = SEQUENCE.map((x, i) => {
    const k = i + 1;
    const r = runsAs(strategy, x.op);
    const state = k < at ? "te-done" : k === at ? "te-cur" : "te-todo";
    const trapped = k <= at && states[k].trapped;
    const lines = r.lines.map((l) => (r.code ? `<code>${esc(l)}</code>` : `<span>${esc(l)}</span>`)).join("");
    return `<li class="te-row ${state}"${k === at ? ' aria-current="step"' : ""}><span class="te-n">${k}</span><code class="te-orig">${esc(x.text)}</code><span class="te-as${r.code ? "" : " te-note"}">${lines}</span><span class="te-trap">${trapped ? "trap" : ""}</span></li>`;
  }).join("");
  return head + body;
}

const bit = (v: number) => `<b>${v}</b>`;

export function panel(strategy: Strategy, s: StepState): string {
  const vLabel = strategy === "pv" ? "VMM's virtual IF (not upcall_mask)" : strategy === "vtx" ? "VMM's view (guest RFLAGS.IF)" : "VMM's virtual IF";
  const hLabel = strategy === "vtx" ? "Hardware IF (guest RFLAGS.IF, non-root)" : "Hardware IF";
  const tLabel = strategy === "vtx" ? "VM exits" : "Traps to VMM";
  const cells = [
    `<div class="te-cell"><span>Guest kernel intends IF</span>${bit(s.intent)}</div>`,
    `<div class="te-cell${s.vIF !== s.intent ? " te-bad" : ""}"><span>${esc(vLabel)}</span>${bit(s.vIF)}</div>`,
    `<div class="te-cell"><span>${esc(hLabel)}</span>${bit(s.hwIF)}</div>`,
    `<div class="te-cell"><span>${tLabel}</span>${bit(s.traps)}</div>`,
  ];
  if (strategy === "bt") cells.push(`<div class="te-cell"><span>Blocks translated</span>${bit(s.blocks)}</div>`);
  return cells.join("");
}

export function strategyButtons(active: Strategy): string {
  return STRATEGIES.map(
    (k) => `<button type="button" data-strategy="${k}" aria-pressed="${k === active}" title="${esc(STRATEGY_INFO[k].label)}" disabled>${esc(STRATEGY_INFO[k].short)}</button>`,
  ).join("");
}

export function render(props: Props = {}): string {
  const strategy = strategyKey(props.preset);
  const states = run(strategy);
  const at = states.length - 1;
  const s = states[at];
  const caption = typeof props.caption === "string" ? props.caption : "";
  return `<figure class="te" data-preset="${strategy}" aria-label="Interrupt-flag code of a guest kernel under four virtualization strategies">
<div class="te-strats" role="group" aria-label="Strategy" data-part="strats">${strategyButtons(strategy)}</div>
<p class="te-setup"><b data-part="title">${esc(STRATEGY_INFO[strategy].label)}.</b> <span data-part="setup">${esc(SETUP[strategy])}</span></p>
<ol class="te-rows" data-part="rows">${rows(strategy, states, at)}</ol>
<div class="te-panel" data-part="panel">${panel(strategy, s)}</div>
<p class="te-say" data-part="say" data-hole="${isHole(s)}" aria-live="polite">${esc(say(s))}</p>
<div class="te-controls"><button type="button" name="reset" disabled>Reset</button><button type="button" name="back" disabled>Back</button><button type="button" name="step" disabled>Step</button><span class="te-sim">Simulation of the instruction semantics; not a running VMM.</span></div>
${caption ? `<figcaption>${esc(caption)}</figcaption>` : ""}
</figure>`;
}
