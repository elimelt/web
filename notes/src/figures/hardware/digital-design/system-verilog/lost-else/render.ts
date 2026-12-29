// Markup of the two multiplexers. The input that SEL picks is drawn heavier.

import { dot, name, wire } from "../gates/gates.ts";
import { both, START, type Input, type State } from "./model.ts";

const MUX = '<path class="sv-gate" d="M84,34 L116,50 V102 L84,118 Z"/>';

export function muxSvg(s: State, whole: boolean): string {
  const { SEL, I, J } = s.in;
  const picked = (on: boolean) => (on ? "le-on" : "le-off");
  const out = [
    wire("M100,30 V42"),
    name(100, 22, `SEL=${SEL}`, "sv-mid"),
    wire("M36,56 H84", picked(SEL === 1)),
    name(30, 61, `I=${I}`, "sv-end"),
    wire("M116,76 H166", "le-on"),
    name(172, 81, `V=${whole ? s.whole : s.lost}`, "le-v"),
  ];
  if (whole) out.push(wire("M36,96 H84", picked(SEL === 0)), name(30, 101, `J=${J}`, "sv-end"));
  else out.push(wire("M144,76 V140 H56 V96 H84", `sv-unmeant ${picked(SEL === 0)}`), dot(144, 76, "sv-unmeant"));
  return out.join("") + MUX + name(90, 61, "1", "sv-pin") + name(90, 101, "0", "sv-pin");
}

const button = (s: State, n: Input) => `<button type="button" data-in="${n}" aria-pressed="${s.in[n] === 1}" disabled><code>${n} = ${s.in[n]}</code></button>`;
export const buttonsHtml = (s: State): string => (["SEL", "I", "J"] as Input[]).map((n) => button(s, n)).join("");

export const sayHtml = (s: State): string =>
  both(s)
    ? "<strong>With these same inputs, this <code>V</code> has been 0 and has been 1.</strong>"
    : `<code>V</code> is made from ${s.in.SEL ? "<code>I</code>" : "<code>V</code>"}.`;
export const sayWhole = (s: State): string => `<code>V</code> is made from <code>${s.in.SEL ? "I" : "J"}</code>.`;

const half = (part: string, code: string, label: string, whole: boolean, say: string) => `<div>
<pre><code>if (SEL) V = I;\n${code}</code></pre>
<svg class="sv-svg" data-part="${part}" viewBox="0 6 204 140" role="img" aria-label="${label}">${muxSvg(START, whole)}</svg>
<p data-part="say-${part}" aria-live="polite">${say}</p></div>`;

export const render = (): string => `<div class="le-in" data-part="inputs" role="group" aria-label="Inputs of both circuits">${buttonsHtml(START)}</div>
<div class="le-pair">${half("whole", "else V = J;", "A multiplexer. SEL picks I on pin 1 or J on pin 0, and the pick is V.", true, sayWhole(START))}
${half("lost", "&nbsp;", "The same multiplexer with pin 0 wired back to its own output, V.", false, sayHtml(START))}</div>`;
