// Checks the resolver model against queries recorded from glibc 2.39:
// networking-experiments/dns.sh ran getaddrinfo() under the kubelet's
// resolv.conf (ndots:5) and under ndots:1, against a stub server that logged
// every query (dns-queries.txt). The model must send the same names in the
// same order and succeed or fail where glibc did.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/resolv-search-path/model.ts");
const r = await load("components/resolv-search-path/render.ts");
const recorded = readFileSync(new URL("../../../../content/systems/kubernetes/networking-experiments/dns-queries.txt", import.meta.url), "utf8");
const dnsSh = readFileSync(new URL("../../../../content/systems/kubernetes/networking-experiments/dns.sh", import.meta.url), "utf8");

function cases() {
  const out = [];
  let cur = null;
  for (const line of recorded.split("\n")) {
    const head = line.match(/^== ndots:(\d+) (\S+)$/);
    if (head) {
      cur = { ndots: Number(head[1]), name: head[2], sent: [], ok: null };
      out.push(cur);
    } else if (cur && /^\S+\.\s+(A|AAAA)$/.test(line)) cur.sent.push(line.trim().replace(/\s+/, " "));
    else if (cur && line.startsWith("[")) cur.ok = true;
    else if (cur && line.startsWith("error")) cur.ok = false;
  }
  return out;
}

test("the recorded run used the kubelet's search list", () => {
  const search = dnsSh.match(/\\nsearch ([^\\]+)\\n/)[1].trim().split(/\s+/);
  assert.deepEqual(search, m.KUBELET_CONF.search);
});

test("query sequences match glibc's, name for name", () => {
  const all = cases();
  assert.equal(all.length, 10);
  for (const c of all) {
    const l = m.lookup(c.name, { ndots: c.ndots, search: m.KUBELET_CONF.search }, m.STUB_ZONE);
    const sent = l.queries.flatMap((q) => [`${q.name} A`, `${q.name} AAAA`]);
    assert.deepEqual(sent, c.sent, `ndots:${c.ndots} ${c.name}`);
    assert.equal(l.found !== null, c.ok, `ndots:${c.ndots} ${c.name} outcome`);
  }
});

test("an absolute name is sent once, whatever ndots and the search list say", () => {
  for (let ndots = 0; ndots <= 15; ndots++) {
    for (const name of ["a.", "api.example.org.", "x.y.z.w.v.u."]) {
      const l = m.lookup(name, { ndots, search: m.KUBELET_CONF.search });
      assert.equal(l.queries.length, 1);
      assert.equal(l.queries[0].name, name);
    }
  }
});

test("a missing name costs one candidate per search domain plus the name itself", () => {
  for (let ndots = 0; ndots <= 15; ndots++) {
    for (let k = 0; k <= m.MAX_SEARCH; k++) {
      const search = Array.from({ length: k }, (_, i) => `d${i}.test`);
      const l = m.lookup("nope.example.net", { ndots, search });
      assert.equal(l.queries.length, k + 1);
      assert.equal(l.found, null);
      // With a search list, the name as written goes first exactly when it has at least ndots dots.
      if (k) assert.equal(l.queries[0].name === "nope.example.net.", 2 >= ndots);
    }
  }
});

test("a root domain on the search list stands in for the final as-is try", () => {
  const l = m.lookup("nope", { ndots: 1, search: ["a.test", "."] });
  assert.deepEqual(
    l.queries.map((q) => q.name),
    ["nope.a.test.", "nope."],
  );
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render();
  assert.match(html, /^<figure class="resolv-search-path"/);
  assert.equal((html.match(/<li class="rsp-q/g) ?? []).length, 5);
  assert.match(html, /Failed|Answered by api\.example\.org\. after 10 queries/);
  for (const control of html.match(/<(button|input)[^>]*>/g)) assert.match(control, /disabled/, control);
  assert.match(r.render({ ndots: 1 }), /Answered by api\.example\.org\. after 2 queries/);
});
