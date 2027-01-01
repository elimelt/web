import assert from "node:assert/strict";
import { test } from "node:test";
import runs from "../../../../../../../content/systems/networks/linux-stack/the-way-out-experiments/dql.json" with { type: "json" };
import { Dql } from "./dql.ts";

test("the port answers as the kernel's C file does on recorded random histories", () => {
  let checks = 0;
  for (const { ops, out } of runs) {
    let now = 1000000;
    const q = new Dql(now, 1000);
    const want = out.split(" ").map(Number);
    let i = 0;
    for (const op of ops.split(" ")) {
      const n = Number(op.slice(1));
      if (op[0] === "q") q.queued(n);
      if (op[0] === "t") now += n;
      if (op[0] === "c") {
        q.completed(n, now);
        assert.deepEqual([q.limit, q.avail], [want[i], want[i + 1]], `answer ${i / 2}`);
        i += 2;
        checks++;
      }
    }
    assert.equal(i, want.length);
  }
  assert.ok(checks > 2000, `${checks} answers`);
});
