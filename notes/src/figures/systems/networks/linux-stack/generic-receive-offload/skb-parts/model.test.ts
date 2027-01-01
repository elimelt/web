import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { merged, type Stage } from "./model.ts";
import { partsHtml } from "./render.ts";

const file = "content/systems/networks/linux-stack/merging-packets-experiments/skb.jsonl";
const seen = readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l));

test("the parts and sizes are those recorded in the kernel", () => {
  const stage: Record<string, Stage> = { "out of GRO": "ip", "into TCP": "tcp", copy: "program" };
  let checked = 0;
  for (const s of seen) {
    if (!(s.at in stage)) continue;
    // By the copy, TCP has joined buffers again; count what is in this one.
    const packets = s.at === "copy" ? s.len / 1448 : s.k;
    const m = merged(packets, stage[s.at]);
    assert.deepEqual(
      [m.data, m.len, m.dataLen, m.truesize, m.frags[0], m.frags.length - 1, m.frags.slice(1).reduce((a, b) => a + b, 0)],
      [s.data, s.len, s.data_len, s.truesize, s.nr_frags, s.list, s.list_frags],
      JSON.stringify(s),
    );
    checked++;
  }
  assert.equal(checked, 11);
});

test("every sk_buff that stays has a block of its own", () => {
  const blocks = (packets: number) => partsHtml(packets, "ip").match(/class="sp-skb"/g)!.length;
  assert.deepEqual([1, 18, 19, 36, 37, 45].map(blocks), [1, 1, 2, 2, 3, 3]);
  assert.match(partsHtml(19, "ip"), /sk_buff of packet 19/);
});
