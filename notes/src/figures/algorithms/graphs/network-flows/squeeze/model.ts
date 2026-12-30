// A small flow network: pushes along paths, walls around the source, and the
// set of dots a search from s still reaches. No DOM.

export interface Arrow { from: string; to: string; cap: number }
export interface Step { i: number; back: boolean }

export const DOTS = ["s", "a", "b", "c", "d", "t"];
export const NET: Arrow[] = "sa7 sb7 ab6 ac6 ad7 bd5 ct7 dt7".split(" ").map((x) => ({ from: x[0], to: x[1], cap: Number(x.slice(2)) }));
export const NONE: number[] = NET.map(() => 0);

/** What still fits: forward, the unused capacity; backward, the flow that can be taken back. */
export const room = (flow: number[], s: Step): number => (s.back ? flow[s.i] : NET[s.i].cap - flow[s.i]);
export const start = (s: Step): string => (s.back ? NET[s.i].to : NET[s.i].from);
export const end = (s: Step): string => (s.back ? NET[s.i].from : NET[s.i].to);
export const tip = (path: Step[]): string => (path.length ? end(path[path.length - 1]) : "s");
export const visited = (path: Step[]): string[] => ["s", ...path.map(end)];

/** The steps that could extend a path: room left, and no dot twice. */
export function next(flow: number[], path: Step[], back: boolean): Step[] {
  const from = tip(path);
  const seen = visited(path);
  return NET.flatMap((_, i) => (back ? [false, true] : [false]).map((b) => ({ i, back: b }))).filter((s) => start(s) === from && !seen.includes(end(s)) && room(flow, s) > 0);
}

export const narrowest = (flow: number[], path: Step[]): number => Math.min(...path.map((s) => room(flow, s)));

export function push(flow: number[], path: Step[]): number[] {
  const n = narrowest(flow, path);
  return flow.map((f, i) => f + path.reduce((sum, s) => (s.i === i ? sum + (s.back ? -n : n) : sum), 0));
}

/** "sadt" as steps, walking an arrow backwards where no arrow points that way. */
export function route(dots: string): Step[] {
  return [...dots].slice(1).map((to, k) => {
    const i = NET.findIndex((a) => a.from === dots[k] && a.to === to);
    return i >= 0 ? { i, back: false } : { i: NET.findIndex((a) => a.from === to && a.to === dots[k]), back: true };
  });
}

export const pushAll = (routes: string[]): number[] => routes.reduce((flow, r) => push(flow, route(r)), NONE);

/** Every dot a search from s gets to. */
export function reached(flow: number[], back: boolean): string[] {
  const seen = ["s"];
  for (const u of seen) for (const s of (back ? [false, true] : [false]).flatMap((b) => NET.map((_, i) => ({ i, back: b })))) if (start(s) === u && room(flow, s) > 0 && !seen.includes(end(s))) seen.push(end(s));
  return DOTS.filter((d) => seen.includes(d));
}

export const value = (flow: number[]): number => NET.reduce((v, a, i) => v + (a.from === "s" ? flow[i] : a.to === "s" ? -flow[i] : 0), 0);

export interface Wall { caps: number[]; limit: number; out: number; back: number }

/** What a wall around the dots in `inside` lets through, and what crosses it now. */
export function wall(flow: number[], inside: string[]): Wall {
  const has = (d: string) => inside.includes(d);
  const w: Wall = { caps: [], limit: 0, out: 0, back: 0 };
  NET.forEach((a, i) => {
    if (has(a.from) && !has(a.to)) {
      w.caps.push(a.cap);
      w.limit += a.cap;
      w.out += flow[i];
    } else if (!has(a.from) && has(a.to)) w.back += flow[i];
  });
  return w;
}
