// Markup for the two-ends figure: a 4-4-3 network drawn upwards, the input
// and the error signal at every unit, and each weight as thick as its derivative.

import { CLASSES, FEATURES, N_HID, N_IN, N_OUT, OPENING, RANGE_CM, analytic, compute, edgeIds, parse, read, toCm, type ParamId, type Params, type State } from "./model.ts";

const H = 372;
/** Centres in % of the width and px from the top. */
const X = { in: (i: number) => 12.5 + 25 * i, hid: (j: number) => 12.5 + 25 * j, out: (k: number) => (100 * (k + 0.5)) / 3 };
const Y = { out: 36, hid: 184, in: 338 };
const SUB = ["₁", "₂", "₃", "₄"];
export const unit = (j: number): string => `h${SUB[j]}`;

/** A real minus sign, and a bare 0 only for exactly nothing. */
export function num(v: number, digits = 2): string {
  if (v === 0) return "0";
  const s = Math.abs(v).toFixed(digits);
  return v < 0 && Number(s) !== 0 ? `−${s}` : s;
}

export function edgeName(id: ParamId): string {
  const { kind, a, b } = parse(id);
  return kind === "W1" ? `${FEATURES[b]} to ${unit(a)}` : `${unit(b)} to ${CLASSES[a]}`;
}

/** Pixels per unit of derivative, the same in every state. */
export const width = (g: number): number => (g === 0 ? 1 : Math.min(9, 1 + 2.4 * Math.abs(g)));

function ends(id: ParamId): [number, number, number, number] {
  const { kind, a, b } = parse(id);
  return kind === "W1" ? [X.in(b), Y.in - 16, X.hid(a), Y.hid + 38] : [X.hid(b), Y.hid - 38, X.out(a), Y.out + 38];
}

export function stage({ P, edge }: State, live: boolean): string {
  const s = compute(P);
  const at = parse(edge);
  const line = (id: ParamId, attrs: string) => {
    const [x1, y1, x2, y2] = ends(id);
    return `<line x1="${x1.toFixed(2)}%" y1="${y1}" x2="${x2.toFixed(2)}%" y2="${y2}" ${attrs}></line>`;
  };
  const ids = edgeIds();
  const drawn = ids.map((id) => {
    const g = analytic(s, id);
    return line(id, `class="te-e${g === 0 ? " te-none" : ""}${id === edge ? " te-on" : ""}" stroke-width="${width(g).toFixed(1)}"`);
  });
  const hits = ids.map((id) =>
    line(id, `class="te-hit" data-edge="${id}" role="button"${live ? ` tabindex="${id === edge ? 0 : -1}"` : ""} aria-pressed="${id === edge}" aria-label="${edgeName(id)}, derivative ${num(analytic(s, id))}"`),
  );
  // The number on the side where the lines that use it end, with its name.
  const chip = (kind: "came" | "blame", name: string, v: string, on: boolean) => `<span class="te-${kind}${on ? " te-pick" : ""}"><i>${name}</i> ${v}</span>`;
  const node = (x: number, y: number, body: string, cls = "") => `<div class="te-node${cls}" style="left:${x.toFixed(2)}%;top:${y}px">${body}</div>`;

  const outs = Array.from({ length: N_OUT }, (_, k) => {
    const t = k === P.y ? 1 : 0;
    const on = at.kind === "W2" && at.a === k;
    return node(X.out(k), Y.out, `<b>${CLASSES[k]}</b><small>${num(s.p[k])} − ${t} =</small>${chip("blame", "δ", num(s.d2[k]), on)}`, t ? " te-target" : "");
  });
  const hids = Array.from({ length: N_HID }, (_, j) => {
    const off = s.z1[j] <= 0;
    return node(X.hid(j), Y.hid, `${chip("came", "output", num(s.a1[j]), at.kind === "W2" && at.b === j)}<b>${unit(j)}${off ? " inactive" : ""}</b>${chip("blame", "δ", num(off ? 0 : s.d1[j]), at.kind === "W1" && at.a === j)}`, off ? " te-off" : "");
  });
  const ins = Array.from({ length: N_IN }, (_, i) => node(X.in(i), Y.in, chip("came", "scaled", num(P.x[i]), at.kind === "W1" && at.b === i)));
  return `<svg width="100%" height="${H}" aria-hidden="${!live}">${drawn.join("")}${hits.join("")}</svg>${outs.join("")}${hids.join("")}${ins.join("")}`;
}

export function readout({ P, edge }: State): string {
  const s = compute(P);
  const { kind, a, b } = parse(edge);
  const came = kind === "W1" ? P.x[b] : s.a1[b];
  const blame = kind === "W1" ? (s.z1[a] > 0 ? s.d1[a] : 0) : s.d2[a];
  const why =
    kind === "W2"
      ? `The error signal δ of ${CLASSES[a]} is its probability minus its target.`
      : s.z1[a] > 0
        ? `The error signal δ of ${unit(a)} is the sum of the three outputs’ δ, each times its connecting weight.`
        : `The outputs’ δ, each times its connecting weight, add up to ${num(s.da1[a])} at ${unit(a)}. The unit is inactive, so its δ is 0.`;
  const g = came * blame;
  const then = Number(g.toFixed(3)) === 0 ? "A training step leaves this weight unchanged." : `A training step makes this weight ${g < 0 ? "larger" : "smaller"}.`;
  return `<p class="te-sum"><span class="te-name">${edgeName(edge)}</span> <span class="te-came">${num(came, 3)}</span> input × <span class="te-blame">${num(blame, 3)}</span> δ = <b>${num(g, 3)}</b></p><p class="te-why">${then} ${why}</p>`;
}

export const cm = (P: Params, i: number): string => toCm(P, i).toFixed(1);

export function render(): string {
  const st = read(OPENING);
  const sliders = FEATURES.map((name, i) => {
    const [lo, hi] = RANGE_CM[i];
    return `<label><span>${name.replace(" ", "<br>")}</span><output data-part="cm${i}">${cm(st.P, i)} cm</output><input type="range" name="in${i}" min="${lo}" max="${hi}" step="0.1" value="${cm(st.P, i)}" disabled></label>`;
  }).join("");
  return `<div class="te-stage" data-part="stage">${stage(st, false)}</div>
<div class="te-in">${sliders}</div>
<div class="te-read" data-part="readout" aria-live="polite">${readout(st)}</div>`;
}
