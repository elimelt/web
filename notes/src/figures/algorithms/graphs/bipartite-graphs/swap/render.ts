// A path between two unmatched vertices, before and after its two kinds of
// edge are swapped. Thick edges are matched; shapes and colors are the sides.

export const COUNT = 6;
export const matched = (swapped: boolean): number[] =>
  Array.from({ length: COUNT - 1 }, (_, i) => i).filter((i) => i % 2 === (swapped ? 0 : 1));

const at = (i: number): [number, number] => [16 + i * 34, i % 2 ? 78 : 18];

function panel(swapped: boolean): string {
  const on = matched(swapped);
  const lines = Array.from({ length: COUNT - 1 }, (_, i) => {
    const [[x1, y1], [x2, y2]] = [at(i), at(i + 1)];
    return `<line${on.includes(i) ? ' class="sw-in"' : ""} x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }).join("");
  const dots = Array.from({ length: COUNT }, (_, i) => {
    const [x, y] = at(i);
    return i % 2 ? `<rect class="sw-orange" x="${x - 8}" y="${y - 8}" width="16" height="16" rx="2"/>` : `<circle class="sw-blue" cx="${x}" cy="${y}" r="9"/>`;
  }).join("");
  const says = swapped ? `After the swap: ${on.length} matched edges, and every vertex has one` : `Before the swap: ${on.length} matched edges, and the two ends of the path have none`;
  return `<div><svg viewBox="0 0 202 96" role="img" aria-label="${says}">${lines}${dots}</svg><p>${swapped ? "after" : "before"}: <b>${on.length}</b> matched</p></div>`;
}

export const render = (): string => `<div class="sw-row">${panel(false)}${panel(true)}</div>`;
