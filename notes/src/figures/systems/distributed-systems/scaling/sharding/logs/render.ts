// Two groups' logs while shard 7 moves, once with ownership checked when a
// request arrives and once when its entry is applied.

type Cell = [string, string, string?];

const lane = (name: string, first: number, cells: (Cell | null)[]): string =>
  `<div class="sl-lane"><p>${name}</p><ol start="${first}">${cells.map((c) => (c ? `<li class="${c[2] ?? ""}"><code>${c[0]}</code><span>${c[1]}</span></li>` : `<li class="sl-none" aria-hidden="true"></li>`)).join("")}</ol></div>`;

export function render(): string {
  return `<div class="sl-case"><p class="sl-head">Ownership checked when the request arrives</p>
${lane("Group 1", 1, [["put x 1", "ok"], ["give 7", "sends x=1"], ["put x 2", "ok, but lost", "sl-bad"]])}
${lane("Group 2", 1, [null, ["take 7", "has x=1", "sl-moved"], ["get x", "1, not 2", "sl-bad"]])}</div>
<div class="sl-case"><p class="sl-head">Ownership checked when the log entry is applied</p>
${lane("Group 1", 1, [["put x 1", "ok"], ["give 7", "sends x=1"], ["put x 2", "ask again"]])}
${lane("Group 2", 1, [null, ["take 7", "has x=1", "sl-moved"], ["put x 2", "ok"], ["get x", "2"]])}</div>`;
}
