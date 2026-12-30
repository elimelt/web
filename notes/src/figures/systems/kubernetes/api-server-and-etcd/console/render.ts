// Markup for the console: the log of writes, the last requests with their
// answers, and a line to send the next one from.

import { count, esc } from "#lib/format.ts";
import type { Answer, Data, Write } from "./model.ts";
import { Session, show, type Exchange, type Kind } from "./session.ts";

const STATUS: Record<number, string> = { 200: "OK", 201: "Created", 404: "Not Found", 409: "Conflict", 410: "Gone" };
const WHO = { you: "you", mira: "Mira", plane: "control plane,", elsewhere: "elsewhere," };
/** Requests kept in view; a phone shows two. */
const KEEP = 3;

type Held = "all" | "part" | "none";
const HELD: Record<Held, string> = { all: "kept", part: "partly", none: "cut" };

interface Row {
  first: number;
  last: number;
  who: Write["who"];
  change: string;
  etcd: Held;
  cache: Held | null;
}

const held = (first: number, last: number, from: number): Held => (from <= first ? "all" : from > last ? "none" : "part");

function change(w: Write, lost: string[]): string {
  if (w.type === "DELETED") return `${esc(w.name)}: deleted`;
  if (w.type === "ADDED") return `${esc(w.name)}: created`;
  const keys = [...new Set([...Object.keys(w.data), ...Object.keys(w.before ?? {})])].filter((k) => w.data[k] !== w.before?.[k]);
  const parts = keys.map((k) => {
    const text = k in w.data ? `${esc(k)}=${esc(w.data[k])}` : `no ${esc(k)}`;
    return lost.includes(k) ? `<em>${text}</em>` : text;
  });
  return `${esc(w.name)}: ${parts.join(" ")}`;
}

/** One row for each write to the reader's namespace, one for each run of others. */
export function rows(s: Session): Row[] {
  const { log, compacted, history } = s.cluster;
  const out: Row[] = [];
  for (let i = 0; i < log.length; ) {
    let j = i;
    if (!log[i].name) while (j + 1 < log.length && !log[j + 1].name && log[j + 1].who === log[i].who) j++;
    const [first, last] = [log[i].rev, log[j].rev];
    const n = last - first + 1;
    const { who } = log[i];
    const text = who === "plane" ? n === 1 ? "one write" : `${count(n)} writes` : who === "elsewhere" ? `${n === 1 ? "one ConfigMap" : `${count(n)} ConfigMaps`}` : change(log[i], s.losses.get(first) ?? []);
    out.push({ first, last, who, change: text, etcd: held(first, last, compacted), cache: who === "plane" ? null : held(first, last, history.oldest) });
    i = j + 1;
  }
  // The control plane's compaction and heartbeat writes can surround a flood; join what is left in pieces.
  return out.reduce<Row[]>((all, r) => {
    const p = all.at(-1);
    const q = all.at(-2);
    if (p && q && r.who === "elsewhere" && p.who === "plane" && q.who === "elsewhere") {
      all.splice(-1);
      Object.assign(q, { last: r.last, change: `${count(others(s, q.first, r.last))} ConfigMaps`, etcd: held(q.first, r.last, compacted), cache: held(q.first, r.last, history.oldest) });
      return all;
    }
    all.push(r);
    return all;
  }, []);
}

const others = (s: Session, first: number, last: number): number => s.cluster.log.filter((w) => w.who === "elsewhere" && w.rev >= first && w.rev <= last).length;

const cell = (h: Held | null): string => (h ? `<td class="rv-held rv-${h}"><i></i><span>${HELD[h]}</span></td>` : '<td class="rv-held"><span class="rv-na">not in it</span></td>');

export function logHtml(kind: Kind, s: Session): string {
  const cut = kind === "cut";
  const body = rows(s).map((r) => {
    const rev = r.first === r.last ? String(r.first) : `${r.first}–${r.last}`;
    const from = cut && (r.who === "you" || r.who === "mira") ? `<button type="button" name="from" value="${r.first}" aria-label="Watch from ${r.first}" disabled>${rev}</button>` : rev;
    const end = cut ? cell(r.etcd) + cell(r.cache) : "";
    return `<tr class="rv-by-${r.who}"><td class="rv-rev">${from}</td><td class="rv-change"><b>${WHO[r.who]}</b> ${r.change}</td>${end}</tr>`;
  });
  return `<table><thead><tr><th scope="col">revision</th><th scope="col">write</th>${cut ? '<th scope="col">etcd</th><th scope="col">cache</th>' : ""}</tr></thead><tbody>${body.join("")}</tbody></table>`;
}

const fields = (d: Data): string => `<span class="rv-data">${esc(show(d))}</span>`;

function answerHtml(a: Answer, watching: boolean): string {
  const bad = a.code >= 400;
  const rv = a.rv !== undefined && !bad ? ` <span class="rv-dim">resourceVersion</span> ${a.rv}` : "";
  const lines = [`<p class="rv-status"><b class="${bad ? "rv-bad" : "rv-ok"}">${a.code} ${STATUS[a.code]}</b>${watching ? "" : rv}</p>`];
  if (a.errorEvent) lines.push(`<p class="rv-event"><b class="rv-bad">ERROR</b> <span class="rv-dim">code</span> ${a.errorEvent} <span class="rv-dim">reason</span> ${a.reason}<br>${esc(a.message!)}</p>`);
  else if (a.message) lines.push(`<p class="rv-event">${esc(a.message)}</p>`);
  for (const e of a.events ?? []) lines.push(`<p class="rv-event"><b>${e.type}</b> ${esc(e.name)} <span class="rv-dim">at</span> ${e.rev} ${fields(e.data)}</p>`);
  if (a.items) for (const o of a.items) lines.push(`<p class="rv-event">${esc(o.name)} <span class="rv-dim">at</span> ${o.rev} ${fields(o.data)}</p>`);
  else if (a.object && !bad) lines.push(`<p class="rv-event">${esc(a.object.name)} ${fields(a.object.data)}</p>`);
  return lines.join("");
}

function exchangeHtml(x: Exchange, kind: Kind): string {
  const via = x.via && kind === "cut" ? ` <span class="rv-via">${x.via === "cache" ? "server with a cache" : "server without a cache"}</span>` : "";
  const fixed = x.fixes.length ? `<p class="rv-note">${esc(x.fixes.join(", "))}.</p>` : "";
  const head = x.who === "time" ? `<p class="rv-time">${esc(x.head)}</p>` : `<p class="rv-head"><b class="rv-who-${x.who}">${WHO[x.who]}</b> <span>${esc(x.head)}</span>${via}</p>`;
  const body = x.body ? `<p class="rv-body">${esc(x.body)}</p>` : "";
  const answer = x.answer ? answerHtml(x.answer, x.head.includes("watch=1")) : "";
  const note = x.note ? `<p class="rv-note${x.loss ? " rv-loss" : ""}">${esc(x.note)}</p>` : "";
  return `<li>${fixed}${head}${body}${answer}${note}</li>`;
}

export const pastHtml = (kind: Kind, s: Session): string => s.past.slice(-KEEP).map((x) => exchangeHtml(x, kind)).join("");

/** Two of the console's words mean nothing to someone who hasn't typed them yet. */
const label = (p: string): string => p.replace(/^flood (\d+)$/, "$1 writes elsewhere").replace(/^wait (\d+)$/, "wait $1 seconds").replace(/^mira /, "Mira: ");

export const picksHtml = (picks: string[]): string => picks.map((p) => `<button type="button" name="pick" value="${esc(p)}" disabled>${esc(label(p))}</button>`).join("");

export function footHtml(kind: Kind, s: Session): string {
  const { history, compacted, now } = s.cluster;
  if (kind === "cut") return `${Math.round(now)} s after the first write. etcd keeps ${compacted} and later. The cache holds ${count(history.events.length)} ConfigMap event${history.events.length === 1 ? "" : "s"} and has room for ${history.capacity}.`;
  const c = s.copies.get("demo");
  return c ? `<b>Your copy of demo:</b> ${esc(show(c.data))}, read at ${c.rev}` : "";
}

export function render(kind: Kind, s: Session = new Session(kind)): string {
  const servers = [
    ["etcd", "without a cache"],
    ["cache", "with a watch cache"],
  ].map(([value, label]) => `<label><input type="radio" name="server" value="${value}"${s.server === value ? " checked" : ""} disabled> ${label}</label>`);
  const choose = kind === "cut" ? `<fieldset class="rv-servers"><legend>Ask the API server</legend>${servers.join("")}</fieldset>` : "";
  return `<div class="rv-log"><div class="rv-scroll" data-part="log" tabindex="0" role="region" aria-label="The log of writes">${logHtml(kind, s)}</div><p class="rv-foot" data-part="foot">${footHtml(kind, s)}</p></div>
<div class="rv-talk"><ol class="rv-past" data-part="past" aria-live="polite">${pastHtml(kind, s)}</ol>
${choose}<form class="rv-form" data-part="form"><input type="text" name="line" aria-label="A request to send" placeholder="type a request" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="send" maxlength="80" disabled><button type="submit" name="send" disabled>Send</button></form>
<p class="rv-say" data-part="say" role="status"></p>
<div class="rv-picks" data-part="picks" role="group" aria-label="Requests to send">${picksHtml(s.picks(kind))}</div></div>`;
}
