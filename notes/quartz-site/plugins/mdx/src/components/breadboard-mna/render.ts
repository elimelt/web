// Markup for the breadboard figure. The board is drawn twice, a wide layout
// with vertical columns and a tall phone layout with the columns turned into
// rows; CSS shows one. Both come from the same state, so the client redraws
// both and either takes clicks.

import { esc } from "../../shared/format";
import {
  closed,
  drops,
  kcl,
  nodeName,
  presets,
  RAIL,
  RESISTOR_VALUES,
  ROWS,
  solve,
  SOURCE_VALUES,
  STRIPS,
  type Hole,
  type Part,
  type Path,
  type Solution,
} from "./model";

export type Mode = "R" | "V" | "check";

export interface State {
  preset: string;
  parts: Part[];
  mode: Mode;
  rValue: number;
  vValue: number;
  pending: Hole | null;
  selected: string | null;
  path: Path;
  node: number | null;
  cursor: Hole;
  status: string;
}

export function initialState(preset: string): State {
  const key = presets[preset] ? preset : "loaded";
  return {
    preset: key,
    parts: presets[key].parts.map((p) => ({ ...p, a: { ...p.a }, b: { ...p.b } })),
    mode: "check",
    rValue: 10,
    vValue: 12,
    pending: null,
    selected: null,
    path: { parts: [], nodes: [] },
    node: null,
    cursor: { node: 0, slot: 0 },
    status: "",
  };
}

// ---- Number formatting: four significant figures, a real minus sign.

export function fmt(x: number, unit: string): string {
  if (!Number.isFinite(x)) return "—";
  if (Math.abs(x) < 5e-10) return `0 ${unit}`;
  const a = Math.abs(x);
  let s: string;
  let u = unit;
  if (a >= 1000 && unit !== "V") {
    s = (x / 1000).toPrecision(4);
    u = `k${unit}`;
  } else if (a < 0.1 && unit === "A") {
    s = (x * 1000).toPrecision(4);
    u = "mA";
  } else s = x.toPrecision(4);
  if (s.includes(".") && !s.includes("e")) s = s.replace(/\.?0+$/, "");
  return `${s.replace("-", "−")} ${u}`;
}

export const ohms = (v: number): string => (v >= 1000 ? `${v / 1000} kΩ` : `${v} Ω`);
export const partValue = (p: Part): string => (p.kind === "R" ? ohms(p.value) : `${p.value} V`);

// ---- Geometry. Two layouts; `pos` gives a hole's center in each.

export type Layout = "wide" | "tall";
export const SIZE: Record<Layout, { w: number; h: number }> = { wide: { w: 640, h: 306 }, tall: { w: 380, h: 456 } };

export function pos(layout: Layout, hole: Hole): { x: number; y: number } {
  if (layout === "wide") {
    return hole.node === RAIL ? { x: 50 + 60 * hole.slot, y: 272 } : { x: 50 + 60 * hole.node, y: 54 + 34 * hole.slot };
  }
  return hole.node === RAIL ? { x: 340, y: 46 + 40 * hole.slot } : { x: 92 + 40 * hole.slot, y: 46 + 40 * hole.node };
}

const r1 = (n: number) => String(Math.round(n * 10) / 10);

function nodeFill(v: number | null, vmax: number): string {
  if (v === null) return "";
  const share = vmax > 0 ? Math.abs(v) / vmax : 0;
  const pct = Math.round(6 + 58 * share);
  const color = v < 0 ? "var(--fig-blue)" : "var(--fig-orange)";
  return ` style="fill: color-mix(in srgb, ${color} ${pct}%, var(--light))"`;
}

function partSvg(layout: Layout, p: Part, sol: Solution, state: State): string {
  const A = pos(layout, p.a);
  const B = pos(layout, p.b);
  const L = Math.hypot(B.x - A.x, B.y - A.y);
  const ux = (B.x - A.x) / L;
  const uy = (B.y - A.y) / L;
  // The label side: the normal that points right, or up for a horizontal part.
  let nx = -uy;
  let ny = ux;
  if (nx < -1e-9 || (Math.abs(nx) < 1e-9 && ny > 0)) {
    nx = -nx;
    ny = -ny;
  }
  if (Math.abs(ux) > 0.9) {
    nx = 0;
    ny = -1;
  }
  const mx = (A.x + B.x) / 2;
  const my = (A.y + B.y) / 2;
  const half = p.kind === "R" ? 15 : 12;
  const s = { x: mx - ux * half, y: my - uy * half };
  const e = { x: mx + ux * half, y: my + uy * half };
  let body: string;
  if (p.kind === "R") {
    const pts = [s];
    for (let k = 0; k < 6; k++) {
      const t = ((k + 0.5) / 6) * 2 * half;
      const a = k % 2 ? -6 : 6;
      pts.push({ x: s.x + ux * t - uy * a, y: s.y + uy * t + ux * a });
    }
    pts.push(e);
    body = `<path class="bb-zig" d="M${pts.map((q) => `${r1(q.x)} ${r1(q.y)}`).join("L")}"/>`;
  } else {
    const plus = { x: mx - ux * 6, y: my - uy * 6 };
    const minus = { x: mx + ux * 6, y: my + uy * 6 };
    body = `<circle class="bb-src" cx="${r1(mx)}" cy="${r1(my)}" r="${half}"/><text class="bb-sign" x="${r1(plus.x)}" y="${r1(plus.y + 4)}" text-anchor="middle">+</text><text class="bb-sign" x="${r1(minus.x)}" y="${r1(minus.y + 4)}" text-anchor="middle">−</text>`;
  }
  const cur = sol.i.get(p.id) ?? 0;
  let arrow = "";
  if (Number.isFinite(cur) && Math.abs(cur) > 1e-9) {
    const dir = cur > 0 ? 1 : -1;
    const at = cur > 0 ? 0.22 : 0.78;
    const cx = A.x + (B.x - A.x) * at;
    const cy = A.y + (B.y - A.y) * at;
    const tx = ux * dir;
    const ty = uy * dir;
    arrow = `<path class="bb-arrow" d="M${r1(cx + tx * 6)} ${r1(cy + ty * 6)}L${r1(cx - tx * 4 - ty * 5)} ${r1(cy - ty * 4 + tx * 5)}L${r1(cx - tx * 4 + ty * 5)} ${r1(cy - ty * 4 - tx * 5)}Z"/>`;
  }
  const off = half + 10;
  const lx = mx + nx * off;
  const ly = my + ny * off;
  const anchor = Math.abs(nx) > 0.5 ? (nx > 0 ? "start" : "end") : "middle";
  const power = sol.p.get(p.id) ?? 0;
  const second = Number.isFinite(cur) ? `${fmt(Math.abs(cur), "A")}, ${fmt(Math.abs(power), "W")}` : "no solution";
  const label =
    anchor === "middle"
      ? `<text class="bb-name" x="${r1(lx)}" y="${r1(ly - 13)}" text-anchor="middle">${p.id} ${esc(partValue(p))}</text><text class="bb-val" x="${r1(lx)}" y="${r1(ly)}" text-anchor="middle">${second}</text>`
      : `<text class="bb-name" x="${r1(lx)}" y="${r1(ly - 3)}" text-anchor="${anchor}">${p.id} ${esc(partValue(p))}</text><text class="bb-val" x="${r1(lx)}" y="${r1(ly + 11)}" text-anchor="${anchor}">${second}</text>`;
  const inPath = state.path.parts.includes(p.id);
  const cls = `bb-part${state.selected === p.id ? " bb-sel" : ""}${inPath ? " bb-inpath" : ""}`;
  const hit = { x1: A.x + (B.x - A.x) * 0.2, y1: A.y + (B.y - A.y) * 0.2, x2: B.x - (B.x - A.x) * 0.2, y2: B.y - (B.y - A.y) * 0.2 };
  const desc = `${p.kind === "R" ? "Resistor" : "Source"} ${p.id}, ${partValue(p)}, from ${nodeName(p.a.node)} to ${nodeName(p.b.node)}: ${second}`;
  return [
    `<g class="${cls}" data-id="${p.id}" tabindex="0" role="button" aria-label="${esc(desc)}">`,
    `<line class="bb-hit" x1="${r1(hit.x1)}" y1="${r1(hit.y1)}" x2="${r1(hit.x2)}" y2="${r1(hit.y2)}"/>`,
    `<line class="bb-lead" x1="${r1(A.x)}" y1="${r1(A.y)}" x2="${r1(s.x)}" y2="${r1(s.y)}"/>`,
    `<line class="bb-lead" x1="${r1(e.x)}" y1="${r1(e.y)}" x2="${r1(B.x)}" y2="${r1(B.y)}"/>`,
    `<circle class="bb-leg" cx="${r1(A.x)}" cy="${r1(A.y)}" r="3"/><circle class="bb-leg" cx="${r1(B.x)}" cy="${r1(B.y)}" r="3"/>`,
    body,
    arrow,
    label,
    `</g>`,
  ].join("");
}

export function board(layout: Layout, state: State, sol: Solution = solve(state.parts)): string {
  const { w, h } = SIZE[layout];
  const vmax = Math.max(0, ...sol.v.map((v) => (v === null ? 0 : Math.abs(v))));
  const out: string[] = [];
  for (let n = 0; n <= RAIL; n++) {
    const first = pos(layout, { node: n, slot: 0 });
    const last = pos(layout, { node: n, slot: n === RAIL ? STRIPS - 1 : ROWS - 1 });
    const x = Math.min(first.x, last.x) - 15;
    const y = Math.min(first.y, last.y) - 15;
    const rw = Math.abs(last.x - first.x) + 30;
    const rh = Math.abs(last.y - first.y) + 30;
    const v = sol.v[n];
    const picked = state.node === n || state.path.nodes.includes(n);
    out.push(`<rect class="bb-node${picked ? " bb-picked" : ""}" data-node="${n}" x="${x}" y="${y}" width="${rw}" height="${rh}" rx="7"${nodeFill(v, vmax)}/>`);
    const text = v === null ? "" : fmt(v, "V");
    if (n === RAIL) {
      const lab = layout === "wide" ? { x: 610, y: 300, a: "end" } : { x: 340, y: 446, a: "middle" };
      out.push(`<text class="bb-volt" x="${lab.x}" y="${lab.y}" text-anchor="${lab.a}">rail${text ? ` ${text}` : ""}</text>`);
    } else if (text) {
      const lab = layout === "wide" ? { x: first.x, y: 26, a: "middle" } : { x: 6, y: first.y + 4, a: "start" };
      out.push(`<text class="bb-volt" x="${lab.x}" y="${lab.y}" text-anchor="${lab.a}">${text}</text>`);
    }
    for (let s = 0; s < (n === RAIL ? STRIPS : ROWS); s++) {
      const c = pos(layout, { node: n, slot: s });
      const cur = state.cursor.node === n && state.cursor.slot === s;
      const pend = state.pending && state.pending.node === n && state.pending.slot === s;
      out.push(`<circle class="bb-hole${pend ? " bb-pending" : ""}" data-node="${n}" data-slot="${s}" cx="${c.x}" cy="${c.y}" r="4"/>`);
      if (cur) out.push(`<circle class="bb-cursor" cx="${c.x}" cy="${c.y}" r="10"/>`);
    }
  }
  for (const p of state.parts) out.push(partSvg(layout, p, sol, state));
  return `<svg class="bb-svg bb-${layout}" viewBox="0 0 ${w} ${h}" role="group" aria-label="Breadboard with ${state.parts.length} parts. Arrow keys move between holes; Enter uses the hole.">
<g class="bb-board" tabindex="0" role="button" aria-label="Breadboard holes">${out.join("")}</g></svg>`;
}

// ---- Readouts.

export function lawText(state: State, sol: Solution = solve(state.parts)): string {
  if (sol.error) return `<p class="bb-err">${esc(sol.error)}</p>`;
  if (state.node !== null) {
    const terms = kcl(state.parts, sol, state.node);
    const v = sol.v[state.node];
    if (!terms.length) return `<p>Nothing is plugged into ${nodeName(state.node)}.</p>`;
    const sum = terms.reduce((a, t) => a + t.out, 0);
    const rows = terms.map((t) => `<span class="bb-term">${t.id} ${t.out >= 0 ? "+" : "−"}${fmt(Math.abs(t.out), "A")}</span>`).join(" ");
    return `<p><strong>KCL at ${nodeName(state.node)}</strong>${v === null ? " (not driven by a source)" : ` (${fmt(v, "V")})`}. Current leaving through each part: ${rows}. <strong>Sum ${fmt(Math.abs(sum) < 1e-9 ? 0 : sum, "A")}</strong>.</p>`;
  }
  if (state.path.parts.length) {
    const d = drops(state.path, sol);
    const sum = d.reduce((a, b) => a + b, 0);
    const walk = state.path.nodes.map((n, k) => (k < state.path.parts.length ? `${nodeName(n)} → ${state.path.parts[k]} → ` : nodeName(n))).join("");
    const terms = d.map((x, k) => `<span class="bb-term">${state.path.parts[k]} ${x >= 0 ? "+" : "−"}${fmt(Math.abs(x), "V")}</span>`).join(" ");
    const tail = closed(state.path)
      ? `<strong>Sum around the loop ${fmt(Math.abs(sum) < 1e-9 ? 0 : sum, "V")}</strong> (KVL).`
      : state.path.parts.length > 1
        ? `Sum so far ${fmt(sum, "V")}, which is V(${nodeName(state.path.nodes[0])}) − V(${nodeName(state.path.nodes[state.path.nodes.length - 1])}). Keep clicking parts until the walk returns to ${nodeName(state.path.nodes[0])}.`
        : "Click a part that shares a node with it to start the walk.";
    return `<p><strong>Walk</strong> ${walk}. Voltage drop across each part: ${terms}. ${tail}</p>`;
  }
  if (state.mode === "check") return `<p class="bb-hint">Click a column or the rail to add up the currents there (KCL), or click parts one after another around a loop to add up the voltage drops (KVL).</p>`;
  return `<p class="bb-hint">Click one hole and then a hole in another column or the rail to plug in a ${state.mode === "R" ? "resistor" : "source, + end first"}. Click a part to select it.</p>`;
}

export function powerText(state: State, sol: Solution = solve(state.parts)): string {
  if (sol.error || !state.parts.length) return "";
  const supplied = state.parts.filter((p) => p.kind === "V").reduce((a, p) => a - (sol.p.get(p.id) ?? 0), 0);
  const absorbed = state.parts.filter((p) => p.kind === "R").reduce((a, p) => a + (sol.p.get(p.id) ?? 0), 0);
  return `Sources deliver ${fmt(supplied, "W")}; resistors absorb ${fmt(absorbed, "W")}.`;
}

export function selText(state: State): string {
  const p = state.parts.find((q) => q.id === state.selected);
  if (!p) return state.status || "No part selected.";
  return state.status || `${p.id}, ${partValue(p)}, selected. The value list sets its value.`;
}

const valueOptions = (values: number[], chosen: number, unit: (v: number) => string) =>
  values.map((v) => `<option value="${v}"${v === chosen ? " selected" : ""}>${unit(v)}</option>`).join("");

export function render(props: { preset?: string } = {}): string {
  const state = initialState(props.preset ?? "loaded");
  const sol = solve(state.parts);
  const radio = (mode: Mode, label: string) =>
    `<label class="bb-mode"><input type="radio" name="mode" value="${mode}"${state.mode === mode ? " checked" : ""} disabled> ${label}</label>`;
  const presetOptions = Object.entries(presets)
    .map(([k, v]) => `<option value="${k}"${k === state.preset ? " selected" : ""}>${esc(v.label)}</option>`)
    .join("");
  return `<figure class="breadboard-mna" aria-label="A breadboard solved by modified nodal analysis">
<form class="bb-bin">
${radio("R", "Resistor")}<select name="rvalue" aria-label="Resistor value" disabled>${valueOptions(RESISTOR_VALUES, state.rValue, ohms)}</select>
${radio("V", "Source")}<select name="vvalue" aria-label="Source voltage" disabled>${valueOptions(SOURCE_VALUES, state.vValue, (v) => `${v} V`)}</select>
${radio("check", "Check KCL and KVL")}
</form>
<div class="bb-plot" data-part="plot">${board("wide", state, sol)}${board("tall", state, sol)}</div>
<div class="bb-law" data-part="law" aria-live="polite">${lawText(state, sol)}</div>
<p class="bb-power" data-part="power">${powerText(state, sol)}</p>
<div class="bb-tools">
<span class="bb-sel-text" data-part="sel" aria-live="polite">${esc(selText(state))}</span>
<button type="button" name="delete" disabled>Delete part</button>
<button type="button" name="clearwalk" disabled>Clear check</button>
<select name="preset" aria-label="Circuit" disabled>${presetOptions}</select>
</div>
<figcaption>Column shading is node voltage relative to the source's − terminal; arrows show the direction of each branch current. Every value is solved from the parts on the board by modified nodal analysis.</figcaption>
</figure>`;
}
