import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BASE_REACHABLE, HOSTS, Segment, mac, play, type Frame, type Host } from "./model.ts";
import { start, tablesHtml, EXAMPLES } from "./render.ts";

const raw = (name: string) => JSON.parse(readFileSync(new URL(`../../../../../../../content/systems/networks/3-network/ARP-experiments/raw/${name}`, import.meta.url), "utf8"));
type Row = [string, string, string, string, string];
type Tables = Record<string, Record<string, [number | null, string]>>;

// The same scripts, replayed on real Linux hosts in network namespaces.
// raw/replay.json holds, for each step, the frames seen on the segment and
// every host's table afterwards. The runs disabled aging and spaced steps
// 1.1 s apart, so the model is run the same way.
const RUNS: { do: string; frames: Row[]; tables: Tables }[][] = raw("replay.json");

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

// The same comparison at Linux's defaults and in real time: every table after
// every line, and every frame no more than half a second later on Linux (the
// kernel rounds its timers up, one after another, and ping has to start).
const CLOCK: { name: string; gap: number; steps: { do: string; tables: Tables }[]; frames: [number, ...Row][] }[] = raw("clock.json");
test("timers, the lock and a silent host match Linux at its defaults", () => {
  assert.equal(CLOCK.length, 9);
  for (const run of CLOCK) {
    const seg = new Segment();
    seg.gap = run.gap * 1000;
    for (const step of run.steps) {
      assert.equal(seg.command(step.do), null, step.do);
      for (const h of HOSTS) {
        if (h === "stranger") continue;
        assert.deepEqual(modelTable(seg, h), step.tables[h], `${run.name}: ${h} after "${step.do}"`);
      }
    }
    // Frames sent in the same instant may be recorded in either order, so compare each kind of frame in turn.
    const by = (rows: [number, ...Row][]) => {
      const m = new Map<string, number[]>();
      for (const [t, ...r] of rows) m.set(r.join("|"), [...(m.get(r.join("|")) ?? []), t]);
      return m;
    };
    const mine = by(seg.frames.map((f) => [f.t / 1000, ...frameRow(f)]));
    const linux = by(run.frames);
    assert.deepEqual([...mine.keys()].sort(), [...linux.keys()].sort(), run.name);
    for (const [k, ts] of linux) {
      assert.equal(mine.get(k)!.length, ts.length, `${run.name}: how often ${k}`);
      ts.forEach((t, i) => {
        const late = t - mine.get(k)![i];
        assert.ok(late > -0.05 && late < 0.5, `${run.name}: ${k} at ${mine.get(k)![i]}, on Linux ${t}`);
      });
    }
  }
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

test("an unasked reply changes a table only where a row stands; a request to a host adds one", () => {
  const toLaptop = play("laptop ping far; stranger reply 10.0.0.1 is-at stranger to laptop");
  assert.equal(toLaptop.nodes.laptop.table.get("10.0.0.1")!.mac, mac("stranger"));
  const toPrinter = play("laptop ping printer; stranger reply 10.0.0.1 is-at stranger to printer");
  assert.equal(toPrinter.nodes.printer.table.has("10.0.0.1"), false);
  const asked = play("laptop ping printer; stranger ask printer claiming 10.0.0.1");
  assert.equal(asked.nodes.printer.table.get("10.0.0.1")!.mac, mac("stranger"));
});

test("the router's own probe undoes the lie", () => {
  const seg = play("laptop ping printer; laptop ping far; stranger reply 10.0.0.1 is-at stranger to laptop; wait 4");
  assert.equal(seg.nodes.laptop.table.get("10.0.0.1")!.mac, mac("router"));
});

test("a silent host: eight seconds of packets to the old card, then FAILED", () => {
  const seg = play("laptop ping printer; wait 50; printer off; laptop ping printer");
  const t0 = seg.now - seg.gap;
  seg.run(t0 + 8000);
  assert.notEqual(seg.nodes.laptop.table.get("10.0.0.9")!.state, "FAILED");
  seg.run(t0 + 8001);
  assert.equal(seg.nodes.laptop.table.get("10.0.0.9")!.state, "FAILED");
});

test("the 1 s lock keeps the first answer, the stranger's included", () => {
  const first = play("laptop ping far & stranger reply 10.0.0.1 is-at stranger to laptop");
  assert.equal(first.nodes.laptop.table.get("10.0.0.1")!.mac, mac("stranger"));
  assert.ok(first.notes.some((n) => /laptop keeps 10\.0\.0\.1/.test(n.text)));
});

test("a broadcast reply is not gratuitous unless it names its own card as target, so the lock holds", () => {
  const seg = new Segment();
  seg.gap = 50;
  seg.command("laptop ping far");
  seg.command("stranger reply 10.0.0.1 is-at stranger");
  assert.equal(seg.nodes.laptop.table.get("10.0.0.1")!.mac, mac("router"));
});

test("in the opening state every example does what its words say, and none is silent", () => {
  const opening = "laptop ping printer; laptop ping 198.51.100.7";
  for (const cmd of EXAMPLES) {
    const { seg, lines } = start(`${opening}; ${cmd}`);
    assert.ok(lines.at(-1)!.kind !== "cmd" && lines.at(-1)!.kind !== "error", cmd);
    if (cmd.startsWith("stranger reply")) assert.equal(seg.nodes.laptop.table.get("10.0.0.1")!.mac, mac("stranger"));
    if (cmd.startsWith("stranger ask")) assert.equal(seg.nodes.printer.table.get("10.0.0.1")!.mac, mac("stranger"));
  }
  const nothing = start(`${opening}; stranger reply 10.0.0.1 is-at stranger to printer`);
  assert.match(nothing.lines.map((l) => l.html).join(), /printer has no row for 10\.0\.0\.1/);
});

test("each phrase in the note leads to what its sentence says", () => {
  const note = readFileSync(new URL("../../../../../../../content/systems/networks/3-network/ARP.mdx", import.meta.url), "utf8");
  const said = Object.fromEntries([...note.matchAll(/<Try on="arp" do="([^"]+)">([^<]+)<\/Try>/g)].map((m) => [m[2], start(m[1]).seg]));
  const row = (words: string, h: Host, ip: string) => said[words].nodes[h].table.get(ip);
  assert.equal(Object.keys(said).length, 7);
  assert.equal(row("forged reply to the laptop", "laptop", "10.0.0.1")!.mac, mac("stranger"));
  assert.equal(row("reply to the printer", "printer", "10.0.0.1"), undefined);
  assert.equal(row("request for the printer's address", "printer", "10.0.0.1")!.mac, mac("stranger"));
  assert.equal(row("request for the printer's address", "laptop", "10.0.0.1")!.mac, mac("stranger"));
  assert.equal(row("A few seconds after the forged reply", "laptop", "10.0.0.1")!.mac, mac("router"));
  assert.equal(row("the stranger answers first", "laptop", "10.0.0.1")!.mac, mac("stranger"));
  assert.equal(row("the printer is switched off while its row is stale", "laptop", "10.0.0.9")!.state, "FAILED");
  assert.equal(row("belongs to no host", "laptop", "10.0.0.77")!.state, "FAILED");
});

test("the transcript runs in time order", () => {
  const { seg } = start("laptop ping 10.0.0.77; laptop ping printer; wait 9");
  for (let i = 1; i < seg.log.length; i++) assert.ok(seg.log[i].t >= seg.log[i - 1].t);
});

test("the router does not ask for itself, a stale row says stale once, an off host says so", () => {
  const seg = new Segment();
  assert.match(seg.command("router ping 8.8.8.8")!, /other card/);
  assert.equal(seg.frames.length, 0);
  assert.equal(tablesHtml(play("laptop ping printer; wait 46")).match(/stale/g)!.length, 4); // class and word, laptop and printer
  assert.match(tablesHtml(play("printer off")), /printer<\/b> <span[^>]*>off/);
});

test("a broadcast reply only makes an entry STALE; a unicast one to the asker makes it REACHABLE", () => {
  const bcast = play("laptop ping far; stranger reply 10.0.0.1 is-at stranger");
  assert.equal(bcast.nodes.laptop.table.get("10.0.0.1")!.state, "STALE");
  const uni = play("laptop ping far; stranger reply 10.0.0.1 is-at stranger to laptop");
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
