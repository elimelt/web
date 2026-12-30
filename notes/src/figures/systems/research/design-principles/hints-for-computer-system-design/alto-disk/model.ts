// A small disk in the Alto's manner. Every sector has a label that says which
// page of which file it holds. File A also has a map from page to sector.

export interface Sector {
  /** "A3" for page 3 of file A, or "free". */
  label: string;
  data: string;
}

const A = ["Be wary ", "then; be", "st safet", "y lies i", "n fear."];
const B = ["Give thy", " thought", "s no ton", "gue,"];
const at = (file: string, pages: string[], page: number): Sector => ({ label: `${file}${page}`, data: pages[page - 1] });
const free = (): Sector => ({ label: "free", data: "" });

export const DISK: Sector[] = [at("A", A, 1), at("B", B, 1), at("A", A, 2), free(), at("B", B, 3), at("A", A, 3), free(), at("A", A, 4), at("B", B, 2), free(), at("A", A, 5), at("B", B, 4)];
export const PAGES = A.length;

export interface State {
  /** The sector each page of file A is said to be in; null where the map has no entry. */
  map: (number | null)[];
  /** Sectors whose label can't be read. */
  smudged: Set<number>;
  /** Compare the label before believing the map. */
  check: boolean;
}

export interface Page {
  data: string | null;
  how: "map" | "scan" | "unchecked" | "lost";
}

export interface Result {
  pages: Page[];
  /** Sectors read because the map named them. */
  followed: number;
  /** Sectors read by going round the whole disk. */
  scanned: number;
}

/** Where a whole turn of the disk finds each page of a file, from the labels alone. */
export function scan(disk: Sector[], smudged: Set<number>, file: string, pages: number): (number | null)[] {
  const found: (number | null)[] = Array(pages).fill(null);
  disk.forEach((s, i) => {
    if (!smudged.has(i) && s.label[0] === file) found[Number(s.label.slice(1)) - 1] = i;
  });
  return found;
}

export function read(state: State, disk = DISK, file = "A"): Result {
  const { map, smudged, check } = state;
  const followed = map.filter((s) => s !== null).length;
  if (!check) {
    const pages = map.map((s): Page => (s === null ? { data: null, how: "lost" } : { data: disk[s].data, how: "unchecked" }));
    return { pages, followed, scanned: 0 };
  }
  const right = map.map((s, i) => s !== null && !smudged.has(s) && disk[s].label === `${file}${i + 1}`);
  const found = right.every(Boolean) ? map : scan(disk, smudged, file, map.length);
  const pages = right.map((ok, i): Page => {
    const s = ok ? map[i] : found[i];
    return s === null ? { data: null, how: "lost" } : { data: disk[s].data, how: ok ? "map" : "scan" };
  });
  return { pages, followed, scanned: right.every(Boolean) ? 0 : disk.length };
}

export const trueMap = (): (number | null)[] => scan(DISK, new Set(), "A", PAGES);

/** Every arrow is right but the fourth, which points at a page of file B. */
export const start = (): State => ({ map: trueMap().map((s, i) => (i === 3 ? 8 : s)), smudged: new Set(), check: true });

/** All five arrows wrong, no two alike. */
export const SCRIBBLED = [4, 6, 3, 8, 1];

/** The states that phrases in the text ask for. */
export function parse(name: string): State {
  const s = start();
  if (name === "start") return s;
  if (name === "scribbled") return { ...s, map: [...SCRIBBLED] };
  if (name === "label") return { ...s, map: trueMap(), smudged: new Set([5]) };
  if (name === "trusting") return { ...s, check: false };
  if (name === "lucky") return { map: trueMap(), smudged: new Set([5]), check: false };
  throw new Error(`no state ${name}`);
}
