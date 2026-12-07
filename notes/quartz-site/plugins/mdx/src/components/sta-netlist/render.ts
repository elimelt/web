// Markup for the static timing analysis figure. The build draws the netlist,
// the selected node's derivation and the summary for the preset; the client
// redraws the same parts from these functions when a slider moves or the
// reader selects another node.

import { esc, num } from "../../shared/format";
import { analyze, NETLIST, PRESETS, presetKey, type Analysis, type Node, type Params } from "./model";

export interface Props {
  preset?: unknown;
}

export const W = 640;
export const H = 300;
export const BOX = { w: 104, h: 58 };
export const colX = (c: number): number => 58 + c * 131;

/** One decimal, a true minus sign, and no "−0.0". */
export const ns = (v: number): string => {
  const r = Math.round(v * 1000) / 1000;
  return num(Object.is(r, -0) || Math.abs(r) < 1e-9 ? 0 : r, 1);
};
/** Signed, for slacks and skew. */
export const signed = (v: number): string => {
  const s = ns(v);
  return s.startsWith("−") || s === "0.0" ? s : `+${s}`;
};

const byId = new Map(NETLIST.map((n) => [n.id, n]));

function edgePath(from: Node, to: Node): string {
  const x0 = colX(from.col) + BOX.w / 2;
  const x1 = colX(to.col) - BOX.w / 2 - 6;
  const mx = (x0 + x1) / 2;
  return `M${x0} ${from.y}C${mx} ${from.y} ${mx} ${to.y} ${x1} ${to.y}`;
}

const arrow = (to: Node): string => {
  const x = colX(to.col) - BOX.w / 2;
  return `${x},${to.y} ${x - 7},${to.y - 4} ${x - 7},${to.y + 4}`;
};

const onPath = (path: string[], a: string, b: string): boolean => {
  const i = path.indexOf(a);
  return i >= 0 && path[i + 1] === b;
};

export function graph(a: Analysis, p: Params, selected: string): string {
  const out: string[] = [
    `<svg viewBox="0 0 ${W} ${H}" class="sta-graph" role="img" aria-label="Netlist of three launch registers, five gates and three capture registers, with the setup-critical and hold-critical paths marked">`,
  ];
  // Hold path under the setup path, so a shared edge shows both.
  for (const n of NETLIST) {
    for (const f of n.fanin) {
      const from = byId.get(f)!;
      const cls = ["sta-edge"];
      if (onPath(a.setupPath, f, n.id)) cls.push("sta-crit");
      if (onPath(a.holdPath, f, n.id)) cls.push("sta-short");
      out.push(`<g class="${cls.join(" ")}"><path d="${edgePath(from, n)}"/><polygon points="${arrow(n)}"/></g>`);
    }
  }
  for (const n of NETLIST) {
    const t = a.timing[n.id];
    const cls = ["sta-node", `sta-${n.kind}`];
    if (t.setupSlack < -1e-9 || t.holdSlack < -1e-9) cls.push("sta-bad");
    if (a.setupPath.includes(n.id)) cls.push("sta-oncrit");
    if (n.id === selected) cls.push("sta-sel");
    const x = colX(n.col);
    const sub =
      n.kind === "gate" ? `${ns(n.dmax)}/${ns(n.dmin)}` : n.kind === "launch" ? "clk 0" : `clk ${signed(p.skew)}`;
    const name = n.kind === "gate" ? `${n.id} ${n.label}` : n.label;
    out.push(
      `<g class="${cls.join(" ")}" data-node="${n.id}" tabindex="-1" role="button" aria-pressed="${n.id === selected}" aria-label="${esc(`${n.id}: select to show its timing`)}">` +
        `<rect x="${x - BOX.w / 2}" y="${n.y - BOX.h / 2}" width="${BOX.w}" height="${BOX.h}" rx="6"/>` +
        `<text class="sta-name" text-anchor="middle" x="${x}" y="${n.y - 5}">${esc(name)}</text>` +
        `<text class="sta-sub" text-anchor="middle" x="${x}" y="${n.y + 18}">${esc(sub)}</text></g>`,
    );
  }
  out.push(`</svg>`);
  return out.join("");
}

/** a − b, with a negative b in parentheses. */
const minus = (a: number, b: number): string => `${ns(a)} − ${b < -1e-9 ? `(${ns(b)})` : ns(b)}`;

const slackSpan = (v: number): string =>
  `<b class="${v < -1e-9 ? "sta-neg" : "sta-pos"}">${signed(v)}</b>`;

/** The selected node's arrival, required and slack values, each with the step that produced it. */
export function derivation(a: Analysis, p: Params, id: string): string {
  const n = byId.get(id)!;
  const t = a.timing[id];
  const fo = NETLIST.filter((m) => m.fanin.includes(id));
  let late: string, early: string, req: string, hreq: string;
  if (n.kind === "launch") {
    late = early = `<i>t</i><sub>co</sub> = ${ns(t.atMax)}`;
  } else if (n.kind === "capture") {
    late = `arrival at ${n.fanin[0]} = ${ns(t.atMax)}`;
    early = `arrival at ${n.fanin[0]} = ${ns(t.atMin)}`;
  } else {
    const ins = (k: "atMax" | "atMin") => n.fanin.map((f) => `${f}: ${ns(a.timing[f][k])}`).join(", ");
    late = `max(${ins("atMax")}) + ${ns(n.dmax)} = ${ns(t.atMax)}`;
    early = `min(${ins("atMin")}) + ${ns(n.dmin)} = ${ns(t.atMin)}`;
  }
  if (n.kind === "capture") {
    req = `<i>T</i> + δ − <i>t</i><sub>s</sub> = ${ns(p.period)} + ${p.skew < -1e-9 ? `(${ns(p.skew)})` : ns(p.skew)} − ${ns(p.setup)} = ${ns(t.req)}`;
    hreq = `δ + <i>t</i><sub>h</sub> = ${ns(p.skew)} + ${ns(p.hold)} = ${ns(t.holdReq)}`;
  } else {
    const terms = (k: "req" | "holdReq", d: "dmax" | "dmin") =>
      fo.map((m) => `${m.id}: ${minus(a.timing[m.id][k], m[d])}`).join(", ");
    req = fo.length > 1 ? `min(${terms("req", "dmax")}) = ${ns(t.req)}` : `${terms("req", "dmax")} = ${ns(t.req)}`;
    hreq = fo.length > 1 ? `max(${terms("holdReq", "dmin")}) = ${ns(t.holdReq)}` : `${terms("holdReq", "dmin")} = ${ns(t.holdReq)}`;
  }
  const row = (k: string, v: string) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`;
  return (
    `<table class="sta-table"><caption>Node <b>${esc(id)}</b>${n.kind === "gate" ? ` (${esc(n.label)})` : ""}, times in ns from the launch edge</caption><tbody>` +
    row("Latest arrival", late) +
    row("Setup required", req) +
    row("Setup slack", `${minus(t.req, t.atMax)} = ${slackSpan(t.setupSlack)}`) +
    row("Earliest arrival", early) +
    row("Hold required", hreq) +
    row("Hold slack", `${minus(t.atMin, t.holdReq)} = ${slackSpan(t.holdSlack)}`) +
    `</tbody></table>`
  );
}

export function summary(a: Analysis): string {
  const mhz = 1000 / a.minPeriod;
  return (
    `Worst setup slack ${slackSpan(a.worstSetup.slack)} ns at ${a.worstSetup.node}, ` +
    `on ${a.setupPath.join(" → ")}. Worst hold slack ${slackSpan(a.worstHold.slack)} ns at ${a.worstHold.node}, ` +
    `on ${a.holdPath.join(" → ")}. Minimum period ${ns(a.minPeriod)} ns` +
    (a.minPeriod > 0 ? ` (${mhz.toFixed(0)} MHz).` : ".")
  );
}

export const SLIDERS: { name: keyof Params; label: string; min: number; max: number }[] = [
  { name: "period", label: "Clock period <i>T</i>", min: 4, max: 14 },
  { name: "skew", label: "Skew δ at Q1–Q3", min: -2, max: 2 },
  { name: "setup", label: "Setup time <i>t</i><sub>s</sub>", min: 0, max: 3 },
  { name: "hold", label: "Hold time <i>t</i><sub>h</sub>", min: 0, max: 3 },
];

export const sliderOut = (name: keyof Params, v: number): string =>
  `${name === "skew" ? signed(v) : ns(v)} ns`;

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const { params, selected } = PRESETS[key];
  const a = analyze(NETLIST, params);
  const sliders = SLIDERS.map(
    (s) =>
      `<label class="sta-slider"><span><span>${s.label}</span> <output name="${s.name}-out">${sliderOut(s.name, params[s.name])}</output></span>` +
      `<input type="range" name="${s.name}" min="${s.min}" max="${s.max}" step="0.1" value="${params[s.name]}" disabled></label>`,
  ).join("");
  return `<figure class="sta" data-preset="${key}" data-selected="${selected}">
<div class="sta-controls">${sliders}</div>
<div class="sta-plot" data-part="graph">${graph(a, params, selected)}</div>
<p class="sta-legend"><span class="sta-key sta-key-crit"></span>setup-critical (longest) path <span class="sta-key sta-key-short"></span>hold-critical (shortest) path <span class="sta-key sta-key-bad"></span>negative slack</p>
<p class="sta-summary" data-part="summary" aria-live="polite">${summary(a)}</p>
<div class="sta-derive" data-part="derive">${derivation(a, params, selected)}</div>
<figcaption>Block-based static timing analysis of a small netlist, recomputed in the browser as the sliders move. Gates show maximum/minimum delay in ns; every register has <i>t</i><sub>co</sub> = ${ns(params.tco)} ns. R1–R3 are clocked at 0 and Q1–Q3 at δ. Select a node to see how its times are derived. The delays are illustrative.</figcaption>
</figure>`;
}
