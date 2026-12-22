// Markup for the cache-tier figure: four tiers stacked in the order a request
// meets them, each with what the header lets it do and what it did with a day
// of requests. The build renders the opening header's results, computed by
// the same simulation the browser runs; the client recomputes on each edit.

import { esc } from "../../shared/format";
import { PRESETS, RTT, SPEC, parse, policy, simulate, trace, type Kind, type Policy, type Req, type Result, type TierCount } from "./model";

let cached: Req[] | null = null;
export const requests = (): Req[] => (cached ??= trace());

const n = (x: number) => x.toLocaleString("en-US");

function duration(s: number): string {
  if (s % 86400 === 0) return `${s / 86400} day${s === 86400 ? "" : "s"}`;
  if (s % 3600 === 0) return `${s / 3600} h`;
  if (s >= 60 && s % 60 === 0) return `${s / 60} min`;
  return `${s} s`;
}

function rule(p: Policy): string {
  if (!p.stores) return `does not store the response (<code>${p.why}</code>)`;
  if (p.why === "no-cache") return "stores it, but revalidates before every use (<code>no-cache</code>)";
  if (p.why === "no lifetime" || p.lifetime === 0) return `stores it, stale at once (${p.why === "no lifetime" ? "no lifetime given" : `<code>${p.why}=0</code>`})`;
  return `serves it for ${duration(p.lifetime)} of age (<code>${p.why}</code>)`;
}

function bar(c: TierCount, total: number): string {
  const seg = (v: number, cls: string, label: string) =>
    v ? `<span class="cct-seg cct-${cls}" style="width:${((100 * v) / total).toFixed(2)}%" title="${label} ${n(v)}"></span>` : "";
  return `<div class="cct-bar" aria-hidden="true">${seg(c.hits, "hit", "fresh hits")}${seg(c.revalidated, "reval", "revalidated")}${seg(c.misses, "miss", "misses")}</div>`;
}

const counts = (c: TierCount) =>
  `<span class="cct-k cct-khit">${n(c.hits)} fresh hits</span><span class="cct-k cct-kreval">${n(c.revalidated)} revalidated</span><span class="cct-k cct-kmiss">${n(c.misses)} misses</span>`;

export interface View {
  header: string;
  https: boolean;
}

function tier(kind: Kind, title: string, sub: string, p: Policy | null, c: TierCount | null, total: number, extra = ""): string {
  const seen = c ? c.hits + c.revalidated + c.misses : 0;
  return [
    `<div class="cct-tier${c ? "" : " cct-skip"}" data-tier="${kind}">`,
    `<div class="cct-name"><span class="cct-title">${title}</span><span class="cct-sub">${sub}</span>${extra}</div>`,
    `<div class="cct-rule">${p ? rule(p) : "passes HTTPS through as a tunnel and caches nothing"}</div>`,
    c ? `${bar(c, total)}<div class="cct-counts">${counts(c)}<span class="cct-k">of ${n(seen)} requests</span></div>` : "",
    `</div>`,
  ].join("");
}

const forward = (k: number) => `<div class="cct-down" aria-hidden="true">↓ ${n(k)} forwarded</div>`;

export function tiers(v: View, res: Result = simulate(v.header, requests(), { https: v.https, proxies: SPEC.proxies, rtt: RTT })): string {
  const d = parse(v.header);
  const total = res.requests;
  const fwd = (c: TierCount) => c.revalidated + c.misses;
  const parts = [
    tier("browser", "Browser caches", `one per client, ${SPEC.clients} clients`, policy(d, "browser"), res.browser, total),
    forward(fwd(res.browser)),
    tier(
      "proxy",
      "Proxy caches",
      `shared, ${SPEC.proxies} proxies, ${RTT.proxy} ms away (assumed)`,
      v.https ? null : policy(d, "proxy"),
      v.https ? null : res.proxy,
      total,
      `<label class="cct-https"><input type="checkbox" name="https"${v.https ? " checked" : ""} disabled> HTTPS</label>`,
    ),
    v.https ? "" : forward(fwd(res.proxy)),
    tier("edge", "CDN edge", `shared, ${RTT.edge} ms away`, policy(d, "edge"), res.edge, total),
    forward(fwd(res.edge)),
  ];
  return parts.join("");
}

export function originStats(res: Result): string {
  const o = res.origin;
  const load = o.full + o.notModified;
  return `<span class="cct-ostat"><b>${n(o.full)}</b> full responses (200) and <b>${n(o.notModified)}</b> <code>304 Not Modified</code>: ${((100 * load) / res.requests).toFixed(1)}% of ${n(res.requests)} requests reach the origin.</span><span class="cct-ostat">Mean time to first byte <b>${res.ttfb.toFixed(1)} ms</b>.</span>`;
}

export function ignoredNote(header: string): string {
  const ig = parse(header).ignored;
  return ig.length ? `Not used here: ${ig.map((x) => `<code>${esc(x)}</code>`).join(", ")}.` : "";
}

const CAPTION = `A simulation of RFC 9111 caching on one generated day of ${SPEC.requests.toLocaleString("en-US")} requests: ${SPEC.clients} clients behind ${SPEC.proxies} proxies, one edge, ${SPEC.objects} objects whose popularity follows a Zipf law, arrivals uniform over the day. Objects never change, so every revalidation ends in 304. A response's age counts from when the origin generated it, including time spent in caches upstream. Time to first byte assumes open connections: 0 ms from the browser cache, one round trip to the tier that answers, and ${RTT.edge} + ${RTT.origin} ms through the edge to the origin.`;

export interface Props {
  header?: unknown;
}

export function render(props: Props = {}): string {
  const header = typeof props.header === "string" ? props.header : PRESETS[0];
  const v: View = { header, https: false };
  const res = simulate(v.header, requests(), { https: false, proxies: SPEC.proxies, rtt: RTT });
  const chips = PRESETS.map((p) => `<button type="button" name="preset" value="${esc(p)}" aria-pressed="${p === header}" disabled>${esc(p)}</button>`).join("");
  return [
    `<figure class="cache-control-tiers">`,
    `<div class="cct-stack" data-part="tiers">${tiers(v, res)}</div>`,
    `<div class="cct-tier cct-origin">`,
    `<div class="cct-name"><span class="cct-title">Origin</span><span class="cct-sub">${RTT.origin} ms from the edge</span></div>`,
    `<label class="cct-field"><span>Each response carries <code>Cache-Control:</code></span><input type="text" name="header" value="${esc(header)}" spellcheck="false" autocomplete="off" disabled></label>`,
    `<div class="cct-presets">${chips}</div>`,
    `<div class="cct-ignored" data-part="ignored">${ignoredNote(header)}</div>`,
    `<div class="cct-origin-stats" data-part="origin" aria-live="polite">${originStats(res)}</div>`,
    `</div>`,
    `<figcaption>${esc(CAPTION)}</figcaption>`,
    `</figure>`,
  ].join("");
}
