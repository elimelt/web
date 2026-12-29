import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { MEANING, READS, accesses, type Disk } from "./render.ts";

const recorded = JSON.parse(readFileSync(new URL("../../../../../../../content/systems/operating-systems/virtualization/io-experiments/registers.json", import.meta.url), "utf8"));

test("the logs are the recorded ones, and every one of the 50 reads had that many accesses", () => {
  for (const d of Object.keys(READS) as Disk[]) {
    assert.deepEqual(READS[d], recorded.disks[d].read_25);
    assert.deepEqual(recorded.disks[d].accesses_per_read, { [accesses(d)]: 50 });
    assert.deepEqual(recorded.disks[d].interrupts_per_read, { 1: 50 });
    assert.equal(MEANING[d].length, accesses(d));
  }
  assert.deepEqual((["ide", "ahci", "nvme", "virtio-blk"] as Disk[]).map(accesses), [26, 8, 2, 1]);
});

test("half of the IDE accesses are reads, and four of its writes carry the block number", () => {
  const ide = READS.ide.filter((a) => a[0] !== "interrupt");
  assert.equal(ide.filter((a) => a[0] === "read").length, 13);
  const at = MEANING.ide.flatMap((m, i) => (m.startsWith("block") ? [Number(ide[i][3])] : []));
  assert.equal(at[0] | (at[1] << 8) | (at[2] << 16) | ((at[3] & 15) << 24), ((4096 * 977 * 25) % (60 << 20)) / 512);
});
