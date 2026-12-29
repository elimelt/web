import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { EXITS, PACKETS, reads, walk } from "./model.ts";
import { MERGED, cost, render, stateHtml, verdict } from "./render.ts";

const lab = new URL("../../../../../../../content/systems/networks/linux-stack/skipping-the-stack-experiments/", import.meta.url);
type Seen = Record<string, number> & { exit: string; probe: string };
const seen: Seen[] = readFileSync(new URL("seen.jsonl", lab), "utf8").trim().split("\n").map((l) => JSON.parse(l));

for (const exit of EXITS) {
  for (const packets of PACKETS) {
    test(`${exit}, ${packets}: the kernel counted the same`, () => {
      const w = walk(exit, packets);
      const k = seen.find((s) => s.probe === packets && s.exit === (exit))!;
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

test("merged packets were counted as a few large ones", () => {
  const k: Seen = JSON.parse(readFileSync(new URL("seen-merged.jsonl", lab), "utf8").split("\n")[0]);
  assert.deepEqual([k.tap, k.IpInReceives, k.delivered], [MERGED, MERGED, 100]);
});

test("the bars are the medians of the recorded runs", () => {
  const summary = JSON.parse(readFileSync(new URL("summary.json", lab), "utf8"));
  for (const exit of EXITS) {
    for (const apart of reads(exit) ? [false, true] : [false]) {
      const run = summary.ladder[exit + (apart ? "_other_cpu" : "")];
      assert.deepEqual(cost(exit, apart), { ...cost(exit, apart), kernel: Math.round(run.kernel_ns), program: Math.round(run.program_ns) }, exit);
    }
  }
});

test("every state renders, and says something different", () => {
  const all = EXITS.flatMap((e) => PACKETS.map((p) => stateHtml(e, p) + verdict(e, p)));
  assert.equal(new Set(all).size, all.length);
  assert.ok(!all.some((s) => /undefined|NaN/.test(s)));
  assert.match(render(), /XDP/);
});
