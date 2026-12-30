// The five commands of the pipeline, as they behave with LC_ALL=C.
// model.test.ts compares them with the real awk, sort, uniq and head.

export interface Setup {
  /** Which field awk prints, 1 to 7. */
  field: number;
  /** Stages left out, by index: 1 sort, 2 uniq, 3 sort -r -n, 4 head. */
  out: number[];
}

const byBytes = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export const awk = (lines: string[], field: number): string[] => lines.map((l) => l.split(" ")[field - 1]);
export const sort = (lines: string[]): string[] => [...lines].sort(byBytes);

/** uniq -c, without the spaces the real one pads the count with. */
export function uniqC(lines: string[]): string[] {
  const out: string[] = [];
  let n = 0;
  lines.forEach((l, i) => {
    n++;
    if (l !== lines[i + 1]) {
      out.push(`${n} ${l}`);
      n = 0;
    }
  });
  return out;
}

/** The number a line starts with, 0 if there is none, as sort -n reads it. */
const num = (l: string): number => Number(/^\s*-?\d+(\.\d+)?/.exec(l)?.[0] ?? 0);

/** sort -r -n: by number, equal numbers by the whole line, and all of it reversed. */
export const sortRN = (lines: string[]): string[] => [...lines].sort((a, b) => num(b) - num(a) || byBytes(b, a));

/** The text after each of the five stages. A stage left out passes its input on. */
export function run(log: string[], s: Setup): string[][] {
  const stages = [(l: string[]) => awk(l, s.field), sort, uniqC, sortRN, (l: string[]) => l.slice(0, 5)];
  let text = log;
  return stages.map((f, i) => (text = s.out.includes(i) ? text : f(text)));
}

/** The key a line is about: the line itself, or what follows uniq's count. */
export const keyOf = (line: string): string => line.split(" ").at(-1)!;
