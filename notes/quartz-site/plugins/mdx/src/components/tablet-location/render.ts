// Markup for the tablet-location figure: the location hierarchy with each
// tablet's server, the round trips of one lookup numbered on the tablets they
// reached, the client's cache before the lookup, a one-line summary and the
// list of round trips.
// The build renders the preset; the client redraws the same parts.

import { esc } from "../../shared/format";
import { INITIAL, META, PRESETS, presetKey, ROWS, simulate, tabletOf, USER, type Cache, type Outcome, type Setting, type Step } from "./model";

export interface Props {
  preset?: unknown;
}

export const W = 640;
export const W_NARROW = 360;
/** Redraw with the narrow coordinate system below this figure width, in px. */
export const NARROW_PX = 520;

const BOX_H = 40;
const LEVEL_Y = [14, 72, 130, 188];
export const H = LEVEL_Y[3] + BOX_H + 6;

interface Node {
  id: string;
  cx: number;
  y: number;
  w: number;
  title: string;
}

function nodes(width: number): Node[] {
  const narrow = width < 500;
  const top = narrow ? 168 : 196;
  const mid = narrow ? 150 : 176;
  const out: Node[] = [
    { id: "chubby", cx: width / 2, y: LEVEL_Y[0], w: top, title: "Chubby file" },
    { id: "root", cx: width / 2, y: LEVEL_Y[1], w: top, title: "root tablet" },
  ];
  META.forEach((id, i) => out.push({ id, cx: (width * (2 * i + 1)) / 4, y: LEVEL_Y[2], w: mid, title: `METADATA ${id}` }));
  const slot = width / USER.length;
  USER.forEach((t, i) => out.push({ id: t.id, cx: slot * (i + 0.5), y: LEVEL_Y[3], w: slot - (narrow ? 6 : 10), title: t.id }));
  return out;
}

const parentOf = (id: string): string | null =>
  id === "chubby" ? null : id === "root" ? "chubby" : META.includes(id) ? "root" : USER.find((t) => t.id === id)!.meta;

const stepNode = (s: Step): string => s.tablet;

/** A hover title giving a user tablet's row range. */
function rangeTitle(id: string): string {
  const i = USER.findIndex((t) => t.id === id);
  if (i < 0) return "";
  const parts = [i > 0 ? `after ${USER[i - 1].end}` : "", USER[i].end !== null ? `up to ${USER[i].end}` : ""].filter(Boolean);
  return `<title>${id}: rows ${esc(parts.join(" "))}</title>`;
}

/** The location hierarchy as SVG, `width` wide. */
export function chart(o: Outcome, width: number): string {
  const narrow = width < 500;
  const ns = nodes(width);
  const byId = new Map(ns.map((n) => [n.id, n]));
  const t = tabletOf(ROWS[o.setting.row].key);
  const path = new Set(["chubby", "root", t.meta, t.id]);
  const parts: string[] = [];
  for (const n of ns) {
    const p = parentOf(n.id);
    if (!p) continue;
    const a = byId.get(p)!;
    const on = path.has(n.id) && path.has(p);
    parts.push(`<line class="tl-edge${on ? " tl-on" : ""}" x1="${a.cx}" y1="${a.y + BOX_H}" x2="${n.cx}" y2="${n.y}"/>`);
  }
  for (const n of ns) {
    const moved = o.movedIds.has(n.id);
    const cls = ["tl-node", path.has(n.id) ? "tl-on" : "tl-off", moved ? "tl-moved" : ""].filter(Boolean).join(" ");
    const x = n.cx - n.w / 2;
    const isUser = n.id.startsWith("T");
    let sub: string;
    if (n.id === "chubby") sub = `root tablet: ${o.world.root}`;
    else {
      const server = o.world[n.id];
      const on = isUser ? server : `on ${server}`;
      sub = moved && !(narrow && isUser) ? `${on}, was ${INITIAL[n.id]}` : on;
    }
    const title = narrow && n.id.startsWith("M") ? `METADATA ${n.id}` : n.title;
    parts.push(
      `<g class="${cls}"><rect x="${x}" y="${n.y}" width="${n.w}" height="${BOX_H}" rx="4"/>` +
        `<text class="tl-title" x="${n.cx}" y="${n.y + 16}">${esc(title)}</text>` +
        `<text class="tl-sub" x="${n.cx}" y="${n.y + 32}">${esc(sub)}</text>${rangeTitle(n.id)}</g>`,
    );
  }
  // Round-trip numbers, right to left along the top edge of the box they reached.
  const count = new Map<string, number>();
  o.steps.forEach((s, i) => {
    const n = byId.get(stepNode(s))!;
    const k = count.get(n.id) ?? 0;
    count.set(n.id, k + 1);
    const r = narrow ? 8.5 : 9;
    const cx = n.cx + n.w / 2 - r - 1 - k * (2 * r + 2);
    const cy = n.y;
    const label = `${i + 1}`;
    parts.push(
      `<g class="tl-chip ${s.ok ? "tl-hit" : "tl-miss"}"><title>Round trip ${label}${s.ok ? "" : ": tablet no longer there"}</title>` +
        `<circle cx="${cx}" cy="${cy}" r="${r}"/><text x="${cx}" y="${cy + 3.8}">${label}</text></g>`,
    );
  });
  return `<svg class="tl-chart" viewBox="0 0 ${width} ${H}" role="img" aria-label="${esc(summary(o))}">${parts.join("")}</svg>`;
}

const where = (s: Step): string => (s.level === "chubby" ? "Chubby" : s.server);

function stepText(o: Outcome, s: Step): string {
  const row = ROWS[o.setting.row].label;
  const learned = s.learned.map(([id, srv]) => `${id} on ${srv}`).join(" and ");
  switch (s.level) {
    case "chubby":
      return `<b>Chubby</b> returns the root tablet's server, ${esc(s.learned[0][1])}.`;
    case "root":
      return s.ok
        ? `<b>${esc(where(s))}</b> reads the root tablet: ${esc(learned)}.`
        : `<b>${esc(where(s))}</b> no longer serves the root tablet; the client drops that entry.`;
    case "meta":
      return s.ok
        ? `<b>${esc(where(s))}</b> reads METADATA ${esc(s.tablet)}: ${esc(learned)}.`
        : `<b>${esc(where(s))}</b> no longer serves ${esc(s.tablet)}; the client drops that entry.`;
    default:
      return s.ok
        ? `<b>${esc(where(s))}</b> serves ${esc(s.tablet)} and returns row ${esc(row)}.`
        : `<b>${esc(where(s))}</b> no longer serves ${esc(s.tablet)}; the client drops that entry.`;
  }
}

export function trace(o: Outcome): string {
  return o.steps.map((s) => `<li class="${s.ok ? "tl-hit" : "tl-miss"}">${stepText(o, s)}</li>`).join("");
}

/** The client's cache before the lookup; entries that no longer hold are marked stale. */
export function cache(o: Outcome): string {
  const c: Cache = o.before;
  const entries: [string, string][] = [];
  if (c.root) entries.push(["root", c.root]);
  for (const id of META) if (id in c.meta) entries.push([id, c.meta[id]]);
  for (const u of USER) if (u.id in c.user) entries.push([u.id, c.user[u.id]]);
  if (!entries.length) return `<span class="tl-entry tl-empty">empty</span>`;
  return entries
    .map(([id, s]) => {
      const stale = o.world[id] !== s;
      return `<span class="tl-entry${stale ? " tl-stale" : ""}"${stale ? ` title="stale: now on ${esc(o.world[id])}"` : ""}>${esc(id)}: ${esc(s)}${stale ? " (stale)" : ""}</span>`;
    })
    .join("");
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export function summary(o: Outcome): string {
  const t = tabletOf(ROWS[o.setting.row].key).id;
  if (o.locate === 0) return `The cache holds a valid entry for ${t}, so the read is the only round trip.`;
  const misses = o.misses ? `, ${o.misses} of them to servers that no longer held the tablet` : "";
  return `${plural(o.locate, "round trip", "round trips")} to locate ${t}${misses}, then the read: ${o.steps.length} in all.`;
}

const pressed = (on: boolean): string => `aria-pressed="${on}"`;

/** Every combination of the figure's controls. */
export function allSettings(): Setting[] {
  const out: Setting[] = [];
  for (const cache of ["empty", "warm"] as const)
    for (let row = 0; row < ROWS.length; row++)
      for (let k = 0; k < 8; k++) out.push({ cache, row, moved: { user: !!(k & 1), meta: !!(k & 2), root: !!(k & 4) } });
  return out;
}

const textLength = (html: string): number => html.replace(/<[^>]*>/g, "").length;

function longest(htmls: string[]): string {
  return htmls.reduce((a, b) => (textLength(b) > textLength(a) ? b : a), "");
}

/**
 * Invisible copies of the tallest content of each changing part. Each sits in
 * the same grid cell as the live part, so the part is always as tall as its
 * tallest state at the current width and the figure does not jump.
 */
export function ghosts(): { cache: string; readout: string; trace: string[] } {
  const all = allSettings().map(simulate);
  const traces = ROWS.map((_, row) => {
    const mine = all.filter((o) => o.setting.row === row);
    const most = Math.max(...mine.map((o) => o.steps.length));
    return longest(mine.filter((o) => o.steps.length === most).map((o) => trace(o)));
  });
  return { cache: longest(all.map(cache)), readout: longest(all.map(summary)), trace: traces };
}

/** The "Moved meanwhile" buttons do nothing with an empty cache. */
export const movedInactive = (s: Setting): boolean => s.cache === "empty";

function controls(s: Setting): string {
  const btn = (name: string, value: string, label: string, on: boolean) =>
    `<button type="button" name="${name}" value="${value}" ${pressed(on)} disabled>${esc(label)}</button>`;
  return `<form class="tl-controls">
<div class="tl-row"><span class="tl-row-label">Client cache</span><span class="tl-buttons">${btn("cache", "empty", "empty", s.cache === "empty")}${btn(
    "cache",
    "warm",
    `filled by a read of ${ROWS[0].label}`,
    s.cache === "warm",
  )}</span></div>
<div class="tl-row"><span class="tl-row-label">Then read row</span><span class="tl-buttons">${ROWS.map((r, i) => btn("row", String(i), r.label, s.row === i)).join("")}</span></div>
<div class="tl-row${movedInactive(s) ? " tl-inactive" : ""}" data-part="moved"><span class="tl-row-label">Moved meanwhile</span><span class="tl-buttons">${btn("moved", "user", "its tablet", s.moved.user)}${btn(
    "moved",
    "meta",
    "its METADATA tablet",
    s.moved.meta,
  )}${btn("moved", "root", "root tablet", s.moved.root)}</span></div>
</form>`;
}

export function legend(): string {
  return `<span class="tl-key"><svg viewBox="0 0 20 20" aria-hidden="true"><g class="tl-chip tl-hit"><circle cx="10" cy="10" r="8"/></g></svg>round trip that reached the tablet</span>
<span class="tl-key"><svg viewBox="0 0 20 20" aria-hidden="true"><g class="tl-chip tl-miss"><circle cx="10" cy="10" r="8"/></g></svg>to a server that gave the tablet up</span>
<span class="tl-key"><svg viewBox="0 0 28 20" aria-hidden="true"><g class="tl-node tl-on tl-moved"><rect x="2" y="3" width="24" height="14" rx="3"/></g></svg>moved after the cache was filled</span>`;
}

export function caption(): string {
  return "A simulation of the client library's location algorithm (Section 5.1 of the paper) on a table of six tablets, T1 to T6, indexed by two METADATA tablets. The warm cache is what one read of com.google.maps leaves behind; a read of the root or a METADATA tablet also returns the next entry, as a stand-in for the paper's prefetching. Numbered circles are the lookup's round trips in order, placed on the tablet each one reached.";
}

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const s = PRESETS[key];
  const o = simulate(s);
  const g = ghosts();
  return `<figure class="tl" data-preset="${key}" aria-label="Bigtable tablet location with a client cache">
${controls(s)}
<div class="tl-plot" data-part="plot">${chart(o, W)}</div>
<div class="tl-legend">${legend()}</div>
<div class="tl-cache"><span class="tl-row-label">Cache before the read</span><span class="tl-stack tl-entries-stack"><span class="tl-entries" data-part="cache">${cache(o)}</span><span class="tl-entries tl-ghost" aria-hidden="true">${g.cache}</span></span></div>
<div class="tl-stack tl-readout-stack"><p class="tl-readout" data-part="readout" aria-live="polite">${esc(summary(o))}</p><p class="tl-readout tl-ghost" aria-hidden="true">${esc(g.readout)}</p></div>
<div class="tl-stack tl-trace-stack"><ol class="tl-trace" data-part="trace">${trace(o)}</ol>${g.trace.map((t) => `<ol class="tl-trace tl-ghost" aria-hidden="true">${t}</ol>`).join("")}</div>
<figcaption>${esc(caption())}</figcaption>
</figure>`;
}
