import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { Cafe, converse, DRAFTS, fixLength, play, SCENES, send, size, start, wire, write, ana, type Scene } from "./model.ts";
import { parts, why } from "./render.ts";

let up = import.meta.dirname;
while (!existsSync(path.join(up, "content"))) up = path.dirname(up);
const lab = path.join(up, "content/systems/networks/5-application/http-experiments");
const recorded = JSON.parse(readFileSync(path.join(lab, "recorded.json"), "utf8")) as { name: string; sent: string[]; said: { text: string; closed: boolean }[] }[];
const DATE = "Mon, 28 Dec 2026 12:00:00 GMT";

test("answers like the server that was talked to over TCP", () => {
  assert.ok(recorded.length > 250);
  for (const c of recorded) {
    const cafe = new Cafe();
    let kept = "";
    c.sent.forEach((sent, i) => {
      const r = converse(cafe, kept + sent, "*");
      kept = r.waiting ?? "";
      assert.equal(r.steps.map((s) => s.text).join(""), c.said[i].text, `${c.name}, message ${i + 1}`);
      assert.equal(r.closed, c.said[i].closed, `${c.name}, message ${i + 1}`);
    });
  }
});

// RFC 9110, section 13.2.2, written out by hand: the page is at "v2".
test("preconditions follow the RFC's order", () => {
  const cases: [string, string, number][] = [
    ["GET", 'If-None-Match: "v2"', 304],
    ["HEAD", 'If-None-Match: "v2"', 304],
    ["GET", 'If-None-Match: W/"v2"', 304], // weak comparison
    ["GET", 'If-None-Match: "v1"', 200],
    ["GET", 'If-None-Match: "v1", "v2"', 304],
    ["PUT", 'If-None-Match: "v2"', 412],
    ["PUT", "If-None-Match: *", 412],
    ["PUT", 'If-Match: "v2"', 204],
    ["PUT", 'If-Match: W/"v2"', 412], // strong comparison
    ["DELETE", 'If-Match: "v1"', 412],
    ["DELETE", "If-Match: *", 204],
    ["GET", 'If-Match: "v1"\r\nIf-None-Match: "v2"', 412], // If-Match goes first
    ["GET", 'If-Match: "v2"\r\nIf-None-Match: "v2"', 304],
    ["PUT", 'If-Unmodified-Since: Sat, 29 Oct 1994 19:43:31 GMT', 204], // ignored: this server gives no dates
    ["GET", 'If-Modified-Since: Sat, 29 Oct 1994 19:43:31 GMT', 200],
  ];
  for (const [m, field, status] of cases) {
    const cafe = new Cafe();
    cafe.put("/menu", "tea 2\n", "");
    const body = m === "PUT" ? "x" : "";
    const r = converse(cafe, `${m} /menu HTTP/1.1\r\nHost: a\r\n${field}\r\nContent-Length: ${body.length}\r\n\r\n${body}`, DATE);
    assert.equal(r.steps[0].said[0], status, `${m} ${field}`);
    assert.equal(cafe.pages.get("/menu")?.tag, status === 204 && m === "DELETE" ? undefined : status === 204 ? '"v3"' : '"v2"');
  }
});

const statuses = (scene: Scene) => play(scene, DATE).log.flatMap((e): (number | string)[] => (e.fate === "ok" ? e.steps.map((s) => s.said[0]) : [e.fate]));

test("the scenes the text points to do what it says", () => {
  assert.deepEqual(statuses("post twice"), ["reply lost", 201]);
  assert.deepEqual(play("post twice", DATE).cafe.orders, ["one soup", "one soup"]);
  assert.deepEqual(play("post with a key, twice", DATE).cafe.orders, ["one soup"]);
  assert.deepEqual(statuses("delete twice"), ["reply lost", 404]);
  assert.deepEqual(statuses("put twice"), ["reply lost", 204]);
  assert.match(parts(play("put twice", DATE)).why, /changed nothing/);
  assert.deepEqual(statuses("hidden request"), [204, 204]);
  assert.equal(play("hidden request", DATE).cafe.pages.size, 0);
  assert.deepEqual(statuses("ask again"), [200, 304]);
  assert.deepEqual(statuses("ask after Ana"), [200, 200]);
  assert.deepEqual(statuses("overwrite Ana"), [200, 204]);
  assert.equal(play("overwrite Ana", DATE).cafe.pages.get("/menu")!.text.includes("soup 6"), true);
  assert.deepEqual(statuses("guarded"), [200, 412]);
  assert.equal(play("guarded", DATE).cafe.pages.get("/menu")!.text.includes("soup 7"), true);
  assert.deepEqual(statuses("guarded, reply lost, again"), [200, "reply lost", 412]);
  assert.match(parts(play("guarded, reply lost, again", DATE)).why, /your own/);
  for (const s of Object.keys(SCENES) as Scene[]) assert.ok(parts(play(s, DATE)).why.length > 10, s);
});

test("losing the request and losing the reply look the same to the client", () => {
  for (const d of ["get", "put", "delete", "post"] as const) {
    const [a, b] = [start(), start()];
    write(a, d);
    write(b, d);
    send(a, "request lost", DATE);
    send(b, "reply lost", DATE);
    assert.equal(parts(a).reply, parts(b).reply);
    assert.equal(a.log[0].changed, false);
    assert.equal(b.log[0].changed, d !== "get");
  }
});

test("retrying GET, PUT or DELETE leaves the server as one request would", () => {
  for (const d of ["get", "put", "delete", "keyed", "post"] as const) {
    const run = (n: number) => {
      const s = start();
      for (let i = 0; i < n; i++) {
        write(s, d);
        send(s, "ok", DATE);
      }
      return JSON.stringify([[...s.cafe.pages], s.cafe.orders]);
    };
    assert.equal(run(1) === run(3), d !== "post", d);
  }
});

test("the box goes on the wire as HTTP, and Content-Length follows the body", () => {
  const put = DRAFTS.put();
  assert.ok(wire(put).includes(`Content-Length: 22\r\n\r\nsoup 6\nbread 3\ncake 4\n`));
  assert.equal(wire("GET / HTTP/1.1\nHost: a"), "GET / HTTP/1.1\r\nHost: a");
  assert.equal(wire(DRAFTS.get() + DRAFTS.get()).split("\r\n\r\n").length, 3);
  const longer = put + "crème 3\n";
  assert.ok(fixLength(put, longer).includes("Content-Length: 31"));
  assert.equal(size("crème 3\n"), 9);
  const wrong = put.replace("22", "7");
  assert.equal(fixLength(wrong, wrong + "x"), wrong + "x");
  assert.equal(fixLength(put, put.replace("cafe", "bar")), put.replace("cafe", "bar"));
});

test("every odd request gets a reason", () => {
  const cases: [string, RegExp][] = [
    ["", /Nothing was sent/],
    ["\n\n\n", /Nothing was sent/],
    ["GET /menu HTTP/1.1\nHost: a", /blank line/],
    ["GET /menu HTTP/1.1\n\n", /requires a Host/],
    ["GET /menu\nHost: a\n\n", /not a request line/],
    ["GET /menu HTTP/1.1\nHost: a\nHost: b\n\n", /two Host/],
    ["GET /menu HTTP/1.1\nHost : a\n\n", /no space/],
    ["get /menu HTTP/1.1\nHost: a\n\n", /case-sensitive/],
    ["POST /menu HTTP/1.1\nHost: a\n\n", /Allow/],
    ["PUT /menu HTTP/1.1\nHost: a\n\nsoup 9\n", /not a request line|blank line/],
    ["PUT /menu HTTP/1.1\nHost: a\n\n", /empty/],
    ["PUT /menu HTTP/1.1\nHost: a\nContent-Length: 50\n\nsoup 9\n", /gives 50 bytes, and 7/],
    ["PUT /menu HTTP/1.1\nHost: a\nContent-Length: 5\n\nsoup 9\n", /blank line/],
    ["PUT /menu HTTP/1.1\nHost: a\nContent-Length: x\n\n", /whole number/],
    ["GET /menu HTTP/2\nHost: a\n\n", /version 2/],
    ["GET /<script>alert(1)</script> HTTP/1.1\nHost: a\n\n", /&lt;script/],
    ["PUT /menu HTTP/1.1\nHost: a\nIf-Match: W/\"v1\"\nContent-Length: 0\n\n", /weak/],
    ["PUT /menu HTTP/1.1\nHost: a\nIf-None-Match: *\nContent-Length: 0\n\n", /no such page/],
    ['POST /orders HTTP/1.1\nHost: a\nIf-Match: "o5"\nContent-Length: 0\n\n', /only if <code>\/orders<\/code> was still &quot;o5&quot;\. It is &quot;o0&quot;/],
    ['PUT /lunch HTTP/1.1\nHost: a\nIf-Match: "v1"\nContent-Length: 0\n\n', /does not exist/],
    ["GET /menu HTTP/0.9\nHost: a\n\n", /supports only HTTP\/1\.1/],
    ["GET /menu HTTP/1.2\nHost: a\n\n", /supports only HTTP\/1\.1/],
    ["GET http://cafe.example/menu HTTP/1.1\nHost: a\n\n", /Reading changes nothing/],
  ];
  for (const [draft, want] of cases) {
    const s = start();
    s.draft = draft;
    send(s, "ok", DATE);
    assert.match(why(s.log[0]), want, JSON.stringify(draft));
    assert.doesNotMatch(parts(s).log + parts(s).reply + parts(s).holds, /<script/);
  }
  const s = start();
  for (let i = 0; i < 6; i++) ana(s);
  assert.equal(s.cafe.pages.get("/menu")!.tag, '"v7"');
});

test("the history shows Ana's change where it happened", () => {
  const log = parts(play("overwrite Ana", DATE)).log.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
  assert.equal(log, "|GET /menu |200|Other client: soup 7, bread 3|PUT /menu |204|");
});

test("a page other than the menu is called by its name", () => {
  const s = start();
  for (const text of ["pie 9", "pie 8"]) {
    s.draft = `PUT /lunch HTTP/1.1\nHost: a\nContent-Length: 5\n\n${text}`;
    send(s, "ok", DATE);
  }
  assert.equal(parts(s).why, "<code>/lunch</code> is now what you sent.");
});

test("a guarded PUT that goes through isn't blamed for Ana's price", () => {
  const s = play("ask after Ana", DATE);
  write(s, "guard");
  send(s, "ok", DATE);
  assert.match(parts(s).why, /still the version that If-Match names/);
});
