// Markup for the Paxos rule breaker: a checklist of the rules above the run the model checker found, drawn as a message sequence
// chart with one row per step and a sentence per row. The build runs the
// search with every rule on; the client reruns it whenever a box changes.

import { esc } from "../../shared/format";
import { ACCEPTORS, ALL_ON, BALLOTS, owner, replay, report, RULES, search, VALUES, type Rules, type SearchResult, type Step } from "./model";

/** Two layouts, drawn at build time and switched by CSS: the phone one is narrower, so its text scales down less. */
interface Layout {
  name: "wide" | "narrow";
  w: number;
  lanes: number[];
  textX: number;
  tags: boolean;
}
const WIDE: Layout = { name: "wide", w: 600, lanes: [24, 82, 122, 162, 220], textX: 244, tags: true };
const NARROW: Layout = { name: "narrow", w: 440, lanes: [16, 54, 82, 110, 146], textX: 162, tags: false };
const TOP = 40;
export const ROW = 26;
/** Every single-rule search needs at most 14 steps; more rules off only shortens it. */
export const MAX_ROWS = 14;
export const H = TOP + ROW * MAX_ROWS + 6;

const P = (p: number): string => `P${p + 1}`;
const A = (a: number): string => `A${a + 1}`;
const val = (v: number): string => VALUES[v];
const ruleName = (id: string): string => RULES.find((r) => r.id === id)!.name;
const members = (mask: number): number[] => [...Array(ACCEPTORS).keys()].filter((a) => mask & (1 << a));
const fmt = (n: number): string => n.toLocaleString("en-US");

function arrow(x1: number, y1: number, x2: number, y2: number, cls: string): string {
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const tx = x2 - ux * 2;
  const ty = y2 - uy * 2;
  const head = `M${tx} ${ty}L${tx - ux * 7 - uy * 3.5} ${ty - uy * 7 + ux * 3.5}L${tx - ux * 7 + uy * 3.5} ${ty - uy * 7 - ux * 3.5}Z`;
  return `<g class="${cls}"><line x1="${x1}" y1="${y1}" x2="${tx - ux * 4}" y2="${ty - uy * 4}"/><path d="${head}"/></g>`;
}

/** Who sent the prepare an acceptor answers at step i: the proposer that later uses the promise. */
function preparer(steps: Step[], i: number): number {
  const { a, b } = steps[i].act as { a: number; b: number };
  for (let j = i + 1; j < steps.length; j++) {
    const s = steps[j];
    if (s.act.kind === "2a" && s.act.b === b && s.quorum & (1 << a)) return s.act.p;
  }
  return owner(b);
}

function sentence(steps: Step[], i: number): string {
  const s = steps[i];
  const act = s.act;
  if (act.kind === "1b") {
    const r = report(s.after, act.a, act.b)!;
    const rep = r.val >= 0 ? `, reports (${r.vbal}, ${val(r.val)})` : "";
    return `${A(act.a)} promises ${act.b}${rep}`;
  }
  if (act.kind === "2a") {
    const q = members(s.quorum).map(A).join(" ");
    return `${P(act.p)} sends accept(${act.b}, <tspan class="paxos-rule-breaker-v${act.v}">${val(act.v)}</tspan>) [${q}]`;
  }
  const mb = s.before.acc[act.a * 3];
  const tail = act.b < mb ? `, promised ${mb}` : "";
  const chosen = s.newlyChosen.length ? `: <tspan class="paxos-rule-breaker-chosen paxos-rule-breaker-v${act.v}">${val(act.v)} chosen</tspan>` : "";
  return `${A(act.a)} accepts (${act.b}, <tspan class="paxos-rule-breaker-v${act.v}">${val(act.v)}</tspan>)${tail}${chosen}`;
}

export function charts(result: SearchResult): string {
  const steps = replay(result.trace, result.rules);
  return chart(result, steps, WIDE) + chart(result, steps, NARROW);
}

function chart(result: SearchResult, steps: Step[], L: Layout): string {
  const W = L.w;
  const LANE_X = L.lanes;
  const TEXT_X = L.textX;
  const procX = (p: number): number => (p === 0 ? LANE_X[0] : LANE_X[4]);
  const accX = (a: number): number => LANE_X[1 + a];
  const y = (i: number): number => TOP + ROW * i + ROW / 2;
  const parts: string[] = [];
  const names = ["P1", "A1", "A2", "A3", "P2"];
  LANE_X.forEach((x, i) => {
    parts.push(`<text class="paxos-rule-breaker-lane" x="${x}" y="20">${names[i]}</text>`);
    parts.push(`<line class="paxos-rule-breaker-life" x1="${x}" x2="${x}" y1="28" y2="${H - 4}"/>`);
  });
  parts.push(`<text class="paxos-rule-breaker-head" x="${TEXT_X}" y="20">Step</text>`);

  steps.forEach((s, i) => {
    const flagged = result.violation ? s.broken.length > 0 : s.forced;
    if (flagged) {
      parts.push(`<rect class="paxos-rule-breaker-band${result.violation ? " paxos-rule-breaker-bad" : ""}" x="2" y="${TOP + ROW * i + 1}" width="${W - 4}" height="${ROW - 2}" rx="3"/>`);
    }
  });

  // Messages: a prepare just before each promise, each promise to the accept
  // that used it, each accept request to every acceptance of it.
  steps.forEach((s, i) => {
    const act = s.act;
    if (act.kind === "1b") {
      parts.push(arrow(procX(preparer(steps, i)), y(i) - 3, accX(act.a), y(i), "paxos-rule-breaker-prep"));
    } else if (act.kind === "2a") {
      for (let j = 0; j < i; j++) {
        const t = steps[j].act;
        if (t.kind === "1b" && t.b === act.b && s.quorum & (1 << t.a)) parts.push(arrow(accX(t.a), y(j), procX(act.p), y(i), "paxos-rule-breaker-prom"));
      }
      parts.push(`<circle class="paxos-rule-breaker-send paxos-rule-breaker-f${act.v}" cx="${procX(act.p)}" cy="${y(i)}" r="5"/>`);
    } else {
      let from = -1;
      for (let j = i - 1; j >= 0 && from < 0; j--) {
        const t = steps[j].act;
        if (t.kind === "2a" && t.b === act.b && t.v === act.v) from = j;
      }
      const sender = (steps[from].act as { p: number }).p;
      parts.push(arrow(procX(sender), y(from), accX(act.a), y(i), `paxos-rule-breaker-acc paxos-rule-breaker-s${act.v}`));
      parts.push(`<rect class="paxos-rule-breaker-vote paxos-rule-breaker-f${act.v}" x="${accX(act.a) - 5}" y="${y(i) - 5}" width="10" height="10" rx="2"/>`);
    }
  });

  steps.forEach((s, i) => {
    const tags = !L.tags ? [] : result.violation ? s.broken.map(ruleName) : s.forced ? ["P2c"] : [];
    const tag = tags.length ? ` <tspan class="paxos-rule-breaker-tag${result.violation ? "" : " paxos-rule-breaker-ok"}">${tags.map(esc).join(", ")}</tspan>` : "";
    parts.push(`<text class="paxos-rule-breaker-text" x="${TEXT_X}" y="${y(i) + 5}">${sentence(steps, i)}${tag}</text>`);
  });

  const last = steps[steps.length - 1]?.act;
  const lastV = last && last.kind !== "1b" ? last.v : 0;
  const what = result.violation ? `a run of ${steps.length} steps in which two values are chosen` : `a run of ${steps.length} steps in which two proposals are chosen, both with value ${val(lastV)}`;
  return `<svg class="paxos-rule-breaker-svg paxos-rule-breaker-${L.name}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`Message sequence chart of ${what}.`)}">${parts.join("")}</svg>`;
}

const forcedAt = (result: SearchResult): string => `${replay(result.trace, result.rules).findIndex((s) => s.forced) + 1}`;
const offNames = (rules: Rules): string[] => RULES.filter((r) => !rules[r.id]).map((r) => r.name);

export function verdict(result: SearchResult): string {
  const off = offNames(result.rules);
  if (!result.violation) {
    const lead = off.length ? `Without ${off.join(", ")}: ` : "All rules on: ";
    const last = result.trace.length;
    return `<p><strong data-tone="good">${lead}no run chooses two values.</strong> The checker explored all ${fmt(result.states)} reachable states. Drawn: the shortest run in which two proposals are chosen (${last} steps)${off.length ? "" : `; at the highlighted step ${forcedAt(result)}, P2c makes the second proposal carry the first one's value`}.</p>`;
  }
  const steps = replay(result.trace, result.rules);
  const flagged = steps
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.broken.length)
    .map(({ s, i }) => `step ${i + 1} (${s.broken.map(ruleName).join(", ")})`);
  return `<p><strong data-tone="bad">Without ${off.join(", ")}: two values chosen in ${result.depth} steps.</strong> That is the shortest such run; the checker explored ${fmt(result.states)} states, every one reachable in ${result.depth} steps or fewer. The full protocol refuses the highlighted ${flagged.length > 1 ? "steps" : "step"}: ${flagged.join(", ")}.</p>`;
}

export function searching(rules: Rules, states: number): string {
  const off = offNames(rules);
  return `<p><strong>${off.length ? `Without ${off.join(", ")}` : "All rules on"}:</strong> searching, ${fmt(states)} states so far.</p>`;
}

let cached: SearchResult | null = null;
/** The all-rules search, run once per build however many copies the site has. */
export const initialResult = (): SearchResult => (cached ??= search(ALL_ON));

export function render(): string {
  const result = initialResult();
  const boxes = RULES.map(
    (r) =>
      `<label class="paxos-rule-breaker-rule"><input type="checkbox" name="${r.id}" checked disabled><span><strong>${esc(r.name)}</strong> ${esc(r.text)}</span></label>`,
  ).join("");
  return [
    `<figure class="paxos-rule-breaker" data-initial="${esc(JSON.stringify(result))}">`,
    `<fieldset class="paxos-rule-breaker-rules"><legend>Rules in force</legend>${boxes}</fieldset>`,
    `<div class="paxos-rule-breaker-chart" data-part="chart">${charts(result)}</div>`,
    `<div class="paxos-rule-breaker-verdict" data-part="verdict" aria-live="polite">${verdict(result)}</div>`,
    `<figcaption>Breadth-first model check of single-decree Paxos with proposers P1 and P2, acceptors A1 to A3, ballots 1 to ${BALLOTS} and values a and b. Messages can be lost, duplicated or delivered in any order. Clear a rule to rerun the search in the page. In the chart, thin arrows are prepares, dashed arrows promises, coloured arrows accept requests, and squares acceptances; the bracket after each accept lists the promises it used.</figcaption>`,
    `</figure>`,
  ].join("");
}
