import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { can, step, start, type Act, type State } from "./model.ts";
import { OPENING, body, lost, outcome, readout, view } from "./render.ts";

const strip = (s: string) => s.replace(/<[^>]+>/g, "");

test("the opening figure: sent and acknowledged, accepted by nobody", () => {
  const v = view(OPENING);
  assert.equal(v.now.queue, 1);
  assert.equal(v.now.ends.server!.unread, "hello ");
  assert.equal(strip(readout(v, "c")), "send returned 6 once the client’s own kernel had the bytes. By now they have reached the server’s kernel, and no program there has accepted the connection.");
});

test("every reachable move draws, and its sentence agrees with the model", () => {
  const seen = new Set<string>();
  const queue: [State, string][] = [[start(), ""]];
  let moves = 0;
  while (queue.length) {
    const [s, acts] = queue.pop()!;
    const key = JSON.stringify({ ...s, wire: null });
    if (seen.has(key)) continue;
    seen.add(key);
    for (const a of ["c", "s", "C", "S"] as Act[]) {
      if (!can(s, a)) continue;
      const v = view(acts + a);
      const text = strip(readout(v, a));
      const html = body(acts + a);
      moves++;
      assert.ok(!/undefined|null|NaN/.test(html), acts + a);
      if (/sends? a reset|sent a reset|answered with a reset|resets it|kernel refuses/.test(text)) assert.ok(v.now.wire.some((w) => w.kind === "RST"), `${acts + a}: ${text}`);
      if (/Nothing was sent/.test(text)) assert.equal(v.now.wire.length, 0, `${acts + a}: ${text}`);
      if (/ waits\./.test(text)) assert.equal(v.now[a === "c" ? "client" : "server"].status, "blocked");
      assert.ok(v.now.wire.length <= 3);
      queue.push([step(s, a), acts + a]);
    }
  }
  assert.equal(moves, 248);
});

test("the phrases in the text play orders that show what they say", () => {
  const states = {
    // The server reads the first bytes, answers, closes; world is reset away and the client never hears of it.
    ssscccssscscc: (s: State) => s.server.results[4] === 'b"hello "' && s.client.status === "ended" && s.client.results.every((r) => !r.endsWith("Error")),
    sssccccss: (s: State) => s.server.results[4] === 'b"hello world"',
    ssscccssscs: (s: State) => s.wire[0].kind === "RST" && s.wire[0].from === "server",
    ssscccSc: (s: State) => s.client.results[3] === "ConnectionResetError",
    ssscccssssc: (s: State) => s.client.results[3] === "5" && s.wire[1].kind === "RST",
  };
  const note = readFileSync(new URL("../../../../../../content/systems/networks/sockets.mdx", import.meta.url), "utf8");
  const used = [...note.matchAll(/<Try on="run" do="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(new Set(used), new Set(Object.keys(states)));
  for (const [acts, holds] of Object.entries(states)) assert.ok(holds(view(acts).now), acts);
});

test("when both programs have finished, the figure says how it went", () => {
  const seen = { lost: 0, read: 0, error: 0 };
  (function finish(s: State): void {
    const next = (["c", "s"] as const).filter((a) => can(s, a));
    for (const a of next) finish(step(s, a));
    if (next.length) return;
    const text = strip(outcome(s));
    const got = s.server.results[4];
    if (got === 'b"hello "') {
      assert.match(text, /every call succeeded, but the server never read world\./);
      seen.lost++;
    } else if (got === 'b"hello world"') {
      assert.match(text, /has read all/);
      seen.read++;
    } else {
      assert.equal(text, "");
      seen.error++;
    }
  })(start());
  assert.deepEqual(seen, { lost: 198, read: 127, error: 6 });
});

test("bytes thrown away stay on the drawing, and unread ones aren't called lost", () => {
  assert.equal(lost(view("ssscccssscscc").now, "server"), "world");
  assert.match(strip(body("ssscccssscscc")), /Thrown awayworld/);
  assert.equal(lost(view("ssscccssssc").now, "server"), "world");
  assert.equal(lost(view("ssscccS").now, "server"), "hello ");
  assert.equal(lost(view("sssccccss").now, "server"), "");
  assert.doesNotMatch(strip(body(OPENING)), /Thrown away/);
});

test("the port closes because the server has ended, not because of its close", () => {
  assert.match(strip(body("ss")), /not listening yet/);
  assert.match(strip(body("ssscccssss")), /closed with the server/);
});
