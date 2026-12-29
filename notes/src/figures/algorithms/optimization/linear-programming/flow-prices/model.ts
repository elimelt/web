// What max_flow_lp.py prints, with a place for each junction.
export const PIPES: [from: string, to: string, flow: number, room: number, price: number][] = [
  ["s", "a", 7, 10, 0], ["s", "b", 2, 5, 0], ["a", "b", 4, 4, 0], ["a", "c", 3, 3, 1],
  ["b", "d", 6, 6, 1], ["c", "t", 3, 9, 0], ["d", "c", 0, 5, 0], ["d", "t", 6, 8, 0],
];
export const AT: Record<string, [number, number]> = { s: [24, 90], a: [130, 24], b: [130, 156], c: [290, 24], d: [290, 156], t: [396, 90] };
