// The server in the page: the rules of http-experiments/tiny_server.py, which
// answers the same requests over TCP. The test compares the two on every
// recorded exchange. On top of it, the reader's side: what was sent, what
// came back and what the client can know.

export interface Fields {
  [name: string]: string;
}
export type Said = [status: number, fields: [string, string][], content: string];

const REASON: Record<number, string> = {
  200: "OK", 201: "Created", 204: "No Content", 304: "Not Modified",
  400: "Bad Request", 404: "Not Found", 405: "Method Not Allowed",
  411: "Length Required", 412: "Precondition Failed", 413: "Content Too Large",
  422: "Unprocessable Content", 501: "Not Implemented", 505: "HTTP Version Not Supported",
  507: "Insufficient Storage",
};
const KNOWN = ["GET", "HEAD", "POST", "PUT", "DELETE", "OPTIONS", "PATCH", "QUERY", "TRACE", "CONNECT"];
const MAX_BODY = 400;
const MAX_PAGES = 4;

export const MENU = "soup 6\nbread 3\n";
export const MINE = "soup 6\nbread 3\ncake 4\n";
/** What Ana writes, one price after the other. */
const ANA = ["soup 7\nbread 3\n", "soup 8\nbread 3\n", "soup 8\nbread 4\n", "soup 9\nbread 4\n"];

const tags = (value: string): string[] => value.split(",").map((t) => t.trim());

/** RFC 9110, section 13.2.2: the status to refuse with, or null to go ahead. */
export function refuse(method: string, headers: Fields, tag: string | null): number | null {
  if ("if-match" in headers) {
    const want = tags(headers["if-match"]);
    if (tag === null || (want.join() !== "*" && !want.includes(tag))) return 412;
  }
  if ("if-none-match" in headers) {
    const have = tags(headers["if-none-match"]).map((t) => t.replace(/^W\//, ""));
    if (tag !== null && (have.join() === "*" || have.includes(tag))) return method === "GET" || method === "HEAD" ? 304 : 412;
  }
  return null;
}

export interface Page {
  text: string;
  tag: string;
  by: string; // who wrote it last
}

export class Cafe {
  version = 0;
  pages = new Map<string, Page>();
  orders: string[] = [];
  keys = new Map<string, [string, Said]>();

  constructor() {
    this.put("/menu", MENU, "");
  }

  put(path: string, text: string, by: string): void {
    const old = this.pages.get(path);
    if (!old || old.text !== text) this.pages.set(path, { text, tag: `"v${++this.version}"`, by });
  }

  find(path: string): [text: string | null, tag: string | null, methods: string] {
    if (path === "/orders") return [this.orders.map((o, i) => `${i + 1}. ${o}\n`).join(""), `"o${this.orders.length}"`, "GET, HEAD, POST, OPTIONS"];
    if (path.startsWith("/orders/")) {
      const n = path.slice(8);
      const order = /^[1-9]\d*$/.test(n) ? this.orders[Number(n) - 1] : undefined;
      return order === undefined ? [null, null, ""] : [order + "\n", `"i${n}"`, "GET, HEAD, OPTIONS"];
    }
    const page = this.pages.get(path);
    return [page?.text ?? null, page?.tag ?? null, "GET, HEAD, PUT, DELETE, OPTIONS"];
  }

  handle(method: string, path: string, headers: Fields, body: string): Said {
    if (!KNOWN.includes(method)) return [501, [], ""];
    const [text, tag, methods] = this.find(path);
    if (text === null && !(method === "PUT" && methods)) return [404, [], ""];
    if (!methods.split(", ").includes(method)) return [405, [["Allow", methods]], ""];
    if (method === "OPTIONS") return [204, [["Allow", methods]], ""];
    if (method === "PUT" && text === null && this.pages.size >= MAX_PAGES) return [507, [], ""];
    const no = refuse(method, headers, tag);
    if (no) return [no, no === 304 ? [["ETag", tag!]] : [], ""];
    if (method === "GET" || method === "HEAD") return [200, [["Content-Type", "text/plain"], ["ETag", tag!]], text!];
    if (method === "PUT") {
      this.put(path, body, "you");
      return [text === null ? 201 : 204, [["ETag", this.pages.get(path)!.tag]], ""];
    }
    if (method === "DELETE") {
      this.pages.delete(path);
      return [204, [], ""];
    }
    const key = headers["idempotency-key"];
    const kept = key === undefined ? undefined : this.keys.get(key);
    if (kept) return kept[0] === body ? kept[1] : [422, [], ""];
    this.orders.push(body.split(/\s+/).filter(Boolean).join(" "));
    const answer: Said = [201, [["Location", `/orders/${this.orders.length}`]], ""];
    if (key !== undefined) this.keys.set(key, [body, answer]);
    return answer;
  }
}

const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);
export const size = (s: string): number => bytes(s).length;

export interface Request {
  method: string;
  path: string;
  headers: Fields;
  body: string;
  last: boolean;
  length: number | null; // what Content-Length said, if it was there
}

/** One request from the front of data; null when more has to come, a status when it can't be one. */
export function parse(input: string): { request: Request; rest: string } | number | null {
  let data = input;
  while (data.startsWith("\r\n")) data = data.slice(2);
  const end = data.indexOf("\r\n\r\n");
  if (end < 0) return null;
  const [line, ...fields] = data.slice(0, end).split("\r\n");
  const parts = line.split(" ");
  if (parts.length !== 3 || parts.includes("") || !parts[2].startsWith("HTTP/")) return 400;
  if (parts[2] !== "HTTP/1.1" && parts[2] !== "HTTP/1.0") return 505;
  const headers: Fields = {};
  for (const f of fields) {
    const colon = f.indexOf(":");
    const name = f.slice(0, Math.max(0, colon)).toLowerCase();
    if (!name || /\s/.test(name)) return 400;
    if (name in headers && (name === "host" || name === "content-length")) return 400;
    const value = f.slice(colon + 1).trim();
    headers[name] = name in headers ? `${headers[name]}, ${value}` : value;
  }
  if (parts[2] === "HTTP/1.1" && !("host" in headers)) return 400;
  if ("transfer-encoding" in headers) return 411;
  const said = headers["content-length"] ?? "0";
  if (!/^\d+$/.test(said)) return 400;
  const length = Number(said);
  if (length > MAX_BODY) return 413;
  const tail = bytes(data.slice(end + 4));
  if (tail.length < length) return null;
  const text = new TextDecoder();
  const body = text.decode(tail.slice(0, length)).replace(/\r\n/g, "\n");
  const last = parts[2] === "HTTP/1.0" || (headers.connection ?? "").toLowerCase().includes("close");
  const path = parts[1].replace(/^https?:\/\/[^/?]+/i, "") || "/"; // a full URL is fine too
  return { request: { method: parts[0], path, headers, body, last, length: "content-length" in headers ? length : null }, rest: text.decode(tail.slice(length)) };
}

export function message([status, fields, content]: Said, method: string, date: string): string {
  const out = [`HTTP/1.1 ${status} ${REASON[status]}`, `Date: ${date}`, ...fields.map(([n, v]) => `${n}: ${v}`)];
  if (status !== 204 && status !== 304) out.push(`Content-Length: ${size(content)}`);
  return out.join("\r\n") + "\r\n\r\n" + (method === "HEAD" ? "" : content);
}

/** One thing the server did with the bytes it was sent. */
export interface Step {
  request: Request | null; // null: it couldn't be read as one
  said: Said;
  text: string;
  before: Page | null; // what it was about, before: a page or the list of orders
  repeated: boolean; // the answer was kept from an earlier request with this key
  raw: string; // what was left to read when it began
}

/** Everything a server does with these bytes on one connection. */
export function converse(cafe: Cafe, sent: string, date: string): { steps: Step[]; waiting: string | null; closed: boolean } {
  const steps: Step[] = [];
  let data = sent;
  for (;;) {
    data = data.replace(/^(\r\n)+/, "");
    if (!data) return { steps, waiting: null, closed: false };
    const raw = data;
    const got = parse(data);
    if (got === null) return { steps, waiting: data, closed: false };
    if (typeof got === "number") {
      const said: Said = [got, [["Connection", "close"]], ""];
      steps.push({ request: null, said, text: message(said, "GET", date), before: null, repeated: false, raw });
      return { steps, waiting: null, closed: true };
    }
    const { method, path, headers, body, last } = got.request;
    const [text, tag] = cafe.find(path);
    const before = text === null ? null : { text, tag: tag!, by: cafe.pages.get(path)?.by ?? "" };
    const repeated = cafe.keys.has(headers["idempotency-key"] ?? "");
    const [status, fields, content] = cafe.handle(method, path, headers, body);
    const said: Said = [status, last ? [...fields, ["Connection", "close"]] : fields, content];
    steps.push({ request: got.request, said, text: message(said, method, date), before, repeated, raw });
    if (last) return { steps, waiting: null, closed: true };
    data = got.rest;
  }
}

// ---------- the reader's side ----------

export type Fate = "ok" | "request lost" | "reply lost";

export interface Exchange {
  line: string; // the request line, for the history
  fate: Fate;
  steps: Step[];
  waiting: string | null;
  changed: boolean; // did the server's side change?
}

/** Something that happened on the server without a request of the reader's. */
export interface Event {
  said: string;
}

export interface State {
  cafe: Cafe;
  draft: string; // what is in the box, with plain line ends
  seen: string; // the menu's tag in the last reply that arrived
  log: Exchange[];
  past: (Exchange | Event)[]; // the log, with Ana's changes in their place
  note: string; // something that happened without a request
}

const HOST = "Host: cafe.example";
const withBody = (line: string, body: string, extra: string[] = []): string => [`${line} HTTP/1.1`, HOST, ...extra, `Content-Length: ${size(body)}`, "", body].join("\n");
const bare = (line: string, extra: string[] = []): string => [`${line} HTTP/1.1`, HOST, ...extra, "", ""].join("\n");

/** Requests ready to send. Those with a tag use the last one the client saw. */
export const DRAFTS = {
  get: () => bare("GET /menu"),
  put: () => withBody("PUT /menu", MINE),
  delete: () => bare("DELETE /menu"),
  post: () => withBody("POST /orders", "one soup\n"),
  keyed: () => withBody("POST /orders", "one soup\n", ['Idempotency-Key: "k1"']),
  ask: (seen: string) => bare("GET /menu", [`If-None-Match: ${seen}`]),
  hidden: () => "PUT /menu HTTP/1.1\n" + HOST + "\nContent-Length: 7\n\nsoup 6\n" + bare("DELETE /menu"),
  guard: (seen: string) => withBody("PUT /menu", MINE, [`If-Match: ${seen}`]),
} as const;
export type Draft = keyof typeof DRAFTS;

/** The box's text as bytes for the wire: header lines end in CRLF, a body stays as typed. */
export function wire(draft: string): string {
  const text = draft.replace(/\r\n/g, "\n");
  const end = text.search(/[^\n]\n\n/);
  if (end < 0) return text.replace(/\n/g, "\r\n");
  const head = text.slice(0, end + 1);
  const rest = bytes(text.slice(end + 3));
  const length = Math.min(rest.length, Number(/^content-length: *(\d+) *$/im.exec(head)?.[1] ?? 0));
  const decode = (b: Uint8Array) => new TextDecoder().decode(b);
  return head.replace(/\n/g, "\r\n") + "\r\n\r\n" + decode(rest.slice(0, length)) + (length < rest.length ? wire(decode(rest.slice(length))) : "");
}

const fingerprint = (c: Cafe): string => JSON.stringify([[...c.pages].map(([k, p]) => [k, p.text, p.tag]), c.orders]);

export const start = (): State => ({ cafe: new Cafe(), draft: DRAFTS.get(), seen: '"v1"', log: [], past: [], note: "" });

export function write(s: State, d: Draft): void {
  s.draft = DRAFTS[d](s.seen);
}

export function send(s: State, fate: Fate, date: string): void {
  const line = s.draft.trimStart().split("\n")[0].replace(/ HTTP\/\S+$/, "");
  const before = fingerprint(s.cafe);
  const { steps, waiting } = fate === "request lost" ? { steps: [], waiting: null } : converse(s.cafe, wire(s.draft), date);
  const exchange = { line, fate, steps, waiting, changed: fingerprint(s.cafe) !== before };
  s.log.push(exchange);
  s.past.push(exchange);
  s.note = "";
  if (fate !== "ok") return;
  for (const { request, said } of steps) {
    const tag = said[1].find(([n]) => n === "ETag")?.[1];
    if (request?.path === "/menu" && tag) s.seen = tag;
  }
}

export function ana(s: State): void {
  const now = s.cafe.pages.get("/menu")?.text;
  const next = ANA[(ANA.indexOf(now ?? "") + 1) % ANA.length];
  s.cafe.put("/menu", next, "Ana");
  s.past.push({ said: `Other client: ${next.trim().replace("\n", ", ")}` });
  s.note = "Another client replaced /menu. This client is not notified.";
}

/** Keeps Content-Length right while the body is edited, unless the reader has made it wrong on purpose. */
export function fixLength(before: string, after: string): string {
  const cut = (t: string) => {
    const i = t.indexOf("\n\n");
    return i < 0 ? null : { head: t.slice(0, i), body: t.slice(i + 2) };
  };
  const [a, b] = [cut(before), cut(after)];
  if (!a || !b || a.head !== b.head || a.body === b.body) return after;
  const line = /^(content-length: *)(\d+)$/im;
  const said = line.exec(a.head);
  if (!said || Number(said[2]) !== size(a.body)) return after;
  return b.head.replace(line, `$1${size(b.body)}`) + "\n\n" + b.body;
}

export const SCENES = {
  get: ["get", "ok"],
  "post, reply lost": ["post", "reply lost"],
  "post twice": ["post", "reply lost", "ok"],
  "post with a key, twice": ["keyed", "reply lost", "ok"],
  "put twice": ["put", "reply lost", "ok"],
  "hidden request": ["hidden", "ok"],
  "delete twice": ["delete", "reply lost", "ok"],
  "ask again": ["get", "ok", "ask", "ok"],
  "ask after Ana": ["get", "ok", "ana", "ask", "ok"],
  "overwrite Ana": ["get", "ok", "ana", "put", "ok"],
  "guarded": ["get", "ok", "ana", "guard", "ok"],
  "guarded, reply lost": ["get", "ok", "guard", "reply lost"],
  "guarded, reply lost, again": ["get", "ok", "guard", "reply lost", "ok"],
} as const;
export type Scene = keyof typeof SCENES;

export function play(scene: Scene, date: string): State {
  const s = start();
  for (const act of SCENES[scene]) {
    if (act === "ana") ana(s);
    else if (act === "ok" || act === "reply lost") send(s, act, date);
    else write(s, act);
  }
  return s;
}
