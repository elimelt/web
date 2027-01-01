// A still: the step "1 if a request takes 100 ms or longer" and the line
// x/100 above it. The two touch at 0 and at 100, where the worst case sits.

const MAX = 200; // ms, across the whole drawing
const TOP = 2;
const X = (ms: number): string => `${(ms / MAX) * 100}%`;
const Y = (v: number): string => `${(1 - v / TOP) * 100}%`;

const at = (ms: number, v: number, cls: string, text = ""): string => `<span class="ls-${cls}" style="left:${X(ms)};top:${Y(v)}">${text}</span>`;

export function render(): string {
  return `<div class="ls-plot" role="img" aria-label="A step that is 0 below 100 ms and 1 from there on, and the line x over 100 above it. They touch at 0 ms and at 100 ms.">
<svg viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden="true"><path class="ls-step" fill="none" stroke="currentColor" d="M0 100H100V50H200"/><path class="ls-line" fill="none" stroke="currentColor" d="M0 100L200 0"/></svg>
${at(0, 0, "dot")}${at(100, 1, "dot")}
${at(200, 1, "name", "1 if slow, 0 if not")}${at(150, 1.5, "name ls-green", "x / 100")}
</div>
<div class="ls-axis"><span style="left:0">0 ms<b>90% of requests</b></span><span style="left:50%">100 ms<b>10% of requests</b></span><span style="right:0">200 ms</span></div>`;
}
