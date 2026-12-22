// Markup for the ASMD chart figure: the chart as SVG with one cycle's path
// highlighted, the circuit's inputs, the control signals with their RTL and
// how many cycles assert each, and the whole trace as a table whose cycle
// numbers select the path drawn. The build renders the first S_calc cycle
// for the note's inputs with the controls disabled; the client redraws the
// same parts from these functions.

import { esc } from "../../shared/format";
import { clampInput, designOf, gcdResult, latency, SIZE, SPECS, trace, type Cycle, type Spec } from "./model";

export interface Props {
  design?: unknown;
  x?: unknown;
  y?: unknown;
}

const f = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
const pts = (p: [number, number][]) => p.map(([x, y]) => `${f(x)},${f(y)}`).join(" ");

/** A filled arrowhead at the last point of a polyline, pointing along its last segment. */
function head(p: [number, number][]): string {
  const [x1, y1] = p[p.length - 2];
  const [x2, y2] = p[p.length - 1];
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const a: [number, number] = [x2 - 7 * ux + 3.5 * uy, y2 - 7 * uy - 3.5 * ux];
  const b: [number, number] = [x2 - 7 * ux - 3.5 * uy, y2 - 7 * uy + 3.5 * ux];
  return `<polygon points="${pts([[x2, y2], a, b])}"/>`;
}

/** Where to write a decision box's 0 or 1 beside the exit it labels. */
function exitLabel(p: [number, number][], exit: number): string {
  const [x0, y0] = p[0];
  const [x1, y1] = p[1];
  let x = x0;
  let y = y0;
  let anchor = "middle";
  if (y1 === y0 && x1 < x0) [x, y, anchor] = [x0 - 5, y0 - 4, "end"];
  else if (y1 === y0 && x1 > x0) [x, y, anchor] = [x0 + 5, y0 - 4, "start"];
  else [x, y, anchor] = [x0 + 5, y0 + 10, "start"];
  return `<text class="asm-exit" x="${f(x)}" y="${f(y)}" text-anchor="${anchor}">${exit}</text>`;
}

function nodeShape(spec: Spec, id: string): string {
  const n = spec.nodes.find((m) => m.id === id)!;
  const [w, h] = SIZE[n.kind];
  const x0 = n.x - w / 2;
  const y0 = n.y - h / 2;
  if (n.kind === "dec") return `<polygon points="${pts([[n.x, y0], [n.x + w / 2, n.y], [n.x, y0 + h], [x0, n.y]])}"/>`;
  const rx = n.kind === "out" ? 12 : n.kind === "conn" ? 10 : 2;
  return `<rect x="${f(x0)}" y="${f(y0)}" width="${w}" height="${h}" rx="${rx}"/>`;
}

function nodeText(spec: Spec, id: string): string {
  const n = spec.nodes.find((m) => m.id === id)!;
  if (n.kind === "state" && n.moore)
    return `<text class="asm-name" x="${n.x}" y="${n.y - 2}" text-anchor="middle">${esc(n.label)}</text><text class="asm-moore" x="${n.x}" y="${n.y + 10}" text-anchor="middle">${esc(n.moore)}</text>`;
  const cls = n.kind === "conn" ? "asm-conn-t" : "asm-name";
  return `<text class="${cls}" x="${n.x}" y="${n.y + 3.5}" text-anchor="middle">${esc(n.label)}</text>`;
}

export function chart(spec: Spec, c: Cycle): string {
  const onNodes = new Set(c.path.map((s) => s.node));
  const onEdges = new Set(c.edges);
  const current = c.path[0].node;
  const edge = (k: number) => {
    const e = spec.edges[k];
    const label = e.exit === undefined ? "" : exitLabel(e.pts, e.exit);
    return `<g class="asm-edge${onEdges.has(k) ? " on" : ""}"><polyline points="${pts(e.pts)}"/>${head(e.pts)}</g>${label}`;
  };
  const order = spec.edges.map((_, k) => k).sort((a, b) => +onEdges.has(a) - +onEdges.has(b));
  const nodes = spec.nodes
    .map((n) => {
      const cls = ["asm-node", `asm-${n.kind}`];
      if (n.id === current) cls.push("cur");
      else if (onNodes.has(n.id)) cls.push(n.kind === "out" ? "fire" : "on");
      return `<g class="${cls.join(" ")}">${nodeShape(spec, n.id)}${nodeText(spec, n.id)}</g>`;
    })
    .join("");
  return `<svg class="asm-svg" viewBox="0 0 ${spec.width} ${spec.height}" role="img" aria-label="${esc(ariaChart(spec, c))}">${order.map(edge).join("")}${nodes}</svg>`;
}

export function ariaChart(spec: Spec, c: Cycle): string {
  const steps = c.path
    .map((s) => {
      const n = spec.nodes.find((m) => m.id === s.node)!;
      if (n.kind === "dec") return `${n.label} = ${s.value}`;
      if (n.kind === "out") return `assert ${n.label}`;
      if (n.kind === "conn") return "";
      return n.label;
    })
    .filter(Boolean);
  return `${spec.title} ASM chart. Cycle ${c.index}: ${steps.join(", ")}, next state ${c.nextState}.`;
}

const dash = "–";

/** Cycles in which each control signal (ready included) is asserted, over the whole run. */
export function counts(spec: Spec, t: Cycle[]): Record<string, number> {
  const out: Record<string, number> = { ready: 0 };
  for (const k of spec.controls) out[k.name] = 0;
  for (const c of t) for (const a of c.asserted) out[a] = (out[a] ?? 0) + 1;
  return out;
}

/** The control signals with their RTL and how many cycles assert each; the selected cycle's are marked. */
export function controls(spec: Spec, t: Cycle[], i: number): string {
  const n = counts(spec, t);
  const c = t[i];
  const rows = [{ name: "ready", rtl: "Moore output of S_idle" }, ...spec.controls]
    .map((k) => `<div class="asm-c${c.asserted.includes(k.name) ? " on" : ""}"><code>${k.name}</code><span>${esc(k.rtl)}</span><span class="asm-n">${n[k.name]}</span></div>`)
    .join("");
  return `<div class="asm-ch"><span>Control signal and RTL</span><span>cycles</span></div>${rows}`;
}

/**
 * The trace, one row per cycle: registers held during the cycle and the
 * signals asserted. The cycle number is a button that selects the row.
 */
export function traceTable(spec: Spec, t: Cycle[], i: number, live = false): string {
  const head = `<thead><tr><th scope="col">Cycle</th><th scope="col">State</th>${spec.regs.map((r) => `<th scope="col"><code>${r}</code></th>`).join("")}<th scope="col">Asserted</th></tr></thead>`;
  const rows = t
    .map((c) => {
      const regs = spec.regs.map((r) => `<td>${c.regs ? c.regs[r] : dash}</td>`).join("");
      const sel = c.index === i;
      const asserted = c.asserted.length ? c.asserted.map((a) => `<code>${a}</code>`).join(" ") : "none";
      return `<tr${sel ? ' class="sel"' : ""}><td><button type="button" name="cycle" value="${c.index}" aria-pressed="${sel}" aria-label="Cycle ${c.index}"${live ? "" : " disabled"}>${c.index}</button></td><td><code>${c.state}</code></td>${regs}<td>${asserted}</td></tr>`;
    })
    .join("");
  return `<table class="asm-trace">${head}<tbody>${rows}</tbody></table>`;
}

/** Latency and result for the inputs, and the other design's latency on the same inputs. */
export function summary(spec: Spec, t: Cycle[], x: number, y: number): string {
  const other = spec.design === "binary" ? "subtractive" : "binary";
  const o = trace(other, x, y);
  return `gcd(${x}, ${y}) = ${gcdResult(t)} after ${latency(t)} cycles from start to ready. The ${other} circuit takes ${latency(o)} on the same inputs.`;
}

function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

// Non-breaking spaces keep each "name = value" pair on one line.
const NB = "\u00a0";
const eq = (name: string, v: number | string) => `${name}${NB}=${NB}${v}`;

export function explain(spec: Spec, t: Cycle[], i: number, x: number, y: number): string {
  const c = t[i];
  const last = t.length - 1;
  if (i === last) return `Back in S_idle with ${eq("ready", 1)} after ${last} cycles: ${eq("a", c.regs!.a)}, which is gcd(${x}, ${y}).`;
  const decisions = c.path
    .filter((s) => s.value !== undefined)
    .map((s) => eq(spec.nodes.find((n) => n.id === s.node)!.label, s.value!));
  const read = c.regs ? ` (read from ${spec.regs.map((r) => eq(r, c.regs![r])).join(", ")})` : "";
  const ctl = c.asserted.filter((s) => s !== "ready");
  const changed = spec.regs.filter((r) => (c.regs ? c.regs[r] !== c.next[r] : ctl.includes("load")));
  const effect = ctl.length
    ? `${list(ctl)} ${ctl.length > 1 ? "are" : "is"} asserted${changed.length ? `, so ${list(changed.map((r) => `${r}${NB}becomes${NB}${c.next[r]}`))} at the clock edge` : ", which leaves every register unchanged"}`
    : "No control signal is asserted and no register changes";
  return `${list(decisions)}${read}. ${effect}; the next state is ${c.nextState}.`;
}

const CAPTIONS: Record<string, string> = {
  subtractive:
    "Simulation of the subtractive GCD circuit for 8-bit inputs, run by following the chart. The chart highlights the path of the selected cycle: its state box, the decisions taken and the asserted conditional output. A dashed box stands for the state of that name drawn elsewhere on the chart. The trace gives the register values held during each cycle; choose a cycle number to show its path.",
  binary:
    "Simulation of the binary GCD circuit, drawn the same way. ≫ and ≪ are shifts by one bit; k counts the common factors of two removed in S_calc and restored in S_shift.",
};

/** The cycle the build shows: the first one in S_calc. */
export const FIRST = 1;

export function render(props: Props = {}): string {
  const design = designOf(props.design);
  const spec = SPECS[design];
  const x = clampInput(props.x, 12);
  const y = clampInput(props.y, 18);
  const t = trace(design, x, y);
  const i = FIRST;
  const field = (name: string, v: number) =>
    `<label><code>${name}</code> = <input type="number" name="${name}" min="1" max="255" step="1" value="${v}" inputmode="numeric" disabled></label>`;
  return `<figure class="asm" data-design="${design}" data-x="${x}" data-y="${y}" aria-label="${esc(spec.title)} ASMD chart and trace">
<div class="asm-body"><div class="asm-chart" data-part="chart">${chart(spec, t[i])}</div>
<div class="asm-panel"><form class="asm-inputs" aria-label="Inputs">${field("x", x)}${field("y", y)}</form>
<p class="asm-sum" data-part="summary" aria-live="polite">${esc(summary(spec, t, x, y))}</p>
<div class="asm-ctrl" data-part="controls">${controls(spec, t, i)}</div></div></div>
<div class="asm-scroll" data-part="trace">${traceTable(spec, t, i)}</div>
<p class="asm-explain" data-part="explain" aria-live="polite">${esc(explain(spec, t, i, x, y))}</p>
<figcaption>${esc(CAPTIONS[design])}</figcaption>
</figure>`;
}
