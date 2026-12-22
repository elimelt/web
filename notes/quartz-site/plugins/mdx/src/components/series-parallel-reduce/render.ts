// Markup for the series-parallel reduction figure. The build draws the
// opening network with its controls disabled; the client redraws the same
// parts from these functions after every pick, reduction and undo.

import { esc } from "../../shared/format";
import {
  equivalent,
  exprText,
  legalMoves,
  ohmsText,
  parallelCheck,
  presets,
  presetNames,
  seriesCheck,
  type Net,
  type Pt,
  type Res,
  type Seg,
  type Step,
} from "./model";

export interface State {
  preset: string;
  history: Net[];
  steps: Step[];
  selected: string[];
}

export const initialState = (preset: string): State => {
  const key = presets[preset] ? preset : "ladder";
  return { preset: key, history: [presets[key].net], steps: [], selected: [] };
};

export const current = (s: State): Net => s.history[s.history.length - 1];

const f = (n: number): string => String(Math.round(n * 10) / 10);
const line = (cls: string, s: Seg): string => `<line class="${cls}" x1="${f(s[0].x)}" y1="${f(s[0].y)}" x2="${f(s[1].x)}" y2="${f(s[1].y)}"/>`;

function zigzag(body: Seg): { path: string; mid: Pt; vertical: boolean } {
  const [p, q] = body;
  const L = Math.hypot(q.x - p.x, q.y - p.y);
  const ux = (q.x - p.x) / L;
  const uy = (q.y - p.y) / L;
  const nx = -uy;
  const ny = ux;
  const Z = Math.min(44, L - 24);
  const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  const s = { x: mid.x - (ux * Z) / 2, y: mid.y - (uy * Z) / 2 };
  const pts: Pt[] = [p, s];
  for (let i = 0; i < 6; i++) {
    const t = ((i + 0.5) / 6) * Z;
    const a = i % 2 ? -7 : 7;
    pts.push({ x: s.x + ux * t + nx * a, y: s.y + uy * t + ny * a });
  }
  pts.push({ x: mid.x + (ux * Z) / 2, y: mid.y + (uy * Z) / 2 }, q);
  return { path: `M${pts.map((v) => `${f(v.x)} ${f(v.y)}`).join("L")}`, mid, vertical: Math.abs(uy) > Math.abs(ux) };
}

const same = (a: Seg, b: Seg) => a[0].x === b[0].x && a[0].y === b[0].y && a[1].x === b[1].x && a[1].y === b[1].y;

function resistorSvg(net: Net, r: Res, selected: boolean): string {
  const zs = r.bodies.map(zigzag);
  const z = zs[0];
  const nodeName = (id: string) => net.nodes.find((n) => n.id === id)?.label ?? id;
  const label = z.vertical
    ? `<text class="spr-name" x="${f(z.mid.x + 13)}" y="${f(z.mid.y - 3)}">${r.id}</text><text class="spr-val" x="${f(z.mid.x + 13)}" y="${f(z.mid.y + 13)}">${ohmsText(r.ohms)}</text>`
    : `<text class="spr-name" x="${f(z.mid.x)}" y="${f(z.mid.y - 13)}" text-anchor="middle">${r.id}</text><text class="spr-val" x="${f(z.mid.x)}" y="${f(z.mid.y + 22)}" text-anchor="middle">${ohmsText(r.ohms)}</text>`;
  return [
    `<g class="spr-res${selected ? " spr-sel" : ""}" data-id="${r.id}" tabindex="0" role="button" aria-pressed="${selected}" aria-label="${esc(`${r.id}, ${ohmsText(r.ohms)}, between ${nodeName(r.a)} and ${nodeName(r.b)}`)}">`,
    ...r.segs.map((s) => line("spr-hit", s)),
    ...r.segs.filter((s) => !r.bodies.some((b) => same(s, b))).map((s) => line("spr-lead", s)),
    ...zs.map((zz) => `<path class="spr-zig" d="${zz.path}"/>`),
    label,
    `</g>`,
  ].join("");
}

export function svg(state: State): string {
  const net = current(state);
  const pre = presets[state.preset];
  const parts: string[] = [];
  for (const n of net.nodes) for (const w of n.wires) parts.push(line("spr-wire", w));
  for (const r of net.res) parts.push(resistorSvg(net, r, state.selected.includes(r.id)));
  for (const n of net.nodes) {
    if (net.terminals.includes(n.id)) {
      const left = n.at.x < pre.width / 2;
      parts.push(
        `<circle class="spr-term" cx="${n.at.x}" cy="${n.at.y}" r="5"/>`,
        `<text class="spr-tlabel" x="${n.at.x + (left ? -12 : 12)}" y="${n.at.y + 5}" text-anchor="${left ? "end" : "start"}">${n.label}</text>`,
      );
    } else {
      parts.push(
        `<circle class="spr-dot" cx="${n.at.x}" cy="${n.at.y}" r="3.5"/>`,
        `<text class="spr-nlabel" x="${n.at.x - 7}" y="${n.at.y - 8}" text-anchor="end">${n.label}</text>`,
      );
    }
  }
  return `<svg class="spr-svg" viewBox="-30 0 ${pre.width + 50} ${pre.height}" role="group" aria-label="Resistor network between terminals A and B with ${net.res.length} resistors">${parts.join("")}</svg>`;
}

/** The pair line, the two reasons, and whether each button is live. */
export function action(state: State): { pair: string; series: boolean; parallel: boolean; why: string } {
  const net = current(state);
  const picked = state.selected.map((id) => net.res.find((r) => r.id === id)).filter((r): r is Res => Boolean(r));
  if (net.res.length === 1) {
    return { pair: "One resistor left.", series: false, parallel: false, why: "The network is reduced to its equivalent resistance." };
  }
  if (!legalMoves(net).length) {
    return {
      pair: "No legal step.",
      series: false,
      parallel: false,
      why: "No two resistors are in series or in parallel. The five resistors of a bridge cannot be reduced this way; nodal analysis solves the network directly.",
    };
  }
  if (picked.length < 2) {
    return {
      pair: picked.length ? `${picked[0].id} picked.` : "Pick two resistors.",
      series: false,
      parallel: false,
      why: picked.length ? "Pick a second resistor to combine with it." : "Click or tab to a resistor and press Enter to pick it.",
    };
  }
  const [r, s] = picked;
  const sc = seriesCheck(net, r, s);
  const pc = parallelCheck(net, r, s);
  return { pair: `${r.id} and ${s.id}:`, series: sc.ok, parallel: pc.ok, why: sc.ok ? sc.why : pc.ok ? pc.why : `${sc.why} ${pc.why}` };
}

export function steps(state: State): string {
  if (!state.steps.length) return `<li class="spr-none">No reductions yet.</li>`;
  return state.steps
    .map((st) => {
      const [a, b] = st.of;
      const rule = st.kind === "series" ? `${a} + ${b}` : `${a} ∥ ${b}`;
      const where = st.kind === "series" ? `series, node ${st.node} removed` : "parallel";
      return `<li><strong>${st.name}</strong> = ${rule} = ${ohmsText(st.ohms)} <span class="spr-where">(${where})</span></li>`;
    })
    .join("");
}

export function result(state: State): string {
  const net = current(state);
  const target = equivalent(presets[state.preset].net);
  const head = `Nodal analysis of the original network gives <strong>R<sub>AB</sub> = ${ohmsText(target)}</strong>.`;
  if (net.res.length === 1) {
    const r = net.res[0];
    return `${head} The reductions reach ${r.id} = ${ohmsText(r.ohms)} = ${esc(exprText(r.expr))}.`;
  }
  return head;
}

export function render(props: { preset?: string } = {}): string {
  const state = initialState(props.preset ?? "ladder");
  const a = action(state);
  const options = presetNames.map((k) => `<option value="${k}"${k === state.preset ? " selected" : ""}>${presets[k].label}</option>`).join("");
  return `<figure class="series-parallel-reduce" data-preset="${state.preset}" aria-label="Reduce a resistor network two resistors at a time">
<div class="spr-plot" data-part="plot">${svg(state)}</div>
<div class="spr-act">
<span class="spr-pair" data-part="pair">${a.pair}</span>
<button type="button" name="series" disabled>Series</button>
<button type="button" name="parallel" disabled>Parallel</button>
</div>
<p class="spr-why" data-part="why" aria-live="polite">${esc(a.why)}</p>
<ol class="spr-steps" data-part="steps">${steps(state)}</ol>
<p class="spr-result" data-part="result">${result(state)}</p>
<div class="spr-tools">
<label>Network <select name="preset" disabled>${options}</select></label>
<button type="button" name="undo" disabled>Undo</button>
<button type="button" name="restart" disabled>Start over</button>
</div>
<figcaption>Pick two resistors; Series or Parallel becomes available only when the nodes they connect allow it, whatever the drawing suggests. Each reduction replaces the pair with one resistor and is listed above.</figcaption>
</figure>`;
}
