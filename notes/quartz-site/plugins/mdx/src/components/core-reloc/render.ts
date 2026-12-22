// Markup for the CO-RE relocation figure. The program's field reads are shown
// as code whose field names are buttons. The struct the chosen field belongs
// to is drawn twice to one byte scale: as the program was compiled (the
// vmlinux.h made from Linux 6.18) and as Ubuntu's 6.8 BTF lays it out. A line
// joins the chosen member to the member of the same name in 6.8, found by
// libbpf's name search, or ends at nothing when 6.8 has no such member; the
// readout gives the access strings and the immediate libbpf patches. Every
// offset is computed by model.ts from the two kernels' BTF member lists.

import { esc } from "../../shared/format";
import { DATA } from "./data";
import { CODE, RELOS, codeText, flatten, hex, reloFor, relocateField, structIn, type Leaf, type Result } from "./model";

export interface Props {
  /** The member selected when the page loads, one the program reads (default total_vm). */
  field?: string;
  caption?: string;
}

export interface State {
  struct: string;
  field: string;
}

export function stateFrom(props: Props): State {
  const relo = RELOS.find((r) => r.field === props.field) ?? RELOS.find((r) => r.field === "total_vm")!;
  return { struct: relo.struct, field: relo.field };
}

const int = (n: number): string => n.toLocaleString("en-US");

// ---- code ------------------------------------------------------------------

/** The program's reads, each relocated field a button. */
export function codeHtml(s: State): string {
  const lines = CODE.map((line) => {
    const parts = line.map((p) => {
      if (typeof p === "string") return esc(p);
      const r = RELOS[p];
      const on = r.struct === s.struct && r.field === s.field;
      return `<button type="button" class="cor-tok" data-struct="${r.struct}" data-field="${r.field}" aria-pressed="${on}" aria-label="${esc(`${r.struct}.${r.field}, relocation ${r.n}`)}" disabled>${esc(r.field)}</button>`;
    });
    return `<code class="cor-line" aria-label="${esc(codeText(line))}">${parts.join("")}</code>`;
  });
  return lines.join("");
}

// ---- the two layouts ---------------------------------------------------------

export const W = 600;
const L = 6;
const R = 6;
const BAR = 22;
const Y1 = 22; // top of the compiled bar
const Y2 = 108; // top of the 6.8 bar
export const H = Y2 + BAR + 22;

/** Byte-to-x for a struct: both layouts share one scale, set by the larger. */
export function scale(struct: string): (byte: number) => number {
  const max = Math.max(structIn("6.18", struct).size, structIn("6.8", struct).size);
  return (b: number) => L + (b / max) * (W - L - R);
}

const f1 = (v: number): string => v.toFixed(1);

function cells(leaves: Leaf[], x: (b: number) => number, y: number, prog: Set<string>, hit: string | null): string {
  const out: string[] = [];
  leaves.forEach((l, i) => {
    const x0 = x(l.offset);
    const w = Math.max(x(l.offset + l.size) - x0, 0.6);
    out.push(`<rect class="cor-cell cor-c${i % 2}" x="${f1(x0)}" y="${y}" width="${f1(w)}" height="${BAR}"/>`);
  });
  // The program's other fields in this struct, then the chosen one on top.
  for (const l of leaves) {
    if (!prog.has(l.name) || l.name === hit) continue;
    out.push(`<rect class="cor-prog" x="${f1(x(l.offset))}" y="${y}" width="${f1(Math.max(x(l.offset + l.size) - x(l.offset), 2))}" height="${BAR}"/>`);
  }
  const h = hit === null ? undefined : leaves.find((l) => l.name === hit);
  if (h) {
    const x0 = x(h.offset);
    out.push(`<rect class="cor-hit" x="${f1(x0 - 0.5)}" y="${y - 3}" width="${f1(Math.max(x(h.offset + h.size) - x0, 3) + 1)}" height="${BAR + 6}" rx="1"/>`);
  }
  return out.join("");
}

/** A label beside x that stays inside the drawing. */
function label(x: number, y: number, text: string, cls: string): string {
  const right = x > W * 0.62;
  return `<text class="${cls}" x="${f1(right ? x - 5 : x + 5)}" y="${y}" text-anchor="${right ? "end" : "start"}">${esc(text)}</text>`;
}

export function layoutSvg(s: State): string {
  const x = scale(s.struct);
  const local = structIn("6.18", s.struct);
  const target = structIn("6.8", s.struct);
  const lLeaves = flatten(local.members);
  const tLeaves = flatten(target.members);
  const prog = new Set(RELOS.filter((r) => r.struct === s.struct).map((r) => r.field));
  const r = relocateField(s.struct, s.field, "6.8");
  const out: string[] = [
    `<svg class="cor-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(ariaText(s, r))}">`,
    `<text class="cor-rowlabel" x="${L}" y="${Y1 - 7}">${esc(`as compiled (Linux 6.18 BTF): ${int(local.size)} B, ${lLeaves.length} members`)}</text>`,
    `<g class="cor-pick" data-part="pick">${cells(lLeaves, x, Y1, prog, s.field)}</g>`,
    cells(tLeaves, x, Y2, prog, r.spec ? s.field : null),
    `<text class="cor-rowlabel" x="${L}" y="${Y2 + BAR + 16}">${esc(`Ubuntu 6.8.0-155 BTF: ${int(target.size)} B, ${tLeaves.length} members`)}</text>`,
  ];
  const x1 = x(r.local.offset);
  const y1 = Y1 + BAR + 3;
  const y2 = Y2 - 3;
  out.push(label(x1, Y1 + BAR + 17, `${s.field} at ${int(r.local.offset)}`, "cor-off"));
  if (r.spec) {
    const x2 = x(r.spec.offset);
    out.push(`<path class="cor-link" d="M${f1(x1)},${y1} C${f1(x1)},${y1 + 30} ${f1(x2)},${y2 - 30} ${f1(x2)},${y2}"/>`);
    out.push(label(x2, Y2 - 9, `${s.field} at ${int(r.spec.offset)}`, "cor-off"));
  } else {
    const ym = (y1 + y2) / 2;
    out.push(`<path class="cor-link cor-dead" d="M${f1(x1)},${y1} L${f1(x1)},${f1(ym)}"/>`);
    out.push(`<path class="cor-x" d="M${f1(x1 - 5)},${f1(ym - 5)} L${f1(x1 + 5)},${f1(ym + 5)} M${f1(x1 + 5)},${f1(ym - 5)} L${f1(x1 - 5)},${f1(ym + 5)}"/>`);
    out.push(label(x1 + 4, ym + 4, `no member named ${s.field}`, "cor-off cor-miss"));
  }
  out.push(`</svg>`);
  return out.join("");
}

function ariaText(s: State, r: Result): string {
  const where = r.spec ? `at byte ${r.spec.offset} in Ubuntu 6.8` : "missing from Ubuntu 6.8";
  return `struct ${s.struct} as compiled and as Ubuntu 6.8 lays it out, to scale; ${s.field} is at byte ${r.local.offset} as compiled and ${where}`;
}

// ---- readout -----------------------------------------------------------------

const imm = (r: Result, n: number): string => (r.relo.kind === "field_exists" ? String(n) : `${int(n)} (${hex(n)})`);

export function readoutHtml(s: State): string {
  const r = relocateField(s.struct, s.field, "6.8");
  const own = reloFor(s.struct, s.field);
  const insn = own ? `instruction ${own.insn}, <code>${own.reg} = imm</code>` : `a read of <code>${esc(s.field)}</code> (not in the program)`;
  const anon = r.local.match.hops.length > 1 ? ", inside an anonymous member" : "";
  const searched = `${int(r.match.compared)} member name${r.match.compared === 1 ? "" : "s"} compared`;
  const after = r.spec
    ? `<code>${r.spec.spec}</code>, byte ${int(r.spec.offset)}; ${searched}`
    : `no match after ${searched}`;
  const patched = Number.isNaN(r.imm) ? "the load fails at this instruction" : imm(r, r.imm);
  const kind = r.relo.kind === "field_exists" ? "field_exists" : "byte_off";
  return (
    `<div class="cor-grid">` +
    `<span class="cor-k">Relocated</span><span>${insn}, ${kind}</span>` +
    `<span class="cor-k">As compiled</span><span><code>${r.local.spec}</code>, byte ${int(r.local.offset)}${anon}; imm = ${imm(r, r.before)}</span>` +
    `<span class="cor-k">Ubuntu 6.8</span><span>${after}; imm = <b>${patched}</b></span>` +
    `</div>`
  );
}

// ---- member picker -----------------------------------------------------------

export function optionsHtml(s: State): string {
  const prog = new Set(RELOS.filter((r) => r.struct === s.struct).map((r) => r.field));
  return flatten(structIn("6.18", s.struct).members)
    .map((l) => `<option value="${esc(l.name)}"${l.name === s.field ? " selected" : ""}>${esc(l.name)}${prog.has(l.name) ? " (read by the program)" : ""}, byte ${int(l.offset)}</option>`)
    .join("");
}

// ---- figure --------------------------------------------------------------------

export function render(props: Props): string {
  const s = stateFrom(props);
  const caption =
    props.caption ??
    `libbpf's CO-RE relocation of the field reads in core.bpf.c, compiled against a vmlinux.h from Linux 6.18, for Ubuntu's 6.8 kernel. Each bar is a struct to scale, its members as alternating cells; the program's fields are marked. Offsets are computed from the member lists of the two kernels' BTF (${int(DATA.kernels["6.18"].bytes)} and ${int(DATA.kernels["6.8"].bytes)} bytes); the tests check them against libbpf's relocation log for each kernel.`;
  return `<figure class="cor" data-state="${esc(JSON.stringify(s))}">
<div class="cor-code" data-part="code">${codeHtml(s)}</div>
<div class="cor-plot" data-part="plot">${layoutSvg(s)}</div>
<label class="cor-member"><span>Any member of <code data-part="struct">struct ${esc(s.struct)}</code></span><select name="member" disabled>${optionsHtml(s)}</select></label>
<div class="cor-readout" data-part="readout" aria-live="polite">${readoutHtml(s)}</div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}
