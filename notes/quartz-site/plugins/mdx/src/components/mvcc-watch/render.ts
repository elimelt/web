// Markup for the MVCC and watch figure: one etcd revision line that the reader
// acts on. Each cell is one revision (d = demo, o = other, with the object's
// version; grey = writes outside the namespace). A handle above the line sets
// the compaction revision, and a handle below it sets the watcher's
// resourceVersion; the cells the watch delivers are outlined, or the handle
// turns red for 410 Gone. Rows below hold the keys and the clients, each with
// the requests it can send.

import { esc } from "../../shared/format";
import { LAB_BASE, LAB_TOP, canWrite, compactMin, labInitial, watchResult, type Lab, type Op, type Result } from "./model";

export interface Props {
  caption?: string;
}

export const W = 640;
export const L = 12;
const R = 12;
export const LO = LAB_BASE + 1;
const N = LAB_TOP - LO + 1;
export const CW = (W - L - R) / N;
const TOP = 34;
const CH = 26;
const H = 104;

/** Left edge of a revision's cell. */
export const xOf = (rev: number): number => L + (rev - LO) * CW;

function kindOf(lab: Lab, rev: number): string {
  if (rev > lab.store.rev) return "future";
  const r = lab.store.recs.find((x) => x.rev === rev);
  if (!r) return "gone";
  return r.bg ? "bg" : r.key === "demo" ? "demo" : "other";
}

function cellLabel(lab: Lab, rev: number): string {
  const r = lab.store.recs.find((x) => x.rev === rev);
  return !r || r.bg ? "" : `${r.key[0]}${r.version}`;
}

// A handle's label sits to the right of its knob, or to its left on the line's right half.
const anchor = (x: number): string => (x > W / 2 ? "end" : "start");
const labelX = (x: number): number => (x > W / 2 ? x - 10 : x + 10);

/** The inside of the revision line's SVG. live makes the two handles focusable sliders. */
export function stripInner(lab: Lab, live: boolean): string {
  const parts: string[] = [];
  const s = lab.store;
  const C = s.compactRev;
  const res = watchResult(lab);
  const gone = res.code === 410;
  if (C > LO) parts.push(`<rect class="mw-compacted" x="${xOf(LO).toFixed(1)}" y="${TOP - 4}" width="${(xOf(C) - xOf(LO)).toFixed(1)}" height="${CH + 8}"/>`);
  for (let rev = LO; rev <= LAB_TOP; rev++) {
    const kind = kindOf(lab, rev);
    const old = C > 0 && rev < C;
    const what = kind === "future" ? "not yet written" : kind === "bg" ? "write outside the namespace" : kind === "gone" ? "removed by compaction" : cellLabel(lab, rev);
    parts.push(`<rect class="mw-cell mw-${kind}${old ? " mw-old" : ""}" x="${(xOf(rev) + 1).toFixed(1)}" y="${TOP}" width="${(CW - 2).toFixed(1)}" height="${CH}"><title>${esc(`revision ${rev}: ${what}`)}</title></rect>`);
    const lab2 = cellLabel(lab, rev);
    if (lab2) parts.push(`<text class="mw-celltext${old ? " mw-old" : ""}" x="${(xOf(rev) + CW / 2).toFixed(1)}" y="${TOP + CH / 2 + 1}">${esc(lab2)}</text>`);
  }
  // Delivered events.
  for (const e of res.events ?? []) parts.push(`<rect class="mw-hit" x="${(xOf(e.rv) + 0.5).toFixed(1)}" y="${TOP - 0.5}" width="${(CW - 1).toFixed(1)}" height="${CH + 1}"/>`);
  // Revision ticks: the first, every tenth, and the current revision. The
  // first is left out when the current one is too close for both labels to
  // fit at the phone's tick size.
  const ticks = new Set<number>([s.rev]);
  if (s.rev - LO > 4) ticks.add(LO);
  for (let r = Math.ceil(LO / 10) * 10; r <= LAB_TOP; r += 10) if (Math.abs(r - s.rev) > 2 && r - LO > 2) ticks.add(r);
  for (const t of ticks) parts.push(`<text class="mw-tick${t === s.rev ? " mw-tick-now" : ""}" x="${(xOf(t) + CW / 2).toFixed(1)}" y="${TOP + CH + 13}">${t}</text>`);

  const slider = (name: string, label: string, min: number, max: number, now: number, text: string) =>
    live ? `tabindex="0" role="slider" aria-label="${esc(label)}" aria-valuemin="${min}" aria-valuemax="${max}" aria-valuenow="${now}" aria-valuetext="${esc(text)}" data-handle="${name}"` : `data-handle="${name}" aria-hidden="true"`;

  // Full-width bands above and below the line: pressing anywhere in one moves its handle there.
  parts.push(`<rect class="mw-band" data-band="compact" x="0" y="0" width="${W}" height="${TOP - 2}"/><rect class="mw-band" data-band="watch" x="0" y="${TOP + CH + 16}" width="${W}" height="${H - TOP - CH - 16}"/>`);
  // Compaction handle, above the line, at the left edge of revision C.
  {
    const at = Math.max(C, LO);
    const x = xOf(at);
    const text = C ? `compacted to ${C}` : "not compacted";
    parts.push(
      `<g class="mw-handle mw-h-compact${C ? "" : " mw-h-idle"}" ${slider("compact", "Compaction revision", compactMin(lab), s.rev, at, text)}><line class="mw-h-line" x1="${x.toFixed(1)}" y1="14" x2="${x.toFixed(1)}" y2="${TOP + CH + 2}"/><path class="mw-h-knob" d="M${(x - 7).toFixed(1)} 6H${(x + 7).toFixed(1)}L${x.toFixed(1)} 17Z"/><rect class="mw-h-hit" x="${(x - 12).toFixed(1)}" y="0" width="24" height="${TOP}"/><text class="mw-h-label" x="${labelX(x).toFixed(1)}" y="15" text-anchor="${anchor(x)}">${esc(text)}</text></g>`,
    );
  }
  // Watch handle, below the line, at the boundary after revision watchFrom.
  {
    const x = xOf(lab.watchFrom + 1);
    const n = res.events?.length ?? 0;
    const text = gone ? `watch from ${lab.watchFrom}: 410 Gone` : `watch from ${lab.watchFrom}: ${n} event${n === 1 ? "" : "s"}`;
    const y0 = TOP + CH + 20;
    parts.push(
      `<g class="mw-handle mw-h-watch${gone ? " mw-h-bad" : ""}" ${slider("watch", "Watcher's resourceVersion", LAB_BASE, s.rev, lab.watchFrom, text)}><line class="mw-h-line" x1="${x.toFixed(1)}" y1="${TOP - 2}" x2="${x.toFixed(1)}" y2="${y0 + 8}"/><path class="mw-h-knob" d="M${(x - 7).toFixed(1)} ${y0 + 16}H${(x + 7).toFixed(1)}L${x.toFixed(1)} ${y0 + 5}Z"/><rect class="mw-h-hit" x="${(x - 12).toFixed(1)}" y="${TOP + CH}" width="24" height="${H - TOP - CH}"/><text class="mw-h-label" x="${labelX(x).toFixed(1)}" y="${y0 + 16}" text-anchor="${anchor(x)}">${esc(text)}</text></g>`,
    );
  }
  return parts.join("");
}

export function stripLabel(lab: Lab): string {
  const s = lab.store;
  return `etcd revisions ${LO} to ${s.rev}${s.compactRev ? `, compacted to ${s.compactRev}` : ""}; watcher at resourceVersion ${lab.watchFrom}.`;
}

export function keysHtml(lab: Lab): string {
  const s = lab.store;
  const rows = [...s.recs.filter((x) => !x.bg).reduce((m, x) => m.set(x.key, x), new Map<string, (typeof s.recs)[number]>()).values()];
  rows.sort((a, b) => (a.key < b.key ? -1 : 1));
  const body = rows.map((r) => `<tr><td><i class="mw-key mw-key-${r.key === "demo" ? "demo" : "other"}"></i>${esc(r.key)}</td><td>${r.rev}</td><td>${r.createRev}</td><td>${r.version}</td><td>${esc(r.v)}</td></tr>`).join("");
  return `<table class="mw-table"><thead><tr><th>ConfigMap</th><th>resource<wbr>Version (mod_<wbr>revision)</th><th>create_<wbr>revision</th><th>version</th><th>data.v</th></tr></thead><tbody>${body}</tbody></table>`;
}

export function resultText(op: Op, r: Result): string {
  if (r.code === 409) return `409 Conflict: ${r.message}`;
  if (r.code === 410) return `410 Gone (Expired): ${r.message}`;
  switch (op.op) {
    case "create":
      return `201 Created, resourceVersion ${r.rv}`;
    case "update":
      return `200 OK, resourceVersion ${r.rv}`;
    case "get":
      return `200 OK, ${r.items![0].key} at resourceVersion ${r.rv}`;
    case "bg":
      return `etcd revision now ${r.rv}; no event in the watched namespace`;
    case "compact":
      return `every version older than revision ${op.rev} removed, except each key's newest one`;
    case "watch":
      return r.events!.length ? r.events!.map((e) => `${e.type} ${e.key} ${e.rv}`).join(", ") : "no events yet";
    case "list":
      return `200 OK, resourceVersion ${r.rv}: ${r.items!.map((i) => `${i.key} at ${i.rv}`).join(", ")}. The watch resumes from ${r.rv}.`;
  }
}

/** The watcher's row: what its watch returns. */
export function watchHtml(lab: Lab): string {
  const r = watchResult(lab);
  if (r.code === 410) return `From ${lab.watchFrom}: <span class="mw-badtext">410 Gone (Expired)</span>. ${esc(r.message ?? "")} It must relist.`;
  const n = r.events!.length;
  return `From ${lab.watchFrom}: ${n ? `${n} event${n === 1 ? "" : "s"}, ${esc(resultText({ op: "watch", from: lab.watchFrom }, r))}` : "no events yet"}.`;
}

export function lastHtml(lab: Lab): string {
  if (!lab.last) return `etcd is at revision ${lab.store.rev} after the four recorded writes. Client B read demo at 228, before A's update at 230.`;
  const { who, what, result, op } = lab.last;
  return `<b>${esc(who)}</b> ${esc(what)}: <span class="${result.code >= 400 ? "mw-badtext" : ""}">${esc(resultText(op, result))}</span>`;
}

export function headHtml(lab: Lab): string {
  return `etcd revision <b>${lab.store.rev}</b>${lab.store.compactRev ? `, compacted to ${lab.store.compactRev}` : ""}`;
}

export function rowsHtml(lab: Lab, live: boolean): string {
  const off = (enabled: boolean) => (live && enabled ? "" : " disabled");
  const w = canWrite(lab);
  return `<div class="mw-actor"><span class="mw-who">Client A</span><span class="mw-state">writes from its latest copy</span><span class="mw-acts"><button type="button" name="write-demo"${off(w)}>Update demo</button><button type="button" name="write-other"${off(w)}>Update other</button></span></div>
<div class="mw-actor"><span class="mw-who">Client B</span><span class="mw-state">holds demo at <b>${lab.bRv}</b></span><span class="mw-acts"><button type="button" name="b-update"${off(w)}>Update demo</button><button type="button" name="b-read"${off(true)}>Read demo</button></span></div>
<div class="mw-actor"><span class="mw-who">Other writers</span><span class="mw-state">Leases in another namespace</span><span class="mw-acts"><button type="button" name="lease"${off(w)}>Renew a Lease</button></span></div>
<div class="mw-actor"><span class="mw-who">Watcher</span><span class="mw-state">${watchHtml(lab)}</span><span class="mw-acts"><button type="button" name="relist"${off(true)}>Relist</button></span></div>`;
}

const CAPTION =
  "A model of etcd's revisions as kube-apiserver uses them for resourceVersion, computed in the page. It starts from four writes recorded against etcd 3.7.3 and kube-apiserver v1.38.0 (revisions 227 to 230). Each cell is one revision: d = demo and o = other, with the object's version, and grey cells are writes outside the namespace. Drag the handle above the line to compact, and the handle below it to move the watcher's resourceVersion; both also take the arrow keys. Outlined cells are the events the watch delivers.";

export function render(props: Props = {}): string {
  const lab = labInitial();
  return `<figure class="mw">
<p class="mw-head" data-part="head">${headHtml(lab)}</p>
<svg class="mw-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(stripLabel(lab))}" data-part="strip">${stripInner(lab, false)}</svg>
<div data-part="keys">${keysHtml(lab)}</div>
<div class="mw-actors" data-part="rows">${rowsHtml(lab, false)}</div>
<div class="mw-foot"><p class="mw-last" data-part="last" aria-live="polite">${lastHtml(lab)}</p><button type="button" name="reset" disabled>Reset</button></div>
<figcaption>${esc(props.caption ?? CAPTION)}</figcaption>
</figure>`;
}
