import { STAMPS, estimate, legs, possible } from "./model.ts";

const PX = 28;
const X0 = 26;
const TOP = 34;
const LOW = 126;
const x = (ms: number) => X0 + ms * PX;
const f = (n: number) => Number(n.toFixed(1)).toString();

function arrow(x1: number, y1: number, x2: number, y2: number): string {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const [ux, uy] = [(x2 - x1) / len, (y2 - y1) / len];
  const [ex, ey] = [x2 - ux * 6, y2 - uy * 6];
  return `<path class="of-msg" d="M${f(x1)} ${y1}L${f(ex - ux * 7)} ${f(ey - uy * 7)}"/><path class="of-head" d="M${f(ex)} ${f(ey)}L${f(ex - ux * 9 - uy * 4)} ${f(ey - uy * 9 + ux * 4)}L${f(ex - ux * 9 + uy * 4)} ${f(ey - uy * 9 - ux * 4)}Z"/>`;
}

export function drawing(ahead: number): string {
  const [t1, t2, t3, t4] = STAMPS;
  const { request, reply } = legs(ahead);
  const [a, b, c, d] = [x(0), x(request), x(request + t3 - t2), x(t4 - t1)];
  const mid = (TOP + LOW) / 2;
  // Where T2's label ends; both labels stay inside the drawing.
  const left = Math.min(Math.max(b + 6, 50), 300);
  return `<svg viewBox="0 0 360 160" aria-hidden="true">
<path class="of-line" d="M8 ${TOP}H352M8 ${LOW}H352"/>
${arrow(a, TOP, b, LOW)}${arrow(c, LOW, d, TOP)}
<g class="of-dot"><circle cx="${a}" cy="${TOP}" r="4"/><circle cx="${f(b)}" cy="${LOW}" r="4"/><circle cx="${f(c)}" cy="${LOW}" r="4"/><circle cx="${d}" cy="${TOP}" r="4"/></g>
<text class="of-who" x="180" y="${TOP - 12}" text-anchor="middle">client</text>
<text class="of-who" x="${b < 180 ? 340 : 20}" y="${LOW + 21}" text-anchor="${b < 180 ? "end" : "start"}">server</text>
<text x="${a}" y="${TOP - 12}" text-anchor="middle">T1 = ${t1}</text><text x="${d}" y="${TOP - 12}" text-anchor="middle">T4 = ${t4}</text>
<text x="${f(left)}" y="${LOW + 21}" text-anchor="end">T2 = ${t2}</text><text x="${f(left + 14)}" y="${LOW + 21}">T3 = ${t3}</text>
<text class="of-leg" x="${f((a + b) / 2 + 9)}" y="${mid - 6}">${f(request)} ms</text><text class="of-leg" x="${f((c + d) / 2 + (d - c < 40 ? -9 : 9))}" y="${mid + 14}"${d - c < 40 ? ' text-anchor="end"' : ""}>${f(reply)} ms</text>
</svg>`;
}

export function say(ahead: number): string {
  const { request, reply } = legs(ahead);
  return `If the server is ${ahead} ms ahead, the request took ${f(request)} ms and the reply ${f(reply)}. NTP’s estimate is ${f(estimate().offset)} ms.`;
}

export const START = 13;

export function render(): string {
  const [low, high] = possible();
  return `<div data-part="drawing">${drawing(START)}</div>
<label class="of-slide"><span data-part="say">${say(START)}</span><input type="range" name="ahead" min="${low}" max="${high}" step="1" value="${START}" disabled></label>`;
}
