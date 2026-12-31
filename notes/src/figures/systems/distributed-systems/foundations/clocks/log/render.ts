// Markup of the three figures that show the upload's log: a rail per server on
// the left, one row per line, messages drawn between the rails. Rows have a
// fixed height, so the drawing lines up with the text without measuring.

import { esc } from "#lib/format.ts";
import { LOG, OFFSETS, SERVERS, backwards, chain, influence, merged, stamp, truth, verdicts, type Line } from "./model.ts";

const ROW = 27;
const COL = 35;
const LEFT = 14;
const WIDTH = LEFT * 2 + COL * (SERVERS.length - 1);
const x = (server: number) => LEFT + server * COL;
const y = (row: number) => ROW * row + ROW / 2;

export const time = (ms: number): string => `10:00:00.${String(ms).padStart(3, "0")}`;

export interface Marks {
  /** Class for a line's dot. */
  dot?: (l: Line) => string;
  /** Class for the piece that joins a line to one directly before it. */
  link?: (from: Line, to: Line) => string;
}

function rails(rows: Line[], marks: Marks): string {
  const at = new Map(rows.map((l, i) => [l.id, i]));
  const h = ROW * rows.length;
  let under = "";
  let over = "";
  SERVERS.forEach((_, s) => (under += `<path class="lg-rail" d="M${x(s)} 0V${h}"/>`));
  for (const to of rows) {
    for (const id of to.prev) {
      const from = rows[at.get(id)!];
      const cls = marks.link?.(from, to) ?? "";
      const [y1, y2] = [y(at.get(id)!), y(at.get(to.id)!)];
      if (from.server === to.server) {
        if (cls) under += `<path class="lg-same ${cls}" d="M${x(to.server)} ${y1}V${y2}"/>`;
        continue;
      }
      // Stop short of the dot and draw a head there.
      const [dx, dy] = [x(to.server) - x(from.server), y2 - y1];
      const len = Math.hypot(dx, dy) || 1;
      const [ux, uy] = [dx / len, dy / len];
      const [ex, ey] = [x(to.server) - ux * 5.5, y2 - uy * 5.5];
      const f = (n: number) => n.toFixed(1);
      const head = `M${f(ex)} ${f(ey)}L${f(ex - ux * 7 - uy * 3.6)} ${f(ey - uy * 7 + ux * 3.6)}L${f(ex - ux * 7 + uy * 3.6)} ${f(ey - uy * 7 - ux * 3.6)}Z`;
      over += `<g class="lg-msg ${cls}"><path d="M${x(from.server)} ${f(y1)}L${f(ex - ux * 5)} ${f(ey - uy * 5)}"/><path class="lg-head" d="${head}"/></g>`;
    }
  }
  const dots = rows.map((l, i) => `<circle class="lg-dot ${marks.dot?.(l) ?? ""}" cx="${x(l.server)}" cy="${y(i)}" r="4"/>`).join("");
  return `<svg class="lg-rails" width="${WIDTH}" height="${h}" viewBox="0 0 ${WIDTH} ${h}" aria-hidden="true">${under}${over}${dots}</svg>`;
}

const heads = (under?: string[]): string =>
  `<div class="lg-heads" aria-hidden="true">${SERVERS.map((s, i) => `<span style="left:${x(i)}px">${s}${under ? `<b>${under[i]}</b>` : ""}</span>`).join("")}</div>`;

// ---- The merged log, sorted by the servers' own clocks.

export const mergedLines = (offset: number): Line[] => merged(stamp(LOG, [OFFSETS[0], OFFSETS[1], offset]));

export function mergedHtml(offset: number): string {
  const rows = mergedLines(offset);
  const bad = new Set(backwards(rows).map((m) => m.receive.id));
  const list = rows
    .map((l) => `<li class="${bad.has(l.id) || (bad.size && [...bad].some((id) => rows.find((r) => r.id === id)!.from === l.id)) ? "lg-bad" : ""}"><span class="lg-stamp">${time(l.clock)}</span><span class="lg-srv">${SERVERS[l.server]}</span> ${esc(l.text)}</li>`)
    .join("");
  return `${heads()}<div class="lg-body">${rails(rows, { link: (_, to) => (bad.has(to.id) && to.from === _.id ? "lg-up" : "") })}<ol class="lg-rows">${list}</ol></div>`;
}

export const offsetWords = (o: number): string => (o === 0 ? "exactly right" : `${Math.abs(o)} ms ${o < 0 ? "slow" : "fast"}`);

export function mergedReadout(offset: number): string {
  const [first] = backwards(mergedLines(offset));
  if (!first) return "Every message arrives after it was sent.";
  const gap = first.send.clock - first.receive.clock;
  const what = first.receive.id === "c2" ? "The store saves the thumbnail" : "Resize receives “disk full”";
  const than = first.receive.id === "c2" ? "it is asked to" : "the store sends it";
  return gap === 0 ? `${what} in the same millisecond as ${than}.` : `${what} ${gap} ms before ${than}.`;
}

export function renderMerged(): string {
  const o = OFFSETS[2];
  return `<div data-part="log">${mergedHtml(o)}</div>
<label class="lg-slide"><span>The store’s clock is <output data-part="offset">${offsetWords(o)}</output></span><input type="range" name="store" min="-25" max="25" step="1" value="${o}" disabled></label>
<p class="lg-say" data-part="say" aria-live="polite">${mergedReadout(o)}</p>`;
}

// ---- One line and everything it could have known.

const TRUE_LINES = stamp(LOG, OFFSETS);
const byId = new Map(TRUE_LINES.map((l) => [l.id, l]));
export const isLine = (id: string): boolean => byId.has(id);

export function pastHtml(id: string, live: boolean): string {
  const at = byId.get(id)!;
  const inside = (l: Line) => l.id === id || at.past.has(l.id);
  const rows = TRUE_LINES.map(
    (l) =>
      `<li><button type="button" name="line" value="${l.id}" aria-pressed="${l.id === id}" class="${l.id === id ? "lg-on" : at.past.has(l.id) ? "lg-past" : "lg-out"}"${live ? "" : " disabled"}><span class="lg-stamp">${l.vector.join(" ")}</span>${esc(l.text)}</button></li>`,
  ).join("");
  return `${heads(at.vector.map(String))}<div class="lg-body">${rails(TRUE_LINES, {
    dot: (l) => (inside(l) ? "lg-in" : ""),
    link: (from, to) => (inside(from) && inside(to) ? "lg-in" : ""),
  })}<ol class="lg-rows">${rows}</ol></div>`;
}

/** A line in quotes; quotes inside it become single. */
const quoted = (text: string): string => `“${text.replace("“", "‘").replace("”", "’")}”`;

export function pastReadout(id: string): string {
  const at = byId.get(id)!;
  const n = at.past.size;
  return n === 0 ? `Nothing in the log could have influenced ${quoted(at.text)}.` : `${n === 1 ? "One earlier line" : `${n} earlier lines`} could have influenced ${quoted(at.text)}.`;
}

export const renderPast = (): string => `<div data-part="log">${pastHtml("c3", false)}</div>
<p class="lg-say" data-part="say" aria-live="polite">${pastReadout("c3")}</p>`;

// ---- Two lines, five clocks, two questions.

export function pairHtml(a: string, b: string, live: boolean): string {
  const [first, second] = [byId.get(a)!, byId.get(b)!];
  const relation = influence(first, second);
  const path = relation === "before" ? chain(TRUE_LINES, a, b) : relation === "after" ? chain(TRUE_LINES, b, a) : [];
  const joined = new Set(path.slice(1).map((id, i) => `${path[i]}>${id}`));
  const tag = (l: Line) => (l.id === a ? "X" : l.id === b ? "Y" : "");
  const rows = TRUE_LINES.map(
    (l) =>
      `<li><button type="button" name="line" value="${l.id}" aria-pressed="${tag(l) !== ""}" class="${tag(l) ? "lg-on" : ""}"${live ? "" : " disabled"}><b class="lg-tag">${tag(l)}</b>${esc(l.text)}</button></li>`,
  ).join("");
  return `${heads()}<div class="lg-body">${rails(TRUE_LINES, {
    dot: (l) => (tag(l) || path.includes(l.id) ? "lg-in" : ""),
    link: (from, to) => (joined.has(`${from.id}>${to.id}`) ? "lg-in" : ""),
  })}<ol class="lg-rows">${rows}</ol></div>`;
}

export function verdictHtml(a: string, b: string): string {
  const [first, second] = [byId.get(a)!, byId.get(b)!];
  const real = truth(first, second);
  const cell = (v: { text: string; is: string }) => `<td class="lg-${v.is}">${v.text}${v.is === "wrong" ? "<i> (wrong)</i>" : ""}</td>`;
  return `<table><thead><tr><th scope="col"><span class="lg-hide">Stamp</span></th><th scope="col">Which came first?</th><th scope="col">Could one have caused the other?</th></tr></thead>
<tbody><tr class="lg-real"><th scope="row">In fact</th><td>${real.first}</td><td>${real.cause}</td></tr>${verdicts(first, second)
    .map((v) => `<tr><th scope="row">${v.name}<small>${v.x}<br>${v.y}</small></th>${cell(v.first)}${cell(v.cause)}</tr>`)
    .join("")}</tbody></table>`;
}

export const renderVerdicts = (): string => `<div class="lg-pair"><div data-part="log">${pairHtml("a3", "c3", false)}</div>
<div data-part="table" aria-live="polite">${verdictHtml("a3", "c3")}</div></div>`;
