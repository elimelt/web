// Where the routers stand on a map of 320 by 192: placed by hand, close to the
// real map, with each name where no link runs.
export const XY: [number, number][] = [[24, 24], [16, 96], [38, 150], [104, 92], [160, 92], [158, 166], [226, 152], [214, 96], [204, 40], [274, 104], [296, 48]];
export const R = 11;
const NAME: [number, number, "start" | "middle" | "end"][] = [[39, 21, "start"], [30, 87, "start"], [38, 171, "middle"], [104, 113, "middle"], [160, 77, "middle"], [158, 187, "middle"], [226, 173, "middle"], [215, 118, "end"], [204, 25, "middle"], [266, 125, "start"], [313, 33, "end"]];

export function nameSvg(v: number, name: string, cls: string): string {
  const [x, y, anchor] = NAME[v];
  return `<text class="${cls}" x="${x}" y="${y}" text-anchor="${anchor}">${name}</text>`;
}
