// Build-time markup and pure drawing functions of the probe figure.

import { esc, num } from "../../shared/format";
import { mulberry32 } from "../../shared/random";
import {
  EMPTY,
  GRID,
  TOMB,
  Table,
  filled,
  knuthHit,
  knuthMiss,
  simulate,
  stats,
  uniformHit,
  uniformMiss,
  type DeleteMode,
  type Lookup,
  type Scheme,
  type SimPoint,
} from "./model";

export const LG = 5; // the drawn table: 32 slots
export const SIM_LG = 12; // the simulated large table: 4096 slots
export const SIM_FILLS = 4;
export const MAXN = 30;

export const SCHEMES: { id: Scheme; label: string }[] = [
  { id: "linear", label: "Linear probing" },
  { id: "robin", label: "Robin Hood" },
  { id: "double", label: "Double hashing" },
];
export const MODES: { id: DeleteMode; label: string }[] = [
  { id: "tomb", label: "Tombstones" },
  { id: "shift", label: "Backward shift" },
];

export interface View {
  t: Table;
  /** selected slot, or -1 */
  sel: number;
}

/** The key whose lookup the selection shows: the resident key, or an absent key whose home is the slot. */
export function selectedKey(t: Table, sel: number): number {
  if (sel < 0) return -1;
  const v = t.slot[sel];
  if (v >= 0) return v;
  for (let k = 1000; ; k++) if (t.home(k) === sel && !t.find(k).found) return k;
}

export function lookupOf(v: View): Lookup | null {
  const k = selectedKey(v.t, v.sel);
  return k < 0 ? null : v.t.find(k);
}

export function grid(v: View): string {
  const { t } = v;
  const look = lookupOf(v);
  const order = new Map<number, number>();
  if (look) look.path.forEach((p, j) => order.set(p, j + 1));
  const last = look ? look.path[look.path.length - 1] : -1;
  const cells: string[] = [];
  for (let i = 0; i < t.m; i++) {
    const k = t.slot[i];
    const cls = ["htl-cell"];
    let body = "";
    let label = `slot ${i}`;
    if (k === EMPTY) {
      cls.push("htl-empty");
      label += ", empty";
    } else if (k === TOMB) {
      cls.push("htl-tomb");
      body = `<span class="htl-key">†</span>`;
      label += ", tombstone";
    } else {
      const d = t.disp(k, i);
      cls.push("htl-full");
      body = `<span class="htl-key">${k}</span><span class="htl-d">${d ? `+${d}` : "0"}</span>`;
      label += `, key ${k}, displacement ${d}`;
    }
    const j = order.get(i);
    if (j !== undefined) {
      cls.push(i === last ? (look!.found ? "htl-hit" : "htl-stop") : "htl-path");
      body += `<span class="htl-step">${j}</span>`;
    }
    if (i === v.sel) cls.push("htl-sel");
    const d = k >= 0 ? Math.min(1, t.disp(k, i) / 8) : 0;
    cells.push(
      `<button type="button" class="${cls.join(" ")}" data-slot="${i}" style="--d:${d.toFixed(3)}" aria-label="${label}" aria-pressed="${i === v.sel}" disabled><span class="htl-idx">${i}</span>${body}</button>`,
    );
  }
  return cells.join("");
}

const f2 = (x: number) => (Number.isFinite(x) ? num(x, 2) : "–");

export function readout(v: View): string {
  const { t } = v;
  const s = stats(t);
  const a = s.alpha;
  const lin = t.scheme !== "double";
  const fh = lin ? knuthHit(a) : uniformHit(a);
  const fm = lin ? knuthMiss(a) : uniformMiss(a);
  const formula = lin ? "Knuth's large-table values" : "uniform hashing, large table";
  const parts: string[] = [];
  const tomb = t.tombs ? `, ${t.tombs} tombstone${t.tombs > 1 ? "s" : ""} (occupied slots ${num((s.n + t.tombs) / t.m, 2)})` : "";
  parts.push(`<p><strong>${s.n}</strong> keys in ${t.m} slots, α = ${num(a, 2)}${tomb}.</p>`);
  parts.push(
    `<p>Mean probes: hit <strong>${f2(s.hitMean)}</strong>, miss <strong>${f2(s.missMean)}</strong> (${formula}: ${f2(fh)} and ${f2(fm)}); longest hit ${s.hitMax}, longest miss ${s.missMax}.</p>`,
  );
  const k = selectedKey(t, v.sel);
  if (k >= 0) {
    const look = t.find(k);
    const n = look.path.length;
    const present = t.slot[v.sel] >= 0;
    const what = present ? `Key ${k} (home ${t.home(k)})` : `An absent key with home ${v.sel} (key ${k})`;
    const how = look.found ? `is found after ${n} probe${n > 1 ? "s" : ""}` : `is reported absent after ${n} probe${n > 1 ? "s" : ""}`;
    const stop = look.found ? "" : t.slot[look.path[n - 1]] === EMPTY ? ", at an empty slot" : ", at a key closer to its own home";
    parts.push(`<p>${what} ${how}${stop}: slots ${look.path.join(", ")}.</p>`);
  } else {
    parts.push(`<p>Tap a slot to trace a lookup: a key, or an empty slot for a miss that starts there. Delete removes the tapped key, or a random one.</p>`);
  }
  return parts.join("");
}

/** Mean probes against load factor: the formulas, the simulated large table, and the drawn table. */
export function chart(t: Table, sim: SimPoint[] | null, narrow: boolean): string {
  const W = narrow ? 360 : 640;
  const L = { left: 38, right: 12, top: 10, bottom: 36 };
  const ph = narrow ? 200 : 210;
  const H = L.top + ph + L.bottom;
  const pw = W - L.left - L.right;
  const ymax = Math.log(256);
  const x = (a: number) => L.left + a * pw;
  const y = (c: number) => L.top + (1 - Math.log(Math.max(1, Math.min(256, c))) / ymax) * ph;
  const parts: string[] = [];
  for (const g of [1, 2, 5, 10, 20, 50, 100, 200]) {
    parts.push(`<line class="htl-grid-line" x1="${L.left}" x2="${W - L.right}" y1="${y(g).toFixed(1)}" y2="${y(g).toFixed(1)}"/>`);
    parts.push(`<text class="htl-tick" x="${L.left - 5}" y="${(y(g) + 4).toFixed(1)}" text-anchor="end">${g}</text>`);
  }
  for (const a of [0, 0.25, 0.5, 0.75, 1]) {
    parts.push(`<text class="htl-tick" x="${x(a).toFixed(1)}" y="${L.top + ph + 15}" text-anchor="middle">${a}</text>`);
  }
  parts.push(`<text class="htl-axis" x="${L.left + pw / 2}" y="${H - 4}" text-anchor="middle">load factor α</text>`);
  const lin = t.scheme !== "double";
  const curve = (f: (a: number) => number, cls: string) => {
    const pts: string[] = [];
    for (let a = 0; a <= 0.951; a += 0.005) pts.push(`${x(a).toFixed(1)},${y(f(a)).toFixed(1)}`);
    return `<polyline class="${cls}" points="${pts.join(" ")}"/>`;
  };
  parts.push(curve(lin ? knuthHit : uniformHit, "htl-curve htl-c-hit"));
  parts.push(curve(lin ? knuthMiss : uniformMiss, "htl-curve htl-c-miss"));
  if (sim) {
    for (const p of sim) {
      parts.push(`<circle class="htl-sim htl-c-hit" cx="${x(p.alpha).toFixed(1)}" cy="${y(p.hit).toFixed(1)}" r="3"><title>simulated hit ${num(p.hit, 2)} at α = ${p.alpha}</title></circle>`);
      parts.push(`<circle class="htl-sim htl-c-miss" cx="${x(p.alpha).toFixed(1)}" cy="${y(p.miss).toFixed(1)}" r="3"><title>simulated miss ${num(p.miss, 2)} at α = ${p.alpha}</title></circle>`);
    }
  }
  const s = stats(t);
  if (s.n > 0) {
    parts.push(`<circle class="htl-live htl-c-hit" cx="${x(s.alpha).toFixed(1)}" cy="${y(s.hitMean).toFixed(1)}" r="6.5"/>`);
    parts.push(`<circle class="htl-live htl-c-miss" cx="${x(s.alpha).toFixed(1)}" cy="${y(s.missMean).toFixed(1)}" r="6.5"/>`);
  }
  const aria = `Mean probes per successful and unsuccessful search against load factor for ${t.scheme} hashing; the drawn table is at α = ${num(s.alpha, 2)}.`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}">${parts.join("")}</svg>`;
}

export function legend(scheme: Scheme): string {
  const f = scheme === "double" ? "uniform hashing" : "Knuth's formula";
  return (
    `<span class="htl-k htl-k-line htl-c-hit">${f}, hit</span><span class="htl-k htl-k-line htl-c-miss">${f}, miss</span>` +
    `<span class="htl-k htl-k-dot">simulated 4,096-slot table</span><span class="htl-k htl-k-ring">drawn table</span>`
  );
}

export const simCache = new Map<Scheme, SimPoint[]>();
export function simFor(scheme: Scheme): SimPoint[] {
  let s = simCache.get(scheme);
  if (!s) {
    s = simulate(SIM_LG, scheme, SIM_FILLS, 2026, mulberry32);
    simCache.set(scheme, s);
  }
  return s;
}

const segment = (name: string, items: { id: string; label: string }[], value: string, aria: string) =>
  `<div class="htl-seg" role="group" aria-label="${aria}">${items
    .map((it) => `<button type="button" name="${name}" value="${it.id}" aria-pressed="${it.id === value}" disabled>${it.label}</button>`)
    .join("")}</div>`;

export function nLabel(n: number, m: number): string {
  return `${n} (α = ${num(n / m, 2)})`;
}

export function render(props: Record<string, unknown>): string {
  const scheme = (SCHEMES.find((s) => s.id === props.scheme)?.id ?? "linear") as Scheme;
  const mode = (props.mode === "tomb" ? "tomb" : "shift") as DeleteMode;
  const n = Math.max(0, Math.min(MAXN, Number(props.n ?? 20) | 0));
  const seed = Number(props.seed ?? 1) >>> 0;
  const t = filled(LG, scheme, mode, seed, n);
  const v: View = { t, sel: -1 };
  return [
    `<figure class="htl" data-scheme="${scheme}" data-mode="${mode}" data-n="${n}" data-seed="${seed}">`,
    `<div class="htl-controls">`,
    segment("scheme", SCHEMES, scheme, "Collision resolution"),
    `<div class="htl-delete"><span>Delete with</span>${segment("mode", MODES, t.mode, "Deletion")}</div>`,
    `</div>`,
    `<div class="htl-controls">`,
    `<label class="htl-slider"><span>Keys inserted <output name="n-out">${nLabel(n, t.m)}</output></span><input type="range" name="n" min="0" max="${MAXN}" step="1" value="${n}" disabled></label>`,
    `<div class="htl-buttons"><button type="button" name="ins" disabled>Insert a key</button><button type="button" name="del" disabled>Delete a key</button><button type="button" name="churn" disabled>Delete + insert ×16</button></div>`,
    `</div>`,
    `<div class="htl-grid" data-part="grid">${grid(v)}</div>`,
    `<div class="htl-legend"><span class="htl-k htl-k-disp">shade: displacement from home</span><span class="htl-k htl-k-tomb">† tombstone</span><span class="htl-k htl-k-path">numbered: probe order</span></div>`,
    `<div class="htl-readout" data-part="readout" aria-live="polite">${readout(v)}</div>`,
    `<p class="htl-title">Mean probes per search against load factor (log scale)</p>`,
    `<div class="htl-legend" data-part="legend">${legend(scheme)}</div>`,
    `<div class="htl-chart" data-part="chart">${chart(t, simFor(scheme), false)}</div>`,
    `<figcaption>A simulation in the browser. The drawn table has 32 slots and hashes integer keys with MurmurHash3's 32-bit finalizer; the dots average ${SIM_FILLS} random fills of a 4,096-slot table. A probe is one slot inspected, including the slot where a search stops. Miss costs are exact averages over every possible starting slot (and, for double hashing, every odd step), so they are the expected cost of searching for an absent key. Robin Hood always deletes by backward shift and double hashing always by tombstone; the drawn table's point is plotted at its true load, so tombstones raise it above the curve.</figcaption>`,
    `</figure>`,
  ].join("");
}

export { GRID };
