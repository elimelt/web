// Markup for the pigeonhole shrink figure. The build renders the opening
// placement and the recursion on it, with every control disabled; the client
// redraws the same parts from these functions after each move.

import { clampBins, defaultPlacement, MAX_BINS, MIN_BINS, shrink, type Level, type Trace } from "./model";

export interface State {
  placement: number[];
  /** Bin whose top ball the reader has lifted, or null. */
  lifted: number | null;
  /** Set-aside choices by recursion depth (original bin indices). */
  choices: (number | undefined)[];
}

const P = "pigeonhole-shrink";
const plural = (k: number, word: string) => `${k} ${word}${k === 1 ? "" : "s"}`;
const dis = (disabled: boolean) => (disabled ? " disabled" : "");

export function binsMarkup(state: State, trace: Trace, disabled: boolean): string {
  const n = state.placement.length;
  return state.placement
    .map((c, i) => {
      const balls = Array.from({ length: c }, (_, j) => {
        const top = j === c - 1;
        const lifted = top && state.lifted === i;
        const label = lifted ? `Lifted ball from bin ${i + 1}; press again to put it back` : `Ball ${j + 1} of ${c} in bin ${i + 1}; lift it`;
        return `<button type="button" class="${P}-ball${lifted ? ` ${P}-lifted` : ""}" data-act="ball" data-bin="${i}" data-key="ball-${i}-${j}" aria-pressed="${lifted}" aria-label="${label}"${dis(disabled)}></button>`;
      }).join("");
      const found = trace.found === i ? ` ${P}-found` : "";
      const target = state.lifted !== null && state.lifted !== i ? ` ${P}-target` : "";
      const floorLabel = state.lifted !== null && state.lifted !== i ? `Drop the lifted ball into bin ${i + 1}` : `Bin ${i + 1}, ${plural(c, "ball")}`;
      return `<div class="${P}-bin${found}${target}" style="--${P}-n:${n}"><div class="${P}-stack">${balls}</div><button type="button" class="${P}-floor" data-act="bin" data-bin="${i}" data-key="bin-${i}" aria-label="${floorLabel}"${dis(disabled)}><span class="${P}-name">b${i + 1}</span><span class="${P}-count">${c}</span></button></div>`;
    })
    .join("");
}

function levelText(l: Level): string {
  const m = l.bins.length;
  const b = l.bins[0] + 1;
  switch (l.kind) {
    case "base":
      return `Base case: one bin left, b${b}, holding both balls.`;
    case "two":
      return `First bin b${b} holds ${l.counts[0]} balls. Done.`;
    case "one":
      return `First bin b${b} holds 1 ball. Discard both: ${m} balls in ${plural(m - 1, "bin")}.`;
    default:
      return `First bin b${b} is empty. Discard it and set aside a ball from b${l.setAside! + 1}: ${m} balls in ${plural(m - 1, "bin")}.`;
  }
}

function strip(l: Level, depth: number, n: number, disabled: boolean): string {
  const cells: string[] = [];
  for (let i = 0; i < n; i++) {
    const k = l.bins.indexOf(i);
    if (k < 0) {
      cells.push(`<span class="${P}-mini ${P}-gone" aria-hidden="true"></span>`);
      continue;
    }
    const c = l.counts[k];
    const first = k === 0 ? ` ${P}-first` : "";
    const dots = Array.from({ length: c }, (_, j) => {
      const aside = l.kind === "empty" && l.setAside === i && j === c - 1 ? ` ${P}-aside` : "";
      return `<i class="${P}-dot${aside}"></i>`;
    }).join("");
    const inner = `<span class="${P}-dots">${dots}</span><span class="${P}-mname">b${i + 1}</span>`;
    if (l.kind === "empty" && k > 0 && c > 0) {
      const chosen = l.setAside === i;
      cells.push(
        `<button type="button" class="${P}-mini${first}${chosen ? ` ${P}-chosen` : ""}" data-act="aside" data-depth="${depth}" data-bin="${i}" data-key="aside-${depth}-${i}" aria-pressed="${chosen}" aria-label="Set aside a ball from b${i + 1} (${plural(c, "ball")})"${dis(disabled)}>${inner}</button>`,
      );
    } else {
      cells.push(`<span class="${P}-mini${first}" role="img" aria-label="b${i + 1}: ${plural(c, "ball")}">${inner}</span>`);
    }
  }
  return `<span class="${P}-strip" style="--${P}-n:${n}">${cells.join("")}</span>`;
}

export function traceMarkup(state: State, trace: Trace, disabled: boolean): string {
  const n = state.placement.length;
  return trace.levels
    .map((l, d) => {
      const m = l.bins.length;
      return `<li class="${P}-level" data-kind="${l.kind}"><span class="${P}-p">P(${m})</span>${strip(l, d, n, disabled)}<span class="${P}-text">${levelText(l)}</span></li>`;
    })
    .join("");
}

export function resultText(state: State, trace: Trace): string {
  const last = trace.levels[trace.levels.length - 1];
  const here = last.counts[0];
  const orig = state.placement[trace.found];
  const depth = trace.levels.length;
  return `After ${plural(depth, "level")}, the proof returns b${trace.found + 1}: ${here} balls in the last instance, ${orig} in the full placement.`;
}

export function statusText(state: State): string {
  if (state.lifted !== null) return `Holding a ball from b${state.lifted + 1}. Click a bin to drop it there, or the ball to put it back.`;
  const n = state.placement.length;
  return `${n + 1} balls in ${plural(n, "bin")}. Click a ball to lift it, then a bin to drop it in.`;
}

export function nOptions(n: number, disabled: boolean): string {
  const opts = [];
  for (let k = MIN_BINS; k <= MAX_BINS; k++) opts.push(`<option value="${k}"${k === n ? " selected" : ""}>${k}</option>`);
  return `<select name="n" aria-label="Number of bins"${dis(disabled)}>${opts.join("")}</select>`;
}

export function initialState(n: number): State {
  return { placement: defaultPlacement(n), lifted: null, choices: [] };
}

export function render(props: Record<string, unknown> = {}): string {
  const n = clampBins(props.bins ?? 5);
  const state = initialState(n);
  const trace = shrink(state.placement, state.choices);
  return `<figure class="${P}" data-bins="${n}" aria-label="The inductive proof of the pigeonhole principle, run on a placement of balls">
<div class="${P}-head"><label class="${P}-n">n = ${nOptions(n, true)} bins</label><span class="${P}-balls" data-part="balls">n + 1 = ${n + 1} balls</span></div>
<div class="${P}-bins" data-part="bins" role="group" aria-label="Bins">${binsMarkup(state, trace, true)}</div>
<p class="${P}-status" data-part="status" aria-live="polite">${statusText(state)}</p>
<ol class="${P}-trace" data-part="trace" aria-label="Levels of the recursion">${traceMarkup(state, trace, true)}</ol>
<p class="${P}-result" data-part="result">${resultText(state, trace)}</p>
<figcaption>Each row is one level of the inductive step applied to the placement above: the outlined bin is the first bin of that instance, and bins to its left have been discarded. Where the first bin is empty, the proof sets aside any one ball; click a bin on that row to choose which.</figcaption>
</figure>`;
}
