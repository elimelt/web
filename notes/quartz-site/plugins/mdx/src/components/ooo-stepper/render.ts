// Markup for the out-of-order stepper. The build renders the finished run
// (every cycle shown); the client redraws the same parts from these
// functions as the reader steps through it.

import { esc } from "../../shared/format";
import { asm, cell, presetKey, presets, programOf, simulate, stateAt, type Config, type Instr, type Run } from "./model";

const GLYPH: Record<string, string> = { D: "D", wait: "·", E: "E", done: "✓", C: "C", X: "×" };
const STATUS_WORD = { wait: "waiting", exec: "executing", done: "done" } as const;

export function configFor(key: string, over: { inOrder?: boolean; robSize?: number } = {}): Config {
  const base = presets[key].config;
  return { ...base, inOrder: over.inOrder ?? base.inOrder, robSize: over.robSize ?? base.robSize };
}

/** The timeline: one row per instruction, one column per cycle, cells after `upto` left blank. */
export function grid(prog: Instr[], run: Run, upto: number): string {
  const cols = run.cycles;
  const head = [`<span class="oo-h oo-lab">instruction / renamed</span>`];
  for (let c = 0; c < cols; c++) head.push(`<span class="oo-h${c === upto ? " oo-now" : ""}">${c}</span>`);
  const rows = prog.map((ins, i) => {
    const t = run.timing[i];
    const renamed = t.dispatch >= 0 && t.dispatch <= upto ? asm(ins, t) : "not renamed yet";
    const tags = `${ins.miss ? ' <span class="oo-tag">miss</span>' : ""}${ins.fault ? ' <span class="oo-tag oo-tag-f">faults</span>' : ""}`;
    const cells = [`<span class="oo-lab"><span class="oo-l1"><code>${esc(asm(ins))}</code>${tags}</span><code class="oo-ren">${esc(renamed)}</code></span>`];
    for (let c = 0; c < cols; c++) {
      let k: string = c > upto ? "" : cell(t, c);
      if (k === "E" && ins.miss) k = "M";
      const trap = k === "X" && run.trap && run.trap.index === i;
      const glyph = k === "M" ? "E" : trap ? "!" : (GLYPH[k] ?? "");
      const cls = ["oo-c", k ? `oo-${k}` : "", trap ? "oo-trap" : "", c === upto && k ? "oo-now" : ""].filter(Boolean).join(" ");
      cells.push(`<span class="${cls}">${glyph}</span>`);
    }
    return cells.join("");
  });
  const style = `grid-template-columns: var(--oo-lab) repeat(${cols}, var(--oo-cell));`;
  return `<div class="oo-grid" style="${style}" role="img" aria-label="Timeline of ${prog.length} instructions over ${cols} cycles">${head.join("")}${rows.join("")}</div>`;
}

/** The rename map and the ROB at the end of cycle `upto`. */
export function state(prog: Instr[], run: Run, upto: number, robSize: number): string {
  const { rat, rob } = stateAt(prog, run, upto);
  const prev = upto > 0 ? stateAt(prog, run, upto - 1).rat : rat.map((_, r) => r);
  const map = rat
    .slice(1)
    .map((p, j) => `<span class="oo-chip${p !== prev[j + 1] ? " oo-changed" : ""}">x${j + 1}→p${p}</span>`)
    .join("");
  const entries = rob
    .map((e) => `<span class="oo-chip oo-rob-${e.status}" title="${STATUS_WORD[e.status]}">${e.index}: ${esc(prog[e.index].op)} <small>${STATUS_WORD[e.status]}</small></span>`)
    .join("");
  const empty = rob.length ? "" : `<span class="oo-empty">empty</span>`;
  return [
    `<div class="oo-panel"><p class="oo-ph">Rename map (architectural → physical)</p><div class="oo-chips">${map}</div></div>`,
    `<div class="oo-panel"><p class="oo-ph">Reorder buffer, head first (${rob.length} of ${robSize})</p><div class="oo-chips">${entries}${empty}</div></div>`,
  ].join("");
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** One or two sentences under the grid: what happened by cycle `upto`, and the totals. */
export function status(key: string, prog: Instr[], run: Run, upto: number, cfg: Config): string {
  const done = run.timing.filter((t) => t.commit >= 0 && t.commit <= upto).length;
  const at = upto >= run.cycles - 1 ? "" : `Cycle ${upto}: ${done} of ${prog.length} committed. `;
  if (key === "miss") {
    const other = simulate(prog, { ...cfg, inOrder: !cfg.inOrder });
    const [ooo, ino] = cfg.inOrder ? [other, run] : [run, other];
    return `${at}Out-of-order issue commits all ${prog.length} instructions in ${ooo.cycles} cycles; in-order issue takes ${ino.cycles}.`;
  }
  if (key === "window") {
    const a = run.timing[0];
    const b = run.timing[prog.length - 1];
    const overlap = b.issue < a.ready;
    const how = overlap
      ? `the second miss starts at cycle ${b.issue}, while the first is still outstanding`
      : b.dispatch >= a.commit
        ? `the second load cannot enter the ROB until the first commits at cycle ${a.commit}, so its miss starts at cycle ${b.issue}`
        : `the second miss starts at cycle ${b.issue}, after the first returns`;
    return `${at}With ${cfg.robSize} ROB entries, ${how}. Total ${run.cycles} cycles.`;
  }
  if (key === "fault" && run.trap) {
    const tr = run.trap;
    const finished = run.timing.filter((t, i) => i > tr.index && t.ready >= 0 && t.ready <= tr.cycle).length;
    const before = tr.index === 1 ? "the one instruction" : `the ${tr.index} instructions`;
    return `${at}The load reaches the ROB head at cycle ${tr.cycle} and traps. ${plural(finished, "younger instruction")} had already finished; all are squashed and the rename map is restored, so the registers hold the results of ${before} before the load and nothing after it.`;
  }
  return `${at}${run.cycles} cycles.`;
}

export interface Props {
  preset?: string;
}

export function render(props: Props): string {
  const key = presetKey(props.preset);
  const p = presets[key];
  const prog = programOf(p);
  const cfg = configFor(key);
  const run = simulate(prog, cfg);
  const upto = run.cycles - 1;
  let control = "";
  if (p.control === "order") {
    control = `<div class="oo-toggle" role="group" aria-label="Issue order"><button type="button" name="ooo" aria-pressed="true" disabled>Out of order</button><button type="button" name="ino" aria-pressed="false" disabled>In order</button></div>`;
  } else if (p.control === "rob") {
    control = `<label class="oo-slider"><span>ROB entries <output name="robv">${cfg.robSize}</output></span><input type="range" name="rob" min="4" max="12" step="1" value="${cfg.robSize}" disabled></label>`;
  }
  return [
    `<figure class="oo" data-preset="${key}">`,
    `<p class="oo-title">${esc(p.title)} <span class="oo-dim">(${cfg.width}-wide, simulated)</span></p>`,
    `<div class="oo-controls"><div class="oo-buttons"><button type="button" name="reset" disabled>Reset</button><button type="button" name="back" disabled aria-label="Back one cycle">◀</button><button type="button" name="step" disabled aria-label="Forward one cycle">▶</button><button type="button" name="play" disabled>Play</button></div>${control}</div>`,
    `<div class="oo-scroll" data-part="grid">${grid(prog, run, upto)}</div>`,
    `<div class="oo-state" data-part="state">${state(prog, run, upto, cfg.robSize)}</div>`,
    `<p class="oo-status" data-part="status" aria-live="polite">${status(key, prog, run, upto, cfg)}</p>`,
    `<figcaption>Each row is one instruction, each column one cycle. D: renamed and placed in the ROB. ·: waiting for an operand. E: executing (orange for a cache miss). ✓: finished, waiting to commit. C: committed in program order.${prog.some((i) => i.fault) ? " ×: squashed. !: the faulting instruction, which traps instead of committing." : ""} The second line of each row shows the instruction after renaming, with physical registers p0 to p${cfg.physRegs - 1} in place of x0 to x7. The model is ${cfg.width}-wide at dispatch, issue and commit; add and addi take 1 cycle, mul 3, a load hit 2 and a miss ${cfg.missLatency}.</figcaption>`,
    `</figure>`,
  ].join("");
}
