// Markup of the time map: the map, the group beside it, and the sentence that
// adds a write up.

import { RINGS, RING_TEXT, type Box, type Spot, at, boxes, clash, labelAt, spotAt, wide } from "./boxes.ts";
import layouts from "./layout.json" with { type: "json" };
import { type Group, LOCAL, MOST, OPENING, PLACES, SIZE, type Write, needed, parse, radius, rtt, size, write } from "./model.ts";

/** Bars in the list all have this many ms at full width. */
const FULL = 400;
const n1 = (x: number): string => String(Math.round(x * 10) / 10);

export const spots = (leader: number): Spot[] => (layouts as [number, number][][])[leader].map(([deg, side]) => ({ angle: (deg * Math.PI) / 180, side }));

/** Offsets of a place's replicas. At the leader the first stands in the middle and the rest 1 ms away. */
export function pips(n: number, leads: boolean): [number, number][] {
  if (n < 2) return n ? [[0, 0]] : [];
  const m = leads ? n - 1 : n;
  const r = leads ? radius(1) : [0, 0, 5, 6, 7, 8, 9, 10][m];
  const ring = Array.from({ length: m }, (_, i): [number, number] => {
    const a = (i / m) * 2 * Math.PI + (m < 3 ? Math.PI / 2 : 0);
    return [r * Math.sin(a), -r * Math.cos(a)];
  });
  return leads ? [[0, 0], ...ring] : ring;
}

/** Where on the circle its label covers least. */
export function circleLabel(leader: number, ms: number): { x: number; y: number; box: Box } {
  const taken = boxes(leader, spots(leader));
  const w = wide(`${ms} ms`) + 6;
  let found = { x: 0, y: 0, box: { x0: 0, x1: 0, y0: 0, y1: 0, of: -1 }, cost: Infinity };
  for (let i = 0; i < 72; i++) {
    // Tried from the top of the circle outwards, on both sides in turn.
    const angle = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 36);
    for (const off of [0, 14, 26, 38]) {
      const [cx, cy] = at(ms, angle);
      const x = cx + off * Math.sin(angle);
      const y = cy - off * Math.cos(angle);
      const box = { x0: x - w / 2, x1: x + w / 2, y0: y - 9, y1: y + 8, of: -1 };
      const cost = taken.reduce((s, b) => s + clash(b, box), 0) + i * 0.01 + off * 0.02;
      if (cost < found.cost) found = { x, y, box, cost };
    }
  }
  return found;
}

export function mapHtml(g: Group, lost: number): string {
  const w = write(g, lost);
  // With no majority left the map stays where it was.
  const mid = w ? w.leader : g.leader;
  const s = spots(mid);
  const rings = RINGS.map((ms) => `<circle class="tm-ring" cx="${SIZE / 2}" cy="${SIZE / 2}" r="${n1(radius(ms))}"/>`).join("");
  const ringText = RINGS.map((ms, i) => {
    const [x, y] = at(ms, s[PLACES.length + i].angle);
    return `<text class="tm-ring-text" x="${n1(x)}" y="${n1(y + 4.5)}">${RING_TEXT(ms)}</text>`;
  }).join("");
  const disc = w ? `<circle class="tm-disc" cx="${SIZE / 2}" cy="${SIZE / 2}" r="${n1(Math.max(radius(w.toMajority), 1))}"/>` : "";
  const [cx, cy] = spotAt(mid, s, g.client);
  const leg = w && g.client !== mid ? `<line class="tm-leg" x1="${SIZE / 2}" y1="${SIZE / 2}" x2="${n1(cx)}" y2="${n1(cy)}"/>` : "";
  const nodes = PLACES.map((name, p) => {
    const [x, y] = spotAt(mid, s, p);
    const l = labelAt(s[p].side, p === mid);
    const n = g.count[p];
    const leads = !!w && p === mid;
    let left = w?.waited[p] ?? 0;
    const dots = pips(n, leads)
      .map(([dx, dy], i) => {
        const kind = p === lost ? "tm-gone" : leads && i === 0 ? "tm-leader" : left-- > 0 ? "tm-waited" : "tm-spare";
        return `<circle class="${kind}" cx="${n1(dx)}" cy="${n1(dy)}" r="4.4"/>`;
      })
      .join("");
    const mark = n ? dots : `<circle class="tm-empty" r="3"/>`;
    // Wide enough for the replicas inside it.
    const box = leads && n > 1 ? 15 : 11;
    const from = p === g.client ? `<rect class="tm-client" x="${-box}" y="${-box}" width="${2 * box}" height="${2 * box}" rx="4"/>` : "";
    const cross = p === lost ? `<path class="tm-cross" d="M-9 -9L9 9M9 -9L-9 9"/>` : "";
    const say = `${name}: ${n ? `${n} replica${n > 1 ? "s" : ""}` : "no replica"}${leads ? ", the leader" : ""}${p === mid ? "" : `, ${rtt(mid, p)} ms from the leader`}. Press to add one.`;
    return `<g class="tm-place${n ? " tm-has" : ""}" data-place="${p}" role="button" tabindex="0" aria-label="${say}" style="transform:translate(${n1(x)}px,${n1(y)}px)"><circle class="tm-hit" r="17"/>${from}${mark}${cross}<text x="${l.dx}" y="${l.dy}" text-anchor="${l.anchor}">${name}</text></g>`;
  }).join("");
  let label = "";
  // A circle within one region is too small to label; the sentence beside the map has its time.
  if (w && w.toMajority > LOCAL) {
    const at = circleLabel(mid, w.toMajority);
    label = `<text class="tm-disc-text" x="${n1(at.x)}" y="${n1(at.y + 4.5)}">${w.toMajority} ms</text>`;
  }
  return `${rings}${disc}${ringText}${leg}${nodes}${label}`;
}


export function sumHtml(g: Group, lost: number): string {
  const w = write(g, lost);
  const n = size(g);
  if (!w) return `<b class="tm-stop">No writes.</b> <span>Only ${n - g.count[lost]} of ${n} replicas ${n - g.count[lost] === 1 ? "is" : "are"} left, and a majority is ${needed(n) + 1}.</span>`;
  const head = lost < 0 ? "A write takes" : `Without ${PLACES[lost]}, a write takes`;
  const moved = lost >= 0 && w.leader !== g.leader ? ` ${PLACES[w.leader]} becomes the leader.` : "";
  return `${head} <b>${w.total} ms</b>: <span class="tm-a">${w.toLeader} to the leader</span> and <span class="tm-b">${w.toMajority} to a majority</span>.${moved}`;
}

const bar = (w: Write): string =>
  `<span class="tm-bar"><i class="tm-bar-a" style="width:${n1((w.toLeader / FULL) * 100)}%"></i><i class="tm-bar-b" style="width:${n1((w.toMajority / FULL) * 100)}%"></i></span>`;

export function rowsHtml(g: Group, lost: number): string {
  const row = (p: number): string => {
    const w = write(g, p);
    const n = g.count[p];
    const what = w ? `${w.total} ms` : "no writes";
    const less = size(g) > 1 ? `<button type="button" class="tm-less" data-less="${p}" aria-label="Remove a replica from ${PLACES[p]}">−</button>` : "";
    return `<li><span class="tm-name">${PLACES[p]}${n > 1 ? ` ×${n}` : ""}</span>${less}<button type="button" class="tm-lose" data-lose="${p}" aria-pressed="${p === lost}" aria-label="Without ${PLACES[p]}: ${what}"><span class="tm-what${w ? "" : " tm-stop"}">${what}</span>${w ? bar(w) : `<span class="tm-bar tm-none"></span>`}</button></li>`;
  };
  const order = PLACES.map((_, p) => p)
    .filter((p) => g.count[p])
    .sort((a, b) => Number(b === g.leader) - Number(a === g.leader) || rtt(g.leader, a) - rtt(g.leader, b));
  return order.map(row).join("");
}

export const options = (g: Group, which: "client" | "leader"): string =>
  PLACES.map((name, p) => (which === "client" || g.count[p] ? `<option value="${p}"${g[which] === p ? " selected" : ""}>${name}</option>` : "")).join("");

export const countHtml = (g: Group): string => `${size(g)} replica${size(g) > 1 ? "s" : ""}${size(g) >= MOST ? " (the maximum)" : ""}`;

export function render(text = OPENING): string {
  const g = parse(text);
  return `<p class="tm-set"><label>Writes come from <select name="client" disabled>${options(g, "client")}</select></label> <label>The leader is in <select name="leader" disabled>${options(g, "leader")}</select></label></p>
<p class="tm-hint">Tap a place on the map to add a replica. In the list, − removes one, and the button beside it shows the group without that region.</p>
<div class="tm-main"><div class="tm-map"><svg data-part="map" viewBox="0 0 ${SIZE} ${SIZE}" role="group" aria-label="Places around the leader. Farther out means a longer round trip.">${mapHtml(g, -1)}</svg>
<p class="tm-key"><span class="tm-key-lead">leader</span> <span class="tm-key-wait">waited for</span> <span>not waited for</span> <span class="tm-key-from">writers</span></p></div>
<div class="tm-side">
<p class="tm-sum" data-part="sum" aria-live="polite">${sumHtml(g, -1)}</p>
<p class="tm-head"><span data-part="count">${countHtml(g)}</span><span>if it is lost</span></p>
<ol data-part="rows">${rowsHtml(g, -1)}</ol>
</div></div>`;
}

