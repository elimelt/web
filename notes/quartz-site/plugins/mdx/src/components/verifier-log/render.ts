// Markup for the verifier-log figure: the instruction listing of one program
// with the instruction the verifier is processing highlighted, the register
// state the log implies at that step with a plain-language reading of each
// value, and a note on what happened at the step (a queued branch, a pruned
// path, precision backtracking, the final verdict).

import { esc } from "../../shared/format";
import { LOGS, PROGRAMS, type Program } from "./data";
import { explain, liveRegs, orderedKeys, replay, type Replay, type Step } from "./model";

export interface Props {
  /** bounds_ok | bounds_missing | null_unchecked | null_checked | index_masked */
  program?: string;
  caption?: string;
}

export interface State {
  program: Program;
  step: number;
}

const cache = new Map<Program, Replay>();
export function replayOf(p: Program): Replay {
  let r = cache.get(p);
  if (!r) {
    r = replay(p, LOGS[p]);
    cache.set(p, r);
  }
  return r;
}

export function stateFrom(props: Props): State {
  const program = (PROGRAMS as readonly string[]).includes(props.program ?? "") ? (props.program as Program) : "bounds_ok";
  return { program, step: 0 };
}

/** The C line each instruction belongs to: the last source line the log printed at or before it. */
function sources(r: Replay): Map<number, { line: number; text: string }> {
  const first = new Map<number, { line: number; text: string }>();
  for (const s of r.steps) if (s.src && !first.has(s.pc)) first.set(s.pc, s.src);
  const out = new Map<number, { line: number; text: string }>();
  let cur: { line: number; text: string } | null = null;
  for (const i of r.insns) {
    cur = first.get(i.pc) ?? cur;
    if (cur) out.set(i.pc, cur);
  }
  return out;
}

export function listingHtml(r: Replay, k: number): string {
  const step = r.steps[k];
  const seen = new Set(r.steps.slice(0, k + 1).filter((s) => !s.pruned).map((s) => s.pc));
  const src = sources(r);
  const rows: string[] = [];
  let lastLine = -1;
  for (const i of r.insns) {
    const sl = src.get(i.pc);
    if (sl && sl.line !== lastLine && sl.line > 0) {
      rows.push(`<tr class="vlg-src"><td></td><td><span>${esc(sl.text)}</span> <span class="vlg-ln">line ${sl.line}</span></td></tr>`);
    }
    if (sl) lastLine = sl.line;
    const cls = [i.pc === step.pc ? (step.error.length ? "vlg-cur vlg-bad" : step.pruned ? "vlg-cur vlg-skip" : "vlg-cur") : "", seen.has(i.pc) ? "vlg-seen" : ""].filter(Boolean).join(" ");
    rows.push(`<tr${cls ? ` class="${cls}"` : ""}><td class="vlg-pc">${i.pc}</td><td><code>${esc(i.text)}</code></td></tr>`);
  }
  return `<table class="vlg-listing"><tbody>${rows.join("")}</tbody></table>`;
}

export function regsHtml(r: Replay, k: number): string {
  const step = r.steps[k];
  if (step.pruned) {
    return `<p class="vlg-empty">The log prints no state for a pruned branch.</p>`;
  }
  const changed = new Set([...Object.keys(step.delta).filter((x) => step.delta[x] !== step.before[x]), ...step.propagated]);
  const rows = orderedKeys(step.after).map((reg) => {
    const v = step.after[reg];
    return `<tr${changed.has(reg) ? ` class="vlg-chg"` : ""}><th scope="row">${esc(reg)}</th><td><code>${esc(v)}</code><div class="vlg-why">${esc(explain(reg, v))}</div></td></tr>`;
  });
  for (const reg of step.clobbered) {
    rows.push(`<tr class="vlg-gone"><th scope="row">${reg}</th><td>uninitialized by the call</td></tr>`);
  }
  return `<table class="vlg-regs"><thead><tr><th>Reg</th><th>State after instruction ${step.pc}</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

export function noteHtml(r: Replay, k: number): string {
  const step = r.steps[k];
  const insn = r.insns.find((i) => i.pc === step.pc);
  const parts: string[] = [];
  const live = insn ? liveRegs(insn.live) : [];
  if (step.pruned && step.branch) {
    parts.push(
      `The branch queued at instruction ${step.branch.from} reaches instruction ${step.pc}, where a state has already been verified. ` +
        (live.length
          ? `The two states agree on every register live there (${live.join(", ")}), so the branch is pruned instead of explored ("safe").`
          : `No register is live before instruction ${step.pc} (its liveness column is empty), so every state there is equivalent and the branch is pruned instead of explored ("safe").`),
    );
  } else if (step.branch) {
    parts.push(`The path above ended at exit. The verifier resumes the branch it queued when instruction ${step.branch.from} jumped to ${step.branch.to}, from the state saved at that jump.`);
  }
  if (!step.pruned && /^if /.test(step.text)) {
    const queued = r.steps.slice(k + 1).some((s) => s.branch?.from === step.pc);
    if (queued) parts.push("Neither outcome of the comparison is known, so the verifier queues the taken branch with its own copy of the state and continues on the fall-through path; the comparison refines the operands on each path.");
    else if (!r.accepted) parts.push("Neither outcome of the comparison is known, so the verifier queues the taken branch and continues on the fall-through path, where it stops at the error before returning to the queued branch.");
  }
  if (step.propagated.length) {
    const p = step.propagated.map((x) => `${x} (now <code>${esc(step.after[x])}</code>)`).join(", ");
    parts.push(`The comparison also extends the checked range of ${p}, a packet pointer with the same id. The log does not print it until an instruction next uses it.`);
  }
  if (step.clobbered.length) {
    parts.push(`A helper call leaves R1 to R5 uninitialized, because they are caller-saved; R0 holds the return value.`);
  }
  if (step.precise) {
    parts.push(`Adding ${step.precise.regs.toUpperCase()} to a map value pointer depends on its exact bounds, so the verifier walks back through instructions ${step.precise.through.join(", ")} and marks ${step.precise.regs.toUpperCase()} precise at each. States that differ in a precise register are never treated as equivalent when pruning.`);
  }
  if (!step.pruned && live.length) parts.push(`Live before this instruction: ${live.join(", ")}.`);
  const last = k === r.steps.length - 1;
  let verdict = "";
  if (step.error.length) {
    verdict = `<p class="vlg-verdict vlg-rejected"><strong>Rejected</strong> at instruction ${step.pc}: <code>${step.error.map(esc).join("</code> <code>")}</code></p>`;
  } else if (last && r.accepted) {
    verdict = `<p class="vlg-verdict vlg-accepted"><strong>Accepted</strong>: processed ${r.processed} instructions, total_states ${r.totalStates}, peak_states ${r.peakStates}.</p>`;
  }
  return `${parts.map((p) => `<p>${p}</p>`).join("")}${verdict}`;
}

const stepLabel = (r: Replay, k: number): string => `${k + 1} of ${r.steps.length}`;

export function bodyHtml(s: State): string {
  const r = replayOf(s.program);
  const k = Math.min(Math.max(0, s.step), r.steps.length - 1);
  return `<div class="vlg-grid"><div class="vlg-left">${listingHtml(r, k)}</div><div class="vlg-right">${regsHtml(r, k)}</div></div><div class="vlg-note" aria-live="polite">${noteHtml(r, k)}</div>`;
}

export function render(props: Props): string {
  const s = stateFrom(props);
  const r = replayOf(s.program);
  const caption = props.caption ?? "Replay of the verifier's log (log_level 2) for each program in vdemo.bpf.c, Linux 6.18. Each step is one instruction the verifier processed; the register state is the log's, with the two changes it does not print applied: a call clears R1 to R5, and a packet bounds check extends the range of every packet pointer with the same id.";
  const programs = PROGRAMS.map((p) => `<button type="button" class="vlg-prog" data-program="${p}" aria-pressed="${p === s.program}" disabled>${p}</button>`).join("");
  return `<figure class="vlg" data-state="${esc(JSON.stringify(s))}">
<div class="vlg-programs" role="group" aria-label="Program">${programs}</div>
<div class="vlg-steps"><button type="button" name="prev" disabled>Previous</button><label class="vlg-slider"><span>Step <output name="step">${stepLabel(r, s.step)}</output></span><input type="range" name="step" min="0" max="${r.steps.length - 1}" step="1" value="${s.step}" disabled></label><button type="button" name="next" disabled>Next</button></div>
<div data-part="body">${bodyHtml(s)}</div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}

export { stepLabel };
export type { Step };
