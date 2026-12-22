// Markup for the priority-inversion figure. The build renders the preset's
// execution bars, the three schedules and the analysis with the controls
// disabled; the client redraws them from these functions after every edit.

import { esc } from "../../shared/format";
import { blocking, cloneTasks, inversion, PRESETS, PROTOCOLS, responseTime, simulate, type Cell, type Protocol, type Run, type Task } from "./model";

export interface Props {
  preset?: unknown;
}

export interface State {
  preset: string;
  tasks: Task[];
  horizon: number;
}

export function initialState(preset: string): State {
  const key = preset in PRESETS ? preset : "pathfinder";
  return { preset: key, tasks: cloneTasks(PRESETS[key].tasks), horizon: PRESETS[key].horizon };
}

export const LEVEL = ["H", "M", "L"];
const PNAME: Record<Protocol, string> = { none: "No protocol", pip: "Priority inheritance", pcp: "Priority ceiling" };

export type Layout = "wide" | "narrow";
export const GEO = {
  wide: { W: 640, label: 74, edLabel: 112, cell: 30, row: 17, edRow: 28 },
  narrow: { W: 360, label: 34, edLabel: 96, cell: 26, row: 17, edRow: 28 },
};

export const editorTop = 22;
export const cellX = (layout: Layout, k: number) => GEO[layout].edLabel + k * GEO[layout].cell;
export const cellY = (layout: Layout, i: number) => editorTop + i * GEO[layout].edRow;

const cellText = (c: Cell) => (c === "AB" ? "A+B" : c);

export function runs(s: State): Record<Protocol, Run> {
  return Object.fromEntries(PROTOCOLS.map((p) => [p, simulate(s.tasks, p, s.horizon)])) as Record<Protocol, Run>;
}

function firstH(run: Run) {
  return run.jobs.find((j) => j.task === 0);
}

function panelTitle(p: Protocol, run: Run, tasks: Task[]): string {
  if (run.deadlock !== null) return `${PNAME[p]}: deadlock at t = ${run.deadlock}`;
  const h = firstH(run);
  if (!h) return PNAME[p];
  const inv = inversion(run, 0).filter((t) => t >= h.release && (h.finish === null || t < h.finish)).length;
  const resp = h.finish === null ? "unfinished" : `response ${h.finish - h.release}`;
  const miss = h.finish === null || h.finish > h.deadline ? ", deadline missed" : "";
  return `${PNAME[p]}: first ${tasks[0].name} job ${resp}, ${inv} inverted${miss}`;
}

export function svg(s: State, layout: Layout, all: Record<Protocol, Run> = runs(s)): string {
  const g = GEO[layout];
  const parts: string[] = [];
  const slotW = (g.W - g.label - 6) / s.horizon;
  // ---- The editor: one bar per task.
  parts.push(`<text class="pip-head" x="0" y="13">Execution of one job (click or drag a cell: no lock, A, B, A+B)</text>`);
  s.tasks.forEach((t, i) => {
    const y = cellY(layout, i);
    parts.push(
      `<text class="pip-tname" x="0" y="${y + 13}">${LEVEL[i]} ${esc(t.name)}</text>`,
      `<text class="pip-tmeta" x="0" y="${y + 24}">every ${t.period}, from ${t.offset}</text>`,
    );
    t.cells.forEach((c, k) => {
      const x = cellX(layout, k);
      parts.push(
        `<g class="pip-cell pip-l-${c || "none"}" data-task="${i}" data-k="${k}" tabindex="0" role="button" aria-label="${LEVEL[i]} ${esc(t.name)}, unit ${k + 1} of ${t.cells.length}: ${c ? `holds ${c === "AB" ? "A and B" : c}` : "no lock"}. Press Enter to change.">`,
        `<rect x="${x + 1}" y="${y + 2}" width="${g.cell - 2}" height="${g.edRow - 6}" rx="3"/>`,
        `<text x="${x + g.cell / 2}" y="${y + 19}" text-anchor="middle">${cellText(c)}</text></g>`,
      );
    });
  });
  // ---- Three schedules.
  let y = cellY(layout, 3) + 10;
  const xOf = (t: number) => g.label + t * slotW;
  for (const p of PROTOCOLS) {
    const run = all[p];
    parts.push(`<text class="pip-head" x="0" y="${y + 12}">${esc(panelTitle(p, run, s.tasks))}</text>`);
    const top = y + 18;
    const h = run.jobs.find((j) => j.task === 0);
    // inversion of H's jobs
    for (const t of inversion(run, 0)) parts.push(`<rect class="pip-inv" x="${xOf(t)}" y="${top}" width="${slotW}" height="${3 * g.row}"/>`);
    for (let i = 0; i < 3; i++) {
      const ry = top + i * g.row;
      parts.push(`<text class="pip-rname" x="${g.label - 6}" y="${ry + g.row - 5}" text-anchor="end">${LEVEL[i]}</text>`, `<line class="pip-base" x1="${g.label}" x2="${xOf(s.horizon)}" y1="${ry + g.row}" y2="${ry + g.row}"/>`);
    }
    run.slots.forEach((sl, t) => {
      for (let i = 0; i < 3; i++) if (sl.blocked[i]) parts.push(`<rect class="pip-blocked" x="${xOf(t) + 1}" y="${top + i * g.row + 5}" width="${slotW - 2}" height="${g.row - 9}"/>`);
      if (sl.task < 0) return;
      const ry = top + sl.task * g.row;
      const boosted = sl.level < sl.task;
      parts.push(
        `<rect class="pip-run pip-t${sl.task}${boosted ? " pip-boost" : ""}" x="${xOf(t) + 0.5}" y="${ry + 2}" width="${slotW - 1}" height="${g.row - 3}"><title>t = ${t}: ${LEVEL[sl.task]} runs${sl.held.length ? ` holding ${sl.held.join(" and ")}` : ""}${boosted ? ` at ${LEVEL[sl.level]}'s priority` : ""}</title></rect>`,
      );
      if (sl.held.length) parts.push(`<text class="pip-lk" x="${xOf(t) + slotW / 2}" y="${ry + g.row - 5}" text-anchor="middle">${sl.held.join("")}</text>`);
    });
    // releases and H's deadlines
    for (const j of run.jobs) {
      const ry = top + j.task * g.row;
      parts.push(`<path class="pip-rel" d="M${xOf(j.release)} ${ry + 1}l-3 -4h6z"/>`);
      if (j.task === 0 && j.deadline <= s.horizon) parts.push(`<line class="pip-dl" x1="${xOf(j.deadline)}" x2="${xOf(j.deadline)}" y1="${ry}" y2="${ry + g.row}"/>`);
    }
    if (run.deadlock !== null) parts.push(`<text class="pip-dead" x="${xOf(run.deadlock) + 3}" y="${top + 1.5 * g.row + 4}">deadlock</text>`);
    void h;
    y = top + 3 * g.row + 6;
  }
  for (let t = 0; t <= s.horizon; t += 5) parts.push(`<text class="pip-tick" x="${xOf(t)}" y="${y + 9}" text-anchor="middle">${t}</text>`);
  const H = y + 14;
  return `<svg class="pip-svg pip-${layout}" viewBox="0 0 ${g.W} ${H}" style="aspect-ratio:${g.W} / ${H}" role="group" aria-label="Editable execution bars for three tasks, and the fixed-priority schedule they produce under no protocol, priority inheritance and the priority ceiling protocol.">${parts.join("")}</svg>`;
}

export function analysis(s: State, all: Record<Protocol, Run> = runs(s)): string {
  const worst = (p: Protocol, i: number) => {
    const rs = all[p].jobs.filter((j) => j.task === i && j.finish !== null).map((j) => j.finish! - j.release);
    return all[p].deadlock !== null ? "deadlock" : rs.length ? String(Math.max(...rs)) : "–";
  };
  const rows = s.tasks
    .map((t, i) => {
      const cells = (["pip", "pcp"] as const)
        .map((p) => {
          const b = blocking(s.tasks, i, p);
          const r = b === null ? null : responseTime(s.tasks, i, b);
          return `<td>${b === null ? "–" : b}</td><td>${b === null ? "–" : r === null ? `&gt; ${t.period}` : r}</td><td class="pip-sim">${worst(p, i)}</td>`;
        })
        .join("");
      return `<tr><th scope="row">${LEVEL[i]} ${esc(t.name)}</th><td>${t.cells.length}</td><td>${t.period}</td>${cells}</tr>`;
    })
    .join("");
  const nested = s.tasks.some((t) => t.cells.includes("AB"));
  return `<table class="pip-table"><thead><tr><th scope="col" rowspan="2">Task</th><th scope="col" rowspan="2">C</th><th scope="col" rowspan="2">T = D</th><th scope="colgroup" colspan="3">Inheritance</th><th scope="colgroup" colspan="3">Ceiling</th></tr><tr><th scope="col">B</th><th scope="col">R bound</th><th scope="col">run</th><th scope="col">B</th><th scope="col">R bound</th><th scope="col">run</th></tr></thead><tbody>${rows}</tbody></table><p class="pip-note">B is the blocking term and R the response-time bound from analysis; "run" is the longest response in the schedules above.${nested ? " With nested critical sections (A+B), inheritance's blocking can chain beyond the simple bound, so none is given." : ""}</p>`;
}

export function render(props: Props = {}): string {
  const s = initialState(String(props.preset ?? "pathfinder"));
  const all = runs(s);
  const opts = Object.entries(PRESETS)
    .map(([k, p]) => `<option value="${k}"${k === s.preset ? " selected" : ""}>${esc(p.label)}</option>`)
    .join("");
  return `<figure class="pip" data-preset="${s.preset}">
<div class="pip-controls"><label>Task set <select name="preset" disabled>${opts}</select></label><button type="button" name="reset" disabled>Reset locks</button></div>
<div class="pip-plot" data-part="plot">${svg(s, "wide", all)}${svg(s, "narrow", all)}</div>
<div class="pip-analysis" data-part="analysis">${analysis(s, all)}</div>
<figcaption>Simulation in unit time slots, fixed priorities H &gt; M &gt; L. Shaded columns are slots in which a lower-priority task runs while H has a job pending; outlined bars run at an inherited priority; hatched slots in a row are a job refused a lock. Triangles mark releases and the short lines H's deadlines.</figcaption>
</figure>`;
}
