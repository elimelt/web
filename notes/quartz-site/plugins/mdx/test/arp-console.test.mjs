// Checks the ARP console's neighbor state machine against a separate Python
// implementation of the same Linux rules (content/.../ARP-arp-console/
// reference.py, output committed as scripts.json): after every command of
// every script, the frames sent and every host's table must match.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/arp-console/model.ts");
const ref = JSON.parse(
  readFileSync(new URL("../../../../content/systems/networks/3-network/ARP-arp-console/scripts.json", import.meta.url), "utf8"),
);

const frameRow = (f) => [f.t, f.from, f.to, f.arp ? f.arp.op : 0, f.arp ? f.arp.spa : f.ip.src, f.arp ? f.arp.tpa : f.ip.dst];
const tables = (lan) => Object.fromEntries(m.HOSTS.map((h) => [h, lan.table(h).map((e) => [e.ip, e.mac, e.state])]));

test("every script matches the Python reference frame for frame and table for table", () => {
  assert.equal(ref.length, 7);
  for (const s of ref) {
    const lan = new m.Lan();
    for (const step of s.steps) {
      const before = lan.frames.length;
      assert.equal(lan.command(step.cmd), null, step.cmd);
      assert.deepEqual(lan.frames.slice(before).map(frameRow), step.frames, `${s.script} :: ${step.cmd}`);
      assert.deepEqual(tables(lan), step.tables, `${s.script} :: ${step.cmd}`);
    }
    assert.deepEqual(Object.fromEntries(m.HOSTS.map((h) => [h, lan.hosts[h].reach])), s.reach, "reachable times after the last redraw");
  }
});

test("reachable time is drawn from [15, 45) s and redrawn every 300 s", () => {
  const lan = new m.Lan(3);
  const seen = new Set();
  for (let k = 0; k < 40; k++) {
    for (const h of m.HOSTS) {
      const r = lan.hosts[h].reach;
      assert.ok(r >= 15000 && r < 45000, String(r));
      seen.add(r);
    }
    lan.run(lan.now + 300000);
  }
  assert.ok(seen.size > 150);
});

test("a first ping: one broadcast, one unicast reply, and the target learns the requester as STALE", () => {
  const lan = new m.Lan();
  lan.command("A ping C");
  const [req, rep] = lan.frames;
  assert.equal(req.to, "all");
  assert.equal(req.dstMac, m.BROADCAST);
  assert.equal(rep.to, "A");
  assert.equal(rep.arp.op, 2);
  assert.equal(lan.hosts.A.table.get("10.0.0.9").state, "REACHABLE");
  // B saw the broadcast but had no entry for A, so it learned nothing.
  assert.equal(lan.hosts.B.table.size, 0);
  // C used its STALE entry to answer the ping, which moved it to DELAY.
  assert.equal(lan.hosts.C.table.get("10.0.0.2").state, "DELAY");
});

test("an unanswered address: three broadcasts 1 s apart, then FAILED", () => {
  const lan = new m.Lan();
  lan.command("A ping 10.0.0.77");
  lan.command("wait 5");
  const reqs = lan.frames.filter((f) => f.arp && f.arp.tpa === "10.0.0.77");
  assert.deepEqual(reqs.map((f) => f.t), [0, 1000, 2000]);
  assert.ok(reqs.every((f) => f.to === "all"));
  assert.equal(lan.hosts.A.table.get("10.0.0.77").state, "FAILED");
});

test("a forged reply poisons only hosts that already hold an entry for the address", () => {
  const lan = new m.Lan();
  lan.command("A ping 198.51.100.7"); // A learns the router
  lan.command("wait 2");
  lan.command("M reply 10.0.0.1 is-at M");
  lan.command("M reply 10.0.0.1 is-at M to C");
  assert.equal(lan.hosts.A.table.get("10.0.0.1").mac, m.macOf("M"));
  assert.equal(lan.hosts.B.table.has("10.0.0.1"), false);
  assert.equal(lan.hosts.C.table.has("10.0.0.1"), false);
  // A broadcast reply sets STALE; a unicast one to the victim sets REACHABLE.
  assert.equal(lan.hosts.A.table.get("10.0.0.1").state, "STALE");
  const fresh = new m.Lan();
  fresh.command("A ping 198.51.100.7");
  fresh.command("wait 2");
  fresh.command("M reply 10.0.0.1 is-at M to A");
  assert.equal(fresh.hosts.A.table.get("10.0.0.1").state, "REACHABLE");
});

test("the 1 s lock time keeps a just-confirmed address", () => {
  const lan = new m.Lan();
  lan.command("A ping 198.51.100.7");
  // The router's reply arrived at 1 ms; this forged one arrives at 1.001 s.
  lan.command("M reply 10.0.0.1 is-at M to A");
  assert.equal(lan.hosts.A.table.get("10.0.0.1").mac, m.macOf("R"));
  lan.command("M reply 10.0.0.1 is-at M to A");
  assert.equal(lan.hosts.A.table.get("10.0.0.1").mac, m.macOf("M"));
});

test("render returns the finished figure with its controls disabled", async () => {
  const { render, EXAMPLES } = await load("components/arp-console/render.ts");
  const html = render({});
  assert.match(html, /^<figure class="arp-console" data-script="A ping C">/);
  const controls = html.match(/<(button|input|select)\b[^>]*>/g);
  assert.equal(controls.length, 3 + EXAMPLES.length);
  for (const c of controls) assert.match(c, /\sdisabled/, c);
  assert.match(html, /arp-console-st-reachable/);
  assert.match(html, /who-has 10\.0\.0\.9 \(broadcast\)/);
  assert.equal((html.match(/class="arp-console-card"/g) ?? []).length, 5);
  assert.match(render({ script: "A ping C; wait 40" }), /arp-console-st-stale/);
});
