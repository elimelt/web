// Markup for the conversation with the café's server: the request as raw text
// to edit, the reply as raw text, what the server holds, and one line that
// says why. The build draws a scene; the client draws every state after it.

import { esc } from "#lib/format.ts";
import { DRAFTS, size, type Draft, type Exchange, type Scene, type State, type Step, play } from "./model.ts";

export type Kind = "alone" | "ana";
export const OPENING_DATE = "Mon, 28 Dec 2026 12:00:00 GMT";

const BUTTONS: Record<Kind, [Draft, string][]> = {
  alone: [["get", "GET /menu"], ["put", "PUT /menu"], ["delete", "DELETE /menu"], ["post", "POST /orders"]],
  ana: [["get", "GET"], ["ask", "GET, If-None-Match"], ["put", "PUT"], ["guard", "PUT, If-Match"]],
};

const quote = (t: string) => `<code>${esc(t)}</code>`;

function whyBad(raw: string): string {
  const [head] = raw.split("\r\n\r\n");
  const [line, ...fields] = head.split("\r\n");
  const parts = line.split(" ");
  if (parts.length !== 3 || parts.includes("") || !/^HTTP\//.test(parts[2])) return `${quote(line.slice(0, 40))} is not a request line: a method, a target and a version, one space between them.`;
  const hosts = fields.filter((f) => /^host:/i.test(f)).length;
  if (fields.some((f) => !/^[^\s:]+:/.test(f))) return "Every header line is a name, a colon and a value, with no space before the colon.";
  if (hosts > 1) return "The request has two Host lines, but it has to name one site.";
  if (!hosts) return "HTTP/1.1 requires a Host line, because one address may serve many sites.";
  return "Content-Length has to be one whole number.";
}

/** What a target is called in a sentence. */
const thing = (path: string) => (path === "/menu" ? "the menu" : quote(path));
const cap = (t: string) => t.replace(/^t/, "T");

function whyRefused(step: Step, log: readonly Exchange[]): string {
  const { request, before } = step;
  const h = request!.headers;
  if (!("if-match" in h)) return `If-None-Match ${esc(h["if-none-match"])} allows this only if there is no such page yet, and there is one.`;
  if (!before) return "If-Match requires a certain version of the page. The page does not exist, so nothing was done.";
  if (/W\//.test(h["if-match"])) return "A weak tag (W/) never satisfies If-Match, which requires identical bytes.";
  const own = before.by === "you" && log.some((e) => e.fate === "reply lost" && e.changed);
  return `The request was to apply only if ${thing(request!.path)} was still ${esc(h["if-match"])}. It is ${esc(before.tag)}, so nothing was done.${own ? " The version changed because of your own earlier request." : ""}`;
}

/** Why the server said this, for one exchange. log holds the exchanges before it. */
export function why(e: Exchange, log: readonly Exchange[] = []): string {
  if (e.fate === "request lost") return "The request never arrived. The client sees only that the connection closed.";
  if (e.fate === "reply lost") {
    if (!e.steps.length) return "The server was still reading when the connection closed.";
    const did = e.changed ? "The server carried out the request, and its reply was lost." : "The server changed nothing, and its reply was lost.";
    return `${did} The client sees only that the connection closed.`;
  }
  const out: string[] = [];
  const step = e.steps.at(-1);
  if (step) {
    const { request, said, before } = step;
    const [status] = said;
    const m = request?.method ?? "";
    const path = quote(request?.path ?? "");
    if (e.steps.length > 1) out.push(`${e.steps.length} replies: what follows one request is read as the next.`);
    if (status === 200) {
      const asked = request!.headers["if-none-match"];
      out.push(asked && before ? `The client’s copy was ${esc(asked)}. ${cap(thing(request!.path))} is now ${esc(before.tag)}, so the reply contains all of it.` : m === "HEAD" ? "The same headers as for GET, without the text." : "Reading changes nothing on the server.");
    } else if (status === 304) out.push(`The client’s copy is still current, so its ${size(before?.text ?? "") || "few"} bytes are not sent again.`);
    else if (status === 204 && m === "OPTIONS") out.push("Allow lists the methods that work here.");
    else if (m === "PUT" && (status === 204 || status === 201)) {
      if (request!.length === null) out.push("Without a Content-Length the server takes the text to be empty, and stores that.");
      else if (status === 201) out.push(`There was no page at ${path}, so the request created one.`);
      else if (!e.changed) out.push(`${cap(thing(request!.path))} already had this content. The request changed nothing.`);
      else if ("if-match" in request!.headers) out.push(`${cap(thing(request!.path))} was still the version that If-Match names, so it is now what you sent.`);
      else if (before?.by === "Ana") out.push("This overwrote the other client’s new price, and the reply reports no conflict.");
      else out.push(`${cap(thing(request!.path))} is now what you sent.`);
    } else if (status === 204) out.push(`${path} was deleted.`);
    else if (status === 201 && step.repeated) out.push("The server had already received this key. It repeated its first reply and added nothing.");
    else if (status === 201) {
      const n = Number(said[1][0][1].split("/").at(-1));
      const twin = log.some((x) => x.changed && x.line === e.line && x.steps.at(-1)?.request?.body === request!.body);
      out.push(twin ? `This is order ${n}. The server now holds the same order twice.` : `Order ${n} was added, and Location gives its address.`);
    } else if (status === 400) out.push(whyBad(step.raw));
    else if (status === 404) {
      const mine = m === "DELETE" && log.some((x) => x.changed && x.line === e.line);
      out.push(mine ? `${path} was already gone, and the server is in the state that the request asked for.` : `The server has nothing at ${path}.`);
    } else if (status === 405) out.push(`The server supports ${esc(m)}, but not for ${path}. Allow lists the methods that work there.`);
    else if (status === 411) out.push("This small server takes a body only when Content-Length gives its size.");
    else if (status === 412) out.push(whyRefused(step, log));
    else if (status === 413) out.push("This small server takes bodies of up to 400 bytes.");
    else if (status === 422) out.push("This key was used for a different order.");
    else if (status === 501) out.push(m !== m.toUpperCase() ? "Methods are case-sensitive, so the server doesn’t recognize this one." : "The server doesn’t recognize this method.");
    else if (status === 505) out.push(/HTTP\/([2-9]|\d\d)/.test(step.raw.split("\r\n")[0]) ? "From version 2 on, HTTP is sent in binary frames." : "This small server supports only HTTP/1.1 and HTTP/1.0.");
    else if (status === 507) out.push("This small server holds four pages.");
  }
  if (e.waiting !== null) {
    const [head, ...rest] = e.waiting.split("\r\n\r\n");
    const promised = /content-length: *(\d+)/i.exec(head)?.[1];
    out.push(rest.length && promised ? `The server is still reading. Content-Length gives ${promised} bytes, and ${size(rest.join("\r\n\r\n"))} have arrived.` : "The server is still reading. The blank line that ends the headers hasn’t arrived.");
  }
  return out.join(" ") || "Nothing was sent.";
}

const outcome = (e: Exchange): string => (e.fate !== "ok" ? e.fate : e.steps.length ? e.steps.map((s) => s.said[0]).join(", ") : "no reply yet");

function reply(e: Exchange | undefined): string {
  if (!e) return "";
  if (e.fate !== "ok") return `<span class="ht-none">(connection closed)</span>`;
  if (!e.steps.length) return `<span class="ht-none">(nothing yet)</span>`;
  return e.steps
    .map(({ text }) => {
      const [line, ...rest] = text.replace(/\r\n/g, "\n").split("\n");
      return `<b>${esc(line)}</b>\n${esc(rest.join("\n"))}`;
    })
    .join("\n");
}

function holds(s: State): string {
  const pages = [...s.cafe.pages].map(([path, p]) => `<div class="ht-thing"><span class="ht-path">${esc(path)} <i>${esc(p.tag)}</i></span><pre>${esc(p.text) || " "}</pre></div>`);
  if (!s.cafe.pages.has("/menu")) pages.unshift(`<div class="ht-thing"><span class="ht-path">/menu</span><pre class="ht-none">(no such page)</pre></div>`);
  const orders = s.cafe.orders.slice(-4).map((o, i) => `${Math.max(0, s.cafe.orders.length - 4) + i + 1}. ${o}`);
  return `${pages.join("")}<div class="ht-thing"><span class="ht-path">/orders</span><pre${orders.length ? "" : ' class="ht-none"'}>${orders.length ? esc(orders.join("\n")) : "(none)"}</pre></div>`;
}

export interface Parts {
  reply: string;
  why: string;
  holds: string;
  log: string;
}

export function parts(s: State): Parts {
  const last = s.log.at(-1);
  const said = s.note ? esc(s.note) : last ? why(last, s.log.slice(0, -1)) : "Nothing sent yet.";
  const log = s.past.slice(-4).map((e) => "said" in e ? `<li class="ht-ana">${esc(e.said)}</li>` : `<li>${esc(e.line.slice(0, 32))} <b class="${e.fate === "ok" ? "" : "ht-lost"}">${outcome(e)}</b></li>`);
  return { reply: reply(last), why: said, holds: holds(s), log: log.join("") };
}

export function render(kind: Kind, scene: Scene): string {
  const s = play(scene, OPENING_DATE);
  const p = parts(s);
  const drafts = BUTTONS[kind].map(([d, label]) => `<button type="button" name="draft" value="${d}" disabled>${esc(label)}</button>`).join("");
  return `<div class="ht-drafts" role="group" aria-label="Requests to start from">${drafts}</div>
<div class="ht-talk"><label class="ht-side"><span class="ht-tag">Your request</span><textarea name="request" rows="9" spellcheck="false" autocapitalize="off" autocomplete="off" maxlength="900" disabled>${esc(s.draft)}</textarea></label>
<div class="ht-side"><span class="ht-tag">The reply</span><pre class="ht-reply" data-part="reply" tabindex="0" aria-label="The reply">${p.reply}</pre></div></div>
<div class="ht-acts"><button type="button" name="send" class="ht-send" disabled>Send</button><button type="button" name="lose-request" disabled>Send, lose the request</button><button type="button" name="lose-reply" disabled>Send, lose the reply</button>${kind === "ana" ? '<button type="button" name="ana" disabled>Another client changes a price</button>' : ""}</div>
<p class="ht-why" data-part="why" aria-live="polite">${p.why}</p>
<div class="ht-server"><span class="ht-tag">On the server</span><div class="ht-holds" data-part="holds">${p.holds}</div></div>
<div class="ht-past"><span class="ht-tag">Requests so far</span><ol data-part="log">${p.log}</ol><button type="button" name="over" disabled>Start over</button></div>`;
}

export const draftOf = (d: string): d is Draft => d in DRAFTS;
