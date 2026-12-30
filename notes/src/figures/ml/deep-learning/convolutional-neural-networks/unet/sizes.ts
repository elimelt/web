// Side of U-Net's maps, level by level (Ronneberger et al. 2015, figure 1):
// two 3x3 convolutions without padding take 4 pixels, pooling halves, the way
// up doubles.
export const LEVELS = 5;

export function sides(input = 572): { down: number[]; up: number[] } {
  const down = [input - 4];
  while (down.length < LEVELS) down.push(down.at(-1)! / 2 - 4);
  const up = [down.at(-1)!];
  while (up.length < LEVELS) up.push(up.at(-1)! * 2 - 4);
  return { down, up: up.slice(1) };
}
