// Markup for the hash ring figure, in two modes. "ring": consistent hashing
// with five servers, whose points the reader drags around the ring (one point
// per server), with a point count and a sixth server F to add. "table": an
// indirection table of 20 entries over the same hash space, which the reader
// edits by picking an entry and giving it to a server, or by adding F,
// balancing one move at a time, or placing everything by load. render draws
// the starting state; the client redraws the same parts after each action.

import { esc } from "../../shared/format";
import { NAMES, POINT_STEPS, draggable, ringInitial, ringView, tableInitial, tableView, type Arc, type Dot, type RingState, type TableState } from "./model";

interface Props {
  mode?: string;
}

const SIZE = 280;
const C = SIZE / 2;
const R = 106;
const TAU = Math.PI * 2;

/** Point on the circle for a ring fraction, clockwise from twelve o'clock. */
const at = (t: number, r: number): [number, number] => {
  const a = t * TAU - Math.PI / 2;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
};

const f = (x: number): string => x.toFixed(2);

function arcPath(from: number, to: number, r: number): string {
  if (to - from >= 0.99999) {
    const [x0, y0] = at(from, r);
    const [x1, y1] = at(from + 0.5, r);
    return `M${f(x0)} ${f(y0)}A${r} ${r} 0 1 1 ${f(x1)} ${f(y1)}A${r} ${r} 0 1 1 ${f(x0)} ${f(y0)}`;
  }
  const [x0, y0] = at(from, r);
  const [x1, y1] = at(to, r);
  return `M${f(x0)} ${f(y0)}A${r} ${r} 0 ${to - from > 0.5 ? 1 : 0} 1 ${f(x1)} ${f(y1)}`;
}

const cls = (server: number): string => `hr-s${server}`;

function arcsSvg(arcs: Arc[]): string {
  return `<circle class="hr-track" cx="${C}" cy="${C}" r="${R}"/>${arcs.map((a) => `<path class="hr-arc ${cls(a.server)}" d="${arcPath(a.from, a.to, R)}"/>`).join("")}`;
}

function dotsSvg(dots: Dot[]): string {
  const maxReq = Math.max(1, ...dots.map((d) => d.requests));
  return dots
    .map((d) => {
      const [x, y] = at(d.pos / 2 ** 32, R - 22);
      const r = d.requests ? 2 + 9 * Math.sqrt(d.requests / maxReq) : 3;
      const halo = d.moved ? `<circle class="hr-halo" cx="${f(x)}" cy="${f(y)}" r="${f(r + 3)}"/>` : "";
      return `${halo}<circle class="hr-key ${cls(d.server)}" cx="${f(x)}" cy="${f(y)}" r="${f(r)}"/>`;
    })
    .join("");
}

/** The inside of the ring's SVG. live makes the point handles focusable sliders. */
export function ringInner(s: RingState, live: boolean): string {
  const v = ringView(s);
  const parts = [arcsSvg(v.arcs), dotsSvg(v.dots)];
  if (draggable(s)) {
    for (const p of v.points) {
      const t = p.pos / 2 ** 32;
      const [x0, y0] = at(t, R - 11);
      const [x1, y1] = at(t, R + 11);
      const [kx, ky] = at(t, R + 20);
      const deg = Math.round(t * 360) % 360;
      const a11y = live ? `tabindex="0" role="slider" aria-valuemin="0" aria-valuemax="359" aria-valuenow="${deg}" aria-valuetext="${NAMES[p.server]} at ${deg} degrees" aria-label="Server ${NAMES[p.server]}'s point"` : `aria-hidden="true"`;
      parts.push(
        `<g class="hr-handle ${cls(p.server)}" data-server="${p.server}" ${a11y}><line class="hr-point" x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}"/><circle class="hr-knob" cx="${f(kx)}" cy="${f(ky)}" r="10"/><text class="hr-name" x="${f(kx)}" y="${f(ky)}">${NAMES[p.server]}</text></g>`,
      );
    }
  } else if (v.points.length <= 120) {
    // Past about a hundred points the ticks would cover the arcs, so the
    // colors alone show the cut.
    for (const p of v.points) {
      const t = p.pos / 2 ** 32;
      const [x0, y0] = at(t, R - 9);
      const [x1, y1] = at(t, R + 9);
      parts.push(`<line class="hr-point ${cls(p.server)}" x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}"/>`);
    }
  }
  return parts.join("");
}

/** The inside of the table's SVG: one slice per entry, numbered, and the hottest keys sized by requests. */
export function tableInner(s: TableState): string {
  const v = tableView(s);
  const parts = [arcsSvg(v.arcs)];
  const n = s.owners.length;
  for (let e = 0; e < n; e++) {
    const [x0, y0] = at(e / n, R - 9);
    const [x1, y1] = at(e / n, R + 9);
    parts.push(`<line class="hr-tick" x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}"/>`);
    const [tx, ty] = at((e + 0.5) / n, R + 19);
    const mark = s.last.includes(e) || s.selected === e;
    parts.push(`<text class="hr-entry${mark ? " hr-moved-text" : ""}" x="${f(tx)}" y="${f(ty)}">${e}</text>`);
  }
  parts.push(dotsSvg(v.dots));
  return parts.join("");
}

function svg(inner: string, label: string): string {
  return `<svg class="hr-ring" viewBox="0 0 ${SIZE} ${SIZE}" role="img" aria-label="${esc(label)}">${inner}</svg>`;
}

/** Bars of each server's share against the fair share. In the table, each name is the button that takes the picked entry. */
export function barsHtml(bars: { server: number; share: number; detail: string }[], servers: number, assign: null | { selected: number; live: boolean }): string {
  const fair = 1 / servers;
  const max = Math.max(fair * 1.15, ...bars.map((b) => b.share));
  const rows = bars
    .map((b) => {
      const name = assign
        ? `<button type="button" class="hr-bar-name ${cls(b.server)}" name="assign" value="${b.server}" aria-label="${assign.selected >= 0 ? `Give entry ${assign.selected} to ${NAMES[b.server]}` : `Server ${NAMES[b.server]}: pick an entry first`}"${assign.live && assign.selected >= 0 ? "" : " disabled"}>${NAMES[b.server]}</button>`
        : `<span class="hr-bar-name ${cls(b.server)}">${NAMES[b.server]}</span>`;
      return `<div class="hr-bar-row">${name}<span class="hr-bar-track"><span class="hr-bar ${cls(b.server)}" style="width:${((b.share / max) * 100).toFixed(1)}%"></span><span class="hr-fair" style="left:${((fair / max) * 100).toFixed(1)}%"></span></span><span class="hr-bar-detail">${esc(b.detail)}</span></div>`;
    })
    .join("");
  return `${rows}<p class="hr-bar-key"><span class="hr-fair-key"></span> ${assign ? "mean load" : "fair share"}</p>`;
}

/** The table every client holds: one button per entry, labelled with its owner. */
export function stripHtml(s: TableState, live: boolean): string {
  return s.owners
    .map((o, e) => {
      const moved = s.last.includes(e) ? " hr-cell-moved" : "";
      return `<button type="button" class="hr-cell ${cls(o)}${moved}" name="entry" value="${e}" aria-pressed="${s.selected === e}" aria-label="Entry ${e}, on ${NAMES[o]}"${live ? "" : " disabled"}><small>${e}</small>${NAMES[o]}</button>`;
    })
    .join("");
}

export function ringParts(s: RingState, live: boolean) {
  const v = ringView(s);
  return { svg: ringInner(s, live), label: v.label, bars: barsHtml(v.bars, v.servers, null), readout: v.readout };
}

export function tableParts(s: TableState, live: boolean) {
  const v = tableView(s);
  return { svg: tableInner(s), label: v.label, bars: barsHtml(v.bars, v.servers, { selected: s.selected, live }), strip: stripHtml(s, live), readout: v.readout };
}

const RING_CAPTION =
  "Consistent hashing, computed in the page with 32-bit MurmurHash3. Five servers, A to E, are hashed onto the ring; each colored arc belongs to the server point at its clockwise end, and each dot is one of 60 keys from the Twitter cache trace, colored by its owner. With one point per server, drag a server's label around the ring (or focus it and use the arrow keys). Adding F marks with a halo every key that changed owner.";

const TABLE_CAPTION =
  "An indirection table of 20 entries over the same hash space, with the 24 most requested keys of the trace sized by request count. Bars show each server's share of the trace's 1,000,000 requests. Pick an entry in the table, then a server's letter, to move it; Balance moves the one entry that best evens out the busiest and idlest servers.";

export function render(props: Props = {}): string {
  if (props.mode === "table") {
    const s = tableInitial();
    const p = tableParts(s, false);
    return `<figure class="hr hr-mode-table" data-mode="table">
<div class="hr-body">
<div class="hr-left" data-part="ring">${svg(p.svg, p.label)}</div>
<div class="hr-right">
<div class="hr-controls"><button type="button" name="add" disabled>Add server F</button><button type="button" name="balance" disabled>Balance one move</button><button type="button" name="place" disabled>Place all by load</button><button type="button" name="reset" disabled>Reset</button></div>
<div class="hr-bars" data-part="bars">${p.bars}</div>
</div>
</div>
<div class="hr-strip"><span class="hr-strip-label">Table</span><span class="hr-cells" data-part="strip">${p.strip}</span></div>
<p class="hr-readout" data-part="readout" aria-live="polite">${esc(p.readout)}</p>
<figcaption>${esc(TABLE_CAPTION)}</figcaption>
</figure>`;
  }
  const s = ringInitial(0);
  const p = ringParts(s, false);
  return `<figure class="hr hr-mode-ring" data-mode="ring">
<div class="hr-body">
<div class="hr-left" data-part="ring">${svg(p.svg, p.label)}</div>
<div class="hr-right">
<label class="hr-slider"><span>Points per server <output name="points-out">${s.points}</output></span><input type="range" name="points" min="0" max="${POINT_STEPS.length - 1}" step="1" value="${POINT_STEPS.indexOf(s.points)}" disabled></label>
<div class="hr-controls"><button type="button" name="add" aria-pressed="false" disabled>Add server F</button><button type="button" name="reseed" disabled>Hash again</button></div>
<div class="hr-bars" data-part="bars">${p.bars}</div>
<p class="hr-readout" data-part="readout" aria-live="polite">${esc(p.readout)}</p>
</div>
</div>
<figcaption>${esc(RING_CAPTION)}</figcaption>
</figure>`;
}
