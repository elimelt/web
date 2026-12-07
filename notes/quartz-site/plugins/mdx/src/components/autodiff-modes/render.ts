// Markup for the autodiff stepper. The build renders the preset at step 0
// (primal values filled in, no tangents yet), so the page shows the finished
// layout before any script runs; the client redraws the same parts with these
// functions after every step.

import { esc, num } from "../../shared/format";
import {
  DEFAULT_SEED,
  N_IN,
  N_PARAMS,
  fdJacobian,
  fdParams,
  flatParams,
  makeNet,
  maxRelErr,
  solve,
  startMode,
  startOutput,
  stateAt,
  type Mode,
  type NodeId,
  type Output,
  type Run,
  type State,
} from "./model";

export interface Props {
  mode?: unknown;
  output?: unknown;
  seed?: unknown;
}

const SUB = "₁₂₃₄";
const DOT: Record<NodeId, string> = { x: "ẋ", a: "ȧ", h: "ḣ", z: "ż", L: "L̇" };
const BAR: Record<NodeId, string> = { x: "x̄", a: "ā", h: "h̄", z: "z̄", L: "L̄" };

/** Precomposed dotted and barred letters, as a letter and a combining mark. */
const DECOMPOSE: Record<string, string> = { "ẋ": "x\u0307", "ȧ": "a\u0307", "ḣ": "h\u0307", "ż": "z\u0307", "ā": "a\u0304" };

/**
 * Replaces each dotted or barred letter in escaped HTML with a span that draws
 * the dot or bar itself. A combining mark after a letter lands beside it in
 * many fonts (L̇ looks like Ŀ), and precomposed letters exist only for some.
 * The mark's height follows the letter: above the cap height for capitals and
 * ascenders, above the x-height otherwise. Screen readers hear "dot" or "bar".
 */
export function marks(html: string): string {
  return html
    .replace(/[ẋȧḣżā]/g, (c) => DECOMPOSE[c])
    .replace(/([A-Za-z])([\u0307\u0304])/g, (_, letter: string, mark: string) => {
      const dot = mark === "\u0307";
      const tall = /[A-Zbdfhklt]/.test(letter) ? " ad-acc-tall" : "";
      return `<span class="ad-acc ${dot ? "ad-acc-dot" : "ad-acc-bar"}${tall}">${letter}<span class="ad-sr"> ${dot ? "dot" : "bar"}</span></span>`;
    });
}

interface NodeSpec {
  id: NodeId;
  name: string;
  space: string;
}

const NODES: NodeSpec[] = [
  { id: "x", name: "x", space: "ℝ⁴" },
  { id: "a", name: "a = W₁x + b₁", space: "ℝ³" },
  { id: "h", name: "h = tanh(a)", space: "ℝ³" },
  { id: "z", name: "z = W₂h + b₂", space: "ℝ³" },
  { id: "L", name: "L = −log sₖ", space: "ℝ" },
];

/** The local Jacobian on the edge into each node. */
const EDGE: Partial<Record<NodeId, string>> = {
  a: "∂a/∂x = W₁",
  h: "∂h/∂a = diag(1 − h⊙h)",
  z: "∂z/∂h = W₂",
  L: "∂L/∂z = (s − y)ᵀ",
};

/** 3.1 × 10⁻¹¹ */
const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
export function sci(v: number): string {
  if (v === 0) return "0";
  const e = Math.floor(Math.log10(Math.abs(v)));
  const m = v / 10 ** e;
  return `${num(m, 1)} × 10${String(e).replace(/./g, (c) => SUP[c] ?? c)}`;
}

const cells = (v: number[] | undefined, n: number, digits = 2): string =>
  Array.from({ length: n }, (_, i) => `<span>${v ? num(v[i], digits) : "·"}</span>`).join("");

function nodeValue(run: Run, id: NodeId): number[] {
  const P = run.primal;
  return id === "x" ? run.net.x : id === "L" ? [P.L] : P[id];
}

export function chain(run: Run, st: State): string {
  const nodes = run.output === "loss" ? NODES : NODES.slice(0, 4);
  const fwd = run.mode === "forward";
  const out: string[] = [];
  nodes.forEach((spec, idx) => {
    if (idx > 0) {
      const label = EDGE[spec.id]!;
      out.push(`<div class="ad-edge"><span class="ad-arrow" aria-hidden="true">${fwd ? "↓" : "↑"}</span>${esc(label)}</div>`);
    }
    const value = nodeValue(run, spec.id);
    const v = st.vecs[spec.id];
    const active = st.last?.node === spec.id;
    const tl = fwd ? DOT[spec.id] : BAR[spec.id];
    const name = spec.id === "L" ? `L = −log s${SUB[run.net.k]}` : spec.name;
    out.push(
      `<div class="ad-node${active ? " ad-active" : ""}" data-node="${spec.id}">` +
        `<div class="ad-head"><span class="ad-name">${esc(name)}</span><span class="ad-space">${spec.space}</span></div>` +
        `<div class="ad-row"><span class="ad-lab">value</span><span class="ad-nums">${cells(value, value.length)}</span></div>` +
        `<div class="ad-row ad-t"><span class="ad-lab">${marks(tl)}</span><span class="ad-nums">${cells(v, value.length)}</span></div>` +
        `</div>`,
    );
  });
  return out.join("");
}

export function jacobianPanel(run: Run, st: State): string {
  const fwd = run.mode === "forward";
  const fname = run.output === "loss" ? "L" : "z";
  const fresh = new Set(st.fresh.map(([r, c]) => `${r},${c}`));
  const head = `<tr><th scope="col"></th>${Array.from({ length: N_IN }, (_, j) => `<th scope="col">x${SUB[j]}</th>`).join("")}</tr>`;
  const rows = st.jac
    .map((row, i) => {
      const rh = run.output === "loss" ? "L" : `z${SUB[i]}`;
      const tds = row
        .map((v, j) => `<td class="${fresh.has(`${i},${j}`) ? "ad-fresh" : ""}">${Number.isNaN(v) ? "·" : num(v, 3)}</td>`)
        .join("");
      return `<tr><th scope="row">${rh}</th>${tds}</tr>`;
    })
    .join("");
  const filled = st.jac.flat().filter((v) => !Number.isNaN(v)).length;
  const fd = fdJacobian(run.net, run.output);
  const kind = fwd ? "JVP" : "VJP";
  const per = fwd ? "column" : "row";
  const lines = [
    `<p class="ad-count">${kind} passes: <strong>${st.done} of ${run.passes}</strong>, one ${per} each.</p>`,
  ];
  if (filled > 0) {
    const err = maxRelErr(st.jac.flat(), fd.flat());
    lines.push(
      `<p class="ad-check">Central differences (h = 10⁻⁵) agree to <strong>${sci(err)}</strong> on the ${filled} entr${filled === 1 ? "y" : "ies"} computed.</p>`,
    );
  } else {
    lines.push(`<p class="ad-check">Central differences (h = 10⁻⁵) are checked against each entry as it is filled.</p>`);
  }
  if (run.params && st.done > 0) {
    const err = maxRelErr(flatParams(run.params), flatParams(fdParams(run.net)));
    lines.push(
      `<p class="ad-params">The same backward pass gives ∂L/∂W₁ = ā xᵀ, ∂L/∂b₁ = ā, ∂L/∂W₂ = z̄ hᵀ and ∂L/∂b₂ = z̄: all ${N_PARAMS} parameter derivatives, within <strong>${sci(err)}</strong> of central differences. Forward mode would need ${N_PARAMS} more passes for them.</p>`,
    );
  }
  return (
    `<p class="ad-jtitle">∂${fname}/∂x, ${run.m} × ${N_IN}</p>` +
    `<table class="ad-jac"><thead>${head}</thead><tbody>${rows}</tbody></table>` +
    marks(lines.join(""))
  );
}

const STEP_TEXT: Record<Mode, Partial<Record<NodeId, string>>> = {
  forward: {
    a: "the JVP of the affine layer is W₁ times the tangent; b₁ is constant and drops out.",
    h: "tanh has Jacobian diag(1 − h⊙h), so its JVP is an elementwise product and the diagonal matrix is never formed.",
    L: "the cross-entropy gradient s − y maps the tangent to one number, the directional derivative of L along ẋ.",
  },
  reverse: {
    h: "the VJP of the affine layer multiplies by the transpose of its weight matrix.",
    a: "the tanh Jacobian is diagonal, so its VJP is the same elementwise product as its JVP.",
    x: "the VJP of the first affine layer.",
  },
};

export function headline(run: Run, st: State): string {
  const fwd = run.mode === "forward";
  const fname = run.output === "loss" ? "L" : "z";
  const shape = `${run.m} × ${N_IN}`;
  if (!st.last) {
    return fwd
      ? `The primal values are computed. Forward mode carries a tangent ẋ from the input to the output, one pass per input direction: ${run.passes} passes for the ${shape} Jacobian ∂${fname}/∂x.`
      : `The forward pass has stored a, h and z. Reverse mode carries an adjoint from the output back to the input, one pass per output: ${run.passes} pass${run.passes === 1 ? "" : "es"} for the ${shape} Jacobian ∂${fname}/∂x.`;
  }
  const s = st.last;
  let text = `Pass ${s.pass + 1}: ${s.rule}`;
  const extra = STEP_TEXT[run.mode][s.node];
  if (s.rule.startsWith("seed")) {
    text += fwd
      ? `, the direction of input ${s.pass + 1}.`
      : run.output === "loss"
        ? ", since ∂L/∂L = 1."
        : `, which selects output z${SUB[s.pass]}.`;
  } else if (s.node === "z" && !fwd && run.output === "loss") {
    text += `, with s = softmax(z) = (${run.primal.s.map((v) => num(v, 2)).join(", ")}) and y the one-hot target.`;
  } else if (extra) {
    text += `: ${extra}`;
  } else {
    text += ".";
  }
  if (s.writes) {
    text += fwd ? ` Column ${s.pass + 1} of ∂${fname}/∂x is done.` : ` Row ${s.pass + 1} of ∂${fname}/∂x is done.`;
    if (st.k === run.steps.length) text += run.passes === 1 ? ` The Jacobian took 1 pass of ${run.steps.length} steps.` : ` The Jacobian took ${run.passes} passes of ${run.steps.length / run.passes} steps each.`;
  }
  return text;
}

/** The step text as HTML, with its dots and bars drawn by marks. */
export const headlineHtml = (run: Run, st: State): string => marks(esc(headline(run, st)));

/**
 * Every step text of a run, stacked invisibly in the box's one grid cell, so
 * the box is as tall as the run's longest text and does not jump as it steps.
 */
export function sizer(run: Run): string {
  return Array.from({ length: run.steps.length + 1 }, (_, k) => `<p>${headlineHtml(run, stateAt(run, k))}</p>`).join("");
}

export function progress(run: Run, st: State): string {
  if (st.k === run.steps.length) return `Done: ${run.passes} pass${run.passes === 1 ? "" : "es"}, ${run.steps.length} steps`;
  const per = run.steps.length / run.passes;
  const pass = st.k === 0 ? 0 : Math.floor((st.k - 1) / per);
  const within = st.k - pass * per;
  return `Pass ${pass + 1} of ${run.passes}, step ${within} of ${per}`;
}

export interface View {
  mode: Mode;
  output: Output;
  seed: number;
  run: Run;
  k: number;
}

export function makeView(mode: Mode, output: Output, seed: number, k = 0): View {
  return { mode, output, seed, run: solve(makeNet(seed), mode, output), k };
}

export const startSeed = (v: unknown): number => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_SEED;
};

export function render(props: Props): string {
  const view = makeView(startMode(props.mode), startOutput(props.output), startSeed(props.seed));
  const st = stateAt(view.run, 0);
  const pressed = (m: Mode) => (m === view.mode ? "true" : "false");
  return [
    `<figure class="ad" data-mode="${view.mode}" data-output="${view.output}" data-seed="${view.seed}">`,
    `<div class="ad-top">`,
    `<div class="ad-modes" role="group" aria-label="Accumulation mode">`,
    `<button type="button" name="forward" aria-pressed="${pressed("forward")}" disabled>Forward mode (JVP)</button>`,
    `<button type="button" name="reverse" aria-pressed="${pressed("reverse")}" disabled>Reverse mode (VJP)</button>`,
    `</div>`,
    `<label class="ad-out"><span>Differentiate</span><select name="output" disabled>`,
    `<option value="loss"${view.output === "loss" ? " selected" : ""}>loss L, m = 1</option>`,
    `<option value="logits"${view.output === "logits" ? " selected" : ""}>logits z, m = 3</option>`,
    `</select></label>`,
    `</div>`,
    `<div class="ad-bar"><button type="button" name="step" class="ad-primary" disabled>Step</button><button type="button" name="pass" disabled>Finish pass</button><button type="button" name="reset" disabled>Reset</button><button type="button" name="seed" disabled>New weights</button><span class="ad-progress" data-part="progress">${esc(progress(view.run, st))}</span></div>`,
    `<div class="ad-headline"><p data-part="headline" aria-live="polite">${headlineHtml(view.run, st)}</p><div class="ad-sizer" data-part="sizer" aria-hidden="true">${sizer(view.run)}</div></div>`,
    `<div class="ad-body">`,
    `<div class="ad-chain" data-part="chain">${chain(view.run, st)}</div>`,
    `<div class="ad-side" data-part="jac">${jacobianPanel(view.run, st)}</div>`,
    `</div>`,
    `<figcaption>Computed in your browser in float64 on a network with random weights: x ∈ ℝ⁴, a tanh hidden layer of 3 units and 3 classes, target class k. A dot marks a tangent (forward mode) and a bar an adjoint (reverse mode); each step applies the JVP or VJP rule of one layer without forming its Jacobian. Every Jacobian entry is compared with central finite differences of the same function.</figcaption>`,
    `</figure>`,
  ].join("");
}
