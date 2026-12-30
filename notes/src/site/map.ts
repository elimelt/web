// The map of the notes: a place for every note, worked out from what the notes
// link to when the site is built. Notes that link to each other lie close, and
// the notes of one section lie together, so a section is a region with a border.
// The same notes always give the same map: nothing here is random, and new notes
// leave the others about where they were.
import { corpus, resolve, type Note } from "./corpus.ts";
import { hue, linksOf, shortName, tree, type Branch } from "./site.ts";

/** `name` is the title as the tree has it, without what its region says already. */
export interface Place { url: string; title: string; name?: string; about: string; region: number; x: number; y: number; r: number }
export interface Region { url: string; name: string; subject: string; hue: Hue; x: number; y: number; size: number; shape: string[] }
export interface Hue { light: string; dark: string }
/** `links` holds pairs of indexes into `places`: from the note that links to the one it links to. */
export interface NotesMap { width: number; height: number; places: Place[]; regions: Region[]; links: [number, number][]; turned?: boolean }

type Body = { x: number; y: number; vx: number; vy: number };

/** What each published note links to among the notes, section pages left out. */
export function noteLinks(): Map<string, string[]> {
  const notes = corpus().notes.filter(isNote);
  const known = new Set(notes.map((n) => `/${n.slug}`));
  return new Map(notes.map((n) => [`/${n.slug}`, linksOf(n, resolve).filter((u) => known.has(u) && u !== `/${n.slug}`)]));
}
const isNote = (n: Note): boolean => n.slug !== "" && !n.slug.endsWith("/");

/** The section a note belongs to on the map: the first two folders of its address. */
const section = (url: string): string => `${url.slice(1).split("/").slice(0, -1).slice(0, 2).join("/")}/`;

/** A note lying directly in a subject joins the section it has most links with. */
function regionsOf(links: Map<string, string[]>): Map<string, string> {
  const out = new Map([...links.keys()].map((u) => [u, section(u)]));
  for (const [url, own] of out) {
    if (own.split("/").length > 2) continue;
    const votes = new Map<string, number>();
    for (const [from, tos] of links) for (const to of tos) {
      const other = from === url ? to : to === url ? from : undefined;
      if (other && section(other).startsWith(own) && section(other) !== own) votes.set(section(other), (votes.get(section(other)) ?? 0) + 1);
    }
    const most = [...votes].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
    if (most) out.set(url, most[0]);
  }
  return out;
}

/** Names that need their subject beside them once they stand alone. */
const NAMES: Record<string, string> = { "algorithms/foundations/": "Algorithm foundations", "algorithms/optimization/": "Approximation", "algorithms/probabilistic/": "Filters and sketches", "algorithms/practice/": "Problem patterns", "thoughts/recipe/": "Thoughts" };

let cache: NotesMap | undefined;
export function notesMap(): NotesMap {
  return (cache ??= build());
}

function build(): NotesMap {
  const short = new Map<string, string>();
  const walk = (list: Branch[]) => list.forEach((b) => (short.set(b.url, b.title), walk(b.children)));
  walk(tree());
  const notes = corpus().notes.filter(isNote);
  const at = new Map(notes.map((n, i) => [`/${n.slug}`, i]));
  const links: [number, number][] = [];
  const linked = noteLinks();
  for (const [from, tos] of linked) for (const to of tos) links.push([at.get(from)!, at.get(to)!]);
  const pairs = [...new Map(links.map(([a, b]) => [a < b ? `${a} ${b}` : `${b} ${a}`, [Math.min(a, b), Math.max(a, b)] as [number, number]])).values()];
  const degree = notes.map(() => 0);
  for (const [a, b] of pairs) degree[a]++, degree[b]++;

  const regions = regionsOf(linked);
  const names = [...new Set(notes.map((n) => regions.get(`/${n.slug}`)!))];
  const region = notes.map((n) => names.indexOf(regions.get(`/${n.slug}`)!));
  const members = names.map((_, r) => notes.flatMap((_n, i) => (region[i] === r ? [i] : [])));
  const centres = placeRegions(names, members, pairs, region);
  const bodies = placeNotes(members, centres, pairs, region, degree);

  const pad = 70;
  const left = Math.min(...bodies.map((b) => b.x)) - pad, top = Math.min(...bodies.map((b) => b.y)) - pad;
  for (const b of bodies) (b.x = Math.round(b.x - left)), (b.y = Math.round(b.y - top));
  const width = Math.max(...bodies.map((b) => b.x)) + pad, height = Math.max(...bodies.map((b) => b.y)) + pad;
  const called = names.map((f) => NAMES[f] ?? shortName(f));
  const shapes = outlines(bodies, region, names.length, width, height);

  return {
    width, height, links,
    places: notes.map((n, i) => ({ url: `/${n.slug}`, title: n.front.title, name: short.get(`/${n.slug}`) === n.front.title ? undefined : short.get(`/${n.slug}`), about: n.front.description, region: region[i], x: bodies[i].x, y: bodies[i].y, r: radius(degree[i]) })),
    regions: names.map((f, r) => ({
      url: `/${f}`, name: called.indexOf(called[r]) === called.lastIndexOf(called[r]) ? called[r] : `${called[r]}, ${shortName(`${f.split("/")[0]}/`).toLowerCase()}`, subject: f.split("/")[0], hue: hue(f), size: members[r].length,
      x: Math.round(mean(members[r].map((i) => bodies[i].x))), y: Math.min(...members[r].map((i) => bodies[i].y)), shape: shapes[r],
    })),
  };
}

const mean = (a: number[]): number => a.reduce((s, v) => s + v, 0) / a.length;
const radius = (degree: number): number => Math.round((3 + 0.95 * Math.sqrt(degree)) * 10) / 10;
const room = (count: number): number => 36 + 21.5 * Math.sqrt(count);

/**
 * Where each region lay when the map was made, from its links at the time. The
 * map grows from here, so a reader finds a place again after new notes have come.
 * A region that isn't listed finds its own place; one that is gone does no harm.
 */
const ANCHORS: Record<string, [number, number] | undefined> = {
  "algorithms/design-techniques": [302, 145], "algorithms/foundations": [425, 221], "algorithms/graphs": [152, 180],
  "algorithms/optimization": [279, 278], "algorithms/practice": [155, 334], "algorithms/probabilistic": [-5, 279],
  "hardware/computer-architecture": [2, 76], "hardware/digital-design": [-182, 355], "hardware/signal-conditioning": [-154, 168],
  "math/linear-algebra": [-324, 235], "math/optimization": [-272, 86], "math/probability": [-320, -17],
  "ml/deep-learning": [-432, 93], "ml/gpu-programming": [-451, -75], "ml/nlp": [-623, 108],
  "ml/recommender-systems": [-637, -98], "ml/serving-systems": [-491, -273], "ml/training-systems": [-295, -171],
  "reference/cheatsheets": [-161, -24], "reference/slides": [-195, -303], "software/java": [-127, -185],
  "systems/databases": [18, -116], "systems/distributed-systems": [2, -360], "systems/kubernetes": [185, -216],
  "systems/networks": [306, -431], "systems/operating-systems": [656, -283], "systems/performance": [211, -15],
  "systems/research": [624, -7], "systems/scheduling": [398, -167], "systems/security": [421, 42],
  "thoughts/recipe": [534, 140],
};

/** Regions as discs that pull on each other as hard as their notes are linked. */
function placeRegions(names: string[], members: number[][], pairs: [number, number][], region: number[]): Body[] {
  const pull = names.map(() => names.map(() => 0));
  for (const [a, b] of pairs) if (region[a] !== region[b]) pull[region[a]][region[b]]++, pull[region[b]][region[a]]++;
  const subject = names.map((n) => n.split("/")[0]);
  const size = members.map((m) => room(m.length));
  const total = pull.map((row) => row.reduce((s, v) => s + v, 0));
  // A new region starts where the ones it is linked with lie.
  const known = names.map((n) => ANCHORS[n.slice(0, -1)]);
  const bodies = names.map((_, i): Body => {
    const near = names.flatMap((_n, j) => (known[j] && (pull[i][j] || subject[i] === subject[j]) ? [j] : []));
    const weight = (j: number) => pull[i][j] + (subject[i] === subject[j] ? 3 : 0);
    const all = near.reduce((s, j) => s + weight(j), 0) || 1;
    const [x, y] = known[i] ?? [0, 1].map((k) => near.reduce((s, j) => s + known[j]![k] * weight(j), 0) / all + i / 7);
    return { x, y, vx: 0, vy: 0 };
  });
  for (let step = 0; step < 300; step++) {
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i], b = bodies[j];
        const dx = b.x - a.x || 0.01, dy = b.y - a.y || 0.01, d = Math.hypot(dx, dy);
        const near = size[i] + size[j] + 4;
        const w = pull[i][j] / Math.sqrt((total[i] + 4) * (total[j] + 4)) + (subject[i] === subject[j] ? 0.12 : 0);
        const f = d < near ? (d - near) * 0.35 : w * (d - near) * 0.01 * (1 - step / 300);
        a.vx += (f * dx) / d, a.vy += (f * dy) / d, b.vx -= (f * dx) / d, b.vy -= (f * dy) / d;
      }
      // Back towards where it was, so that a new note moves its neighbours and not the map.
      const home = known[i] ?? [bodies[i].x * 0.98, bodies[i].y * 0.96];
      bodies[i].vx += (home[0] - bodies[i].x) * 0.05;
      bodies[i].vy += (home[1] - bodies[i].y) * 0.05;
    }
    for (const b of bodies) (b.x += b.vx), (b.y += b.vy), (b.vx *= 0.55), (b.vy *= 0.55);
  }
  return bodies;
}

/** Notes inside their regions: links pull, everything else pushes apart. */
function placeNotes(members: number[][], centres: Body[], pairs: [number, number][], region: number[], degree: number[]): Body[] {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const bodies: Body[] = [];
  members.forEach((m, r) => m.forEach((i, k) => {
    const d = 20 * Math.sqrt(k + 0.5);
    bodies[i] = { x: centres[r].x + d * Math.cos(k * golden), y: centres[r].y + d * Math.sin(k * golden), vx: 0, vy: 0 };
  }));
  const steps = 420;
  for (let step = 0; step < steps; step++) {
    const heat = 1 - step / steps;
    for (const [a, b] of pairs) {
      const p = bodies[a], q = bodies[b], same = region[a] === region[b];
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1;
      const f = (same ? 0.06 : 0.02) * (d - 40) * heat / Math.sqrt(Math.min(degree[a], degree[b]));
      p.vx += (f * dx) / d, p.vy += (f * dy) / d, q.vx -= (f * dx) / d, q.vy -= (f * dy) / d;
    }
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j];
        const dx = b.x - a.x || 0.01, dy = b.y - a.y || 0.01, d2 = dx * dx + dy * dy;
        if (d2 > 22500) continue;
        const d = Math.sqrt(d2), gap = region[i] === region[j] ? 34 : 62;
        let f = (-150 * heat) / (d2 + 60);
        if (d < gap) f -= (gap - d) * 0.22;
        a.vx += (f * dx) / d, a.vy += (f * dy) / d, b.vx -= (f * dx) / d, b.vy -= (f * dy) / d;
      }
      const c = centres[region[i]], reach = Math.hypot(a.x - c.x, a.y - c.y), wall = room(members[region[i]].length) - 12;
      const hold = reach > wall ? 0.1 : 0.008;
      a.vx += (c.x - a.x) * hold, a.vy += (c.y - a.y) * hold;
    }
    for (const b of bodies) (b.x += b.vx), (b.y += b.vy), (b.vx *= 0.5), (b.vy *= 0.5);
  }
  return bodies;
}

// ---- Borders. Each note raises the ground around it; a region is where its own
// notes raise it most. Three heights give three lines, as on a walking map.

const LEVELS = [0.32, 0.78, 1.35];

export function outlines(bodies: { x: number; y: number }[], region: number[], count: number, width: number, height: number, spread = 34, levels = LEVELS): string[][] {
  const CELL = spread / 3.8;
  const cols = Math.ceil(width / CELL) + 1, rows = Math.ceil(height / CELL) + 1;
  const field = Array.from({ length: count }, () => new Float32Array(cols * rows));
  const reach = Math.ceil((spread * 3) / CELL);
  bodies.forEach((b, i) => {
    const cx = Math.round(b.x / CELL), cy = Math.round(b.y / CELL);
    for (let y = Math.max(0, cy - reach); y <= Math.min(rows - 1, cy + reach); y++) {
      for (let x = Math.max(0, cx - reach); x <= Math.min(cols - 1, cx + reach); x++) {
        const d2 = (x * CELL - b.x) ** 2 + (y * CELL - b.y) ** 2;
        field[region[i]][y * cols + x] += Math.exp(-d2 / (2 * spread * spread * 0.62));
      }
    }
  });
  const others = (r: number, k: number): number => {
    let top = 0;
    for (let o = 0; o < count; o++) if (o !== r && field[o][k] > top) top = field[o][k];
    return top;
  };
  return field.map((own, r) => {
    // The strait between two regions stays about as wide everywhere.
    const height = Float32Array.from(own, (v, k) => (v < 0.02 ? v : Math.min(v, v - others(r, k) * 0.92 + 0.24)));
    return levels.map((level) => contour(height, cols, rows, level, CELL)).filter(Boolean);
  });
}

/** Marching squares, joined into rings and rounded. */
function contour(field: Float32Array, cols: number, rows: number, level: number, CELL: number): string {
  const next = new Map<string, [number, number, string]>();
  const cut = (x: number, y: number, x2: number, y2: number): [number, number, string] => {
    const a = field[y * cols + x], b = field[y2 * cols + x2], t = (level - a) / (b - a);
    return [(x + (x2 - x) * t) * CELL, (y + (y2 - y) * t) * CELL, x < x2 || y < y2 ? `${x},${y},${x2},${y2}` : `${x2},${y2},${x},${y}`];
  };
  for (let y = 0; y < rows - 1; y++) {
    for (let x = 0; x < cols - 1; x++) {
      const [a, b, c, d] = [field[y * cols + x], field[y * cols + x + 1], field[(y + 1) * cols + x + 1], field[(y + 1) * cols + x]].map((v) => v >= level);
      if (a === b && b === c && c === d) continue;
      const top = () => cut(x, y, x + 1, y), right = () => cut(x + 1, y, x + 1, y + 1), bottom = () => cut(x, y + 1, x + 1, y + 1), left = () => cut(x, y, x, y + 1);
      const join = (p: [number, number, string], q: [number, number, string]) => next.set(p[2], q);
      const edges: [boolean, boolean, () => [number, number, string]][] = [[a, b, top], [b, c, right], [c, d, bottom], [d, a, left]];
      // Walk with the high ground on one side: from where it is left to where it is entered.
      const out = edges.filter(([p, q]) => p && !q), into = edges.filter(([p, q]) => !p && q);
      if (out.length === 1) join(out[0][2](), into[0][2]());
      else out.forEach(([, , e], k) => join(e(), into[a ? (k + 1) % 2 : k][2]()));
    }
  }
  let path = "";
  while (next.size) {
    const first = next.keys().next().value!;
    const ring: [number, number][] = [];
    for (let key = first; next.has(key); ) {
      const p = next.get(key)!;
      next.delete(key);
      ring.push([p[0], p[1]]);
      key = p[2];
    }
    // Too small to be a place.
    if (ring.length < 9) continue;
    path += round(ring.filter((_, i) => i % (ring.length < 40 ? 1 : 3) === 0));
  }
  return path;
}

/** A closed curve through the middles of a ring's sides. */
function round(ring: [number, number][]): string {
  const mid = (i: number): [number, number] => {
    const [a, b] = [ring[i % ring.length], ring[(i + 1) % ring.length]];
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  };
  const n = (v: number) => Math.round(v);
  let [px, py] = mid(ring.length - 1).map(n);
  let d = `M${px} ${py}`;
  ring.forEach(([x, y], i) => {
    const [ex, ey] = mid(i).map(n);
    d += `q${n(x) - px} ${n(y) - py} ${ex - px} ${ey - py}`;
    [px, py] = [ex, ey];
  });
  return `${d}z`.replace(/ -/g, "-");
}
