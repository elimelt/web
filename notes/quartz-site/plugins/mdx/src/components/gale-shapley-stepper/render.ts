// Markup for the Gale-Shapley stepper. Companies sit in the left column and
// students in the right, each with its preference list (best first). Lines
// between the columns are the pairs held after the current step. The build
// renders the finished run; the client redraws the same parts with these
// functions as the reader steps, swaps the proposing side or edits a list.

import { esc } from "../../shared/format";
import { allStable, companyPartners, preset, run, type Prefs, type Run, type Side, type Stable } from "./model";

export interface Props {
  preset?: string;
}

export interface State {
  presetId: string;
  prefs: Prefs;
  side: Side;
  run: Run;
  stable: Stable[];
  step: number;
}

export function initialState(props: Props = {}): State {
  const p = preset(props.preset);
  const r = run(p.prefs, p.side);
  return { presetId: p.id, prefs: p.prefs, side: p.side, run: r, stable: allStable(p.prefs), step: r.steps.length };
}

/** Recomputes the run and the stable matchings after the lists or the side change; shows the finished run. */
export function recompute(state: State): void {
  state.run = run(state.prefs, state.side);
  state.stable = allStable(state.prefs);
  state.step = state.run.steps.length;
}

const cName = (i: number) => `C${i + 1}`;
const sName = (j: number) => `S${j + 1}`;
const ord = (k: number) => `${k}${k % 10 === 1 && k !== 11 ? "st" : k % 10 === 2 && k !== 12 ? "nd" : k % 10 === 3 && k !== 13 ? "rd" : "th"}`;

/** What the board shows after `step` proposals, in company/student terms. */
interface View {
  /** studentOf[c]: the student holding or held by company c, or -1. */
  studentOf: number[];
  /** Pairs [company, student] that refused each other so far (the receiver said no). */
  refused: Set<string>;
  /** The current step's proposal as [company, student], or null. */
  current: [number, number] | null;
  /** A pair broken by the current step, as [company, student], or null. */
  broken: [number, number] | null;
}

function view(state: State): View {
  const n = state.prefs.comp.length;
  const r = state.run;
  const C = r.side === "C";
  const pair = (prop: number, recv: number): [number, number] => (C ? [prop, recv] : [recv, prop]);
  const studentOf = new Array<number>(n).fill(-1);
  const refused = new Set<string>();
  for (const s of r.steps.slice(0, state.step)) {
    if (s.outcome === "reject") refused.add(pair(s.from, s.to).join());
    if (s.outcome === "trade") refused.add(pair(s.before, s.to).join());
  }
  if (state.step > 0) {
    r.steps[state.step - 1].holder.forEach((p, recv) => {
      if (p < 0) return;
      const [c, s] = pair(p, recv);
      studentOf[c] = s;
    });
  }
  const last = state.step > 0 ? r.steps[state.step - 1] : null;
  return {
    studentOf,
    refused,
    current: last ? pair(last.from, last.to) : null,
    broken: last && last.outcome === "trade" ? pair(last.before, last.to) : null,
  };
}

function chip(state: State, v: View, who: "C" | "S", a: number, k: number, b: number): string {
  const [c, s] = who === "C" ? [a, b] : [b, a];
  const label = who === "C" ? sName(b) : cName(b);
  const cls = ["gs-chip"];
  if (v.studentOf[c] === s) cls.push("gs-held");
  else if (v.refused.has(`${c},${s}`)) cls.push("gs-out");
  if (v.current && v.current[0] === c && v.current[1] === s) cls.push("gs-now");
  const owner = who === "C" ? cName(a) : sName(a);
  const aria = k === 0 ? `${label}, ${owner}'s first choice` : `${label}, ${owner}'s ${ord(k + 1)} choice; move up`;
  return `<button type="button" class="${cls.join(" ")}" data-who="${who}" data-a="${a}" data-k="${k}" aria-label="${esc(aria)}" disabled>${label}</button>`;
}

export function board(state: State): string {
  const n = state.prefs.comp.length;
  const v = view(state);
  const H = n * 10;
  const y = (row: number) => row * 10 + 5;
  const lines: string[] = [];
  const line = (c: number, s: number, cls: string) => `<line class="${cls}" x1="0" y1="${y(c)}" x2="100" y2="${y(s)}" vector-effect="non-scaling-stroke"/>`;
  if (v.broken) lines.push(line(v.broken[0], v.broken[1], "gs-broken"));
  v.studentOf.forEach((s, c) => {
    if (s < 0) return;
    const now = v.current && v.current[0] === c && v.current[1] === s;
    if (!now) lines.push(line(c, s, "gs-pair"));
  });
  if (v.current) {
    const [c, s] = v.current;
    lines.push(line(c, s, v.studentOf[c] === s ? "gs-pair gs-pair-now" : "gs-ask"));
  }
  const studentHeldBy = new Array<number>(n).fill(-1);
  v.studentOf.forEach((s, c) => s >= 0 && (studentHeldBy[s] = c));
  const done = state.step === state.run.steps.length;
  const cells: string[] = [];
  for (let row = 0; row < n; row++) {
    const cFree = v.studentOf[row] < 0 ? " gs-free" : "";
    const sFree = studentHeldBy[row] < 0 ? " gs-free" : "";
    cells.push(
      `<div class="gs-agent gs-left" style="grid-row:${row + 2}"><span class="gs-name${cFree}">${cName(row)}</span><span class="gs-list">${state.prefs.comp[row].map((b, k) => chip(state, v, "C", row, k, b)).join("")}</span></div>`,
      `<div class="gs-agent gs-right" style="grid-row:${row + 2}"><span class="gs-name${sFree}">${sName(row)}</span><span class="gs-list">${state.prefs.stud[row].map((b, k) => chip(state, v, "S", row, k, b)).join("")}</span></div>`,
    );
  }
  const pairs = v.studentOf.map((s, c) => (s >= 0 ? `${cName(c)}–${sName(s)}` : "")).filter(Boolean);
  const aria = `${done ? "Final matching" : `After ${state.step} proposals, held pairs`}: ${pairs.length ? pairs.join(", ") : "none"}.`;
  return `<div class="gs-grid" style="--gs-n:${n}"><span class="gs-col gs-col-c">companies</span><span class="gs-col gs-col-s">students</span><svg class="gs-lines" viewBox="0 0 100 ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(aria)}">${lines.join("")}</svg>${cells.join("")}</div>`;
}

const sideWord = (side: Side, plural = true) => (side === "C" ? (plural ? "companies" : "company") : plural ? "students" : "student");

export function tally(state: State): string {
  const n = state.prefs.comp.length;
  const total = state.run.steps.length;
  let out = `<span>proposals <b>${state.step}</b> of ${total}</span><span>worst case n² − n + 1 = <b>${n * n - n + 1}</b></span>`;
  if (state.step === total) {
    const m = companyPartners(state.run);
    const row = state.stable.find((s) => s.match.join() === m.join());
    if (row) out += `<span>rank sums: companies <b>${row.compRank}</b>, students <b>${row.studRank}</b></span>`;
  }
  return out;
}

export function narration(state: State): string {
  const r = state.run;
  const total = r.steps.length;
  const P = r.side === "C" ? cName : sName;
  const R = r.side === "C" ? sName : cName;
  if (state.step === 0) {
    return `No proposals yet. Every ${sideWord(r.side, false)} is free and will propose down its own list, best first; each ${sideWord(r.side === "C" ? "S" : "C", false)} holds the best offer it has seen.`;
  }
  const s = r.steps[state.step - 1];
  let text = `${P(s.from)} proposes to ${R(s.to)}, its ${ord(s.choice)} choice. `;
  if (s.outcome === "free") text += `${R(s.to)} holds no offer yet, so it holds ${P(s.from)}.`;
  else if (s.outcome === "trade") text += `${R(s.to)} prefers ${P(s.from)} to ${P(s.before)}, which it was holding, so it drops ${P(s.before)} and holds ${P(s.from)}. ${P(s.before)} is free again.`;
  else text += `${R(s.to)} prefers ${P(s.before)}, which it holds, so it rejects ${P(s.from)}.`;
  if (state.step < total) return text;
  const k = state.stable.length;
  text += ` Every ${sideWord(r.side, false)} is now held, so the run stops after ${total} proposals with no blocking pair.`;
  if (k === 1) return text + " These lists have only this one stable matching.";
  const where = r.side === "C" ? "top" : "bottom";
  return text + ` Of the ${k} stable matchings in the table, it is the ${where} row: the best one for every ${sideWord(r.side, false)} and the worst for every ${sideWord(r.side === "C" ? "S" : "C", false)}.`;
}

export function stableTable(state: State): string {
  const n = state.prefs.comp.length;
  const done = state.step === state.run.steps.length;
  const mine = companyPartners(state.run).join();
  const k = state.stable.length;
  const cOpt = state.stable[0]?.match.join();
  const sOpt = state.stable[k - 1]?.match.join();
  const rows = state.stable.map((s) => {
    const key = s.match.join();
    const tags = key === cOpt && key === sOpt ? "either side" : key === cOpt ? "companies" : key === sOpt ? "students" : "";
    const cls = done && key === mine ? ' class="gs-this"' : "";
    return `<tr${cls}><td class="gs-mono">${s.match.map(sName).join(" ")}</td><td>${s.compRank}</td><td>${s.studRank}</td><td class="gs-tag">${tags}</td></tr>`;
  });
  const fact = Array.from({ length: n }, (_, i) => i + 1).reduce((a, b) => a * b, 1);
  return `<p class="gs-table-title">The ${k} stable matching${k === 1 ? "" : "s"} of these lists (out of all ${fact} perfect matchings), with each side's rank sum</p>
<table class="gs-table"><thead><tr><th>partners of C1–C${n}</th><th>company ranks</th><th>student ranks</th><th>found when … propose</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

export function stepLabel(state: State): string {
  return `${state.step} / ${state.run.steps.length}`;
}

export function render(props: Props = {}): string {
  const state = initialState(props);
  const c = state.side === "C";
  return `<figure class="gs" data-preset="${esc(state.presetId)}">
<div class="gs-board" data-part="board">${board(state)}</div>
<p class="gs-tally" data-part="tally">${tally(state)}</p>
<div class="gs-steps">
<button type="button" name="first" aria-label="Back to the start" disabled>⏮</button>
<button type="button" name="prev" aria-label="Previous proposal" disabled>◀</button>
<button type="button" name="next" aria-label="Next proposal" disabled>▶</button>
<button type="button" name="last" aria-label="Finish the run" disabled>⏭</button>
<output name="step">${stepLabel(state)}</output>
<span class="gs-sides" role="group" aria-label="Proposing side"><span class="gs-sides-label">proposers</span>
<button type="button" name="side-C" aria-pressed="${c}" disabled>Companies</button>
<button type="button" name="side-S" aria-pressed="${!c}" disabled>Students</button>
</span>
</div>
<p class="gs-narration" data-part="narration" aria-live="polite">${narration(state)}</p>
<div class="gs-stable" data-part="stable">${stableTable(state)}</div>
<div class="gs-foot">
<p class="gs-key"><span><i class="gs-key-held"></i>held</span><span><i class="gs-key-now"></i>this step</span><span><i class="gs-key-out"></i>refused</span><span>Click a name in a list to move it up one place.</span></p>
<span class="gs-edit"><button type="button" name="shuffle" disabled>Random lists</button><button type="button" name="reset" disabled>Reset</button></span>
</div>
</figure>`;
}
