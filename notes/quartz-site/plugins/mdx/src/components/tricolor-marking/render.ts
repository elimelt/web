// Markup for the tricolor marking figure. The build renders the opening state
// (the preset schedule not yet started) with every control disabled; the
// client redraws the parts from these same functions after each action.

import { esc } from "../../shared/format";
import { barrierKey, describe, fresh, presetKey, reachable, SCRIPTS, type Barrier, type Obj, type State } from "./model";

export interface Props {
  preset?: unknown;
  barrier?: unknown;
}

export const BARRIERS: [Barrier, string, string][] = [
  ["none", "None", "None"],
  ["insertion", "Insertion (Dijkstra)", "Insertion"],
  ["deletion", "Deletion / SATB (Yuasa)", "SATB"],
];

const R = 17;

/** Whether the straight segment a-b passes close to another shown object's centre. */
function obstructed(a: Obj, b: Obj, others: Obj[]): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy || 1;
  return others.some((o) => {
    if (o === a || o === b) return false;
    const t = ((o.x - a.x) * dx + (o.y - a.y) * dy) / l2;
    if (t <= 0 || t >= 1) return false;
    return Math.hypot(a.x + t * dx - o.x, a.y + t * dy - o.y) < R + 8;
  });
}

function edge(a: Obj, b: Obj, cls: string, bend = 12): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  // bend every edge slightly to the left of its direction, so a pair of
  // opposite edges (a cycle) draws as two separate arcs; an edge that would
  // cross another object bends further
  const cx = (a.x + b.x) / 2 + uy * bend;
  const cy = (a.y + b.y) / 2 - ux * bend;
  const sx = a.x + ux * (R + 1);
  const sy = a.y + uy * (R + 1);
  // end point: back off from b's centre along the direction from the control point
  const ex0 = b.x - cx;
  const ey0 = b.y - cy;
  const el = Math.hypot(ex0, ey0) || 1;
  const tx = ex0 / el;
  const ty = ey0 / el;
  const ex = b.x - tx * (R + 2);
  const ey = b.y - ty * (R + 2);
  const head = 7;
  const w = 3.6;
  const bx = ex - tx * head;
  const by = ey - ty * head;
  const p1 = `${(bx - ty * w).toFixed(1)},${(by + tx * w).toFixed(1)}`;
  const p2 = `${(bx + ty * w).toFixed(1)},${(by - tx * w).toFixed(1)}`;
  return `<g class="tm-edge ${cls}"><path d="M${sx.toFixed(1)},${sy.toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${bx.toFixed(1)},${by.toFixed(1)}"/><polygon points="${ex.toFixed(1)},${ey.toFixed(1)} ${p1} ${p2}"/></g>`;
}

export function graph(s: State, selected: string | null): string {
  const lost = new Set(s.sweep?.lost ?? []);
  const floating = new Set(s.sweep?.floating ?? []);
  const freed = new Set(s.sweep?.freed ?? []);
  const shown = (o: Obj) => o.live || freed.has(o.id);
  const edges: string[] = [];
  for (const a of s.objs) {
    if (!shown(a)) continue;
    for (const f of a.fields) {
      if (!f) continue;
      const b = s.objs.find((o) => o.id === f)!;
      if (!shown(b)) continue;
      const cls = lost.has(b.id) && !freed.has(a.id) ? "tm-e-lost" : freed.has(a.id) ? "tm-e-freed" : "";
      edges.push(edge(a, b, cls, obstructed(a, b, s.objs.filter((o) => shown(o) || o.slot)) ? 46 : 12));
    }
  }
  const nodes = s.objs
    .map((o) => {
      if (!shown(o)) {
        return `<circle class="tm-slot" cx="${o.x}" cy="${o.y}" r="${R}"/>`;
      }
      const cls = [
        "tm-node",
        `tm-${o.color}`,
        o.id === selected ? "tm-sel" : "",
        lost.has(o.id) ? "tm-lost" : freed.has(o.id) ? "tm-freed" : "",
        floating.has(o.id) ? "tm-floating" : "",
      ]
        .filter(Boolean)
        .join(" ");
      const shape = o.root
        ? `<rect x="${o.x - R}" y="${o.y - R}" width="${2 * R}" height="${2 * R}" rx="5"/>`
        : `<circle cx="${o.x}" cy="${o.y}" r="${R}"/>`;
      const tag = lost.has(o.id) ? "lost" : floating.has(o.id) ? "floating" : o.root ? "root" : "";
      const tagText = tag ? `<text class="tm-tag" x="${o.x}" y="${o.y + R + 11}">${tag}</text>` : "";
      const aria = `${o.root ? "Root" : "Object"} ${o.id}, ${tag === "lost" ? "lost" : o.color}`;
      return `<g class="${cls}" data-node="${o.id}" tabindex="0" role="button" aria-label="${aria}">${shape}<text class="tm-label" x="${o.x}" y="${o.y}">${esc(o.id)}</text>${tagText}<circle class="tm-hit" cx="${o.x}" cy="${o.y}" r="${R + 7}"/></g>`;
    })
    .join("");
  return `${edges.join("")}${nodes}`;
}

export function stack(s: State): string {
  const chips = s.stack.length
    ? s.stack.map((id) => `<span class="tm-chip">${esc(id)}</span>`).join("")
    : `<span class="tm-empty">empty</span>`;
  return `<span class="tm-k">Mark stack <span class="tm-dim">(top at right)</span></span><span class="tm-chips">${chips}</span>`;
}

export function scriptLine(s: State, preset: string): string {
  const acts = SCRIPTS[preset].actions;
  if (s.script < 0) return "Off the scripted schedule. Reset to replay it.";
  if (s.script >= acts.length) return "Scripted schedule finished.";
  return `Scripted step ${s.script + 1} of ${acts.length}: ${esc(describe(acts[s.script]))}`;
}

export function result(s: State): { text: string; tone: string } {
  if (!s.sweep) {
    const live = reachable(s).size;
    return { text: `Marking in progress. ${live} objects reachable now (roots included).`, tone: "neutral" };
  }
  const { freed, lost, floating } = s.sweep;
  const parts = [`Freed: ${freed.length ? freed.join(", ") : "none"}.`];
  if (lost.length) parts.push(`Lost (freed while reachable): ${lost.join(", ")}.`);
  if (floating.length) parts.push(`Floating garbage kept until the next cycle: ${floating.join(", ")}.`);
  if (!lost.length) parts.push("No reachable object was freed.");
  return { text: parts.join(" "), tone: lost.length ? "bad" : "good" };
}

function barrierButtons(b: Barrier): string {
  return BARRIERS.map(
    ([key, long, short]) =>
      `<button type="button" name="barrier" value="${key}" aria-pressed="${key === b}" disabled><span class="tm-long">${long}</span><span class="tm-short">${short}</span></button>`,
  ).join("");
}

export function render(props: Props = {}): string {
  const preset = presetKey(props.preset);
  const barrier = barrierKey(props.barrier);
  const s = fresh(barrier);
  const res = result(s);
  return `<figure class="tm" data-preset="${preset}" data-barrier="${barrier}" aria-label="Concurrent tricolor marking with a choice of write barrier">
<div class="tm-bar" role="group" aria-label="Write barrier"><span class="tm-k">Barrier</span>${barrierButtons(barrier)}</div>
<svg class="tm-graph" data-part="graph" viewBox="0 0 440 330" role="img" aria-label="Object graph: roots R1 and R2 on the left, objects A to L">${graph(s, null)}</svg>
<div class="tm-stack" data-part="stack">${stack(s)}</div>
<p class="tm-msg" data-part="msg" aria-live="polite">${esc(s.message)}</p>
<div class="tm-script"><span data-part="script">${scriptLine(s, preset)}</span><button type="button" name="next" disabled>Next scripted step</button></div>
<div class="tm-actions">
<button type="button" name="mark" disabled>Marker step</button>
<button type="button" name="alloc" disabled>Allocate into selected</button>
<button type="button" name="finish" disabled>Finish and sweep</button>
<button type="button" name="reset" disabled>Reset</button>
</div>
<p class="tm-result" data-part="result" data-tone="${res.tone}">${esc(res.text)}</p>
<div class="tm-legend" aria-hidden="true"><span><i class="tm-sw tm-sw-white"></i>white: not yet marked</span><span><i class="tm-sw tm-sw-grey"></i>grey: marked, fields not scanned</span><span><i class="tm-sw tm-sw-black"></i>black: marked and scanned</span></div>
<figcaption>A simulation of concurrent mark-sweep. Step the marker, or act as the mutator: click one object and then another to add an edge between them (or delete it, if it exists). The scripted schedule hides C from the marker; with no barrier the sweep frees C and F although A still points to C. Switch the barrier and replay it. Objects allocated during marking are black in all three modes.</figcaption>
</figure>`;
}
