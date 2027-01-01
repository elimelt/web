// Where the parts of a small operating system run, what one read of the disk
// costs in that arrangement, and what one wrong address can overwrite.
// The processor checks a store against the page table in use; the disk's own
// writes are checked only by an IOMMU.

export const PARTS = ["program", "fs", "driver", "net"] as const;
export type Part = (typeof PARTS)[number];
export type Movable = Exclude<Part, "program">;
export type Region = Part | "core";
export type Space = Part | "kernel";
export type Reach = "pointer" | "disk" | null;

export const REGIONS: readonly Region[] = [...PARTS, "core"];
export const MOVABLE: readonly Movable[] = ["fs", "driver", "net"];

export interface State {
  /** The parts that run in a process of their own. */
  out: readonly Movable[];
  iommu: boolean;
  bug: Part;
}

export const START: State = { out: ["driver"], iommu: true, bug: "driver" };

export const space = (s: State, part: Part): Space => (part === "program" || s.out.includes(part) ? part : "kernel");

export interface Step {
  /** What the processor runs. */
  in: Space;
  /** The parts whose code runs here, none for a bare message through the kernel. */
  runs: Part[];
  /** True when the kernel loads another process's page table before it leaves. */
  switches: boolean;
}

/** One read of a block that is not in memory: program, file system, driver and back. */
export function read(s: State): Step[] {
  const steps: Step[] = [{ in: "program", runs: ["program"], switches: false }];
  const last = () => steps[steps.length - 1];
  let loaded: Space = "program";
  // Kernel code runs in the address space of the process that called it.
  let home: Space = "program";
  const visit = (part: Part) => {
    const to = space(s, part);
    const table: Space = to === "kernel" ? home : to;
    if (last().in !== "kernel" && last().in !== to) steps.push({ in: "kernel", runs: [], switches: false });
    if (table !== loaded) {
      last().switches = true;
      loaded = table;
    }
    if (last().in !== to) steps.push({ in: to, runs: [part], switches: false });
    else if (!last().runs.includes(part)) last().runs.push(part);
  };
  visit("fs");
  home = space(s, "fs") === "kernel" ? "program" : "fs";
  visit("driver");
  visit("fs");
  visit("program");
  return steps;
}

export const switches = (steps: Step[]): number => steps.filter((s) => s.switches).length;
/** Every stay in the kernel begins with one entry from a process. */
export const entries = (steps: Step[]): number => steps.filter((s) => s.in === "kernel").length;

/** What the bug can overwrite, and by which way. */
export function reach(s: State): Record<Region, Reach> {
  const from = space(s, s.bug);
  const disk = s.bug === "driver" && !s.iommu;
  return Object.fromEntries(
    REGIONS.map((r) => {
      const at: Space = r === "core" ? "kernel" : space(s, r);
      return [r, from === "kernel" || from === at ? "pointer" : disk ? "disk" : null];
    }),
  ) as Record<Region, Reach>;
}

/** "fs driver iommu bug:net", in any order. */
export function parse(text: string): State {
  const words = text.split(/\s+/);
  const bug = words.find((w) => w.startsWith("bug:"))?.slice(4) as Part | undefined;
  return { out: MOVABLE.filter((p) => words.includes(p)), iommu: words.includes("iommu"), bug: bug ?? "driver" };
}
