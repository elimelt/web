// Three ways to compare a claim with an abstract. A still drawing.

const CLAIM = [24, 41, 58];
const ABSTRACT = [104, 121, 138, 155, 172];
const at = (n: number) => n.toFixed(1);

const tokens = (xs: number[], kind: string, y = 20) => xs.map((x) => `<rect class="me-${kind}" x="${x - 6.5}" y="${y}" width="13" height="10" rx="2"/>`).join("");
const texts = `<text x="41" y="12">claim</text><text x="138" y="12">abstract</text>${tokens(CLAIM, "claim")}${tokens(ABSTRACT, "abstract")}`;
const drops = (xs: number[], y1: number, y2: number) => xs.map((x) => `<path class="me-flow" d="M${x} ${y1}V${y2}"/>`).join("");
const box = (x: number, w: number, y: number, h: number, label: string) => `<rect class="me-box" x="${x}" y="${y}" width="${w}" height="${h}" rx="4"/><text x="${x + w / 2}" y="${y + h / 2 + 4}">${label}</text>`;
const encoders = drops(CLAIM, 32, 46) + drops(ABSTRACT, 32, 46) + box(12, 58, 46, 26, "encoder") + box(92, 92, 46, 26, "encoder");
const meet = (x: number, y: number) => `<circle class="me-meet" cx="${x}" cy="${y}" r="6"/>`;

/** One vector: six cells of different strength. */
const vector = (cx: number, y: number) =>
  [0.9, 0.35, 0.6, 0.2, 0.75, 0.45].map((o, i) => `<rect class="me-cell" x="${cx - 21 + i * 7}" y="${y}" width="6.2" height="10" fill-opacity="${o}"/>`).join("");

const apart = `${texts}${encoders}${drops([41, 138], 74, 88)}${vector(41, 90)}${vector(138, 90)}<path class="me-join" d="M41 103Q45 133 89 138M138 103Q134 133 90 138"/>${meet(89.5, 138)}`;

const pairs: [number, number][] = [[24, 121], [41, 172], [58, 104]];
const tokenwise = `${texts}${encoders}${drops([...CLAIM, ...ABSTRACT], 74, 88)}${[...CLAIM, ...ABSTRACT].map((x) => `<rect class="me-cell" x="${x - 5}" y="90" width="10" height="10" fill-opacity="0.7"/>`).join("")}${pairs
  .map(([a, b], i) => {
    const deep = 150 + i * 6;
    const mid = (a + b) / 2;
    return `<path class="me-join" d="M${a} 102Q${mid} ${deep} ${b} 102"/>${meet(mid, 102 + (deep - 102) / 2).replace('r="6"', 'r="4"')}`;
  })
  .join("")}`;

const all = [...CLAIM, ...ABSTRACT];
const web = CLAIM.flatMap((a) => ABSTRACT.map((b) => `<path class="me-web" d="M${a} 50Q${at((a + b) / 2)} ${at(58 + (b - a) * 0.22)} ${b} 50"/>`)).join("");
const together = `${texts}${drops(all, 32, 46)}<rect class="me-box" x="12" y="46" width="172" height="58" rx="4"/>${web}${meet(98, 74)}<text x="98" y="98">one encoder</text><path class="me-flow" d="M98 106V122"/><text x="98" y="136">score</text>`;

const PANELS = [
  { svg: apart, name: "Two encoders", facts: ["one vector", "one encoder run, then 5,183 products", "the whole collection"] },
  { svg: tokenwise, name: "Token by token", facts: ["a vector for every token", "one encoder run, then the best match for each claim token", "a collection, with an index of its own"] },
  { svg: together, name: "One encoder", facts: ["nothing", "one encoder run for every abstract it scores", "the top of another search’s list"] },
];
const ROWS = ["Stored per abstract", "Work per claim", "Searches"];

export function render(): string {
  return `<div class="me-panels">` + PANELS.map(
    (p) => `<div class="me-panel"><h4>${p.name}</h4><div class="me-body"><svg viewBox="0 0 196 150" role="img" aria-label="${p.name}">${p.svg}</svg><dl>${p.facts.map((f, i) => `<div><dt>${ROWS[i]}</dt><dd>${f}</dd></div>`).join("")}</dl></div></div>`,
  ).join("") + `</div><p class="me-key"><i></i>where the claim is compared with the abstract</p>`;
}
