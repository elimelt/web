// A recorded loop of machine code, as rows and the jumps between them.

export interface Row {
  /** The instruction, or the last label before it. */
  code: string;
  label?: string;
}
export interface Jump {
  from: number;
  to: number;
}
export interface Loop {
  rows: Row[];
  jumps: Jump[];
}

export function parse(lines: string[]): Loop {
  const rows: Row[] = [];
  let label: string | undefined;
  for (const line of lines) {
    if (line.endsWith(":")) label = line.slice(0, -1);
    else {
      rows.push({ code: line.replace("QWORD PTR ", ""), label });
      label = undefined;
    }
  }
  const jumps = rows.flatMap((r, from) => {
    const target = /^j\w+ (\S+)$/.exec(r.code)?.[1];
    return target ? [{ from, to: rows.findIndex((x) => x.label === target) }] : [];
  });
  return { rows, jumps };
}

/** A jump forwards inside the loop skips something, so it depends on the element. */
export const guesses = (l: Loop): boolean => l.jumps.some((j) => j.to > j.from);
