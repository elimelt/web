// Three recorded deletions on the kubelet's grid of relists. Times are ms after
// the delete request; the looks are counted back from the logged one that saw
// the sandbox dead. recorded.json comes from kubelet-and-runtimes-experiments/looks.py.

import recorded from "./recorded.json" with { type: "json" };

export interface Ending { looks: number[]; stopped: number; gone: number }
export interface Span { from: number; to: number; kind: "work" | "waiting" | "grace"; label?: string }

export const ENDINGS = recorded as Record<"exited" | "handles" | "ignores", Ending>;
export const FROM = -600;
export const TO = 3600;

const next = (e: Ending, t: number): number => e.looks.find((l) => l > t)!;

/** What fills the time. A step waits for a look newer than the step before it. */
export function spans(id: keyof typeof ENDINGS): Span[] {
  const e = ENDINGS[id];
  const last = next(e, e.stopped);
  const end: Span[] = [
    { from: e.stopped, to: last, kind: "waiting" },
    { from: last, to: e.gone, kind: "work" },
  ];
  if (id === "handles") return [{ from: 0, to: e.stopped, kind: "work" }, ...end];
  if (id === "ignores") return [{ from: 0, to: 3000, kind: "grace", label: "grace period" }, { from: 3000, to: e.stopped, kind: "work" }, ...end];
  const first = next(e, 0);
  return [{ from: 0, to: first, kind: "waiting" }, { from: first, to: e.stopped, kind: "work" }, ...end];
}
