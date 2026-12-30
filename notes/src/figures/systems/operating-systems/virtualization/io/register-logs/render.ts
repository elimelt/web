// One 4 KiB read on four disks: every register access that the guest's driver made, in order, as recorded.
// reads.json is the 25th of the 50 reads in io-experiments/registers.json; the test compares them.

import { esc } from "#lib/format.ts";
import data from "./reads.json" with { type: "json" };

export type Access = [op: string, name: string, at: string, value: string, size: number] | ["interrupt"];
export type Disk = "ide" | "ahci" | "nvme" | "virtio-blk";
export const READS = data as unknown as Record<Disk, Access[]>;

/** What each access is for, from Linux's drivers (libata-sff.c, ata_piix.c, libahci.c, nvme/host/pci.c, virtio_pci). */
export const MEANING: Record<Disk, string[]> = {
  ide: [
    "status", "select disk 0", "a pause", "status: ready",
    "features", "count: 8 sectors", "block, low byte", "block, next byte", "block, next byte", "block, top 4 bits", "status: ready",
    "where the buffer list is", "transfer engine", "direction: read", "command: read", "a pause", "transfer engine", "start",
    "did you interrupt?", "transfer engine", "stop", "a pause", "status: done", "status: done", "transfer status", "clear the interrupt",
  ],
  ahci: ["slot in use", "start the slot", "which port?", "what happened?", "clear that", "clear link changes", "slots still in use", "clear the port’s bit"],
  nvme: ["doorbell: request posted", "doorbell: answer taken"],
  "virtio-blk": ["doorbell: look at queue 0"],
};
const NAME: Record<Disk, string> = { ide: "IDE", ahci: "AHCI", nvme: "NVMe", "virtio-blk": "virtio" };

export const accesses = (d: Disk): number => READS[d].filter((a) => a[0] !== "interrupt").length;

function log(d: Disk): string {
  let i = 0;
  const rows = READS[d].map((a) => {
    if (a[0] === "interrupt") return `<li class="rl-int">interrupt</li>`;
    const [op, , , value] = a as [string, string, string, string];
    return `<li><b>${op}</b><span>${esc(MEANING[d][i++])}</span><code>${value.replace(/^0x/, "")}</code></li>`;
  });
  return `<section class="rl-${d}"><h4>${NAME[d]} <span>${accesses(d)}</span></h4><ol>${rows.join("")}</ol></section>`;
}

export const render = (): string => `<div class="rl-cols"><div>${log("ide")}</div><div>${log("ahci")}${log("nvme")}${log("virtio-blk")}</div></div>
<p class="rl-key">Everything the driver asked of the disk’s registers for one read, in order<span>, with the value in hexadecimal</span>. The count leaves out the interrupt.</p>`;
