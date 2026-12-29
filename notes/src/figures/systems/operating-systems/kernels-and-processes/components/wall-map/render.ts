// Markup for the wall map: the parts in two rows, the disk under its driver,
// and the road that one read takes through them.

import { MOVABLE, PARTS, START, entries, reach, read, switches, type Part, type Reach, type Region, type Space, type State } from "./model.ts";

export const NAME: Record<Region | "kernel", string> = {
  program: "Your program",
  fs: "File system",
  driver: "Disk driver",
  net: "Network",
  core: "Scheduler, paging, messages",
  kernel: "kernel",
};

export const status = (r: Reach): string => (r === "pointer" ? "hit by a pointer" : r === "disk" ? "hit by the disk" : "out of reach");
const times = (n: number): string => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
const lower = (r: Space): string => (r === "kernel" ? "kernel" : NAME[r].toLowerCase());

export function roadHtml(s: State): string {
  return read(s)
    .map((step) => {
      const inside = step.in === "kernel" ? step.runs.map((p) => NAME[p].toLowerCase()).join(", ") : "";
      const label = inside ? `kernel: ${inside}` : lower(step.in);
      return `<li class="${step.in === "kernel" ? "wm-in" : "wm-out"}">${label}${step.switches ? " <b>switch</b>" : ""}</li>`;
    })
    .join("");
}

export function readout(s: State): string {
  const steps = read(s);
  const hit = Object.values(reach(s)).filter(Boolean).length;
  const n = switches(steps);
  const cost = `This read enters the kernel ${times(entries(steps))} and ${n ? `switches to another process ${times(n)}` : "never switches to another process"}.`;
  const harm = hit === 1 ? `The bug can overwrite only the ${lower(s.bug === "program" ? "program" : s.bug).replace("your ", "")}.` : `The bug can overwrite ${hit === 5 ? "everything" : `${hit} of the 5 parts`}.`;
  return `${cost} ${harm}`;
}

const box = (s: State, r: Region): string => {
  const hit = reach(s)[r];
  const tag = r === s.bug ? `<b class="wm-bug" data-part="bug-${r}">bug</b>` : `<b class="wm-bug" data-part="bug-${r}" hidden>bug</b>`;
  const inner = `<span class="wm-name">${NAME[r]}</span>${r === "core" ? "" : tag}<span class="wm-status" data-part="status-${r}">${status(hit)}</span>`;
  const cls = `wm-box wm-${r}${hit ? ` wm-hit-${hit}` : ""}`;
  if (r === "program" || r === "core") return `<div class="${cls}" data-part="box-${r}">${inner}</div>`;
  const out = s.out.includes(r);
  return `<button type="button" class="${cls}" name="box-${r}" data-out="${out}" disabled>${inner}<span class="wm-move" data-part="move-${r}">${move(out)}</span></button>`;
};

export const move = (out: boolean): string => (out ? "↓ put back" : "↑ move out");

const radio = (s: State, p: Part): string =>
  `<label><input type="radio" name="bug" value="${p}"${p === s.bug ? " checked" : ""} disabled> ${NAME[p].toLowerCase()}</label>`;

export function render(s: State = START): string {
  return `<fieldset class="wm-bugs"><legend>The bug is in</legend>${PARTS.map((p) => radio(s, p)).join("")}</fieldset>
<div class="wm-map">
<span class="wm-row wm-row-out">processes</span><span class="wm-row wm-row-in">kernel</span>
<div class="wm-kernel" aria-hidden="true"></div>
${box(s, "program")}${MOVABLE.map((p) => box(s, p)).join("")}${box(s, "core")}
<div class="wm-disk"><i aria-hidden="true"></i><span>Disk</span><label><input type="checkbox" name="iommu"${s.iommu ? " checked" : ""} disabled> IOMMU</label></div>
</div>
<div class="wm-road"><span>One read</span><ol data-part="road">${roadHtml(s)}</ol></div>
<p class="wm-readout" data-part="readout" aria-live="polite">${readout(s)}</p>`;
}
