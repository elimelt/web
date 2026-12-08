// Markup for the ASMD stepper: the chart as SVG with the current cycle's path
// highlighted, and a panel with the registers, status signals and control
// signals of that cycle. The build renders cycle 0 with the controls
// disabled; the client redraws the same parts from these functions.

import { esc } from "../../shared/format";
import { clampInput, designOf, SIZE, SPECS, trace, type Cycle, type Spec } from "./model";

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

export function panel(spec: Spec, t: Cycle[], i: number): string {
  const c = t[i];
  const regs = spec.regs
    .map((r) => {
      const now = c.regs ? String(c.regs[r]) : dash;
      const nxt = c.asserted.includes("load") || c.regs ? String(c.next[r]) : dash;
      const changed = c.regs ? c.regs[r] !== c.next[r] : c.asserted.includes("load");
      return `<code>${r}</code><span>${now}</span><span${changed ? ' class="chg"' : ""}>${nxt}</span>`;
    })
    .join("");
  const status = spec.status
    .map((s) => `<span class="asm-sig"><code>${s}</code>&#8202;=&#8202;${c.status ? c.status[s] : dash}</span>`)
    .join("");
  const ctrl = [{ name: "ready", rtl: "Moore output of S_idle" }, ...spec.controls]
    .map((k) => `<div class="asm-c${c.asserted.includes(k.name) ? " on" : ""}"><code>${k.name}</code><span>${esc(k.rtl)}</span></div>`)
    .join("");
  return `<div class="asm-head"><span>Cycle <b>${c.index}</b> of ${t.length - 1}</span><span>State <code>${c.state}</code></span></div>
<div class="asm-regs" role="table" aria-label="Registers"><span class="asm-h">Register</span><span class="asm-h">This cycle</span><span class="asm-h">After the edge</span>${regs}</div>
<div class="asm-sub">Status</div><div class="asm-status">${status}</div>
<div class="asm-sub">Control signals and RTL</div><div class="asm-ctrl">${ctrl}</div>`;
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
    "Simulation of the subtractive GCD circuit, cycle by cycle, for 8-bit inputs. The ASM chart highlights the current state box, the decisions taken and the asserted conditional output; a dashed box stands for the state of that name drawn elsewhere on the chart. The panel beside or below the chart gives the register values during the cycle and after the clock edge that ends it.",
  binary:
    "Simulation of the binary GCD circuit, drawn the same way. ≫ and ≪ are shifts by one bit; k counts the common factors of two removed in S_calc and restored in S_shift.",
};

export function render(props: Props = {}): string {
  const design = designOf(props.design);
  const spec = SPECS[design];
  const x = clampInput(props.x, 12);
  const y = clampInput(props.y, 18);
  const t = trace(design, x, y);
  const slider = (name: string, v: number) =>
    `<label class="asm-slider"><span>${name} = <output name="${name}">${v}</output></span><input type="range" name="${name}" min="1" max="255" step="1" value="${v}" aria-valuetext="${name} = ${v}" disabled></label>`;
  return `<figure class="asm" data-design="${design}" data-x="${x}" data-y="${y}" aria-label="${esc(spec.title)} ASMD stepper">
<div class="asm-controls">${slider("x", x)}${slider("y", y)}
<div class="asm-buttons"><button type="button" name="reset" disabled>Reset</button><button type="button" name="back" disabled>Back</button><button type="button" name="step" disabled>Step</button><button type="button" name="end" disabled>End</button></div></div>
<div class="asm-body"><div class="asm-chart" data-part="chart">${chart(spec, t[0])}</div><div class="asm-panel" data-part="panel">${panel(spec, t, 0)}</div></div>
<p class="asm-explain" data-part="explain" aria-live="polite">${esc(explain(spec, t, 0, x, y))}</p>
<figcaption>${esc(CAPTIONS[design])}</figcaption>
</figure>`;
}
