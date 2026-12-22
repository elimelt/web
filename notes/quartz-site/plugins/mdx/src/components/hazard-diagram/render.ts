// Markup for the hazard diagram: an editable listing beside a pipeline diagram
// whose rows line up with the listing's lines, forwarding arcs drawn from the
// producing stage to the consuming EX, and the cycle count. The build renders
// the default listing with every control disabled; the client redraws the
// diagram and the summary from these functions as the reader types or turns a
// forwarding path off.

import { esc, num } from "../../shared/format";
import { DEFAULT_LISTING, parse, schedule, type Forwarding, type Parsed, type Schedule } from "./model";

export interface Props {
  listing?: unknown;
  exmem?: unknown;
  memwb?: unknown;
}

/** Row height in px, shared by the listing's line height and the diagram's rows. */
export const ROW = 26;
/** Height of the cycle-number header above both. */
export const HEAD = 24;
export const CELL = 30;
export const MIN_ROWS = 8;

const flag = (v: unknown) => !(v === false || v === "false" || v === "off");

export const listingOf = (v: unknown): string => (typeof v === "string" && v.trim() ? v.replace(/\\n/g, "\n").replace(/;\s*/g, "\n") : DEFAULT_LISTING);

export const rowsFor = (listing: string): number => Math.max(MIN_ROWS, listing.split("\n").length + 1);

function cell(x: number, y: number, label: string, cls: string): string {
  return `<g class="hazard-diagram-cell ${cls}"><rect x="${x + 1}" y="${y + 3}" width="${CELL - 2}" height="${ROW - 6}" rx="3"/><text x="${x + CELL / 2}" y="${y + ROW / 2}">${label}</text></g>`;
}

export function diagram(p: Parsed, s: Schedule, lines: number): string {
  const cycles = Math.max(s.cycles, 1);
  // room after the last cycle for a "+n" stall count, so the default listing
  // fits the page's content width without a scrollbar
  const width = Math.max(cycles * CELL + 24, 12 * CELL);
  const height = HEAD + lines * ROW + 4;
  const cx = (c: number) => (c - 1) * CELL;
  const y0 = (line: number) => HEAD + line * ROW;
  const parts: string[] = [];
  // cycle header and faint column rules
  for (let c = 1; c <= cycles; c++) {
    parts.push(`<text class="hazard-diagram-cyc" x="${cx(c) + CELL / 2}" y="${HEAD / 2 + 2}">${c}</text>`);
  }
  const arcs: string[] = [];
  p.rowOf.forEach((idx, line) => {
    const y = y0(line);
    if (idx < 0) {
      const err = p.errors.find((e) => e.line === line);
      if (err) parts.push(`<text class="hazard-diagram-err" x="4" y="${y + ROW / 2}">✗ ${esc(err.why)}</text>`);
      return;
    }
    const sl = s.slots[idx];
    for (let c = sl.ifStart; c < sl.idStart; c++) parts.push(cell(cx(c), y, "IF", c === sl.ifStart ? "hazard-diagram-if" : "hazard-diagram-held"));
    for (let c = sl.idStart; c < sl.ex; c++) parts.push(cell(cx(c), y, "ID", c === sl.idStart ? "hazard-diagram-id" : "hazard-diagram-stall"));
    parts.push(cell(cx(sl.ex), y, "EX", "hazard-diagram-ex"));
    parts.push(cell(cx(sl.mem), y, "MEM", "hazard-diagram-mem"));
    parts.push(cell(cx(sl.wb), y, "WB", "hazard-diagram-wb"));
    if (sl.stalls) parts.push(`<text class="hazard-diagram-bub" x="${cx(sl.wb) + CELL + 4}" y="${y + ROW / 2}">+${sl.stalls}</text>`);
    for (const u of sl.uses) {
      // a register-file read is drawn only when the consumer waited for it
      if (u.path === "RF" && !u.waited) continue;
      const pl = s.slots[u.from];
      const pLine = p.rowOf.indexOf(u.from);
      const py = y0(pLine) + ROW / 2;
      const ty = y + ROW / 2;
      let d: string;
      let cls: string;
      let head = "";
      if (u.path === "RF") {
        // written in the first half of WB, read in the second half of ID
        const x1 = cx(pl.wb) + CELL / 2;
        const x2 = cx(sl.ex - 1) + CELL / 2;
        d = `M${x1},${py + ROW / 2 - 3} C${x1},${ty} ${x2},${ty - ROW / 2} ${x2},${ty - ROW / 2 + 3}`;
        cls = "hazard-diagram-rf";
      } else {
        // from the bottom right of the producing stage to the top left of the consuming EX
        const x1 = cx(u.path === "EX/MEM" ? pl.ex : pl.mem) + CELL - 6;
        const y1 = py + ROW / 2 - 3;
        const x2 = cx(sl.ex) + 7;
        const y2 = ty - ROW / 2 + 3;
        d = `M${x1},${y1} C${x1 + 2},${y1 + 8} ${x2 - 2},${y2 - 8} ${x2},${y2}`;
        head = `<polygon points="${x2 - 3.5},${y2 - 5} ${x2 + 3},${y2 - 4} ${x2},${y2 + 1}"/>`;
        cls = u.path === "EX/MEM" ? "hazard-diagram-exmem" : "hazard-diagram-memwb";
      }
      const key = u.path === "EX/MEM" ? "exmem" : u.path === "MEM/WB" ? "memwb" : "";
      const label = `x${u.reg} from line ${pLine + 1} to line ${line + 1} via ${u.path === "RF" ? "the register file" : u.path}`;
      arcs.push(
        `<g class="hazard-diagram-arc ${cls}"${key ? ` data-path="${key}"` : ""}><title>${esc(label)}${key ? ". Click to turn this path off." : ""}</title><path class="hazard-diagram-hit" d="${d}"/><path d="${d}"/>${head}</g>`,
      );
    }
  });
  return `<svg class="hazard-diagram-svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(ariaSummary(p, s))}">${parts.join("")}${arcs.join("")}</svg>`;
}

function ariaSummary(p: Parsed, s: Schedule): string {
  if (!p.instrs.length) return "Empty pipeline diagram";
  const stalls = s.slots.map((sl, i) => (sl.stalls ? `instruction ${i + 1} stalls ${sl.stalls}` : "")).filter(Boolean);
  return `Pipeline diagram, ${p.instrs.length} instructions in ${s.cycles} cycles${stalls.length ? `; ${stalls.join(", ")}` : "; no stalls"}`;
}

export function summary(p: Parsed, s: Schedule, f: Forwarding): string {
  if (!p.instrs.length) return "Type RV32I instructions, one per line.";
  const n = p.instrs.length;
  const full = schedule(p.instrs, { exmem: true, memwb: true }).cycles;
  const none = schedule(p.instrs, { exmem: false, memwb: false }).cycles;
  const which = f.exmem && f.memwb ? "both forwarding paths" : f.exmem ? "EX/MEM forwarding only" : f.memwb ? "MEM/WB forwarding only" : "no forwarding";
  return `<strong>${s.cycles} cycles</strong> for ${n} instruction${n === 1 ? "" : "s"} with ${which}: ${s.stalls} stall cycle${s.stalls === 1 ? "" : "s"}, CPI ${num(s.cpi, 2)} (cycles − 4, over ${n}). Both paths: ${full} cycles; none: ${none}.`;
}

export function toggles(f: Forwarding): string {
  return `<button type="button" name="exmem" class="hazard-diagram-key hazard-diagram-exmem" aria-pressed="${f.exmem}" disabled><svg width="22" height="10" aria-hidden="true"><path d="M1,5 H21"/></svg>EX/MEM path</button><button type="button" name="memwb" class="hazard-diagram-key hazard-diagram-memwb" aria-pressed="${f.memwb}" disabled><svg width="22" height="10" aria-hidden="true"><path d="M1,5 H21"/></svg>MEM/WB path</button><span class="hazard-diagram-key hazard-diagram-rf"><svg width="22" height="10" aria-hidden="true"><path d="M1,5 H21"/></svg>register file</span>`;
}

export function render(props: Props = {}): string {
  const listing = listingOf(props.listing);
  const f: Forwarding = { exmem: flag(props.exmem), memwb: flag(props.memwb) };
  const p = parse(listing);
  const s = schedule(p.instrs, f);
  const rows = rowsFor(listing);
  return `<figure class="hazard-diagram" aria-label="Editable RV32I listing and its five-stage pipeline diagram">
<div class="hazard-diagram-paths" role="group" aria-label="Forwarding paths; press to turn one off or on">${toggles(f)}</div>
<div class="hazard-diagram-grid" style="--hazard-diagram-row:${ROW}px;--hazard-diagram-head:${HEAD}px">
<label class="hazard-diagram-editor"><span class="hazard-diagram-head">Listing</span><textarea name="listing" rows="${rows}" spellcheck="false" autocomplete="off" autocapitalize="off" wrap="off" aria-label="RV32I listing, one instruction per line" disabled>${esc(listing)}</textarea></label>
<div class="hazard-diagram-scroll" data-part="diagram">${diagram(p, s, rows)}</div>
</div>
<p class="hazard-diagram-summary" data-part="summary" aria-live="polite">${summary(p, s, f)}</p>
<figcaption>Edit the listing; the diagram is recomputed as you type. Dashed IF and ID cells are cycles an instruction is held while the hazard unit waits for an operand, and +n counts them. Arcs show where each operand comes from; click an arc or a path above to turn that forwarding path off. Supported: R-type and immediate ALU instructions, loads, stores, <code>lui</code>, <code>auipc</code> and <code>nop</code>; branches are left out.</figcaption>
</figure>`;
}
