// Markup for the MVCC and watch figure. A preset is a short script of API
// operations; the model replays it and every frame shows the revision strip
// (one cell per etcd revision, compacted history shaded), the keys with their
// mod_revision (resourceVersion), create_revision and version, the response to
// the current step, and the script with each step's outcome.

import { esc } from "../../shared/format";
import { PRESETS, maxRev, run, type Frame, type Preset, type Result, type Step } from "./model";

export interface Props {
  /** occ | watch | compaction */
  preset?: string;
  caption?: string;
}

const W = 640;
const L = 8;
const R = 8;

export function presetKey(p?: string): string {
  return p && p in PRESETS ? p : "occ";
}

function kindOf(f: Frame, rev: number): string {
  const r = f.store.recs.find((x) => x.rev === rev);
  if (rev > f.store.rev) return "future";
  if (!r) return "gone";
  return r.bg ? "bg" : r.key === "demo" ? "demo" : "other";
}

function cellLabel(f: Frame, rev: number): string {
  const r = f.store.recs.find((x) => x.rev === rev);
  if (!r || r.bg) return "";
  return `${r.key[0]}${r.version}`;
}

export function stripHtml(p: Preset, frames: Frame[], k: number): string {
  const f = frames[k];
  const lo = p.base + 1, hi = maxRev(p);
  const n = hi - lo + 1;
  const cw = (W - L - R) / n;
  const x = (rev: number) => L + (rev - lo) * cw;
  const top = 34, ch = 26;
  const H = top + ch + 40;
  const parts: string[] = [];
  const C = f.store.compactRev;
  if (C > lo) {
    parts.push(`<rect class="mw-compacted" x="${x(lo).toFixed(1)}" y="${top - 4}" width="${(x(C) - x(lo)).toFixed(1)}" height="${ch + 8}"/>`);
    parts.push(`<text class="mw-note" x="${(x(lo) + 2).toFixed(1)}" y="${top + ch + 32}">history before ${C} compacted</text>`);
  }
  for (let rev = lo; rev <= hi; rev++) {
    const kind = kindOf(f, rev);
    const old = C > 0 && rev < C;
    parts.push(`<rect class="mw-cell mw-${kind}${old ? " mw-old" : ""}" x="${(x(rev) + 1).toFixed(1)}" y="${top}" width="${Math.max(1, cw - 2).toFixed(1)}" height="${ch}"><title>${esc(`revision ${rev}: ${kind === "future" ? "not yet written" : kind === "bg" ? "write outside the namespace" : cellLabel(f, rev) || "removed by compaction"}`)}</title></rect>`);
    const lab = cellLabel(f, rev);
    if (lab && cw >= 16) parts.push(`<text class="mw-celltext${old ? " mw-old" : ""}" x="${(x(rev) + cw / 2).toFixed(1)}" y="${top + ch / 2 + 1}">${esc(lab)}</text>`);
  }
  // revision ticks: first, last, and the revisions the step refers to
  const ticks = new Set<number>([lo, hi]);
  const st = f.step, res = f.result;
  if (st) {
    const o = st.op;
    if (o.op === "watch") ticks.add(o.from + 1);
    if (o.op === "update" && o.rv !== undefined) ticks.add(o.rv);
    if (o.op === "list" && o.exact !== undefined) ticks.add(o.exact);
    if (o.op === "compact") ticks.add(o.rev);
    if (res?.rv && res.rv >= lo && res.rv <= hi) ticks.add(res.rv);
  }
  for (const t of ticks) parts.push(`<text class="mw-tick" x="${(x(t) + cw / 2).toFixed(1)}" y="${top + ch + 14}">${t}</text>`);
  // what the step points at
  if (st && res) {
    const o = st.op;
    const bracket = (from: number, to: number, cls: string, label: string) => {
      const a = x(from) + 1, b = x(to + 1) - 1;
      parts.push(`<path class="mw-bracket ${cls}" d="M${a.toFixed(1)} ${top - 6} V${top - 12} H${b.toFixed(1)} V${top - 6}"/>`);
      parts.push(`<text class="mw-blabel ${cls}" x="${Math.min(Math.max(a, L), W - 150).toFixed(1)}" y="${top - 16}">${esc(label)}</text>`);
    };
    if (o.op === "watch") {
      if (res.code === 410) bracket(o.from + 1, o.from + 1, "mw-bad", `watch from ${o.from}: 410 Gone`);
      else bracket(o.from + 1, Math.max(o.from + 1, f.store.rev), "mw-ok", `watch from ${o.from}: ${res.events?.length ?? 0} event${res.events?.length === 1 ? "" : "s"}`);
      for (const e of res.events ?? []) parts.push(`<rect class="mw-hit" x="${(x(e.rv) + 0.5).toFixed(1)}" y="${top - 0.5}" width="${Math.max(1, cw - 1).toFixed(1)}" height="${ch + 1}"/>`);
    } else if (o.op === "update" && o.rv !== undefined) {
      bracket(o.rv, o.rv, res.code === 409 ? "mw-bad" : "mw-ok", res.code === 409 ? `precondition ${o.rv}: 409` : `precondition ${o.rv} matches`);
    } else if (o.op === "list" && o.exact !== undefined) {
      bracket(o.exact, o.exact, res.code === 410 ? "mw-bad" : "mw-ok", `list at ${o.exact}: ${res.code === 410 ? "410 Gone" : "200"}`);
    } else if (o.op === "list") {
      bracket(f.store.rev, f.store.rev, "mw-ok", `list at ${res.rv}`);
    } else if (o.op === "compact") {
      bracket(o.rev, o.rev, "mw-bad", `compact to ${o.rev}`);
    }
  }
  return `<svg class="mw-svg${n > 12 ? " mw-dense" : ""}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`etcd revisions ${lo} to ${hi}, current revision ${f.store.rev}`)}">${parts.join("")}</svg>`;
}

export function keysHtml(f: Frame): string {
  const rows = [...f.store.recs.filter((x) => !x.bg).reduce((m, x) => m.set(x.key, x), new Map<string, (typeof f.store.recs)[number]>()).values()];
  rows.sort((a, b) => (a.key < b.key ? -1 : 1));
  const body = rows.length
    ? rows.map((r) => `<tr><td><i class="mw-key mw-key-${r.key === "demo" ? "demo" : "other"}"></i>${esc(r.key)}</td><td>${r.rev}</td><td>${r.createRev}</td><td>${r.version}</td><td>${esc(r.v)}</td></tr>`).join("")
    : `<tr><td colspan="5">no objects yet</td></tr>`;
  return `<table class="mw-table"><thead><tr><th>ConfigMap</th><th>resourceVersion (mod_revision)</th><th>create_revision</th><th>version</th><th>data.v</th></tr></thead><tbody>${body}</tbody></table><p class="mw-rev">etcd revision <b>${f.store.rev}</b>${f.store.compactRev ? `, compacted to ${f.store.compactRev}` : ""}</p>`;
}

export function resultText(st: Step, r: Result): string {
  const o = st.op;
  if (r.code === 409) return `409 Conflict: ${r.message}`;
  if (r.code === 410) return `410 Gone (Expired): ${r.message} The client must list again and watch from the list's resourceVersion.`;
  switch (o.op) {
    case "create":
      return `201 Created, resourceVersion ${r.rv}`;
    case "update":
      return `200 OK, resourceVersion ${r.rv}`;
    case "get":
      return `200 OK, ${r.items![0].key} at resourceVersion ${r.rv}`;
    case "bg":
      return `etcd revision now ${r.rv}; no event in this namespace`;
    case "compact":
      return `versions older than revision ${o.rev} removed, except each key's newest one`;
    case "watch":
      return r.events!.length
        ? `${r.events!.length} event${r.events!.length > 1 ? "s" : ""}: ${r.events!.map((e) => `${e.type} ${e.key} ${e.rv}`).join(", ")}`
        : "no events yet";
    case "list":
      return `200 OK, list resourceVersion ${r.rv}: ${r.items!.map((i) => `${i.key} at ${i.rv}`).join(", ")}`;
  }
}

function shortResult(st: Step, r: Result): string {
  if (r.code >= 400) return String(r.code);
  switch (st.op.op) {
    case "create":
    case "update":
      return `rv ${r.rv}`;
    case "watch":
      return `${r.events!.length} event${r.events!.length === 1 ? "" : "s"}`;
    case "list":
      return `rv ${r.rv}`;
    case "get":
      return `rv ${r.rv}`;
    case "bg":
      return `to ${r.rv}`;
    case "compact":
      return "done";
  }
}

export function headlineHtml(frames: Frame[], k: number): string {
  const f = frames[k];
  if (!f.step || !f.result) return `Before the first step: etcd is at revision ${f.store.rev}. Press Next.`;
  return `<b>${k}. ${esc(f.step.actor)}</b> ${esc(f.step.text)}. <span class="${f.result.code >= 400 ? "mw-badtext" : ""}">${esc(resultText(f.step, f.result))}</span>`;
}

export function logHtml(frames: Frame[], k: number): string {
  return frames
    .slice(1)
    .map((f, i) => {
      const j = i + 1;
      const st = f.step!;
      const cls = j === k ? "mw-cur" : j > k ? "mw-later" : "";
      const out = j <= k ? `<span class="mw-out${f.result!.code >= 400 ? " mw-badtext" : ""}">${esc(shortResult(st, f.result!))}</span>` : "";
      return `<li class="${cls}"><button type="button" data-step="${j}" disabled>${esc(st.actor)}: ${esc(st.text)}</button>${out}</li>`;
    })
    .join("");
}

export function render(props: Props): string {
  const key = presetKey(props.preset);
  const p = PRESETS[key];
  const frames = run(p);
  const k = frames.length - 1;
  const traced = p.steps.every((s) => s.traced);
  const caption =
    props.caption ??
    `${p.title}: a model of etcd's revisions as kube-apiserver uses them, replaying a script of API calls. Each cell is one etcd revision (d = demo, o = other, with the object's version; grey = writes outside the namespace). ${traced ? "Every step reproduces a call recorded against etcd 3.7.3 and kube-apiserver v1.38.0 with the same revisions and outcomes." : "The steps marked in the trace were recorded against etcd 3.7.3 and kube-apiserver v1.38.0; the rest follow the same rules."}`;
  return `<figure class="mw" data-preset="${esc(key)}">
<div class="mw-bar">
<span class="mw-title">${esc(p.title)}</span>
<span class="mw-buttons"><button type="button" name="reset" disabled>Start</button><button type="button" name="back" disabled>Back</button><button type="button" name="next" disabled>Next</button></span>
<output name="pos" class="mw-pos">step ${k} of ${k}</output>
</div>
<p class="mw-headline" data-part="headline">${headlineHtml(frames, k)}</p>
<div data-part="strip">${stripHtml(p, frames, k)}</div>
<div data-part="keys">${keysHtml(frames[k])}</div>
<ol class="mw-log" data-part="log">${logHtml(frames, k)}</ol>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}
