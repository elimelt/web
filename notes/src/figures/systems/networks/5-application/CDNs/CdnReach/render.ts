// Markup of the reach figure: the globe seen from the viewer, and one strip of
// round trips for each way to get the page.

import { esc } from "#lib/format.ts";
import land from "../../../../../../../content/systems/networks/5-application/CDNs-experiments/land.json" with { type: "json" };
import { HALFWAY, KM_PER_MS, LINE, LONGEST, PLACES, outline, place, project, rows, rtt, shortest, type Choice, type Connection, type Row } from "./model.ts";

export const START: Choice = { viewer: "Sydney", origin: "London", edge: "Singapore", connection: "new" };

const C = 200;
const R = 186;
const f = (v: number) => v.toFixed(1).replace(/\.0$/, "");
type XY = [number, number];

/** Text with an outline in the colour of the page, so that it can be read over land and lines. */
function halo(x: number, y: number, anchor: string, words: string): string {
  const at = `x="${f(x)}" y="${f(y)}" text-anchor="${anchor}"`;
  return `<text class="cr-halo" aria-hidden="true" ${at}>${esc(words)}</text><text ${at}>${esc(words)}</text>`;
}

export function mapHtml(choice: Choice): string {
  const viewer = place(choice.viewer);
  const xy = (p: { lat: number; lon: number }): XY => {
    const [x, y] = project(viewer, p);
    return [C + (x / HALFWAY) * R, C - (y / HALFWAY) * R];
  };
  const at = (km: XY): string => `${Math.round(C + (km[0] / HALFWAY) * R)} ${Math.round(C - (km[1] / HALFWAY) * R)}`;

  // Neighbouring points often round to the same pixel. Say each once.
  const ring = (points: XY[]) => {
    const out: string[] = [];
    for (const p of points) {
      const s = at(p);
      if (out.at(-1) !== s) out.push(s);
    }
    return out.length > 2 ? `M${out.join("L")}Z` : "";
  };
  const disc = `M${C - R} ${C}a${R} ${R} 0 1 0 ${2 * R} 0a${R} ${R} 0 1 0 ${-2 * R} 0Z`;
  const ground = (land as number[][]).map((r) => {
    const o = outline(viewer, r);
    return `<path d="${ring(o.points)}${o.round ? disc : ""}"/>`;
  }).filter((p) => !p.includes('d=""')).join("");

  const way = (a: string, b: string): string => {
    let from: XY | undefined;
    return shortest(place(a), place(b)).map((p) => {
      const q = xy(p);
      const jump = !from || Math.hypot(q[0] - from[0], q[1] - from[1]) > 40;
      from = q;
      return `${jump ? "M" : "L"}${f(q[0])} ${f(q[1])}`;
    }).join("");
  };

  const rings = [50, 100, 150].map((ms) => {
    const r = (ms * KM_PER_MS * R) / HALFWAY;
    return `<circle class="cr-ring" cx="${C}" cy="${C}" r="${f(r)}"/>`;
  }).join("");
  const ringNames = [50, 100, 150].map((ms) => {
    const r = (ms * KM_PER_MS * R) / HALFWAY;
    return `<g class="cr-ms">${halo(C, C + r + 3.5, "middle", `${ms} ms`)}</g>`;
  }).join("");

  const lines = [
    `<path class="cr-line cr-origin cr-direct" d="${way(choice.viewer, choice.origin)}"/>`,
    choice.edge === choice.origin ? "" : `<path class="cr-line cr-origin" d="${way(choice.edge, choice.origin)}"/>`,
    choice.edge === choice.viewer ? "" : `<path class="cr-line cr-edge" d="${way(choice.viewer, choice.edge)}"/>`,
  ].join("");

  return `<svg class="cr-globe" viewBox="0 0 400 400" role="img" aria-label="${esc(aria(choice))}"><path class="cr-sea" d="${disc}"/><g class="cr-land">${ground}</g>${rings}${ringNames}${lines}${cities(choice, xy)}</svg>`;
}

function aria({ viewer, origin, edge }: Choice): string {
  const d = (a: string, b: string) => `${rtt(a, b)} milliseconds`;
  return `Map of the world centred on ${viewer}. From there a round trip takes ${d(viewer, origin)} to ${origin}, the origin, and ${d(viewer, edge)} to ${edge}, the edge. From ${edge} to ${origin} it takes ${d(edge, origin)}.`;
}

const SIDES: [number, number, string][] = [[9, 4, "start"], [-9, 4, "end"], [0, -10, "middle"], [0, 18, "middle"], [8, -8, "start"], [-8, -8, "end"], [8, 16, "start"], [-8, 16, "end"]];

function cities(choice: Choice, xy: (p: { lat: number; lon: number }) => XY): string {
  type Box = [number, number, number, number];
  const taken: Box[] = PLACES.map((p) => {
    const [x, y] = xy(p);
    return [x - 5, y - 5, x + 5, y + 5];
  });
  for (const ms of [50, 100, 150]) taken.push([C - 18, C + (ms * KM_PER_MS * R) / HALFWAY - 7, C + 18, C + (ms * KM_PER_MS * R) / HALFWAY + 7]);
  const clash = (b: Box) => taken.reduce((s, t) => s + Math.max(0, Math.min(b[2], t[2]) - Math.max(b[0], t[0])) * Math.max(0, Math.min(b[3], t[3]) - Math.max(b[1], t[1])), 0);
  const roles = (name: string) => (["viewer", "origin", "edge"] as const).filter((r) => choice[r] === name);

  // The three that matter get the best places for their names.
  const order = [...PLACES].sort((a, b) => roles(b.name).length - roles(a.name).length);
  const drawn = order.map((p) => {
    const [x, y] = xy(p);
    const mine = roles(p.name);
    const size = mine.length ? 13 : 11;
    const width = p.name.length * size * 0.55;
    const box = ([dx, dy, anchor]: (typeof SIDES)[number]): Box => {
      const left = anchor === "start" ? x + dx : anchor === "end" ? x + dx - width : x + dx - width / 2;
      return [left, y + dy - size * 0.8, left + width, y + dy + size * 0.25];
    };
    const cost = (s: (typeof SIDES)[number]) => {
      const b = box(s);
      return clash(b) + 40 * (Math.max(0, -b[0]) + Math.max(0, b[2] - 400) + Math.max(0, 10 - b[1]) + Math.max(0, b[3] - 400));
    };
    const side = SIDES.reduce((best, s) => (cost(s) < cost(best) - 1e-6 ? s : best));
    const named = mine.length > 0 || cost(side) < 6;
    if (named) taken.push(box(side));
    const [dx, dy, anchor] = side;
    const text = named ? halo(x + dx, y + dy, anchor, p.name) : "";
    const marks = [
      mine.includes("origin") ? `<rect class="cr-origin-mark" x="${f(x - 7)}" y="${f(y - 7)}" width="14" height="14" rx="2"/>` : "",
      mine.includes("edge") ? `<circle class="cr-edge-mark" cx="${f(x)}" cy="${f(y)}" r="${mine.includes("viewer") ? 9 : 5.5}"/>` : "",
      mine.includes("viewer") ? `<circle class="cr-viewer-mark" cx="${f(x)}" cy="${f(y)}" r="4.5"/>` : "",
      mine.length ? "" : `<circle class="cr-dot" cx="${f(x)}" cy="${f(y)}" r="3"/>`,
    ].join("");
    return `<g class="cr-city${mine.map((r) => ` cr-is-${r}`).join("")}" data-city="${esc(p.name)}"><title>${esc(p.name)}</title><circle class="cr-touch" cx="${f(x)}" cy="${f(y)}" r="15"/>${marks}${text}</g>`;
  });
  return drawn.reverse().join("");
}

/** How the total comes about: "3 × 105 + 167 = 482 ms". */
export function sum(row: Row): string {
  const parts: { to: string; ms: number; n: number }[] = [];
  for (const t of row.trips) {
    const last = parts.at(-1);
    if (last && last.to === t.to) last.n++;
    else parts.push({ to: t.to, ms: t.ms, n: 1 });
  }
  const words = parts.map((p) => (p.n > 1 ? `${p.n} × ${p.ms}` : `${p.ms}`)).join(" + ");
  return row.trips.length > 1 ? `${words} = <b>${row.total} ms</b>` : `<b>${row.total} ms</b>`;
}

const NAMES: Record<Row["key"], string> = { direct: "No edge", miss: "Edge without a copy", hit: "Edge with a copy" };

export function rowsHtml(choice: Choice): string {
  return rows(choice).map((r) => {
    let left = 0;
    const cells = r.trips.map((t) => {
      const width = (100 * t.ms) / LONGEST;
      const start = left;
      left += width;
      const label = width > 10 ? `<span>${t.step}</span>` : "";
      return t.ms ? `<i class="cr-trip cr-${t.to}${label ? "" : " cr-short"}" style="left:${start.toFixed(2)}%;width:${width.toFixed(2)}%">${label}</i>` : "";
    }).join("");
    const said = r.trips.filter((t) => t.ms).map((t) => `${t.step} ${t.ms} ms`).join(", ");
    return `<div class="cr-row"><dt>${NAMES[r.key]}</dt><dd><span class="cr-strip" role="img" aria-label="${said}">${cells}</span><output>${sum(r)}</output></dd></div>`;
  }).join("");
}

const CONNECTIONS: [Connection, string][] = [["new", "new, TCP and TLS"], ["quic", "new, QUIC"], ["open", "already open"]];

export function render(choice: Choice = START): string {
  const pick = (role: "viewer" | "origin" | "edge", label: string) =>
    `<label class="cr-pick cr-pick-${role}"><span>${label}</span><select name="${role}" disabled>${PLACES.map((p) => `<option${p.name === choice[role] ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>`;
  return `<div class="cr-map" data-part="map">${mapHtml(choice)}</div>
<div class="cr-side"><div class="cr-picks">${pick("viewer", "Viewer")}${pick("origin", "Origin")}${pick("edge", "Edge")}</div>
<fieldset class="cr-ways"><legend>Connection</legend>${CONNECTIONS.map(([v, t]) => `<label><input type="radio" name="cr-connection" value="${v}"${v === choice.connection ? " checked" : ""} disabled> ${t}</label>`).join("")}</fieldset>
<dl class="cr-rows" data-part="rows" aria-live="polite">${rowsHtml(choice)}</dl>
<p class="cr-legend"><span class="cr-k cr-edge">round trip to the edge</span> <span class="cr-k cr-origin">round trip to the origin</span> <span class="cr-k cr-dots">route without an edge</span></p></div>
<p class="cr-note">The map is centred on the viewer. Rings show how far light in glass travels in a round trip of 50, 100 and 150 ms. The strips use medians measured between Microsoft’s data centres in these cities, July 2026, plus an assumed ${LINE} ms per trip for the viewer’s own line. Tap a city to move the edge.</p>`;
}

