import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BASE_REACHABLE, HOSTS, Segment, mac, play, type Frame, type Host } from "./model.ts";

// The same scripts, replayed on real Linux hosts in network namespaces.
// raw/replay.json holds, for each step, the frames seen on the segment and
// every host's table afterwards. The runs disabled aging and spaced steps
// 1.1 s apart, so the model is run the same way.
const RUNS: { do: string; frames: [string, string, string, string, string][]; tables: Record<string, Record<string, [number, string]>> }[][] = JSON.parse(
  readFileSync(new URL("../../../../../../../content/systems/networks/3-network/ARP-experiments/raw/replay.json", import.meta.url), "utf8"),
);

const octet = (ip: string) => +ip.split(".").pop()!;
const frameRow = (f: Frame): [string, string, string, string, string] => [
  f.from,
  f.to === "all" ? "all" : f.to,
  f.arp ? (f.arp.op === 1 ? "ask" : "tell") : f.ip!.kind,
  f.arp ? f.arp.spa : f.ip!.src,
  f.arp ? f.arp.tpa : f.ip!.dst,
];
const sorted = (rows: string[][]) => rows.map((r) => r.join("|")).sort();
// The recorded table keeps the MAC's last octet and the state; do the same.
const modelTable = (seg: Segment, h: Host) =>
  Object.fromEntries(seg.table(h).map((e) => [String(octet(e.ip)), [e.mac ? +e.mac.slice(-2) : null, e.state]]));

test("every recorded Linux run matches frame for frame and table for table", () => {
  assert.ok(RUNS.length >= 10, `only ${RUNS.length} runs recorded`);
  let steps = 0;
  for (const run of RUNS) {
    const seg = new Segment(826, false);
    seg.gap = 1100;
    for (const step of run) {
      const before = seg.frames.length;
      assert.equal(seg.command(step.do), null, step.do);
      // The ARP frames must match exactly. A ping a forged entry misdirects to
      // the stranger is dropped there (no relay in these runs), so the data
      // plane stays within the model's reach.
      const arp = (rows: string[][]) => sorted(rows.filter((r) => r[2] === "ask" || r[2] === "tell"));
      assert.deepEqual(arp(seg.frames.slice(before).map(frameRow)), arp(step.frames), `ARP frames after "${step.do}"`);
      for (const h of HOSTS) {
        if (h === "stranger") continue;
        assert.deepEqual(modelTable(seg, h), step.tables[h], `${h} after "${step.do}"`);
      }
      steps++;
    }
  }
  assert.ok(steps >= 150, `only ${steps} steps`);
});

test("a first ping: one broadcast request, one unicast reply, and the target learns the sender", () => {
  const seg = play("laptop ping printer");
  const [req, rep] = seg.frames.filter((f) => f.arp);
  assert.equal(req.to, "all");
  assert.equal(req.arp!.op, 1);
  assert.equal(rep.to, "laptop");
  assert.equal(rep.arp!.op, 2);
  assert.equal(seg.nodes.laptop.table.get("10.0.0.9")!.state, "REACHABLE");
  // The router overheard the broadcast but had no entry, so it learned nothing.
  assert.equal(seg.nodes.router.table.has("10.0.0.2"), false);
  // The printer answered from the entry the request taught it, which put it in DELAY.
  assert.equal(seg.nodes.printer.table.get("10.0.0.2")!.state, "DELAY");
});

test("an unanswered address: three broadcasts a second apart, then FAILED", () => {
  const seg = play("laptop ping 10.0.0.77; wait 5");
  const reqs = seg.frames.filter((f) => f.arp && f.arp.tpa === "10.0.0.77");
  assert.deepEqual(reqs.map((f) => f.t), [0, 1000, 2000]);
  assert.ok(reqs.every((f) => f.to === "all"));
  assert.equal(seg.nodes.laptop.table.get("10.0.0.77")!.state, "FAILED");
});

test("a forged reply changes a table only where an entry already stands", () => {
  // The stranger claims the router, to the laptop (which knows the router) and to the printer (which does not).
  const seg = play("laptop ping far; wait 2; stranger reply 10.0.0.1 is-at stranger to laptop; stranger reply 10.0.0.1 is-at stranger to printer");
  assert.equal(seg.nodes.laptop.table.get("10.0.0.1")!.mac, mac("stranger"));
  assert.equal(seg.nodes.printer.table.has("10.0.0.1"), false);
});

test("the 1 s lock time keeps the first answer", () => {
  // The router's real reply lands at 1 ms; a forged one in the same second is ignored.
  const kept = play("laptop ping far; stranger reply 10.0.0.1 is-at stranger to laptop");
  assert.equal(kept.nodes.laptop.table.get("10.0.0.1")!.mac, mac("router"));
  const taken = play("laptop ping far; wait 2; stranger reply 10.0.0.1 is-at stranger to laptop");
  assert.equal(taken.nodes.laptop.table.get("10.0.0.1")!.mac, mac("stranger"));
});

test("a broadcast reply only makes an entry STALE; a unicast one to the asker makes it REACHABLE", () => {
  const bcast = play("laptop ping far; wait 2; stranger reply 10.0.0.1 is-at stranger");
  assert.equal(bcast.nodes.laptop.table.get("10.0.0.1")!.state, "STALE");
  const uni = play("laptop ping far; wait 2; stranger reply 10.0.0.1 is-at stranger to laptop");
  assert.equal(uni.nodes.laptop.table.get("10.0.0.1")!.state, "REACHABLE");
});

test("reachable time is drawn per entry into [15, 45) s and redrawn", () => {
  const seg = new Segment(3);
  const seen = new Set<number>();
  for (let k = 0; k < 40; k++) {
    for (const h of HOSTS) {
      assert.ok(seg.nodes[h].reach >= BASE_REACHABLE / 2 && seg.nodes[h].reach < (3 * BASE_REACHABLE) / 2);
      seen.add(seg.nodes[h].reach);
    }
    seg.run(seg.now + 300000);
  }
  assert.ok(seen.size > 100, `${seen.size} distinct reachable times`);
});
