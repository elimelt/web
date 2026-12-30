// A still: when, on average, each of 100 servers gets its first request.

export const N = 100;

/** Mean number of requests until `found` of the N servers have had one. */
export function when(found: number): number {
  let sum = 0;
  for (let left = N; left > N - found; left--) sum += N / left;
  return sum;
}

const END = when(N);
const at = (k: number): number => (when(k) / END) * 100;

export function render(): string {
  const marks = Array.from({ length: N }, (_, i) => `<path class="cl-mark" stroke="currentColor" d="M${at(i + 1).toFixed(3)} 0V100"/>`).join("");
  const names = [50, 90, 99, 100].map((k) => `<span class="cl-${k}" style="left:${at(k)}%"><b>${k === N ? "last" : `${k}th`}</b>${Math.round(when(k))}</span>`).join("");
  return `<p class="cl-title">Requests sent when each new server gets its first, on average</p>
<div class="cl-strip" role="img" aria-label="One mark per server. The marks crowd at the start and thin out: the 50th server comes after 69 requests, the 90th after 226, the 99th after 419 and the last after 519."><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${marks}</svg></div>
<div class="cl-names" aria-hidden="true"><span class="cl-zero" style="left:0"><b>server</b>requests</span>${names}</div>`;
}
