import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { EXITS, PACKETS, reads, walk } from "./model.ts";
import { COSTS, render, stateHtml, verdict } from "./render.ts";

const lab = new URL("../../../../../../../content/systems/networks/linux-stack/skipping-the-stack-experiments/", import.meta.url);
type Seen = Record<string, number> & { exit: string; probe: string };
const seen: Seen[] = readFileSync(new URL("seen.jsonl", lab), "utf8").trim().split("\n").map((l) => JSON.parse(l));

for (const exit of EXITS) {
  for (const packets of PACKETS) {
    test(`${exit}, ${packets}: the kernel counted the same`, () => {
      const w = walk(exit, packets);
      const k = seen.find((s) => s.probe === packets && s.exit === exit)!;
      const n = (key: string) => k[key] ?? 0;
      assert.equal(w.at.card, k.interface);
      assert.equal(w.at.tap, k.tap);
      assert.equal(w.at.ip, n("IpInReceives"));
      if (packets === "fragments") assert.equal(w.at.whole, n("IpReasmOKs"));
      assert.equal(w.waiting, n("IpReasmReqds") - 2 * n("IpReasmOKs"));
      assert.equal(w.at.udp, n("IpInDelivers"));
      assert.equal(w.damaged, n("UdpInCsumErrors"));
      assert.equal(w.at.queue, n("UdpInDatagrams"));
      if (reads(exit)) assert.equal(w.left, k.delivered);
      else assert.equal(k.delivered, 0);
    });
  }
}

test("merged packets are counted as a few large buffers at every stage after the driver", () => {
  const { at, left } = walk("recv_gro", "plain");
  assert.deepEqual([at.card, at.tap, at.ip, at.udp, at.queue, left], [100, 2, 2, 2, 2, 100]);
  assert.equal(stateHtml("recv_gro", "plain").match(/se-unit">merged</g)?.length, 5);
  assert.doesNotMatch(stateHtml("recv_gro", "fragments"), /se-unit">merged</);
});

test("the bars fade for packets they weren't measured with", () => {
  assert.doesNotMatch(render("recv", "plain"), /se-other/);
  assert.match(render("recv", "fragments"), /se-other/);
});

test("the bars are the medians of the recorded runs", () => {
  const summary = JSON.parse(readFileSync(new URL("summary.json", lab), "utf8"));
  for (const exit of EXITS) {
    const run = summary.ladder[exit];
    assert.deepEqual(COSTS[exit], { kernel: Math.round(run.kernel_ns), program: Math.round(run.program_ns) }, exit);
  }
});

test("every state renders, and says something different", () => {
  const all = EXITS.flatMap((e) => PACKETS.map((p) => stateHtml(e, p) + verdict(e, p)));
  assert.equal(new Set(all).size, all.length);
  assert.ok(!all.some((s) => /undefined|NaN/.test(s)));
  assert.match(render(), /XDP/);
});
