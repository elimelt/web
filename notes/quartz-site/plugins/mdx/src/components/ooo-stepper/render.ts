// Markup for the out-of-order timeline figure, a static figure: the build
// runs the model and draws every cycle of each run the preset names, on a
// shared cycle axis so that runs of different length line up. A run that
// traps also gets the rename map and the reorder buffer in the cycle before
// the trap and in the trap cycle, side by side. No script loads.

import { esc } from "../../shared/format";
import { asm, cell, presetKey, presets, programOf, simulate, stateAt, type Config, type Instr, type Run } from "./model";

const GLYPH: Record<string, string> = { D: "D", wait: "·", E: "E", done: "✓", C: "C", X: "×" };
const STATUS_WORD = { wait: "waiting", exec: "executing", done: "done" } as const;

export function configFor(key: string, over: Partial<Config> = {}): Config {
  return { ...presets[key].config, ...over };
}

/** One labelled run: a row per instruction, one column per cycle up to `cols`. */
export function grid(prog: Instr[], run: Run, cols: number, label: string): string {
  const head = [`<span class="oo-h oo-lab">instruction / renamed</span>`];
  for (let c = 0; c < cols; c++) head.push(`<span class="oo-h">${c}</span>`);
  const rows = prog.map((ins, i) => {
    const t = run.timing[i];
    const tags = `${ins.miss ? ' <span class="oo-tag">miss</span>' : ""}${ins.fault ? ' <span class="oo-tag oo-tag-f">faults</span>' : ""}`;
    const cells = [`<span class="oo-lab"><span class="oo-l1"><code>${esc(asm(ins))}</code>${tags}</span><code class="oo-ren">${esc(asm(ins, t))}</code></span>`];
    for (let c = 0; c < cols; c++) {
      let k: string = c < run.cycles ? cell(t, c) : "";
      if (k === "E" && ins.miss) k = "M";
      const trap = k === "X" && run.trap !== null && run.trap.index === i;
      const glyph = k === "M" ? "E" : trap ? "!" : (GLYPH[k] ?? "");
      const cls = ["oo-c", k ? `oo-${k}` : "", trap ? "oo-trap" : ""].filter(Boolean).join(" ");
      cells.push(`<span class="${cls}">${glyph}</span>`);
    }
    return cells.join("");
  });
  const style = `grid-template-columns: var(--oo-lab) repeat(${cols}, var(--oo-cell));`;
  const end = run.trap ? `trap at cycle ${run.trap.cycle}` : `${run.cycles} cycles`;
  return [
    `<p class="oo-run"><span>${esc(label)}</span> <b>${end}</b></p>`,
    `<div class="oo-scroll"><div class="oo-grid" style="${style}" role="img" aria-label="${esc(`${label}: timeline of ${prog.length} instructions, ${end}`)}">${head.join("")}${rows.join("")}</div></div>`,
  ].join("");
}

/** The rename map and the ROB at the end of cycle c; map entries that differ from `other` are marked. */
export function snapshot(prog: Instr[], run: Run, c: number, robSize: number, other: number[], title: string): string {
  const { rat, rob } = stateAt(prog, run, c);
  const map = rat
    .slice(1)
    .map((p, j) => `<span class="oo-chip${p !== other[j + 1] ? " oo-changed" : ""}">x${j + 1}→p${p}</span>`)
    .join("");
  const entries = rob
    .map((e) => `<span class="oo-chip oo-rob-${e.status}">${e.index}: ${esc(prog[e.index].op)} <small>${STATUS_WORD[e.status]}</small></span>`)
    .join("");
  const empty = rob.length ? "" : `<span class="oo-empty">empty</span>`;
  return [
    `<div class="oo-snap">`,
    `<p class="oo-st">${esc(title)}</p>`,
    `<p class="oo-ph">Rename map</p><div class="oo-chips">${map}</div>`,
    `<p class="oo-ph">Reorder buffer, head first (${rob.length} of ${robSize})</p><div class="oo-chips">${entries}${empty}</div>`,
    `</div>`,
  ].join("");
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** One or two sentences under the runs, computed from them. */
export function status(key: string, prog: Instr[], runs: Run[], cfgs: Config[]): string {
  const run = runs[0];
  if (key === "miss") {
    const ooo = runs[cfgs.findIndex((c) => !c.inOrder)];
    const ino = runs[cfgs.findIndex((c) => c.inOrder)];
    const during = run.timing.filter((t, i) => i > 0 && t.ready >= 0 && t.ready <= run.timing[0].ready).length;
    return `Out-of-order issue commits all ${prog.length} instructions in ${ooo.cycles} cycles and in-order issue in ${ino.cycles}. Out of order, ${plural(during, "instruction")} finish while the load is still missing.`;
  }
  if (key === "window") {
    return runs
      .map((r, k) => {
        const a = r.timing[0];
        const b = r.timing[prog.length - 1];
        const how =
          b.issue < a.ready
            ? `the second miss starts at cycle ${b.issue}, while the first is still outstanding`
            : `the second load enters the ROB at cycle ${b.dispatch}, after the first commits, and its miss starts at cycle ${b.issue}`;
        return `With ${cfgs[k].robSize} ROB entries, ${how}.`;
      })
      .join(" ");
  }
  if (run.trap) {
    const tr = run.trap;
    const finished = run.timing.filter((t, i) => i > tr.index && t.ready >= 0 && t.ready <= tr.cycle).length;
    const before = tr.index === 1 ? "the one instruction" : `the ${tr.index} instructions`;
    return `The load reaches the ROB head at cycle ${tr.cycle} and traps. ${plural(finished, "younger instruction")} had already finished; all are squashed and the rename map is restored, so the registers hold the results of ${before} before the load and nothing after it.`;
  }
  return `${run.cycles} cycles.`;
}

export interface Props {
  preset?: string;
}

export function render(props: Props): string {
  const key = presetKey(props.preset);
  const p = presets[key];
  const prog = programOf(p);
  const cfgs = p.variants.map((v) => configFor(key, v.over));
  const runs = cfgs.map((c) => simulate(prog, c));
  const cols = Math.max(...runs.map((r) => r.cycles));
  const grids = runs.map((r, k) => grid(prog, r, cols, p.variants[k].label)).join("");
  const run = runs[0];
  let snaps = "";
  if (runs.length === 1 && run.trap) {
    const c = run.trap.cycle;
    const before = stateAt(prog, run, c - 1).rat;
    const after = stateAt(prog, run, c).rat;
    snaps = `<div class="oo-state">${snapshot(prog, run, c - 1, cfgs[0].robSize, after, `End of cycle ${c - 1}, before the trap`)}${snapshot(prog, run, c, cfgs[0].robSize, before, `End of cycle ${c}, after the trap`)}</div>`;
  }
  const cfg = cfgs[0];
  return [
    `<figure class="oo" data-preset="${key}">`,
    `<p class="oo-title">${esc(p.title)} <span class="oo-dim">(${cfg.width}-wide, simulated)</span></p>`,
    grids,
    snaps,
    `<p class="oo-status">${status(key, prog, runs, cfgs)}</p>`,
    `<figcaption>Each row is one instruction, each column one cycle. D: renamed and placed in the ROB. ·: waiting for an operand. E: executing (orange for a cache miss). ✓: finished, waiting to commit. C: committed in program order.${prog.some((i) => i.fault) ? " ×: squashed. !: the faulting instruction, which traps instead of committing. Highlighted map entries are the ones the trap changes back." : ""} The second line of each row shows the instruction after renaming, with physical registers p0 to p${cfg.physRegs - 1} in place of x0 to x7. The model is ${cfg.width}-wide at dispatch, issue and commit; add and addi take 1 cycle, mul 3, a load hit 2 and a miss ${cfg.missLatency}.</figcaption>`,
    `</figure>`,
  ].join("");
}
