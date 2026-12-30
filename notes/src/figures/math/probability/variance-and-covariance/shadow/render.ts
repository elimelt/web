// A still: Y above the floor of everything that can be computed from X, its
// shadow m(X) straight below it, and another guess g(X) elsewhere on the floor.

const O = [66, 160], M = [214, 146], T = [214, 26], G = [292, 126];
const p = ([x, y]: number[]): string => `${x} ${y}`;

function arrow([ax, ay]: number[], [bx, by]: number[]): string {
  const d = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / d, uy = (by - ay) / d;
  const wing = (s: number) => `${(bx - ux * 8 - s * uy * 4).toFixed(1)} ${(by - uy * 8 + s * ux * 4).toFixed(1)}`;
  return `M${ax} ${ay}L${bx} ${by}M${wing(1)}L${bx} ${by}L${wing(-1)}`;
}
/** A right angle at m(X), between straight up and the direction to a point of the floor. */
function corner(to: number[]): string {
  const d = Math.hypot(to[0] - M[0], to[1] - M[1]), x = ((to[0] - M[0]) / d) * 11, y = ((to[1] - M[1]) / d) * 11;
  return `M${(M[0] + x).toFixed(1)} ${(M[1] + y).toFixed(1)}v-11L${M[0]} ${M[1] - 11}`;
}

export function render(): string {
  return `<svg viewBox="0 4 372 206" role="img" aria-label="An arrow Y rises from a floor. Its shadow m(X) lies on the floor straight below its tip, and a line L goes straight up from there to Y. Another point of the floor, g(X), is further from Y.">
<path class="sh-floor" d="M14 182H296L358 104H76Z"/>
<path class="sh-miss" d="M${p(M)}L${p(G)}L${p(T)}"/><path class="sh-corner" d="${corner(G)}"/>
<path class="sh-left" d="M${p(M)}L${p(T)}"/><path class="sh-guess" d="${arrow(O, M)}"/><path class="sh-y" d="${arrow(O, T)}"/>
<circle cx="${G[0]}" cy="${G[1]}" r="3.4"/>
<text class="sh-y" x="${T[0] - 8}" y="${T[1] + 1}" text-anchor="end">Y</text><text class="sh-guess" x="${M[0]}" y="${M[1] + 19}" text-anchor="middle">m(X)</text><text class="sh-left" x="${M[0] - 7}" y="92" text-anchor="end">L</text><text x="${G[0] + 9}" y="${G[1] + 5}">g(X)</text>
<text class="sh-name" x="14" y="201">everything that can be computed from X</text></svg>`;
}
