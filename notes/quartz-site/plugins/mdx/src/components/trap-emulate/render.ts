// Markup for the trap-and-emulate figure, a static grid. model.ts runs the
// guest's interrupt-masking sequence under each of the four strategies; one
// row per strategy gives the VMM's record of the guest's interrupt flag after
// each instruction, beside the flag the same code leaves on bare metal. A cell
// where the two differ is marked, as is every instruction that traps.

import { esc } from "../../shared/format";
import {
  COLUMN_HEAD,
  hex,
  run,
  runsAs,
  SEQUENCE,
  STRATEGIES,
  STRATEGY_INFO,
  type StepState,
  type Strategy,
} from "./model";

export interface Props {
  caption?: unknown;
}

/** One sentence on what the step did under its strategy, keyed by StepState.key. */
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

/** A step where the VMM's record, or a value pushed to the guest, disagrees with the guest's intent. */
export const isHole = (s: StepState): boolean => s.vIF !== s.intent || s.key === "trap:pushf:leak";

const ROW_NOTE: Record<Strategy, string> = {
  trap: "VMM's virtual IF",
  bt: "VMM's virtual IF",
  pv: "not upcall_mask",
  vtx: "guest RFLAGS.IF",
};

const SHORT: Record<Strategy, string> = { trap: "Trap", bt: "BT", pv: "PV", vtx: "VT-x" };

/** Every strategy's states after each instruction of the figure's sequence. */
export function runs(): Record<Strategy, StepState[]> {
  return Object.fromEntries(STRATEGIES.map((s) => [s, run(s)])) as Record<Strategy, StepState[]>;
}

export function grid(all: Record<Strategy, StepState[]>): string {
  const intent = all.trap.map((s) => s.intent);
  const head =
    `<tr><th scope="col" class="te-corner">IF after</th><th scope="col">start</th>` +
    SEQUENCE.map((x) => `<th scope="col"><code>${esc(x.text)}</code></th>`).join("") +
    `<th scope="col" class="te-count">traps</th></tr>`;
  const intentRow =
    `<tr class="te-intent"><th scope="row">Bare metal<span>guest's intent</span></th>` +
    intent.map((v) => `<td>${v}</td>`).join("") +
    `<td class="te-count"></td></tr>`;
  const rows = STRATEGIES.map((k) => {
    const states = all[k];
    const cells = states
      .map((s) => {
        const cls = [isHole(s) ? "te-bad" : "", s.trapped ? "te-trapped" : ""].filter(Boolean).join(" ");
        const mark = s.trapped ? `<small>${k === "vtx" ? "exit" : "trap"}</small>` : "";
        const title = isHole(s) ? ` title="differs from the guest's intent"` : "";
        return `<td${cls ? ` class="${cls}"` : ""}${title}>${s.vIF}${mark}</td>`;
      })
      .join("");
    const last = states[states.length - 1];
    return (
      `<tr data-strategy="${k}"><th scope="row"><span class="te-long">${esc(STRATEGY_INFO[k].short)}</span>` +
      `<span class="te-short">${SHORT[k]}</span><span>${esc(ROW_NOTE[k])}</span></th>${cells}` +
      `<td class="te-count">${last.traps}</td></tr>`
    );
  }).join("");
  return `<div class="te-scroll"><table class="te-grid"><thead>${head}</thead><tbody>${intentRow}${rows}</tbody></table></div>`;
}

/** What the last instruction, popf, did under each strategy. */
export function outcomes(all: Record<Strategy, StepState[]>): string {
  return STRATEGIES.map((k) => {
    const s = all[k][all[k].length - 1];
    return `<li data-hole="${isHole(s)}"><b>${esc(STRATEGY_INFO[k].short)}.</b> ${esc(say(s))}</li>`;
  }).join("");
}

/** A sentence on the physical IF, computed from the runs. */
export function realIf(all: Record<Strategy, StepState[]>): string {
  const held = STRATEGIES.filter((k) => all[k].every((s) => s.hwIF === 1));
  const follows = STRATEGIES.filter((k) => all[k].every((s) => s.hwIF === s.vIF) && !held.includes(k));
  const names = (ks: Strategy[]) => ks.map((k) => STRATEGY_INFO[k].short.toLowerCase().replace("vt-x", "VT-x"));
  const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
  const parts = [`The real IF stays 1 throughout under ${list(names(held))}, so the VMM keeps its own timer interrupts.`];
  if (follows.length) parts.push(`Under ${list(names(follows))} the CPU holds the guest's own IF in non-root mode, so the real flag is the guest's.`);
  return parts.join(" ");
}

/** What each instruction becomes, or what the CPU does with it, under each strategy. */
export function translations(): string {
  const head = `<tr><th scope="col">Guest code</th>${STRATEGIES.map((k) => `<th scope="col">${esc(STRATEGY_INFO[k].short)}<span>${esc(COLUMN_HEAD[k])}</span></th>`).join("")}</tr>`;
  const body = SEQUENCE.map((x) => {
    const cells = STRATEGIES.map((k) => {
      const r = runsAs(k, x.op);
      return `<td>${r.lines.map((l) => (r.code ? `<code>${esc(l)}</code>` : `<span>${esc(l)}</span>`)).join("")}</td>`;
    }).join("");
    return `<tr><th scope="row"><code>${esc(x.text)}</code></th>${cells}</tr>`;
  }).join("");
  return `<div class="te-scroll"><table class="te-code"><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
}

export function render(props: Props = {}): string {
  const all = runs();
  const caption = typeof props.caption === "string" ? props.caption : "";
  return `<figure class="te" aria-label="Interrupt-flag code of a guest kernel under four virtualization strategies">
${grid(all)}
<p class="te-key"><span class="te-key-bad">differs from the guest's intent</span><span class="te-key-trap">instruction trapped to the VMM</span><span>Simulation of the instruction semantics, not a running VMM.</span></p>
<p class="te-note">${esc(realIf(all))}</p>
<p class="te-label">The final popf under each strategy</p>
<ul class="te-outcomes">${outcomes(all)}</ul>
<details class="te-details"><summary>What each instruction becomes under each strategy</summary>${translations()}</details>
${caption ? `<figcaption>${esc(caption)}</figcaption>` : ""}
</figure>`;
}
