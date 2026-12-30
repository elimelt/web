// The network of max_flow_lp.py: the flow and the prices it prints, a place for
// each junction, and what the largest flow becomes when one pipe is widened.

export const PIPES: [from: string, to: string, flow: number, room: number, price: number][] = [
  ["s", "a", 7, 10, 0], ["s", "b", 2, 5, 0], ["a", "b", 4, 4, 0], ["a", "c", 3, 3, 1],
  ["b", "d", 6, 6, 1], ["c", "t", 3, 9, 0], ["d", "c", 0, 5, 0], ["d", "t", 6, 8, 0],
];
export const AT: Record<string, [number, number]> = { s: [24, 90], a: [130, 24], b: [130, 156], c: [290, 24], d: [290, 156], t: [396, 90] };

export interface State {
  /** The pipe that has room for one more, or -1. */
  wide: number;
  /** The pipes whose price is known, because they were widened once. */
  tried: number[];
}
export const START: State = { wide: -1, tried: [] };
export const ALL: State = { wide: -1, tried: PIPES.flatMap((p, i) => (p[4] ? [i] : [])) };

export const press = (s: State, i: number): State => ({
  wide: s.wide === i ? -1 : i,
  tried: s.tried.includes(i) ? s.tried : [...s.tried, i],
});

/** Both pipes of the smallest cut have been found. */
export const cutFound = (s: State): boolean => PIPES.every((p, i) => !p[4] || s.tried.includes(i));

/** A largest flow once pipe `wide` has room for one more: the old one, with
 * one unit pushed along the shortest path that still has room, if any. */
export function largest(wide: number): { flow: number[]; room: number[]; total: number } {
  const flow = PIPES.map((p) => p[2]), room = PIPES.map((p, i) => p[3] + +(i === wide));
  const came: Record<string, [pipe: number, by: 1 | -1]> = {}, queue = ["s"];
  for (const v of queue)
    PIPES.forEach(([u, w], i) => {
      if (u === v && flow[i] < room[i] && w !== "s" && !came[w]) (came[w] = [i, 1]), queue.push(w);
      if (w === v && flow[i] > 0 && u !== "s" && !came[u]) (came[u] = [i, -1]), queue.push(u);
    });
  for (let v = "t"; came.t && v !== "s"; ) {
    const [i, by] = came[v];
    flow[i] += by;
    v = PIPES[i][by === 1 ? 0 : 1];
  }
  return { flow, room, total: PIPES.reduce((sum, [u], i) => sum + (u === "s" ? flow[i] : 0), 0) };
}
