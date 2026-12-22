// Markup for the resolv-search-path figure: an editable resolv.conf, the
// name passed to getaddrinfo(), and the queries glibc's resolver sends for
// it. The build renders the kubelet's resolv.conf and an external name, so
// the page shows a finished figure before any script runs; client.ts redraws
// the list from the same functions as the reader edits.

import { esc } from "../../shared/format";
import { KUBELET_CONF, lookup, MAX_NDOTS, ZONE, type Conf, type Lookup, type Rcode } from "./model";

export const DEFAULT_NAME = "api.example.org";
export const SUGGESTIONS = ["web", "web.default", "db.prod", "api.example.org", "api.example.org.", "www.api.example.org", "db.prod.svc.cluster.local"];

const RC: Record<Rcode, string> = { answer: "answer", nodata: "no data", nxdomain: "NXDOMAIN" };

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

export function why(name: string, conf: Conf, l: Lookup): string {
  const n = name.trim();
  if (l.error === "invalid") return n ? `“${n}” is not a valid host name.` : "Type a host name.";
  const nd = `ndots:${conf.ndots}`;
  if (l.trailingDot) return `“${n}” ends with a dot, so it is already absolute: the resolver sends it as written and nothing else.`;
  const d = plural(l.dots, "dot");
  if (l.asIsFirst) return `“${n}” has ${d}, at least ${nd}, so the name as written goes first and the search list follows only if it fails.`;
  if (!conf.search.length) return `“${n}” has ${d}, fewer than ${nd}, but the search list is empty, so only the name as written is tried.`;
  return `“${n}” has ${d}, fewer than ${nd}, so each search domain is tried first and the name as written last.`;
}

export function result(l: Lookup): string {
  if (l.error === "invalid") return "";
  const q = plural(l.queries.length * 2, "query", "queries");
  if (l.found) return `Answered by ${l.found} after ${q}.`;
  const why = l.error === "NODATA" ? "no address records" : "NXDOMAIN";
  return `Failed after ${q} (${why}); getaddrinfo() returns “Name or service not known”.`;
}

/** Escaped, with a line-break opportunity after every dot. */
const breakable = (text: string): string => esc(text).replace(/\./g, ".<wbr>");

function nameHtml(q: Lookup["queries"][number]): string {
  const d = q.domain?.replace(/^\./, "").replace(/\.$/, "");
  if (q.via === "search" && d) {
    const suffix = `.${d}.`;
    return `${breakable(q.name.slice(0, q.name.length - suffix.length))}<span class="rsp-suffix">${breakable(suffix)}</span>`;
  }
  return breakable(q.name);
}

export function queries(l: Lookup): string {
  return l.queries
    .map(
      (q, i) =>
        `<li class="rsp-q${q.a === "answer" || q.aaaa === "answer" ? " rsp-hit" : ""}">` +
        `<span class="rsp-n">${2 * i + 1}–${2 * i + 2}</span>` +
        `<code class="rsp-name">${nameHtml(q)}</code>` +
        `<span class="rsp-rrs"><span class="rsp-rr rsp-${q.a}">A ${RC[q.a]}</span>` +
        `<span class="rsp-rr rsp-${q.aaaa}">AAAA ${RC[q.aaaa]}</span></span>` +
        `</li>`,
    )
    .join("");
}

export function searchInputs(search: string[], disabled: boolean): string {
  const dis = disabled ? " disabled" : "";
  return search
    .map(
      (d, i) =>
        `<span class="rsp-dom"><input type="text" name="search" value="${esc(d)}" size="${Math.max(4, d.length)}" spellcheck="false" autocapitalize="off" aria-label="Search domain ${i + 1}"${dis}>` +
        `<button type="button" name="remove" data-i="${i}" aria-label="Remove search domain ${esc(d)}"${dis}>×</button></span>`,
    )
    .join("");
}

export function render(props: { name?: string; ndots?: string | number } = {}): string {
  const name = typeof props.name === "string" && props.name ? props.name : DEFAULT_NAME;
  const conf: Conf = { ...KUBELET_CONF, ndots: props.ndots !== undefined ? Number(props.ndots) : KUBELET_CONF.ndots };
  const l = lookup(name, conf);
  const names = Object.keys(ZONE).map((z) => `<code>${esc(z)}</code>`);
  const zone = `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return (
    `<figure class="resolv-search-path">` +
    `<form class="rsp-form" onsubmit="return false" autocomplete="off">` +
    `<div class="rsp-conf">` +
    `<div class="rsp-file">/etc/resolv.conf</div>` +
    `<div class="rsp-line"><span class="rsp-key">nameserver</span> 10.96.0.10</div>` +
    `<div class="rsp-line rsp-search"><span class="rsp-key">search</span><span class="rsp-doms" data-part="doms">${searchInputs(conf.search, true)}</span>` +
    `<button type="button" name="add" aria-label="Add a search domain" disabled>+</button></div>` +
    `<label class="rsp-line"><span class="rsp-key">options</span> ndots:<input type="number" name="ndots" min="0" max="${MAX_NDOTS}" value="${conf.ndots}" aria-label="ndots" disabled></label>` +
    `</div>` +
    `<label class="rsp-call"><code>getaddrinfo("</code><input type="text" name="host" value="${esc(name)}" spellcheck="false" autocapitalize="off" aria-label="Host name to resolve" disabled><code>")</code></label>` +
    `<div class="rsp-picks">Try: ${SUGGESTIONS.map((s) => `<button type="button" name="pick" value="${esc(s)}" disabled>${esc(s)}</button>`).join("")}</div>` +
    `</form>` +
    `<p class="rsp-why" data-part="why">${esc(why(name, conf, l))}</p>` +
    `<ol class="rsp-queries" data-part="queries">${queries(l)}</ol>` +
    `<p class="rsp-result" data-part="result" aria-live="polite">${esc(result(l))}</p>` +
    `<figcaption>A model of glibc 2.39's search-list logic as getaddrinfo() runs it, one A and one AAAA query per candidate name, against a DNS server that knows three names (${zone}). ` +
    `Under the kubelet's resolv.conf and under ndots:1 it reproduces, name for name, the queries glibc sent in the recorded run (<code>dns-queries.txt</code>).</figcaption>` +
    `</figure>`
  );
}
