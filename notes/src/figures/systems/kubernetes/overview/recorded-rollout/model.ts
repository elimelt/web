// The recorded rolling update of three pods, as intervals to draw.

export interface Timeline {
  /** [ms after kubectl's patch, spec.replicas], for each ReplicaSet. */
  sizes: Record<"old" | "new", [number, number][]>;
  pods: { set: "old" | "new"; created: number | null; ready: number | null; deleted: number | null; gone: number | null }[];
}

/** Pods that are Ready and not being deleted, after each change. */
export function readyOverTime(t: Timeline): [number, number][] {
  const at = (ms: number) => t.pods.filter((p) => (p.created === null || (p.ready !== null && p.ready <= ms)) && (p.deleted === null || p.deleted > ms)).length;
  const times = [0, ...t.pods.flatMap((p) => [p.ready, p.deleted]).filter((x) => x !== null)].sort((a, b) => a - b);
  return times.map((ms) => [ms, at(ms)]);
}
