// Three stills of one network: the first two pushes through the middle, and
// both pushes along the shortest paths. `pushes` does the sending; the stills only draw it.

type P = [number, number];
export const CAPS: Record<string, number> = { sa: 1000, sb: 1000, at: 1000, bt: 1000, ab: 1 };

/** Sends each route in turn, reverse arrows included, and returns what each push brought. */
export function pushes(routes: string[]): number[] {
  const room: Record<string, number> = { ...CAPS };
  return routes.map((r) => {
    const steps = [...r].slice(1).map((d, i) => [r[i], d]);
    const amount = Math.min(...steps.map(([u, v]) => room[u + v] ?? 0));
    for (const [u, v] of steps) {
      room[u + v] -= amount;
      room[v + u] = (room[v + u] ?? 0) + amount;
    }
    return amount;
  });
}

const AT: Record<string, P> = { s: [20, 75], a: [110, 20], b: [110, 130], t: [200, 75] };
const LABEL: Record<string, P> = { sa: [50, 34], sb: [50, 126], at: [172, 34], bt: [172, 126], ab: [122, 80] };
const R = 14;
const n = (x: number) => Number(x.toFixed(1));

function arrow(u: string, v: string, cls: string): string {
  const [p, q] = [AT[u], AT[v]];
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const [x, y] = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
  const at = (d: number, side = 0) => `${n(p[0] + x * d - y * side)} ${n(p[1] + y * d + x * side)}`;
  const end = len - R - 2;
  return `<g class="${cls}"><path class="dm-line" d="M${at(R)}L${at(end - 8)}"/><path class="dm-head" d="M${at(end)}L${at(end - 10, 6)}L${at(end - 10, -6)}z"/></g>`;
}

function still(routes: string[]): string {
  const on = routes.flatMap((r) => [...r].slice(1).map((d, i) => r[i] + d));
  const back = on.includes("ba");
  const arrows = Object.keys(CAPS).map((k) => (k === "ab" && back ? arrow("b", "a", "dm-on dm-back") : arrow(k[0], k[1], on.includes(k) ? "dm-on" : "")));
  const labels = Object.entries(CAPS).map(([k, c]) => `<text class="dm-num${k === "ab" ? " dm-mid" : ""}" x="${LABEL[k][0]}" y="${LABEL[k][1]}">${c.toLocaleString("en-US")}</text>`);
  const dots = Object.entries(AT).map(([d, [x, y]]) => `<circle cx="${x}" cy="${y}" r="${R}"/><text class="dm-dot" x="${x}" y="${y + 5}">${d}</text>`);
  return `<svg viewBox="0 0 220 150" aria-hidden="true">${arrows.join("")}${labels.join("")}${dots.join("")}</svg>`;
}

const path = (r: string) => `<i>${[...r].join(" ")}</i>`;

export function render(): string {
  const [first, second] = pushes(["sabt", "sbat"]);
  const [left, right] = pushes(["sat", "sbt"]);
  const big = left.toLocaleString("en-US");
  const items = [
    [still(["sabt"]), `First push, ${path("sabt")}: ${first} unit`],
    [still(["sbat"]), `Second push, ${path("sbat")}, with the middle edge reversed: ${second} unit`],
    [still(["sat", "sbt"]), `Shortest paths, ${path("sat")} and ${path("sbt")}: ${left === right ? `${big} units each` : ""}`],
  ];
  return items.map(([svg, text]) => `<div class="dm-still">${svg}<p>${text}</p></div>`).join("");
}
