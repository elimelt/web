// The chart's markup. Lines are drawn in a stretched SVG; words and handles
// are HTML on top of it, so they keep their size on a phone.

import { count } from "#lib/format.ts";
import { asksWinFrom, at, CORES, curve, MOST_LINES, TOP, type Way } from "./model.ts";

export interface State {
  cores: number;
  /** The reader's guess for 1 line and for 16. */
  guess: [number, number];
  shown: boolean;
  /** Whether the reader has moved the guess. */
  moved: boolean;
}

export const OPENING: State = { cores: 4, guess: [1000, 2000], shown: true, moved: false };

const WIDE = MOST_LINES + 1;
export const x = (lines: number): number => (lines / WIDE) * 100;
export const y = (cycles: number): number => (1 - cycles / TOP) * 100;
const n = (v: number): string => v.toFixed(2);

const NAMES: Record<Way, string> = {
  share: "every core changes the lines itself",
  call: "ask the owner, wait for the answer",
  post: "ask, and don’t wait",
};

function line(way: Way, cores: number): string {
  const p = curve(way, cores);
  const path = p.map((q) => `${n(x(q.lines))},${n(y(q.mid))}`).join(" ");
  const band = [...p.map((q) => [q.lines, q.high]), ...p.map((q) => [q.lines, q.low]).reverse()];
  return `<g class="${way}"><polygon points="${band.map(([l, c]) => `${n(x(l))},${n(y(c))}`).join(" ")}"/><polyline points="${path}"/></g>`;
}

export const lines = (s: State): string =>
  `${[1000, 2000, 3000].map((c) => `<line class="grid" x1="0" x2="100" y1="${n(y(c))}" y2="${n(y(c))}"/>`).join("")}
${line("share", s.cores)}${s.shown ? line("call", s.cores) + line("post", s.cores) : ""}
<line class="guess" x1="${n(x(1))}" x2="${n(x(MOST_LINES))}" y1="${n(y(s.guess[0]))}" y2="${n(y(s.guess[1]))}"/>`;

export function labels(s: State): string {
  const share = curve("share", s.cores);
  // Left of its line and above it, where nothing else is drawn.
  const from = 9;
  const above = Math.max(at(share, from), at(share, from - 1)) + 60;
  const word = (way: Way, right: number, cycles: number) =>
    `<span class="${way}" style="right:${n(100 - x(right))}%;bottom:${n(100 - y(cycles))}%">${NAMES[way]}</span>`;
  const flat = (way: Way) => word(way, WIDE, Math.max(...curve(way, s.cores).filter((p) => p.lines > 5).map((p) => p.mid)) + 25);
  // Above the right-hand handle. Hidden without scripts, like the line itself.
  const guess = `<span class="guess" style="right:0;bottom:${n(100 - y(s.guess[1] + 130))}%">your guess</span>`;
  return word("share", from, above) + guess + (s.shown ? flat("call") + flat("post") : "");
}

export function note(s: State): string {
  if (!s.shown) return "Drag the two ends to where you expect the cost of asking the owner and waiting.";
  const call = curve("call", s.cores);
  const from = asksWinFrom(s.cores);
  const wins = from ? `With ${s.cores} cores at work, asking and waiting is cheaper from ${from} line${from > 1 ? "s" : ""} up.` : `With ${s.cores} cores at work, sharing is never dearer.`;
  const guess = s.moved ? ` Your guess was ${count(s.guess[0])} and ${count(s.guess[1])}.` : "";
  return `${wins} It costs ${count(call[0].mid)} cycles for 1 line and ${count(call.at(-1)!.mid)} for ${MOST_LINES}.${guess}`;
}

export const handleText = (i: number, cycles: number): string => `${count(cycles)} cycles for ${i ? `${MOST_LINES} lines` : "1 line"}`;

const handle = (i: 0 | 1): string =>
  `<span class="handle" data-part="end${i}" role="slider" tabindex="0" aria-orientation="vertical" aria-label="Your guess for ${i ? `${MOST_LINES} lines` : "1 line"}" aria-valuemin="0" aria-valuemax="${TOP}" aria-valuenow="${OPENING.guess[i]}" aria-valuetext="${handleText(i, OPENING.guess[i])}" style="left:${n(x(i ? MOST_LINES : 1))}%;top:${n(y(OPENING.guess[i]))}%"></span>`;

export function render(): string {
  return `<p class="title">What one update costs the core that wants it, in cycles</p>
<div class="plot" data-part="plot">
<svg viewBox="0 0 100 100" preserveAspectRatio="none" data-part="lines" aria-hidden="true">${lines(OPENING)}</svg>
<div class="ys" aria-hidden="true">${[0, 1000, 2000, 3000].map((c) => `<span style="top:${n(y(c))}%">${count(c)}</span>`).join("")}</div>
<div class="words" data-part="words">${labels(OPENING)}</div>
${handle(0)}${handle(1)}
</div>
<div class="xs" aria-hidden="true">${[1, 2, 4, 8, 12, 16].map((l) => `<span style="left:${n(x(l))}%">${l}</span>`).join("")}</div>
<p class="axis">cache lines in the update</p>
<div class="foot">
<p data-part="note" aria-live="polite">${note(OPENING)}</p>
<div class="controls"><button type="button" name="show">Show what it cost</button>
<fieldset><legend>Cores at work</legend>${CORES.map((c) => `<label><input type="radio" name="cores" value="${c}"${c === OPENING.cores ? " checked" : ""} disabled>${c}</label>`).join("")}</fieldset></div>
</div>`;
}
