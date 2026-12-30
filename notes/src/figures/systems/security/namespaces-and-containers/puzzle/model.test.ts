import assert from "node:assert/strict";
import { test } from "node:test";
import recorded from "../../../../../../content/systems/security/namespaces-and-containers-experiments/commands.json" with { type: "json" };
import containers from "../../../../../../content/systems/security/namespaces-and-containers-experiments/containers.json" with { type: "json" };
import { line, look, parse, SHOWN } from "./model.ts";

const LETTERS = "mnuip";
const sets = Array.from({ length: 32 }, (_, b) => [...LETTERS].filter((_, i) => (b >> i) & 1).join(""));
/** The letters each command needs, from reading the kernel's checks; undefined: no letter helps. */
const NEEDS: Record<string, string | undefined> = {
  "hostname box": "u", "mount -t tmpfs none /mnt": "m", "mount -t proc proc /mnt": "mp", "mount --rbind /etc /mnt": "m",
  "nft add table inet t": "n", "echo 1 > /proc/sys/net/ipv4/ip_forward": "n", "python3 -m http.server 80 -b 0.0.0.0": "n",
  "echo 1000000 > /proc/sys/kernel/shmmax": "i", "chroot / id -u": "", "chown 0 mine": "",
};

test("each recorded result follows from the namespaces the command's object is in", () => {
  let checked = 0;
  for (const s of sets) {
    const run = recorded.runs[`-Ur${s}` as keyof typeof recorded.runs] as unknown as [number, string][];
    recorded.commands.forEach((c, i) => {
      const need = NEEDS[c];
      assert.equal(run[i][0] === 0, need !== undefined && [...need].every((l) => s.includes(l)), `${c} with ${s}`);
      checked++;
    });
  }
  assert.equal(checked, 640);
});

test("without a user namespace, uid 1000 can't make any other", () => {
  for (const s of sets.slice(1)) assert.equal(look({ user: false, letters: s }).refused, "Operation not permitted");
  assert.equal(look(parse("")).rows.filter((r) => r.ok).length, 0);
});

test("what the text says of the figure's states", () => {
  const works = (s: string) => look(parse(s)).rows.filter((r) => r.ok).map((r) => r.command);
  assert.deepEqual(works("Uru"), ["hostname box", "chown 0 mine"]);
  assert.ok(works("Urmp").includes("mount -t proc proc /mnt"));
  for (const s of sets.filter((x) => x.length < 2)) assert.ok(!works("Ur" + s).includes("mount -t proc proc /mnt"));
  const all = works("Urmnuip");
  assert.deepEqual(SHOWN.filter((c) => !all.includes(c)), ["echo box > /proc/sys/kernel/hostname", "mount -t ext4 ./disk /mnt", "cat /etc/shadow", "date -s now"]);
  assert.equal(recorded.commands.filter((c) => NEEDS[c] === undefined).length, 10);
  assert.equal(line(parse("Urpm")), "unshare -Urmp --fork");
});

test("what the text and its table say of containers", () => {
  const got = (run: keyof typeof containers.runs, c: string) => (containers.runs[run].commands as unknown as Record<string, [number, string]>)[c];
  const table: [string, boolean, boolean, boolean, boolean][] = [
    // command, Docker, Docker remapped, then both again with SYS_ADMIN
    ["hostname box", false, false, true, true],
    ["mount -t tmpfs none /mnt", false, false, true, true],
    ["mount -t ext4 ./disk /mnt", false, false, true, false],
    ["nft add table inet t", false, false, false, false],
    ["cat /etc/shadow", true, false, true, false],
    ["mknod null c 1 3", true, false, true, false],
    ["echo box > /proc/sys/kernel/hostname", false, false, false, false],
    ["date -s now", false, false, false, false],
  ];
  for (const [c, ...want] of table)
    assert.deepEqual((["docker", "docker, remapped", "docker + SYS_ADMIN", "docker + SYS_ADMIN, remapped"] as const).map((r) => got(r, c)[0] === 0), want, c);
  assert.match(got("docker", "echo box > /proc/sys/kernel/hostname")[1], /Read-only file system/);
  assert.equal(got("docker, /proc/sys writable", "echo box > /proc/sys/kernel/hostname")[0], 0);
  assert.equal(got("docker, /proc/sys writable", "echo 1 > /proc/sys/kernel/panic")[0], 0);
  assert.equal(got("docker, /proc/sys writable", "hostname box")[0], 1);
  assert.equal(containers.runs.docker["owner of /vol/new on the host"], 0);
  assert.equal(containers.runs["docker, remapped"]["owner of /vol/new on the host"], 100000);
});
