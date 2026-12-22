// Checks the UDP lookup model against deliveries recorded from Linux 6.18 on
// loopback (UDP-udp-demux/record.py beside the UDP note): 400 random socket
// tables, 5,600 datagrams. Every bind result must match, and every datagram
// must reach the recorded socket, or no socket. Where a SO_REUSEPORT group
// decides, the kernel's hash is keyed with a boot-time secret, so the test
// requires the recorded socket to be one of the group's candidates and each
// flow to stay on one socket.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/udp-demux/model.ts");
const r = await load("components/udp-demux/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const rec = JSON.parse(
  readFileSync(path.join(here, "../../../../content/systems/networks/4-transport/UDP-udp-demux/fixtures.json"), "utf8"),
);

const ep = ([addr, port]) => ({ addr, port });

function worldFor(trial) {
  const locals = new Map();
  trial.rows.forEach((row) => {
    if (row.peer !== null && row.addr === "0.0.0.0" && row.local) locals.set(row.peer, row.local);
  });
  return {
    hosts: rec.hosts,
    ports: rec.ports,
    peers: rec.peers.map(ep),
    senders: rec.senders.map(ep),
    route: (peer) => locals.get(peer) ?? "127.0.0.1",
  };
}

test("the recording covers every outcome", () => {
  const hows = new Set();
  for (const trial of rec.trials) {
    const world = worldFor(trial);
    const { deliveries } = m.run(trial.rows, trial.grams.map((g) => m.toGram(world, g)), world);
    for (const d of deliveries) hows.add(`${d.how}/${d.phase}`);
  }
  for (const h of ["four-tuple/specific", "score/specific", "score/wildcard", "reuseport/specific", "reuseport/wildcard", "none/null"])
    assert.ok(hows.has(h), h);
});

test("bind results and local addresses match the kernel", () => {
  for (const trial of rec.trials) {
    const world = worldFor(trial);
    const table = m.build(trial.rows, world);
    trial.rows.forEach((row, i) => {
      assert.equal(table.socks[i].bind, row.bind, JSON.stringify(trial.rows));
      if (row.bind === "ok") assert.equal(table.socks[i].rcv, row.local);
    });
  }
});

test("every datagram reaches the socket the kernel chose", () => {
  let exact = 0;
  let grouped = 0;
  for (const trial of rec.trials) {
    const world = worldFor(trial);
    const { deliveries } = m.run(trial.rows, trial.grams.map((g) => m.toGram(world, g)), world);
    const flows = new Map();
    trial.grams.forEach((g, k) => {
      const d = deliveries[k];
      const what = `${JSON.stringify(trial.rows)} datagram ${k}`;
      if (d.how === "reuseport") {
        assert.ok(d.candidates.includes(g.to), what);
        assert.ok(d.candidates.includes(d.to), what);
        const flow = `${g.src}|${g.dst}|${g.port}`;
        if (flows.has(flow)) assert.equal(flows.get(flow), g.to, `flow stays on one socket: ${what}`);
        flows.set(flow, g.to);
        grouped++;
      } else {
        assert.equal(d.to, g.to, what);
        exact++;
      }
    });
  }
  assert.ok(exact > 4000 && grouped > 300, `${exact} exact, ${grouped} by group`);
});

test("the opening table shows each rule", () => {
  const world = m.WORLD;
  const { deliveries } = m.run(m.PRESET.rows, m.PRESET.grams.map((g) => m.toGram(world, g)), world);
  assert.deepEqual(
    deliveries.map((d) => [d.to, d.how, d.phase]),
    [
      [2, "four-tuple", "specific"],
      [1, "score", "specific"],
      [0, "score", "wildcard"],
      [deliveries[3].to, "reuseport", "wildcard"],
      [deliveries[4].to, "reuseport", "wildcard"],
      [null, "none", null],
    ],
  );
  assert.ok([3, 4].includes(deliveries[3].to) && [3, 4].includes(deliveries[4].to));
});

test("reciprocal_scale spreads hashes evenly", () => {
  const counts = [0, 0, 0];
  for (let i = 0; i < 3000; i++) counts[m.reciprocalScale(m.flowHash("10.0.0.1", 53, `192.0.2.${i % 250}`, 1000 + i), 3)]++;
  for (const c of counts) assert.ok(c > 850 && c < 1150, counts.join(","));
});

test("render draws the finished figure with every control disabled", () => {
  const html = r.render({});
  assert.match(html, /<figure class="udp-demux"/);
  assert.ok(!/<(select|button|input)(?![^>]*disabled)[^>]*>/.test(html), "every control starts disabled");
  assert.match(html, /ICMP port unreachable/);
  assert.equal((html.match(/class="udp-demux-sock[ "]/g) || []).length, m.PRESET.rows.length);
});
