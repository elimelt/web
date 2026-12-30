// Markup: the two beliefs on one scale of rates, and below them the sign-ups lost so far.

import { count } from "#lib/format.ts";
import { DRAW, MARKS, SHARE } from "./averages.ts";
import { GRAIN, LAST, RATES, belief, lost, start, type Rule, type Run } from "./model.ts";

export const SEED = 2;
/** The axis of rates ends here, that of lost sign-ups there. */
const WIDE = 0.8;
const TALL = 500;
const NAMES = ["A", "B"] as const;

export const RULES: [Rule, string][] = [
  ["draw", "Thompson sampling"],
  ["share", "Greedy"],
  ["turns", "Alternate"],
];

const pct = (p: number): number => (Math.min(p, WIDE) / WIDE) * 100;
const whole = (p: number): string => `${Math.round(p * 100)}%`;
const x100 = (visitors: number): string => ((visitors / LAST) * 100).toFixed(2);
const y100 = (l: number): string => (100 - (l / TALL) * 100).toFixed(2);

/** Every half point of the scale, and closely around the top, where a long record is a spike. */
export function curve(signed: number, shown: number): string {
  const top = signed / shown;
  const sd = Math.sqrt((top * (1 - top) + 0.01) / shown);
  const xs = Array.from({ length: 161 }, (_, i) => (i / 160) * WIDE);
  for (let i = -30; i <= 30; i++) xs.push(top + (i / 6) * sd);
  const inside = xs.filter((x) => x >= 0 && x <= WIDE).sort((a, b) => a - b);
  return `M0 100${inside.map((x) => `L${pct(x).toFixed(3)} ${(100 - belief(x, signed, shown) * 100).toFixed(2)}`).join("")}L100 100Z`;
}

export function path(run: Run): string {
  const last = `L${x100(run.visitors)} ${y100(lost(run.toA))}`;
  return `M${run.path.map((a, i) => `${x100(i * GRAIN)} ${y100(lost(a))}`).join("L")}${last}`;
}

export function said(run: Run): string {
  const last = run.visitors ? `Visitor ${count(run.visitors)} ${run.hit ? "signed up" : "left"}. ` : "";
  if (run.visitors === LAST) return `${last}All 10,000 visitors have been shown a version.`;
  const c = run.compared;
  // Whole percents can look equal when the numbers aren't.
  const show = c && Math.round(c[0] * 100) === Math.round(c[1] * 100) ? (p: number) => `${(p * 100).toFixed(1)}%` : whole;
  const next = `visitor ${count(run.visitors + 1)}`;
  if (!c) return `${last}Next, ${next} sees ${NAMES[run.pick]}.`;
  const why = run.rule === "draw" ? `the draws are ${show(c[0])} for A and ${show(c[1])} for B` : `the shares are ${show(c[0])} for A and ${show(c[1])} for B`;
  return `${last}For ${next}, ${why}, so ${NAMES[run.pick]} is shown.`;
}

export interface View {
  curve: [string, string];
  record: [string, string];
  mark: [number, number] | null;
  said: string;
  path: string;
  dotX: string;
  dotY: string;
  sums: string;
}

export function view(run: Run): View {
  const b = run.visitors - run.toA;
  return {
    curve: [curve(run.signed[0], run.shown[0]), curve(run.signed[1], run.shown[1])],
    record: [0, 1].map((v) => `${count(run.signed[v])} of ${count(run.shown[v])} signed up`) as [string, string],
    mark: run.compared && [pct(run.compared[0]), pct(run.compared[1])],
    said: said(run),
    path: path(run),
    dotX: x100(run.visitors),
    dotY: y100(lost(run.toA)),
    sums: !run.visitors ? "No new visitors yet." : `Of ${count(run.visitors)} new visitors, ${count(run.toA)} saw A and ${count(b)} saw B. Sign-ups lost: ${run.toA && lost(run.toA) < 10 ? lost(run.toA).toFixed(1) : Math.round(lost(run.toA))}.`,
  };
}

/** The rules from the highest loss to the lowest, as their averages end. */
const ORDER: Rule[] = ["turns", "share", "draw"];

const line = (ys: number[]): string => `M${ys.map((y, i) => `${x100(MARKS[i])} ${y100(y)}`).join("L")}`;

export function first(): Run {
  return start("draw", SEED);
}

export function render(): string {
  const run = first();
  const v = view(run);
  const radios = RULES.map(([r, name]) => `<label><input type="radio" name="rule" value="${r}"${r === run.rule ? " checked" : ""} disabled><span>${name}</span></label>`).join("");
  const rows = NAMES.map(
    (n, i) => `<div class="bp-row bp-${n.toLowerCase()}"><p><b>${n}</b> <span data-part="record${n}">${v.record[i]}</span></p><div class="bp-plot" role="img" aria-label="Posterior density of the sign-up rate of ${n}"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path fill="currentColor" fill-opacity="0.3" stroke="currentColor" data-part="curve${n}" d="${v.curve[i]}"/></svg><i class="bp-real" style="left:${pct(RATES[i])}%"></i><i class="bp-mark" data-part="mark${n}" style="left:${v.mark?.[i]}%"></i></div></div>`,
  ).join("\n");
  const ticks = [0, 20, 40, 60, 80].map((t) => `<span style="left:${(t / 80) * 100}%">${t}%</span>`).join("");
  const turns = lost(LAST / 2);
  const ends: [string, number][] = [["alternate", turns], ["greedy", SHARE.at(-1) as number], ["Thompson", DRAW.at(-1) as number]];
  const names = ends.map(([n, y], i) => `<span data-rule="${ORDER[i]}" style="top:${y100(y)}%">${Math.round(y)} <small>${n}</small></span>`).join("");
  const means = [`M0 100L100 ${y100(turns)}`, line(SHARE), line(DRAW)].map((d, i) => `<path class="bp-mean" data-rule="${ORDER[i]}" fill="none" stroke="currentColor" d="${d}"/>`).join("");
  return `<fieldset><legend>Rule</legend>${radios}</fieldset>
${rows}
<div class="bp-ticks" aria-hidden="true">${ticks}</div>
<p class="bp-key"><span><i class="bp-real"></i>real rate, not available to the rule</span> <span><i class="bp-mark"></i>value that the rule compares now</span></p>
<p class="bp-said" data-part="said" aria-live="polite">${v.said}</p>
<div class="bp-buttons"><button type="button" name="one" disabled>Next visitor</button><button type="button" name="many" disabled>100 more</button><button type="button" name="all" disabled>All 10,000</button><button type="button" name="again" disabled>New random run</button></div>
<p class="bp-title">Sign-ups lost, compared with showing B to everyone</p>
<div class="bp-lost"><div class="bp-chart" role="img" aria-label="Sign-ups lost after each number of visitors, in this run and on average for each rule"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${means}<path class="bp-this" fill="none" stroke="currentColor" data-part="path" d="${v.path}"/></svg><i class="bp-dot" data-part="dot" style="left:${v.dotX}%;top:${v.dotY}%"></i><b style="top:0">500</b></div><div class="bp-names">${names}</div></div>
<div class="bp-ticks bp-visitors" aria-hidden="true"><span style="left:0">0</span><span style="left:50%">5,000</span><span style="left:100%">10,000 visitors</span></div>
<p class="bp-key"><span><i class="bp-thick"></i>this run</span> <span><i class="bp-thin"></i>average of each rule, from many simulated runs</span></p>
<p class="bp-sums" data-part="sums" aria-live="polite">${v.sums}</p>`;
}
