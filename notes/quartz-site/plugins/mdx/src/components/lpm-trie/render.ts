// Markup for the longest-prefix-match figure. The build renders the first
// preset at step 0 with the controls disabled; the client redraws the same
// parts with these functions as the reader types an address or steps.

import { esc } from "../../shared/format";
import {
  binaryTrie,
  bit,
  bits32,
  compressedTrie,
  formatIPv4,
  formatPrefix,
  lookup,
  parseIPv4,
  parseTable,
  plural,
  presetKey,
  PRESETS,
  widestChain,
  type Lookup,
  type PNode,
  type Route,
} from "./model";

export interface Props {
  preset?: unknown;
}

export interface Model {
  table: Route[];
  trie: PNode[];
  bt: ReturnType<typeof binaryTrie>;
  /** The widest chip at each position of any chain of matching prefixes. */
  ghost: string[];
}

export function makeModel(): Model {
  const table = parseTable();
  return { table, trie: compressedTrie(table), bt: binaryTrie(table), ghost: widestChain(table) };
}

export const run = (m: Model, a: number): Lookup => lookup(m.table, m.trie, m.bt, a);

const routeName = (m: Model, r: number) => formatPrefix(m.table[r].net, m.table[r].len);
const nodeName = (n: PNode) => formatPrefix(n.key, n.len);
const range = (from: number, to: number) => (to - from === 1 ? `bit ${from}` : `bits ${from}–${to - 1}`);
/** Grid column of bit i: 32 bit columns with a spacer column after each octet. */
const col = (i: number) => i + Math.floor(i / 8) + 1;

/** The address as 32 bit cells: matched, compared at this step, mismatched, branch bit, best-match bar. */
export function bitsHtml(m: Model, L: Lookup, step: number): string {
  const b = bits32(L.addr);
  const state: string[] = new Array(32).fill("");
  for (let k = 0; k < step; k++) {
    const s = L.steps[k];
    const end = s.mismatch >= 0 ? s.mismatch : s.to;
    for (let i = s.from; i < end; i++) state[i] = k === step - 1 ? "lt-cur" : "lt-ok";
    if (s.mismatch >= 0) state[s.mismatch] = "lt-bad";
  }
  const cur = step > 0 ? L.steps[step - 1] : null;
  if (cur && cur.nextBit >= 0 && !cur.stop) state[cur.nextBit] = "lt-next";
  else if (cur && cur.stop === "no-child") state[cur.nextBit] = "lt-bad";
  const octets = [L.addr >>> 24, (L.addr >>> 16) & 255, (L.addr >>> 8) & 255, L.addr & 255];
  const heads = octets.map((o, j) => `<span class="lt-oct" style="grid-column:${col(8 * j)} / span 8">${o}</span>`).join("");
  const cells = [...b].map((c, i) => `<span class="lt-bit ${state[i]}" style="grid-column:${col(i)}">${c}</span>`).join("");
  const best = cur ? cur.best : -1;
  const len = best >= 0 ? m.table[best].len : 0;
  // The track is always drawn, so the bar's row keeps its height at every step.
  const track = `<span class="lt-track" style="grid-column:1 / -1"></span>`;
  const bar =
    best < 0
      ? `<span class="lt-barlabel" style="grid-column:1 / -1">no match yet</span>`
      : len === 0
        ? `<span class="lt-barlabel" style="grid-column:1 / -1">best so far: /0, the default route</span>`
        : `<span class="lt-bar" style="grid-column:1 / ${col(len - 1) + 1}"></span><span class="lt-barlabel" style="grid-column:1 / -1">best so far: /${len}</span>`;
  const ticks = [0, 8, 16, 24, 31].map((i) => `<span class="lt-tick" style="grid-column:${col(i)}">${i}</span>`).join("");
  return `<div class="lt-grid">${heads}${cells}${ticks}</div><div class="lt-grid lt-bargrid">${track}${bar}</div>`;
}

/** The path-compressed trie as an indented list, with the walk so far marked. */
export function treeHtml(m: Model, L: Lookup, step: number): string {
  const done = L.steps.slice(0, step);
  const visited = new Map(done.map((s, k) => [s.node, k]));
  const final = step === L.steps.length;
  return m.trie
    .map((n, i) => {
      const k = visited.get(i);
      const s = k === undefined ? null : done[k];
      const cls = ["lt-row"];
      if (s) cls.push(k === step - 1 ? "lt-here" : "lt-path");
      if (s && s.mismatch >= 0) cls.push("lt-miss");
      else if (s && n.route >= 0) cls.push(final && n.route === L.route ? "lt-win" : "lt-cand");
      if (n.route < 0) cls.push("lt-branch");
      const edge = n.parent < 0 ? "" : String(bit(n.key, m.trie[n.parent].len));
      const route = n.route >= 0 ? m.table[n.route].label : "no route";
      const title = `${nodeName(n)}: ${n.route >= 0 ? `route to ${route}` : "branch point, no route"}`;
      return `<li class="${cls.join(" ")}" style="--d:${n.depth}" title="${esc(title)}"><span class="lt-edge">${edge}</span><span class="lt-pfx">${esc(nodeName(n))}</span><span class="lt-route">${esc(route)}</span></li>`;
    })
    .join("");
}

export function explain(m: Model, L: Lookup, step: number): string {
  const a = formatIPv4(L.addr);
  if (step === 0) {
    return `A lookup of ${a} starts at the root. Bits are numbered 0 to 31 from the left; each node compares the bits its prefix adds to its parent's.`;
  }
  const s = L.steps[step - 1];
  const n = m.trie[s.node];
  const ab = bits32(L.addr);
  const parts: string[] = [];
  if (s.to === 0) parts.push(`The root, ${nodeName(n)}, compares no bits.`);
  else if (s.mismatch >= 0) {
    parts.push(
      `${nodeName(n)} covers ${range(s.from, s.to)}. Bit ${s.mismatch} differs: the address has ${ab[s.mismatch]}, the node ${bit(n.key, s.mismatch)}.`,
    );
  } else {
    const same = s.to - s.from === 1 ? "bit" : "bits";
    parts.push(`${nodeName(n)} covers ${range(s.from, s.to)}; the address has the same ${same} (${ab.slice(s.from, s.to)}).`);
  }
  if (s.mismatch < 0) {
    if (n.route < 0) parts.push("It is a branch point with no route.");
    else if (n.len === 0) parts.push("It holds the default route, now the best match.");
    else parts.push(`It holds a route to ${m.table[n.route].label}, now the best match.`);
  }
  const best = s.best >= 0 ? `${routeName(m, s.best)} (${m.table[s.best].label})` : "none";
  if (s.stop === "mismatch") parts.push(`No prefix below it can match, so the walk stops. Longest match: ${best}.`);
  else if (s.stop === "leaf" || s.stop === "full") parts.push(`It has no children, so the walk stops. Longest match: ${best}.`);
  else if (s.stop === "no-child") parts.push(`Bit ${s.nextBit} is ${ab[s.nextBit]} and there is no ${ab[s.nextBit]}-child, so the walk stops. Longest match: ${best}.`);
  else parts.push(`Bit ${s.nextBit} is ${ab[s.nextBit]}, so the walk follows the ${ab[s.nextBit]}-branch.`);
  return parts.join(" ");
}

export function resultHtml(m: Model, L: Lookup, step: number): string {
  const n = L.steps.length;
  // Every prefix the whole walk matches is laid out from the start, hidden
  // until the walk reaches it, so the row keeps its height while stepping.
  const reached = new Set(L.steps.slice(0, step).filter((s) => s.mismatch < 0).map((s) => m.trie[s.node].route));
  const chips = L.candidates
    .map((r) => {
      const cls = !reached.has(r) ? " lt-chip-later" : step === n && r === L.route ? " lt-chip-win" : "";
      return `<span class="lt-chip${cls}">${esc(routeName(m, r))}</span>`;
    })
    .join("");
  const tail =
    step === n
      ? `${plural(n, "node")} of the path-compressed trie visited; a binary trie, one node per bit, visits ${L.binaryVisits} for this address.`
      : `${plural(step, "node")} of ${n} visited.`;
  // A hidden copy with the widest chip at every position of the longest chain
  // shares the grid cell, so the row is as tall for every address as for the
  // tallest one and the page below does not move when the address changes.
  const label = `<span class="lt-k">Matching prefixes</span>`;
  const ghost = m.ghost.map((p) => `<span class="lt-chip">${esc(p)}</span>`).join("");
  return `<div class="lt-candbox"><div class="lt-cands lt-ghost" aria-hidden="true">${label}${ghost}</div><div class="lt-cands">${label}${chips || `<span class="lt-none">none</span>`}</div></div><p class="lt-count">${esc(tail)}</p>`;
}

/** Shown in place of the explanation while the address field holds an invalid address. */
export function invalidText(L: Lookup): string {
  return `Not a valid IPv4 address: type four numbers from 0 to 255 separated by dots. The figure still shows the lookup of ${formatIPv4(L.addr)}.`;
}

export function stepText(L: Lookup, step: number): string {
  return `${step} of ${L.steps.length}`;
}

export function caption(): string {
  return "Longest-prefix match in a path-compressed binary trie. The ten prefixes are every route inside 145.128.0.0/10 in a BGP table recorded by RouteViews on 13 May 2014, with each route's origin AS; the default route is added for illustration. Type any IPv4 address or pick an example, then step through the lookup.";
}

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const p = PRESETS.find((x) => x.key === key)!;
  const m = makeModel();
  const L = run(m, parseIPv4(p.addr)!);
  const options =
    PRESETS.map((x) => `<option value="${x.key}"${x.key === key ? " selected" : ""}>${esc(x.label)}</option>`).join("") +
    `<option value="typed" hidden>Typed address</option>`;
  const n = L.steps.length;
  return `<figure class="lt" data-preset="${key}" aria-label="Longest-prefix-match lookup in a path-compressed trie">
<div class="lt-controls">
<label class="lt-in"><span>Address</span><input name="addr" type="text" value="${p.addr}" spellcheck="false" autocomplete="off" inputmode="decimal" aria-label="IPv4 destination address" disabled></label>
<select name="preset" aria-label="Example address" disabled>${options}</select>
</div>
<div class="lt-bits" data-part="bits" aria-hidden="true">${bitsHtml(m, L, 0)}</div>
<ol class="lt-tree" data-part="tree" aria-label="Path-compressed trie of the routing table">${treeHtml(m, L, 0)}</ol>
<div class="lt-step">
<label class="lt-slider"><span>Lookup step <output name="stepout">${stepText(L, 0)}</output></span><input name="step" type="range" min="0" max="${n}" step="1" value="0" aria-valuetext="${esc(`step ${stepText(L, 0)}`)}" disabled></label>
<button type="button" name="next" disabled>Step</button>
</div>
<p class="lt-explain" data-part="explain" aria-live="polite">${esc(explain(m, L, 0))}</p>
<div class="lt-result" data-part="result">${resultHtml(m, L, 0)}</div>
<figcaption>${esc(caption())}</figcaption>
</figure>`;
}
