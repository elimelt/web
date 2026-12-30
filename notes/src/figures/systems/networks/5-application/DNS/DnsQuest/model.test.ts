import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { JOBS, ask, finish, fresh, next, start, wait, zones, type State } from "./model.ts";
import { named, questionHtml, replyHtml, scoreHtml } from "./render.ts";

// The Python resolver of DNS-experiments, asking the real servers over UDP.
const file = new URL("../../../../../../../content/systems/networks/5-application/DNS-experiments/runs.json", import.meta.url);
const runs = JSON.parse(readFileSync(file, "utf8")) as Record<string, { now: number; name: string; address: string | null; sent: [string, string][] }[]>;

const empty = (): State => ({ ...fresh(), questions: [], result: null });

for (const [name, lookups] of Object.entries(runs)) {
  test(`same queries and answers as the resolver over the network: ${name}`, () => {
    let s = empty();
    for (const l of lookups) {
      s = finish(start(wait(s, l.now - s.now), l.name));
      assert.deepEqual(s.sent.map((q) => [q.server, q.name]), l.sent);
      assert.equal(s.result, l.address);
      assert.equal(s.best, l.sent.length);
    }
  });
}

test("no choice of servers takes fewer queries than the best shown", () => {
  // Breadth first over everything the reader could press, from a cold cache
  // and from a cache that has done one other job, now or ten minutes ago.
  const starts = JOBS.map((j) => start(empty(), j));
  for (const first of JOBS) for (const t of [0, 600]) for (const j of JOBS) starts.push(start(wait(finish(start(empty(), first)), t), j));
  const id = (s: State) => `${s.questions}|${[...s.cache.keys()].sort()}`;
  for (const s0 of starts) {
    let layer = [s0];
    const seen = new Set([id(s0)]);
    for (let n = 0; ; n++) {
      // Going after a server's address costs no query of its own.
      for (let i = 0; i < layer.length; i++)
        for (const z of zones(layer[i]).filter((z) => !z.address)) {
          const t = ask(layer[i], z.zone);
          if (!seen.has(id(t))) seen.add(id(t)), layer.push(t);
        }
      if (layer.some((s) => !s.questions.length)) {
        assert.equal(n, s0.best, `${s0.job} at ${s0.now}`);
        break;
      }
      const after: State[] = [];
      for (const s of layer)
        for (const z of zones(s).filter((z) => z.address)) {
          const t = ask(s, z.zone);
          if (!seen.has(id(t))) seen.add(id(t)), after.push(t);
        }
      layer = after;
      assert.ok(layer.length, "ran out of moves");
    }
  }
});

test("any press in any state leaves a lookup that can still be finished", () => {
  let seed = 7;
  const rand = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let run = 0; run < 300; run++) {
    let s = fresh();
    for (let i = 0; i < 12; i++) {
      if (!s.questions.length) s = start(wait(s, [0, 600, 7200, 172800][rand(4)]), JOBS[rand(JOBS.length)]);
      else {
        const zs = zones(s);
        s = ask(s, zs[rand(zs.length)].zone);
      }
    }
    assert.equal(finish(s).questions.length, 0);
  }
});

test("the text's numbers", () => {
  let s = finish(fresh());
  assert.deepEqual(s.sent.map((q) => q.zone), [".", "com.", ".", "net.", "example.com."]);
  const count = (from: State, job: string) => finish(start(from, job)).sent.length;
  assert.equal(count(s, "mail.example.com."), 1);
  assert.equal(count(s, "www.example.com."), 0);
  assert.equal(count(wait(s, 600), "www.example.com."), 1);
  assert.equal(count(s, "shop.example.com."), 4);
  assert.equal(count(wait(s, 172800), "www.example.com."), 5);
  assert.equal(next(ask(fresh(), ".")), "com.");
});

const text = readFileSync(new URL("../../../../../../../content/systems/networks/5-application/DNS.mdx", import.meta.url), "utf8");

test("every state that the text names shows what its sentence says", () => {
  const said = (state: string) => {
    const s = named(state);
    return [questionHtml(s), replyHtml(s), scoreHtml(s)].join(" ").replace(/<[^>]+>/g, "");
  };
  const shows: Record<string, RegExp> = {
    ask: /Address of www\.example\.com.*Reply from 198\.41\.0\.4, a root server.*1 query so far/s,
    "ask com. example.com.": /Address of ns1\.example\.net.*Reply from 192\.0\.2\.10, which runs com, about www\.example\.com/s,
    "ask com. example.com. com.": /which runs com, about ns1\.example\.net.*Refused/s,
    "ask com. example.com. . net.": /which runs net, about ns1\.example\.net.*the glue record has the address: 198\.51\.100\.53/s,
    "solved mail.example.com.": /203\.0\.113\.25 after 1 query\./,
    "solved +600 www.example.com.": /203\.0\.113\.80 after 1 query\./,
    "solved shop.example.com.": /203\.0\.113\.90 after 4 queries\./,
    "solved wwww.example.com.": /wwww\.example\.com does not exist.*No address after 1 query\./s,
    "solved example.com.": /example\.com exists, but it has no address.*No address after 1 query\./s,
  };
  const used = [...text.matchAll(/<Try on="resolution" do="([^"]+)">/g)].map((m) => m[1]);
  assert.deepEqual(new Set(used), new Set(Object.keys(shows)));
  for (const u of used) assert.match(said(u), shows[u], u);
});
