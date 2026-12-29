// Which parts of the machine each kind of instruction passes through, and how
// long that takes when one clock cycle covers all of it, and one part each.
export interface Part {
  name: string;
  ps: number;
}
export const DELAY = { memory: 200, alu: 200, register: 100 };
const fetch: Part = { name: "fetch", ps: DELAY.memory };
const read: Part = { name: "read", ps: DELAY.register };
const calc: Part = { name: "ALU", ps: DELAY.alu };
const memory: Part = { name: "memory", ps: DELAY.memory };
const back: Part = { name: "write", ps: DELAY.register };

export const PATHS: [string, Part[]][] = [
  ["bne", [fetch, read, calc]],
  ["add", [fetch, read, calc, back]],
  ["sw", [fetch, read, calc, memory]],
  ["lw", [fetch, read, calc, memory, back]],
];
export const time = (p: Part[]): number => p.reduce((n, s) => n + s.ps, 0);
export const LONGEST = Math.max(...PATHS.map(([, p]) => time(p)));
export const CYCLE = Math.max(...Object.values(DELAY));
