// Markup for the counter predictor figure: the three recorded gzip branches
// stacked, and a fourth row group for a pattern the reader types. Each group
// draws 64 executions as columns: the outcome, then the state of a 1-bit and
// of a 2-bit counter replayed over those outcomes, with every miss shaded, so
// the two counters' misses line up column by column. The build renders the
// finished figure; the client redraws the reader's group when the pattern
// changes and moves a column cursor that reads both counters' states.

import { esc } from "../../shared/format";
import { FRESH, LENGTH, ORDER, parsePattern, presets, replay, stateCodes, stateNames, type Bits, type Step } from "./model";

const word = (taken: boolean) => (taken ? "taken" : "not taken");
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const misses = (steps: Step[]) => steps.filter((s) => !s.hit).length;

// Geometry, in SVG units. A group is drawn twice: all 64 executions in one
// band (on-page width), and as two bands of 32 (phone width); CSS shows one.
export const G = { left: 64, col: 8.4, right: 38 };
const ROWS = {
  out: { y: 2, h: 14 },
  one: { y: 22, h: 14 },
  two: { y: 42, h: 28 },
};
/** Height of one band of rows. */
export const BAND = 74;
export const PER = { wide: LENGTH, narrow: LENGTH / 2 };
export const widthFor = (per: number): number => G.left + per * G.col + G.right;
/** Where execution i sits in a drawing with `per` columns per band. */
export const place = (i: number, per: number) => ({ x: G.left + (i % per) * G.col, y: Math.floor(i / per) * BAND });

/** y of a counter state inside its row: state 0 at the bottom, the top state at the top. */
function level(bits: Bits, state: number): number {
  const row = bits === 1 ? ROWS.one : ROWS.two;
  const top = bits === 1 ? 1 : 3;
  return row.y + 2 + ((top - state) / top) * (row.h - 4);
}

/** The state line of one counter in one band: the state before each execution, held across its column. */
function stateLine(bits: Bits, steps: Step[], from: number, per: number, y0: number): string {
  let d = "";
  for (let i = from; i < from + per; i++) {
    const y = (y0 + level(bits, steps[i].before)).toFixed(1);
    const x = G.left + (i - from) * G.col;
    d += i === from ? `M${x} ${y}` : `V${y}`;
    d += `H${(x + G.col).toFixed(1)}`;
  }
  return `<path class="cp-line" d="${d}"/>`;
}

function drawing(outcomes: string, one: Step[], two: Step[], per: number, label: string, cls: string): string {
  const bands = LENGTH / per;
  const W = widthFor(per);
  const H = bands * BAND;
  const parts: string[] = [];
  for (let b = 0; b < bands; b++) {
    const from = b * per;
    const y0 = b * BAND;
    // Miss shading first, under everything else.
    for (const [bits, steps] of [[1, one], [2, two]] as const) {
      const row = bits === 1 ? ROWS.one : ROWS.two;
      for (let i = from; i < from + per; i++) {
        if (!steps[i].hit) parts.push(`<rect class="cp-miss" x="${place(i, per).x.toFixed(1)}" y="${y0 + row.y}" width="${G.col}" height="${row.h}"/>`);
      }
      parts.push(`<rect class="cp-row" x="${G.left}" y="${y0 + row.y}" width="${per * G.col}" height="${row.h}"/>`);
    }
    // Prediction threshold of the 2-bit counter: taken above the line.
    const mid = y0 + (level(2, 1) + level(2, 2)) / 2;
    parts.push(`<path class="cp-threshold" d="M${G.left} ${mid}h${per * G.col}"/>`);
    // Outcomes: a tall bar for taken, a short one for not taken.
    for (let i = from; i < from + per; i++) {
      const h = outcomes[i] === "T" ? ROWS.out.h : 4;
      parts.push(`<rect class="cp-${outcomes[i] === "T" ? "t" : "n"}" x="${(place(i, per).x + 1.3).toFixed(1)}" y="${y0 + ROWS.out.y + ROWS.out.h - h}" width="${G.col - 2.6}" height="${h}"/>`);
    }
    parts.push(stateLine(1, one, from, per, y0), stateLine(2, two, from, per, y0));
    const text = (y: number, s: string) => `<text class="cp-lab" x="${G.left - 6}" y="${y0 + y}">${s}</text>`;
    parts.push(text(ROWS.out.y + 12, "T / N"), text(ROWS.one.y + 11, "1-bit"), text(ROWS.two.y + 18, "2-bit"));
  }
  const count = (y: number, n: number) => `<text class="cp-count" x="${W - 2}" y="${y}">${n}</text>`;
  parts.push(count(ROWS.one.y + 11, misses(one)), count(ROWS.two.y + 18, misses(two)));
  parts.push(`<rect class="cp-cur" data-part="cursor" x="0" y="0" width="${G.col}" height="${BAND}" visibility="hidden"/>`);
  return `<svg class="cp-svg ${cls}" data-per="${per}" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

export function groupSvg(outcomes: string, start: { 1: number; 2: number }, label: string): string {
  const one = replay(1, start[1], outcomes);
  const two = replay(2, start[2], outcomes);
  const aria = `${label}: ${outcomes.length} outcomes. The 1-bit counter misses ${misses(one)}, the 2-bit counter ${misses(two)}. Arrow keys read one execution.`;
  return drawing(outcomes, one, two, PER.wide, aria, "cp-wide") + drawing(outcomes, one, two, PER.narrow, aria, "cp-narrow");
}

/** One line about execution i of a group: the outcome and what each counter did. */
export function readout(outcomes: string, start: { 1: number; 2: number }, i: number | null): string {
  if (i === null) return "";
  const parts = [`Execution ${i + 1}: went ${word(outcomes[i] === "T")}.`];
  for (const bits of [1, 2] as const) {
    const st = replay(bits, start[bits], outcomes)[i];
    const from = `${stateCodes[bits][st.before]} (${stateNames[bits][st.before]})`;
    parts.push(`${bits}-bit: in ${from}, predicted ${word(st.predicted)}, ${st.hit ? "right" : "missed"}, now ${stateCodes[bits][st.after]}.`);
  }
  return parts.join(" ");
}

export function patternSummary(outcomes: string): string {
  const one = misses(replay(1, FRESH[1], outcomes));
  const two = misses(replay(2, FRESH[2], outcomes));
  return `Over ${LENGTH} executions: 1-bit ${one} misses, 2-bit ${two}.`;
}

const DEFAULT_PATTERN = "TTTN";

function group(key: string): string {
  const p = presets[key];
  const label = `${p.title} (offset ${p.offset})`;
  const head = `<p class="cp-head"><b>${esc(p.title)}</b> <span class="cp-dim">offset ${p.offset}; whole trace, ${p.whole.runs.toLocaleString("en-US")} runs: 1-bit ${pct(p.whole.miss1)}, 2-bit ${pct(p.whole.miss2)}, TAGE ${pct(p.whole.missTage)} mispredicted</span></p>`;
  return `<section class="cp-group" data-key="${key}">${head}<div class="cp-plot" data-part="plot">${groupSvg(p.outcomes, p.start, label)}</div></section>`;
}

function userGroup(): string {
  const parsed = parsePattern(DEFAULT_PATTERN);
  const outcomes = parsed.ok ? parsed.outcomes : "";
  return [
    `<section class="cp-group cp-user" data-key="user">`,
    `<form class="cp-head cp-form" autocomplete="off"><label><b>Your pattern</b>, repeated <input type="text" name="pattern" value="${DEFAULT_PATTERN}" size="12" maxlength="80" spellcheck="false" autocomplete="off" disabled></label> <span class="cp-dim" data-part="summary">${patternSummary(outcomes)}</span></form>`,
    `<p class="cp-error" data-part="error" aria-live="polite"></p>`,
    `<div class="cp-plot" data-part="plot">${groupSvg(outcomes, FRESH, "Your pattern")}</div>`,
    `</section>`,
  ].join("");
}

export interface Props {
  [key: string]: unknown;
}

export function render(_props: Props = {}): string {
  return [
    `<figure class="cp">`,
    ...ORDER.map(group),
    userGroup(),
    `<p class="cp-readout" data-part="readout" aria-live="polite">Point at a column, or focus a row group and use the arrow keys, to read both counters at that execution.</p>`,
    `<div class="cp-legend" aria-hidden="true"><span><i class="cp-sw-t"></i>taken</span><span><i class="cp-sw-n"></i>not taken</span><span><i class="cp-sw-line"></i>counter state (2-bit: taken above the dashed line)</span><span><i class="cp-sw-miss"></i>misprediction</span></div>`,
    `<figcaption>Each column is one execution: 64 consecutive real outcomes of three gzip branches, replayed through a 1-bit and a 2-bit counter that start in the state the branch's own counters held at that point of the trace. The numbers at the right count misses. The last group repeats the typed pattern; its counters start fresh, predicting not taken (2-bit state 01).</figcaption>`,
    `</figure>`,
  ].join("");
}
