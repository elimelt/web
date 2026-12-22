// Markup for the four-state net figure: two tri-state drivers share the net N,
// which feeds the AND-OR-INVERT circuit. Every value is computed by model.ts;
// the build renders the default inputs with the controls disabled, and the
// client redraws the same parts after each click.

import { esc } from "../../shared/format";
import { DRIVES, evaluate, explain, show, VALUES, type Drive, type Inputs, type Nets, type V4 } from "./model";

export interface Props {
  d1?: unknown;
  d2?: unknown;
  b?: unknown;
  c?: unknown;
  d?: unknown;
}

const pickDrive = (v: unknown, dflt: Drive): Drive => (DRIVES as string[]).includes(String(v).toLowerCase()) ? (String(v).toLowerCase() as Drive) : dflt;
const pickV4 = (v: unknown, dflt: V4): V4 => (VALUES as string[]).includes(String(v).toLowerCase()) ? (String(v).toLowerCase() as V4) : dflt;

export function initial(props: Props = {}): Inputs {
  return { d1: pickDrive(props.d1, "0"), d2: pickDrive(props.d2, "1"), b: pickV4(props.b, "1"), c: pickV4(props.c, "0"), d: pickV4(props.d, "1") };
}

const wire = (v: V4, d: string) => `<path class="fsn-w fsn-v${v}" d="${d}"/>`;
const tagText = (x: number, y: number, label: string, v: V4, anchor = "start") =>
  `<text class="fsn-tag fsn-t${v}" x="${x}" y="${y}" text-anchor="${anchor}"><tspan class="fsn-nm">${label}</tspan> = ${show(v)}</text>`;

/** A clickable value badge: an SVG button the client enables. */
function badge(key: keyof Inputs, label: string, x: number, y: number, w: number, v: V4, live: boolean): string {
  const attrs = live ? `tabindex="0" aria-disabled="false"` : `tabindex="-1" aria-disabled="true"`;
  const text = label ? `${label} = ${show(v)}` : show(v);
  const what = key === "d1" || key === "d2" ? `Driver ${key[1]} output, now ${show(v)}. Press to cycle 0, 1, Z.` : `Input ${label}, now ${show(v)}. Press to cycle 0, 1, X, Z.`;
  return `<g class="fsn-badge fsn-b${v}" data-key="${key}" role="button" ${attrs} aria-label="${what}"><rect x="${x}" y="${y - 12}" width="${w}" height="24" rx="5"/><text x="${x + w / 2}" y="${y}">${text}</text></g>`;
}

export function schematic(inp: Inputs, nets: Nets, live: boolean): string {
  const parts: string[] = [];
  // drivers and their shared net
  parts.push(`<text class="fsn-lab" x="12" y="24">driver 1</text><text class="fsn-lab" x="12" y="104">driver 2</text>`);
  parts.push(wire(inp.d1, "M46,45 H60"), wire(inp.d2, "M46,125 H60"));
  parts.push(wire(inp.d1, "M90,45 H120 V85"), wire(inp.d2, "M90,125 H120 V85"));
  parts.push(`<path class="fsn-buf" d="M60,30 L90,45 L60,60 Z"/><path class="fsn-buf" d="M60,110 L90,125 L60,140 Z"/>`);
  parts.push(wire(nets.n, "M120,85 H190"), `<circle class="fsn-dot fsn-d${nets.n}" cx="120" cy="85" r="4"/>`);
  parts.push(tagText(128, 78, "N", nets.n));
  // inputs B, C, D
  parts.push(wire(inp.b, "M170,115 H190"), wire(inp.c, "M170,175 H190"), wire(inp.d, "M170,205 H190"));
  // gates
  parts.push(`<path class="fsn-gate" d="M190,70 h25 a30,30 0 0 1 0,60 h-25 Z"/><text class="fsn-gl" x="210" y="104">a1</text>`);
  parts.push(`<path class="fsn-gate" d="M190,160 h25 a30,30 0 0 1 0,60 h-25 Z"/><text class="fsn-gl" x="210" y="194">a2</text>`);
  parts.push(wire(nets.ab, "M245,100 H262 V130 H289"), wire(nets.cd, "M245,190 H262 V160 H289"));
  parts.push(`<path class="fsn-gate" d="M280,115 Q300,145 280,175 Q320,175 335,145 Q320,115 280,115 Z"/><text class="fsn-gl" x="304" y="149">o1</text>`);
  parts.push(wire(nets.o, "M335,145 H348"));
  parts.push(`<path class="fsn-gate" d="M348,131 L373,145 L348,159 Z"/><circle class="fsn-gate" cx="377" cy="145" r="4"/>`);
  parts.push(wire(nets.f, "M381,145 H430"));
  parts.push(tagText(249, 92, "AB", nets.ab), tagText(249, 211, "CD", nets.cd), tagText(316, 110, "O", nets.o), tagText(430, 134, "F", nets.f, "end"));
  // badges last, so they sit on top
  parts.push(badge("d1", "", 12, 45, 34, inp.d1, live), badge("d2", "", 12, 125, 34, inp.d2, live));
  parts.push(badge("b", "B", 116, 115, 54, inp.b, live), badge("c", "C", 116, 175, 54, inp.c, live), badge("d", "D", 116, 205, 54, inp.d, live));
  return parts.join("");
}

/** Table 6-2 of IEEE 1800 for the three driver values, with the current pair marked; each cell sets both drivers. */
export function table(inp: Inputs, live: boolean): string {
  const head = DRIVES.map((v) => `<th scope="col">${show(v)}</th>`).join("");
  const rows = DRIVES.map((a) => {
    const cells = DRIVES.map((b) => {
      const n = evaluate({ ...inp, d1: a, d2: b }).n;
      const on = a === inp.d1 && b === inp.d2;
      return `<td><button type="button" name="pair" value="${a}${b}" class="fsn-c${n}" aria-pressed="${on}" aria-label="driver 1 ${show(a)}, driver 2 ${show(b)}: N = ${show(n)}"${live ? "" : " disabled"}>${show(n)}</button></td>`;
    }).join("");
    return `<tr><th scope="row">${show(a)}</th>${cells}</tr>`;
  }).join("");
  return `<table class="fsn-table"><caption>N for each pair of drivers</caption><thead><tr><th scope="col"><span class="fsn-corner">1 \\ 2</span></th>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

export function notes(inp: Inputs, nets: Nets): string {
  return explain(inp, nets).map((s) => `<li>${esc(s)}</li>`).join("");
}

export function render(props: Props = {}): string {
  const inp = initial(props);
  const nets = evaluate(inp);
  return `<figure class="fsn" data-init="${inp.d1}${inp.d2}${inp.b}${inp.c}${inp.d}" aria-label="Two tri-state drivers on one net feeding an AND-OR-INVERT circuit, evaluated in four-state logic">
<div class="fsn-body">
<svg class="fsn-svg" data-part="svg" viewBox="0 0 440 232" role="group" aria-label="Schematic: drivers 1 and 2 drive net N into AND a1 with B; C and D feed AND a2; a1 and a2 feed OR o1, inverted to F">${schematic(inp, nets, false)}</svg>
<div class="fsn-side" data-part="table">${table(inp, false)}</div>
</div>
<ul class="fsn-notes" data-part="notes" aria-live="polite">${notes(inp, nets)}</ul>
<figcaption>Click a driver's value or an input to cycle it (or focus it and press Enter); the table cells set both drivers at once. Values are computed with the IEEE 1800 resolution table for a wire and the four-state tables for and, or and not. <span class="fsn-key"><i class="fsn-k1"></i>1 <i class="fsn-k0"></i>0 <i class="fsn-kx"></i>X <i class="fsn-kz"></i>Z</span></figcaption>
</figure>`;
}
