import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { can, play, start, step, type Act, type Side, type State } from "./model.ts";

type Step = [string[], string[], [Side, string, number][], [string, number], [string, number], number | null];
const recorded = JSON.parse(readFileSync(new URL("../../../../../../content/systems/networks/sockets-experiments/twoprograms.json", import.meta.url), "utf8")) as { runs: Record<string, Step[]> };

/** The model's state after `now`, written the way the recording writes a step. */
function observe(was: State, now: State, fins: Set<Side>): Step {
  const flags = { SYN: "S", "SYN+ACK": "S.", ACK: ".", data: "P.", FIN: "F.", RST: "R" };
  const returned = (who: Side) => now[who].results.slice(was[who].results.length);
  const socket = (who: Side): [string, number] => {
    const end = now.ends[who];
    // /proc/net/tcp counts a FIN as one unread byte until a recv has met it,
    // and doesn't list a socket in state CLOSE.
    if (end?.fin && !was.ends[who]?.fin) fins.add(who);
    if (returned(who).some((r) => r.startsWith("b"))) fins.delete(who);
    if (!end?.tcp || end.tcp === "CLOSE") return ["", 0];
    return [end.tcp, end.unread.length + (fins.has(who) ? 1 : 0)];
  };
  return [
    returned("client"), returned("server"),
    now.wire.map((w) => [w.from, flags[w.kind], w.data?.length ?? 0]),
    socket("client"), socket("server"),
    now.listening ? now.queue : null,
  ];
}

test("every recorded step on Linux is what the model does", () => {
  let steps = 0;
  for (const [acts, run] of Object.entries(recorded.runs)) {
    let was = start();
    const fins = new Set<Side>();
    run.forEach((real, i) => {
      const now = step(was, acts[i] as Act);
      const [client, server, wire, ...rest] = real;
      // A reset with or without an acknowledgement number is one RST here.
      const seen: Step = [client, server, wire.map(([w, f, n]) => [w, f.replace("R.", "R"), n]), ...rest];
      assert.deepEqual(observe(was, now, fins), seen, `${acts.slice(0, i + 1)} (run ${acts})`);
      was = now;
      steps++;
    });
  }
  assert.ok(steps > 4000);
});

test("the recording holds every move the model can make", () => {
  const key = (s: State) => JSON.stringify({ ...s, wire: null });
  const moves = new Set<string>();
  for (const acts of Object.keys(recorded.runs)) {
    let s = start();
    for (const a of acts) {
      moves.add(key(s) + a);
      s = step(s, a as Act);
    }
  }
  const seen = new Set<string>();
  const queue = [start()];
  while (queue.length) {
    const s = queue.pop()!;
    if (seen.has(key(s))) continue;
    seen.add(key(s));
    for (const a of ["c", "s", "C", "S"] as const) {
      if (!can(s, a)) continue;
      assert.ok(moves.has(key(s) + a));
      queue.push(step(s, a));
    }
  }
  assert.equal(seen.size, 186);
});

test("the page's counts: 331 orders, four endings", () => {
  const endings = new Map<string, number>();
  let orders = 0;
  (function finish(s: State): void {
    const next = (["c", "s"] as const).filter((a) => can(s, a));
    for (const a of next) finish(step(s, a));
    if (next.length) return;
    orders++;
    const got = s.server.results[4] ?? s.client.results[1];
    endings.set(got, (endings.get(got) ?? 0) + 1);
    if (got !== "ConnectionRefusedError") assert.deepEqual(s.client.results, ["", "", "6", "5", 'b"hi"', ""]);
  })(start());
  assert.equal(orders, 331);
  assert.deepEqual(Object.fromEntries(endings), { 'b"hello "': 198, 'b"hello world"': 127, ConnectionRefusedError: 6 });
});

test("a move that isn't possible changes nothing", () => {
  const blocked = play("ssss");
  assert.equal(blocked.server.status, "blocked");
  assert.deepEqual(step(blocked, "s"), { ...blocked, wire: [] });
});
