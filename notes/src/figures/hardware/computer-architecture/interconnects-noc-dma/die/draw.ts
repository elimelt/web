// The die in SVG: tiles, links as arrows whose width is their flits, and a
// ring of links. Controllers are buttons laid over it, so they can be dragged.
import { K, head, route, xOf, yOf, type Loads, type Ring } from "./model.ts";

export const SIZE = 400;
const PITCH = 48;
const EDGE = 32;
/** Units of width for one flit; the same in every state. */
const FLIT = 0.115;
export const LETTERS = "ABCD";
const X = [1, 0, -1, 0];
const Y = [0, 1, 0, -1];

export const at = (i: number): number => EDGE + i * PITCH;
export const nearest = (v: number): number => Math.max(0, Math.min(K - 1, Math.round((v * SIZE - EDGE) / PITCH)));
export const name = (t: number): string => `column ${xOf(t) + 1}, row ${yOf(t) + 1}`;
const f = (n: number): string => n.toFixed(2).replace(/\.?0+$/, "");

export function tiles(): string {
  let grid = "";
  for (let i = 0; i < K; i++) grid += `<path class="nd-grid" d="M${at(0)} ${at(i)}H${at(K - 1)}M${at(i)} ${at(0)}V${at(K - 1)}"/>`;
  let out = "";
  for (let t = 0; t < K * K; t++) out += `<rect class="nd-tile" x="${at(xOf(t)) - 9}" y="${at(yOf(t)) - 9}" width="18" height="18" rx="3"/>`;
  return grid + out;
}

/** Traffic keeps to the right, so the two directions between a pair stay apart. */
export function arrows(l: Loads): string {
  let out = "";
  for (let i = 0; i < l.request.length; i++) {
    const n = l.request[i] + l.reply[i];
    if (!n) continue;
    const d = i & 3;
    const [dx, dy, rx, ry] = [X[d], Y[d], -Y[d], X[d]];
    const x = at(xOf(i >> 2));
    const y = at(yOf(i >> 2));
    const p = (along: number, side: number) => `${f(x + dx * along + rx * side)} ${f(y + dy * along + ry * side)}`;
    const w = n * FLIT;
    const point = Math.min(7, 2 + w);
    const strip = (from: number, to: number, kind: string) => {
      const [a, b] = [1 + from, 1 + to];
      if (b - a < 0.05) return "";
      // Each class keeps its part of the arrow's head.
      const tip = (s: number) => PITCH - 11 - point * Math.abs((s - 1) / w - 0.5) * 2;
      const mid = 1 + w / 2;
      const between = a < mid && b > mid ? `L${p(tip(mid), mid)}` : "";
      return `<path class="nd-${kind}" d="M${p(11, a)}L${p(tip(a), a)}${between}L${p(tip(b), b)}L${p(11, b)}Z"/>`;
    };
    out += strip(0, l.request[i] * FLIT, "request") + strip(l.request[i] * FLIT, w, "reply");
  }
  const d = l.busiest & 3;
  const w = l.most * FLIT;
  const x = at(xOf(l.busiest >> 2)) + X[d] * (PITCH / 2) - Y[d] * (w + (Y[d] ? 12 : 11));
  const y = at(yOf(l.busiest >> 2)) + Y[d] * (PITCH / 2) + X[d] * (w + 11);
  return `${out}<text class="nd-most" x="${f(x)}" y="${f(y + 4)}">${Math.round(l.most)}</text>`;
}

/** Shared buffers are drawn as one lane; separate ones as a lane for each class. */
export function ringSvg(r: Ring, separate: boolean): string {
  const lane = { request: separate ? -3.5 : 0, reply: separate ? 3.5 : 0 };
  // Sideways from the direction of travel: left of it is outside the ring.
  const aside = (d: number, by: number) => [-Y[d] * by, X[d] * by];
  const thin = r.corners
    .map((c) => {
      const [a, b] = [c.holds & 3, c.waits & 3];
      const [oa, ob] = [aside(a, lane[c.kind]), aside(b, lane[c.kind])];
      const turn = c.waits >> 2;
      const pts = [
        [at(xOf(c.from)) + oa[0], at(yOf(c.from)) + oa[1]],
        [at(xOf(turn)) + oa[0] + ob[0], at(yOf(turn)) + oa[1] + ob[1]],
        [at(xOf(c.to)) + ob[0], at(yOf(c.to)) + ob[1]],
      ];
      return `<path class="nd-way nd-${c.kind}" d="M${pts.map((p) => p.map(f).join(" ")).join("L")}"/>`;
    })
    .join("");
  // Straight sides, then a hook around each corner in the colour of the packet that turns there.
  const n = r.links.length;
  const hooks = r.links
    .map((l, i) => {
      const next = r.links[(i + 1) % n];
      const c = r.corners.find((q) => q.holds === l) ?? r.corners.find((q) => route(q.from, q.to, q.kind === "request").includes(next)) ?? r.corners[0];
      const [x, y] = [at(xOf(next >> 2)), at(yOf(next >> 2))];
      const s = lane[c.kind];
      const [a, b] = [l & 3, next & 3];
      const h = PITCH / 2 - (separate ? 7 : 1);
      const [oa, ob] = [aside(a, s), aside(b, s)];
      const turn = a !== b;
      const cx = x + (turn ? oa[0] + ob[0] : oa[0]);
      const cy = y + (turn ? oa[1] + ob[1] : oa[1]);
      const x1 = x - X[a] * h + oa[0];
      const y1 = y - Y[a] * h + oa[1];
      const x2 = x + X[b] * h + ob[0];
      const y2 = y + Y[b] * h + ob[1];
      const ex = x2 - X[b] * 7;
      const ey = y2 - Y[b] * 7;
      return `<path class="nd-hook nd-${c.kind}" d="M${f(x1)} ${f(y1)}L${f(cx - X[a] * 8)} ${f(cy - Y[a] * 8)}Q${f(cx)} ${f(cy)} ${f(cx + X[b] * 8)} ${f(cy + Y[b] * 8)}L${f(ex)} ${f(ey)}"/><path class="nd-head nd-${c.kind}" d="M${f(x2)} ${f(y2)}L${f(ex - Y[b] * 6)} ${f(ey + X[b] * 6)}L${f(ex + Y[b] * 6)} ${f(ey - X[b] * 6)}Z"/>`;
    })
    .join("");
  // Letters by the link each packet holds, outside the ring.
  const letters = r.corners
    .map((c, i) => {
      const [t, d] = [c.holds >> 2, c.holds & 3];
      const x = at(xOf(t)) + (X[d] * PITCH) / 2 + Y[d] * 16;
      const y = at(yOf(t)) + (Y[d] * PITCH) / 2 - X[d] * 16;
      return `<text class="nd-letter" x="${f(x)}" y="${f(y + 4.5)}">${LETTERS[i]}</text>`;
    })
    .join("");
  return thin + hooks + letters;
}

/** A chain of links as one line with a head, to the right of the way it goes. */
export function chainSvg(links: number[]): string {
  if (!links.length) return "";
  const side = (d: number) => [-Y[d] * 4, X[d] * 4];
  const pts: number[][] = [];
  links.forEach((l, i) => {
    const d = l & 3;
    const [ox, oy] = side(d);
    const before = i ? links[i - 1] & 3 : -1;
    const [px, py] = before >= 0 && before !== d ? side(before) : [0, 0];
    if (before !== d) pts.push([at(xOf(l >> 2)) + ox + px, at(yOf(l >> 2)) + oy + py]);
  });
  const last = links.at(-1)!;
  const d = last & 3;
  const [ox, oy] = side(d);
  const [x, y] = [at(xOf(head(last))) + ox - X[d] * 10, at(yOf(head(last))) + oy - Y[d] * 10];
  pts.push([x - X[d] * 7, y - Y[d] * 7]);
  const [ex, ey] = pts.at(-1)!;
  return `<path class="nd-chain" d="M${pts.map((p) => p.map(f).join(" ")).join("L")}"/><path class="nd-chain-head" d="M${f(x)} ${f(y)}L${f(ex - Y[d] * 5)} ${f(ey + X[d] * 5)}L${f(ex + Y[d] * 5)} ${f(ey - X[d] * 5)}Z"/>`;
}

export const place = (t: number): string => `left:${f((at(xOf(t)) / SIZE) * 100)}%;top:${f((at(yOf(t)) / SIZE) * 100)}%`;
export const label = (t: number, i: number): string => `Memory controller ${i + 1} at ${name(t)}. Arrow keys move it.`;

/** The die with its controllers; the drawing itself goes in the part "links". */
export function die(controllers: number[], links: string, title: string): string {
  const buttons = controllers.map((t, i) => `<button type="button" class="nd-mc" data-i="${i}" style="${place(t)}" aria-label="${label(t, i)}" disabled>M</button>`).join("");
  return `<div class="nd-die" data-part="die"><svg viewBox="0 0 ${SIZE} ${SIZE}" role="img" aria-label="${title}">${tiles()}<g data-part="links">${links}</g></svg>${buttons}</div>`;
}
