// A still: how many of 100 servers have had a request, against requests sent.
// Each step stands at the mean number of requests until that server.

export const N = 100;

/** Mean number of requests until `found` of the N servers have had one. */
export function when(found: number): number {
  let sum = 0;
  for (let left = N; left > N - found; left--) sum += N / left;
  return sum;
}

/** Right edge in requests: a little past the last server. */
export const FAR = 540;
const x = (requests: number): number => (requests / FAR) * 100;

export function render(): string {
  const steps = Array.from({ length: N }, (_, i) => `H${x(when(i + 1)).toFixed(3)}V${(N - 1 - i).toFixed(2)}`).join("");
  const rows = [0, 50, 100].map((k) => `<i class="cl-row" style="top:${100 - k}%"></i><span class="cl-tick" style="top:${100 - k}%">${k}</span>`).join("");
  const names = [
    { k: 50, text: "half" },
    { k: 90, text: "the 90th" },
    { k: 99, text: "the 99th" },
    { k: 100, text: "the last" },
  ].map(({ k, text }) => `<span class="cl-name cl-${k}" style="left:${x(when(k)).toFixed(2)}%;top:${N - k}%"><b>${text}</b> after ${Math.round(when(k))}</span><i class="cl-dot" style="left:${x(when(k)).toFixed(2)}%;top:${N - k}%"></i>`).join("");
  const ticks = [0, 100, 200, 300, 400, 500].map((t) => `<span style="left:${x(t)}%">${t}</span>`).join("");
  return `<p class="cl-title">Servers that have had a request</p>
<div class="cl-plot" role="img" aria-label="Servers reached against requests sent, on average. The line climbs steeply and then flattens: 50 servers after 69 requests, 90 after 226, 99 after 419 and the last after 519.">${rows}
<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="cl-line" fill="none" stroke="currentColor" d="M0 100${steps}"/></svg>${names}</div>
<div class="cl-axis" aria-hidden="true">${ticks}</div>
<p class="cl-under">requests sent, on average</p>`;
}
