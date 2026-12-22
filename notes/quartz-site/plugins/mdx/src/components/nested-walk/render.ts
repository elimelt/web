// Markup for the nested page-walk figure. Columns are the guest-physical
// addresses the walk must translate (gCR3, then each guest entry's pointer,
// then the data page); rows are the host levels each translation reads, and
// the bottom row is the guest's own entries. Each cell is one memory
// reference, numbered in the order the hardware makes it. The build renders
// the whole walk with the controls disabled; the client redraws the same parts
// from these functions as the reader steps.

import { esc } from "../../shared/format";
import { PAGE_LABEL, PAGE_SIZES, PRESETS, levelName, nativeRefs, nestedRefs, presetKey, smaller, walk, type Ref, type Settings, type Walk } from "./model";

export interface Props {
  preset?: unknown;
  caption?: unknown;
}

const twoLine = (long: string, short: string) => `<span class="nw-long">${esc(long)}</span><span class="nw-short">${esc(short)}</span>`;

/** The grid of references, with the first `pos` of them lit and the pos-th marked current. */
export function grid(w: Walk, pos: number): string {
  const s = w.settings;
  const order = new Map<string, number>();
  const key = (r: Ref) => `${r.kind}:${r.col}:${r.hostLevel}`;
  w.refs.forEach((r, i) => order.set(key(r), i));
  const saved = new Set(w.saved.map(key));
  const cell = (r: Ref, cls: string) => {
    const k = key(r);
    if (saved.has(k)) return `<div class="nw-cell nw-saved" title="cached, not read">hit</div>`;
    const i = order.get(k);
    if (i === undefined) return `<div class="nw-cell nw-none"></div>`;
    const state = i < pos ? (i === pos - 1 ? " nw-lit nw-now" : " nw-lit") : "";
    return `<div class="nw-cell ${cls}${state}">${i + 1}</div>`;
  };
  const parts: string[] = [];
  const n = s.guestLevels;

  if (s.mode === "shadow") {
    const cols = w.g;
    parts.push(`<div class="nw-corner"></div>`);
    for (let c = 0; c < cols; c++) {
      const level = n - c;
      const leaf = c === cols - 1;
      parts.push(`<div class="nw-ch"><b>L${level}</b>${twoLine(leaf ? `${levelName(level)} leaf` : levelName(level), leaf ? "leaf" : levelName(level))}</div>`);
    }
    parts.push(`<div class="nw-rh">${twoLine("shadow table", "shadow")}</div>`);
    for (let c = 0; c < cols; c++) parts.push(cell({ kind: "shadow", col: c, guestLevel: n - c, hostLevel: 0, label: "" }, "nw-shadow"));
    return wrap(w, cols, parts);
  }

  const cols = w.g + 1;
  const m = s.hostLevels;
  parts.push(`<div class="nw-corner"></div>`);
  for (let c = 0; c < cols; c++) {
    const data = c === w.g;
    const top = c === 0 ? "gCR3" : `gL${n - c + 1}`;
    const long = data ? `data, ${PAGE_LABEL[s.guestPage]}` : `L${n - c} table`;
    const short = data ? "data" : `L${n - c}`;
    parts.push(`<div class="nw-ch${data ? " nw-data" : ""}"><b>${top}</b>${twoLine(long, short)}</div>`);
  }
  for (let j = 0; j < w.h; j++) {
    const hl = m - j;
    const leaf = hl === w.hostLeaf;
    parts.push(`<div class="nw-rh">${twoLine(`host L${hl}${leaf ? " leaf" : ""}`, `hL${hl}`)}</div>`);
    for (let c = 0; c < cols; c++) {
      parts.push(cell({ kind: "host", col: c, guestLevel: 0, hostLevel: hl, label: "" }, "nw-host"));
    }
  }
  parts.push(`<div class="nw-rh">${twoLine("guest entry", "guest")}</div>`);
  for (let c = 0; c < cols; c++) parts.push(cell({ kind: "guest", col: c, guestLevel: 0, hostLevel: 0, label: "" }, "nw-guest"));
  return wrap(w, cols, parts);
}

function wrap(w: Walk, cols: number, parts: string[]): string {
  const label =
    w.settings.mode === "shadow"
      ? `Shadow walk: ${w.refs.length} references, one per shadow table level.`
      : `Nested walk: ${w.refs.length} references in ${w.g + 1} columns, one per guest-physical address translated, and ${w.h} host levels per translation.`;
  return `<div class="nw-grid" style="--nw-cols: ${cols}" role="img" aria-label="${esc(label)}">${parts.join("")}</div>`;
}

export function legend(w: Walk): string {
  if (w.settings.mode === "shadow") return `<span class="nw-key nw-k-shadow">shadow entry read</span>`;
  const keys = [`<span class="nw-key nw-k-host">host (EPT) entry read</span>`, `<span class="nw-key nw-k-guest">guest entry read</span>`];
  if (w.saved.length) keys.push(`<span class="nw-key nw-k-saved">cached, not read</span>`);
  return keys.join("");
}

export function count(w: Walk, pos: number): string {
  return `${pos} of ${w.refs.length} references`;
}

/** What the pos-th reference is, or a summary before and after the walk. */
export function status(w: Walk, pos: number): string {
  const total = w.refs.length;
  if (pos <= 0) return "Before the walk: the TLB has missed on a guest-virtual address.";
  if (pos < total) return `Reference ${pos}: ${w.refs[pos - 1].label}.`;
  if (w.settings.mode === "shadow") {
    return `Walk complete: ${total} references, the same as on bare metal. The cost has moved to page-table updates: the VMM write-protects the guest's page tables and must trap and mirror every write the guest makes to them.`;
  }
  const host = w.refs.filter((r) => r.kind === "host").length;
  return `Walk complete: ${total} references, ${host} of them reads of the host table. The TLB then caches the final guest-virtual to host-physical translation, so a hit skips all of them.`;
}

/** The count set against the closed form and the native walk. */
export function formula(w: Walk): string {
  const s = w.settings;
  const native = nativeRefs(s);
  if (s.mode === "shadow") {
    const leaf = smaller(s.guestPage, s.hostPage);
    const why = s.guestPage === s.hostPage ? "" : `, the smaller of the guest's ${PAGE_LABEL[s.guestPage]} and the host's ${PAGE_LABEL[s.hostPage]} page`;
    return `Shadow walk: ${w.refs.length} references (shadow leaf ${PAGE_LABEL[leaf]}${why}). Nested paging at these settings: ${nestedRefs(s)}.`;
  }
  const { g, h } = w;
  const full = g + (g + 1) * h;
  const base = `g = ${g} guest entries, h = ${h} host entries per translation. With no caching: g + (g + 1) × h = ${g} + ${g + 1} × ${h} = ${full}, which is (g + 1)(h + 1) − 1.`;
  if (s.cached) {
    return `${base} Idealized best case: the ${g} host translations of guest table pages all hit, leaving g + h = ${g} + ${h} = ${g + h}. A native walk reads ${native}.`;
  }
  return `${base} A native walk reads ${native}.`;
}

const opt = (value: string, label: string, selected: boolean) => `<option value="${value}"${selected ? " selected" : ""}>${esc(label)}</option>`;

export function caption(): string {
  return "The memory references one TLB miss costs under hardware-assisted memory virtualization (Intel EPT, AMD NPT), counted from the walk's definition with no paging-structure caches unless the box is ticked. Each column is a guest-physical address the hardware must translate through the host table before it can use it; each cell is one 8-byte entry read, numbered in the order the hardware reads them. The count g + (g + 1)h is from Bhargava, Serebrin, Spadini and Manne, ASPLOS 2008.";
}

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const s: Settings = PRESETS[key];
  const w = walk(s);
  const pos = w.refs.length;
  const shadow = s.mode === "shadow";
  const levelOpts = (sel: number) => opt("4", "4-level", sel === 4) + opt("5", "5-level", sel === 5);
  const pageOpts = (sel: string) => PAGE_SIZES.map((p) => opt(p, `${PAGE_LABEL[p]} pages`, p === sel)).join("");
  const cap = typeof props.caption === "string" && props.caption.trim() ? props.caption : caption();
  return `<figure class="nw${shadow ? " nw-is-shadow" : ""}" data-preset="${key}" data-mode="${s.mode}" aria-label="Two-dimensional page walk">
<div class="nw-mode" role="group" aria-label="Memory virtualization scheme"><button type="button" name="mode-nested" aria-pressed="${!shadow}" disabled>Nested paging (EPT/NPT)</button><button type="button" name="mode-shadow" aria-pressed="${shadow}" disabled>Shadow paging</button></div>
<div class="nw-controls">
<span class="nw-group"><span class="nw-glabel">Guest</span><select name="guest-levels" aria-label="Guest paging levels" disabled>${levelOpts(s.guestLevels)}</select><select name="guest-page" aria-label="Guest page size" disabled>${pageOpts(s.guestPage)}</select></span>
<span class="nw-group"><span class="nw-glabel">Host (EPT)</span><select name="host-levels" aria-label="Host (EPT) paging levels" disabled>${levelOpts(s.hostLevels)}</select><select name="host-page" aria-label="Host page size backing guest memory" disabled>${pageOpts(s.hostPage)}</select></span>
</div>
<label class="nw-cache"><input type="checkbox" name="cached"${s.cached ? " checked" : ""} disabled><span>Host translations of guest table pages cached (idealized best case)</span></label>
<div class="nw-legend" data-part="legend" aria-hidden="true">${legend(w)}</div>
<div class="nw-plot" data-part="grid">${grid(w, pos)}</div>
<div class="nw-steps"><span class="nw-buttons"><button type="button" name="back" disabled>Back</button><button type="button" name="step" disabled>Step</button><button type="button" name="play" disabled>Play</button><button type="button" name="reset" disabled>Reset</button></span><span class="nw-count" data-part="count">${count(w, pos)}</span></div>
<p class="nw-status" data-part="status" aria-live="polite">${esc(status(w, pos))}</p>
<p class="nw-formula" data-part="formula">${esc(formula(w))}</p>
<figcaption>${esc(cap)}</figcaption>
</figure>`;
}
