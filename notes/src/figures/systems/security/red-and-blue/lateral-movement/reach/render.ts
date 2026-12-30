import { CHANGES, counts, MACHINES, NAME, reach, start, story, VISITS, type Kind, type Machine, type State } from "./model.ts";

type XY = [number, number];
interface Layout { cols: number; rows: number; at: (m: Machine, i: number) => XY; heads: Record<Kind, XY> }
// Columns and rows count tiles. Each group's heading stands above its first row.
const HEAD = 0.34;
const DESK: Layout = {
  cols: 8.95,
  rows: 4 + HEAD,
  at: (m, i) => (m.kind === "laptop" ? [i % 5, HEAD + Math.floor(i / 5)] : m.kind === "admin" ? [5.5, HEAD + 1 + i] : [7 + (i % 2), HEAD + Math.floor(i / 2)]),
  heads: { laptop: [0, 0], admin: [5.5, 1], server: [7, 0] },
};
const PHONE: Layout = {
  cols: 5,
  rows: 7.2 + 3 * HEAD,
  at: (m, i) => (m.kind === "laptop" ? [i % 5, HEAD + Math.floor(i / 5)] : m.kind === "admin" ? [i, 4.1 + 2 * HEAD] : [i % 4, 5.2 + 3 * HEAD + Math.floor(i / 4)]),
  heads: { laptop: [0, 0], admin: [0, 4.1 + HEAD], server: [0, 5.2 + 2 * HEAD] },
};
const index = new Map<string, number>();
for (const k of ["laptop", "admin", "server"]) MACHINES.filter((m) => m.kind === k).forEach((m, i) => index.set(m.id, i));

const pc = (n: number) => `${+(100 * n).toFixed(2)}%`;
const place = ([dx, dy]: XY, [px, py]: XY) =>
  `--x:${pc(dx / DESK.cols)};--y:${pc(dy / DESK.rows)};--px:${pc(px / PHONE.cols)};--py:${pc(py / PHONE.rows)}`;
const hundred = (n: number) => Math.round(100 * n);
const TILE: XY = [0.45, 0.42];

function lines(s: State, l: Layout, name: string): string {
  const at = (m: Machine): XY => {
    const [x, y] = l.at(m, index.get(m.id)!);
    return [x + TILE[0], y + TILE[1]];
  };
  const drawn = [...reach(s.start, s.on)].flatMap(([id, f]) => {
    if (!f) return [];
    const [a, b] = [at(f.from), at(MACHINES.find((m) => m.id === id)!)];
    return `<path class="s${Math.min(f.step, 3)}" d="M${a.map(hundred).join(" ")}L${b.map(hundred).join(" ")}"/>`;
  });
  return `<div class="net ${name}"><svg viewBox="0 0 ${hundred(l.cols)} ${hundred(l.rows)}" preserveAspectRatio="none" aria-hidden="true">${drawn.join("")}</svg></div>`;
}

const HEADS: Record<Kind, string> = { laptop: "Staff laptops", admin: "Administrators", server: "Servers" };
const box = '<svg class="box" viewBox="0 0 14 14" aria-hidden="true"><path d="M1 1H13V13H1Z"/><path class="tick" d="M3.5 7.5 6 10 10.5 4.5"/></svg>';

export function render(s: State, off = false): string {
  const got = reach(s.start, s.on);
  const n = counts(s.on);
  const dis = off ? " disabled" : "";
  const name = MACHINES.find((m) => m.id === s.start)!.name;
  const tiles = MACHINES.map((m) => {
    const f = got.get(m.id);
    const held = f === undefined ? "" : f === null ? " lost" : ` held s${Math.min(f.step, 3)}`;
    const guest = s.on.includes("visits") ? undefined : VISITS[m.id];
    const i = index.get(m.id)!;
    const r = n.each.get(m.id)!;
    const label = `${m.name}${guest ? `, with an open session of ${NAME[guest]}` : ""}: reaches ${r}. ${f === null ? "Starting point." : f ? "Reached." : "Not reached."}`;
    return `<button type="button" class="m${held}" data-start="${m.id}" aria-pressed="${f === null}" aria-label="${label}" style="${place(DESK.at(m, i), PHONE.at(m, i))}"${dis}><div><span>${m.short}</span><b>${r}</b>${f === null ? "<i>start</i>" : guest ? `<i>${NAME[guest]}</i>` : ""}</div></button>`;
  }).join("");
  const heads = (Object.keys(HEADS) as Kind[]).map((k) => `<span class="h" style="${place(DESK.heads[k], PHONE.heads[k])}">${HEADS[k]}</span>`).join("");
  const changes = CHANGES.map((c) => {
    const on = s.on.includes(c.id);
    return `<li><button type="button" class="c" data-change="${c.id}" aria-pressed="${on}"${dis}><div>${box}<span>${c.says}</span></div></button></li>`;
  }).join("");
  const steps = story(s).map((x) => `<li><b>${x.step ? `Step ${x.step}` : "No step"}</b> ${x.says}</li>`).join("");
  return `<div class="in">
<div class="panel"><ul class="changes">${changes}</ul>
<div class="count" role="status"><p><b>${got.size}</b> reached from ${name}</p><p><b>${n.worst}</b> from the worst laptop</p><p><b>${n.average.toFixed(1)}</b> average over all 30 starts</p></div></div>
<div class="main"><div class="map">${lines(s, DESK, "desk")}${lines(s, PHONE, "phone")}${heads}${tiles}</div>
<p class="says">The number on a machine counts the machines an intruder can control from it, itself included. “Admin A” or “Admin B” on a laptop marks that administrator’s open session.</p>
<ol class="steps">${steps}</ol></div>
</div>`;
}
export { start };
