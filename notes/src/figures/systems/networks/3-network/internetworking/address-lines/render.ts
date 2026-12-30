// Markup for the four address lines: one row per prefix length, one bar per
// route, and the address as a mark on each line.

import { esc, count } from "#lib/format.ts";
import data from "./routes.json" with { type: "json" };
import { LINES, bars, containing, cover, dotted, name, octets, parseAddress, parsePrefix, parseRoutes, size, type Route } from "./model.ts";

export const TABLE: Route[] = [{ start: 0, len: 0, to: "the default" }, ...parseRoutes(data)];
export const START = { address: "145.128.14.9", mine: "145.128.14.0/24" };
const ROW = 13;

/** Where row r of line k sits. The first line's rows are thin, because only the default route is that wide here.
    The other lines keep a row on top for the route that covers all of them. */
const rowTop = (k: number, r: number): number => (k ? (r + 1) * ROW : r ? ROW + (r - 1) * 4 : 0);
const rowHeight = (k: number, r: number): number => (k || !r ? ROW - 3 : 3);
const lineHeight = (k: number): number => rowTop(k, LINES[k][1] - LINES[k][0]) + ROW + 3;

export interface State { address: string; mine: string }

const addresses = (n: number) => (n === 1 ? "1 address" : `${count(n)} addresses`);

export function solve(s: State) {
  const a = parseAddress(s.address);
  const p = s.mine.trim() ? parsePrefix(s.mine) : null;
  const mine: Route | null = p && { start: p.start, len: p.len, to: "the added route", mine: true };
  const routes = mine ? [...TABLE, mine] : TABLE;
  const hits = a === null ? [] : containing(routes, a);
  const twin = mine && TABLE.find((r) => r.start === mine.start && r.len === mine.len);
  return { a, mine, moved: !!p?.moved, routes, hits, winner: hits.at(-1), twin };
}

export function answerHtml(s: State): string {
  const { a, mine, moved, hits, winner, twin } = solve(s);
  if (a === null) return `${s.address.trim() ? `<b>${esc(s.address)}</b> is not an address. ` : ""}An address is four numbers from 0 to 255, separated by dots.`;
  if (s.mine.trim() && !mine) return `<b>${esc(s.mine)}</b> is not a route. A route is an address, a slash and a length from 0 to 32.`;
  const note = moved ? ` A /${mine!.len} can start only at a multiple of its size, so the added route starts at ${dotted(mine!.start)}.` : "";
  if (twin && winner!.start === twin.start && winner!.len === twin.len) return `<b>${name(twin)}</b> is a tie: the added route and ${twin.to} have the same prefix, so its length can't decide.${note}`;
  const who = winner!.mine ? `<b class="al-mine-text">the added route</b>` : `<b class="al-win-text">${winner!.to === "the default" ? "the default route" : winner!.to}</b>`;
  const others = hits.slice(0, -1).reverse().map((r) => r.mine ? `<span class="al-nb">/${r.len} (added)</span>` : `/${r.len}`);
  return `Narrowest route: ${who} with ${name(winner!)}, ${addresses(size(winner!.len))} wide.${others.length ? ` Also containing ${dotted(a)}: ${others.join(", ")}.` : ""}${note}`;
}

// A label on a full-width bar starts beside the address mark, not under it.
const label = (top: number, x: number, w: number, cls: string, text: string, mark: number) => {
  const right = x + w <= 150;
  const at = right ? `left:${(((x + w) / 256) * 100).toFixed(2)}%` : `right:${((1 - x / 256) * 100).toFixed(2)}%`;
  const inside = w > 150;
  return `<span class="al-label ${cls}${inside ? " al-inside" : ""}" style="top:${top}px;${inside ? `left:${mark < 40 ? (((mark + 1) / 256) * 100).toFixed(2) : 0}%` : at}">${text}</span>`;
};

export function lineHtml(s: State, k: number): string {
  const { a, routes, hits, winner, mine, twin } = solve(s);
  const at = a ?? 0;
  const x = octets(at)[k];
  const h = lineHeight(k);
  const tie = twin && winner && winner.start === twin.start && winner.len === twin.len;
  const cls = (r: Route) => (r.mine ? (r === winner ? "al-mine al-on" : "al-mine") : r === winner && !tie ? "al-win" : hits.includes(r) ? "al-hit" : "al-bar");
  const list = bars(routes, at, k).sort((x, y) => Number(!!x.route.mine) - Number(!!y.route.mine));
  const over = k ? cover(hits, k) : undefined;
  const top = over ? `<rect class="${cls(over)}" x="0" y="1.5" width="256" height="${ROW - 3}"/>` : "";
  const topLabel = over && (over === winner || over === mine) ? label(0, 0, 256, over.mine ? "al-mine-text" : "al-win-text", over.mine ? "added" : esc(over.to), x) : "";
  const rects = list.map((b) => `<rect class="${cls(b.route)}" x="${b.x}" y="${rowTop(k, b.row) + 1.5}" width="${b.w}" height="${rowHeight(k, b.row)}"/>`).join("");
  const labels = list
    .filter((b) => b.route === winner || (b.route === mine && !(winner && winner.len === mine.len)))
    .map((b) => label(rowTop(k, b.row), b.x, b.w, b.route.mine ? "al-mine-text" : "al-win-text", b.route.mine ? "added" : esc(b.route.to), x))
    .join("");
  const gutter = (over ? `<span style="top:0">/${over.len}</span>` : "") + hits.filter((r) => r.len >= LINES[k][0] && r.len <= LINES[k][1]).map((r) => `<span style="top:${rowTop(k, r.len - LINES[k][0])}px">/${r.len}</span>`).join("");
  return `<div class="al-gutter" style="height:${h}px">${gutter}</div><div class="al-track" style="height:${h}px"><svg viewBox="0 0 256 ${h}" preserveAspectRatio="none" aria-hidden="true">${top}${rects}<line class="al-mark" x1="${x + 0.5}" x2="${x + 0.5}" y1="0" y2="${h}"/></svg>${topLabel}${labels}</div>`;
}

export const wedge = (x: number): string => `<svg class="al-wedge" viewBox="0 0 256 20" preserveAspectRatio="none" aria-hidden="true"><polygon points="${x},0 ${x + 1},0 256,20 0,20"/></svg>`;
export const knob = (x: number): string => `left:${(((x + 0.5) / 256) * 100).toFixed(3)}%`;

export function render(s: State = START): string {
  const o = octets(parseAddress(s.address)!);
  const places = ["First", "Second", "Third", "Last"];
  const lines = LINES.map((_, k) => `<div class="al-line" data-part="line${k}">${lineHtml(s, k)}</div>
<div class="al-axis"><span class="al-num" data-part="num${k}" style="${knob(o[k])}">${o[k]}</span><input type="range" min="0" max="255" value="${o[k]}" data-line="${k}" aria-label="${places[k]} number of the address" disabled></div>
${k < 3 ? `<div class="al-zoom" data-part="zoom${k}">${wedge(o[k])}</div>` : ""}`).join("");
  return `<div class="al-form"><label>Address <input name="address" value="${s.address}" size="15" maxlength="40" spellcheck="false" autocomplete="off" inputmode="decimal" disabled></label><label>Added route <input name="mine" value="${s.mine}" size="18" maxlength="40" spellcheck="false" autocomplete="off" disabled></label></div>
<p class="al-answer" data-part="answer" aria-live="polite">${answerHtml(s)}</p>
<p class="al-foot">Each line enlarges the marked 256th of the line above. A bar across its top is the narrowest route that covers all of it.</p>
${lines}`;
}
