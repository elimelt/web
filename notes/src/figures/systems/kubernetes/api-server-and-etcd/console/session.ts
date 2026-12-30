// The reader's side of the console: the copies they hold, the requests they
// send, and what the page adds to an answer that the server doesn't say.

import { recorded, type Answer, type Data, type Living, type Server } from "./model.ts";
import { parse, type Request } from "./parse.ts";

export interface Exchange {
  who: "you" | "mira" | "time";
  /** The request as it goes over the wire, and its body. */
  head: string;
  body?: string;
  via?: Server;
  answer?: Answer;
  /** What the page adds. `loss` marks a change of client B's that a save undid. */
  note?: string;
  loss?: boolean;
  fixes: string[];
}

export type Kind = "save" | "cut";

const LEVELS = ["warn", "error", "info", "debug"];
/** Seconds that pass with every request. */
const STEP = 1.2;

export const show = (d: Data): string => Object.entries(d).map(([k, v]) => `${k}=${v}`).join(" ") || "empty";
const plural = (n: number, one: string): string => `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;

export class Session {
  cluster: Living = recorded();
  server: Server;
  copies = new Map<string, { rev: number; data: Data }>();
  past: Exchange[] = [];
  /** Fields of client B's that a save put back, by the revision that did it. */
  losses = new Map<number, string[]>();
  /** The last list or watch, which can be put to the other server too. */
  lastRead: Request | null = null;

  constructor(kind: Kind) {
    this.server = kind === "cut" ? "etcd" : "cache";
    for (const name of ["demo", "other"]) this.keep(name);
    if (kind === "save") {
      this.run("mira limit=50");
      this.run("put demo log=warn");
    } else {
      this.run("watch rv=227");
    }
  }

  private keep(name: string): void {
    const o = this.cluster.objects.get(name);
    if (o) this.copies.set(name, { rev: o.rev, data: o.data });
  }

  get known() {
    const { objects } = this.cluster;
    return {
      names: [...new Set([...this.copies.keys(), ...objects.keys()])],
      fields: [...new Set(["log", "limit", ...[...objects.values()].flatMap((o) => Object.keys(o.data))])],
    };
  }

  /** Requests worth sending from here, for a tap instead of the keyboard. */
  picks(kind: Kind): string[] {
    const stored = this.cluster.objects.get("demo")?.data ?? {};
    const mine = this.copies.get("demo")?.data ?? {};
    const level = LEVELS.find((l) => l !== stored.log && l !== mine.log)!;
    if (kind === "cut") {
      const last = this.cluster.log.findLast((w) => w.name)!.rev;
      return ["watch rv=227", `watch rv=${last}`, "list rv=228", "list", "wait 60", "flood 151"];
    }
    const limit = Number(stored.limit) || 10;
    return ["get demo", `put demo log=${level}`, `put demo log=${level} rv=none`, `patch demo log=${level}`, `mira limit=${limit >= 90 ? 20 : limit + 10}`];
  }

  /** Runs a typed line. Returns what to say when it can't be read. */
  run(line: string): { error: string; suggest: string[] } | null {
    const p = parse(line, this.known);
    if ("error" in p) return p;
    return this.send(p.request, p.fixes);
  }

  send(r: Request, fixes: string[] = []): { error: string; suggest: string[] } | null {
    const c = this.cluster;
    const say = (x: Omit<Exchange, "fixes">): null => {
      this.past.push({ ...x, fixes });
      return null;
    };
    if (r.verb === "wait") {
      const { rev, compacted } = c;
      c.pass(r.seconds);
      const cut = c.compacted > compacted ? ` etcd was cut to ${c.compacted}.` : "";
      return say({ who: "time", head: `${plural(r.seconds, "second")} later`, note: `The control plane has written ${plural(c.rev - rev, "time")} meanwhile.${cut}` });
    }
    if (r.verb === "flood") {
      const oldest = c.history.oldest;
      const { capacity } = c.history;
      for (let i = 0; i < r.count; i++) {
        c.pass(0.005);
        c.elsewhere();
      }
      const lost = c.history.oldest > oldest ? ` To make room, the cache dropped its events before ${c.history.oldest}.` : " The cache still holds every event it had.";
      const size = c.history.capacity === capacity ? "" : ` Its buffer now has room for ${c.history.capacity}.`;
      return say({ who: "time", head: `${plural(r.count, "write")} to ConfigMaps in another namespace`, note: lost.trim() + size });
    }

    c.pass(STEP);
    if (r.verb === "mira") {
      const now = c.objects.get("demo");
      if (!now) return { error: "demo has been deleted, so client B can’t change it.", suggest: ["post demo log=info limit=10"] };
      const data = { ...now.data, ...r.set };
      return say({ who: "mira", head: "PUT /configmaps/demo", body: `${show(data)}  resourceVersion=${now.rev}`, answer: c.update("mira", "demo", data, now.rev) });
    }
    if (r.verb === "list" || r.verb === "watch") return this.read(r, fixes);

    const path = `/configmaps/${r.name}`;
    if (r.verb === "get") {
      const answer = c.get(r.name);
      if (answer.object) this.keep(r.name);
      return say({ who: "you", head: `GET ${path}`, answer });
    }
    if (r.verb === "delete") return say({ who: "you", head: `DELETE ${path}`, answer: c.delete("you", r.name) });
    if (r.verb === "post") {
      const answer = c.create("you", r.name, r.set);
      if (answer.code === 201) this.keep(r.name);
      return say({ who: "you", head: "POST /configmaps", body: `name=${r.name} ${show(r.set)}`, answer });
    }

    const { rev } = c;
    const stored = c.objects.get(r.name);
    if (r.verb === "patch") {
      const rv = r.rv ?? null;
      const answer = c.patch("you", r.name, r.set, rv);
      if (answer.code === 200) this.keep(r.name);
      const note = answer.code !== 200 ? undefined : c.rev === rev ? NOTHING_NEW : "Only the change was sent. The server made it in the newest version.";
      return say({ who: "you", head: `PATCH ${path}`, body: show(r.set) + (rv === null ? "" : `  resourceVersion=${rv}`), answer, note });
    }

    const copy = this.copies.get(r.name);
    if (!copy) return { error: `You have no copy of ${r.name} to change.`, suggest: [`get ${r.name}`, `patch ${r.name} ${show(r.set)}`] };
    const data = { ...copy.data, ...r.set };
    const rv = r.rv === undefined ? copy.rev : r.rv;
    const answer = c.update("you", r.name, data, rv);
    let note: string | undefined;
    let loss = false;
    if (answer.code === 200) {
      const undone = Object.keys(stored!.data).filter((k) => !(k in r.set) && stored!.data[k] !== data[k]);
      if (undone.length) {
        loss = true;
        this.losses.set(c.rev, undone);
        note = undone.map((k) => (k in data ? `${k} went back from ${stored!.data[k]} to ${data[k]}.` : `${k} is gone.`)).join(" ") + " The answer doesn’t report this.";
      } else if (c.rev === rev) {
        note = NOTHING_NEW;
      }
      this.keep(r.name);
    } else if (answer.code === 409) {
      note = `demo is at ${stored!.rev} and this update names ${rv}. Nothing was written.`.replace("demo", r.name);
    }
    return say({ who: "you", head: `PUT ${path}`, body: `${show(data)}${rv === null ? "" : `  resourceVersion=${rv}`}`, answer, note, loss });
  }

  private read(r: Request & { verb: "list" | "watch" }, fixes: string[]): { error: string; suggest: string[] } | null {
    const c = this.cluster;
    const { server } = this;
    if (r.rv !== undefined && r.rv > c.rev) {
      return { error: `The log ends at ${c.rev}, and ${r.rv} hasn’t been written yet.`, suggest: [`${r.verb} rv=${c.rev}`] };
    }
    this.lastRead = r;
    if (r.verb === "list") {
      const exact = r.rv || undefined;
      const query = r.rv === undefined ? "" : r.rv === 0 ? "?resourceVersion=0" : `?resourceVersion=${r.rv}&resourceVersionMatch=Exact`;
      this.past.push({ who: "you", head: `GET /configmaps${query}`, via: server, answer: c.list(server, exact), fixes });
      return null;
    }
    if (!r.rv) {
      const { rv, items } = c.list(server);
      const events = items!.map((o) => ({ type: "ADDED" as const, name: o.name, rev: o.rev, data: o.data }));
      this.past.push({ who: "you", head: `GET /configmaps?watch=1${r.rv === 0 ? "&resourceVersion=0" : ""}`, via: server, answer: { code: 200, rv, events }, note: "Without a position, the watch first sends every object that exists.", fixes });
      return null;
    }
    const answer = c.watch(server, r.rv);
    const note = answer.errorEvent
      ? `The refusal came inside a 200 response. ${server === "cache" ? `The cache’s oldest event is ${c.history.oldest}.` : `etcd has cut everything before ${c.compacted}.`}`
      : answer.events!.length
        ? undefined
        : "No changes since then. The connection stays open for later events.";
    this.past.push({ who: "you", head: `GET /configmaps?watch=1&resourceVersion=${r.rv}`, via: server, answer, note, fixes });
    return null;
  }
}

const NOTHING_NEW = "The stored object is identical, so nothing was written and the number stays the same.";
