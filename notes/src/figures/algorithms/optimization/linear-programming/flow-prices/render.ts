import { AT, PIPES, START, cutFound, largest, type State } from "./model.ts";

const R = 14;
const n = (v: number) => v.toFixed(1);

const WALL = 160;

/** Where a pipe's label stands: outside the network, or left or right of an
 * upright pipe. No label may stand on the line that shows the cut. */
function place(i: number) {
  const [u, w] = PIPES[i], [x1, y1] = AT[u], [x2, y2] = AT[w];
  const upright = x1 === x2, level = y1 === y2, above = y1 + y2 < 180;
  return {
    level,
    x: (x1 + x2) / 2 + (upright ? (x1 < WALL ? -9 : 8) : level ? 11 : 0),
    y: (y1 + y2) / 2 + (upright ? 1 : above ? -9 : 20),
    next: upright || !above ? 15 : -15,
    anchor: level ? "middle" : u === "s" || (upright && x1 < WALL) ? "end" : "start",
  };
}

export const label = (s: State, i: number): string => {
  const { flow, room } = largest(s.wide), [u, w, , , price] = PIPES[i];
  return `Pipe from ${u} to ${w}, ${flow[i]} of ${room[i]}${s.tried.includes(i) ? `, price ${price}` : ""}. Give it room for one more`;
};

export function texts(s: State, i: number): string {
  const { flow, room } = largest(s.wide), p = place(i);
  const known = s.tried.includes(i) ? `<tspan class="${PIPES[i][4] ? "lf-price" : "lf-zero"}">price ${PIPES[i][4]}</tspan>` : "";
  const text = (y: number, inner: string) => `<text x="${n(p.x)}" y="${n(y)}" text-anchor="${p.anchor}">${inner}</text>`;
  const amount = `<tspan class="lf-room">${flow[i]} of ${room[i]}</tspan>`;
  if (p.level) return text(p.y, `${amount}${known && `, ${known}`}`);
  return text(p.y, amount) + (known && text(p.y + p.next, known));
}

export const isFull = (s: State, i: number): boolean => largest(s.wide).flow[i] === largest(s.wide).room[i];
export const isPriced = (s: State, i: number): boolean => s.tried.includes(i) && PIPES[i][4] > 0;

export const cut = (s: State): string =>
  cutFound(s) ? `<line class="lf-wall" x1="${WALL}" y1="0" x2="${WALL}" y2="182"/><text class="lf-cut" x="${WALL + 8}" y="87">smallest</text><text class="lf-cut" x="${WALL + 8}" y="102">cut: ${largest(s.wide).total}</text>` : "";

export function sentence(s: State): string {
  const { room, total } = largest(s.wide);
  if (s.wide < 0) return `${total} units flow from <i>s</i> to <i>t</i>.`;
  const [u, w] = PIPES[s.wide];
  return `With room for ${room[s.wide]} from <i>${u}</i> to <i>${w}</i>, ${total === 9 ? "still 9" : total} units flow from <i>s</i> to <i>t</i>.`;
}

export function render(s: State = START): string {
  const pipes = PIPES.map(([u, w], i) => {
    const [x1, y1] = AT[u], [x2, y2] = AT[w];
    const d = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / d, uy = (y2 - y1) / d;
    const from = [x1 + ux * R, y1 + uy * R], to = [x2 - ux * (R + 9), y2 - uy * (R + 9)];
    const head = [x2 - ux * (R + 1), y2 - uy * (R + 1)];
    const ends = `x1="${n(from[0])}" y1="${n(from[1])}" x2="${n(to[0])}" y2="${n(to[1])}"`;
    return `<g class="lf-pipe${isFull(s, i) ? " lf-full" : ""}${isPriced(s, i) ? " lf-priced" : ""}" data-pipe="${i}" role="button" tabindex="0" aria-pressed="${s.wide === i}" aria-label="${label(s, i)}"><line class="lf-hit" ${ends}/><line class="lf-glow" ${ends}/><line class="lf-line" ${ends}/><path d="M${n(head[0])} ${n(head[1])}L${n(to[0] - uy * 5)} ${n(to[1] + ux * 5)}L${n(to[0] + uy * 5)} ${n(to[1] - ux * 5)}Z"/><g data-text="${i}">${texts(s, i)}</g></g>`;
  }).join("");
  const dots = Object.entries(AT).map(([v, [x, y]]) => `<circle cx="${x}" cy="${y}" r="${R}"/><text class="lf-node" x="${x}" y="${y + 4.5}" text-anchor="middle">${v}</text>`).join("");
  return `<svg viewBox="0 0 420 188" role="group" aria-label="The network with its flow. Three pipes are full: a to b, a to c and b to d."><g data-part="cut">${cut(s)}</g>${pipes}${dots}</svg>
<p class="lf-say"><span data-part="say" aria-live="polite">${sentence(s)}</span> <button type="button" name="undo" disabled${s.wide < 0 ? " hidden" : ""}>Undo</button></p>`;
}
