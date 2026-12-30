// Four recorded logs, and which of their records are sent if each is sent once
// it is so many operations old. Written by waiting.py; the test recomputes it.

import data from "../../../../../../../content/systems/distributed-systems/replication-and-consistency/disconnected-operation-experiments/waiting.json" with { type: "json" };

export const WAITS = data.waits;
export const LAST = WAITS.length - 1;
export const LOGS = [
  { key: "edit", name: "vim, 18 saves" },
  { key: "build", name: "make, a build and two rebuilds" },
  { key: "git", name: "Git, five commits" },
  { key: "pip", name: "pip, one install" },
] as const;

export interface Row {
  key: string;
  name: string;
  records: number;
  sent: number;
  /** Stretches of sent records, as [first, length]. */
  bars: [number, number][];
}

export function rows(step: number): Row[] {
  return LOGS.map(({ key, name }) => {
    const { records, sent, runs } = data.logs[key];
    const bars: [number, number][] = [];
    let at = 0;
    runs[step].forEach((n: number, i: number) => {
      if (i % 2 === 0 && n) bars.push([at, n]);
      at += n;
    });
    return { key, name, records, sent: sent[step], bars };
  });
}

export const waitText = (step: number): string => (step === 0 ? "sent at once" : step === LAST ? "sent when back online" : `sent after ${WAITS[step]} more operations`);
