import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Cluster, History, recorded, type Answer, type Server } from "./model.ts";
import { distance, parse } from "./parse.ts";
import { Session } from "./session.ts";
import { render } from "./render.ts";

const DATA = new URL("../../../../../../content/systems/kubernetes/api-server-and-etcd-experiments/", import.meta.url);
type Step = { step: string; op: string; server: string; name: string; v: string; code: number; rv?: string; etcd_rev: number; t_s: number; from_rv?: string; precondition_rv?: string; message?: string; events?: { type: string; name?: string; rv?: string; v?: string; code?: number; message?: string }[]; extra?: Record<string, number & string> };
const steps = (file: string): Step[] => readFileSync(new URL(file, DATA), "utf8").trim().split("\n").map((l) => JSON.parse(l));

// Both recorded sessions, one after the other, through one cluster: the second
// one started eight revisions after the first ended, with its events still in
// the cache. Only revision numbers, times and the requests go in. The pause
// between the two wasn't recorded, so the answers must hold for a range of it.
for (const gap of [2, 12, 60]) test(`answers as the recorded API servers did, ${gap} s apart`, () => {
  const c = new Cluster(226);
  let start = 0;
  let checked = 0;
  for (const file of ["trace1.jsonl", "trace2.jsonl"]) {
    // The first session's two ConfigMaps live in a namespace of their own.
    c.log = [];
    c.objects.clear();
    for (const s of steps(file)) {
      const reach = (rev: number) => {
        while (c.rev < rev) c.bookkeeping();
      };
      const now = start + s.t_s;
      const wrote = s.rv && Number(s.rv) === s.etcd_rev && (s.op === "create" || s.op === "update");
      if (s.op !== "filler") {
        c.now = now;
        reach(wrote ? s.etcd_rev - 1 : s.etcd_rev);
      }
      const server: Server = s.server === "nocache" ? "etcd" : "cache";
      const same = (a: Answer) => {
        checked++;
        const said = s.events ?? [];
        if (said[0]?.type === "ERROR") {
          assert.deepEqual([a.code, a.errorEvent, a.message], [s.code, said[0].code, said[0].message], `${file} ${s.step}`);
          return;
        }
        assert.equal(a.code, s.code, `${file} ${s.step}`);
        if (s.message) assert.equal(a.message, s.message);
        const got = a.events?.map((e) => [e.type, e.name, String(e.rev), e.data.v]) ?? a.items?.map((o) => ["ITEM", o.name, String(o.rev), o.data.v]);
        if (got) assert.deepEqual(got, said.map((e) => [e.type, e.name, e.rv, e.v]), `${file} ${s.step}`);
      };
      if (s.op === "create") same(c.create("you", s.name, { v: s.v }));
      else if (s.op === "update") same(c.update("you", s.name, { v: s.v }, s.precondition_rv ? Number(s.precondition_rv) : null));
      else if (s.op === "watch") same(c.watch(server, Number(s.from_rv)));
      else if (s.op === "list") same(c.list(server, s.extra?.query ? Number(/Version=(\d+)/.exec(s.extra.query)![1]) : undefined));
      else if (s.op === "compacted") c.compact(s.extra!.compact_rev);
      else if (s.op === "filler") {
        reach(s.etcd_rev - s.extra!.writes);
        for (let i = 0; i < s.extra!.writes; i++) {
          c.now = now - (s.extra!.writes - i) * 0.005;
          c.elsewhere();
        }
      }
      if (wrote) assert.equal(c.rev, s.etcd_rev, s.step);
    }
    start = c.now + gap;
  }
  assert.equal(checked, 36);
});

test("the event buffer holds the newest 100, and all of the last 75 seconds", () => {
  const seed = (n: number, gap: number) => {
    const h = new History(0);
    for (let i = 1; i <= n; i++) h.add(i, i * gap);
    return h;
  };
  assert.equal(seed(1000, 1).events.length >= 75, true);
  for (const gap of [0.01, 0.3, 0.74, 0.8, 2, 60]) {
    const h = seed(3000, gap);
    const last = 3000 * gap;
    assert.ok(h.events.length >= 100);
    assert.ok(last - h.events[0].t >= Math.min(75, last - gap) - gap || h.events[0].rev === 1, `gap ${gap}`);
  }
  // At the upper bound it drops events however young they are.
  const h = seed(102_401, 0.0001);
  assert.equal(h.events.length, 102_400);
  assert.equal(h.oldest, 2);
});

test("the opening state is the recording's", () => {
  const c = recorded();
  assert.equal(c.rev, 251);
  assert.equal(c.compacted, 231);
  assert.deepEqual(c.log.filter((w) => w.name).map((w) => w.rev), [227, 228, 229, 230, 251]);
  assert.equal(c.watch("etcd", 230).errorEvent, undefined);
  assert.equal(c.watch("etcd", 229).errorEvent, 410);
  assert.equal(c.watch("cache", 227).events!.length, 4);
  assert.equal(c.list("etcd", 228).code, 410);
  assert.equal(c.list("cache", 228).code, 200);
});

const last = (s: Session) => s.past.at(-1)!;

test("saving: refused, lost, kept", () => {
  const s = new Session("save");
  assert.equal(last(s).answer!.code, 409);
  const before = s.cluster.rev;
  assert.equal(s.run("put demo log=warn rv=none"), null);
  assert.equal(last(s).answer!.code, 200);
  assert.ok(last(s).loss);
  assert.match(last(s).note!, /limit went back from 50 to 10/);
  assert.equal(s.cluster.objects.get("demo")!.data.limit, "10");
  assert.ok(s.cluster.rev > before);

  const t = new Session("save");
  t.run("get demo");
  t.run("put demo log=warn");
  assert.equal(last(t).answer!.code, 200);
  assert.deepEqual(t.cluster.objects.get("demo")!.data, { log: "warn", limit: "50" });
  assert.ok(!last(t).loss);

  const p = new Session("save");
  p.run("patch demo log=warn");
  assert.deepEqual(p.cluster.objects.get("demo")!.data, { log: "warn", limit: "50" });

  // Saving what is stored writes nothing.
  const { log } = p.cluster;
  const n = log.filter((w) => w.name).length;
  p.run("put demo");
  assert.equal(last(p).answer!.code, 200);
  assert.equal(log.filter((w) => w.name).length, n);
});

test("the cut: etcd first, the cache only after 75 seconds and 100 events", () => {
  const s = new Session("cut");
  assert.deepEqual([last(s).answer!.code, last(s).answer!.errorEvent], [200, 410]);
  s.server = "cache";
  s.run("watch rv=227");
  assert.equal(last(s).answer!.events!.length, 4);
  // At once: the buffer grows instead.
  s.run("flood 151");
  s.run("watch rv=227");
  assert.equal(last(s).answer!.errorEvent, undefined);
  // Old enough, but nothing pushes it out.
  const w = new Session("cut");
  w.server = "cache";
  w.run("wait 60");
  w.run("watch rv=227");
  assert.equal(last(w).answer!.errorEvent, undefined);
  // The exact list follows etcd's cut, the watch does not.
  w.run("list rv=228");
  assert.equal(last(w).answer!.code, 410);
  w.run("flood 151");
  w.run("watch rv=227");
  assert.equal(last(w).answer!.message, "too old resource version: 227 (250)");
  w.run("watch rv=251");
  assert.equal(last(w).answer!.events!.length, 0);
});

test("reads what people type", () => {
  const known = { names: ["demo", "other"], fields: ["log", "limit"] };
  const read = (line: string) => {
    const p = parse(line, known);
    if ("error" in p) throw new Error(`${line}: ${p.error}`);
    return p.request;
  };
  const put = { verb: "put", name: "demo", set: { log: "warn" } };
  for (const line of ["put demo log=warn", "PUT demo log=warn", "pit demo log=warn", "ptu dmeo lgo=warn", "update demo log = warn", "demo log=warn", "log=warn", "kubectl put cm/demo log=warn", "save demo log:warn", "put log=warn demo", "put configmaps/demo log=“warn”"]) assert.deepEqual(read(line), put, line);
  for (const line of ["put demo log=warn rv=none", "put demo rv=none log=warn", "put demo log=warn no rv", "put demo log=warn without resourceVersion", "put demo log=warn resourceversion=", "put demo log=warn rv none"]) assert.deepEqual(read(line), { ...put, rv: null }, line);
  for (const line of ["put demo log=warn rv=230", "put demo log=warn resourceVersion: 230", "put demo log=warn @230", "put demo log=warn rv 230", "put demo log=warn 230"]) assert.deepEqual(read(line), { ...put, rv: 230 }, line);
  for (const line of ["watch rv=227", "wacth 227", "watch from 227", "watch since rv=227", "watch resourceVersion=227", "227", "watch configmaps --resource-version=227", "wtach rv227", "resume 227"]) assert.deepEqual(read(line), { verb: "watch", rv: 227 }, line);
  for (const line of ["list rv=228", "lst 228", "list resourceVersion=228 resourceVersionMatch=Exact", "ls @228", "get configmaps rv=228"]) assert.deepEqual(read(line), { verb: "list", rv: 228 }, line);
  assert.deepEqual(read("list"), { verb: "list" });
  assert.deepEqual(read("list rv=0"), { verb: "list", rv: 0 });
  assert.deepEqual(read("get"), { verb: "get", name: "demo" });
  assert.deepEqual(read("wiat 2m"), { verb: "wait", seconds: 120 });
  assert.deepEqual(read("wait 2 minutes"), { verb: "wait", seconds: 120 });
  assert.deepEqual(read("wait 9999999999"), { verb: "wait", seconds: 3600 });
  assert.deepEqual(read("flod 151"), { verb: "flood", count: 151 });
  assert.deepEqual(read("151 writes elsewhere"), { verb: "flood", count: 151 });
  assert.deepEqual(read("wait 60 seconds"), { verb: "wait", seconds: 60 });
  assert.deepEqual(read("Mira: limit=70"), { verb: "mira", set: { limit: "70" } });
  assert.deepEqual(read("client B: limit=70"), { verb: "mira", set: { limit: "70" } });
  assert.deepEqual(read("client b limit=70"), { verb: "mira", set: { limit: "70" } });
  assert.deepEqual(read("mira limt=70"), { verb: "mira", set: { limit: "70" } });
  assert.deepEqual(read("post thrid log=info"), { verb: "post", name: "thrid", set: { log: "info" } });
  for (const line of ["", "   ", "hello world", "=", "put demo =3", "log=", "<script>alert(1)</script>", "x".repeat(500), "patch demo", "gut demo"]) {
    const p = parse(line, known);
    assert.ok("error" in p, line);
    for (const again of p.suggest) assert.ok(!("error" in parse(again, known)), again);
  }
  assert.equal(distance("wacth", "watch"), 1);
});

test("every suggested request runs, and the markup stays whole", () => {
  for (const kind of ["save", "cut"] as const) {
    const s = new Session(kind);
    for (let i = 0; i < 40; i++) {
      const picks = s.picks(kind);
      assert.equal(s.run(picks[(i * 7 + i * i) % picks.length]), null);
      s.server = i % 3 ? "cache" : "etcd";
    }
    const html = render(kind, s);
    for (const tag of ["div", "p", "ol", "li", "span", "table", "tr", "td"]) assert.equal(html.split(`<${tag}`).length, html.split(`</${tag}>`).length, tag);
  }
  const s = new Session("save");
  s.run('post <b>x</b> log=<i>');
  assert.ok(!render("save", s).includes("<b>x"));
});
