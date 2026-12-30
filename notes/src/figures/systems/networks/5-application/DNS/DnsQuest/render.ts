// Markup for the lookup game: the question, the last reply as it came, and
// the cache, whose rows are also the servers to ask.

import { JOBS, answers, ask, finish, fresh, meaning, next, span, start, wait, zones, type Rec, type Sent, type State } from "./model.ts";

/** The page opens after the first query. */
export const opening = (): State => ask(fresh(), ".");

/** The state a phrase in the text names: "ask" and then the zones pressed, or
 *  "solved" and then jobs to look up, or +seconds to wait. */
export function named(state: string): State {
  const [verb, ...words] = state.split(" ");
  if (verb === "ask") return words.reduce(ask, opening());
  return words.reduce((s, w) => (w[0] === "+" ? wait(s, Number(w)) : finish(start(s, w))), finish(opening()));
}

export const bare = (n: string): string => (n === "." ? "root" : n.replace(/\.$/, ""));
const b = (n: string) => `<b>${bare(n)}</b>`;

export function questionHtml(s: State): string {
  const name = s.questions.at(-1) ?? s.job;
  let why = "";
  if (s.questions.length > 1) why = `To ask about ${bare(s.questions[0])}, you need this first.`;
  else if (s.questions.length && s.sent.length && s.sent.at(-1)!.name !== name && meaning(s.sent.at(-1)!.reply) !== "alias") why = `Back to this. You now know where ${bare(s.sent.at(-1)!.name)} is.`;
  else if (s.questions.length && name !== s.job) why = `${bare(s.job)} is another name for it.`;
  return `Where is <span class="dq-name">${bare(name)}</span>?${why ? `<small class="dq-why">${why}</small>` : ""}`;
}

function sentence(q: Sent): string {
  const { reply: r } = q;
  const ns = r.authority.find((x) => x[2] === "NS");
  switch (meaning(r)) {
    case "answer": {
      const a = r.answer.at(-1)!;
      return `${b(a[0])} is at ${b(a[3])}.`;
    }
    case "alias":
      return `${b(q.name)} is another name for ${b(r.answer.at(-1)![3])}.`;
    case "referral":
      // Glue for the very name that was asked about.
      if (ns![3] === q.name) return `That machine runs ${b(ns![0])} itself, so I keep a copy of its address: ${b(r.additional[0][3])}.`;
      return `I don’t have that. Ask ${b(ns![3])}, which runs ${b(ns![0])}, at ${b(r.additional[0][3])}.`;
    case "no-address":
      return `I don’t have that. Ask ${b(ns![3])}, which runs ${b(ns![0])}.`;
    case "no-name":
      return `There is no ${b(q.name)}.`;
    case "no-data":
      return `${b(q.name)} exists, but it has no address.`;
    default:
      return `Refused. I hold no zone with ${b(q.name)} in it.`;
  }
}

const SECTIONS = ["answer", "authority", "additional"] as const;

function recordsHtml(q: Sent): string {
  const row = ([name, ttl, type, data]: Rec) => {
    // Of an SOA record only what this note uses.
    const text = type === "SOA" ? `${data.split(" ")[0]} … ${data.split(" ").at(-1)}` : data;
    return `<tr>${[name, ttl, type, text].map((x) => `<td class="dq-cell">${x}</td>`).join("")}</tr>`;
  };
  const rows = SECTIONS.flatMap((s) => q.reply[s].map(row)).join("");
  return rows ? `<table class="dq-records"><tbody>${rows}</tbody></table>` : `<p class="dq-records dq-none">status ${q.reply.rcode}, no records</p>`;
}

export function replyHtml(s: State, note = ""): string {
  const q = s.sent.at(-1);
  if (!q) return note || `<p class="dq-said">${s.questions.length ? "Nothing sent yet." : "Nothing had to be sent."}</p>`;
  return `<p class="dq-from">You asked ${q.server}, ${q.zone === "." ? "a root server" : `which runs ${bare(q.zone)}`}, about ${bare(q.name)}</p>
<p class="dq-said">“${sentence(q)}”</p>${recordsHtml(q)}${q.news || meaning(q.reply) === "refused" ? "" : `<p class="dq-stale">You knew that already.</p>`}`;
}

const left = (s: State, until: number) => (until === Infinity ? "built in" : span(until - s.now));

export function cacheHtml(s: State, live: boolean): string {
  const asking = s.questions.length > 0;
  const zs = zones(s).map((z) => {
    const wanted = s.questions.includes(z.server);
    const what = z.address ?? (wanted ? "being looked up" : "address unknown");
    const act = !asking || wanted ? "" : z.address ? "ask" : "find it";
    return `<li class="dq-item"><button type="button" class="dq-ask" name="zone" value="${z.zone}"${!live || !act ? " disabled" : ""}><span class="dq-row"><b class="dq-key">${bare(z.zone)}</b><span class="dq-what">${what}</span><span class="dq-left">${left(s, z.until)}</span><span class="dq-act">${act}</span></span></button></li>`;
  });
  const as = answers(s).map((k) => {
    const what = k.type === "A" ? k.data : k.type === "CNAME" ? `see ${bare(k.data)}` : "no address";
    return `<li class="dq-item dq-fact"><span class="dq-row"><b class="dq-key">${bare(k.name)}</b><span class="dq-what">${what}</span><span class="dq-left">${left(s, k.until)}</span><span class="dq-act"></span></span></li>`;
  });
  return `<ul class="dq-list">${zs.join("")}</ul>${as.length ? `<ul class="dq-list">${as.join("")}</ul>` : ""}`;
}

const queries = (n: number) => `${n} ${n === 1 ? "query" : "queries"}`;

export function scoreHtml(s: State): string {
  const n = s.sent.length;
  const path = n ? ` <span class="dq-path">${s.sent.map((q) => bare(q.zone)).join(" › ")}</span>` : "";
  if (s.questions.length) return `${queries(n)} so far.${path}`;
  const found = s.result ? `<b class="dq-found">${s.result}</b>` : `<b class="dq-found">No address</b>`;
  const verdict = n === 0 ? "from your cache, without a query." : n === s.best ? `after ${queries(n)}. No route takes fewer.` : `after ${queries(n)}. ${s.best} would have done.`;
  return `${found} ${verdict}${path}`;
}

export function render(): string {
  const s = opening();
  const names = JOBS.map((j) => `<button type="button" class="dq-button" name="job" value="${j}" disabled>${bare(j)}</button>`).join("");
  return `<div class="dq-top"><p class="dq-question" data-part="question">${questionHtml(s)}</p><button type="button" class="dq-button" name="step" data-part="step" disabled>Show the next step</button></div>
<div class="dq-columns">
<div class="dq-reply"><div data-part="reply" aria-live="polite">${replyHtml(s)}</div></div>
<div class="dq-cache"><p class="dq-head"><span data-part="head">What you know. Whom do you ask?</span><span class="dq-good">good for</span></p><div data-part="cache">${cacheHtml(s, false)}</div></div>
</div>
<p class="dq-score"><span data-part="score" aria-live="polite">${scoreHtml(s)}</span></p>
<div class="dq-more" data-part="more" hidden><p class="dq-line"><span class="dq-label">Now find</span> ${names}</p>
<p class="dq-line"><span class="dq-label">or first wait</span> <button type="button" class="dq-button" name="wait" value="600" disabled>10 minutes</button><button type="button" class="dq-button" name="wait" value="7200" disabled>2 hours</button><button type="button" class="dq-button" name="wait" value="172800" disabled>2 days</button></p></div>
<p class="dq-note">Replies recorded from NSD, a name server, on a small DNS built for this note. Real zones have several servers; these have one.</p>`;
}

export { next };
