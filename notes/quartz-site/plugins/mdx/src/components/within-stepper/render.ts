// Markup for the recursive-query figure, built entirely at build time. The
// same graph is drawn twice: once with the edges the book's recursive CTEs
// follow down from United States and Europe, once with the edges the upward
// evaluation follows from every person. Each followed edge carries the
// iteration that followed it, read from the evaluation in model.ts. A table
// of the denormalized documents and the three evaluations' counters follow.

import { esc } from "../../shared/format";
import {
  BOX_H,
  BOX_W,
  documents,
  EDGES,
  edgeMarks,
  reached,
  ROW_Y,
  run,
  USA,
  EUROPE,
  VERTICES,
  VIEW_H,
  VIEW_W,
  type Mark,
} from "./model";

export interface Props {
  /** Accepted for old markup; the figure shows every evaluation. */
  mode?: unknown;
}

export type Direction = "backward" | "forward";
export const DIRECTIONS: Direction[] = ["backward", "forward"];

/** Font sizes of the SVG text classes in viewBox units: desktop, phone (style.scss). */
export const FONT = { "wst-name": [13, 19], "wst-elabel": [11, 16], "wst-btext": [10, 14] } as const;

const cy = (v: number) => ROW_Y[VERTICES[v].row];

/** Endpoints of an edge: top centre of the tail's box to bottom centre of the head's box. */
export function edgeEnds(i: number): [number, number, number, number] {
  const e = EDGES[i];
  return [VERTICES[e.tail].x, cy(e.tail) - BOX_H / 2, VERTICES[e.head].x, cy(e.head) + BOX_H / 2 + 1];
}

/** Which side of its edge each born_in or lives_in label sits on (sign of the left normal). */
const LABEL_SIDE: Record<number, 1 | -1> = { 11: -1, 12: -1, 13: 1, 14: -1 };

/** Half width and half height of an edge label at the phone font size, in viewBox units. */
export const LABEL_HALF = [26.5, 8.5] as const;

/**
 * Centre of the label of a born_in or lives_in edge: beside the edge at its
 * midpoint, pushed along the normal until the label's box clears the line by
 * 4 units, so no line runs through the text.
 */
export function edgeLabelAt(i: number): [number, number] {
  const [x1, y1, x2, y2] = edgeEnds(i);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const side = LABEL_SIDE[i] ?? 1;
  const nx = (-dy / len) * side;
  const ny = (dx / len) * side;
  const d = Math.abs(nx) * LABEL_HALF[0] + Math.abs(ny) * LABEL_HALF[1] + 4;
  return [x1 + dx / 2 + nx * d, y1 + dy / 2 + ny * d];
}

/** Text of an edge's iteration badge. */
export const badgeText = (m: Mark): string => `${m.iter}${m.rows > 1 ? ` ×${m.rows}` : ""}`;

/**
 * Centre of an edge's badge: the middle of a within edge, and a fifth of the
 * way up a born_in or lives_in edge, below its label.
 */
export function badgeAt(i: number): [number, number] {
  const [x1, y1, x2, y2] = edgeEnds(i);
  const t = EDGES[i].label === "within" ? 0.5 : 0.2;
  return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];
}

/** Half width and half height of a badge's pill, sized for the phone font. */
export function badgeHalf(text: string): [number, number] {
  return [Math.max(text.length * FONT["wst-btext"][1] * 0.3 + 5, 10), FONT["wst-btext"][1] * 0.5 + 2.5];
}

const f1 = (v: number) => v.toFixed(1);

function arrowHead(x1: number, y1: number, x2: number, y2: number): string {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const bx = x2 - ux * 8;
  const by = y2 - uy * 8;
  return `<polygon points="${f1(x2)},${f1(y2)} ${f1(bx - uy * 3.5)},${f1(by + ux * 3.5)} ${f1(bx + uy * 3.5)},${f1(by - ux * 3.5)}"/>`;
}

const answer = () => run("backward").at(-1)!.matched;

export function graphSvg(dir: Direction): string {
  const marks = edgeMarks(dir);
  const seen = new Set(reached(dir));
  const match = new Set(answer());
  const cls = (v: number) => {
    const c = ["wst-node", VERTICES[v].kind === "person" ? "wst-person" : "wst-loc"];
    if (VERTICES[v].kind === "person") c.push(match.has(v) ? "wst-match" : "wst-reject");
    else if (v === USA || v === EUROPE) c.push("wst-target");
    if (VERTICES[v].kind === "location" && seen.has(v)) c.push("wst-reached");
    return c.join(" ");
  };
  const edges = EDGES.map((e, i) => {
    const [x1, y1, x2, y2] = edgeEnds(i);
    const hot = marks.has(i);
    const what = e.label === "within" ? "within" : e.label === "born_in" ? "born in" : "lives in";
    const m = marks.get(i);
    const title = `${VERTICES[e.tail].name} ${what} ${VERTICES[e.head].name}${
      m ? (m.iter === "J" ? ", followed by the join" : `, followed in iteration ${m.iter}${m.rows > 1 ? ` by ${m.rows} rows` : ""}`) : ", not followed"
    }`;
    return `<g class="wst-edge wst-${e.label}${hot ? " wst-hot" : ""}"><title>${esc(title)}</title><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>${arrowHead(x1, y1, x2, y2)}</g>`;
  });
  const labels = EDGES.flatMap((e, i) => {
    if (e.label === "within") return [];
    const [x, y] = edgeLabelAt(i);
    return [`<text class="wst-elabel" text-anchor="middle" x="${f1(x)}" y="${f1(y)}">${e.label === "born_in" ? "born in" : "lives in"}</text>`];
  });
  const nodes = VERTICES.map((v, i) => {
    const y = cy(i);
    const r = v.kind === "person" ? BOX_H / 2 : 5;
    return `<g class="${cls(i)}"><title>${esc(v.name)}</title><rect x="${v.x - BOX_W / 2}" y="${y - BOX_H / 2}" width="${BOX_W}" height="${BOX_H}" rx="${r}"/><text class="wst-name" text-anchor="middle" x="${v.x}" y="${y}">${esc(v.label)}</text></g>`;
  });
  const badges = [...marks].map(([i, m]) => {
    const [x, y] = badgeAt(i);
    const text = badgeText(m);
    const [hw, hh] = badgeHalf(text);
    return `<g class="wst-badge"><rect x="${f1(x - hw)}" y="${f1(y - hh)}" width="${f1(2 * hw)}" height="${f1(2 * hh)}" rx="${f1(hh)}"/><text class="wst-btext" text-anchor="middle" x="${f1(x)}" y="${f1(y)}">${esc(text)}</text></g>`;
  });
  const n = [...seen].filter((v) => VERTICES[v].kind === "location").length;
  const aria =
    dir === "backward"
      ? `The graph with the edges the recursive CTEs follow down from United States and Europe: ${n} of ${VERTICES.filter((v) => v.kind === "location").length} locations reached.`
      : `The graph with the edges the upward evaluation follows from every person: ${n} of ${VERTICES.filter((v) => v.kind === "location").length} locations reached.`;
  return `<svg class="wst-svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}" role="img" aria-label="${esc(aria)}">${edges.join("")}${nodes.join("")}${labels.join("")}${badges.join("")}</svg>`;
}

/** The counters at the end of an evaluation, as the line under its panel shows them. */
export function tally(mode: Direction | "document"): string {
  const s = run(mode).at(-1)!;
  if (mode === "document") return `${s.docs} documents read · 0 edges read`;
  return `${s.rows} rows produced · ${s.searches} index searches`;
}

export const HEAD: Record<Direction | "document", [string, string]> = {
  backward: ["From the locations", "the book's recursive CTEs walk down from United States and Europe, then join the people's edges"],
  forward: ["From the people", "every born_in and lives_in edge is a row, moved up one within edge per iteration"],
  document: ["Documents", "each person's document stores the whole chain of locations; one read per person"],
};

export function documentTable(): string {
  const L = (v: number) => VERTICES[v].label;
  const match = new Set(answer());
  const rows = documents()
    .map((d) => {
      const born = d.born_in.map((v) => (v === USA ? `<b>${esc(L(v))}</b>` : esc(L(v)))).join(", ");
      const lives = d.lives_in.map((v) => (v === EUROPE ? `<b>${esc(L(v))}</b>` : esc(L(v)))).join(", ");
      const ok = match.has(d.person);
      return `<tr class="${ok ? "wst-row-match" : "wst-row-reject"}"><th scope="row">${esc(L(d.person))}</th><td>[${born}]</td><td>[${lives}]</td><td>${ok ? "match" : "no match"}</td></tr>`;
    })
    .join("");
  return `<table class="wst-docs"><thead><tr><th scope="col">person</th><th scope="col">born_in</th><th scope="col">lives_in</th><th scope="col"></th></tr></thead><tbody>${rows}</tbody></table>`;
}

function panel(mode: Direction | "document", body: string): string {
  const [name, what] = HEAD[mode];
  return `<section class="wst-panel wst-${mode}"><p class="wst-head"><b>${esc(name)}</b>: ${esc(what)}.</p>${body}<p class="wst-tally">${esc(tally(mode))}</p></section>`;
}

export function render(_props: Props = {}): string {
  return `<figure class="wst" aria-label="Who was born within the United States and lives within Europe, evaluated three ways">
${panel("backward", graphSvg("backward"))}
${panel("forward", graphSvg("forward"))}
${panel("document", documentTable())}
<p class="wst-legend" aria-hidden="true"><span><i class="wst-sw wst-sw-reached"></i>location reached</span><span><i class="wst-key"></i>edge followed, with its iteration (J: the joins; ×2: two rows)</span><span><i class="wst-sw wst-sw-match"></i>answer</span><span><i class="wst-sw wst-sw-reject"></i>rejected</span></p>
<figcaption>Recursive queries evaluated at build time on the graph of Kleppmann's Figure 2-5 plus Canada, Utah and Wales. Edges point from tail to head (a location to the location it is within). The top graph follows PostgreSQL's working-table iteration of the book's recursive CTEs; the middle one evaluates the same question upwards with UNION ALL. Index searches count one lookup per working-table row (on head_vertex or tail_vertex), not the name lookups that seed the recursion.</figcaption>
</figure>`;
}
