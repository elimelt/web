// Markup for the drawing: distance across, time down. A grey band is a packet
// on a link. The last bit's journey is drawn over it, orange where it waits
// and purple where it moves.

import { esc } from "#lib/format.ts";
import { onWire, run, type Path, type Run } from "./model.ts";
import { MAX_PACKETS, MAX_SWITCHES, VIEWS, places, toSlider, type View } from "./views.ts";

const W = 1000;
const pc = (x: number): string => `${(100 * x).toFixed(2)}%`;

export const rateName = (r: number): string => (r >= 1e9 ? `${r / 1e9} Gbit/s` : `${r / 1e6} Mbit/s`);
export const amount = (s: number, v: View): string => (s / v.unit.s).toFixed(2);
export const span = (s: number, v: View): string => `${amount(s, v)} ${v.unit.time}`;
/** Whole units of distance, with one decimal only for what would read as 0. */
const far = (m: number, v: View): string => Math.round(m / v.unit.m).toLocaleString("en-US");

/** Rates over the links, and the nodes between them. */
export function headHtml(v: View, path: Path, r: Run, live: boolean): string {
  const off = live ? "" : " disabled";
  const at = [0, ...places(path), 1];
  const rates = path.links
    .map((l, i) => v.rates.length < 2 ? `<span class="ls-rate ls-fixed" style="left:${pc((at[i] + at[i + 1]) / 2)}">${rateName(l.rate)}</span>` : `<button type="button" class="ls-rate" data-link="${i}" style="left:${pc((at[i] + at[i + 1]) / 2)}" aria-label="Link ${i + 1}: ${rateName(l.rate)}. Press to change."${off}>${rateName(l.rate)}</button>`)
    .join("");
  const nodes = path.cut
    .map((want, i) => {
      const left = `style="left:${pc(at[i + 1])}"`;
      if (v.can.place)
        return `<span class="ls-node ls-grip" data-switch="${i}" ${left}${live ? ' tabindex="0"' : ""} role="slider" aria-label="Switch ${i + 1}" aria-valuemin="0" aria-valuemax="1000" aria-valuenow="${Math.round(at[i + 1] * 1000)}" aria-valuetext="${Math.round(at[i + 1] * 1000)} km from the sender">switch</span>`;
      if (v.can.cut) {
        const word = want ? (r.cuts[i] ? "cuts through" : "has to store") : "stores";
        return `<button type="button" class="ls-node ls-mode${r.cuts[i] ? " ls-cuts" : ""}" data-switch="${i}" ${left} aria-pressed="${want}" aria-label="Switch ${i + 1} ${word}. Press to change."${off}>${word}</button>`;
      }
      return `<span class="ls-node" ${left}>switch</span>`;
    })
    .join("");
  return `<div class="ls-rates">${rates}</div><div class="ls-nodes"><span class="ls-end">sender</span>${nodes}<span class="ls-end ls-far">receiver</span></div>`;
}

export function plotHtml(v: View, path: Path, r: Run): string {
  const at = [0, ...places(path), 1];
  const H = v.height;
  const x = (share: number) => (share * W).toFixed(1);
  const y = (s: number) => ((s / v.unit.s / v.max) * H).toFixed(2);
  const lines: string[] = [];
  const labels: string[] = [];
  for (let t = 0; t <= v.max; t += v.tick) {
    lines.push(`<path class="ls-grid" d="M0 ${y(t * v.unit.s)}H${W}"/>`);
    labels.push(`<span class="ls-tick" style="top:${pc(t / v.max)}">${t}${t === 0 ? ` ${v.unit.time}` : ""}</span>`);
  }
  // Two shades, so that neighbouring packets can be told apart.
  const shade = ["", ""];
  r.tx.forEach((row, i) => {
    const fly = r.legs[i].lands - r.legs[i].leaves;
    row.forEach(([start, end], p) => {
      shade[p % 2] += `M${x(at[i])} ${y(start)}V${y(end)}L${x(at[i + 1])} ${y(end + fly)}V${y(start + fly)}Z`;
    });
  });
  shade.forEach((d, i) => d && lines.push(`<path class="ls-band${i ? " ls-odd" : ""}" d="${d}"/>`));
  at.forEach((a) => lines.push(`<path class="ls-place" d="M${x(a)} 0V${H}"/>`));
  r.legs.forEach((leg, i) => {
    lines.push(`<path class="ls-move" d="M${x(at[i])} ${y(leg.leaves)}L${x(at[i + 1])} ${y(leg.lands)}"/>`);
    // A wait too short to hold its name has it just below, where the band has passed.
    const wait = leg.leaves - leg.ready;
    labels.push(`<i class="ls-wait" style="left:${pc(at[i])};top:${pc(leg.ready / v.unit.s / v.max)};height:${pc(wait / v.unit.s / v.max)}"></i>`);
    const small = (wait / v.unit.s / v.max) * H < 17;
    if (!small || (i && wait >= 0.005 * v.unit.s))
      labels.push(`<span class="ls-name${i ? "" : " ls-first"}${small ? " ls-small" : ""}" style="left:${pc(at[i])};top:${pc((small ? leg.leaves : leg.ready + wait / 2) / v.unit.s / v.max)}">${amount(wait, v)}</span>`);
  });
  if (v.against) {
    const other = run(v.against.path(path)).latency;
    if (Math.abs(other - r.latency) > 0.1 * v.unit.s) {
      // Its name would run into the bands where it is the earlier one, so there it has its time only,
      // above it and clear of the last bit. The line below says the rest.
      const top = `style="top:${pc(other / v.unit.s / v.max)}"`;
      labels.push(other > r.latency
        ? `<span class="ls-other" ${top}>${v.against.label}, ${span(other, v)}</span>`
        : `<span class="ls-other" ${top}></span><span class="ls-early" ${top}>${amount(other, v)}</span>`);
    }
  }
  labels.push(`<span class="ls-land" style="top:${pc(r.latency / v.unit.s / v.max)}"></span>`);
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${lines.join("")}</svg>${labels.join("")}`;
}

/** The link as it is at time t, laid over the drawing at that height. */
export function wireHtml(v: View, path: Path, t: number, live: boolean): string {
  const [tail, head] = onWire(path, t);
  const total = path.links[0].length;
  const say = wireText(v, path, t);
  return `<div class="ls-wire" data-part="wire" role="slider" aria-label="Time" aria-valuemin="0" aria-valuemax="${v.max}" aria-valuenow="${amount(t, v)}" aria-valuetext="${esc(say)}"${live ? ' tabindex="0"' : ""} style="top:${pc(t / v.unit.s / v.max)}"><i style="left:${pc(tail / total)};width:${pc((head - tail) / total)}"></i><b aria-hidden="true">↕</b></div>`;
}

export function wireText(v: View, path: Path, t: number): string {
  const [tail, head] = onWire(path, t);
  const total = path.links[0].length;
  const sent = Math.min(t, (8 * path.bytes) / path.links[0].rate);
  const d = v.unit.dist;
  const where =
    t <= 0 ? "nothing sent yet"
    : tail >= total ? "all of it has arrived"
    : head >= total ? `the first bit has arrived, the last is ${tail > 0 ? `${far(tail, v)} ${d} out` : sent < (8 * path.bytes) / path.links[0].rate ? "not sent yet" : "just leaving"}`
    : tail > 0 ? `the first bit is ${far(head, v)} ${d} out, the last ${far(tail, v)} ${d}`
    : `the first bit is ${far(head, v)} ${d} out, the last ${t * path.links[0].rate >= 8 * path.bytes - 1 ? "is just leaving" : "not sent yet"}`;
  return `After ${span(t, v)}, ${where}.`;
}

export function scoreHtml(v: View, path: Path, r: Run): string {
  const other = v.against ? run(v.against.path(path)).latency : r.latency;
  const gap = r.latency - other;
  const before = (v.against?.say ? Math.abs(gap) : gap) > 0.005 * v.unit.s ? ` ${v.against!.label} it takes ${amount(other, v)}.` : "";
  return `The last bit lands after <b>${span(r.latency, v)}</b>: <span class="ls-k ls-k-move">${amount(r.moving, v)} moving</span> and <span class="ls-k ls-k-wait">${amount(r.waiting, v)} waiting</span>.${before}`;
}

export function packetsText(path: Path, r: Run): string {
  const n = path.packets;
  return n === 1 ? `1 packet of ${Math.round(r.sizes[0] / 8).toLocaleString("en-US")} bytes` : `${n.toLocaleString("en-US")} packets of ${Math.round(r.sizes[0] / 8).toLocaleString("en-US")} bytes, headers included`;
}

export function countHtml(path: Path, live: boolean): string {
  const n = path.cut.length;
  return `<button type="button" data-add="-1"${live && n > 1 ? "" : " disabled"}>Remove a switch</button><button type="button" data-add="1"${live && n < MAX_SWITCHES ? "" : " disabled"}>Add a switch</button>`;
}

/** The moment the first view opens at: the last bit has just gone in. */
export const sentAt = (path: Path): number => (8 * path.bytes) / path.links[0].rate;

export function render(name: string): string {
  const v = VIEWS[name];
  const { path } = v;
  const r = run(path);
  const total = path.links.reduce((s, l) => s + l.length, 0);
  return [
    `<div class="ls-area"><div data-part="head">${headHtml(v, path, r, false)}</div>`,
    `<div class="ls-plot" data-part="plot" style="height:${v.height}px"><div class="ls-draw" data-part="draw">${plotHtml(v, path, r)}</div>${v.can.wire ? wireHtml(v, path, sentAt(path), false) : ""}</div>`,
    `<div class="ls-foot"><span>0</span><span>${far(total, v)} ${v.unit.dist}</span></div></div>`,
    v.can.packets ? `<label class="ls-slide"><span data-part="count">${packetsText(path, r)}</span><input type="range" name="packets" min="0" max="${toSlider(MAX_PACKETS)}" value="${toSlider(path.packets)}" aria-label="Number of packets" aria-valuetext="${packetsText(path, r)}" disabled></label>` : "",
    `<div class="ls-say">${v.can.wire ? `<p data-part="where" aria-live="polite">${wireText(v, path, sentAt(path))}</p>` : ""}<p data-part="score" aria-live="polite">${scoreHtml(v, path, r)}</p></div>`,
    v.can.count ? `<div class="ls-count" data-part="switches">${countHtml(path, false)}</div>` : "",
  ].join("");
}
