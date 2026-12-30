import { EDGES, SPOTS, cheaperPath, side, tree, type Edge } from './model.ts';

const at = (cost: number) => EDGES.find((e) => e[0] === cost)!;
const line = ([, u, v]: Edge, cls: string) =>
  `<line class="${cls}" x1="${SPOTS[u][0]}" y1="${SPOTS[u][1]}" x2="${SPOTS[v][0]}" y2="${SPOTS[v][1]}"/>`;

function cost(e: Edge, asked: Edge): string {
  const [[x1, y1], [x2, y2]] = [SPOTS[e[1]], SPOTS[e[2]]];
  const [x, y] = [(x1 + x2) / 2, (y1 + y2) / 2];
  return `<g class="te-cost${e === asked ? ' asked' : ''}"><circle cx="${x}" cy="${y}" r="${e === asked ? 13 : 10}"/><text x="${x}" y="${y + 5}">${e[0]}</text></g>`;
}

function panel(asked: Edge, title: string, words: string): string {
  const inTree = tree();
  const path = cheaperPath(asked);
  const inside = side(asked);
  // The path gets a wide band; the side of the cut a filled one around its vertices.
  const under = path
    ? path.map((e) => line(e, 'te-band')).join('')
    : `<polygon class="te-side" points="${[...inside].map((v) => SPOTS[v]).sort((p, q) => Math.atan2(p[1] - 105, p[0] - 115) - Math.atan2(q[1] - 105, q[0] - 115)).map((p) => p.join()).join(' ')}"/>`;
  return `<div class="te-panel"><p><b>${title}</b> ${words}</p>
<svg viewBox="0 0 330 210" aria-hidden="true">${under}
${EDGES.map((e) => line(e, inTree.includes(e) ? 'te-tree' : e === asked ? 'te-out' : 'te-other')).join('')}
${EDGES.map((e) => cost(e, asked)).join('')}
${Object.entries(SPOTS).map(([v, [x, y]]) => `<g class="te-spot"><circle cx="${x}" cy="${y}" r="12"/><text x="${x}" y="${y + 5}">${v}</text></g>`).join('')}
</svg></div>`;
}

export const render = () => [
  panel(at(7), 'Edge 7 is not in the MST.', 'The cheaper edges 2, 4 and 3 join its ends.'),
  panel(at(6), 'Edge 6 is in the MST.', 'It is the cheapest edge that leaves the shaded set.'),
].join('\n');
