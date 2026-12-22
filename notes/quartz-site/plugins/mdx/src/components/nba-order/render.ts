// Markup for the blocking/nonblocking ordering figure: the always_ff block is
// the control (reorder its lines, toggle each operator), and the flip-flops
// that synthesis would build and the register values over four clock edges
// are computed from it by model.ts. The build renders the opening block with
// its controls disabled; the client redraws the same parts.

import { esc } from "../../shared/format";
import { D_SEQ, describe, goodOrders, REGS, sources, STMTS, trace, type Bit, type Config, type Op, type Reg } from "./model";

export interface Props {
  order?: unknown;
  ops?: unknown;
}

/** order="012" and ops="===" (or "<=,<=,=") as literal attributes. */
export function initial(props: Props = {}): Config {
  const o = String(props.order ?? "012");
  const order = /^[012]{3}$/.test(o) && new Set(o).size === 3 ? [...o].map(Number) : [0, 1, 2];
  const raw = String(props.ops ?? "=,=,=").split(",");
  const ops: Op[] = raw.length === 3 && raw.every((x) => x === "=" || x === "<=") ? (raw as Op[]) : ["=", "=", "="];
  return { order, ops };
}

export function code(cfg: Config, live: boolean): string {
  const dis = live ? "" : " disabled";
  const lines = cfg.order
    .map((id, pos) => {
      const s = STMTS[id];
      const op = cfg.ops[id];
      return `<li class="nba-line" data-id="${id}"><button type="button" class="nba-grip" name="move" value="${id}" aria-label="Line ${pos + 1}, ${s.lhs} ${op} ${s.rhs}. Drag, or press the up and down arrow keys, to move it"${dis}><svg viewBox="0 0 8 14" aria-hidden="true"><circle cx="2" cy="2" r="1.3"/><circle cx="6" cy="2" r="1.3"/><circle cx="2" cy="7" r="1.3"/><circle cx="6" cy="7" r="1.3"/><circle cx="2" cy="12" r="1.3"/><circle cx="6" cy="12" r="1.3"/></svg></button><code><span class="nba-lhs">${s.lhs}</span> <button type="button" class="nba-op" name="op" value="${id}" data-op="${op === "=" ? "b" : "nb"}" aria-label="${op === "=" ? "blocking =" : "nonblocking &lt;="}, press to switch"${dis}>${esc(op)}</button> ${s.rhs};</code></li>`;
    })
    .join("");
  return `<code class="nba-kw">always_ff @(posedge clk) begin</code><ol class="nba-lines" data-part="lines">${lines}</ol><code class="nba-kw">end</code>`;
}

/** The flip-flops and the wire into each D input. */
export function circuit(cfg: Config): string {
  const src = sources(cfg);
  const X = { d: 30, q1: 128, q2: 218, q3: 308 } as const; // output x of each signal
  const left = (r: Reg) => X[r] - 50;
  const parts: string[] = [];
  parts.push(`<text class="nba-sig" x="12" y="94">d</text><circle class="nba-pin" cx="${X.d}" cy="90" r="3"/>`);
  // channels above the row for wires that skip a stage
  let channel = 0;
  for (const r of REGS) {
    const s = src[r];
    const x0 = X[s];
    const x1 = left(r);
    const prev = r === "q1" ? "d" : REGS[REGS.indexOf(r) - 1];
    if (s === prev) {
      parts.push(`<path class="nba-wire" d="M${x0},90 H${x1}"/>`);
    } else {
      const y = 58 - 14 * channel++;
      const bx = x0 + 10;
      parts.push(`<path class="nba-wire nba-skip" d="M${x0},90 H${bx} V${y} H${x1 - 10} V90 H${x1}"/>`, `<circle class="nba-joint" cx="${bx}" cy="90" r="2.6"/>`);
    }
  }
  for (const r of REGS) {
    const x = left(r);
    const used = REGS.some((o) => src[o] === r);
    parts.push(`<g class="nba-ff${used ? "" : " nba-ff-end"}"><rect x="${x}" y="72" width="40" height="44" rx="3"/><text class="nba-port" x="${x + 4}" y="94">D</text><text class="nba-port" x="${x + 36}" y="94" text-anchor="end">Q</text><path class="nba-clk" d="M${x},104 l6,4 l-6,4"/><text class="nba-name" x="${x + 20}" y="146">${r}</text><path class="nba-wire" d="M${x - 8},128 V108 H${x}"/></g>`);
    parts.push(`<path class="nba-wire" d="M${x + 40},90 H${X[r]}"/>`);
  }
  parts.push(`<text class="nba-sig" x="0" y="132">clk</text><path class="nba-wire" d="M${X.d},128 H${left("q3") - 8}"/><circle class="nba-pin" cx="${X.d}" cy="128" r="3"/>`);
  return parts.join("");
}

const P = 64; // pixels per clock period
const X0 = 46; // start of the time axis
const edgeX = (k: number) => X0 + 40 + P * k;
const ROWS = ["clk", "d", "q1", "q2", "q3"];
const rowY = (i: number) => 14 + 28 * i;

function bus(y: number, cells: { x0: number; x1: number; v: Bit }[]): string {
  return cells
    .map(({ x0, x1, v }) => {
      const h = 9;
      const s = 3;
      const shape = `M${x0},${y} L${x0 + s},${y - h} H${x1 - s} L${x1},${y} L${x1 - s},${y + h} H${x0 + s} Z`;
      return `<path class="nba-cell nba-c${v}" d="${shape}"/><text class="nba-val nba-t${v}" x="${(x0 + x1) / 2}" y="${y + 4}">${v.toUpperCase()}</text>`;
    })
    .join("");
}

export function waves(cfg: Config): string {
  const tr = trace(cfg);
  const end = edgeX(D_SEQ.length - 1) + P * 0.75;
  const parts: string[] = [];
  ROWS.forEach((r, i) => parts.push(`<text class="nba-sig" x="4" y="${rowY(i) + 4}">${r}</text>`));
  for (let k = 0; k < D_SEQ.length; k++) {
    parts.push(`<line class="nba-edge" x1="${edgeX(k)}" x2="${edgeX(k)}" y1="2" y2="${rowY(4) + 14}"/>`);
  }
  // clock: high in the first half of each period, rising at each edge
  let d = `M${X0},${rowY(0) + 8}`;
  for (let k = 0; k < D_SEQ.length; k++) d += ` H${edgeX(k)} V${rowY(0) - 8} H${edgeX(k) + P / 2} V${rowY(0) + 8}`;
  d += ` H${end}`;
  parts.push(`<path class="nba-clkw" d="${d}"/>`);
  // d changes at the falling edge before each rising edge
  parts.push(bus(rowY(1), D_SEQ.map((v, k) => ({ x0: k === 0 ? X0 : edgeX(k) - P / 2, x1: k === D_SEQ.length - 1 ? end : edgeX(k) + P / 2, v }))));
  REGS.forEach((r, i) => {
    const cells = [{ x0: X0, x1: edgeX(0) + 2, v: "x" as Bit }, ...tr.map((t, k) => ({ x0: edgeX(k) + 2, x1: k === tr.length - 1 ? end : edgeX(k + 1) + 2, v: t[r] }))];
    // merge equal neighbours so a held value reads as one segment
    const merged: typeof cells = [];
    for (const c of cells) {
      const last = merged[merged.length - 1];
      if (last && last.v === c.v) last.x1 = c.x1;
      else merged.push({ ...c });
    }
    parts.push(bus(rowY(i + 2), merged));
  });
  return parts.join("");
}

export function summary(cfg: Config): string {
  const n = goodOrders(cfg.ops);
  return `<p class="nba-what">${esc(describe(sources(cfg)))}</p><p class="nba-count">With these operators, <strong>${n} of the 6</strong> line orders build the shift register.</p>`;
}

export function render(props: Props = {}): string {
  const cfg = initial(props);
  return `<figure class="nba" data-order="${cfg.order.join("")}" data-ops="${cfg.ops.join(",")}" aria-label="An always_ff block whose line order and assignment operators can be changed, with the circuit it describes and its register values">
<div class="nba-top">
<div class="nba-code" data-part="code">${code(cfg, false)}</div>
<div class="nba-right">
<svg class="nba-circuit" data-part="circuit" viewBox="0 0 330 152" role="img" aria-label="The flip-flops synthesis builds from the block">${circuit(cfg)}</svg>
</div>
</div>
<div class="nba-summary" data-part="summary" aria-live="polite">${summary(cfg)}</div>
<svg class="nba-waves" data-part="waves" viewBox="0 0 ${edgeX(3) + P * 0.75 + 4} ${rowY(4) + 18}" role="img" aria-label="Clock, d, and q1 to q3 over four rising edges">${waves(cfg)}</svg>
<figcaption>Drag a line by its handle (or focus the handle and press the up and down arrow keys) and click an operator to switch between <code>=</code> and <code>&lt;=</code>. The block runs at each rising edge of <code>clk</code> with the IEEE 1800 semantics: a blocking assignment updates at once, a nonblocking one at the end of the time step. Registers start at X, the value of a variable never assigned.</figcaption>
</figure>`;
}
