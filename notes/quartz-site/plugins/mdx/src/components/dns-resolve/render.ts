// Markup for the dns-resolve stepper: the zone tree with the queries of the
// current lookup numbered on the servers they reached, the step's explanation,
// the resolver's cached answers with the time each has left, and the running
// query count. The build renders the start of the preset; the client redraws
// the same parts from these functions after each step.

import { esc } from "../../shared/format";
import {
  candidates,
  fmtTtl,
  MODE_LABEL,
  MODES,
  presetKey,
  ROOT_HINT,
  SCENARIOS,
  show,
  simulate,
  ZONES,
  type Entry,
  type Frame,
  type Mode,
  type Run,
} from "./model";

export interface Props {
  preset?: unknown;
}

export const W = 640;
export const W_NARROW = 320;
/** Redraw with the narrow coordinate system below this figure width, in px. */
export const NARROW_PX = 520;
export const DEFAULT_MODE: Mode = "full";

const BOX_H = 54;
const ROW_Y = [12, 90, 168];
const H = ROW_Y[2] + BOX_H + 6;
export const CHIP_R = 9;

export interface Node {
  zone: string;
  cx: number;
  y: number;
  w: number;
}

export function nodes(width: number): Node[] {
  const narrow = width < 500;
  const w = narrow ? 100 : 168;
  const xs = [1, 3, 5].map((k) => (width * k) / 6);
  return [
    { zone: ".", cx: width / 2, y: ROW_Y[0], w },
    ...["com.", "net.", "org."].map((z, i) => ({ zone: z, cx: xs[i], y: ROW_Y[1], w })),
    ...["example.com.", "example.net.", "example.org."].map((z, i) => ({ zone: z, cx: xs[i], y: ROW_Y[2], w })),
  ];
}

const parentZone = (z: string): string | null => (z === "." ? null : z.split(".").length === 2 ? "." : z.slice(z.indexOf(".") + 1));
const serverOf = (z: string): string => ZONES.find((x) => x.origin === z)!.server;
const zoneWord = (z: string): string => (z === "." ? "root" : show(z));

/** The cached delegation (NS with glue) for zone z, if any. */
const delegation = (f: Frame, z: string): Entry | undefined => f.cache.find((e) => e.key === `NS ${z}`);

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** Centre x of the k-th query number (from 0) on node n: left to right from the box's left edge. */
export function chipX(n: Node, k: number): number {
  return n.cx - n.w / 2 + CHIP_R + 3 + k * (2 * CHIP_R + 3);
}

/** The zone tree as SVG, `width` wide. */
export function chart(f: Frame, width: number): string {
  const ns = nodes(width);
  const byZone = new Map(ns.map((n) => [n.zone, n]));
  const current = f.event?.kind === "query" ? f.event.zone : null;
  const parts: string[] = [];
  for (const n of ns) {
    const p = parentZone(n.zone);
    if (!p) continue;
    const a = byZone.get(p)!;
    parts.push(`<line class="dr-edge" x1="${a.cx}" y1="${a.y + BOX_H}" x2="${n.cx}" y2="${n.y}"/>`);
  }
  const labels: string[] = [];
  for (const n of ns) {
    const d = delegation(f, n.zone);
    const state = n.zone === "." ? "root hint" : d ? `cached, ${fmtTtl(d.expires - f.t)}` : "not cached";
    const cls = ["dr-node", d || n.zone === "." ? "dr-known" : "", n.zone === current ? "dr-asked" : ""].filter(Boolean).join(" ");
    const x = n.cx - n.w / 2;
    parts.push(
      `<g class="${cls}"><rect x="${x}" y="${n.y}" width="${n.w}" height="${BOX_H}" rx="5"/>` +
        `<text class="dr-title" x="${n.cx}" y="${n.y + 21}">${esc(zoneWord(n.zone))}</text>` +
        `<text class="dr-sub" x="${n.cx}" y="${n.y + 35}">${serverOf(n.zone)}</text>` +
        `<text class="dr-sub dr-state" x="${n.cx}" y="${n.y + 48}">${esc(state)}</text></g>`,
    );
    labels.push(`${zoneWord(n.zone)} server ${state}`);
  }
  // Query numbers of this lookup, left to right in the order sent, along the
  // top edge of the box they reached.
  const count = new Map<string, number>();
  const r = CHIP_R;
  f.lookupQueries.forEach((z, i) => {
    const n = byZone.get(z)!;
    const k = count.get(z) ?? 0;
    count.set(z, k + 1);
    const cx = chipX(n, k);
    const last = i === f.lookupQueries.length - 1 && f.event?.kind === "query";
    parts.push(
      `<g class="dr-chip${last ? " dr-current" : ""}"><title>Query ${i + 1} of this lookup, to the ${esc(zoneWord(z))} server</title>` +
        `<circle cx="${cx}" cy="${n.y}" r="${r}"/><text x="${cx}" y="${n.y + 3.8}">${i + 1}</text></g>`,
    );
  });
  const q = f.lookupQueries.length;
  const aria =
    `Zone tree. ${labels.join("; ")}.` +
    (f.lookup >= 0 ? ` This lookup has sent ${plural(q, "query", "queries")}${q ? `, to: ${f.lookupQueries.map(zoneWord).join(", ")}` : ""}.` : "");
  return `<svg class="dr-chart" viewBox="0 0 ${width} ${H}" role="img" aria-label="${esc(aria)}">${parts.join("")}</svg>`;
}

/** The line above the explanation: which lookup, when, and which name the stub is trying. */
export function head(run: Run, f: Frame): string {
  if (f.lookup < 0) return `t = 0 s, before the first lookup. The resolver knows only the root hint, ${show(ROOT_HINT.name)}.`;
  const lk = run.scenario.lookups[f.lookup];
  const n = run.scenario.lookups.length;
  const trying = show(f.tryName) !== show(lk.name) ? `, trying ${show(f.tryName)}` : "";
  return `Lookup ${f.lookup + 1} of ${n}, t = ${lk.t} s: ${show(lk.name)}${trying}`;
}

function recordText(type: string, data: string): string {
  return type === "CNAME" ? `CNAME ${show(data)}` : `A ${data}`;
}

/** The explanation of the step that produced frame `index` of the run. */
export function explain(run: Run, index: number): string {
  const f = run.frames[index];
  if (!f.event) return "Each step is one query to a name server or one answer taken from the cache.";
  const e = f.event;
  let s: string;
  if (e.kind === "hit") {
    const left = `${fmtTtl(e.entry.expires - f.t)} left`;
    s =
      e.entry.kind === "neg"
        ? `From the cache: ${show(e.name)} ${e.entry.value === "nxdomain" ? "does not exist" : "has no A record"}, ${left}.`
        : `From the cache: ${show(e.name)} ${recordText(e.entry.kind, e.entry.value)}, ${left}.`;
    if (e.entry.kind === "CNAME") s += ` The resolver continues with ${show(e.entry.value)}.`;
  } else {
    const to = `Query ${f.lookupQueries.length} to ${zoneWord(e.zone)}: ${show(e.name)} A?`;
    const r = e.response;
    if (r.kind === "referral") s = `${to} Referral to ${show(r.child)}: NS ${show(r.ns)}, glue ${r.glue}, TTL ${fmtTtl(r.ttl)}.`;
    else if (r.kind === "answer") {
      const recs = r.records.map((x) => `${recordText(x.type, x.data)}, TTL ${fmtTtl(x.ttl)}`).join("; ");
      const last = r.records[r.records.length - 1];
      s = `${to} Answer ${recs}.`;
      if (last.type === "CNAME") s += ` The resolver continues with ${show(last.data)}.`;
    } else {
      const what = r.kind === "nxdomain" ? "NXDOMAIN" : "NODATA";
      s = `${to} ${what}; negative TTL ${fmtTtl(r.ttl)} from the SOA, ${run.mode === "full" ? "cached" : "not cached"}.`;
    }
  }
  if (f.nextTry) s += " The stub tries the next name on its search list.";
  if (f.result !== undefined) {
    const total = run.frames.slice(0, index + 1).filter((x) => x.lookup === f.lookup && x.event?.kind === "query").length;
    const after = total ? `after ${plural(total, "query", "queries")}` : "with no query";
    const tries = candidates(run.scenario.lookups[f.lookup].name, run.scenario.search, run.scenario.ndots).length;
    const none = tries === 1 ? "the name does not exist" : `none of the ${tries} candidate names exists`;
    s += f.result ? ` Done ${after}: ${show(f.result.name)} is ${f.result.address}.` : ` Lookup failed ${after}: ${none}.`;
  }
  return s;
}

/** Cached answers and negative entries; delegations appear on the tree. */
export function answers(f: Frame): Entry[] {
  return f.cache.filter((e) => e.kind !== "NS");
}

/** The number of answer slots the cache list reserves for a preset: its fullest state in any mode. */
export function slots(key: string): number {
  return Math.max(1, ...MODES.flatMap((m) => simulate(SCENARIOS[key], m).frames.map((f) => answers(f).length)));
}

export function cacheTitle(f: Frame): string {
  return `Cached answers at t = ${f.t} s${answers(f).length ? "" : ": none"}`;
}

export function cacheList(f: Frame, n: number): string {
  const fresh = new Set(f.event?.kind === "query" ? f.event.stored : []);
  // Every entry this lookup has taken from the cache so far, not only this step's.
  const used = new Set(f.lookupHits);
  const items = answers(f).map((e) => {
    const cls = fresh.has(e.key) ? " dr-new" : used.has(e.key) ? " dr-used" : "";
    const what = e.kind === "neg" ? (e.value === "nxdomain" ? "NXDOMAIN" : "NODATA") : recordText(e.kind, e.value);
    return `<li class="dr-entry${cls}"><span class="dr-name">${esc(show(e.name))}</span><span class="dr-val">${esc(what)} · ${fmtTtl(e.expires - f.t)} left</span></li>`;
  });
  while (items.length < n) items.push(`<li class="dr-entry dr-slot" aria-hidden="true"><span class="dr-name">&nbsp;</span><span class="dr-val">&nbsp;</span></li>`);
  return items.join("");
}

export function count(f: Frame): string {
  return `After this step: ${plural(f.queries, "query", "queries")} sent, ${plural(f.nxdomain, "NXDOMAIN answer", "NXDOMAIN answers")}.`;
}

export function totals(key: string): string {
  const n = SCENARIOS[key].lookups.length;
  const runs = MODES.map((m) => simulate(SCENARIOS[key], m));
  const nx = runs.map((r) => (r.nxdomain ? ` (${r.nxdomain} NXDOMAIN)` : ""));
  return `All ${n} lookups: ${runs[0].queries} queries with no cache${nx[0]}, ${runs[1].queries} caching positive answers only${nx[1]}, ${runs[2].queries} caching negative answers too${nx[2]}.`;
}

/** The longest few strings, as invisible copies that reserve the tallest state's height. */
function longestOf(strings: string[], k = 3): string[] {
  return [...new Set(strings)].sort((a, b) => b.length - a.length).slice(0, k);
}

export function ghosts(key: string): { head: string[]; text: string[]; title: string[]; count: string[] } {
  const runs = MODES.map((m) => simulate(SCENARIOS[key], m));
  const frames = runs.flatMap((r) => r.frames);
  return {
    head: longestOf(runs.flatMap((r) => r.frames.map((f) => head(r, f)))),
    text: longestOf(runs.flatMap((r) => r.frames.map((_, i) => explain(r, i)))),
    title: longestOf(frames.map(cacheTitle), 1),
    count: longestOf(frames.map(count), 1),
  };
}

const CAPTION: Record<string, string> = {
  referrals:
    "Six lookups by one recursive resolver, starting with an empty cache. www.example.com is an alias (CNAME) for a name in another zone, and the address it leads to has a 5-minute TTL.",
  negative:
    "Lookups through a stub resolver with the search list corp.example.com, example.com and ndots:1, tried in glibc's order. wwww.example.com and printr are typing errors.",
};

export function caption(key: string): string {
  return `${CAPTION[key]} A simulation: the resolver and seven name servers run in the browser on illustrative zones with reserved example names and documentation addresses. The site's tests check every query, answer and cache entry against the same lookups sent as DNS messages over UDP to servers loaded from the same zone files. Circled numbers are the current lookup's queries, on the server each reached.`;
}

export function legend(): string {
  return (
    `<span class="dr-key"><svg viewBox="0 0 20 20" aria-hidden="true"><g class="dr-chip"><circle cx="10" cy="10" r="8"/></g></svg>query of this lookup</span>` +
    `<span class="dr-key"><svg viewBox="0 0 20 20" aria-hidden="true"><g class="dr-chip dr-current"><circle cx="10" cy="10" r="8"/></g></svg>this step's query</span>` +
    `<span class="dr-key"><svg viewBox="0 0 28 20" aria-hidden="true"><g class="dr-node dr-asked"><rect x="2" y="3" width="24" height="14" rx="3"/></g></svg>server it went to</span>` +
    `<span class="dr-key"><svg viewBox="0 0 28 20" aria-hidden="true"><g class="dr-node dr-known"><rect x="2" y="3" width="24" height="14" rx="3"/></g></svg>server address known to the resolver</span>`
  );
}

export function controls(mode: Mode): string {
  const options = MODES.map((m) => `<option value="${m}"${m === mode ? " selected" : ""}>${esc(MODE_LABEL[m])}</option>`).join("");
  return (
    `<div class="dr-bar">` +
    `<span class="dr-buttons"><button type="button" name="next" class="dr-primary" disabled>Next step</button>` +
    `<button type="button" name="lookup" disabled>Next lookup</button>` +
    `<button type="button" name="back" disabled>Back</button>` +
    `<button type="button" name="reset" disabled>Reset</button></span>` +
    `<label class="dr-mode"><span>Cache</span><select name="mode" disabled>${options}</select></label>` +
    `</div>`
  );
}

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const run = simulate(SCENARIOS[key], DEFAULT_MODE);
  const f = run.frames[0];
  const g = ghosts(key);
  const ghost = (cls: string, s: string) => `<p class="${cls} dr-ghost" aria-hidden="true">${esc(s)}</p>`;
  return `<figure class="dr" data-preset="${key}">
${controls(DEFAULT_MODE)}
<div class="dr-stack"><p class="dr-head" data-part="head">${esc(head(run, f))}</p>${g.head.map((s) => ghost("dr-head", s)).join("")}</div>
<div class="dr-stack"><p class="dr-text" data-part="text" aria-live="polite">${esc(explain(run, 0))}</p>${g.text.map((s) => ghost("dr-text", s)).join("")}</div>
<div class="dr-plot" data-part="plot">${chart(f, W)}</div>
<div class="dr-legend">${legend()}</div>
<div class="dr-stack"><p class="dr-cache-title" data-part="cache-title">${esc(cacheTitle(f))}</p>${g.title.map((s) => ghost("dr-cache-title", s)).join("")}</div>
<ul class="dr-entries" data-part="cache">${cacheList(f, slots(key))}</ul>
<div class="dr-stack"><p class="dr-count" data-part="count">${esc(count(f))}</p>${g.count.map((s) => ghost("dr-count", s)).join("")}</div>
<p class="dr-totals">${esc(totals(key))}</p>
<figcaption>${esc(caption(key))}</figcaption>
</figure>`;
}
