// Markup for the zone editor: the root, com and example.com zone files as
// editable record tables, a query, and the resolver's path through them. The
// build renders the default zones resolved by the same model the browser
// runs, with every control disabled.

import { esc } from "../../shared/format";
import { TYPES, defaultZones, resolve, type RType, type Resolution, type Step, type Zone } from "./model";

export interface State {
  zones: Zone[];
  qname: string;
  qtype: RType;
}

export const initialState = (): State => ({ zones: defaultZones(), qname: "www.example.com", qtype: "A" });

export const MAX_RECORDS = 10;

const ZONE_TITLE = ["Root zone", ".com zone", "example.com zone"];

const typeOptions = (chosen: RType) => TYPES.map((t) => `<option${t === chosen ? " selected" : ""}>${t}</option>`).join("");

/** Step numbers (1-based) that used each record, keyed "zone:record". */
export function marks(res: Resolution): Map<string, number[]> {
  const out = new Map<string, number[]>();
  res.steps.forEach((s, k) => {
    for (const [z, i] of s.used) {
      const key = `${z}:${i}`;
      const list = out.get(key) ?? [];
      if (!list.includes(k + 1)) list.push(k + 1);
      out.set(key, list);
    }
  });
  return out;
}

export function badge(nums: number[] | undefined): string {
  return nums?.length ? nums.map((k) => `<span class="zer-step">${k}</span>`).join("") : "";
}

export function rowHtml(z: number, i: number, rec: { name: string; type: RType; data: string }, nums: number[] | undefined, live: boolean): string {
  const d = live ? "" : " disabled";
  return [
    `<div class="zer-rec" data-z="${z}" data-i="${i}">`,
    `<span class="zer-marks" data-mark="${z}:${i}">${badge(nums)}</span>`,
    `<input type="text" name="rname" data-z="${z}" data-i="${i}" value="${esc(rec.name)}" aria-label="Owner name" spellcheck="false" autocomplete="off"${d}>`,
    `<select name="rtype" data-z="${z}" data-i="${i}" aria-label="Type"${d}>${typeOptions(rec.type)}</select>`,
    `<input type="text" name="rdata" data-z="${z}" data-i="${i}" value="${esc(rec.data)}" aria-label="Data" spellcheck="false" autocomplete="off"${d}>`,
    `<button type="button" name="del" data-z="${z}" data-i="${i}" aria-label="Delete ${esc(rec.name)} ${rec.type} ${esc(rec.data)}"${d}>×</button>`,
    `</div>`,
  ].join("");
}

export function zoneRows(s: State, z: number, res: Resolution, live: boolean): string {
  const mk = marks(res);
  return s.zones[z].records.map((rec, i) => rowHtml(z, i, rec, mk.get(`${z}:${i}`), live)).join("");
}

/** Which steps asked this zone's server. */
export function askedIn(res: Resolution, z: number): string {
  const ks = res.steps.map((st, k) => (st.zone === z ? k + 1 : 0)).filter(Boolean);
  return ks.length ? `asked in step${ks.length > 1 ? "s" : ""} ${ks.join(", ")}` : "not asked";
}

function zoneHtml(s: State, z: number, res: Resolution, live: boolean): string {
  const zone = s.zones[z];
  const d = live ? "" : " disabled";
  return [
    `<section class="zer-zone" data-zone="${z}">`,
    `<div class="zer-zhead"><span class="zer-ztitle">${ZONE_TITLE[z]}</span><span class="zer-zserver">on ${esc(zone.server.name)} ${zone.server.addr}</span><span class="zer-asked" data-asked="${z}">${askedIn(res, z)}</span></div>`,
    `<div class="zer-recs" data-recs="${z}">${zoneRows(s, z, res, live)}</div>`,
    `<button type="button" name="add" data-z="${z}" class="zer-add"${d}>Add record</button>`,
    `</section>`,
  ].join("");
}

const KIND_TEXT: Record<Step["kind"], string> = {
  timeout: "no reply",
  refused: "refused",
  lame: "lame",
  referral: "referral",
  answer: "answer",
  cname: "CNAME",
  nxdomain: "NXDOMAIN",
  nodata: "NODATA",
  loop: "loop",
};

export function pathHtml(s: State, res: Resolution): string {
  const items = res.steps.map((st, k) => {
    const where = st.zone === null ? st.addr : `${st.addr} (${s.zones[st.zone].origin === "." ? "root" : s.zones[st.zone].origin})`;
    const q = st.depth > 0 ? `<span class="zer-sub">lookup of ${esc(st.qname)} A for a name server: </span>` : `<span class="zer-q">${esc(st.qname)} ${st.qtype}? </span>`;
    return `<li class="zer-hop zer-${st.kind}" style="--depth:${st.depth}"><span class="zer-step">${k + 1}</span><span class="zer-hoptext">${q}<span class="zer-where">→ ${esc(where)}</span> <span class="zer-kind">${KIND_TEXT[st.kind]}</span> <span class="zer-note">${esc(st.note)}</span></span></li>`;
  });
  return items.join("");
}

export function resultHtml(res: Resolution): string {
  const ans = res.answer.map((x) => `${x.name} ${x.type} ${x.data}`).join("; ");
  const rc = `<span class="zer-rc zer-rc-${res.rcode.toLowerCase()}">${res.rcode}</span>`;
  switch (res.rcode) {
    case "NOERROR":
      return `${rc} ${esc(ans)}`;
    case "NODATA":
      return `${rc} NOERROR with no record of the type asked: ${esc(res.reason)}.${ans ? ` Chain: ${esc(ans)}.` : ""}`;
    case "NXDOMAIN":
      return `${rc} ${esc(res.reason)}.${ans ? ` Chain: ${esc(ans)}.` : ""}`;
    case "SERVFAIL":
      return `${rc} ${esc(res.reason)}.`;
  }
}

export const run = (s: State) => resolve(s.zones, s.qname, s.qtype);

const CAPTION =
  "A simulation: three authoritative servers answer from the zone files above, and an iterative resolver without a cache starts at the root. Each record's numbers are the steps that used it. Edit any record, add or delete one, or change the query; deleting the glue for ns1.example.com in .com, pointing the delegation at a.gtld-servers.net, or adding two CNAMEs that point at each other each produce a different failure.";

export function render(): string {
  const s = initialState();
  const res = run(s);
  return [
    `<figure class="zone-edit-resolve">`,
    `<div class="zer-query"><label>Query <input type="text" name="qname" value="${esc(s.qname)}" aria-label="Query name" spellcheck="false" autocomplete="off" disabled></label><select name="qtype" aria-label="Query type" disabled>${typeOptions(s.qtype)}</select></div>`,
    `<p class="zer-result" data-part="result" aria-live="polite">${resultHtml(res)}</p>`,
    `<ol class="zer-path" data-part="path">${pathHtml(s, res)}</ol>`,
    `<div class="zer-zones">${s.zones.map((_, z) => zoneHtml(s, z, res, false)).join("")}</div>`,
    `<figcaption>${CAPTION}</figcaption>`,
    `</figure>`,
  ].join("");
}
