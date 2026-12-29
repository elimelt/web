import { AT, PIPES } from "./model.ts";

const R = 14;

export function render(): string {
  const pipes = PIPES.map(([u, w, flow, room, price]) => {
    const [x1, y1] = AT[u], [x2, y2] = AT[w];
    const d = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / d, uy = (y2 - y1) / d;
    const from = [x1 + ux * R, y1 + uy * R], to = [x2 - ux * (R + 7), y2 - uy * (R + 7)];
    const head = [x2 - ux * (R + 1), y2 - uy * (R + 1)];
    const n = (v: number) => v.toFixed(1);
    const upright = x1 === x2;
    // Labels stand outside the network, except beside the two upright pipes.
    const above = y1 + y2 < 180, level = y1 === y2;
    const mx = (x1 + x2) / 2 + (upright ? 8 : 0), my = (y1 + y2) / 2 + (upright ? 4 : above ? -9 : 19);
    const anchor = level ? "middle" : !upright && u === "s" ? "end" : "start";
    return `<g class="${price ? "lf-priced" : ""}"><line x1="${n(from[0])}" y1="${n(from[1])}" x2="${n(to[0])}" y2="${n(to[1])}"/><path d="M${n(head[0])} ${n(head[1])}L${n(to[0] - uy * 4)} ${n(to[1] + ux * 4)}L${n(to[0] + uy * 4)} ${n(to[1] - ux * 4)}Z"/><text x="${mx}" y="${my}" text-anchor="${anchor}">${flow} of ${room}${price ? `, price ${price}` : ""}</text></g>`;
  }).join("");
  const dots = Object.entries(AT).map(([v, [x, y]]) => `<circle cx="${x}" cy="${y}" r="${R}"/><text class="lf-node" x="${x}" y="${y + 4.5}" text-anchor="middle">${v}</text>`).join("");
  return `<svg viewBox="0 0 420 182" role="img" aria-label="The network with its flow. The two priced pipes, a to c with room for 3 and b to d with room for 6, are the only ones from s, a and b to c, d and t.">
<line class="lf-wall" x1="210" y1="0" x2="210" y2="182"/>${pipes}${dots}</svg>`;
}
