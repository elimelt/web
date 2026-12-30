import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { THREAD } from "../thread.ts";
import { ARRIVE, TOKEN, after, fooledAt } from "./model.ts";

test("the new log agrees with the old one exactly up to where it was promoted", () => {
  for (const f of ["near", "far"] as const) {
    for (let k = 0; k <= ARRIVE.length; k++) {
      const s = after(f, k);
      const same = s.log.filter((text, i) => text === THREAD[i]?.text).length;
      assert.equal(same, s.shared);
      assert.equal(s.lost.length, THREAD.length - same);
      // Let through while the entry it stands for is absent: the case to show.
      if (s.bare === "answers") assert.ok(!s.log.includes(THREAD[TOKEN - 1].text));
      assert.equal(s.dated, "refused");
    }
  }
});

test("the text's numbers", () => {
  assert.deepEqual(after("near", 0).lost, [9]);
  assert.deepEqual(after("far", 0).lost, [7, 8, 9]);
  assert.equal(fooledAt("near"), 1);
  assert.equal(fooledAt("far"), 3);
});

test("PostgreSQL did the same: the recorded run passes the old position with another row in it", () => {
  const dir = new URL("../../../../../../../content/systems/databases/distributed-data/ch5-replication-experiments/", import.meta.url);
  const out = readFileSync(new URL("positions-reuse.txt", dir), "utf8").split("\n");
  const token = out[out.indexOf("leader> select pg_current_wal_lsn();") + 1].trim();
  // The question takes two lines, and the answer stands under the second.
  const ask = out.indexOf(`   > >= '${token}';`);
  const again = out.indexOf(out[ask], ask + 1);
  assert.equal(out[ask + 1].trim(), "f");
  assert.equal(out[again + 1].trim(), "t");
  assert.ok(!out.slice(again).join().includes("home"));
  const end = out[out.length - 2].trim().split(/\s+/)[1];
  const lsn = (x: string) => x.split("/").map((h) => Number.parseInt(h, 16)).reduce((a, b) => a * 2 ** 32 + b);
  assert.ok(lsn(token) > lsn(end));
});
